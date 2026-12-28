"""Loader and query utilities for the Telangana SoR 2026-27 rate card."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.config import get_settings
from app.schemas.sor import SoRRecord


@lru_cache(maxsize=4)
def _load_records_from_path(path_str: str) -> tuple[SoRRecord, ...]:
    path = Path(path_str)
    raw_items = json.loads(path.read_text(encoding="utf-8"))
    return tuple(SoRRecord.model_validate(item) for item in raw_items)


def _get_default_records() -> tuple[SoRRecord, ...]:
    return _load_records_from_path(str(get_settings().SOR_DATA_PATH))


def list_records(data_path: Path | None = None) -> list[SoRRecord]:
    """Return all SoR records in the rate card."""
    if data_path is not None:
        return list(_load_records_from_path(str(data_path)))
    return list(_get_default_records())


def get_by_code(item_code: str, data_path: Path | None = None) -> SoRRecord | None:
    """Look up a single SoR record by exact item_code (case-insensitive)."""
    if not item_code:
        return None
    target = item_code.strip().upper()
    records = _load_records_from_path(str(data_path)) if data_path is not None else _get_default_records()
    for record in records:
        if record.item_code.upper() == target:
            return record
    return None


def search_records(query: str, data_path: Path | None = None) -> list[SoRRecord]:
    """Search SoR records by case-insensitive token match across code, part, and description."""
    records = list_records(data_path=data_path)
    cleaned = query.strip().lower()
    if not cleaned:
        return records

    tokens = [tok for tok in cleaned.split() if tok]
    matches: list[tuple[int, SoRRecord]] = []
    for record in records:
        haystack = f"{record.item_code} {record.part} {record.official_description} {record.unit}".lower()
        score = sum(1 for tok in tokens if tok in haystack)
        if score > 0:
            matches.append((score, record))

    matches.sort(key=lambda pair: (-pair[0], pair[1].item_code))
    return [record for _, record in matches]
