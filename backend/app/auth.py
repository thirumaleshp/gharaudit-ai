"""Lightweight, zero-external-dependency direct test login & owner scoping for GharAudit AI."""

from __future__ import annotations

import copy
import hashlib
import re
from typing import Any

from fastapi import Request

DEFAULT_OWNER_ID = "demo-owner"

DEMO_PROFILE: dict[str, Any] = {
    "owner_id": DEFAULT_OWNER_ID,
    "name": "Demo NRI Owner",
    "email": "demo@gharaudit.ai",
    "is_demo": True,
}

_owner_profiles: dict[str, dict[str, Any]] = {
    DEFAULT_OWNER_ID: copy.deepcopy(DEMO_PROFILE),
}


def compute_owner_id(email: str) -> str:
    """Compute a deterministic, URL-safe owner_id from an email address."""
    normalized = email.strip().lower()
    local_part = normalized.split("@", 1)[0]
    slug = re.sub(r"[^a-z0-9]+", "-", local_part).strip("-")[:16] or "user"
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:10]
    return f"owner-{slug}-{digest}"


def get_owner_id(request: Request) -> str:
    """Extract X-Owner-Id from request headers, falling back to 'demo-owner'."""
    raw = request.headers.get("X-Owner-Id")
    if raw is None:
        return DEFAULT_OWNER_ID
    cleaned = raw.strip()
    return cleaned if cleaned else DEFAULT_OWNER_ID


def login_owner(
    *,
    name: str | None = None,
    email: str | None = None,
    mode: str | None = None,
) -> dict[str, Any]:
    """Authenticate a direct test user or demo session and store their profile."""
    if (mode or "").strip().lower() == "demo":
        return copy.deepcopy(DEMO_PROFILE)

    cleaned_email = (email or "").strip().lower()
    if not cleaned_email:
        raise ValueError("Email is required unless mode='demo'.")

    cleaned_name = (name or "").strip() or cleaned_email.split("@", 1)[0]
    owner_id = compute_owner_id(cleaned_email)
    profile = {
        "owner_id": owner_id,
        "name": cleaned_name,
        "email": cleaned_email,
        "is_demo": False,
    }
    _owner_profiles[owner_id] = profile
    return copy.deepcopy(profile)


def get_owner_profile(owner_id: str) -> dict[str, Any]:
    """Return the stored profile for owner_id, or a safe fallback profile."""
    cleaned = (owner_id or "").strip() or DEFAULT_OWNER_ID
    if cleaned in _owner_profiles:
        return copy.deepcopy(_owner_profiles[cleaned])
    if cleaned == DEFAULT_OWNER_ID:
        return copy.deepcopy(DEMO_PROFILE)
    return {
        "owner_id": cleaned,
        "name": cleaned,
        "email": "",
        "is_demo": False,
    }
