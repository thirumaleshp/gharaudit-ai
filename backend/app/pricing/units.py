"""Deterministic Decimal unit normalization and conversion utilities."""

from __future__ import annotations

import re
from decimal import Decimal, ROUND_HALF_UP

FOUR_DP = Decimal("0.0001")

# Exact deterministic conversion factors (imperial -> metric)
SQFT_TO_SQM_FACTOR = Decimal("0.09290304")
RFT_TO_RM_FACTOR = Decimal("0.3048")
CFT_TO_CUM_FACTOR = Decimal("0.0283168466")


class UnitConversionError(ValueError):
    """Raised when a unit is unknown, non-convertible (lump_sum), or dimensionally incompatible."""


_UNIT_ALIASES: dict[str, str] = {
    # Area — square feet
    "sqft": "sqft",
    "sq ft": "sqft",
    "sft": "sqft",
    "ft2": "sqft",
    "ft^2": "sqft",
    # Area — square metres
    "sqm": "sqm",
    "sq m": "sqm",
    "m2": "sqm",
    "m^2": "sqm",
    "sqmt": "sqm",
    "sq mt": "sqm",
    # Length — running feet
    "rft": "rft",
    "r ft": "rft",
    "running ft": "rft",
    "ft": "rft",
    # Length — running metres
    "rm": "rm",
    "r m": "rm",
    "rmt": "rm",
    "m": "rm",
    "meter": "rm",
    "metre": "rm",
    "running m": "rm",
    # Volume — cubic feet
    "cft": "cft",
    "cuft": "cft",
    "cu ft": "cft",
    "ft3": "cft",
    # Volume — cubic metres
    "cum": "cum",
    "cu m": "cum",
    "m3": "cum",
    # Lump sum (non-convertible)
    "ls": "lump_sum",
    "l s": "lump_sum",
    "lump sum": "lump_sum",
    "lumpsum": "lump_sum",
    "lump_sum": "lump_sum",
    "job": "lump_sum",
    "lot": "lump_sum",
    "pkg": "lump_sum",
    "package": "lump_sum",
    # Count / discrete units
    "no": "each",
    "nos": "each",
    "each": "each",
    "ea": "each",
    "unit": "each",
    "pc": "each",
    "pcs": "each",
    "point": "each",
    "points": "each",
}

_MULTIPLY_CONVERSIONS: dict[tuple[str, str], Decimal] = {
    ("sqft", "sqm"): SQFT_TO_SQM_FACTOR,
    ("rft", "rm"): RFT_TO_RM_FACTOR,
    ("cft", "cum"): CFT_TO_CUM_FACTOR,
}

_DIVIDE_CONVERSIONS: dict[tuple[str, str], Decimal] = {
    ("sqm", "sqft"): SQFT_TO_SQM_FACTOR,
    ("rm", "rft"): RFT_TO_RM_FACTOR,
    ("cum", "cft"): CFT_TO_CUM_FACTOR,
}


def normalize_unit(raw: str) -> str:
    """Normalize a raw measurement unit string to its canonical code.

    Raises:
        UnitConversionError: If the unit is empty or unrecognized.
    """
    if not isinstance(raw, str):
        raise UnitConversionError(f"Unit must be a string, got {type(raw).__name__}.")

    cleaned = raw.strip().lower()
    if not cleaned:
        raise UnitConversionError("Unit string is empty.")

    # Strip periods and collapse internal whitespace
    no_dots = cleaned.replace(".", "")
    collapsed = re.sub(r"\s+", " ", no_dots).strip()

    if collapsed in _UNIT_ALIASES:
        return _UNIT_ALIASES[collapsed]

    compact = collapsed.replace(" ", "")
    if compact in _UNIT_ALIASES:
        return _UNIT_ALIASES[compact]

    raise UnitConversionError(f"Unknown or unsupported unit: {raw!r}")


def convert_quantity(quantity: Decimal, from_unit: str, to_unit: str) -> Decimal:
    """Deterministically convert a Decimal quantity between compatible units.

    Uses pure Decimal arithmetic rounded with ROUND_HALF_UP to 4 decimal places.
    Hard-rejects lump_sum units and dimensional mismatches.
    """
    if isinstance(quantity, float):
        raise TypeError("Float quantities are not allowed; pass a Decimal.")
    if not isinstance(quantity, Decimal):
        quantity = Decimal(str(quantity))

    src = normalize_unit(from_unit)
    dst = normalize_unit(to_unit)

    if src == "lump_sum" or dst == "lump_sum":
        raise UnitConversionError(
            f"Cannot deterministically convert lump_sum unit ({from_unit!r} -> {to_unit!r})."
        )

    if src == dst:
        return quantity.quantize(FOUR_DP, rounding=ROUND_HALF_UP)

    pair = (src, dst)
    if pair in _MULTIPLY_CONVERSIONS:
        result = quantity * _MULTIPLY_CONVERSIONS[pair]
        return result.quantize(FOUR_DP, rounding=ROUND_HALF_UP)

    if pair in _DIVIDE_CONVERSIONS:
        result = quantity / _DIVIDE_CONVERSIONS[pair]
        return result.quantize(FOUR_DP, rounding=ROUND_HALF_UP)

    raise UnitConversionError(
        f"Incompatible unit dimensions: cannot convert {src!r} to {dst!r}."
    )
