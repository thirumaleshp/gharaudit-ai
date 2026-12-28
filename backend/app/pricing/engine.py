"""Deterministic pure-Decimal pricing verification engine for GharAudit AI.

Core Principle: Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.
"""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from app.pricing.units import UnitConversionError, convert_quantity, normalize_unit
from app.schemas.audit import (
    ArithmeticCheckResult,
    AuditKPIs,
    LineArithmeticCheck,
    LineAuditResult,
    QuotationAuditSummary,
)
from app.schemas.common import AuditSeverity, PricingStatus, Zone
from app.schemas.quotation import Quotation, QuotationLineItem
from app.schemas.sor import EffectiveRateBreakdown, SoRRecord

TWO_DP = Decimal("0.01")
ZERO = Decimal("0.00")

# Deterministic Telangana SoR Hyderabad (GHMC) adjustments and reference band
GHMC_LABOUR_ALLOWANCE_RATE = Decimal("0.40")
OVERHEADS_PROFIT_RATE = Decimal("0.13615")
BAND_LOW_MULTIPLIER = Decimal("0.85")   # -15%
BAND_HIGH_MULTIPLIER = Decimal("1.25")  # +25%


def _q2(value: Decimal) -> Decimal:
    return value.quantize(TWO_DP, rounding=ROUND_HALF_UP)


def compute_effective_sor_rate(
    record: SoRRecord,
    zone: Zone = Zone.GHMC,
) -> EffectiveRateBreakdown:
    """Compute effective unit rate from a Telangana SoR record without double-counting.

    Rules:
    - GHMC +40% allowance applies ONLY to `labour_component` when
      `zone == Zone.GHMC and record.locality_allowance_eligible and not record.is_composite`.
    - Overheads & profit (+13.615%) applies ONLY when
      `record.overheads_profit_eligible and not record.includes_overheads and not record.is_composite`.
    """
    base_rate = _q2(record.base_rate)
    labour_component = _q2(record.labour_component)
    material_component = _q2(record.material_component)

    locality_applied = (
        zone == Zone.GHMC
        and record.locality_allowance_eligible
        and not record.is_composite
    )
    if locality_applied:
        ghmc_labour_allowance = _q2(labour_component * GHMC_LABOUR_ALLOWANCE_RATE)
    else:
        ghmc_labour_allowance = ZERO

    subtotal_before_ohp = _q2(base_rate + ghmc_labour_allowance)

    ohp_applied = (
        record.overheads_profit_eligible
        and not record.includes_overheads
        and not record.is_composite
    )
    if ohp_applied:
        overheads_profit_allowance = _q2(subtotal_before_ohp * OVERHEADS_PROFIT_RATE)
    else:
        overheads_profit_allowance = ZERO

    effective_unit_rate = _q2(subtotal_before_ohp + overheads_profit_allowance)

    return EffectiveRateBreakdown(
        item_code=record.item_code,
        edition=record.edition,
        part=record.part,
        official_description=record.official_description,
        unit=record.unit,
        zone=zone,
        base_rate=base_rate,
        labour_component=labour_component,
        material_component=material_component,
        ghmc_labour_allowance=ghmc_labour_allowance,
        subtotal_before_ohp=subtotal_before_ohp,
        overheads_profit_allowance=overheads_profit_allowance,
        effective_unit_rate=effective_unit_rate,
        is_composite=record.is_composite,
        includes_overheads=record.includes_overheads,
        includes_gst=record.includes_gst,
        locality_allowance_applied=locality_applied,
        overheads_profit_applied=ohp_applied,
        source_page=record.source_page,
        source_url=record.source_url,
        record_status=record.record_status,
    )


