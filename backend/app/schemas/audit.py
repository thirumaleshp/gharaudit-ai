"""Deterministic audit result and full audit report schemas."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.common import AuditSeverity, EvidenceStatus, PricingStatus, Zone
from app.schemas.inspection import EvidenceCitation, InspectionReport
from app.schemas.quotation import Quotation
from app.schemas.sor import EffectiveRateBreakdown


class LineArithmeticCheck(BaseModel):
    """Deterministic arithmetic validation for a single quotation line."""

    line_id: str
    expected_line_total: Decimal | None = None
    quoted_line_total: Decimal
    quantity_rate_matches: bool = True
    labour_material_matches: bool = True
    discrepancies: list[str] = Field(default_factory=list)


class ArithmeticCheckResult(BaseModel):
    """Deterministic arithmetic validation for an entire quotation."""

    is_valid: bool
    computed_subtotal: Decimal
    quoted_subtotal: Decimal
    subtotal_matches: bool
    computed_grand_total: Decimal
    quoted_grand_total: Decimal
    grand_total_matches: bool
    taxes_included_in_line_items: bool
    line_checks: list[LineArithmeticCheck] = Field(default_factory=list)
    discrepancies: list[str] = Field(default_factory=list)


class LineAuditResult(BaseModel):
    """Deterministic pricing and evidence audit outcome for one quotation line."""

    line_id: str
    description: str
    quoted_quantity: Decimal | None = None
    quoted_unit: str | None = None
    normalized_unit: str | None = None
    quoted_unit_rate: Decimal | None = None
    quoted_line_total: Decimal
    pricing_status: PricingStatus
    evidence_status: EvidenceStatus = EvidenceStatus.NOT_APPLICABLE
    severity: AuditSeverity = AuditSeverity.OK
    sor_item_code: str | None = None
    sor_unit: str | None = None
    converted_quantity: Decimal | None = None
    effective_rate_breakdown: EffectiveRateBreakdown | None = None
    reference_total: Decimal | None = None
    band_low: Decimal | None = None
    band_high: Decimal | None = None
    variance_amount: Decimal | None = None
    variance_percent: Decimal | None = None
    rationale: str
    evidence_citations: list[EvidenceCitation] = Field(default_factory=list)
    clarification_questions: list[str] = Field(default_factory=list)


class AuditKPIs(BaseModel):
    """Aggregated deterministic KPIs for an audited quotation."""

    total_lines: int
    within_range_count: int
    below_range_count: int
    above_range_count: int
    unverified_count: int
    needs_clarification_count: int
    flagged_lines_count: int
    quoted_subtotal: Decimal
    quoted_grand_total: Decimal
    verified_reference_total: Decimal
    flagged_amount: Decimal
    potential_overcharge_low: Decimal
    potential_overcharge_high: Decimal


class QuotationAuditSummary(BaseModel):
    """Complete deterministic pricing & arithmetic audit summary for a quotation."""

    quotation_id: str
    zone: Zone
    currency: str = "INR"
    arithmetic_check: ArithmeticCheckResult
    line_results: list[LineAuditResult]
    kpis: AuditKPIs


class FullAuditReport(BaseModel):
    """End-to-end GharAudit AI report combining inspection, quotation, and Python-verified pricing."""

    audit_id: str
    created_at: str
    disclaimer: str = Field(
        default=(
            "GharAudit AI provides decision-support benchmarking against synthetic MVP "
            "Telangana SoR 2026-27 reference rates. Final scope and pricing decisions "
            "remain with the property owner."
        )
    )
    inspection: InspectionReport | None = None
    quotation: Quotation
    pricing_audit: QuotationAuditSummary
    negotiation_questions: list[str] = Field(default_factory=list)
    owner_decision_notes: list[str] = Field(default_factory=list)
