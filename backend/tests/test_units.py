"""Unit normalization and deterministic Decimal conversion tests."""

from __future__ import annotations

from decimal import Decimal

import pytest

from app.pricing.units import UnitConversionError, convert_quantity, normalize_unit


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("sq.ft", "sqft"),
        ("sft", "sqft"),
        ("SQ FT", "sqft"),
        ("sq.m", "sqm"),
        ("m2", "sqm"),
        ("sqmt", "sqm"),
        ("rft", "rft"),
        ("r.ft.", "rft"),
        ("rm", "rm"),
        ("rmt", "rm"),
        ("L.S.", "lump_sum"),
        ("job", "lump_sum"),
        ("lot", "lump_sum"),
        ("lump sum", "lump_sum"),
        ("nos", "each"),
        ("point", "each"),
    ],
)
def test_normalize_unit_aliases(raw: str, expected: str) -> None:
    assert normalize_unit(raw) == expected


def test_normalize_unit_rejects_unknown_and_empty() -> None:
    with pytest.raises(UnitConversionError):
        normalize_unit("")
    with pytest.raises(UnitConversionError):
        normalize_unit("   ")
    with pytest.raises(UnitConversionError):
        normalize_unit("buckets")


def test_exact_decimal_conversions_4dp() -> None:
    # 200 sqft -> 200 * 0.09290304 = 18.580608 -> 18.5806 sqm
    assert convert_quantity(Decimal("200"), "sq.ft", "sqm") == Decimal("18.5806")
    # 100 rft -> 100 * 0.3048 = 30.4800 rm
    assert convert_quantity(Decimal("100"), "rft", "rm") == Decimal("30.4800")
    # 50 cft -> 50 * 0.0283168466 = 1.41584233 -> 1.4158 cum
    assert convert_quantity(Decimal("50"), "cft", "cum") == Decimal("1.4158")
    # Identity conversion preserves 4dp precision
    assert convert_quantity(Decimal("12.5"), "m2", "sqm") == Decimal("12.5000")


def test_reject_lump_sum_conversion() -> None:
    with pytest.raises(UnitConversionError):
        convert_quantity(Decimal("1"), "L.S.", "sqm")
    with pytest.raises(UnitConversionError):
        convert_quantity(Decimal("1"), "job", "each")
    with pytest.raises(UnitConversionError):
        convert_quantity(Decimal("10"), "sqm", "lot")


def test_reject_dimension_mismatches() -> None:
    with pytest.raises(UnitConversionError):
        convert_quantity(Decimal("10"), "sqft", "rm")
    with pytest.raises(UnitConversionError):
        convert_quantity(Decimal("10"), "cft", "sqm")
    with pytest.raises(UnitConversionError):
        convert_quantity(Decimal("5"), "each", "sqm")


def test_reject_float_input() -> None:
    with pytest.raises(TypeError):
        convert_quantity(200.0, "sqft", "sqm")  # type: ignore[arg-type]
