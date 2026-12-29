"""FastAPI application entrypoint for GharAudit AI."""

from __future__ import annotations

import asyncio
import base64
import binascii
import logging
import os
import uuid
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from google.adk.agents.live_request_queue import LiveRequestQueue
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types
from pydantic import BaseModel, Field

from app.agent.live_inspector import (
    LiveSessionState,
    build_live_inspector_agent,
    create_live_tools,
    normalize_language,
)
from app.agent.orchestrator import run_full_audit_pipeline
from app.agent.tools import generate_repair_request
from app.auth import get_owner_id, get_owner_profile, login_owner
from app.config import get_settings
from app.pricing.engine import audit_quotation
from app.pricing.rate_card import get_by_code, list_records
from app.schemas.common import Zone
from app.schemas.quotation import Quotation, QuotationLineItem
from app.schemas.sor import SoRRecord
from app.services.gemini_service import analyze_inspection_pair, extract_quotation_document
from app.services.pdf_report import generate_audit_pdf
from app.services.store import store

APP_VERSION = "0.1.0"
TWO_DP = Decimal("0.01")
FOUR_DP = Decimal("0.0001")
# Keep uploads <= 25 MB so requests stay safely under Cloud Run's 32 MiB HTTP/1.1 limit.
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
UPLOAD_LIMIT_ERROR = (
    "Upload exceeds the 25 MB limit. Please compress or resize your photo or PDF and try again."
)

logger = logging.getLogger(__name__)

settings = get_settings()
settings.DEMO_MEDIA_DIR.mkdir(parents=True, exist_ok=True)
settings.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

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
app.mount(
    "/api/media/uploads",
    StaticFiles(directory=str(settings.UPLOADS_DIR)),
    name="uploads-media",
)


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------


class CreatePropertyRequest(BaseModel):
    name: str = Field(..., min_length=1)
    city: str = Field(default="Hyderabad")
    zone: str = Field(default="GHMC")
    rooms: list[str] = Field(
        default_factory=lambda: ["Master Bedroom", "Living Room", "Bathroom", "Kitchen"]
    )


class RunAuditRequest(BaseModel):
    property_id: str = Field(default="HYD-001")
    property_name: str | None = None
    city: str | None = None
    zone: str | None = None
    inspection_findings: list[dict[str, Any]] | None = None
    quotation: dict[str, Any]
    media: dict[str, Any] | None = None
    baseline_image_url: str | None = None
    current_image_url: str | None = None
    analysis_mode: str = Field(default="synthetic_replay")
    owner_name: str = Field(default="Property Owner")
    contractor_name: str | None = None


class RepairRequestDraftPayload(BaseModel):
    channel: str = Field(default="whatsapp")
    custom_notes: str = Field(default="")
    owner_name: str = Field(default="Property Owner")
    contractor_name: str | None = None


class LoginRequest(BaseModel):
    name: str | None = None
    email: str | None = None
    mode: str | None = None


class CaretakerInviteRequest(BaseModel):
    note: str = Field(default="")


