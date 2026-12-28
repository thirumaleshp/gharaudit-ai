"""Google ADK LlmAgent orchestrator and deterministic 5-tool audit pipeline for GharAudit AI.

Core Principle: Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.
"""

from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from typing import Any

from google.adk.agents import LlmAgent
from google.genai import types

from app.agent.tools import (
    ADK_TOOLS,
    audit_quotation,
    compare_inspections,
    extract_quotation,
    generate_repair_request,
    lookup_telangana_sor,
)
from app.config import get_settings, get_thinking_config

settings = get_settings()

ORCHESTRATOR_SYSTEM_INSTRUCTION = """You are GharAudit AI, a calm, evidence-grounded property inspection and repair quotation audit orchestrator for Hyderabad, Telangana.

Core Principle:
- Gemini understands the evidence.
- Python verifies the numbers.
- The owner makes the decision.

Operating Rules:
1. Always invoke `compare_inspections` to examine baseline vs current photos and NEVER infer concealed structural damage, underlying plumbing leak causes, or tenant blame from blurry or ambiguous images.
2. Always invoke `extract_quotation` to parse contractor quotation lines without altering stated numbers.
3. Always invoke `lookup_telangana_sor` to retrieve official Telangana SoR 2026-27 (GHMC) reference rates.
4. Always invoke `audit_quotation` so deterministic Python `Decimal` math checks line arithmetic, unit conversions, GHMC +40% labour locality allowance, +13.615% OH&P, and -15%/+25% reference bands.
5. Always invoke `generate_repair_request` to draft a polite, non-accusatory clarification request for the owner to review before sending. Never auto-send messages.
"""

gharaudit_orchestrator = LlmAgent(
    name="gharaudit_orchestrator",
    model=settings.ORCHESTRATOR_MODEL,
    description=(
        "GharAudit AI orchestrator coordinating visual inspection analysis, quotation extraction, "
        "Telangana SoR 2026-27 lookup, deterministic Decimal pricing audit, and polite clarification drafting."
    ),
    instruction=ORCHESTRATOR_SYSTEM_INSTRUCTION,
    generate_content_config=types.GenerateContentConfig(
        thinking_config=get_thinking_config("orchestrator"),
    ),
    tools=ADK_TOOLS,
)

