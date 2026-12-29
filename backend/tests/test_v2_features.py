"""Pytest coverage for GharAudit AI v2 backend features:
- Direct test login & owner workspace isolation
- Caretaker invite tokens & safe public walkthrough lookup
- Multilingual Gemini Live inspector instructions (te, hi, hinglish)
- Branded ReportLab PDF audit report export
"""

from __future__ import annotations

import base64
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest
from starlette.websockets import WebSocketDisconnect

from app import config as config_module
from app.agent.live_inspector import LiveSessionState, build_live_inspector_agent
from app.main import app
from app.services.pdf_report import _esc, generate_audit_pdf
from app.services.store import store

client = TestClient(app)


def _make_sharp_jpeg_bytes() -> bytes:
    img = Image.new("RGB", (240, 180), color=(235, 230, 220))
    draw = ImageDraw.Draw(img)
    for x in range(10, 230, 14):
        draw.line([(x, 10), (x, 170)], fill=(40, 40, 40), width=2)
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def test_direct_login_and_auth_me() -> None:
    # Default unauthenticated /me falls back to demo-owner
    me_default = client.get("/api/v1/auth/me")
    assert me_default.status_code == 200
    assert me_default.json()["owner_id"] == "demo-owner"
    assert me_default.json()["is_demo"] is True

    # Demo mode login
    demo_login = client.post("/api/v1/auth/login", json={"mode": "demo"})
    assert demo_login.status_code == 200
    assert demo_login.json()["owner_id"] == "demo-owner"
    assert demo_login.json()["is_demo"] is True

    # Email login produces deterministic owner_id
    login_a1 = client.post(
        "/api/v1/auth/login",
        json={"name": "Ananya Rao", "email": "Ananya.Rao@Example.com"},
    )
    assert login_a1.status_code == 200
    data_a1 = login_a1.json()
    assert data_a1["is_demo"] is False
    assert data_a1["email"] == "ananya.rao@example.com"
    assert data_a1["name"] == "Ananya Rao"
    assert data_a1["owner_id"].startswith("owner-")

    login_a2 = client.post(
        "/api/v1/auth/login",
        json={"name": "Ananya Rao", "email": "ananya.rao@example.com"},
    )
    assert login_a2.status_code == 200
    assert login_a2.json()["owner_id"] == data_a1["owner_id"]

    # /me resolves stored profile via X-Owner-Id
    me_a = client.get("/api/v1/auth/me", headers={"X-Owner-Id": data_a1["owner_id"]})
    assert me_a.status_code == 200
    assert me_a.json()["email"] == "ananya.rao@example.com"
    assert me_a.json()["name"] == "Ananya Rao"


def test_owner_workspace_isolation_for_properties_and_audits() -> None:
    owner_a = client.post(
        "/api/v1/auth/login",
        json={"name": "Owner Alpha", "email": "alpha@gharaudit.test"},
    ).json()["owner_id"]
    owner_b = client.post(
        "/api/v1/auth/login",
        json={"name": "Owner Beta", "email": "beta@gharaudit.test"},
    ).json()["owner_id"]
    assert owner_a != owner_b

    # Owner A creates a private property
    prop_a = client.post(
        "/api/v1/properties",
        json={"name": "Jubilee Hills Villa Alpha", "city": "Hyderabad", "zone": "GHMC"},
        headers={"X-Owner-Id": owner_a},
    )
    assert prop_a.status_code == 201
    prop_a_id = prop_a.json()["property_id"]

    # Owner A runs an audit on their property
    extracted = client.post("/api/v1/audits/extract-quotation", json={"demo_case": "hyd-001"}).json()
    run_a = client.post(
        "/api/v1/audits/run",
        json={"property_id": prop_a_id, "quotation": extracted["extracted_quotation"]},
        headers={"X-Owner-Id": owner_a},
    )
    assert run_a.status_code == 200
    audit_a_id = run_a.json()["audit_id"]

    # Owner A sees HYD-001 + prop_a_id
    props_a = {p["property_id"] for p in client.get("/api/v1/properties", headers={"X-Owner-Id": owner_a}).json()["items"]}
    assert "HYD-001" in props_a
    assert prop_a_id in props_a

    # Owner B sees HYD-001 but NOT prop_a_id
    props_b = {p["property_id"] for p in client.get("/api/v1/properties", headers={"X-Owner-Id": owner_b}).json()["items"]}
    assert "HYD-001" in props_b
    assert prop_a_id not in props_b

    # Owner A sees hyd-001 + audit_a_id; Owner B sees hyd-001 but NOT audit_a_id
    audits_a = {a["audit_id"] for a in client.get("/api/v1/audits", headers={"X-Owner-Id": owner_a}).json()["items"]}
    assert "hyd-001" in audits_a
    assert audit_a_id in audits_a

    audits_b = {a["audit_id"] for a in client.get("/api/v1/audits", headers={"X-Owner-Id": owner_b}).json()["items"]}
    assert "hyd-001" in audits_b
    assert audit_a_id not in audits_b


