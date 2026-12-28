"""Standalone Live Gemini 4 Smoke Test for GharAudit AI.

NOT run during offline pytest unless GEMINI_API_KEY is explicitly configured.
Feeds the HYD-001 baseline wall, current damp wall, blurry low-quality fixture,
and INR 30,000 contractor quotation PDF through the real `gemini-4-hydrogen` (HIGH)
+ ADK `gemini-4-neon` (MEDIUM) + deterministic Python Decimal pricing pipeline.

Usage (PowerShell):
    cd C:\\Users\\thiru\\Projects\\gharaudit-ai\\backend
    $env:PYTHONPATH = "."
    .\\.venv\\Scripts\\python.exe scripts\\test_live_gemini.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from app.agent.orchestrator import gharaudit_orchestrator, run_full_audit_pipeline
from app.config import get_settings
from app.services.gemini_service import analyze_inspection_pair, extract_quotation_document


def _resolve_asset(demo_dir: Path, candidates: list[str]) -> Path:
    for name in candidates:
        path = demo_dir / name
        if path.exists():
            return path
    raise FileNotFoundError(
        f"None of {candidates} found in {demo_dir}. Run scripts/generate_demo_assets.py first."
    )


def main() -> int:
    cfg = get_settings()
    if not (cfg.GEMINI_API_KEY and cfg.GEMINI_API_KEY.strip()):
        print("SKIPPED: GEMINI_API_KEY is not set in environment or .env.")
        return 0

    print("=== GharAudit AI — Live Gemini 4 Smoke Test ===")
    print(
        f"Orchestrator : {gharaudit_orchestrator.model} "
        f"(thinking_level={cfg.get_thinking_level_for_role('orchestrator')})"
    )
    print(
        f"Subagents    : {cfg.SUBAGENT_MODEL} "
        f"(thinking_level={cfg.get_thinking_level_for_role('subagent')})"
    )
    print(f"ADK Tools    : {[t.name for t in gharaudit_orchestrator.tools]}")
    print()

    demo_dir = cfg.DEMO_MEDIA_DIR
    baseline_path = _resolve_asset(
        demo_dir, ["hyd_001_baseline_bedroom.png", "hyd001_baseline_wall.png"]
    )
    current_path = _resolve_asset(
        demo_dir, ["hyd_001_current_bedroom.png", "hyd001_current_wall.png"]
    )
    blurry_path = _resolve_asset(
        demo_dir, ["hyd_001_blurry_mismatched.png", "hyd001_blurry_fixture.png"]
    )
    quote_pdf_path = _resolve_asset(
        demo_dir, ["hyd_001_quotation_30000.pdf", "hyd001_contractor_quote_30000.pdf"]
    )

    baseline_bytes = baseline_path.read_bytes()
    current_bytes = current_path.read_bytes()
    blurry_bytes = blurry_path.read_bytes()
    quote_pdf_bytes = quote_pdf_path.read_bytes()

    # 1. Clear baseline vs current bedroom wall comparison (live Gemini 4 Hydrogen)
    print("1) Live Inspection Comparison (Baseline vs Current Bedroom Wall)...")
    comp_clear = analyze_inspection_pair(
        baseline_bytes=baseline_bytes,
        current_bytes=current_bytes,
        room_name="Master Bedroom",
        filename_hint=current_path.name,
        use_live_gemini=True,
    )
    print(
        f"   execution_mode={comp_clear.get('execution_mode')} | "
        f"evidence_quality={comp_clear.get('evidence_quality')} | "
        f"findings={len(comp_clear.get('findings') or [])}"
    )
    if comp_clear.get("fallback_reason"):
        print(f"   fallback_reason={comp_clear['fallback_reason']}")

    # 2. Blurry / low-quality fixture comparison (Case 4 honesty gate)
    print("2) Case 4 Blurry Fixture Check...")
    comp_blurry = analyze_inspection_pair(
        baseline_bytes=baseline_bytes,
        current_bytes=blurry_bytes,
        room_name="Master Bedroom",
        filename_hint=blurry_path.name,
        use_live_gemini=True,
    )
    blurry_defects = [f.get("defect_type") for f in (comp_blurry.get("findings") or [])]
    print(
        f"   execution_mode={comp_blurry.get('execution_mode')} | "
        f"evidence_quality={comp_blurry.get('evidence_quality')} | "
        f"sharpness={comp_blurry.get('sharpness_score')} | defects={blurry_defects}"
    )

    # 3. Live PDF quotation extraction (live Gemini 4 Hydrogen)
    print("3) Live Quotation PDF Extraction (INR 30,000 Quote)...")
    extracted = extract_quotation_document(
        file_bytes=quote_pdf_bytes,
        filename=quote_pdf_path.name,
        demo_case=None,
        use_live_gemini=True,
    )
    print(
        f"   execution_mode={extracted.get('execution_mode')} | "
        f"lines={len(extracted.get('lines') or [])} | "
        f"quoted_grand_total=INR {extracted.get('quoted_grand_total')}"
    )
    if extracted.get("fallback_reason"):
        print(f"   fallback_reason={extracted['fallback_reason']}")
    for ln in extracted.get("lines") or []:
        print(
            f"   - {ln.get('line_id')}: {ln.get('description')} | "
            f"{ln.get('quantity')} {ln.get('unit')} @ INR {ln.get('unit_rate')} = INR {ln.get('quoted_line_total')}"
        )

    # 4. Full ADK 5-tool deterministic audit pipeline
    print("\n4) Running Full ADK + Python Decimal Audit Pipeline...")
    audit = run_full_audit_pipeline(
        property_id="HYD-001",
        property_name="Banjara Hills 2BHK — Unit 4B (Live Smoke Test)",
        city="Hyderabad",
        zone="GHMC",
        inspection_findings=comp_clear.get("findings") or [],
        quotation_data=extracted,
        is_synthetic_demo=True,
        analysis_mode=extracted.get("analysis_mode", "synthetic_replay"),
    )

    print("\n=== Arithmetic Check ===")
    print(json.dumps(audit["arithmetic_check"], indent=2))

    print("\n=== ADK Tool Call Trace ===")
    for step in audit["tool_trace"]:
        print(
            f"  [{step['status']}] {step['tool_name']} ({step['duration_ms']} ms): {step['summary']}"
        )

    print("\n=== Final Python-Verified INR Summary ===")
    print(json.dumps(audit["summary"], indent=2))
    print(f"\nOverall execution_mode: {audit['execution_mode']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
