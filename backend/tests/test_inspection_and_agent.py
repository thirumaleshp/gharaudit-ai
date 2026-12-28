"""Tests for Case 4 blurry evidence, ADK orchestrator & 5 tools, owner edit checkpoint, and E2E API."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.agent.orchestrator import gharaudit_orchestrator
from app.agent.tools import (
    ADK_TOOLS,
    compare_inspections,
    extract_quotation,
    lookup_telangana_sor,
)
from app.config import get_settings
from app.main import app

client = TestClient(app)
settings = get_settings()


def test_case4_blurry_evidence_tool_and_api() -> None:
    """Case 4: blurry fixture must return low evidence quality and unable_to_assess without hallucination."""
    blurry_path = settings.DEMO_MEDIA_DIR / "hyd001_blurry_fixture.png"
    assert blurry_path.exists()

    # Direct tool invocation
    tool_result = compare_inspections(
        room_name="Bathroom",
        current_path=str(blurry_path),
        filename_hint="hyd001_blurry_fixture.png",
        use_live_gemini=False,
    )
    assert tool_result["evidence_quality"] == "low"
    assert tool_result["analysis_mode"] == "synthetic_replay"
    assert tool_result["is_synthetic"] is True
    assert len(tool_result["findings"]) == 1
    finding = tool_result["findings"][0]
    assert finding["defect_type"] == "unable_to_assess"
    assert finding["severity"] == "unknown"
    assert finding["recommended_next_inspection"]
    assert "structural damage confirmed" not in finding["description"].lower()
    assert "tenant fault" not in finding["description"].lower()

    # Multipart upload to POST /api/v1/audits/compare (without blurry filename hint, relying on Pillow sharpness)
    with blurry_path.open("rb") as f:
        resp = client.post(
            "/api/v1/audits/compare",
            data={"room": "Bathroom", "property_id": "HYD-001", "use_live_gemini": "false"},
            files={"current_file": ("photo_001.png", f.read(), "image/png")},
        )
    assert resp.status_code == 200
    data = resp.json()
    assert data["evidence_quality"] == "low"
    assert data["inspection_findings"][0]["defect_type"] == "unable_to_assess"
    assert data["recommended_next_inspection"]

    # JSON demo trigger with use_demo_blurry=True
    resp_json = client.post(
        "/api/v1/audits/compare",
        json={"room": "Bathroom", "property_id": "HYD-001", "use_demo_blurry": True},
    )
    assert resp_json.status_code == 200
    assert resp_json.json()["evidence_quality"] == "low"
    assert resp_json.json()["inspection_findings"][0]["defect_type"] == "unable_to_assess"


def test_adk_orchestrator_and_five_tools_registered() -> None:
    """Verify Google ADK LlmAgent instantiates with gemini-4-neon and all 5 core tools."""
    assert gharaudit_orchestrator.name == "gharaudit_orchestrator"
    assert gharaudit_orchestrator.model == "gemini-4-neon"
    assert len(ADK_TOOLS) == 5
    assert len(gharaudit_orchestrator.tools) == 5

    tool_names = {tool.name for tool in gharaudit_orchestrator.tools}
    assert tool_names == {
        "compare_inspections",
        "extract_quotation",
        "lookup_telangana_sor",
        "audit_quotation",
        "generate_repair_request",
    }

    # Verify lookup_telangana_sor tool works deterministically
    sor_res = lookup_telangana_sor(item_code="TS-BLDG-WTP-01")
    assert sor_res["count"] == 1
    assert sor_res["items"][0]["item_code"] == "TS-BLDG-WTP-01"

    # Verify extract_quotation handles bad-math Case 5
    bad_math = extract_quotation(demo_case="bad-math", use_live_gemini=False)
    assert bad_math["quotation_id"] == "DHW-HYD001-BADMATH"
    assert bad_math["quoted_grand_total"] == "8900.00"


def test_seeded_hyd001_audit_and_property_timeline() -> None:
    """Verify pre-seeded HYD-001 property, timeline, and full audit detail contract."""
    props_resp = client.get("/api/v1/properties")
    assert props_resp.status_code == 200
    props_data = props_resp.json()
    assert props_data["count"] >= 1
    hyd001 = next(p for p in props_data["items"] if p["property_id"] == "HYD-001")
    assert hyd001["latest_audit_id"] == "hyd-001"
    assert hyd001["latest_quoted_total"] == "30000.00"

    prop_detail = client.get("/api/v1/properties/HYD-001").json()
    assert len(prop_detail["timeline"]) >= 4
    assert len(prop_detail["audits"]) >= 1

    audit_resp = client.get("/api/v1/audits/hyd-001")
    assert audit_resp.status_code == 200
    audit = audit_resp.json()
    assert audit["audit_id"] == "hyd-001"
    assert audit["analysis_mode"] == "synthetic_replay"
    assert len(audit["inspection_findings"]) == 3
    assert len(audit["tool_trace"]) == 5
    assert "whatsapp" in audit["repair_request_draft"]
    assert "email" in audit["repair_request_draft"]
    assert len(audit["sor_sources"]) == 4


def test_owner_edit_checkpoint_recalculates_deterministically() -> None:
    """Owner editing L3 waterproofing rate from 100 to 35 recalculates pricing_status in Python."""
    # First create a fresh audit so we don't mutate the seeded hyd-001 state for other tests
    extract_resp = client.post("/api/v1/audits/extract-quotation", json={"demo_case": "hyd-001"})
    assert extract_resp.status_code == 200
    quote = extract_resp.json()["extracted_quotation"]

    compare_resp = client.post("/api/v1/audits/compare", json={"room": "Master Bedroom"})
    assert compare_resp.status_code == 200
    findings = compare_resp.json()["inspection_findings"]

    run_resp = client.post(
        "/api/v1/audits/run",
        json={
            "property_id": "HYD-001",
            "inspection_findings": findings,
            "quotation": quote,
        },
    )
    assert run_resp.status_code == 200
    created_audit = run_resp.json()
    audit_id = created_audit["audit_id"]

    l3_before = next(l for l in created_audit["line_audits"] if l["line_id"] == "L3")
    assert l3_before["pricing_status"] == "above_reference_range"

    # Owner edits L3 rate from 100.00 -> 35.00 (total 3500.00, within SoR reference range!)
    edited_lines = []
    for ln in quote["lines"]:
        copy_ln = dict(ln)
        if copy_ln["line_id"] == "L3":
            copy_ln["unit_rate"] = "35.00"
            copy_ln["quoted_line_total"] = "3500.00"
        edited_lines.append(copy_ln)

    put_resp = client.put(
        f"/api/v1/audits/{audit_id}/quotation",
        json={
            "lines": edited_lines,
            "quoted_subtotal": "23500.00",
            "quoted_grand_total": "23500.00",
        },
    )
    assert put_resp.status_code == 200
    updated_audit = put_resp.json()

    l3_after = next(l for l in updated_audit["line_audits"] if l["line_id"] == "L3")
    assert l3_after["quoted_line_total"] == "3500.00"
    assert l3_after["pricing_status"] == "within_reference_range"
    assert updated_audit["summary"]["above_range_count"] == 0
    assert updated_audit["summary"]["quoted_total"] == "23500.00"
    assert updated_audit["arithmetic_check"]["is_valid"] is True


def test_properties_and_new_audit_e2e_flow() -> None:
    """E2E: POST /properties -> POST /audits/run -> GET /audits/{id} -> POST /audits/{id}/repair-request."""
    prop_resp = client.post(
        "/api/v1/properties",
        json={
            "name": "Jubilee Hills 3BHK — Flat 12A",
            "city": "Hyderabad",
            "zone": "GHMC",
            "rooms": ["Master Bedroom", "Living Room", "Kitchen"],
        },
    )
    assert prop_resp.status_code == 201
    prop = prop_resp.json()
    prop_id = prop["property_id"]
    assert prop["name"] == "Jubilee Hills 3BHK — Flat 12A"
    assert prop["audit_count"] == 0

    run_resp = client.post(
        "/api/v1/audits/run",
        json={
            "property_id": prop_id,
            "inspection_findings": [
                {
                    "finding_id": "F1",
                    "room": "Master Bedroom",
                    "defect_type": "dampness_moisture_patch",
                    "description": "Damp stain on east wall.",
                    "severity": "medium",
                    "evidence_quality": "high",
                }
            ],
            "quotation": {
                "quotation_id": "JH-2026-01",
                "contractor_name": "Secunderabad Civil Works",
                "taxes_included_in_line_items": True,
                "additional_taxes": "0.00",
                "other_charges": "0.00",
                "quoted_subtotal": "12200.00",
                "quoted_grand_total": "12200.00",
                "lines": [
                    {
                        "line_id": "L1",
                        "description": "Interior wall acrylic painting",
                        "room": "Master Bedroom",
                        "quantity": "200",
                        "unit": "sqft",
                        "unit_rate": "11.00",
                        "quoted_line_total": "2200.00",
                        "suggested_sor_code": "TS-BLDG-PNT-01",
                    },
                    {
                        "line_id": "L2",
                        "description": "Damp-proof waterproofing coating",
                        "room": "Master Bedroom",
                        "quantity": "100",
                        "unit": "sqft",
                        "unit_rate": "100.00",
                        "quoted_line_total": "10000.00",
                        "suggested_sor_code": "TS-BLDG-WTP-01",
                    },
                ],
            },
        },
    )
    assert run_resp.status_code == 200
    audit = run_resp.json()
    audit_id = audit["audit_id"]
    assert audit["property_id"] == prop_id
    assert audit["summary"]["above_range_count"] == 1
    assert len(audit["tool_trace"]) == 5

    # GET /api/v1/audits/{id}
    get_resp = client.get(f"/api/v1/audits/{audit_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["audit_id"] == audit_id

    # POST /api/v1/audits/{id}/repair-request
    draft_resp = client.post(
        f"/api/v1/audits/{audit_id}/repair-request",
        json={
            "channel": "email",
            "owner_name": "Ramesh Reddy",
            "contractor_name": "Secunderabad Civil Works",
            "custom_notes": "Please include Asian Paints Apex Ultima specification.",
        },
    )
    assert draft_resp.status_code == 200
    draft = draft_resp.json()
    assert draft["channel"] == "email"
    assert "Subject:" in draft["draft_text"]
    assert "L2" in draft["draft_text"]
    assert "Asian Paints Apex Ultima" in draft["draft_text"]
    assert "fraud" not in draft["draft_text"].lower()
    assert draft["updated_at"]


def test_execution_mode_honest_fallback_labeling() -> None:
    """Fallback / demo endpoints explicitly return execution_mode='synthetic_fallback'."""
    demo_resp = client.get("/api/v1/demo/hyd-001")
    assert demo_resp.status_code == 200
    assert demo_resp.json()["execution_mode"] == "synthetic_fallback"

    audit_resp = client.get("/api/v1/audits/hyd-001")
    assert audit_resp.status_code == 200
    assert audit_resp.json()["execution_mode"] == "synthetic_fallback"

    cmp_resp = client.post(
        "/api/v1/audits/compare",
        json={"property_id": "HYD-001", "room": "Master Bedroom", "use_live_gemini": False},
    )
    assert cmp_resp.status_code == 200
    assert cmp_resp.json()["execution_mode"] == "synthetic_fallback"


def test_upload_size_limit_rejects_over_25mb() -> None:
    """Uploads exceeding 25 MB are rejected with HTTP 413 to stay under Cloud Run's 32 MiB limit."""
    oversized_len = str(26 * 1024 * 1024)
    resp_compare = client.post(
        "/api/v1/audits/compare",
        headers={"Content-Length": oversized_len},
        json={},
    )
    assert resp_compare.status_code == 413
    assert "25 MB" in resp_compare.json()["detail"]

    resp_extract = client.post(
        "/api/v1/audits/extract-quotation",
        headers={"Content-Length": oversized_len},
        json={},
    )
    assert resp_extract.status_code == 413
    assert "25 MB" in resp_extract.json()["detail"]
