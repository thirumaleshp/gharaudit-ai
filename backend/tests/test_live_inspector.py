"""Unit and WebSocket tests for the Gemini 4 Live ADK Guided Property Inspector."""

from __future__ import annotations

import base64
from io import BytesIO
from pathlib import Path

from fastapi.testclient import TestClient
from google.adk.agents.run_config import StreamingMode
from PIL import Image, ImageDraw

from app import config as config_module
from app import main as main_module
from app.agent.live_inspector import (
    LiveSessionState,
    build_live_inspector_agent,
    create_live_tools,
)
from app.services.store import store

client = TestClient(main_module.app)


def _make_sharp_jpeg_bytes() -> bytes:
    """Create a crisp high-contrast JPEG image that passes Laplacian sharpness."""
    img = Image.new("RGB", (320, 240), color=(235, 230, 220))
    draw = ImageDraw.Draw(img)
    for x in range(10, 310, 16):
        draw.line([(x, 10), (x, 230)], fill=(40, 40, 40), width=2)
    for y in range(10, 230, 16):
        draw.line([(10, y), (310, y)], fill=(120, 60, 40), width=2)
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def _make_blurry_jpeg_bytes() -> bytes:
    """Create a uniform flat JPEG image with near-zero Laplacian variance."""
    img = Image.new("RGB", (320, 240), color=(180, 180, 180))
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def test_health_includes_live_model() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["live"]["model"] == "gemini-4-live"


def test_build_live_inspector_agent_config() -> None:
    state = LiveSessionState(session_id="testcfg01", property_id="HYD-001")
    agent, run_config = build_live_inspector_agent(state)

    assert agent.model == "gemini-4-live"
    assert run_config.streaming_mode == StreamingMode.BIDI
    assert run_config.response_modalities == ["AUDIO"]
    assert run_config.input_audio_transcription is not None
    assert run_config.output_audio_transcription is not None
    assert run_config.session_resumption is not None
    assert run_config.context_window_compression is not None
    assert len(agent.tools) == 4


def test_capture_evidence_frame_saves_jpeg_and_emits_event() -> None:
    state = LiveSessionState(session_id="testcap01", property_id="HYD-001")
    tools = create_live_tools(state)

    # Without frame -> clear error
    no_frame = tools["capture_evidence_frame"](
        "Master Bedroom", "dampness_moisture_patch", "medium", "Damp patch near skirting"
    )
    assert no_frame["status"] == "no_frame"

    # With sharp frame -> saves JPEG and pushes tool_event
    state.latest_frame_bytes = _make_sharp_jpeg_bytes()
    res = tools["capture_evidence_frame"](
        "Master Bedroom", "dampness_moisture_patch", "medium", "Damp patch near skirting"
    )
    assert res["status"] == "captured"
    assert res["is_blurry"] is False
    assert res["evidence_quality"] == "high"
    assert res["image_url"] == "/api/media/uploads/live_testcap01/frame_01.jpg"
    assert len(state.captured_frames) == 1
    assert len(state.observations) == 1

    saved_file = config_module.get_settings().UPLOADS_DIR / "live_testcap01" / "frame_01.jpg"
    assert saved_file.exists()

    ev = state.event_queue.get_nowait()
    assert ev["type"] == "tool_event"
    assert ev["tool"] == "capture_evidence_frame"
    assert ev["payload"]["image_url"] == res["image_url"]

    # Blurry frame -> saved with blurry warning
    state.latest_frame_bytes = _make_blurry_jpeg_bytes()
    blur_res = tools["capture_evidence_frame"](
        "Master Bedroom", "peeling_paint", "low", "Unclear shot"
    )
    assert blur_res["status"] == "captured_blurry_warning"
    assert blur_res["is_blurry"] is True
    assert blur_res["evidence_quality"] == "low"


def test_get_baseline_context_hyd001() -> None:
    state = LiveSessionState(session_id="testbase01", property_id="HYD-001")
    tools = create_live_tools(state)

    res = tools["get_baseline_context"]("HYD-001", "Master Bedroom")
    assert res["found"] is True
    assert res["property_id"] == "HYD-001"
    assert res["zone"] == "GHMC"
    assert "Master Bedroom" in res["rooms"]
    assert len(res["timeline_events"]) >= 1

    ev = state.event_queue.get_nowait()
    assert ev["type"] == "tool_event"
    assert ev["tool"] == "get_baseline_context"


