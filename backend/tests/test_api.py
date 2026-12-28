"""FastAPI endpoint and static demo asset tests for GharAudit AI."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()

    assert data["status"] == "ok"
    assert data["service"] == "gharaudit-ai"
    assert data["version"] == "0.1.0"
    assert data["orchestrator_model"] == "gemini-4-neon"
    assert data["orchestrator_thinking_level"] == "MEDIUM"
    assert data["subagent_model"] == "gemini-4-hydrogen"
    assert data["subagent_thinking_level"] == "HIGH"
    assert isinstance(data["gemini_configured"], bool)
    assert data["sor_records_loaded"] == 15
    assert data["sor_edition"] == "Telangana SoR 2026-27"
    assert data["sor_record_status"] == "synthetic_mvp_benchmark"


def test_sor_endpoint() -> None:
    resp = client.get("/api/v1/sor")
    assert resp.status_code == 200
    data = resp.json()

    assert data["edition"] == "Telangana SoR 2026-27"
    assert data["source_url"] == "https://pred.telangana.gov.in/ssr.php"
    assert data["record_status"] == "synthetic_mvp_benchmark"
    assert data["count"] == 15
    assert len(data["items"]) == 15
    assert data["items"][0]["item_code"] == "TS-BLDG-PNT-01"


def test_demo_hyd001_endpoint() -> None:
    resp = client.get("/api/v1/demo/hyd-001")
    assert resp.status_code == 200
    data = resp.json()

    assert data["property_id"] == "HYD-001"
    assert data["city"] == "Hyderabad"
    assert data["zone"] == "GHMC"
    assert data["currency"] == "INR"
    assert data["is_synthetic_demo"] is True
    assert data["sor_record_status"] == "synthetic_mvp_benchmark"

    # Arithmetic validation
    arith = data["arithmetic_check"]
    assert arith["is_valid"] is True
    assert arith["computed_subtotal"] == "30000.00"
    assert arith["quoted_subtotal"] == "30000.00"
    assert arith["computed_grand_total"] == "30000.00"
    assert arith["quoted_grand_total"] == "30000.00"
    assert arith["discrepancies"] == []

    # Summary KPIs
    summary = data["summary"]
    assert summary["quoted_total"] == "30000.00"
    assert summary["total_lines"] == 5
    assert summary["within_range_count"] == 3
    assert summary["above_range_count"] == 1
    assert summary["below_range_count"] == 0
    assert summary["needs_clarification_count"] == 1
    assert summary["unverified_count"] == 0
    assert summary["unsupported_by_evidence_count"] == 1

    # Line-by-line status & evidence checks
    lines = {item["line_id"]: item for item in data["line_audits"]}
    assert set(lines.keys()) == {"L1", "L2", "L3", "L4", "L5"}

    assert lines["L1"]["pricing_status"] == "within_reference_range"
    assert lines["L1"]["evidence_supported"] is True

    assert lines["L2"]["pricing_status"] == "within_reference_range"
    assert lines["L2"]["evidence_supported"] is True

    assert lines["L3"]["pricing_status"] == "above_reference_range"
    assert lines["L3"]["evidence_supported"] is True

    assert lines["L4"]["pricing_status"] == "needs_clarification"
    assert lines["L4"]["normalized_unit"] == "lump_sum"

    assert lines["L5"]["pricing_status"] == "within_reference_range"
    assert lines["L5"]["evidence_supported"] is False
    assert "bedroom" in lines["L5"]["evidence_note"].lower()


def test_demo_static_pdf_media_serves_200() -> None:
    resp = client.get("/api/media/demo/hyd001_contractor_quote_30000.pdf")
    assert resp.status_code == 200
    assert resp.content.startswith(b"%PDF")
