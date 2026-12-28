"""Gemini multimodal inspection, quotation extraction, and clarification drafting service.

Uses `google-genai` with `settings.SUBAGENT_MODEL` (`gemini-4-hydrogen`) and fixed
`get_thinking_config("subagent")` (`HIGH`) when `GEMINI_API_KEY` is configured and
`use_live_gemini=True`. Always falls back gracefully to explicitly labeled
`synthetic_replay` mode (`is_synthetic=True`) when the API key is unset or an API
error occurs.

Core Principle: Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from io import BytesIO
from typing import Any

from PIL import Image, ImageFilter, ImageStat

from app.config import get_settings, get_thinking_config

logger = logging.getLogger(__name__)

# Empirical center-cropped 3x3 Laplacian variance threshold separating blurred
# evidence (e.g. hyd001_blurry_fixture.png ~246.7) from clear photos (>1400).
LAPLACIAN_SHARPNESS_THRESHOLD = 600.0

BLURRY_HINT_TOKENS = ("blurry", "blurred", "low_quality", "low-quality", "unclear", "out_of_focus")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _is_live_gemini_enabled(use_live_gemini: bool) -> bool:
    cfg = get_settings()
    return bool(use_live_gemini and cfg.GEMINI_API_KEY and cfg.GEMINI_API_KEY.strip())


def _guess_mime_type(filename: str, data: bytes) -> str:
    lower = (filename or "").lower()
    if lower.endswith(".pdf") or data.startswith(b"%PDF"):
        return "application/pdf"
    if lower.endswith(".png") or data.startswith(b"\x89PNG"):
        return "image/png"
    if lower.endswith((".jpg", ".jpeg")) or data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if lower.endswith(".webp"):
        return "image/webp"
    return "application/octet-stream"


def compute_image_sharpness(image_bytes: bytes | None) -> float | None:
    """Compute center-cropped 3x3 Laplacian edge variance as a sharpness proxy.

    Excludes top/bottom 12% bands so synthetic overlays or camera timestamps do
    not mask a blurry central subject.
    """
    if not image_bytes:
        return None
    try:
        with Image.open(BytesIO(image_bytes)) as img:
            gray = img.convert("L")
            width, height = gray.size
            if height >= 200:
                top = int(height * 0.12)
                bottom = int(height * 0.88)
                roi = gray.crop((0, top, width, bottom))
            else:
                roi = gray
            laplacian = roi.filter(
                ImageFilter.Kernel(
                    size=(3, 3),
                    kernel=(-1, -1, -1, -1, 8, -1, -1, -1, -1),
                    scale=1,
                    offset=0,
                )
            )
            variance = float(ImageStat.Stat(laplacian).var[0])
            return round(variance, 2)
    except Exception:
        return None


def _has_blurry_filename_hint(filename_hint: str) -> bool:
    lower = (filename_hint or "").lower()
    return any(token in lower for token in BLURRY_HINT_TOKENS)


def _build_low_quality_assessment(
    room_name: str,
    filename_hint: str,
    sharpness_score: float | None,
    analysis_mode: str = "synthetic_replay",
    is_synthetic: bool = True,
    extra_reason: str | None = None,
) -> dict[str, Any]:
    """Build Case 4 honest low-quality / ambiguous evidence response."""
    uncertainty_note = (
        extra_reason
        or (
            "Submitted image is too blurry, out of focus, or visually ambiguous "
            "(or shows a room/fixture mismatch) to reliably assess surface defects. "
            "GharAudit AI does not infer concealed structural damage, underlying "
            "plumbing leak causes, or tenant responsibility from unclear photos."
        )
    )
    recommended_next = (
        f"Capture clear, well-lit, in-focus photos of the {room_name} from the same "
        "camera angle and distance as the baseline photo (one wide shot 1.5–2 m back "
        "plus one sharp close-up of the affected area)."
    )
    finding = {
        "finding_id": "F-LOW-01",
        "room": room_name,
        "defect_type": "unable_to_assess",
        "description": (
            "Visual evidence quality is too low or ambiguous to confirm surface defects "
            "or compare against the baseline."
        ),
        "visible_change_from_baseline": (
            "Unable to verify visible change from baseline due to insufficient image clarity."
        ),
        "severity": "unknown",
        "evidence_quality": "low",
        "evidence_reference": filename_hint or "uploaded_current_photo",
        "uncertainty_note": uncertainty_note,
        "recommended_next_inspection": recommended_next,
        "analysis_mode": analysis_mode,
        "is_synthetic": is_synthetic,
    }
    return {
        "analysis_mode": analysis_mode,
        "execution_mode": "live_gemini" if analysis_mode == "live_gemini" else "synthetic_fallback",
        "is_synthetic": is_synthetic,
        "evidence_quality": "low",
        "room": room_name,
        "sharpness_score": sharpness_score,
        "findings": [finding],
        "summary": (
            "Unable to assess defects due to low-quality or ambiguous visual evidence. "
            "No concealed damage, leak cause, or responsibility was inferred."
        ),
        "uncertainty_note": uncertainty_note,
        "recommended_next_inspection": recommended_next,
    }


def _build_synthetic_hyd001_findings(
    room_name: str,
    filename_hint: str,
    sharpness_score: float | None,
    fallback_reason: str | None = None,
) -> dict[str, Any]:
    """Return structured HYD-001 synthetic replay findings for clear bedroom wall comparison."""
    ref = filename_hint or "hyd001_current_wall.png vs hyd001_baseline_wall.png"
    findings = [
        {
            "finding_id": "F1",
            "room": room_name,
            "defect_type": "dampness_moisture_patch",
            "description": (
                f"Visible dampness and brownish moisture discoloration patch on the lower-left "
                f"{room_name} wall above the skirting."
            ),
            "visible_change_from_baseline": (
                "Clean uniform cream plaster wall in baseline now shows a distinct dark moisture "
                "stain covering approximately 15–20 sq.ft of the lower wall."
            ),
            "severity": "medium",
            "evidence_quality": "high",
            "evidence_reference": ref,
            "uncertainty_note": (
                "Surface moisture staining is clearly visible, but the underlying source "
                "(e.g., concealed pipe seepage vs exterior rainwater ingress) cannot be confirmed "
                "from surface photographs alone."
            ),
            "recommended_next_inspection": (
                "Check moisture levels with a pinless moisture meter and inspect the adjacent "
                "bathroom wall/grout joints before authorizing concealed plumbing excavation."
            ),
            "analysis_mode": "synthetic_replay",
            "is_synthetic": True,
        },
        {
            "finding_id": "F2",
            "room": room_name,
            "defect_type": "peeling_acrylic_paint",
            "description": (
                f"Blistering and peeling acrylic emulsion paint across the damp zone of the "
                f"{room_name} wall, exposing underlying putty and grey plaster."
            ),
            "visible_change_from_baseline": (
                "Intact painted surface in baseline now exhibits multiple flaked and peeled paint "
                "patches requiring scraping, putty/primer preparation, and repainting."
            ),
            "severity": "medium",
            "evidence_quality": "high",
            "evidence_reference": ref,
            "uncertainty_note": (
                "Repainting should only proceed after confirming the wall substrate is dry; "
                "surface photos do not establish tenant vs building-maintenance responsibility."
            ),
            "recommended_next_inspection": (
                "Verify wall dryness after drying out and confirm exact paintable sq.ft area "
                "with a tape measure."
            ),
            "analysis_mode": "synthetic_replay",
            "is_synthetic": True,
        },
        {
            "finding_id": "F3",
            "room": room_name,
            "defect_type": "hairline_surface_plaster_crack",
            "description": (
                f"Hairline surface plaster cracks branching diagonally near the window corner "
                f"and upper edge of the damp patch in the {room_name}."
            ),
            "visible_change_from_baseline": (
                "No visible cracks in baseline; fine surface plaster lines are now visible "
                "near the window frame."
            ),
            "severity": "low",
            "evidence_quality": "high",
            "evidence_reference": ref,
            "uncertainty_note": (
                "Visible cracks appear superficial in the plaster finish; photos alone cannot "
                "confirm or rule out deeper structural movement."
            ),
            "recommended_next_inspection": (
                "Monitor crack width and verify whether cracks are confined to the skim/plaster "
                "coat during surface preparation."
            ),
            "analysis_mode": "synthetic_replay",
            "is_synthetic": True,
        },
    ]

    result: dict[str, Any] = {
        "analysis_mode": "synthetic_replay",
        "execution_mode": "synthetic_fallback",
        "is_synthetic": True,
        "evidence_quality": "high",
        "room": room_name,
        "sharpness_score": sharpness_score,
        "findings": findings,
        "summary": (
            f"Clear baseline-vs-current comparison for {room_name}: observed visible dampness "
            "moisture patch, peeling acrylic paint with exposed plaster, and hairline surface "
            "plaster cracks. No bathroom or concealed-plumbing visual evidence was submitted."
        ),
        "uncertainty_note": (
            "Surface photographs confirm visible wall dampness, paint flaking, and hairline "
            "plaster cracks, but cannot determine concealed plumbing causes or assign tenant blame."
        ),
        "recommended_next_inspection": (
            "Perform an on-site moisture reading and photograph adjacent bathroom tile/grout "
            "areas if plumbing or bathroom repairs are proposed."
        ),
    }
    if fallback_reason:
        result["fallback_reason"] = fallback_reason
    return result


def analyze_inspection_pair(
    baseline_bytes: bytes | None,
    current_bytes: bytes | None,
    room_name: str = "Master Bedroom",
    filename_hint: str = "",
    use_live_gemini: bool = True,
) -> dict[str, Any]:
    """Compare baseline and current inspection photos with strict evidence-honesty rules.

    Detects blurry / low-quality imagery via Pillow Laplacian sharpness variance and
    filename hints (returning Case 4 `unable_to_assess`), and calls Gemini
    (`settings.SUBAGENT_MODEL` + `HIGH` thinking) when configured, with graceful
    fallback to explicitly labeled `synthetic_replay`.
    """
    sharpness_score = compute_image_sharpness(current_bytes or baseline_bytes)

    # Deterministic Case 4 gate: blurry filename hint OR Pillow sharpness below threshold
    is_blurry = _has_blurry_filename_hint(filename_hint) or (
        sharpness_score is not None and sharpness_score < LAPLACIAN_SHARPNESS_THRESHOLD
    )
    if is_blurry:
        return _build_low_quality_assessment(
            room_name=room_name,
            filename_hint=filename_hint,
            sharpness_score=sharpness_score,
            analysis_mode="synthetic_replay",
            is_synthetic=True,
        )

    if _is_live_gemini_enabled(use_live_gemini) and current_bytes:
        try:
            from google import genai
            from google.genai import types

            cfg = get_settings()
            client = genai.Client(api_key=cfg.GEMINI_API_KEY)

            prompt = (
                "You are GharAudit AI's visual inspection analyst for residential properties in Hyderabad.\n"
                f"Room label provided by owner: {room_name}.\n"
                "Compare the baseline (if provided) and current inspection photos.\n"
                "STRICT HONESTY RULES:\n"
                "1. If the photo is blurry, out of focus, too dark, or shows a completely different room/fixture "
                "that cannot be compared, return evidence_quality='low', defect_type='unable_to_assess', "
                "severity='unknown', and a clear recommended_next_inspection.\n"
                "2. ONLY describe visible surface changes. NEVER infer concealed structural damage, exact "
                "internal plumbing leak causes, or tenant responsibility/blame.\n"
                "3. Return ONLY valid JSON with keys:\n"
                "   evidence_quality ('high'|'medium'|'low'), summary (str), uncertainty_note (str), "
                "   recommended_next_inspection (str), findings (list of objects with keys: finding_id, room, "
                "   defect_type, description, visible_change_from_baseline, severity, evidence_quality, "
                "   evidence_reference, uncertainty_note, recommended_next_inspection)."
            )

            parts: list[Any] = [prompt]
            if baseline_bytes:
                parts.append(
                    types.Part.from_bytes(
                        data=baseline_bytes,
                        mime_type=_guess_mime_type("baseline.png", baseline_bytes),
                    )
                )
            parts.append(
                types.Part.from_bytes(
                    data=current_bytes,
                    mime_type=_guess_mime_type(filename_hint or "current.png", current_bytes),
                )
            )

            response = client.models.generate_content(
                model=cfg.SUBAGENT_MODEL,
                contents=parts,
                config=types.GenerateContentConfig(
                    thinking_config=get_thinking_config("subagent"),
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            parsed = json.loads(response.text or "{}")
            findings = parsed.get("findings") or []
            evidence_quality = str(parsed.get("evidence_quality", "medium")).lower()
            for idx, item in enumerate(findings, start=1):
                item.setdefault("finding_id", f"F{idx}")
                item.setdefault("room", room_name)
                item.setdefault("evidence_quality", evidence_quality)
                item["analysis_mode"] = "live_gemini"
                item["is_synthetic"] = False

            if evidence_quality == "low" or (
                findings and all(f.get("defect_type") == "unable_to_assess" for f in findings)
            ):
                return _build_low_quality_assessment(
                    room_name=room_name,
                    filename_hint=filename_hint,
                    sharpness_score=sharpness_score,
                    analysis_mode="live_gemini",
                    is_synthetic=False,
                    extra_reason=parsed.get("uncertainty_note"),
                )

            return {
                "analysis_mode": "live_gemini",
                "execution_mode": "live_gemini",
                "is_synthetic": False,
                "evidence_quality": evidence_quality,
                "room": room_name,
                "sharpness_score": sharpness_score,
                "findings": findings,
                "summary": parsed.get("summary", ""),
                "uncertainty_note": parsed.get("uncertainty_note", ""),
                "recommended_next_inspection": parsed.get("recommended_next_inspection", ""),
            }
        except Exception as exc:
            logger.warning("Live Gemini inspection analysis failed; falling back to synthetic_replay: %s", exc)
            return _build_synthetic_hyd001_findings(
                room_name=room_name,
                filename_hint=filename_hint,
                sharpness_score=sharpness_score,
                fallback_reason=str(exc),
            )

    return _build_synthetic_hyd001_findings(
        room_name=room_name,
        filename_hint=filename_hint,
        sharpness_score=sharpness_score,
    )


def _build_synthetic_hyd001_quotation() -> dict[str, Any]:
    return {
        "quotation_id": "DHW-HYD001-2026",
        "contractor_name": "Deccan Home Works & Interiors (Synthetic Demo)",
        "property_address": "Banjara Hills 2BHK — Unit 4B (Synthetic Demo)",
        "city": "Hyderabad",
        "zone": "ghmc",
        "currency": "INR",
        "quote_date": "2026-08-15",
        "taxes_included_in_line_items": True,
        "additional_taxes": "0.00",
        "other_charges": "0.00",
        "quoted_subtotal": "30000.00",
        "quoted_grand_total": "30000.00",
        "analysis_mode": "synthetic_replay",
        "execution_mode": "synthetic_fallback",
        "is_synthetic": True,
        "lines": [
            {
                "line_id": "L1",
                "description": "Interior wall acrylic emulsion painting (Bedroom)",
                "room": "Bedroom",
                "quantity": "200",
                "unit": "sqft",
                "unit_rate": "11.00",
                "quoted_line_total": "2200.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": "TS-BLDG-PNT-01",
                "source_page_ref": "Page 1, Line L1",
            },
            {
                "line_id": "L2",
                "description": "Wall putty & primer surface preparation (Bedroom)",
                "room": "Bedroom",
                "quantity": "200",
                "unit": "sqft",
                "unit_rate": "8.00",
                "quoted_line_total": "1600.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": "TS-BLDG-PUT-01",
                "source_page_ref": "Page 1, Line L2",
            },
            {
                "line_id": "L3",
                "description": "Damp-proof waterproofing coating (Bedroom)",
                "room": "Bedroom",
                "quantity": "100",
                "unit": "sqft",
                "unit_rate": "100.00",
                "quoted_line_total": "10000.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": "TS-BLDG-WTP-01",
                "source_page_ref": "Page 1, Line L3",
            },
            {
                "line_id": "L4",
                "description": "Bundled concealed plumbing & dampness repair (Bedroom/Bath)",
                "room": "Bedroom/Bath",
                "quantity": "1",
                "unit": "L.S.",
                "unit_rate": "13200.00",
                "quoted_line_total": "13200.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": None,
                "source_page_ref": "Page 1, Line L4",
            },
            {
                "line_id": "L5",
                "description": "Bathroom tile epoxy grouting & joint sealing (Bathroom)",
                "room": "Bathroom",
                "quantity": "40",
                "unit": "sqft",
                "unit_rate": "75.00",
                "quoted_line_total": "3000.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": "TS-BLDG-GRT-01",
                "source_page_ref": "Page 1, Line L5",
            },
        ],
    }


def _build_synthetic_bad_math_quotation() -> dict[str, Any]:
    return {
        "quotation_id": "DHW-HYD001-BADMATH",
        "contractor_name": "Deccan Home Works & Interiors (Synthetic Case 5)",
        "property_address": "Banjara Hills 2BHK — Unit 4B (Synthetic Demo)",
        "city": "Hyderabad",
        "zone": "ghmc",
        "currency": "INR",
        "quote_date": "2026-08-15",
        "taxes_included_in_line_items": True,
        "additional_taxes": "0.00",
        "other_charges": "0.00",
        "quoted_subtotal": "7500.00",
        "quoted_grand_total": "8900.00",
        "analysis_mode": "synthetic_replay",
        "execution_mode": "synthetic_fallback",
        "is_synthetic": True,
        "lines": [
            {
                "line_id": "M1",
                "description": "Interior wall painting (Bedroom)",
                "room": "Bedroom",
                "quantity": "200",
                "unit": "sqft",
                "unit_rate": "11.00",
                "quoted_line_total": "2800.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": "TS-BLDG-PNT-01",
                "source_page_ref": "Page 1, Line M1",
            },
            {
                "line_id": "M2",
                "description": "Damp-proof coating (Bedroom)",
                "room": "Bedroom",
                "quantity": "100",
                "unit": "sqft",
                "unit_rate": "35.00",
                "quoted_line_total": "3500.00",
                "labour_amount": None,
                "material_amount": None,
                "suggested_sor_code": "TS-BLDG-WTP-01",
                "source_page_ref": "Page 1, Line M2",
            },
        ],
    }


def extract_quotation_document(
    file_bytes: bytes | None = None,
    filename: str = "",
    demo_case: str | None = None,
    use_live_gemini: bool = True,
) -> dict[str, Any]:
    """Extract structured contractor quotation line items from a PDF or image.

    Uses Gemini (`settings.SUBAGENT_MODEL` + `HIGH` thinking) when configured and
    `file_bytes` are supplied, with graceful fallback to `synthetic_replay`.
    """
    lower_name = (filename or "").lower()
    is_bad_math = (
        (demo_case or "").lower() in {"bad-math", "bad_math", "case5"}
        or "bad_math" in lower_name
        or "bad-math" in lower_name
    )

    if _is_live_gemini_enabled(use_live_gemini) and file_bytes and not demo_case:
        try:
            from google import genai
            from google.genai import types

            from app.pricing.rate_card import list_records

            cfg = get_settings()
            client = genai.Client(api_key=cfg.GEMINI_API_KEY)
            sor_catalog = "\n".join(
                f"- {r.item_code} ({r.unit}): {r.official_description}"
                for r in list_records()
            )
            prompt = (
                "Extract the contractor repair quotation verbatim into JSON. "
                "Do NOT fix arithmetic errors — preserve exact stated quantities, unit_rates, "
                "quoted_line_total, quoted_subtotal, additional_taxes, other_charges, and quoted_grand_total "
                "so Python can verify the math deterministically.\n"
                "For each line item, propose a candidate `suggested_sor_code` ONLY from the Telangana SoR "
                "2026-27 catalog below when the scope clearly matches; set `suggested_sor_code` to null for "
                "bundled, lump-sum (L.S.), or unmatchable items. Never invent an item code.\n"
                f"Available Telangana SoR 2026-27 codes:\n{sor_catalog}\n\n"
                "Return JSON with keys: quotation_id, contractor_name, property_address, city, zone ('ghmc'|'non_ghmc'), "
                "currency ('INR'), quote_date, taxes_included_in_line_items (bool), additional_taxes, other_charges, "
                "quoted_subtotal, quoted_grand_total, and lines (list of objects with keys: line_id, description, room, "
                "quantity, unit, unit_rate, quoted_line_total, labour_amount, material_amount, suggested_sor_code, "
                "source_page_ref)."
            )
            mime_type = _guess_mime_type(filename, file_bytes)
            response = client.models.generate_content(
                model=cfg.SUBAGENT_MODEL,
                contents=[prompt, types.Part.from_bytes(data=file_bytes, mime_type=mime_type)],
                config=types.GenerateContentConfig(
                    thinking_config=get_thinking_config("subagent"),
                    response_mime_type="application/json",
                    temperature=0.0,
                ),
            )
            parsed = json.loads(response.text or "{}")
            parsed["analysis_mode"] = "live_gemini"
            parsed["execution_mode"] = "live_gemini"
            parsed["is_synthetic"] = False
            return parsed
        except Exception as exc:
            logger.warning("Live Gemini quotation extraction failed; falling back to synthetic_replay: %s", exc)
            replay = _build_synthetic_bad_math_quotation() if is_bad_math else _build_synthetic_hyd001_quotation()
            replay["fallback_reason"] = str(exc)
            return replay

    return _build_synthetic_bad_math_quotation() if is_bad_math else _build_synthetic_hyd001_quotation()


def draft_clarification_request(
    audit_payload: dict[str, Any],
    channel: str = "whatsapp",
    owner_name: str = "Property Owner",
    contractor_name: str = "Contractor",
    custom_notes: str = "",
    use_live_gemini: bool = False,
) -> dict[str, Any]:
    """Draft a polite, evidence-grounded clarification request for a revised quotation.

    Never accuses fraud or misconduct, never auto-sends, and cites exact line items
    from the deterministic Python audit.
    """
    normalized_channel = "email" if str(channel).strip().lower() == "email" else "whatsapp"
    property_name = audit_payload.get("property_name") or audit_payload.get("property_id") or "the property"
    summary = audit_payload.get("summary") or {}
    arithmetic = audit_payload.get("arithmetic_check") or {}
    line_audits: list[dict[str, Any]] = audit_payload.get("line_audits") or []

    quoted_total = summary.get("quoted_total", "0.00")

    above_lines = [l for l in line_audits if l.get("pricing_status") == "above_reference_range"]
    clarification_lines = [l for l in line_audits if l.get("pricing_status") == "needs_clarification"]
    unverified_lines = [l for l in line_audits if l.get("pricing_status") == "unverified"]
    unsupported_lines = [l for l in line_audits if l.get("evidence_supported") is False]

    bullets: list[str] = []

    if arithmetic and arithmetic.get("is_valid") is False:
        discrepancies = arithmetic.get("discrepancies") or []
        detail = "; ".join(discrepancies[:3]) if discrepancies else "line totals and grand total do not reconcile"
        bullets.append(
            f"Arithmetic reconciliation: Please re-check the quotation totals ({detail}) and share an updated total."
        )

    for line in above_lines:
        lid = line.get("line_id", "")
        desc = line.get("description", "Item")
        q_tot = line.get("quoted_line_total", "")
        b_low = line.get("band_low")
        b_high = line.get("band_high")
        code = line.get("sor_item_code") or "Telangana SoR 2026-27"
        range_text = f"INR {b_low}–INR {b_high}" if b_low and b_high else "the Telangana SoR 2026-27 GHMC reference range"
        bullets.append(
            f"[{lid}] {desc}: Quoted at INR {q_tot}, which is above {range_text} ({code}). "
            "Could you please share the material brand/specification, coat count, and itemized rate breakdown?"
        )

    for line in clarification_lines:
        lid = line.get("line_id", "")
        desc = line.get("description", "Item")
        q_tot = line.get("quoted_line_total", "")
        bullets.append(
            f"[{lid}] {desc}: Listed as INR {q_tot} ({line.get('quoted_unit') or 'L.S.'}). "
            "Could you please break this bundled scope into measured quantities, units, and unit rates?"
        )

    for line in unverified_lines:
        lid = line.get("line_id", "")
        desc = line.get("description", "Item")
        q_tot = line.get("quoted_line_total", "")
        bullets.append(
            f"[{lid}] {desc}: Quoted at INR {q_tot}. Please provide material specifications and a brief rate breakdown."
        )

    for line in unsupported_lines:
        lid = line.get("line_id", "")
        desc = line.get("description", "Item")
        q_tot = line.get("quoted_line_total", "")
        bullets.append(
            f"[{lid}] {desc} (INR {q_tot}): This item is not visible in our current inspection photos. "
            "Please share clear site photos confirming this work is required, or remove it from the revised quote."
        )

    if not bullets:
        bullets.append(
            "All measured line items appear aligned with Telangana SoR 2026-27 GHMC reference ranges. "
            "Please confirm material brands, warranty terms, and work schedule before we proceed."
        )

    if custom_notes and custom_notes.strip():
        bullets.append(f"Additional note: {custom_notes.strip()}")

    if normalized_channel == "email":
        bullet_block = "\n".join(f"  {idx}. {text}" for idx, text in enumerate(bullets, start=1))
        draft_text = (
            f"Subject: Request for Clarification & Revised Repair Quotation — {property_name}\n\n"
            f"Dear {contractor_name},\n\n"
            f"Thank you for sharing the repair quotation (total INR {quoted_total}) for {property_name}. "
            "Before we approve the scope and schedule the work, could you please review and clarify "
            "the following specific items?\n\n"
            f"{bullet_block}\n\n"
            "Once we receive the itemized breakdown and supporting photos, we will review and confirm "
            "the final scope promptly.\n\n"
            f"Best regards,\n{owner_name}"
        )
    else:
        bullet_block = "\n".join(f"- {text}" for text in bullets)
        draft_text = (
            f"Hi {contractor_name}, thanks for sharing the quotation (INR {quoted_total}) for {property_name}. "
            "Before finalizing, could you please clarify a few items and share a revised quote?\n\n"
            f"{bullet_block}\n\n"
            f"Thanks — {owner_name}"
        )

    return {
        "channel": normalized_channel,
        "draft_text": draft_text,
        "updated_at": _utc_now_iso(),
        "analysis_mode": "synthetic_replay",
        "is_synthetic": True,
    }