def test_lookup_live_sor_benchmark_exact_decimal_and_lump_sum_rejection() -> None:
    state = LiveSessionState(session_id="testsor01", property_id="HYD-001")
    tools = create_live_tools(state)

    # Exact GHMC Decimal math for 100 sqft waterproofing -> TS-BLDG-WTP-01
    res = tools["lookup_live_sor_benchmark"](
        work_description="Damp-proof waterproofing coating",
        quantity=100,
        unit="sqft",
        zone="GHMC",
    )
    assert res["status"] == "ok"
    assert res["sor_item_code"] == "TS-BLDG-WTP-01"
    assert res["unit"] == "sqm"
    assert res["converted_quantity"] == "9.2903"
    assert res["effective_unit_rate"] == "377.20"
    assert res["reference_total"] == "3504.30"
    assert res["band_low"] == "2978.66"
    assert res["band_high"] == "4380.38"
    assert res["record_status"] == "synthetic_mvp_benchmark"
    assert len(state.sor_benchmarks) == 1

    ev = state.event_queue.get_nowait()
    assert ev["type"] == "tool_event"
    assert ev["tool"] == "lookup_live_sor_benchmark"
    assert ev["payload"]["reference_total"] == "3504.30"

    # Honest rejection of lump-sum (L.S.) without inventing a price
    ls_res = tools["lookup_live_sor_benchmark"](
        work_description="Concealed plumbing repair",
        quantity=1,
        unit="L.S.",
        zone="GHMC",
    )
    assert ls_res["status"] == "needs_clarification"
    assert "reference_total" not in ls_res


def test_finalize_live_inspection_creates_retrievable_audit() -> None:
    state = LiveSessionState(
        session_id="testfin01",
        property_id="HYD-001",
        latest_frame_bytes=_make_sharp_jpeg_bytes(),
    )
    tools = create_live_tools(state)
    tools["capture_evidence_frame"](
        "Master Bedroom", "dampness_moisture_patch", "medium", "Visible damp patch above skirting"
    )

    fin = tools["finalize_live_inspection"]("HYD-001", "Completed live walkthrough of Master Bedroom.")
    assert fin["status"] == "finalized"
    audit_id = fin["audit_id"]
    assert state.created_audit_id == audit_id
    assert fin["url"] == f"/audits/{audit_id}"
    assert fin["captured_count"] == 1

    stored = store.get_audit(audit_id)
    assert stored is not None
    assert stored["property_id"] == "HYD-001"
    assert len(stored["inspection_findings"]) == 1
    assert stored["media"]["current_wall_url"].startswith("/api/media/uploads/live_testfin01/")


def test_websocket_unavailable_mode_video_capture_and_finalize(monkeypatch) -> None:
    """When GEMINI_API_KEY is unset, WS gracefully reports unavailable and supports manual capture + finalize."""
    cfg = config_module.get_settings()
    monkeypatch.setattr(cfg, "GEMINI_API_KEY", None)

    sharp_b64 = base64.b64encode(_make_sharp_jpeg_bytes()).decode("ascii")

    with client.websocket_connect("/api/v1/live/inspect/HYD-001") as ws:
        status_msg = ws.receive_json()
        assert status_msg["type"] == "session_status"
        assert status_msg["execution_mode"] == "unavailable"
        assert status_msg["model"] == "gemini-4-live"

        # Send a video frame
        ws.send_json({"type": "video", "data": sharp_b64})

        # Trigger manual capture
        ws.send_json({"type": "capture_manual", "room_name": "Master Bedroom"})
        cap_event = ws.receive_json()
        assert cap_event["type"] == "tool_event"
        assert cap_event["tool"] == "capture_evidence_frame"
        captured_url = cap_event["payload"]["image_url"]
        assert captured_url.startswith("/api/media/uploads/live_")

        # Send text -> receives honest unavailable status
        ws.send_json({"type": "text", "text": "What do you see?"})
        text_reply = ws.receive_json()
        assert text_reply["type"] == "session_status"
        assert text_reply["execution_mode"] == "unavailable"

        # Finalize inspection over WebSocket
        ws.send_json({"type": "finalize", "summary": "Manual live capture test."})
        fin_event = ws.receive_json()
        assert fin_event["type"] == "tool_event"
        assert fin_event["tool"] == "finalize_live_inspection"
        audit_id = fin_event["payload"]["audit_id"]

    # Uploaded frame is served via /api/media/uploads
    img_resp = client.get(captured_url)
    assert img_resp.status_code == 200
    assert img_resp.content.startswith(b"\xff\xd8\xff")

    # Created audit is retrievable via REST API
    audit_resp = client.get(f"/api/v1/audits/{audit_id}")
    assert audit_resp.status_code == 200
    assert audit_resp.json()["audit_id"] == audit_id
