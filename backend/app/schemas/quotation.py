"""Contractor quotation schemas."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, Field

from app.schemas.common import Zone


class QuotationLineItem(BaseModel):
    """Single line item extracted from a contractor repair quotation."""

    line_id: str = Field(..., description="Unique line identifier (e.g., L1, L2).")
    description: str = Field(..., description="Contractor's verbatim or normalized line description.")
    room_or_area: str | None = Field(default=None, description="Room or area referenced by the line item.")
    quantity: Decimal | None = Field(default=None, ge=Decimal("0"), description="Quoted quantity.")
    unit: str | None = Field(default=None, description="Raw unit string from quotation (e.g., sq.ft, L.S., nos).")
    unit_rate: Decimal | None = Field(default=None, ge=Decimal("0"), description="Quoted rate per unit in INR.")
    labour_amount: Decimal | None = Field(
        default=None,
        ge=Decimal("0"),
        description="Optional itemized labour charge in INR.",
    )
    material_amount: Decimal | None = Field(
        default=None,
        ge=Decimal("0"),
        description="Optional itemized material charge in INR.",
    )
    quoted_line_total: Decimal = Field(..., ge=Decimal("0"), description="Contractor's stated total for this line in INR.")
    notes: str | None = Field(default=None, description="Any line-level remarks or assumptions.")
    matched_sor_code: str | None = Field(
        default=None,
        description="Optional matched Telangana SoR item code (e.g., TS-BLDG-PNT-01).",
    )


class Quotation(BaseModel):
    """Structured contractor repair quotation."""

    quotation_id: str = Field(..., description="Unique quotation identifier.")
    contractor_name: str | None = Field(default=None, description="Contractor or vendor name.")
    property_address: str | None = Field(default=None, description="Property address or locality.")
    city: str = Field(default="Hyderabad", description="City of work.")
    zone: Zone = Field(default=Zone.GHMC, description="Pricing zone (default GHMC).")
    currency: str = Field(default="INR", description="Currency code.")
    quote_date: str | None = Field(default=None, description="Date stated on the quotation (ISO or raw string).")
    taxes_included_in_line_items: bool = Field(
        default=False,
        description="True if line totals already include GST/taxes (prevents double-adding additional_taxes).",
    )
    additional_taxes: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0.00"),
        description="Additional tax/GST amount stated outside line items in INR.",
    )
    other_charges: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0.00"),
        description="Additional non-tax charges (e.g., debris removal, transport) in INR.",
    )
    quoted_subtotal: Decimal = Field(..., ge=Decimal("0.00"), description="Contractor's stated subtotal in INR.")
    quoted_grand_total: Decimal = Field(..., ge=Decimal("0.00"), description="Contractor's stated grand total in INR.")
    lines: list[QuotationLineItem] = Field(default_factory=list, description="Quoted line items.")
    raw_notes: str | None = Field(default=None, description="Terms, conditions, or notes on the quotation.")
