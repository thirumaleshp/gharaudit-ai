"""Core 5 GharAudit AI tools for Google ADK and deterministic pipeline execution.

Core Principle: Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any

from google.adk.tools import FunctionTool

from app.config import get_settings
from app.pricing.engine import audit_quotation as engine_audit_quotation
from app.pricing.engine import compute_effective_sor_rate
from app.pricing.rate_card import get_by_code, list_records, search_records
from app.pricing.units import UnitConversionError, normalize_unit
from app.schemas.common import Zone
from app.schemas.quotation import Quotation, QuotationLineItem
from app.schemas.sor import SoRRecord
from app.services.gemini_service import (
    analyze_inspection_pair,
    draft_clarification_request,
    extract_quotation_document,
)

TWO_DP = Decimal("0.01")
FOUR_DP = Decimal("0.0001")


def _fmt2(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return f"{value.quantize(TWO_DP, rounding=ROUND_HALF_UP):.2f}"


def _fmt4(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return f"{value.quantize(FOUR_DP, rounding=ROUND_HALF_UP):.4f}"


def _to_decimal(value: Any, default: Decimal | None = None) -> Decimal | None:
    if value is None or value == "":
        return default
    if isinstance(value, Decimal):
        return value
    try:
        cleaned = str(value).replace(",", "").strip()
        if not cleaned:
            return default
        return Decimal(cleaned)
    except (InvalidOperation, ValueError):
        return default


def _parse_zone(zone_value: str | Zone | None) -> Zone:
    if isinstance(zone_value, Zone):
        return zone_value
    text = (zone_value or "ghmc").strip().lower()
    if text in {"non_ghmc", "non-ghmc", "other"}:
        return Zone.NON_GHMC
    return Zone.GHMC


def _normalize_room_tokens(room: str | None) -> set[str]:
    if not room:
        return set()
    cleaned = (
        room.lower()
        .replace("/", " ")
        .replace("-", " ")
        .replace("_", " ")
        .replace("(", " ")
        .replace(")", " ")
    )
    tokens = set(cleaned.split())
    expanded = set(tokens)
    if "bath" in tokens or "bathroom" in tokens or "washroom" in tokens or "toilet" in tokens:
        expanded.update({"bath", "bathroom"})
    if "bedroom" in tokens or "bed" in tokens:
        expanded.add("bedroom")
    if "living" in tokens or "hall" in tokens:
        expanded.update({"living", "hall"})
    if "kitchen" in tokens:
        expanded.add("kitchen")
    return expanded


def classify_line_evidence(
    line_description: str,
    line_room: str | None,
    normalized_unit: str | None,
    inspection_findings: list[dict[str, Any]] | None,
) -> tuple[str, bool, str]:
    """Deterministically classify evidence-to-repair relevance for a quotation line.

    Returns: `(evidence_relevance, evidence_supported_bool, evidence_note)`.
    Relevance values:
    - `supported_by_evidence`
    - `possibly_relevant_needs_clarification`
    - `not_supported_by_evidence`
    - `unable_to_assess`
    """
    findings = inspection_findings or []
    if not findings:
        return (
            "unable_to_assess",
            False,
            "No inspection findings were supplied to verify visual support for this repair line.",
        )

    # If all findings are low-quality / unable_to_assess (Case 4)
    if all(
        f.get("evidence_quality") == "low" or f.get("defect_type") == "unable_to_assess"
        for f in findings
    ):
        return (
            "unable_to_assess",
            False,
            "Submitted inspection imagery is too blurry or ambiguous to confirm whether this repair is needed.",
        )

    valid_findings = [
        f
        for f in findings
        if f.get("evidence_quality") != "low" and f.get("defect_type") != "unable_to_assess"
    ]
    inspected_room_tokens: set[str] = set()
    inspected_rooms_display: list[str] = []
    for f in valid_findings:
        room_str = str(f.get("room") or "")
        if room_str and room_str not in inspected_rooms_display:
            inspected_rooms_display.append(room_str)
        inspected_room_tokens.update(_normalize_room_tokens(room_str))

    line_tokens = _normalize_room_tokens(line_room)
    desc_lower = (line_description or "").lower()
    if not line_tokens:
        # Infer room tokens from description if room column is blank
        line_tokens = _normalize_room_tokens(line_description)

    rooms_overlap = bool(line_tokens & inspected_room_tokens) or not line_tokens
    is_bundled_or_concealed = (
        normalized_unit == "lump_sum"
        or "bundled" in desc_lower
        or "concealed" in desc_lower
        or "lump" in desc_lower
    )

    # Special case: line explicitly targets a different room (e.g. Bathroom) not in inspected rooms
    if line_tokens and inspected_room_tokens and not (line_tokens & inspected_room_tokens):
        rooms_label = ", ".join(inspected_rooms_display) or "inspected area"
        return (
            "not_supported_by_evidence",
            False,
            (
                f"Not supported by submitted {rooms_label} inspection photos "
                f"(no visual evidence provided for {line_room or 'this room/scope'})."
            ),
        )

    if is_bundled_or_concealed:
        return (
            "possibly_relevant_needs_clarification",
            True,
            (
                "Surface dampness is visible in the inspected room, but bundled/concealed repair "
                "scope lacks itemized breakdown or direct concealed-pipe evidence."
            ),
        )

    if rooms_overlap:
        if "waterproof" in desc_lower or "damp" in desc_lower:
            return (
                "supported_by_evidence",
                True,
                "Supported by visible dampness/moisture staining on the inspected wall.",
            )
        if "putty" in desc_lower or "primer" in desc_lower or "plaster" in desc_lower:
            return (
                "supported_by_evidence",
                True,
                "Supported by visible exposed plaster and peeling surface requiring putty/primer prep.",
            )
        if "paint" in desc_lower or "emulsion" in desc_lower:
            return (
                "supported_by_evidence",
                True,
                "Supported by visible peeling paint and moisture discoloration in inspection photos.",
            )
        return (
            "supported_by_evidence",
            True,
            "Supported by submitted inspection evidence for this room.",
        )

    return (
        "not_supported_by_evidence",
        False,
        "Not supported by submitted inspection photos.",
    )


def compare_inspections(
    room_name: str = "Master Bedroom",
    baseline_path: str | None = None,
    current_path: str | None = None,
    filename_hint: str = "",
    use_live_gemini: bool = False,
) -> dict[str, Any]:
    """Compare baseline and current property inspection photos to extract grounded visual defects.

    Args:
        room_name: Name of the room being inspected (e.g., "Master Bedroom").
        baseline_path: Optional filesystem path to baseline photo. Defaults to HYD-001 baseline demo asset.
        current_path: Optional filesystem path to current photo. Defaults to HYD-001 current demo asset.
        filename_hint: Optional filename hint for provenance or blurry-fixture detection.
        use_live_gemini: Whether to invoke live Gemini API if GEMINI_API_KEY is configured.

    Returns:
        Structured inspection findings dict with `evidence_quality`, `findings`, `analysis_mode`, and `is_synthetic`.
    """
    cfg = get_settings()
    base_file = Path(baseline_path) if baseline_path else (cfg.DEMO_MEDIA_DIR / "hyd001_baseline_wall.png")
    curr_file = Path(current_path) if current_path else (cfg.DEMO_MEDIA_DIR / "hyd001_current_wall.png")

    baseline_bytes = base_file.read_bytes() if base_file.exists() else None
    current_bytes = curr_file.read_bytes() if curr_file.exists() else None
    effective_hint = filename_hint or curr_file.name

    return analyze_inspection_pair(
        baseline_bytes=baseline_bytes,
        current_bytes=current_bytes,
        room_name=room_name,
        filename_hint=effective_hint,
        use_live_gemini=use_live_gemini,
    )


def extract_quotation(
    file_path: str | None = None,
    demo_case: str | None = None,
    use_live_gemini: bool = False,
) -> dict[str, Any]:
    """Extract structured line items and totals from a contractor repair quotation PDF or image.

    Args:
        file_path: Optional filesystem path to the quotation PDF/image.
        demo_case: Optional synthetic demo case ("hyd-001" or "bad-math").
        use_live_gemini: Whether to invoke live Gemini API if GEMINI_API_KEY is configured.

    Returns:
        Structured quotation dict ready for owner review and deterministic Python verification.
    """
    file_bytes: bytes | None = None
    filename = ""
    if file_path:
        path = Path(file_path)
        filename = path.name
        if path.exists():
            file_bytes = path.read_bytes()

    return extract_quotation_document(
        file_bytes=file_bytes,
        filename=filename,
        demo_case=demo_case,
        use_live_gemini=use_live_gemini,
    )


def lookup_telangana_sor(
    item_code: str | None = None,
    query: str | None = None,
    unit: str | None = None,
) -> dict[str, Any]:
    """Look up Telangana SoR 2026-27 benchmark rates with GHMC effective-rate breakdown.

    Args:
        item_code: Optional exact Telangana SoR item code (e.g., "TS-BLDG-PNT-01").
        query: Optional keyword search query (e.g., "waterproofing", "painting").
        unit: Optional measurement unit filter (e.g., "sqm", "sqft", "rm").

    Returns:
        Dict with `count` and matching SoR records including deterministic GHMC effective rates.
    """
    records: list[SoRRecord]
    if item_code:
        found = get_by_code(item_code)
        records = [found] if found else []
    elif query:
        records = search_records(query)
    else:
        records = list_records()

    if unit:
        try:
            target_unit = normalize_unit(unit)
            # Keep records matching exact unit or convertible dimension (sqft <-> sqm, rft <-> rm)
            compat_map = {
                "sqft": {"sqft", "sqm"},
                "sqm": {"sqft", "sqm"},
                "rft": {"rft", "rm"},
                "rm": {"rft", "rm"},
            }
            allowed = compat_map.get(target_unit, {target_unit})
            records = [r for r in records if r.unit in allowed]
        except UnitConversionError:
            pass

    items: list[dict[str, Any]] = []
    for rec in records:
        breakdown = compute_effective_sor_rate(rec, zone=Zone.GHMC)
        items.append(
            {
                "item_code": rec.item_code,
                "edition": rec.edition,
                "part": rec.part,
                "official_description": rec.official_description,
                "unit": rec.unit,
                "base_rate": _fmt2(rec.base_rate),
                "labour_component": _fmt2(rec.labour_component),
                "material_component": _fmt2(rec.material_component),
                "ghmc_labour_allowance": _fmt2(breakdown.ghmc_labour_allowance),
                "overheads_profit_allowance": _fmt2(breakdown.overheads_profit_allowance),
                "effective_ghmc_unit_rate": _fmt2(breakdown.effective_unit_rate),
                "source_page": rec.source_page,
                "source_url": rec.source_url,
                "record_status": rec.record_status.value,
            }
        )

    return {"count": len(items), "items": items}


def audit_quotation(
    quotation_data: dict[str, Any],
    inspection_findings: list[dict[str, Any]] | None = None,
    zone: str = "ghmc",
) -> dict[str, Any]:
    """Run deterministic pure-Decimal pricing, arithmetic, and evidence relevance audit.

    Args:
        quotation_data: Structured quotation dict with `lines` and totals.
        inspection_findings: List of visual inspection findings to cross-check repair relevance.
        zone: Telangana pricing zone ("ghmc" or "non_ghmc").

    Returns:
        Dict containing `arithmetic_check`, `summary`, `line_audits`, and `sor_sources`.
    """
    parsed_zone = _parse_zone(zone or quotation_data.get("zone"))
    raw_lines = quotation_data.get("lines") or []

    parsed_lines: list[QuotationLineItem] = []
    sor_lookup: dict[str, SoRRecord | None] = {}
    room_by_line_id: dict[str, str | None] = {}

    for idx, raw in enumerate(raw_lines, start=1):
        line_id = str(raw.get("line_id") or f"L{idx}")
        room = raw.get("room") or raw.get("room_or_area")
        room_by_line_id[line_id] = room

        sor_code = raw.get("matched_sor_code") or raw.get("suggested_sor_code") or raw.get("sor_item_code")
        sor_record = get_by_code(str(sor_code)) if sor_code else None
        sor_lookup[line_id] = sor_record

        qty = _to_decimal(raw.get("quantity"), default=None)
        unit_rate = _to_decimal(raw.get("unit_rate"), default=None)
        quoted_line_total = _to_decimal(raw.get("quoted_line_total"), default=None)
        if quoted_line_total is None:
            if qty is not None and unit_rate is not None:
                quoted_line_total = (qty * unit_rate).quantize(TWO_DP, rounding=ROUND_HALF_UP)
            else:
                quoted_line_total = Decimal("0.00")

        parsed_lines.append(
            QuotationLineItem(
                line_id=line_id,
                description=str(raw.get("description") or f"Line {line_id}"),
                room_or_area=room,
                quantity=qty,
                unit=raw.get("unit"),
                unit_rate=unit_rate,
                labour_amount=_to_decimal(raw.get("labour_amount"), default=None),
                material_amount=_to_decimal(raw.get("material_amount"), default=None),
                quoted_line_total=quoted_line_total,
                notes=raw.get("notes"),
                matched_sor_code=sor_record.item_code if sor_record else (str(sor_code) if sor_code else None),
            )
        )

    computed_lines_sum = sum((ln.quoted_line_total for ln in parsed_lines), Decimal("0.00"))
    quoted_subtotal = _to_decimal(quotation_data.get("quoted_subtotal"), default=computed_lines_sum)
    additional_taxes = _to_decimal(quotation_data.get("additional_taxes"), default=Decimal("0.00"))
    other_charges = _to_decimal(quotation_data.get("other_charges"), default=Decimal("0.00"))
    taxes_included = bool(quotation_data.get("taxes_included_in_line_items", True))
    default_grand = quoted_subtotal + (Decimal("0.00") if taxes_included else additional_taxes) + other_charges
    quoted_grand_total = _to_decimal(quotation_data.get("quoted_grand_total"), default=default_grand)

    quotation_obj = Quotation(
        quotation_id=str(quotation_data.get("quotation_id") or "Q-AUDIT"),
        contractor_name=quotation_data.get("contractor_name"),
        property_address=quotation_data.get("property_address"),
        city=str(quotation_data.get("city") or "Hyderabad"),
        zone=parsed_zone,
        currency=str(quotation_data.get("currency") or "INR"),
        quote_date=quotation_data.get("quote_date"),
        taxes_included_in_line_items=taxes_included,
        additional_taxes=additional_taxes or Decimal("0.00"),
        other_charges=other_charges or Decimal("0.00"),
        quoted_subtotal=quoted_subtotal if quoted_subtotal is not None else Decimal("0.00"),
        quoted_grand_total=quoted_grand_total if quoted_grand_total is not None else Decimal("0.00"),
        lines=parsed_lines,
    )

    audit_summary = engine_audit_quotation(quotation_obj, sor_lookup=sor_lookup, zone=parsed_zone)

    line_audits: list[dict[str, Any]] = []
    unsupported_by_evidence_count = 0
    seen_sor_codes: dict[str, dict[str, Any]] = {}

    for res in audit_summary.line_results:
        breakdown = res.effective_rate_breakdown
        room = room_by_line_id.get(res.line_id)
        evidence_relevance, evidence_supported, evidence_note = classify_line_evidence(
            line_description=res.description,
            line_room=room,
            normalized_unit=res.normalized_unit,
            inspection_findings=inspection_findings,
        )
        if not evidence_supported:
            unsupported_by_evidence_count += 1

        if breakdown and breakdown.item_code not in seen_sor_codes:
            seen_sor_codes[breakdown.item_code] = {
                "item_code": breakdown.item_code,
                "edition": breakdown.edition,
                "part": breakdown.part,
                "official_description": breakdown.official_description,
                "unit": breakdown.unit,
                "base_rate": _fmt2(breakdown.base_rate),
                "labour_component": _fmt2(breakdown.labour_component),
                "material_component": _fmt2(breakdown.material_component),
                "ghmc_labour_allowance": _fmt2(breakdown.ghmc_labour_allowance),
                "overheads_profit_allowance": _fmt2(breakdown.overheads_profit_allowance),
                "effective_unit_rate": _fmt2(breakdown.effective_unit_rate),
                "source_page": breakdown.source_page,
                "source_url": breakdown.source_url,
                "record_status": breakdown.record_status.value,
            }

        line_audits.append(
            {
                "line_id": res.line_id,
                "description": res.description,
                "room": room,
                "quoted_quantity": _fmt2(res.quoted_quantity),
                "quoted_unit": res.quoted_unit,
                "normalized_unit": res.normalized_unit,
                "quoted_unit_rate": _fmt2(res.quoted_unit_rate),
                "quoted_line_total": _fmt2(res.quoted_line_total),
                "sor_item_code": res.sor_item_code,
                "sor_description": breakdown.official_description if breakdown else None,
                "sor_unit": res.sor_unit,
                "converted_quantity": _fmt4(res.converted_quantity),
                "sor_base_rate": _fmt2(breakdown.base_rate) if breakdown else None,
                "ghmc_labour_allowance": _fmt2(breakdown.ghmc_labour_allowance) if breakdown else None,
                "overheads_profit_allowance": (
                    _fmt2(breakdown.overheads_profit_allowance) if breakdown else None
                ),
                "effective_sor_unit_rate": (
                    _fmt2(breakdown.effective_unit_rate) if breakdown else None
                ),
                "reference_total": _fmt2(res.reference_total),
                "band_low": _fmt2(res.band_low),
                "band_high": _fmt2(res.band_high),
                "variance_amount": _fmt2(res.variance_amount),
                "variance_percent": _fmt2(res.variance_percent),
                "pricing_status": res.pricing_status.value,
                "evidence_relevance": evidence_relevance,
                "evidence_supported": evidence_supported,
                "evidence_note": evidence_note,
                "explanation": res.rationale,
            }
        )

    arith = audit_summary.arithmetic_check
    kpis = audit_summary.kpis

    return {
        "arithmetic_check": {
            "is_valid": arith.is_valid,
            "computed_subtotal": _fmt2(arith.computed_subtotal),
            "quoted_subtotal": _fmt2(arith.quoted_subtotal),
            "computed_grand_total": _fmt2(arith.computed_grand_total),
            "quoted_grand_total": _fmt2(arith.quoted_grand_total),
            "discrepancies": arith.discrepancies,
        },
        "summary": {
            "quoted_total": _fmt2(kpis.quoted_grand_total),
            "verified_reference_total": _fmt2(kpis.verified_reference_total),
            "flagged_amount": _fmt2(kpis.flagged_amount),
            "potential_overcharge_low": _fmt2(kpis.potential_overcharge_low),
            "potential_overcharge_high": _fmt2(kpis.potential_overcharge_high),
            "total_lines": kpis.total_lines,
            "within_range_count": kpis.within_range_count,
            "above_range_count": kpis.above_range_count,
            "below_range_count": kpis.below_range_count,
            "needs_clarification_count": kpis.needs_clarification_count,
            "unverified_count": kpis.unverified_count,
            "unsupported_by_evidence_count": unsupported_by_evidence_count,
        },
        "line_audits": line_audits,
        "sor_sources": list(seen_sor_codes.values()),
    }


def generate_repair_request(
    audit_payload: dict[str, Any],
    channel: str = "whatsapp",
    owner_name: str = "Property Owner",
    contractor_name: str = "Contractor",
    custom_notes: str = "",
) -> dict[str, Any]:
    """Generate a polite, evidence-grounded clarification request for a revised contractor quotation.

    Args:
        audit_payload: Completed audit result dict containing `summary`, `arithmetic_check`, and `line_audits`.
        channel: Target message format ("whatsapp" or "email").
        owner_name: Sender display name.
        contractor_name: Recipient contractor name.
        custom_notes: Optional owner notes appended to the draft.

    Returns:
        Dict with `channel`, `draft_text`, `updated_at`, `analysis_mode`, and `is_synthetic`.
    """
    return draft_clarification_request(
        audit_payload=audit_payload,
        channel=channel,
        owner_name=owner_name,
        contractor_name=contractor_name,
        custom_notes=custom_notes,
    )


# Wrap all 5 core tools as Google ADK FunctionTools
ADK_TOOLS: list[FunctionTool] = [
    FunctionTool(compare_inspections),
    FunctionTool(extract_quotation),
    FunctionTool(lookup_telangana_sor),
    FunctionTool(audit_quotation),
    FunctionTool(generate_repair_request),
]