def audit_line_item(
    line: QuotationLineItem,
    sor_record: SoRRecord | None,
    zone: Zone = Zone.GHMC,
) -> LineAuditResult:
    """Deterministically benchmark a single quotation line against an SoR record.

    Never invents a price when units are missing, lump-sum, incompatible, or when no
    SoR record is matched.
    """
    quoted_total = _q2(line.quoted_line_total)

    # 1. Validate unit presence and normalization first
    if not line.unit or not line.unit.strip():
        return LineAuditResult(
            line_id=line.line_id,
            description=line.description,
            quoted_quantity=line.quantity,
            quoted_unit=line.unit,
            normalized_unit=None,
            quoted_unit_rate=line.unit_rate,
            quoted_line_total=quoted_total,
            pricing_status=PricingStatus.NEEDS_CLARIFICATION,
            severity=AuditSeverity.WARNING,
            sor_item_code=sor_record.item_code if sor_record else None,
            sor_unit=sor_record.unit if sor_record else None,
            rationale="Missing measurement unit on quotation line; cannot compute deterministic reference rate.",
            clarification_questions=[
                f"Please provide exact measured quantity and unit (e.g., sq.ft, rm, nos) for '{line.description}'."
            ],
        )

    try:
        norm_unit = normalize_unit(line.unit)
    except UnitConversionError as exc:
        return LineAuditResult(
            line_id=line.line_id,
            description=line.description,
            quoted_quantity=line.quantity,
            quoted_unit=line.unit,
            normalized_unit=None,
            quoted_unit_rate=line.unit_rate,
            quoted_line_total=quoted_total,
            pricing_status=PricingStatus.NEEDS_CLARIFICATION,
            severity=AuditSeverity.WARNING,
            sor_item_code=sor_record.item_code if sor_record else None,
            sor_unit=sor_record.unit if sor_record else None,
            rationale=f"Unrecognized unit {line.unit!r} ({exc}); clarification required before benchmarking.",
            clarification_questions=[
                f"Please clarify the measurement unit '{line.unit}' and itemized rate for '{line.description}'."
            ],
        )

    if norm_unit == "lump_sum":
        return LineAuditResult(
            line_id=line.line_id,
            description=line.description,
            quoted_quantity=line.quantity,
            quoted_unit=line.unit,
            normalized_unit=norm_unit,
            quoted_unit_rate=line.unit_rate,
            quoted_line_total=quoted_total,
            pricing_status=PricingStatus.NEEDS_CLARIFICATION,
            severity=AuditSeverity.WARNING,
            sor_item_code=sor_record.item_code if sor_record else None,
            sor_unit=sor_record.unit if sor_record else None,
            rationale="Lump-sum (L.S.) pricing cannot be deterministically benchmarked against unit-based SoR rates.",
            clarification_questions=[
                f"Please break down the lump-sum quote of INR {quoted_total} for '{line.description}' into measured quantity, unit, and rate."
            ],
        )

    if line.quantity is None or line.quantity <= Decimal("0"):
        return LineAuditResult(
            line_id=line.line_id,
            description=line.description,
            quoted_quantity=line.quantity,
            quoted_unit=line.unit,
            normalized_unit=norm_unit,
            quoted_unit_rate=line.unit_rate,
            quoted_line_total=quoted_total,
            pricing_status=PricingStatus.NEEDS_CLARIFICATION,
            severity=AuditSeverity.WARNING,
            sor_item_code=sor_record.item_code if sor_record else None,
            sor_unit=sor_record.unit if sor_record else None,
            rationale="Missing or non-positive quantity on quotation line; cannot compute deterministic reference total.",
            clarification_questions=[
                f"Please provide the exact measured quantity ({norm_unit}) for '{line.description}'."
            ],
        )

    # 2. Check SoR match
    if sor_record is None:
        return LineAuditResult(
            line_id=line.line_id,
            description=line.description,
            quoted_quantity=line.quantity,
            quoted_unit=line.unit,
            normalized_unit=norm_unit,
            quoted_unit_rate=line.unit_rate,
            quoted_line_total=quoted_total,
            pricing_status=PricingStatus.UNVERIFIED,
            severity=AuditSeverity.INFO,
            rationale="No matching Telangana SoR 2026-27 benchmark record available; price left unverified.",
            clarification_questions=[
                f"Request material/labour specification and a competing market quote for '{line.description}'."
            ],
        )

    # 3. Convert quantity to SoR canonical unit
    try:
        converted_qty = convert_quantity(line.quantity, norm_unit, sor_record.unit)
    except UnitConversionError as exc:
        return LineAuditResult(
            line_id=line.line_id,
            description=line.description,
            quoted_quantity=line.quantity,
            quoted_unit=line.unit,
            normalized_unit=norm_unit,
            quoted_unit_rate=line.unit_rate,
            quoted_line_total=quoted_total,
            pricing_status=PricingStatus.NEEDS_CLARIFICATION,
            severity=AuditSeverity.WARNING,
            sor_item_code=sor_record.item_code,
            sor_unit=sor_record.unit,
            rationale=(
                f"Unit mismatch between quoted unit {norm_unit!r} and SoR unit {sor_record.unit!r} ({exc}); "
                "cannot benchmark without clarified measurement."
            ),
            clarification_questions=[
                f"Quotation uses '{line.unit}' while benchmark {sor_record.item_code} is measured in '{sor_record.unit}'. "
                f"Please provide measurements in compatible units for '{line.description}'."
            ],
        )

    # 4. Deterministic effective rate & band computation
    breakdown = compute_effective_sor_rate(sor_record, zone=zone)
    reference_total = _q2(converted_qty * breakdown.effective_unit_rate)
    band_low = _q2(reference_total * BAND_LOW_MULTIPLIER)
    band_high = _q2(reference_total * BAND_HIGH_MULTIPLIER)
    variance_amount = _q2(quoted_total - reference_total)
    variance_percent = (
        _q2((variance_amount / reference_total) * Decimal("100"))
        if reference_total > ZERO
        else None
    )

    if quoted_total < band_low:
        status = PricingStatus.BELOW_REFERENCE_RANGE
        severity = AuditSeverity.INFO
        rationale = (
            f"Quoted INR {quoted_total} is below the Telangana SoR reference band "
            f"(INR {band_low} - INR {band_high}, reference INR {reference_total}). "
            "Verify material grade and scope completeness."
        )
        questions = [
            f"Confirm material brand/specification and coat/layer count included for '{line.description}'."
        ]
    elif quoted_total > band_high:
        status = PricingStatus.ABOVE_REFERENCE_RANGE
        severity = AuditSeverity.CRITICAL
        rationale = (
            f"Quoted INR {quoted_total} exceeds the Telangana SoR reference band "
            f"(INR {band_low} - INR {band_high}, reference INR {reference_total}) "
            f"by INR {variance_amount} ({variance_percent}% vs reference)."
        )
        questions = [
            f"Quoted INR {quoted_total} for '{line.description}' is significantly above the "
            f"Telangana SoR 2026-27 GHMC reference range (INR {band_low} - INR {band_high}). "
            "Please share material brand, labour breakdown, and justification for the rate."
        ]
    else:
        status = PricingStatus.WITHIN_REFERENCE_RANGE
        severity = AuditSeverity.OK
        rationale = (
            f"Quoted INR {quoted_total} is within the Telangana SoR reference band "
            f"(INR {band_low} - INR {band_high}, reference INR {reference_total})."
        )
        questions = []

    return LineAuditResult(
        line_id=line.line_id,
        description=line.description,
        quoted_quantity=line.quantity,
        quoted_unit=line.unit,
        normalized_unit=norm_unit,
        quoted_unit_rate=line.unit_rate,
        quoted_line_total=quoted_total,
        pricing_status=status,
        severity=severity,
        sor_item_code=sor_record.item_code,
        sor_unit=sor_record.unit,
        converted_quantity=converted_qty,
        effective_rate_breakdown=breakdown,
        reference_total=reference_total,
        band_low=band_low,
        band_high=band_high,
        variance_amount=variance_amount,
        variance_percent=variance_percent,
        rationale=rationale,
        clarification_questions=questions,
    )


