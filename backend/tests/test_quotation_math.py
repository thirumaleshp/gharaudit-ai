"""Deterministic quotation arithmetic validation tests (Case 5 & tax rules)."""

from __future__ import annotations

from decimal import Decimal

from app.pricing.engine import verify_quotation_arithmetic
from app.schemas.common import Zone
from app.schemas.quotation import Quotation, QuotationLineItem


def test_case5_bad_math_quotation_detects_all_discrepancies() -> None:
    quotation = Quotation(
        quotation_id="BAD-MATH-01",
        city="Hyderabad",
        zone=Zone.GHMC,
        taxes_included_in_line_items=False,
        additional_taxes=Decimal("500.00"),
        other_charges=Decimal("200.00"),
        quoted_subtotal=Decimal("7500.00"),     # true sum of lines is 6300.00
        quoted_grand_total=Decimal("9000.00"),  # true grand total is 6300 + 500 + 200 = 7000.00
        lines=[
            QuotationLineItem(
                line_id="M1",
                description="Interior painting (qty*rate mismatch)",
                quantity=Decimal("200"),
                unit="sqft",
                unit_rate=Decimal("11.00"),
                quoted_line_total=Decimal("2800.00"),  # 200 * 11 = 2200.00
            ),
            QuotationLineItem(
                line_id="M2",
                description="Waterproofing (labour+material mismatch)",
                quantity=Decimal("100"),
                unit="sqft",
                unit_rate=Decimal("35.00"),
                labour_amount=Decimal("1200.00"),
                material_amount=Decimal("1800.00"),  # 1200 + 1800 = 3000.00 != 3500.00
                quoted_line_total=Decimal("3500.00"),
            ),
        ],
    )

    check = verify_quotation_arithmetic(quotation)
    assert check.is_valid is False
    assert check.computed_subtotal == Decimal("6300.00")
    assert check.subtotal_matches is False
    assert check.computed_grand_total == Decimal("7000.00")
    assert check.grand_total_matches is False
    assert check.line_checks[0].quantity_rate_matches is False
    assert check.line_checks[1].quantity_rate_matches is True
    assert check.line_checks[1].labour_material_matches is False
    assert len(check.discrepancies) == 4


def test_valid_quotation_arithmetic() -> None:
    quotation = Quotation(
        quotation_id="VALID-01",
        city="Hyderabad",
        zone=Zone.GHMC,
        taxes_included_in_line_items=False,
        additional_taxes=Decimal("540.00"),
        other_charges=Decimal("100.00"),
        quoted_subtotal=Decimal("3000.00"),
        quoted_grand_total=Decimal("3640.00"),
        lines=[
            QuotationLineItem(
                line_id="L1",
                description="Wall painting",
                quantity=Decimal("200"),
                unit="sqft",
                unit_rate=Decimal("11.00"),
                labour_amount=Decimal("1000.00"),
                material_amount=Decimal("1200.00"),
                quoted_line_total=Decimal("2200.00"),
            ),
            QuotationLineItem(
                line_id="L2",
                description="Putty prep",
                quantity=Decimal("100"),
                unit="sqft",
                unit_rate=Decimal("8.00"),
                quoted_line_total=Decimal("800.00"),
            ),
        ],
    )

    check = verify_quotation_arithmetic(quotation)
    assert check.is_valid is True
    assert check.computed_subtotal == Decimal("3000.00")
    assert check.computed_grand_total == Decimal("3640.00")
    assert check.discrepancies == []


def test_taxes_included_in_line_items_does_not_double_add_taxes() -> None:
    quotation = Quotation(
        quotation_id="TAX-INCL-01",
        city="Hyderabad",
        zone=Zone.GHMC,
        taxes_included_in_line_items=True,
        additional_taxes=Decimal("396.00"),  # informational GST already baked into lines
        other_charges=Decimal("0.00"),
        quoted_subtotal=Decimal("2200.00"),
        quoted_grand_total=Decimal("2200.00"),
        lines=[
            QuotationLineItem(
                line_id="L1",
                description="Wall painting (GST inclusive)",
                quantity=Decimal("200"),
                unit="sqft",
                unit_rate=Decimal("11.00"),
                quoted_line_total=Decimal("2200.00"),
            )
        ],
    )

    check = verify_quotation_arithmetic(quotation)
    assert check.is_valid is True
    assert check.taxes_included_in_line_items is True
    assert check.computed_grand_total == Decimal("2200.00")
    assert check.discrepancies == []