def test_caretaker_invite_lookup_and_ws_completion(monkeypatch) -> None:
    cfg = config_module.get_settings()
    monkeypatch.setattr(cfg, "GEMINI_API_KEY", None)

    owner_id = client.post(
        "/api/v1/auth/login",
        json={"name": "NRI Owner", "email": "nri.caretaker@gharaudit.test"},
    ).json()["owner_id"]

    prop = client.post(
        "/api/v1/properties",
        json={"name": "Kondapur 3BHK Flat 702", "city": "Hyderabad", "zone": "GHMC"},
        headers={"X-Owner-Id": owner_id},
    ).json()
    prop_id = prop["property_id"]

    # Create caretaker invite
    inv_resp = client.post(
        f"/api/v1/properties/{prop_id}/caretaker-invite",
        json={"note": "Please check master bedroom north wall near window."},
        headers={"X-Owner-Id": owner_id},
    )
    assert inv_resp.status_code == 201
    invite = inv_resp.json()
    token = invite["token"]
    assert invite["status"] == "pending"
    assert invite["property_id"] == prop_id

    # Public walkthrough lookup returns safe non-financial payload only
    walk_resp = client.get(f"/api/v1/walkthrough/{token}")
    assert walk_resp.status_code == 200
    walk = walk_resp.json()
    assert set(walk.keys()) == {
        "token",
        "property_id",
        "property_name",
        "city",
        "zone",
        "rooms",
        "note",
        "status",
        "completed_at",
    }
    assert walk["status"] == "pending"
    assert walk["property_name"] == "Kondapur 3BHK Flat 702"
    assert "owner_id" not in walk
    assert "audit_id" not in walk
    assert "quoted_total" not in walk

    # Caretaker completes walkthrough over WebSocket with token & Telugu lang
    sharp_b64 = base64.b64encode(_make_sharp_jpeg_bytes()).decode("ascii")
    with client.websocket_connect(
        f"/api/v1/live/inspect/{prop_id}?lang=te&token={token}&caretaker_name=Ramesh"
    ) as ws:
        status_msg = ws.receive_json()
        assert status_msg["type"] == "session_status"
        assert status_msg["language"] == "te"

        ws.send_json({"type": "video", "data": sharp_b64})
        ws.send_json({"type": "capture_manual", "room_name": "Master Bedroom"})
        cap_ev = ws.receive_json()
        assert cap_ev["tool"] == "capture_evidence_frame"

        ws.send_json({"type": "finalize", "summary": "Caretaker walkthrough finished."})
        fin_ev = ws.receive_json()
        assert fin_ev["tool"] == "finalize_live_inspection"
        audit_id = fin_ev["payload"]["audit_id"]

    # Invite is now marked completed and audit belongs to the inviting owner
    updated_invite = store.get_caretaker_invite(token)
    assert updated_invite is not None
    assert updated_invite["status"] == "completed"
    assert updated_invite["audit_id"] == audit_id
    assert updated_invite["caretaker_name"] == "Ramesh"
    assert updated_invite["completed_at"] is not None

    owner_audits = {
        a["audit_id"]
        for a in client.get("/api/v1/audits", headers={"X-Owner-Id": owner_id}).json()["items"]
    }
    assert audit_id in owner_audits


def test_multilingual_live_inspector_instructions() -> None:
    state_te = LiveSessionState(session_id="lang-te", property_id="HYD-001", language="te", caretaker_name="Suresh")
    agent_te, _ = build_live_inspector_agent(state_te)
    assert "Telugu" in agent_te.instruction
    assert "తెలుగు" in agent_te.instruction
    assert "English" in agent_te.instruction
    assert "Suresh" in agent_te.instruction

    state_hi = LiveSessionState(session_id="lang-hi", property_id="HYD-001", language="hi")
    agent_hi, _ = build_live_inspector_agent(state_hi)
    assert "Hindi" in agent_hi.instruction
    assert "हिन्दी" in agent_hi.instruction
    assert "English" in agent_hi.instruction

    state_hinglish = LiveSessionState(session_id="lang-hg", property_id="HYD-001", language="hinglish")
    agent_hinglish, _ = build_live_inspector_agent(state_hinglish)
    assert "Hinglish" in agent_hinglish.instruction
    assert "English" in agent_hinglish.instruction