def verify_quotation_arithmetic(quotation: Quotation) -> ArithmeticCheckResult:
    """Deterministically verify line-level, subtotal, and grand-total arithmetic.

    Respects `quotation.taxes_included_in_line_items` to avoid double-adding GST/taxes.
    """
    discrepancies: list[str] = []
    line_checks: list[LineArithmeticCheck] = []
    computed_subtotal = ZERO

    for line in quotation.lines:
        quoted_line_total = _q2(line.quoted_line_total)
        computed_subtotal = _q2(computed_subtotal + quoted_line_total)
        line_discrepancies: list[str] = []
        expected_line_total: Decimal | None = None
        qty_rate_matches = True
        labour_material_matches = True

        if line.quantity is not None and line.unit_rate is not None:
            expected_line_total = _q2(line.quantity * line.unit_rate)
            if expected_line_total != quoted_line_total:
                qty_rate_matches = False
                msg = (
                    f"Line {line.line_id}: quantity ({line.quantity}) x unit_rate ({line.unit_rate}) "
                    f"= INR {expected_line_total}, but quoted_line_total is INR {quoted_line_total}."
                )
                line_discrepancies.append(msg)
                discrepancies.append(msg)

        if line.labour_amount is not None and line.material_amount is not None:
            split_total = _q2(line.labour_amount + line.material_amount)
            if split_total != quoted_line_total:
                labour_material_matches = False
                msg = (
                    f"Line {line.line_id}: labour ({_q2(line.labour_amount)}) + material "
                    f"({_q2(line.material_amount)}) = INR {split_total}, "
                    f"but quoted_line_total is INR {quoted_line_total}."
                )
                line_discrepancies.append(msg)
                discrepancies.append(msg)

        line_checks.append(
            LineArithmeticCheck(
                line_id=line.line_id,
                expected_line_total=expected_line_total,
                quoted_line_total=quoted_line_total,
                quantity_rate_matches=qty_rate_matches,
                labour_material_matches=labour_material_matches,
                discrepancies=line_discrepancies,
            )
        )

    quoted_subtotal = _q2(quotation.quoted_subtotal)
    subtotal_matches = computed_subtotal == quoted_subtotal
    if not subtotal_matches:
        discrepancies.append(
            f"Subtotal mismatch: sum of line totals is INR {computed_subtotal}, "
            f"but quoted_subtotal is INR {quoted_subtotal}."
        )

    tax_addition = ZERO if quotation.taxes_included_in_line_items else _q2(quotation.additional_taxes)
    other_charges = _q2(quotation.other_charges)
    computed_grand_total = _q2(computed_subtotal + tax_addition + other_charges)
    quoted_grand_total = _q2(quotation.quoted_grand_total)
    grand_total_matches = computed_grand_total == quoted_grand_total

    if not grand_total_matches:
        tax_note = (
            "taxes already included in line items"
            if quotation.taxes_included_in_line_items
            else f"additional_taxes INR {tax_addition}"
        )
        discrepancies.append(
            f"Grand total mismatch: computed subtotal (INR {computed_subtotal}) + {tax_note} + "
            f"other_charges (INR {other_charges}) = INR {computed_grand_total}, "
            f"but quoted_grand_total is INR {quoted_grand_total}."
        )

    return ArithmeticCheckResult(
        is_valid=len(discrepancies) == 0,
        computed_subtotal=computed_subtotal,
        quoted_subtotal=quoted_subtotal,
        subtotal_matches=subtotal_matches,
        computed_grand_total=computed_grand_total,
        quoted_grand_total=quoted_grand_total,
        grand_total_matches=grand_total_matches,
        taxes_included_in_line_items=quotation.taxes_included_in_line_items,
        line_checks=line_checks,
        discrepancies=discrepancies,
    )


