"""In-memory repository for GharAudit AI properties, timelines, and audits.

Pre-seeded with the canonical HYD-001 synthetic demo property, chronological
inspection timeline, and live-computed deterministic audit `hyd-001`.
"""

from __future__ import annotations

import copy
import secrets
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from app.agent.orchestrator import run_full_audit_pipeline


def _utc_date() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _compute_health_status(audit: dict[str, Any] | None) -> str:
    if not audit:
        return "baseline_only"
    summary = audit.get("summary") or {}
    arith = audit.get("arithmetic_check") or {}
    above = int(summary.get("above_range_count") or 0)
    clarify = int(summary.get("needs_clarification_count") or 0)
    unsupported = int(summary.get("unsupported_by_evidence_count") or 0)
    if above > 0 or arith.get("is_valid") is False:
        return "attention_required"
    if clarify > 0 or unsupported > 0:
        return "review_recommended"
    return "healthy"


class AuditStore:
    """Thread-safe-enough MVP in-memory store for properties and audits."""

    def __init__(self) -> None:
        self._properties: dict[str, dict[str, Any]] = {}
        self._audits: dict[str, dict[str, Any]] = {}
        self._caretaker_invites: dict[str, dict[str, Any]] = {}
        self._seed_hyd001()

    def _seed_hyd001(self) -> None:
        prop_id = "HYD-001"
        prop_name = "Banjara Hills 2BHK — Unit 4B (Synthetic Demo)"
        self._properties[prop_id] = {
            "property_id": prop_id,
            "owner_id": "demo-owner",
            "name": prop_name,
            "city": "Hyderabad",
            "zone": "GHMC",
            "rooms": ["Master Bedroom", "Living Room", "Bathroom", "Kitchen"],
            "is_synthetic_demo": True,
            "created_at": "2026-01-10T09:00:00Z",
            "last_inspection_date": "2026-08-12",
            "timeline": [
                {
                    "event_id": "EVT-HYD001-01",
                    "date": "2026-01-10",
                    "type": "baseline_inspection",
                    "title": "Move-in baseline inspection recorded",
                    "summary": "Clean reference photos captured for Master Bedroom North Wall.",
                    "media_url": "/api/media/demo/hyd001_baseline_wall.png",
                },
                {
                    "event_id": "EVT-HYD001-02",
                    "date": "2026-08-12",
                    "type": "current_inspection",
                    "title": "Current dampness inspection uploaded",
                    "summary": "Observed dampness/moisture patch, peeling acrylic paint, and hairline plaster cracks on Master Bedroom wall.",
                    "media_url": "/api/media/demo/hyd001_current_wall.png",
                },
                {
                    "event_id": "EVT-HYD001-03",
                    "date": "2026-08-15",
                    "type": "quotation_uploaded",
                    "title": "Contractor quotation uploaded (INR 30,000.00)",
                    "summary": "Deccan Home Works & Interiors — 5 line items (Ref: DHW-HYD001-2026).",
                    "media_url": "/api/media/demo/hyd001_contractor_quote_30000.pdf",
                },
                {
                    "event_id": "EVT-HYD001-04",
                    "date": "2026-08-15",
                    "type": "audit_completed",
                    "title": "GharAudit AI deterministic audit completed",
                    "summary": "Audit hyd-001 flagged INR 23,200.00 across 1 above-range item, 1 lump-sum clarification, and 1 item unsupported by bedroom photos.",
                    "audit_id": "hyd-001",
                },
            ],
        }

        seeded_audit = run_full_audit_pipeline(
            property_id=prop_id,
            property_name=prop_name,
            city="Hyderabad",
            zone="GHMC",
            audit_id="hyd-001",
            is_synthetic_demo=True,
            analysis_mode="synthetic_replay",
            use_live_gemini=False,
        )
        seeded_audit["owner_id"] = "demo-owner"
        self._audits["hyd-001"] = seeded_audit

    def _build_property_summary(
        self,
        prop: dict[str, Any],
        owner_id: str = "demo-owner",
    ) -> dict[str, Any]:
        prop_id = prop["property_id"]
        resolved_owner = (owner_id or "demo-owner").strip() or "demo-owner"
        prop_audits = [
            a
            for a in self._audits.values()
            if a["property_id"] == prop_id
            and (a["audit_id"] == "hyd-001" or a.get("owner_id", "demo-owner") == resolved_owner)
        ]
        prop_audits.sort(key=lambda a: a.get("created_at", ""), reverse=True)
        latest = prop_audits[0] if prop_audits else None

        return {
            "property_id": prop_id,
            "owner_id": prop.get("owner_id", "demo-owner"),
            "name": prop["name"],
            "city": prop["city"],
            "zone": prop["zone"],
            "rooms": list(prop["rooms"]),
            "health_status": _compute_health_status(latest),
            "last_inspection_date": prop.get("last_inspection_date"),
            "latest_audit_id": latest["audit_id"] if latest else None,
            "latest_quoted_total": latest["summary"]["quoted_total"] if latest else None,
            "latest_flagged_amount": latest["summary"]["flagged_amount"] if latest else None,
            "audit_count": len(prop_audits),
            "is_synthetic_demo": bool(prop.get("is_synthetic_demo", False)),
        }

    def _build_audit_summary(self, audit: dict[str, Any]) -> dict[str, Any]:
        return {
            "audit_id": audit["audit_id"],
            "owner_id": audit.get("owner_id", "demo-owner"),
            "created_at": audit["created_at"],
            "property_id": audit["property_id"],
            "property_name": audit["property_name"],
            "city": audit["city"],
            "zone": audit["zone"],
            "currency": audit["currency"],
            "analysis_mode": audit["analysis_mode"],
            "is_synthetic_demo": audit["is_synthetic_demo"],
            "quoted_total": audit["summary"]["quoted_total"],
            "verified_reference_total": audit["summary"]["verified_reference_total"],
            "flagged_amount": audit["summary"]["flagged_amount"],
            "total_lines": audit["summary"]["total_lines"],
            "above_range_count": audit["summary"]["above_range_count"],
            "needs_clarification_count": audit["summary"]["needs_clarification_count"],
            "unsupported_by_evidence_count": audit["summary"]["unsupported_by_evidence_count"],
            "arithmetic_valid": audit["arithmetic_check"]["is_valid"],
        }

    def list_properties(self, owner_id: str = "demo-owner") -> list[dict[str, Any]]:
        resolved_owner = (owner_id or "demo-owner").strip() or "demo-owner"
        return [
            self._build_property_summary(p, owner_id=resolved_owner)
            for p in self._properties.values()
            if p["property_id"] == "HYD-001"
            or p.get("owner_id", "demo-owner") == resolved_owner
        ]

    def create_property(
        self,
        name: str,
        city: str = "Hyderabad",
        zone: str = "GHMC",
        rooms: list[str] | None = None,
        owner_id: str = "demo-owner",
    ) -> dict[str, Any]:
        next_num = len(self._properties) + 1
        prop_id = f"HYD-{next_num:03d}"
        while prop_id in self._properties:
            prop_id = f"HYD-{uuid.uuid4().hex[:6].upper()}"

        room_list = [r.strip() for r in (rooms or ["Master Bedroom", "Living Room", "Bathroom", "Kitchen"]) if r.strip()]
        normalized_zone = "GHMC" if zone.strip().lower() == "ghmc" else "NON_GHMC"
        resolved_owner = (owner_id or "demo-owner").strip() or "demo-owner"
        today = _utc_date()

        prop = {
            "property_id": prop_id,
            "owner_id": resolved_owner,
            "name": name.strip(),
            "city": city.strip() or "Hyderabad",
            "zone": normalized_zone,
            "rooms": room_list,
            "is_synthetic_demo": False,
            "created_at": _utc_now_iso(),
            "last_inspection_date": today,
            "timeline": [
                {
                    "event_id": f"EVT-{prop_id}-01",
                    "date": today,
                    "type": "property_created",
                    "title": f"Property added: {name.strip()}",
                    "summary": f"Registered in {city.strip() or 'Hyderabad'} ({normalized_zone}) with {len(room_list)} room(s).",
                }
            ],
        }
        self._properties[prop_id] = prop
        return self._build_property_summary(prop, owner_id=resolved_owner)

    def get_property(
        self,
        property_id: str,
        owner_id: str = "demo-owner",
    ) -> dict[str, Any] | None:
        prop = self._properties.get(property_id)
        if not prop:
            return None
        resolved_owner = (owner_id or "demo-owner").strip() or "demo-owner"
        summary = self._build_property_summary(prop, owner_id=resolved_owner)
        prop_audits = [
            self._build_audit_summary(a)
            for a in self._audits.values()
            if a["property_id"] == property_id
            and (a["audit_id"] == "hyd-001" or a.get("owner_id", "demo-owner") == resolved_owner)
        ]
        prop_audits.sort(key=lambda a: a.get("created_at", ""), reverse=True)
        return {
            **summary,
            "created_at": prop.get("created_at"),
            "timeline": copy.deepcopy(prop.get("timeline") or []),
            "audits": prop_audits,
        }

    def save_audit(
        self,
        audit_record: dict[str, Any],
        owner_id: str | None = None,
    ) -> dict[str, Any]:
        stored = copy.deepcopy(audit_record)
        resolved_owner = (
            (owner_id or "").strip()
            or str(stored.get("owner_id") or "").strip()
            or "demo-owner"
        )
        stored["owner_id"] = resolved_owner
        audit_id = stored["audit_id"]
        self._audits[audit_id] = stored

        prop_id = stored["property_id"]
        prop = self._properties.get(prop_id)
        if prop is not None:
            today = _utc_date()
            prop["last_inspection_date"] = today
            timeline = prop.setdefault("timeline", [])
            if not any(ev.get("audit_id") == audit_id for ev in timeline):
                timeline.append(
                    {
                        "event_id": f"EVT-{audit_id.upper()}",
                        "date": today,
                        "type": "audit_completed",
                        "title": f"Audit {audit_id} completed (INR {stored['summary']['quoted_total']})",
                        "summary": (
                            f"Flagged INR {stored['summary']['flagged_amount']} across "
                            f"{stored['summary']['total_lines']} line(s)."
                        ),
                        "audit_id": audit_id,
                    }
                )
        return copy.deepcopy(stored)

    def get_audit(self, audit_id: str) -> dict[str, Any] | None:
        audit = self._audits.get(audit_id)
        return copy.deepcopy(audit) if audit else None

    def list_audits(self, owner_id: str = "demo-owner") -> list[dict[str, Any]]:
        resolved_owner = (owner_id or "demo-owner").strip() or "demo-owner"
        summaries = [
            self._build_audit_summary(a)
            for a in self._audits.values()
            if a["audit_id"] == "hyd-001"
            or a.get("owner_id", "demo-owner") == resolved_owner
        ]
        summaries.sort(key=lambda a: a.get("created_at", ""), reverse=True)
        return summaries

    def reaudit_with_edits(
        self,
        audit_id: str,
        quotation_payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Re-run deterministic Python audit when owner edits quotation lines."""
        existing = self._audits.get(audit_id)
        if not existing:
            return None

        # Merge edited quotation with existing metadata
        merged_quote = copy.deepcopy(existing.get("extracted_quotation") or {})
        merged_quote.update(quotation_payload)

        # If owner edited lines without explicitly recomputing subtotal/grand_total,
        # keep any explicitly supplied totals so arithmetic checks work as expected.
        if "lines" in quotation_payload and "quoted_subtotal" not in quotation_payload:
            line_sum = Decimal("0.00")
            for ln in quotation_payload["lines"]:
                raw_tot = ln.get("quoted_line_total")
                if raw_tot is not None:
                    line_sum += Decimal(str(raw_tot).replace(",", "").strip())
            merged_quote["quoted_subtotal"] = f"{line_sum:.2f}"
            if "quoted_grand_total" not in quotation_payload:
                add_tax = Decimal("0.00") if merged_quote.get("taxes_included_in_line_items", True) else Decimal(str(merged_quote.get("additional_taxes") or "0.00"))
                other = Decimal(str(merged_quote.get("other_charges") or "0.00"))
                merged_quote["quoted_grand_total"] = f"{(line_sum + add_tax + other):.2f}"

        updated = run_full_audit_pipeline(
            property_id=existing["property_id"],
            property_name=existing["property_name"],
            city=existing["city"],
            zone=existing["zone"],
            audit_id=audit_id,
            inspection_findings=existing.get("inspection_findings"),
            quotation_data=merged_quote,
            media=existing.get("media"),
            is_synthetic_demo=existing.get("is_synthetic_demo", False),
            analysis_mode=existing.get("analysis_mode", "synthetic_replay"),
            use_live_gemini=False,
        )
        updated["created_at"] = existing["created_at"]
        updated["updated_at"] = _utc_now_iso()
        updated["owner_id"] = existing.get("owner_id", "demo-owner")
        self._audits[audit_id] = updated
        return copy.deepcopy(updated)

    def update_repair_request(
        self,
        audit_id: str,
        channel: str,
        draft_text: str,
        updated_at: str,
    ) -> dict[str, Any] | None:
        existing = self._audits.get(audit_id)
        if not existing:
            return None
        drafts = existing.setdefault("repair_request_draft", {})
        drafts[channel] = draft_text
        drafts["updated_at"] = updated_at
        return copy.deepcopy(drafts)

    def create_caretaker_invite(
        self,
        property_id: str,
        owner_id: str,
        note: str = "",
    ) -> dict[str, Any]:
        prop = self._properties.get(property_id)
        if not prop:
            raise KeyError(f"Property '{property_id}' not found.")

        token = secrets.token_urlsafe(9)
        while token in self._caretaker_invites:
            token = secrets.token_urlsafe(9)

        resolved_owner = (owner_id or "demo-owner").strip() or "demo-owner"
        invite: dict[str, Any] = {
            "token": token,
            "property_id": prop["property_id"],
            "owner_id": resolved_owner,
            "property_name": prop["name"],
            "city": prop["city"],
            "zone": prop["zone"],
            "rooms": list(prop["rooms"]),
            "note": (note or "").strip(),
            "status": "pending",
            "created_at": _utc_now_iso(),
            "completed_at": None,
            "caretaker_name": None,
            "audit_id": None,
        }
        self._caretaker_invites[token] = invite
        return copy.deepcopy(invite)

    def get_caretaker_invite(self, token: str) -> dict[str, Any] | None:
        invite = self._caretaker_invites.get((token or "").strip())
        return copy.deepcopy(invite) if invite else None

    def complete_caretaker_invite(
        self,
        token: str,
        audit_id: str,
        caretaker_name: str = "",
    ) -> dict[str, Any] | None:
        invite = self._caretaker_invites.get((token or "").strip())
        if not invite:
            return None
        invite["status"] = "completed"
        invite["completed_at"] = _utc_now_iso()
        invite["audit_id"] = audit_id
        cleaned_name = (caretaker_name or "").strip()
        if cleaned_name:
            invite["caretaker_name"] = cleaned_name
        return copy.deepcopy(invite)


store = AuditStore()