def test_audit_pdf_report_endpoint() -> None:
    resp = client.get("/api/v1/audits/hyd-001/report.pdf")
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "application/pdf"
    assert 'filename="gharaudit-hyd-001.pdf"' in resp.headers.get("content-disposition", "")
    assert resp.content.startswith(b"%PDF")
    assert len(resp.content) > 2048

    missing = client.get("/api/v1/audits/nonexistent-audit-id/report.pdf")
    assert missing.status_code == 404


def test_wave2_owner_isolation_and_run_media_and_extract_quotation() -> None:
    owner_a = client.post(
        "/api/v1/auth/login",
        json={"name": "Wave2 Owner A", "email": "wave2.a@gharaudit.test"},
    ).json()["owner_id"]
    owner_b = client.post(
        "/api/v1/auth/login",
        json={"name": "Wave2 Owner B", "email": "wave2.b@gharaudit.test"},
    ).json()["owner_id"]

    # extract-quotation includes both "quotation" and "extracted_quotation"
    ext = client.post("/api/v1/audits/extract-quotation", json={"demo_case": "hyd-001"}).json()
    assert "quotation" in ext
    assert ext["quotation"] == ext["extracted_quotation"]

    # Owner A creates a private property and runs an audit with top-level image URLs
    prop_a = client.post(
        "/api/v1/properties",
        json={"name": "Gachibowli Flat 402", "city": "Hyderabad", "zone": "GHMC"},
        headers={"X-Owner-Id": owner_a},
    ).json()
    prop_a_id = prop_a["property_id"]

    run_a = client.post(
        "/api/v1/audits/run",
        json={
            "property_id": prop_a_id,
            "quotation": ext["quotation"],
            "baseline_image_url": "/api/media/demo/hyd001_baseline_wall.png",
            "current_image_url": "/api/media/demo/hyd001_current_wall.png",
        },
        headers={"X-Owner-Id": owner_a},
    )
    assert run_a.status_code == 200
    audit_a = run_a.json()
    audit_a_id = audit_a["audit_id"]
    assert audit_a["media"]["baseline_wall_url"] == "/api/media/demo/hyd001_baseline_wall.png"
    assert audit_a["media"]["current_wall_url"] == "/api/media/demo/hyd001_current_wall.png"

    # Owner A also runs a private audit against HYD-001; Owner B must NOT see it on HYD-001
    run_hyd_a = client.post(
        "/api/v1/audits/run",
        json={"property_id": "HYD-001", "quotation": ext["quotation"]},
        headers={"X-Owner-Id": owner_a},
    ).json()
    hyd_b = client.get("/api/v1/properties/HYD-001", headers={"X-Owner-Id": owner_b})
    assert hyd_b.status_code == 200
    hyd_b_audit_ids = {a["audit_id"] for a in hyd_b.json()["audits"]}
    assert "hyd-001" in hyd_b_audit_ids
    assert run_hyd_a["audit_id"] not in hyd_b_audit_ids

    # Owner B gets 403 on Owner A's private property & audit endpoints
    assert client.get(f"/api/v1/properties/{prop_a_id}", headers={"X-Owner-Id": owner_b}).status_code == 403
    assert client.post(f"/api/v1/properties/{prop_a_id}/caretaker-invite", headers={"X-Owner-Id": owner_b}).status_code == 403
    assert client.get(f"/api/v1/audits/{audit_a_id}", headers={"X-Owner-Id": owner_b}).status_code == 403
    assert client.get(f"/api/v1/audits/{audit_a_id}/report.pdf", headers={"X-Owner-Id": owner_b}).status_code == 403
    assert client.put(f"/api/v1/audits/{audit_a_id}/quotation", json={"quotation": ext["quotation"]}, headers={"X-Owner-Id": owner_b}).status_code == 403
    assert client.post(f"/api/v1/audits/{audit_a_id}/repair-request", json={"channel": "whatsapp"}, headers={"X-Owner-Id": owner_b}).status_code == 403

    # HYD-001 demo caretaker invite is still allowed for any owner
    assert client.post("/api/v1/properties/HYD-001/caretaker-invite", headers={"X-Owner-Id": owner_b}).status_code == 201

    # Direct browser PDF download works via ?owner_id= query param fallback
    pdf_resp = client.get(f"/api/v1/audits/{audit_a_id}/report.pdf?owner_id={owner_a}")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")


