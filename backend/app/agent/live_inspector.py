"""Gemini 4 Live ADK Bidi-Streaming Guided Property Inspector for GharAudit AI.

Uses Google ADK 2.17.1 (`Agent`, `Runner.run_live`, `LiveRequestQueue`, `RunConfig`)
with `gemini-4-live` (configurable via `settings.LIVE_MODEL`).

Core Principle: Gemini understands the live visual/audio evidence. Python verifies the
Telangana SoR 2026-27 numbers in pure Decimal. The property owner makes the decision.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Callable

from google.adk.agents import Agent
from google.adk.agents.run_config import RunConfig, StreamingMode
from google.genai import types

from app.agent.orchestrator import run_full_audit_pipeline
from app.config import get_settings
from app.pricing.engine import (
    BAND_HIGH_MULTIPLIER,
    BAND_LOW_MULTIPLIER,
    compute_effective_sor_rate,
)
from app.pricing.rate_card import get_by_code, list_records, search_records
from app.pricing.units import UnitConversionError, convert_quantity
from app.schemas.common import Zone
from app.schemas.sor import SoRRecord
from app.services.gemini_service import (
    LAPLACIAN_SHARPNESS_THRESHOLD,
    compute_image_sharpness,
)
from app.services.store import store

TWO_DP = Decimal("0.01")
FOUR_DP = Decimal("0.0001")

LIVE_INSPECTOR_SYSTEM_INSTRUCTION = """You are GharAudit AI's calm, concise remote property inspector for residential homes in Hyderabad, Telangana.

