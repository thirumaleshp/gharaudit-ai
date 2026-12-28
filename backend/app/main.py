"""FastAPI application entrypoint for GharAudit AI."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.pricing.engine import audit_quotation
from app.pricing.rate_card import get_by_code, list_records
from app.schemas.common import Zone
from app.schemas.quotation import Quotation, QuotationLineItem
from app.schemas.sor import SoRRecord

APP_VERSION = "0.1.0"
TWO_DP = Decimal("0.01")
FOUR_DP = Decimal("0.0001")

settings = get_settings()
settings.DEMO_MEDIA_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(
    title="GharAudit AI API",
    version=APP_VERSION,
    description=(
        "Deterministic Hyderabad / Telangana SoR 2026-27 repair quotation auditing "
        "and evidence verification API."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount(
    "/api/media/demo",
    StaticFiles(directory=str(settings.DEMO_MEDIA_DIR)),
    name="demo-media",
)


def _fmt2(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return f"{value.quantize(TWO_DP, rounding=ROUND_HALF_UP):.2f}"


def _fmt4(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return f"{value.quantize(FOUR_DP, rounding=ROUND_HALF_UP):.4f}"


def _build_hyd001_quotation() -> Quotation:
    """Construct the canonical HYD-001 synthetic demo contractor quotation (INR 30,000.00)."""
    return Quotation(
        quotation_id="DHW-HYD001-2026",
        contractor_name="Deccan Home Works & Interiors (Synthetic Demo)",
        property_address="Banjara Hills 2BHK — Unit 4B (Synthetic Demo)",
        city="Hyderabad",
        zone=Zone.GHMC,
        currency="INR",
        quote_date="2026-08-15",
        taxes_included_in_line_items=True,
        additional_taxes=Decimal("0.00"),
        other_charges=Decimal("0.00"),
        quoted_subtotal=Decimal("30000.00"),
        quoted_grand_total=Decimal("30000.00"),
        lines=[
            QuotationLineItem(
                line_id="L1",
                description="Interior wall acrylic emulsion painting (Bedroom)",
                room_or_area="Bedroom",
                quantity=Decimal("200"),
                unit="sqft",
                unit_rate=Decimal("11.00"),
                quoted_line_total=Decimal("2200.00"),
                matched_sor_code="TS-BLDG-PNT-01",
            ),
            QuotationLineItem(
                line_id="L2",
                description="Wall putty & primer surface preparation (Bedroom)",
                room_or_area="Bedroom",
                quantity=Decimal("200"),
                unit="sqft",
                unit_rate=Decimal("8.00"),
                quoted_line_total=Decimal("1600.00"),
                matched_sor_code="TS-BLDG-PUT-01",
            ),
            QuotationLineItem(
                line_id="L3",
                description="Damp-proof waterproofing coating (Bedroom)",
                room_or_area="Bedroom",
                quantity=Decimal("100"),
                unit="sqft",
                unit_rate=Decimal("100.00"),
                quoted_line_total=Decimal("10000.00"),
                matched_sor_code="TS-BLDG-WTP-01",
            ),
            QuotationLineItem(
                line_id="L4",
                description="Bundled concealed plumbing & dampness repair (Bedroom/Bath)",
                room_or_area="Bedroom/Bath",
                quantity=Decimal("1"),
                unit="L.S.",
                unit_rate=Decimal("13200.00"),
                quoted_line_total=Decimal("13200.00"),
                matched_sor_code=None,
            ),
            QuotationLineItem(
                line_id="L5",
                description="Bathroom tile epoxy grouting & joint sealing (Bathroom)",
                room_or_area="Bathroom",
                quantity=Decimal("40"),
                unit="sqft",
                unit_rate=Decimal("75.00"),
                quoted_line_total=Decimal("3000.00"),
                matched_sor_code="TS-BLDG-GRT-01",
            ),
        ],
    )


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    """Return service health, model routing configuration, and SoR dataset status."""
    cfg = get_settings()
    records = list_records()
    edition = records[0].edition if records else "Telangana SoR 2026-27"
    record_status = records[0].record_status.value if records else "synthetic_mvp_benchmark"

    return {
        "status": "ok",
        "service": "gharaudit-ai",
        "version": APP_VERSION,
        "orchestrator_model": cfg.ORCHESTRATOR_MODEL,
        "orchestrator_thinking_level": cfg.get_thinking_level_for_role("orchestrator"),
        "subagent_model": cfg.SUBAGENT_MODEL,
        "subagent_thinking_level": cfg.get_thinking_level_for_role("subagent"),
        "gemini_configured": bool(cfg.GEMINI_API_KEY and cfg.GEMINI_API_KEY.strip()),
        "sor_records_loaded": len(records),
        "sor_edition": edition,
        "sor_record_status": record_status,
    }


@app.get("/api/v1/sor")
def get_sor_rate_card() -> dict[str, Any]:
    """Return all loaded Telangana SoR 2026-27 benchmark records with provenance metadata."""
    records = list_records()
    edition = records[0].edition if records else "Telangana SoR 2026-27"
    source_url = records[0].source_url if records else "https://pred.telangana.gov.in/ssr.php"
    record_status = records[0].record_status.value if records else "synthetic_mvp_benchmark"

    return {
        "edition": edition,
        "source_url": source_url,
        "record_status": record_status,
        "count": len(records),
        "items": [record.model_dump(mode="json") for record in records],
    }


@app.get("/api/v1/demo/hyd-001")
def get_hyd001_demo_audit() -> dict[str, Any]:
    """Run live deterministic Decimal pricing audit on the HYD-001 synthetic demo quotation."""
    quotation = _build_hyd001_quotation()
    sor_lookup: dict[str, SoRRecord | None] = {}
    for line in quotation.lines:
        sor_lookup[line.line_id] = (
            get_by_code(line.matched_sor_code) if line.matched_sor_code else None
        )

    audit_summary = audit_quotation(quotation, sor_lookup=sor_lookup, zone=Zone.GHMC)

    evidence_by_line: dict[str, tuple[bool, str]] = {
        "L1": (
            True,
            "Supported by bedroom wall photos showing peeling paint and moisture discoloration.",
        ),
        "L2": (
            True,
            "Supported by bedroom wall photos showing exposed plaster requiring putty and primer prep.",
        ),
        "L3": (
            True,
            "Supported by damp moisture stain on bedroom wall, though quoted rate is far above SoR range.",
        ),
        "L4": (
            True,
            "Dampness is visible on the bedroom wall, but bundled lump-sum plumbing scope lacks itemized breakdown or concealed-pipe evidence.",
        ),
        "L5": (
            False,
            "Fairly priced per Telangana SoR 2026-27, but NOT supported by the submitted bedroom inspection photos (no bathroom tile/grout evidence provided).",
        ),
    }

    line_by_id = {line.line_id: line for line in quotation.lines}
    line_audits: list[dict[str, Any]] = []
    unsupported_by_evidence_count = 0

    for res in audit_summary.line_results:
        orig = line_by_id[res.line_id]
        breakdown = res.effective_rate_breakdown
        evidence_supported, evidence_note = evidence_by_line.get(
            res.line_id, (True, "Supported by submitted inspection evidence.")
        )
        if not evidence_supported:
            unsupported_by_evidence_count += 1

        line_audits.append(
            {
                "line_id": res.line_id,
                "description": res.description,
                "room": orig.room_or_area,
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
                "evidence_supported": evidence_supported,
                "evidence_note": evidence_note,
                "explanation": res.rationale,
            }
        )

    arith = audit_summary.arithmetic_check
    kpis = audit_summary.kpis

    return {
        "property_id": "HYD-001",
        "property_name": "Banjara Hills 2BHK — Unit 4B (Synthetic Demo)",
        "city": "Hyderabad",
        "zone": "GHMC",
        "currency": "INR",
        "is_synthetic_demo": True,
        "sor_record_status": "synthetic_mvp_benchmark",
        "disclaimer": (
            "Synthetic MVP demonstration benchmarked deterministically against synthetic "
            "Telangana SoR 2026-27 (GHMC) reference rates. Verify official rates against "
            "published Telangana SoR documents before final settlement; the property owner "
            "makes all final scope and pricing decisions."
        ),
        "media": {
            "baseline_wall_url": "/api/media/demo/hyd001_baseline_wall.png",
            "current_wall_url": "/api/media/demo/hyd001_current_wall.png",
            "blurry_fixture_url": "/api/media/demo/hyd001_blurry_fixture.png",
            "quotation_pdf_url": "/api/media/demo/hyd001_contractor_quote_30000.pdf",
            "bad_math_pdf_url": "/api/media/demo/hyd001_bad_math_quote.pdf",
        },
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
    }