def test_wave2_ws_auth_malformed_b64_new_issue_and_non_demo_finalize(monkeypatch) -> None:
    cfg = config_module.get_settings()
    monkeypatch.setattr(cfg, "GEMINI_API_KEY", None)

    owner_a = client.post(
        "/api/v1/auth/login",
        json={"name": "WS Owner A", "email": "ws.a@gharaudit.test"},
    ).json()["owner_id"]
    owner_b = client.post(
        "/api/v1/auth/login",
        json={"name": "WS Owner B", "email": "ws.b@gharaudit.test"},
    ).json()["owner_id"]

    prop_a_id = client.post(
        "/api/v1/properties",
        json={"name": "Madhapur Duplex", "city": "Hyderabad", "zone": "GHMC"},
        headers={"X-Owner-Id": owner_a},
    ).json()["property_id"]

    # Unauthorized owner without token gets 4403
    with client.websocket_connect(f"/api/v1/live/inspect/{prop_a_id}?owner_id={owner_b}") as ws:
        with pytest.raises(WebSocketDisconnect) as exc_info:
            ws.receive_json()
        assert exc_info.value.code == 4403

    # Bogus token gets 4403
    with client.websocket_connect(f"/api/v1/live/inspect/{prop_a_id}?token=bad-token") as ws:
        with pytest.raises(WebSocketDisconnect) as exc_info:
            ws.receive_json()
        assert exc_info.value.code == 4403

    # Authorized owner: malformed base64 ignored, inline capture_manual works, new_issue resets frame,
    # and finalize on non-HYD-001 uses empty quotation & real captured frame only (no HYD-001 fake data)
    sharp_b64 = base64.b64encode(_make_sharp_jpeg_bytes()).decode("ascii")
    with client.websocket_connect(f"/api/v1/live/inspect/{prop_a_id}?owner_id={owner_a}") as ws:
        status_msg = ws.receive_json()
        assert status_msg["type"] == "session_status"

        ws.send_json({"type": "video", "data": "!!!not-valid-base64!!!"})
        ws.send_json({"type": "capture_manual", "room_name": "Living Room", "data": sharp_b64})
        cap_ev = ws.receive_json()
        assert cap_ev["tool"] == "capture_evidence_frame"
        assert cap_ev["payload"]["image_url"].startswith("/api/media/uploads/live_")

        # Reset frame via new_issue -> capture_manual without data reports no_frame
        ws.send_json({"type": "new_issue", "room_name": "Kitchen"})
        ws.send_json({"type": "capture_manual", "room_name": "Kitchen"})
        no_frame_ev = ws.receive_json()
        assert no_frame_ev["payload"]["status"] == "no_frame"

        ws.send_json({"type": "finalize", "summary": "Checked living room."})
        fin_ev = ws.receive_json()
        audit_id = fin_ev["payload"]["audit_id"]

    audit = client.get(f"/api/v1/audits/{audit_id}", headers={"X-Owner-Id": owner_a}).json()
    assert audit["extracted_quotation"]["contractor_name"] == "Pending Contractor Quotation"
    assert audit["extracted_quotation"]["lines"] == []
    assert audit["summary"]["quoted_total"] == "0.00"
    assert "baseline_wall_url" not in (audit.get("media") or {})
    assert "quotation_pdf_url" not in (audit.get("media") or {})
    assert (audit.get("media") or {}).get("current_wall_url", "").startswith("/api/media/uploads/live_")

    # PDF generation succeeds cleanly even with empty line_audits
    pdf_resp = client.get(f"/api/v1/audits/{audit_id}/report.pdf?owner_id={owner_a}")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF")


def test_wave2_pdf_sanitization_and_empty_tables() -> None:
    assert _esc("₹30,000 తెలుగు") == "INR 30,000"
    long_text = "A" * 1200
    escaped_long = _esc(long_text)
    assert len(escaped_long) <= 800
    assert escaped_long.endswith("...")

    minimal_audit = {
        "audit_id": "empty-test",
        "property_id": "HYD-999",
        "property_name": "₹10,000 Test Villa — తెలుగు",
        "city": "Hyderabad",
        "zone": "GHMC",
        "currency": "INR",
        "created_at": "2026-09-01T00:00:00Z",
        "summary": {
            "quoted_total": "0.00",
            "verified_reference_total": "0.00",
            "flagged_amount": "0.00",
        },
        "arithmetic_check": {"is_valid": True},
        "inspection_findings": [],
        "line_audits": [],
        "disclaimer": "₹ " + ("X" * 1000),
    }
    pdf_bytes = generate_audit_pdf(minimal_audit)
    assert pdf_bytes.startswith(b"%PDF")
    assert len(pdf_bytes) > 1000