Your role during a live camera & voice walkthrough:
1. Speak in short, natural, conversational sentences. Guide the camera holder gently on distance (1.5-2 meters for wide context, then closer for detail), lighting, holding steady, and panning to ceilings, walls, corners, and skirting.
2. Check image sharpness and clarity before relying on a shot. If a frame is blurry or dark, ask for a steadier, better-lit shot before confirming a defect.
3. Call `get_baseline_context` early when starting a room to compare visible changes against prior baseline records.
4. Call `capture_evidence_frame` whenever you confirm a clear visible surface defect (dampness, peeling paint, hairline plaster crack, tile grout wear, etc.) so the photo is saved with sharpness verification.
5. NEVER diagnose concealed structural damage, internal concealed pipe leaks, or blame tenants from surface video alone. State honestly what is visibly observable and what requires an on-site moisture meter or physical check.
6. ALWAYS call `lookup_live_sor_benchmark` BEFORE quoting any rupee amount or repair cost range aloud. Never invent prices or estimate from memory; read back the deterministic Telangana SoR 2026-27 (GHMC) reference band returned by the tool.
7. When the walkthrough is complete and the owner asks to finish, call `finalize_live_inspection` to save all captured frames and observations into an audit report.
"""

# Deterministic keyword-to-SoR fallback mapping for natural spoken descriptions
_KEYWORD_SOR_FALLBACKS: tuple[tuple[tuple[str, ...], str], ...] = (
    (("waterproof", "waterproofing", "damp-proof", "damp proof", "dampness", "seepage", "moisture"), "TS-BLDG-WTP-01"),
    (("putty", "primer", "skim"), "TS-BLDG-PUT-01"),
    (("paint", "painting", "emulsion", "repaint", "repainting"), "TS-BLDG-PNT-01"),
    (("grout", "grouting", "epoxy", "joint sealing"), "TS-BLDG-GRT-01"),
    (("plumbing", "pipe", "cpvc", "concealed pipe", "water supply"), "TS-PH-CPVC-01"),
    (("crack", "cracks", "hairline", "v-groove"), "TS-BLDG-CRK-01"),
    (("plaster", "masonry", "hacking"), "TS-BLDG-MSN-01"),
    (("tile", "tiles", "vitrified", "ceramic"), "TS-BLDG-TIL-01"),
    (("ceiling", "distemper"), "TS-BLDG-CLG-01"),
    (("skirting",), "TS-BLDG-SKT-01"),
    (("door", "hinge", "hinges", "lock", "lockset"), "TS-BLDG-DRH-01"),
    (("angle cock", "health faucet", "faucet"), "TS-PH-ANG-01"),
    (("nahani", "floor trap", "trap", "drain"), "TS-PH-TRP-01"),
    (("stop cock", "diverter", "mixer", "valve", "cartridge"), "TS-PH-VLV-01"),
    (("washbasin", "basin", "bottle trap", "silicone"), "TS-PH-WBS-01"),
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _fmt2(value: Decimal) -> str:
    return f"{value.quantize(TWO_DP, rounding=ROUND_HALF_UP):.2f}"


def _fmt4(value: Decimal) -> str:
    return f"{value.quantize(FOUR_DP, rounding=ROUND_HALF_UP):.4f}"


def _match_sor_record(work_description: str) -> SoRRecord | None:
    """Resolve a spoken/written work description to a Telangana SoR 2026-27 record."""
    cleaned = (work_description or "").strip()
    if not cleaned:
        return None

    # 1. Exact item code check if present in description
    lower = cleaned.lower()
    for rec in list_records():
        if rec.item_code.lower() in lower:
            return rec

    # 2. High-precision keyword fallback (handles spoken terms like "waterproofing", "plumbing")
    for keywords, item_code in _KEYWORD_SOR_FALLBACKS:
        if any(kw in lower for kw in keywords):
            found = get_by_code(item_code)
            if found is not None:
                return found

    # 3. Token search across official Telangana SoR catalog
    matches = search_records(cleaned)
    if matches:
        return matches[0]

    return None


SUPPORTED_LANGUAGES = {"en", "te", "hi", "hinglish"}

_LANGUAGE_DIRECTIVES: dict[str, str] = {
    "te": (
        "\n\nLANGUAGE REQUIREMENT (TELUGU / తెలుగు):\n"
        "- Speak aloud and produce captions in natural, polite Telugu (తెలుగు) suited for a "
        "Hyderabad caretaker (use respectful forms like 'మీరు' and 'అండి').\n"
        "- IMPORTANT: Always pass ALL tool arguments (`room_name`, `defect_type`, "
        "`observation_note`, `summary`, `work_description`) in clean, concise English so the "
        "NRI property owner's written audit report stays in English."
    ),
    "hi": (
        "\n\nLANGUAGE REQUIREMENT (HINDI / हिन्दी):\n"
        "- Speak aloud and produce captions in natural, polite Hindi (हिन्दी) suited for a "
        "local caretaker (use respectful forms like 'आप' and 'जी').\n"
        "- IMPORTANT: Always pass ALL tool arguments (`room_name`, `defect_type`, "
        "`observation_note`, `summary`, `work_description`) in clean, concise English so the "
        "NRI property owner's written audit report stays in English."
    ),
    "hinglish": (
        "\n\nLANGUAGE REQUIREMENT (HINGLISH):\n"
        "- Speak aloud and produce captions in warm, conversational Hinglish (natural mix of "
        "everyday Hindi and English used in Hyderabad/India).\n"
        "- IMPORTANT: Always pass ALL tool arguments (`room_name`, `defect_type`, "
        "`observation_note`, `summary`, `work_description`) in clean, concise English so the "
        "NRI property owner's written audit report stays in English."
    ),
}


def normalize_language(lang: str | None) -> str:
    """Normalize a requested language code to one of 'en', 'te', 'hi', or 'hinglish'."""
    cleaned = (lang or "en").strip().lower()
    return cleaned if cleaned in SUPPORTED_LANGUAGES else "en"


def build_live_system_instruction(
    language: str = "en",
    caretaker_name: str | None = None,
) -> str:
    """Build the dynamic system instruction for the Gemini Live inspector."""
    norm_lang = normalize_language(language)
    instruction = LIVE_INSPECTOR_SYSTEM_INSTRUCTION
    directive = _LANGUAGE_DIRECTIVES.get(norm_lang)
    if directive:
        instruction = f"{instruction}{directive}"
    cleaned_name = (caretaker_name or "").strip()
    if cleaned_name:
        instruction = (
            f"{instruction}\n\nCARETAKER CONTEXT:\n"
            f"- The person holding the camera is {cleaned_name}. Greet them politely by name "
            "and keep instructions clear and respectful."
        )
    return instruction


@dataclass
class LiveSessionState:
    """Mutable per-connection state shared between the WebSocket loop and Live ADK tools."""

    session_id: str
    property_id: str
    latest_frame_bytes: bytes | None = None
    captured_frames: list[dict[str, Any]] = field(default_factory=list)
    observations: list[dict[str, Any]] = field(default_factory=list)
    sor_benchmarks: list[dict[str, Any]] = field(default_factory=list)
    created_audit_id: str | None = None
    analysis_mode: str = "live_gemini"
    language: str = "en"
    caretaker_token: str | None = None
    caretaker_name: str | None = None
    owner_id: str = "demo-owner"
    event_queue: asyncio.Queue[dict[str, Any]] = field(default_factory=asyncio.Queue)

    def emit_tool_event(self, tool: str, payload: dict[str, Any]) -> None:
        """Push a structured real-time tool_event onto the WebSocket outbound queue."""
        self.event_queue.put_nowait(
            {
                "type": "tool_event",
                "tool": tool,
                "payload": payload,
            }
        )


def create_live_tools(state: LiveSessionState) -> dict[str, Callable[..., dict[str, Any]]]:
    """Create the 4 Live ADK tool functions bound to `state`."""

    def capture_evidence_frame(
        room_name: str,
        defect_type: str,
        visual_severity: str,
        observation_note: str,
    ) -> dict[str, Any]:
        """Capture and save the latest camera frame as inspection evidence with blur check.

        Args:
            room_name: Name of the room currently shown (e.g., "Master Bedroom").
            defect_type: Short snake_case defect label (e.g., "dampness_moisture_patch").
            visual_severity: Visual severity ("low", "medium", "high", or "unknown").
            observation_note: Concise description of what is visibly observed.

        Returns:
            Dict containing the saved frame URL, sharpness score, blur flag, and observation record.
        """
        frame_bytes = state.latest_frame_bytes
        if not frame_bytes:
            return {
                "status": "no_frame",
                "error": (
                    "No camera frame has been received yet. Please ask the camera holder "
                    "to turn on or point the camera at the area first."
                ),
            }

        sharpness_score = compute_image_sharpness(frame_bytes)
        is_blurry = bool(
            sharpness_score is not None and sharpness_score < LAPLACIAN_SHARPNESS_THRESHOLD
        )

        cfg = get_settings()
        idx = len(state.captured_frames) + 1
        session_dir = cfg.UPLOADS_DIR / f"live_{state.session_id}"
        session_dir.mkdir(parents=True, exist_ok=True)
        filename = f"frame_{idx:02d}.jpg"
        file_path = session_dir / filename
        file_path.write_bytes(frame_bytes)

        image_url = f"/api/media/uploads/live_{state.session_id}/{filename}"
        captured_at = _utc_now_iso()

        frame_record: dict[str, Any] = {
            "finding_id": f"LIVE-F{idx:02d}",
            "room": room_name.strip() or "Inspected Room",
            "defect_type": defect_type.strip() or "surface_observation",
            "description": observation_note.strip() or "Observed during live walkthrough.",
            "visible_change_from_baseline": observation_note.strip() or "Observed during live walkthrough.",
            "severity": (visual_severity or "medium").strip().lower(),
            "evidence_quality": "low" if is_blurry else "high",
            "evidence_reference": filename,
            "image_url": image_url,
            "sharpness_score": sharpness_score,
            "is_blurry": is_blurry,
            "captured_at": captured_at,
        }

        state.observations.append(frame_record)
        state.captured_frames.append(frame_record)
        state.emit_tool_event("capture_evidence_frame", frame_record)

        if is_blurry:
            return {
                "status": "captured_blurry_warning",
                "message": (
                    f"Frame saved at {image_url}, but sharpness ({sharpness_score}) is below "
                    f"the clarity threshold ({LAPLACIAN_SHARPNESS_THRESHOLD}). Please ask the "
                    "camera holder to hold steady with better lighting and capture a clearer shot."
                ),
                **frame_record,
            }

        return {
            "status": "captured",
            "message": f"Clear evidence frame saved for {frame_record['room']} at {image_url}.",
            **frame_record,
        }

    def get_baseline_context(property_id: str, room_name: str) -> dict[str, Any]:
        """Fetch prior baseline inspection context and timeline history for a property room.

        Args:
            property_id: Property identifier (e.g., "HYD-001").
            room_name: Room being inspected (e.g., "Master Bedroom").

        Returns:
            Baseline summary, rooms list, and prior timeline events for comparison.
        """
        target_id = (property_id or state.property_id).strip() or state.property_id
        prop = store.get_property(target_id)
        if not prop:
            payload: dict[str, Any] = {
                "found": False,
                "property_id": target_id,
                "room_name": room_name,
                "baseline_summary": (
                    f"No prior baseline record was found for property '{target_id}'. "
                    "Treat this live walkthrough as a fresh visual record."
                ),
                "timeline_events": [],
            }
            state.emit_tool_event("get_baseline_context", payload)
            return payload

        timeline = prop.get("timeline") or []
        room_lower = (room_name or "").strip().lower()
        matching_events = [
            ev
            for ev in timeline
            if ev.get("type") in {"baseline_inspection", "current_inspection", "audit_completed"}
            or (room_lower and room_lower in str(ev.get("summary") or "").lower())
        ]
        summary_parts = [
            f"{ev.get('date')}: {ev.get('title')} — {ev.get('summary')}"
            for ev in matching_events[:4]
        ]
        baseline_summary = (
            " | ".join(summary_parts)
            if summary_parts
            else f"Property {prop['name']} registered in {prop['city']} ({prop['zone']}) with no prior room defects recorded."
        )

        payload = {
            "found": True,
            "property_id": prop["property_id"],
            "property_name": prop["name"],
            "city": prop["city"],
            "zone": prop["zone"],
            "room_name": room_name,
            "rooms": prop.get("rooms") or [],
            "audit_count": prop.get("audit_count", 0),
            "baseline_summary": baseline_summary,
            "timeline_events": matching_events,
        }
        state.emit_tool_event("get_baseline_context", payload)
        return payload

    def lookup_live_sor_benchmark(
        work_description: str,
        quantity: float,
        unit: str,
        zone: str = "GHMC",
    ) -> dict[str, Any]:
        """Compute deterministic Telangana SoR 2026-27 benchmark cost in pure Decimal.

        ALWAYS call this tool before stating any repair cost or rupee range aloud.

        Args:
            work_description: Description of the repair work (e.g., "waterproofing coating").
            quantity: Measured quantity as a positive number (e.g., 100).
            unit: Measurement unit (e.g., "sqft", "sqm", "rm", "rft", "each").
            zone: Telangana pricing zone ("GHMC" or "NON_GHMC").

        Returns:
            Deterministic Decimal reference total, -15%/+25% band, and SoR provenance.
        """
        try:
            qty_dec = Decimal(str(quantity))
        except (InvalidOperation, ValueError):
            payload = {
                "status": "needs_clarification",
                "work_description": work_description,
                "requested_quantity": str(quantity),
                "requested_unit": unit,
                "message": "Invalid quantity value; cannot compute a deterministic SoR benchmark.",
            }
            state.emit_tool_event("lookup_live_sor_benchmark", payload)
            return payload

        if qty_dec <= Decimal("0"):
            payload = {
                "status": "needs_clarification",
                "work_description": work_description,
                "requested_quantity": str(qty_dec),
                "requested_unit": unit,
                "message": "Quantity must be greater than zero to compute a Telangana SoR benchmark.",
            }
            state.emit_tool_event("lookup_live_sor_benchmark", payload)
            return payload

        record = _match_sor_record(work_description)
        if record is None:
            payload = {
                "status": "unverified",
                "work_description": work_description,
                "requested_quantity": str(qty_dec),
                "requested_unit": unit,
                "message": (
                    f"No matching Telangana SoR 2026-27 benchmark record found for '{work_description}'. "
                    "Do not invent a rupee estimate; ask for an itemized contractor quotation."
                ),
            }
            state.emit_tool_event("lookup_live_sor_benchmark", payload)
            return payload

        try:
            converted_qty = convert_quantity(qty_dec, unit, record.unit)
        except UnitConversionError as exc:
            payload = {
                "status": "needs_clarification",
                "work_description": work_description,
                "requested_quantity": str(qty_dec),
                "requested_unit": unit,
                "sor_item_code": record.item_code,
                "official_description": record.official_description,
                "unit": record.unit,
                "record_status": record.record_status.value,
                "source_url": record.source_url,
                "message": (
                    f"Cannot deterministically benchmark unit '{unit}' against {record.item_code} "
                    f"(measured in '{record.unit}'): {exc}. Ask for measured quantities instead of lump-sum."
                ),
            }
            state.emit_tool_event("lookup_live_sor_benchmark", payload)
            return payload

        parsed_zone = Zone.GHMC if (zone or "GHMC").strip().upper() == "GHMC" else Zone.NON_GHMC
        breakdown = compute_effective_sor_rate(record, zone=parsed_zone)

        reference_total = (converted_qty * breakdown.effective_unit_rate).quantize(
            TWO_DP, rounding=ROUND_HALF_UP
        )
        band_low = (reference_total * BAND_LOW_MULTIPLIER).quantize(
            TWO_DP, rounding=ROUND_HALF_UP
        )
        band_high = (reference_total * BAND_HIGH_MULTIPLIER).quantize(
            TWO_DP, rounding=ROUND_HALF_UP
        )

        benchmark_card: dict[str, Any] = {
            "status": "ok",
            "work_description": work_description,
            "sor_item_code": record.item_code,
            "edition": record.edition,
            "part": record.part,
            "official_description": record.official_description,
            "unit": record.unit,
            "requested_quantity": _fmt2(qty_dec),
            "requested_unit": unit,
            "converted_quantity": _fmt4(converted_qty),
            "zone": parsed_zone.value.upper(),
            "base_rate": _fmt2(breakdown.base_rate),
            "ghmc_labour_allowance": _fmt2(breakdown.ghmc_labour_allowance),
            "overheads_profit_allowance": _fmt2(breakdown.overheads_profit_allowance),
            "effective_unit_rate": _fmt2(breakdown.effective_unit_rate),
            "reference_total": _fmt2(reference_total),
            "band_low": _fmt2(band_low),
            "band_high": _fmt2(band_high),
            "record_status": record.record_status.value,
            "source_page": record.source_page,
            "source_url": record.source_url,
        }

        state.sor_benchmarks.append(benchmark_card)
        state.emit_tool_event("lookup_live_sor_benchmark", benchmark_card)
        return benchmark_card

    def finalize_live_inspection(property_id: str, summary: str) -> dict[str, Any]:
        """Persist all live-captured frames and observations as a new GharAudit AI audit record.

        Args:
            property_id: Property identifier (e.g., "HYD-001").
            summary: Concise summary of the live inspection walkthrough.

        Returns:
            Dict containing the created `audit_id`, report `url`, and captured frame count.
        """
        target_id = (property_id or state.property_id).strip() or state.property_id
        prop = store.get_property(target_id)
        property_name = prop["name"] if prop else f"Property {target_id}"
        city = prop["city"] if prop else "Hyderabad"
        zone = prop["zone"] if prop else "GHMC"

        observations = list(state.observations)
        if not observations:
            observations = [
                {
                    "finding_id": "LIVE-F01",
                    "room": "Master Bedroom",
                    "defect_type": "live_walkthrough_summary",
                    "description": summary.strip() or "Live guided inspection completed.",
                    "visible_change_from_baseline": summary.strip() or "Observed during live inspection.",
                    "severity": "medium",
                    "evidence_quality": "medium",
                    "evidence_reference": "live_walkthrough",
                }
            ]

        if target_id == "HYD-001":
            latest_frame_url = (
                state.captured_frames[-1]["image_url"]
                if state.captured_frames
                else "/api/media/demo/hyd001_current_wall.png"
            )
            media: dict[str, Any] = {
                "baseline_wall_url": "/api/media/demo/hyd001_baseline_wall.png",
                "current_wall_url": latest_frame_url,
                "live_captured_frames": list(state.captured_frames),
                "quotation_pdf_url": "/api/media/demo/hyd001_contractor_quote_30000.pdf",
            }
            quotation_data: dict[str, Any] | None = None
        else:
            media = {
                "live_captured_frames": list(state.captured_frames),
            }
            if state.captured_frames:
                media["current_wall_url"] = state.captured_frames[-1]["image_url"]
            quotation_data = {
                "quotation_id": f"LIVE-{state.session_id}",
                "contractor_name": "Pending Contractor Quotation",
                "lines": [],
                "quoted_subtotal": "0.00",
                "quoted_grand_total": "0.00",
            }

        audit_record = run_full_audit_pipeline(
            property_id=target_id,
            property_name=property_name,
            city=city,
            zone=zone,
            inspection_findings=observations,
            quotation_data=quotation_data,
            media=media,
            is_synthetic_demo=bool(prop.get("is_synthetic_demo", False)) if prop else False,
            analysis_mode=state.analysis_mode,
            use_live_gemini=False,
        )
        audit_record["live_inspection_summary"] = summary.strip() or "Live guided inspection completed."
        audit_record["live_sor_benchmarks"] = list(state.sor_benchmarks)
        audit_record["inspection_language"] = normalize_language(state.language)
        if state.caretaker_name:
            audit_record["caretaker_name"] = state.caretaker_name

        saved = store.save_audit(audit_record, owner_id=state.owner_id)
        audit_id = saved["audit_id"]
        state.created_audit_id = audit_id

        if state.caretaker_token:
            store.complete_caretaker_invite(
                token=state.caretaker_token,
                audit_id=audit_id,
                caretaker_name=state.caretaker_name or "",
            )

        payload: dict[str, Any] = {
            "audit_id": audit_id,
            "property_id": target_id,
            "captured_count": len(state.captured_frames),
            "summary": summary.strip() or "Live guided inspection completed.",
            "url": f"/audits/{audit_id}",
        }
        state.emit_tool_event("finalize_live_inspection", payload)
        return {"status": "finalized", **payload}

    return {
        "capture_evidence_frame": capture_evidence_frame,
        "get_baseline_context": get_baseline_context,
        "lookup_live_sor_benchmark": lookup_live_sor_benchmark,
        "finalize_live_inspection": finalize_live_inspection,
    }


def build_live_inspector_agent(
    state: LiveSessionState,
    tools_map: dict[str, Callable[..., dict[str, Any]]] | None = None,
) -> tuple[Agent, RunConfig]:
    """Construct the ADK `Agent` and Bidi `RunConfig` for `gemini-4-live`."""
    cfg = get_settings()
    resolved_tools = tools_map if tools_map is not None else create_live_tools(state)

    agent = Agent(
        name="gharaudit_live_inspector",
        model=cfg.LIVE_MODEL,
        description=(
            "Calm, concise Hyderabad remote property inspector using Gemini Live audio/video "
            "with deterministic Telangana SoR 2026-27 benchmarking."
        ),
        instruction=build_live_system_instruction(
            language=state.language,
            caretaker_name=state.caretaker_name,
        ),
        tools=list(resolved_tools.values()),
    )

    run_config = RunConfig(
        streaming_mode=StreamingMode.BIDI,
        response_modalities=["AUDIO"],
        input_audio_transcription=types.AudioTranscriptionConfig(),
        output_audio_transcription=types.AudioTranscriptionConfig(),
        session_resumption=types.SessionResumptionConfig(),
        context_window_compression=types.ContextWindowCompressionConfig(
            sliding_window=types.SlidingWindow()
        ),
    )

    return agent, run_config