def _fmt2(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return f"{value.quantize(TWO_DP, rounding=ROUND_HALF_UP):.2f}"


def _fmt4(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return f"{value.quantize(FOUR_DP, rounding=ROUND_HALF_UP):.4f}"


def _parse_bool(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    return str(val or "").strip().lower() in {"1", "true", "yes", "on"}


def _assert_owner(
    resource_owner_id: str | None,
    request: Request,
    *,
    allow_demo_read: bool = False,
    resource_id: str = "",
    allow_query_owner_fallback: bool = False,
) -> str:
    """Enforce owner workspace isolation, allowing HYD-001/hyd-001 demo reads when permitted."""
    req_owner_id = get_owner_id(request)
    if allow_query_owner_fallback and not (request.headers.get("X-Owner-Id") or "").strip():
        qp_owner = (request.query_params.get("owner_id") or "").strip()
        if qp_owner:
            req_owner_id = qp_owner

    normalized_resource_owner = (resource_owner_id or "demo-owner").strip() or "demo-owner"
    if normalized_resource_owner == req_owner_id:
        return req_owner_id
    if allow_demo_read and resource_id in {"HYD-001", "hyd-001"}:
        return req_owner_id
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Access denied: this resource belongs to another owner.",
    )


def _enforce_content_length_limit(request: Request) -> None:
    raw_len = request.headers.get("content-length")
    if raw_len and raw_len.isdigit() and int(raw_len) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=UPLOAD_LIMIT_ERROR,
        )


async def _read_upload_limited(upload: Any, remaining_bytes: int) -> bytes:
    """Read an uploaded file in chunks and reject immediately if it exceeds remaining_bytes."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > remaining_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=UPLOAD_LIMIT_ERROR,
            )
        chunks.append(chunk)
    return b"".join(chunks)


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


# ---------------------------------------------------------------------------
# Sprint 1 Endpoints (100% Backward-Compatible)
# ---------------------------------------------------------------------------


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
        "live": {"model": cfg.LIVE_MODEL},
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
        "execution_mode": "synthetic_fallback",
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


# ---------------------------------------------------------------------------
# Direct Test Auth Endpoints (v2)
# ---------------------------------------------------------------------------


@app.post("/api/v1/auth/login")
def auth_login(payload: LoginRequest) -> dict[str, Any]:
    """Direct test login returning deterministic owner_id (or demo-owner)."""
    try:
        return login_owner(
            name=payload.name,
            email=payload.email,
            mode=payload.mode,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@app.get("/api/v1/auth/me")
def auth_me(request: Request) -> dict[str, Any]:
    """Return the active owner profile resolved from X-Owner-Id."""
    owner_id = get_owner_id(request)
    return get_owner_profile(owner_id)


# ---------------------------------------------------------------------------
# Sprint 2-3 Endpoints: Properties & Full Audit Workflow
# ---------------------------------------------------------------------------


@app.get("/api/v1/properties")
def list_properties(request: Request) -> dict[str, Any]:
    """List HYD-001 plus properties belonging to the active owner."""
    owner_id = get_owner_id(request)
    items = store.list_properties(owner_id=owner_id)
    return {"count": len(items), "items": items}


@app.post("/api/v1/properties", status_code=status.HTTP_201_CREATED)
def create_property(payload: CreatePropertyRequest, request: Request) -> dict[str, Any]:
    """Create a new property record scoped to the active owner."""
    owner_id = get_owner_id(request)
    return store.create_property(
        name=payload.name,
        city=payload.city,
        zone=payload.zone,
        rooms=payload.rooms,
        owner_id=owner_id,
    )


@app.get("/api/v1/properties/{property_id}")
def get_property_detail(property_id: str, request: Request) -> dict[str, Any]:
    """Return full property detail including chronological timeline and audits."""
    owner_id = get_owner_id(request)
    prop = store.get_property(property_id, owner_id=owner_id)
    if not prop:
        raise HTTPException(status_code=404, detail=f"Property '{property_id}' not found.")
    _assert_owner(
        prop.get("owner_id"),
        request,
        allow_demo_read=True,
        resource_id=property_id,
    )
    return prop


@app.post(
    "/api/v1/properties/{property_id}/caretaker-invite",
    status_code=status.HTTP_201_CREATED,
)
def create_caretaker_invite_endpoint(
    property_id: str,
    request: Request,
    payload: CaretakerInviteRequest | None = None,
) -> dict[str, Any]:
    """Create a shareable caretaker walkthrough invite token for a property."""
    owner_id = get_owner_id(request)
    prop = store.get_property(property_id, owner_id=owner_id)
    if not prop:
        raise HTTPException(status_code=404, detail=f"Property '{property_id}' not found.")
    _assert_owner(
        prop.get("owner_id"),
        request,
        allow_demo_read=True,
        resource_id=property_id,
    )
    note = payload.note if payload else ""
    invite = store.create_caretaker_invite(
        property_id=property_id,
        owner_id=owner_id,
        note=note,
    )
    return invite


@app.get("/api/v1/walkthrough/{token}")
def get_caretaker_walkthrough(token: str) -> dict[str, Any]:
    """Public caretaker lookup returning safe non-financial property walkthrough context only."""
    invite = store.get_caretaker_invite(token)
    if not invite:
        raise HTTPException(status_code=404, detail="Caretaker invite link not found.")
    return {
        "token": invite["token"],
        "property_id": invite["property_id"],
        "property_name": invite["property_name"],
        "city": invite["city"],
        "zone": invite["zone"],
        "rooms": invite["rooms"],
        "note": invite["note"],
        "status": invite["status"],
        "completed_at": invite["completed_at"],
    }


@app.get("/api/v1/audits")
def list_audits(request: Request) -> dict[str, Any]:
    """List hyd-001 plus audits belonging to the active owner."""
    owner_id = get_owner_id(request)
    items = store.list_audits(owner_id=owner_id)
    return {"count": len(items), "items": items}


@app.get("/api/v1/audits/{audit_id}")
def get_audit_detail(audit_id: str, request: Request) -> dict[str, Any]:
    """Return complete audit detail including inspection findings, quotation, tool trace, and drafts."""
    audit = store.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail=f"Audit '{audit_id}' not found.")
    _assert_owner(
        audit.get("owner_id"),
        request,
        allow_demo_read=True,
        resource_id=audit_id,
    )
    return audit


@app.get("/api/v1/audits/{audit_id}/report.pdf")
def download_audit_report_pdf(audit_id: str, request: Request) -> Response:
    """Generate and return a branded ReportLab PDF audit report."""
    audit = store.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail=f"Audit '{audit_id}' not found.")
    _assert_owner(
        audit.get("owner_id"),
        request,
        allow_demo_read=True,
        resource_id=audit_id,
        allow_query_owner_fallback=True,
    )
    pdf_bytes = generate_audit_pdf(audit)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="gharaudit-{audit_id}.pdf"'
        },
    )


@app.post("/api/v1/audits/compare")
async def compare_inspection_photos(request: Request) -> dict[str, Any]:
    """Compare baseline and current inspection photos (multipart upload OR JSON demo trigger)."""
    _enforce_content_length_limit(request)
    content_type = request.headers.get("content-type", "").lower()
    baseline_bytes: bytes | None = None
    current_bytes: bytes | None = None
    room = "Master Bedroom"
    property_id = "HYD-001"
    filename_hint = ""
    use_demo_blurry = False
    use_live_gemini = True

    if "multipart/form-data" in content_type:
        form = await request.form()
        room = str(form.get("room") or "Master Bedroom")
        property_id = str(form.get("property_id") or "HYD-001")
        current_preset = str(form.get("current_preset") or "").strip().lower()
        use_demo_blurry = _parse_bool(form.get("use_demo_blurry")) or (
            current_preset == "hyd001_blurry_fixture"
        )
        if form.get("use_live_gemini") is not None:
            use_live_gemini = _parse_bool(form.get("use_live_gemini"))

        remaining = MAX_UPLOAD_BYTES
        baseline_upload = form.get("baseline_file")
        current_upload = form.get("current_file")
        if baseline_upload is not None and hasattr(baseline_upload, "read"):
            baseline_bytes = await _read_upload_limited(baseline_upload, remaining)
            remaining -= len(baseline_bytes)
        if current_upload is not None and hasattr(current_upload, "read"):
            current_bytes = await _read_upload_limited(current_upload, remaining)
            filename_hint = getattr(current_upload, "filename", "") or ""
    else:
        try:
            body = await request.json()
        except Exception:
            body = {}
        room = str(body.get("room") or "Master Bedroom")
        property_id = str(body.get("property_id") or "HYD-001")
        current_preset = str(body.get("current_preset") or "").strip().lower()
        use_demo_blurry = _parse_bool(body.get("use_demo_blurry")) or (
            current_preset == "hyd001_blurry_fixture"
        )
        filename_hint = str(body.get("filename_hint") or "")
        if "use_live_gemini" in body:
            use_live_gemini = _parse_bool(body.get("use_live_gemini"))

    saved_baseline_url: str | None = None
    saved_current_url: str | None = None
    if baseline_bytes is not None:
        photo_dir = settings.UPLOADS_DIR / "audit_photos"
        photo_dir.mkdir(parents=True, exist_ok=True)
        b_name = f"base_{uuid.uuid4().hex[:10]}.jpg"
        (photo_dir / b_name).write_bytes(baseline_bytes)
        saved_baseline_url = f"/api/media/uploads/audit_photos/{b_name}"
    if current_bytes is not None:
        photo_dir = settings.UPLOADS_DIR / "audit_photos"
        photo_dir.mkdir(parents=True, exist_ok=True)
        c_name = f"curr_{uuid.uuid4().hex[:10]}.jpg"
        (photo_dir / c_name).write_bytes(current_bytes)
        saved_current_url = f"/api/media/uploads/audit_photos/{c_name}"

    # Load demo assets when requested or when no files were uploaded
    if use_demo_blurry:
        blurry_path = settings.DEMO_MEDIA_DIR / "hyd001_blurry_fixture.png"
        if blurry_path.exists():
            current_bytes = blurry_path.read_bytes()
        filename_hint = filename_hint or "hyd001_blurry_fixture.png"
        saved_current_url = saved_current_url or "/api/media/demo/hyd001_blurry_fixture.png"
        use_live_gemini = False
    elif current_bytes is None:
        base_path = settings.DEMO_MEDIA_DIR / "hyd001_baseline_wall.png"
        curr_path = settings.DEMO_MEDIA_DIR / "hyd001_current_wall.png"
        if base_path.exists() and baseline_bytes is None:
            baseline_bytes = base_path.read_bytes()
            saved_baseline_url = saved_baseline_url or "/api/media/demo/hyd001_baseline_wall.png"
        if curr_path.exists():
            current_bytes = curr_path.read_bytes()
            saved_current_url = saved_current_url or "/api/media/demo/hyd001_current_wall.png"
        filename_hint = filename_hint or "hyd001_current_wall.png"
        use_live_gemini = False

    result = analyze_inspection_pair(
        baseline_bytes=baseline_bytes,
        current_bytes=current_bytes,
        room_name=room,
        filename_hint=filename_hint,
        use_live_gemini=use_live_gemini,
    )
    return {
        "property_id": property_id,
        "room": room,
        "analysis_mode": result["analysis_mode"],
        "execution_mode": result.get(
            "execution_mode",
            "live_gemini" if result["analysis_mode"] == "live_gemini" else "synthetic_fallback",
        ),
        "is_synthetic": result["is_synthetic"],
        "evidence_quality": result["evidence_quality"],
        "unable_to_assess": result["evidence_quality"] == "low",
        "warning": result["uncertainty_note"] if result["evidence_quality"] == "low" else None,
        "sharpness_score": result.get("sharpness_score"),
        "baseline_image_url": saved_baseline_url,
        "current_image_url": saved_current_url,
        "summary": result["summary"],
        "uncertainty_note": result["uncertainty_note"],
        "recommended_next_inspection": result["recommended_next_inspection"],
        "inspection_findings": result["findings"],
        "findings": result["findings"],
    }


@app.post("/api/v1/audits/extract-quotation")
async def extract_quotation_endpoint(request: Request) -> dict[str, Any]:
    """Extract editable structured quotation lines (multipart upload OR JSON demo trigger)."""
    _enforce_content_length_limit(request)
    content_type = request.headers.get("content-type", "").lower()
    file_bytes: bytes | None = None
    filename = ""
    demo_case: str | None = None
    use_live_gemini = True

    if "multipart/form-data" in content_type:
        form = await request.form()
        demo_case = str(form.get("demo_case") or "") or None
        quotation_preset = str(form.get("quotation_preset") or "").strip().lower()
        if not demo_case and quotation_preset:
            if "bad_math" in quotation_preset:
                demo_case = "bad-math"
            else:
                demo_case = "hyd-001"
        if form.get("use_live_gemini") is not None:
            use_live_gemini = _parse_bool(form.get("use_live_gemini"))
        upload = form.get("quotation_file") or form.get("file")
        if upload is not None and hasattr(upload, "read"):
            file_bytes = await _read_upload_limited(upload, MAX_UPLOAD_BYTES)
            filename = getattr(upload, "filename", "") or ""
    else:
        try:
            body = await request.json()
        except Exception:
            body = {}
        demo_case = body.get("demo_case")
        filename = str(body.get("filename") or "")
        if "use_live_gemini" in body:
            use_live_gemini = _parse_bool(body.get("use_live_gemini"))
        if not demo_case and not filename:
            demo_case = "hyd-001"

    extracted = extract_quotation_document(
        file_bytes=file_bytes,
        filename=filename,
        demo_case=demo_case,
        use_live_gemini=use_live_gemini,
    )
    return {
        "quotation": extracted,
        "extracted_quotation": extracted,
        **extracted,
    }


@app.post("/api/v1/audits/run")
def run_audit_endpoint(payload: RunAuditRequest, request: Request) -> dict[str, Any]:
    """Run deterministic Python audit + evidence matching + ADK tool trace and save to store."""
    owner_id = get_owner_id(request)
    prop = store.get_property(payload.property_id, owner_id=owner_id)
    property_name = (
        payload.property_name
        or (prop["name"] if prop else f"Property {payload.property_id}")
    )
    city = payload.city or (prop["city"] if prop else "Hyderabad")
    zone = payload.zone or (prop["zone"] if prop else "GHMC")

    media = dict(payload.media) if isinstance(payload.media, dict) else {}
    if payload.baseline_image_url and not media.get("baseline_wall_url"):
        media["baseline_wall_url"] = payload.baseline_image_url
    if payload.current_image_url and not media.get("current_wall_url"):
        media["current_wall_url"] = payload.current_image_url

    audit_record = run_full_audit_pipeline(
        property_id=payload.property_id,
        property_name=property_name,
        city=city,
        zone=zone,
        inspection_findings=payload.inspection_findings,
        quotation_data=payload.quotation,
        media=media or None,
        is_synthetic_demo=bool(prop.get("is_synthetic_demo", False)) if prop else False,
        analysis_mode=payload.analysis_mode,
        contractor_name=payload.contractor_name,
        owner_name=payload.owner_name,
        use_live_gemini=False,
    )
    return store.save_audit(audit_record, owner_id=owner_id)


@app.put("/api/v1/audits/{audit_id}/quotation")
def update_audit_quotation(
    audit_id: str,
    payload: dict[str, Any],
    request: Request,
) -> dict[str, Any]:
    """Owner edit checkpoint: re-run deterministic Python audit with edited quotation lines."""
    existing = store.get_audit(audit_id)
    if not existing:
        raise HTTPException(status_code=404, detail=f"Audit '{audit_id}' not found.")
    _assert_owner(
        existing.get("owner_id"),
        request,
        allow_demo_read=False,
        resource_id=audit_id,
    )
    quotation_payload = payload.get("quotation") if isinstance(payload.get("quotation"), dict) else payload
    updated = store.reaudit_with_edits(audit_id=audit_id, quotation_payload=quotation_payload)
    if not updated:
        raise HTTPException(status_code=404, detail=f"Audit '{audit_id}' not found.")
    return updated


@app.post("/api/v1/audits/{audit_id}/repair-request")
def regenerate_repair_request(
    audit_id: str,
    payload: RepairRequestDraftPayload,
    request: Request,
) -> dict[str, Any]:
    """Regenerate a polite, evidence-grounded clarification request for WhatsApp or Email."""
    audit = store.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail=f"Audit '{audit_id}' not found.")
    _assert_owner(
        audit.get("owner_id"),
        request,
        allow_demo_read=False,
        resource_id=audit_id,
    )

    contractor_name = (
        payload.contractor_name
        or (audit.get("extracted_quotation") or {}).get("contractor_name")
        or "Contractor"
    )
    draft = generate_repair_request(
        audit_payload=audit,
        channel=payload.channel,
        owner_name=payload.owner_name,
        contractor_name=contractor_name,
        custom_notes=payload.custom_notes,
    )
    store.update_repair_request(
        audit_id=audit_id,
        channel=draft["channel"],
        draft_text=draft["draft_text"],
        updated_at=draft["updated_at"],
    )
    return {
        "channel": draft["channel"],
        "draft_text": draft["draft_text"],
        "updated_at": draft["updated_at"],
    }


# ---------------------------------------------------------------------------
# Live Guided Property Inspection WebSocket (Gemini 4 Live + ADK 2.17.1)
# ---------------------------------------------------------------------------


def _decode_b64_payload(raw_b64: str) -> bytes:
    cleaned = (raw_b64 or "").strip()
    if not cleaned:
        return b""
    if "," in cleaned and cleaned.lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    try:
        return base64.b64decode(cleaned)
    except (ValueError, binascii.Error):
        return b""


@app.websocket("/api/v1/live/inspect/{property_id}")
async def live_inspect_websocket(websocket: WebSocket, property_id: str) -> None:
    """Real-time bidirectional Gemini 4 Live audio/video inspection WebSocket."""
    await websocket.accept()

    cfg = get_settings()
    session_id = uuid.uuid4().hex[:10]
    is_live = bool(cfg.GEMINI_API_KEY and cfg.GEMINI_API_KEY.strip())

    qp = websocket.query_params
    lang = normalize_language(qp.get("lang"))
    raw_token = (qp.get("token") or "").strip() or None
    caretaker_name = (qp.get("caretaker_name") or "").strip() or None
    owner_id = (qp.get("owner_id") or "demo-owner").strip() or "demo-owner"
    resolved_token: str | None = None

    if raw_token:
        invite = store.get_caretaker_invite(raw_token)
        if (
            not invite
            or invite.get("status") != "pending"
            or invite.get("property_id") != property_id
        ):
            await websocket.close(code=4403)
            return
        owner_id = invite["owner_id"]
        resolved_token = raw_token
    else:
        prop = store.get_property(property_id, owner_id=owner_id)
        if not prop or (property_id != "HYD-001" and prop.get("owner_id") != owner_id):
            await websocket.close(code=4403)
            return

    state = LiveSessionState(
        session_id=session_id,
        property_id=property_id,
        analysis_mode="live_gemini" if is_live else "synthetic_replay",
        language=lang,
        caretaker_token=resolved_token,
        caretaker_name=caretaker_name,
        owner_id=owner_id,
    )
    tools_map = create_live_tools(state)
    send_lock = asyncio.Lock()

    async def safe_send_json(payload: dict[str, Any]) -> None:
        async with send_lock:
            await websocket.send_json(payload)

    async def forward_tool_events() -> None:
        while True:
            event = await state.event_queue.get()
            await safe_send_json(event)

    tool_event_task = asyncio.create_task(forward_tool_events())

    if not is_live:
        try:
            await safe_send_json(
                {
                    "type": "session_status",
                    "execution_mode": "unavailable",
                    "model": cfg.LIVE_MODEL,
                    "session_id": session_id,
                    "language": state.language,
                    "message": (
                        "GEMINI_API_KEY is not configured on the server. "
                        "Manual capture and finalize still work."
                    ),
                }
            )
            while True:
                msg = await websocket.receive_json()
                msg_type = str(msg.get("type") or "").strip().lower()
                if msg_type == "video":
                    data_b64 = msg.get("data")
                    if isinstance(data_b64, str) and data_b64:
                        raw = _decode_b64_payload(data_b64)
                        if raw:
                            state.latest_frame_bytes = raw
                elif msg_type == "capture_manual":
                    data_b64 = msg.get("data")
                    if isinstance(data_b64, str) and data_b64:
                        raw = _decode_b64_payload(data_b64)
                        if raw:
                            state.latest_frame_bytes = raw
                    room_name = str(msg.get("room_name") or msg.get("room") or "Master Bedroom")
                    note = str(
                        msg.get("note")
                        or "Manual evidence frame captured by owner/inspector."
                    )
                    res = tools_map["capture_evidence_frame"](
                        room_name,
                        "manual_snapshot",
                        "medium",
                        note,
                    )
                    if res.get("status") == "no_frame":
                        await safe_send_json(
                            {
                                "type": "tool_event",
                                "tool": "capture_evidence_frame",
                                "payload": res,
                            }
                        )
                elif msg_type == "new_issue":
                    state.latest_frame_bytes = None
                elif msg_type == "finalize":
                    summary = str(
                        msg.get("summary") or "Live guided inspection completed."
                    )
                    tools_map["finalize_live_inspection"](property_id, summary)
                elif msg_type == "text":
                    await safe_send_json(
                        {
                            "type": "session_status",
                            "execution_mode": "unavailable",
                            "model": cfg.LIVE_MODEL,
                            "message": (
                                "Gemini Live AI is unavailable because GEMINI_API_KEY is not configured. "
                                "Use Manual Capture and Finalize to save inspection frames."
                            ),
                        }
                    )
        except WebSocketDisconnect:
            pass
        except Exception as exc:
            logger.warning("Live inspect unavailable-mode socket closed with error: %s", exc)
        finally:
            tool_event_task.cancel()
            await asyncio.gather(tool_event_task, return_exceptions=True)
        return

    # Live Gemini 4 Live ADK Bidi-streaming session
    os.environ.setdefault("GEMINI_API_KEY", cfg.GEMINI_API_KEY or "")
    agent, run_config = build_live_inspector_agent(state, tools_map=tools_map)
    session_service = InMemorySessionService()
    app_name = "gharaudit_live"
    user_id = f"owner_{property_id}"
    await session_service.create_session(
        app_name=app_name,
        user_id=user_id,
        session_id=session_id,
    )
    runner = Runner(app_name=app_name, agent=agent, session_service=session_service)
    live_request_queue = LiveRequestQueue()

    await safe_send_json(
        {
            "type": "session_status",
            "execution_mode": "live_gemini",
            "model": cfg.LIVE_MODEL,
            "session_id": session_id,
            "language": state.language,
            "message": "Connected to Gemini 4 Live Inspector.",
        }
    )

    async def upstream_loop() -> None:
        while True:
            msg = await websocket.receive_json()
            msg_type = str(msg.get("type") or "").strip().lower()
            if msg_type == "audio":
                data_b64 = msg.get("data")
                if isinstance(data_b64, str) and data_b64:
                    raw = _decode_b64_payload(data_b64)
                    if raw:
                        live_request_queue.send_realtime(
                            types.Blob(mime_type="audio/pcm;rate=16000", data=raw)
                        )
            elif msg_type == "video":
                data_b64 = msg.get("data")
                if isinstance(data_b64, str) and data_b64:
                    raw = _decode_b64_payload(data_b64)
                    if raw:
                        state.latest_frame_bytes = raw
                        live_request_queue.send_realtime(
                            types.Blob(mime_type="image/jpeg", data=raw)
                        )
            elif msg_type == "text":
                text_val = str(msg.get("text") or "").strip()
                if text_val:
                    live_request_queue.send_content(
                        types.Content(
                            role="user",
                            parts=[types.Part.from_text(text=text_val)],
                        )
                    )
            elif msg_type == "capture_manual":
                data_b64 = msg.get("data")
                if isinstance(data_b64, str) and data_b64:
                    raw = _decode_b64_payload(data_b64)
                    if raw:
                        state.latest_frame_bytes = raw
                        live_request_queue.send_realtime(
                            types.Blob(mime_type="image/jpeg", data=raw)
                        )
                room_name = str(msg.get("room_name") or msg.get("room") or "Master Bedroom")
                note = str(
                    msg.get("note")
                    or "Manual evidence frame captured by owner/inspector."
                )
                res = tools_map["capture_evidence_frame"](
                    room_name,
                    "manual_snapshot",
                    "medium",
                    note,
                )
                if res.get("status") == "no_frame":
                    await safe_send_json(
                        {
                            "type": "tool_event",
                            "tool": "capture_evidence_frame",
                            "payload": res,
                        }
                    )
                else:
                    live_request_queue.send_content(
                        types.Content(
                            role="user",
                            parts=[
                                types.Part.from_text(
                                    text=(
                                        f"I just captured a fresh photo for {room_name} "
                                        f"(frame {res.get('finding_id', '')}). Please inspect this "
                                        "latest image and tell me briefly what visible issue you see."
                                    )
                                )
                            ],
                        )
                    )
            elif msg_type == "new_issue":
                state.latest_frame_bytes = None
                room_name = str(msg.get("room_name") or msg.get("room") or "Master Bedroom")
                issue_num = len(state.captured_frames) + 1
                live_request_queue.send_content(
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_text(
                                text=(
                                    f"Now let's log another issue (#{issue_num}) in {room_name}. "
                                    "Ignore the previous photo and look at the new live camera feed."
                                )
                            )
                        ],
                    )
                )
            elif msg_type == "finalize":
                summary = str(msg.get("summary") or "Live guided inspection completed.")
                tools_map["finalize_live_inspection"](property_id, summary)

    async def downstream_loop() -> None:
        async for event in runner.run_live(
            user_id=user_id,
            session_id=session_id,
            live_request_queue=live_request_queue,
            run_config=run_config,
        ):
            if getattr(event, "interrupted", False):
                await safe_send_json({"type": "interrupted"})

            in_tr = getattr(event, "input_transcription", None)
            if in_tr and getattr(in_tr, "text", None):
                await safe_send_json(
                    {
                        "type": "transcript",
                        "role": "user",
                        "text": in_tr.text,
                        "finished": bool(getattr(in_tr, "finished", False)),
                    }
                )

            out_tr = getattr(event, "output_transcription", None)
            if out_tr and getattr(out_tr, "text", None):
                await safe_send_json(
                    {
                        "type": "transcript",
                        "role": "assistant",
                        "text": out_tr.text,
                        "finished": bool(getattr(out_tr, "finished", False)),
                    }
                )

            content = getattr(event, "content", None)
            parts = getattr(content, "parts", None) if content else None
            if parts:
                for part in parts:
                    inline = getattr(part, "inline_data", None)
                    if (
                        inline
                        and getattr(inline, "data", None)
                        and str(getattr(inline, "mime_type", "") or "").startswith("audio/pcm")
                    ):
                        b64_audio = base64.b64encode(inline.data).decode("ascii")
                        await safe_send_json({"type": "audio", "data": b64_audio})

    upstream_task = asyncio.create_task(upstream_loop())
    downstream_task = asyncio.create_task(downstream_loop())

    try:
        done, pending = await asyncio.wait(
            {upstream_task, downstream_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in done:
            exc = task.exception()
            if exc and not isinstance(exc, (WebSocketDisconnect, asyncio.CancelledError)):
                logger.warning("Gemini Live session task ended with error: %s", exc)
                try:
                    await safe_send_json(
                        {
                            "type": "session_status",
                            "execution_mode": "error",
                            "model": cfg.LIVE_MODEL,
                            "message": f"Live inspection stream ended: {exc}",
                        }
                    )
                except Exception:
                    pass
    except WebSocketDisconnect:
        pass
    finally:
        live_request_queue.close()
        for task in (upstream_task, downstream_task, tool_event_task):
            if not task.done():
                task.cancel()
        await asyncio.gather(
            upstream_task,
            downstream_task,
            tool_event_task,
            return_exceptions=True,
        )
