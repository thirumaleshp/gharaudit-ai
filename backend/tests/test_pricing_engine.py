"""Deterministic pricing engine tests against Telangana SoR 2026-27."""

from __future__ import annotations

from decimal import Decimal

from app.pricing.engine import audit_line_item, compute_effective_sor_rate
from app.pricing.rate_card import get_by_code
from app.schemas.common import PricingStatus, Zone
from app.schemas.quotation import QuotationLineItem


def test_case1_valid_comparable_line_within_range() -> None:
    sor = get_by_code("TS-BLDG-PNT-01")
    assert sor is not None

    line = QuotationLineItem(
        line_id="L1",
        description="Interior wall acrylic emulsion painting (Bedroom)",
        room_or_area="Bedroom",
        quantity=Decimal("200"),
        unit="sqft",
        unit_rate=Decimal("11.00"),
        quoted_line_total=Decimal("2200.00"),
        matched_sor_code="TS-BLDG-PNT-01",
    )

    result = audit_line_item(line, sor_record=sor, zone=Zone.GHMC)
    assert result.pricing_status == PricingStatus.WITHIN_REFERENCE_RANGE
    assert result.converted_quantity == Decimal("18.5806")
    assert result.effective_rate_breakdown is not None
    assert result.effective_rate_breakdown.ghmc_labour_allowance == Decimal("16.00")
    assert result.effective_rate_breakdown.overheads_profit_allowance == Decimal("14.16")
    assert result.effective_rate_breakdown.effective_unit_rate == Decimal("118.16")
    assert result.reference_total == Decimal("2195.48")


def test_case2_inflated_line_above_range() -> None:
    sor = get_by_code("TS-BLDG-WTP-01")
    assert sor is not None

    line = QuotationLineItem(
        line_id="L3",
        description="Damp-proof waterproofing coating (Bedroom)",
        room_or_area="Bedroom",
        quantity=Decimal("100"),
        unit="sqft",
        unit_rate=Decimal("100.00"),
        quoted_line_total=Decimal("10000.00"),
        matched_sor_code="TS-BLDG-WTP-01",
    )

    result = audit_line_item(line, sor_record=sor, zone=Zone.GHMC)
    assert result.pricing_status == PricingStatus.ABOVE_REFERENCE_RANGE
    assert result.reference_total == Decimal("3504.30")
    assert result.band_high == Decimal("4380.38")
    assert result.variance_amount is not None and result.variance_amount > Decimal("0.00")
    assert result.variance_percent is not None and result.variance_percent > Decimal("100.00")


def test_case3_lump_sum_needs_clarification_and_unmatched_is_unverified() -> None:
    lump_line = QuotationLineItem(
        line_id="L4",
        description="Bundled concealed plumbing & dampness repair",
        quantity=Decimal("1"),
        unit="L.S.",
        unit_rate=Decimal("13200.00"),
        quoted_line_total=Decimal("13200.00"),
    )
    lump_result = audit_line_item(lump_line, sor_record=None, zone=Zone.GHMC)
    assert lump_result.pricing_status == PricingStatus.NEEDS_CLARIFICATION
    assert lump_result.reference_total is None

    unmatched_line = QuotationLineItem(
        line_id="L9",
        description="Custom Italian marble vanity polishing",
        quantity=Decimal("25"),
        unit="sqft",
        unit_rate=Decimal("180.00"),
        quoted_line_total=Decimal("4500.00"),
    )
    unmatched_result = audit_line_item(unmatched_line, sor_record=None, zone=Zone.GHMC)
    assert unmatched_result.pricing_status == PricingStatus.UNVERIFIED
    assert unmatched_result.reference_total is None
    assert unmatched_result.effective_rate_breakdown is None


def test_composite_rate_no_double_counting() -> None:
    sor = get_by_code("TS-BLDG-MSN-01")
    assert sor is not None
    assert sor.is_composite is True

    breakdown = compute_effective_sor_rate(sor, zone=Zone.GHMC)
    assert breakdown.ghmc_labour_allowance == Decimal("0.00")
    assert breakdown.overheads_profit_allowance == Decimal("0.00")
    assert breakdown.locality_allowance_applied is False
    assert breakdown.overheads_profit_applied is False
    assert breakdown.effective_unit_rate == sor.base_rate


def test_below_reference_range_and_non_ghmc_zone() -> None:
    sor = get_by_code("TS-BLDG-PNT-01")
    assert sor is not None

    # Non-GHMC: no +40% labour allowance, only +13.615% OH&P on base_rate 88.00
    non_ghmc_breakdown = compute_effective_sor_rate(sor, zone=Zone.NON_GHMC)
    assert non_ghmc_breakdown.ghmc_labour_allowance == Decimal("0.00")
    assert non_ghmc_breakdown.locality_allowance_applied is False
    assert non_ghmc_breakdown.overheads_profit_allowance == Decimal("11.98")
    assert non_ghmc_breakdown.effective_unit_rate == Decimal("99.98")

    # Quoted far below -15% band -> below_reference_range
    low_line = QuotationLineItem(
        line_id="L-LOW",
        description="Cheap interior wall painting",
        quantity=Decimal("200"),
        unit="sqft",
        unit_rate=Decimal("5.00"),
        quoted_line_total=Decimal("1000.00"),
        matched_sor_code="TS-BLDG-PNT-01",
    )
    result = audit_line_item(low_line, sor_record=sor, zone=Zone.NON_GHMC)
    assert result.pricing_status == PricingStatus.BELOW_REFERENCE_RANGE
    assert result.band_low is not None and result.quoted_line_total < result.band_low