DEFAULT_DISCLAIMER = (
    "Synthetic MVP demonstration benchmarked deterministically against synthetic "
    "Telangana SoR 2026-27 (GHMC) reference rates. Verify official rates against "
    "published Telangana SoR documents before final settlement; the property owner "
    "makes all final scope and pricing decisions."
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _trace_entry(
    tool_name: str,
    status: str,
    start_ts: float,
    summary: str,
) -> dict[str, Any]:
    duration_ms = max(1, int((time.perf_counter() - start_ts) * 1000))
    return {
        "tool_name": tool_name,
        "status": status,
        "duration_ms": duration_ms,
        "summary": summary,
    }


def run_full_audit_pipeline(
    property_id: str,
    property_name: str,
    city: str = "Hyderabad",
    zone: str = "GHMC",
    audit_id: str | None = None,
    inspection_findings: list[dict[str, Any]] | None = None,
    quotation_data: dict[str, Any] | None = None,
    media: dict[str, Any] | None = None,
    is_synthetic_demo: bool = False,
    analysis_mode: str = "synthetic_replay",
    contractor_name: str | None = None,
    owner_name: str = "Property Owner",
    use_live_gemini: bool = False,
) -> dict[str, Any]:
    """Execute all 5 GharAudit AI ADK tools in deterministic sequence and return full AuditDetail.

    When `inspection_findings` or `quotation_data` are already provided (e.g., from
    interactive owner review / editing in the UI), those verified inputs are used while
    still recording a transparent 5-step `tool_trace`.
    """
    tool_trace: list[dict[str, Any]] = []
    effective_mode = analysis_mode

    # 1. compare_inspections
    t0 = time.perf_counter()
    if inspection_findings is not None:
        findings = inspection_findings
        tool_trace.append(
            _trace_entry(
                "compare_inspections",
                "completed",
                t0,
                f"Validated {len(findings)} owner-reviewed inspection finding(s).",
            )
        )
    else:
        comp = compare_inspections(room_name="Master Bedroom", use_live_gemini=use_live_gemini)
        findings = comp.get("findings") or []
        effective_mode = comp.get("analysis_mode", effective_mode)
        tool_trace.append(
            _trace_entry(
                "compare_inspections",
                "completed",
                t0,
                f"Extracted {len(findings)} finding(s) (evidence_quality={comp.get('evidence_quality', 'high')}, mode={effective_mode}).",
            )
        )

    # 2. extract_quotation
    t1 = time.perf_counter()
    if quotation_data is not None:
        extracted_quote = dict(quotation_data)
        extracted_quote.setdefault("analysis_mode", effective_mode)
        extracted_quote.setdefault("is_synthetic", effective_mode != "live_gemini")
        tool_trace.append(
            _trace_entry(
                "extract_quotation",
                "completed",
                t1,
                f"Loaded {len(extracted_quote.get('lines') or [])} owner-confirmed quotation line(s).",
            )
        )
    else:
        extracted_quote = extract_quotation(demo_case="hyd-001", use_live_gemini=use_live_gemini)
        tool_trace.append(
            _trace_entry(
                "extract_quotation",
                "completed",
                t1,
                f"Extracted {len(extracted_quote.get('lines') or [])} quotation line(s) totaling INR {extracted_quote.get('quoted_grand_total')}.",
            )
        )

    # 3. lookup_telangana_sor
    t2 = time.perf_counter()
    referenced_codes = sorted(
        {
            str(ln.get("matched_sor_code") or ln.get("suggested_sor_code") or ln.get("sor_item_code"))
            for ln in (extracted_quote.get("lines") or [])
            if (ln.get("matched_sor_code") or ln.get("suggested_sor_code") or ln.get("sor_item_code"))
        }
    )
    matched_count = 0
    for code in referenced_codes:
        res = lookup_telangana_sor(item_code=code)
        matched_count += res.get("count", 0)
    if not referenced_codes:
        all_sor = lookup_telangana_sor()
        sor_summary = f"Loaded {all_sor.get('count', 0)} Telangana SoR 2026-27 GHMC reference record(s)."
    else:
        sor_summary = (
            f"Resolved {matched_count}/{len(referenced_codes)} Telangana SoR 2026-27 GHMC "
            f"reference code(s): {', '.join(referenced_codes)}."
        )
    tool_trace.append(_trace_entry("lookup_telangana_sor", "completed", t2, sor_summary))

    # 4. audit_quotation (pure Decimal Python engine)
    t3 = time.perf_counter()
    audit_res = audit_quotation(
        quotation_data=extracted_quote,
        inspection_findings=findings,
        zone=zone,
    )
    summary_kpis = audit_res["summary"]
    tool_trace.append(
        _trace_entry(
            "audit_quotation",
            "completed",
            t3,
            (
                f"Verified {summary_kpis['total_lines']} lines in pure Decimal: "
                f"INR {summary_kpis['quoted_total']} quoted, INR {summary_kpis['flagged_amount']} flagged "
                f"({summary_kpis['above_range_count']} above range, {summary_kpis['needs_clarification_count']} clarification, "
                f"{summary_kpis['unsupported_by_evidence_count']} unsupported by photos)."
            ),
        )
    )

    resolved_contractor = (
        contractor_name
        or extracted_quote.get("contractor_name")
        or "Contractor"
    )
    audit_payload_for_draft = {
        "property_id": property_id,
        "property_name": property_name,
        "summary": audit_res["summary"],
        "arithmetic_check": audit_res["arithmetic_check"],
        "line_audits": audit_res["line_audits"],
    }

    # 5. generate_repair_request (both WhatsApp & Email drafts)
    t4 = time.perf_counter()
    whatsapp_draft = generate_repair_request(
        audit_payload=audit_payload_for_draft,
        channel="whatsapp",
        owner_name=owner_name,
        contractor_name=resolved_contractor,
    )
    email_draft = generate_repair_request(
        audit_payload=audit_payload_for_draft,
        channel="email",
        owner_name=owner_name,
        contractor_name=resolved_contractor,
    )
    tool_trace.append(
        _trace_entry(
            "generate_repair_request",
            "completed",
            t4,
            "Drafted polite, evidence-grounded WhatsApp and Email clarification requests (owner review required).",
        )
    )

    final_audit_id = audit_id or f"aud-{uuid.uuid4().hex[:8]}"
    created_at = _utc_now_iso()

    default_media = media or {
        "baseline_wall_url": "/api/media/demo/hyd001_baseline_wall.png",
        "current_wall_url": "/api/media/demo/hyd001_current_wall.png",
        "blurry_fixture_url": "/api/media/demo/hyd001_blurry_fixture.png",
        "quotation_pdf_url": "/api/media/demo/hyd001_contractor_quote_30000.pdf",
        "bad_math_pdf_url": "/api/media/demo/hyd001_bad_math_quote.pdf",
    }

    return {
        "audit_id": final_audit_id,
        "created_at": created_at,
        "analysis_mode": effective_mode,
        "execution_mode": "live_gemini" if effective_mode == "live_gemini" else "synthetic_fallback",
        "property_id": property_id,
        "property_name": property_name,
        "city": city,
        "zone": zone.upper() if zone.lower() == "ghmc" else "NON_GHMC",
        "currency": str(extracted_quote.get("currency") or "INR"),
        "is_synthetic_demo": is_synthetic_demo,
        "sor_record_status": "synthetic_mvp_benchmark",
        "disclaimer": DEFAULT_DISCLAIMER,
        "media": default_media,
        "arithmetic_check": audit_res["arithmetic_check"],
        "summary": audit_res["summary"],
        "line_audits": audit_res["line_audits"],
        "inspection_findings": findings,
        "extracted_quotation": extracted_quote,
        "tool_trace": tool_trace,
        "repair_request_draft": {
            "whatsapp": whatsapp_draft["draft_text"],
            "email": email_draft["draft_text"],
            "updated_at": whatsapp_draft["updated_at"],
        },
        "sor_sources": audit_res["sor_sources"],
    }
