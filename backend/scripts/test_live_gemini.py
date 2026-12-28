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

import asyncio
import json
import os
import sys
from pathlib import Path

from google.adk.agents.live_request_queue import LiveRequestQueue
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from app.agent.live_inspector import LiveSessionState, build_live_inspector_agent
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

    # 5. Live Gemini 4 Live ADK Bidi-Streaming Test
    print(f"\n5) Live Gemini 4 Live ADK Bidi-Streaming Test ({cfg.LIVE_MODEL})...")
    asyncio.run(_run_live_bidi_smoke_test(cfg.GEMINI_API_KEY, current_bytes))
    return 0


async def _run_live_bidi_smoke_test(api_key: str, image_bytes: bytes) -> None:
    import io
    from PIL import Image

    os.environ.setdefault("GEMINI_API_KEY", api_key)

    # Convert PNG demo asset to real JPEG bytes matching image/jpeg realtime frames
    buf = io.BytesIO()
    with Image.open(io.BytesIO(image_bytes)) as img:
        img.convert("RGB").save(buf, format="JPEG", quality=80)
    jpeg_bytes = buf.getvalue()

    state = LiveSessionState(
        session_id="smoke_live_01",
        property_id="HYD-001",
        latest_frame_bytes=jpeg_bytes,
    )
    agent, run_config = build_live_inspector_agent(state)
    session_service = InMemorySessionService()
    app_name = "gharaudit_live_smoke"
    user_id = "smoke_owner"
    await session_service.create_session(
        app_name=app_name,
        user_id=user_id,
        session_id=state.session_id,
    )
    runner = Runner(app_name=app_name, agent=agent, session_service=session_service)
    live_queue = LiveRequestQueue()

    audio_chunks = 0
    transcripts: list[str] = []
    tool_events: list[dict] = []
    errors: list[str] = []

    async def _send_inputs() -> None:
        await asyncio.sleep(1.0)
        live_queue.send_realtime(types.Blob(mime_type="image/jpeg", data=jpeg_bytes))
        live_queue.send_content(
            types.Content(
                role="user",
                parts=[
                    types.Part.from_text(
                        text=(
                            "Please inspect this Master Bedroom damp wall, check the Telangana SoR "
                            "benchmark for 100 sq.ft of waterproofing in GHMC, and tell me the rupee range."
                        )
                    )
                ],
            )
        )

    async def _consume() -> None:
        nonlocal audio_chunks
        sender = asyncio.create_task(_send_inputs())
        try:
            async for event in runner.run_live(
                user_id=user_id,
                session_id=state.session_id,
                live_request_queue=live_queue,
                run_config=run_config,
            ):
                err_code = getattr(event, "error_code", None)
                err_msg = getattr(event, "error_message", None)
                if err_code or err_msg:
                    errors.append(f"{err_code}: {err_msg}")
                out_tr = getattr(event, "output_transcription", None)
                if out_tr and getattr(out_tr, "text", None):
                    transcripts.append(out_tr.text)
                content = getattr(event, "content", None)
                parts = getattr(content, "parts", None) if content else None
                if parts:
                    for part in parts:
                        inline = getattr(part, "inline_data", None)
                        if inline and getattr(inline, "data", None):
                            audio_chunks += 1
                while not state.event_queue.empty():
                    tool_events.append(state.event_queue.get_nowait())
                if getattr(event, "turn_complete", False) and (audio_chunks > 0 or transcripts):
                    break
        finally:
            sender.cancel()

    try:
        await asyncio.wait_for(_consume(), timeout=25.0)
    except asyncio.TimeoutError:
        print("   (Reached 25s live window)")
    except Exception as exc:
        print(f"   Live Bidi error: {exc!r}")
    finally:
        live_queue.close()

    while not state.event_queue.empty():
        tool_events.append(state.event_queue.get_nowait())

    print(f"   audio_chunks_received : {audio_chunks}")
    print(f"   tool_events_fired     : {[e.get('tool') for e in tool_events]}")
    print(f"   sor_benchmarks_logged : {len(state.sor_benchmarks)}")
    if errors:
        print(f"   live_errors           : {errors}")
    if transcripts:
        print(f"   assistant_transcript  : {''.join(transcripts).strip()}")
    else:
        print("   assistant_transcript  : (none)")


if __name__ == "__main__":
    sys.exit(main())