def audit_quotation(
    quotation: Quotation,
    sor_lookup: dict[str, SoRRecord | None],
    zone: Zone | None = None,
) -> QuotationAuditSummary:
    """Run full deterministic arithmetic and Telangana SoR pricing audit on a quotation.

    `sor_lookup` may be keyed by `line.line_id` (preferred) or `line.matched_sor_code`.
    """
    effective_zone = zone if zone is not None else quotation.zone
    arithmetic_check = verify_quotation_arithmetic(quotation)

    line_results: list[LineAuditResult] = []
    within_count = 0
    below_count = 0
    above_count = 0
    unverified_count = 0
    needs_clarification_count = 0

    verified_reference_total = ZERO
    flagged_amount = ZERO
    potential_overcharge_low = ZERO
    potential_overcharge_high = ZERO

    for line in quotation.lines:
        if line.line_id in sor_lookup:
            sor_record = sor_lookup[line.line_id]
        elif line.matched_sor_code and line.matched_sor_code in sor_lookup:
            sor_record = sor_lookup[line.matched_sor_code]
        else:
            sor_record = None

        result = audit_line_item(line, sor_record=sor_record, zone=effective_zone)
        line_results.append(result)

        if result.reference_total is not None:
            verified_reference_total = _q2(verified_reference_total + result.reference_total)

        if result.pricing_status == PricingStatus.WITHIN_REFERENCE_RANGE:
            within_count += 1
        elif result.pricing_status == PricingStatus.BELOW_REFERENCE_RANGE:
            below_count += 1
        elif result.pricing_status == PricingStatus.ABOVE_REFERENCE_RANGE:
            above_count += 1
            flagged_amount = _q2(flagged_amount + result.quoted_line_total)
            if result.band_high is not None and result.quoted_line_total > result.band_high:
                potential_overcharge_low = _q2(
                    potential_overcharge_low + (result.quoted_line_total - result.band_high)
                )
            if result.reference_total is not None and result.quoted_line_total > result.reference_total:
                potential_overcharge_high = _q2(
                    potential_overcharge_high + (result.quoted_line_total - result.reference_total)
                )
        elif result.pricing_status == PricingStatus.UNVERIFIED:
            unverified_count += 1
            flagged_amount = _q2(flagged_amount + result.quoted_line_total)
        elif result.pricing_status == PricingStatus.NEEDS_CLARIFICATION:
            needs_clarification_count += 1
            flagged_amount = _q2(flagged_amount + result.quoted_line_total)

    flagged_lines_count = above_count + unverified_count + needs_clarification_count

    kpis = AuditKPIs(
        total_lines=len(line_results),
        within_range_count=within_count,
        below_range_count=below_count,
        above_range_count=above_count,
        unverified_count=unverified_count,
        needs_clarification_count=needs_clarification_count,
        flagged_lines_count=flagged_lines_count,
        quoted_subtotal=_q2(quotation.quoted_subtotal),
        quoted_grand_total=_q2(quotation.quoted_grand_total),
        verified_reference_total=verified_reference_total,
        flagged_amount=flagged_amount,
        potential_overcharge_low=potential_overcharge_low,
        potential_overcharge_high=potential_overcharge_high,
    )

    return QuotationAuditSummary(
        quotation_id=quotation.quotation_id,
        zone=effective_zone,
        currency=quotation.currency,
        arithmetic_check=arithmetic_check,
        line_results=line_results,
        kpis=kpis,
    )
