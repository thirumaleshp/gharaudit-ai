"""Telangana Schedule of Rates (SoR) schemas."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import RecordStatus, Zone


class SoRRecord(BaseModel):
    """Single Schedule of Rates (SoR) benchmark item with full provenance."""

    model_config = ConfigDict(frozen=True)

    item_code: str = Field(..., description="Unique SoR item code (e.g., TS-BLDG-PNT-01).")
    edition: str = Field(..., description="SoR edition identifier (e.g., Telangana SoR 2026-27).")
    part: str = Field(..., description="SoR part (e.g., Part III - Buildings, Part IV - Public Health).")
    official_description: str = Field(..., description="Official description of the work item.")
    unit: str = Field(..., description="Canonical measurement unit (e.g., sqm, rm, each).")
    base_rate: Decimal = Field(..., ge=Decimal("0.00"), description="Base SoR rate in INR per canonical unit.")
    labour_component: Decimal = Field(..., ge=Decimal("0.00"), description="Labour portion of base_rate in INR.")
    material_component: Decimal = Field(..., ge=Decimal("0.00"), description="Material portion of base_rate in INR.")
    includes_overheads: bool = Field(
        default=False,
        description="Whether base_rate already includes contractor overheads & profit.",
    )
    includes_gst: bool = Field(
        default=False,
        description="Whether base_rate already includes GST.",
    )
    is_composite: bool = Field(
        default=False,
        description="Whether this item is a composite rate (no extra locality or OH&P stacking).",
    )
    locality_allowance_eligible: bool = Field(
        default=True,
        description="Whether GHMC +40% labour locality allowance applies.",
    )
    overheads_profit_eligible: bool = Field(
        default=True,
        description="Whether +13.615% contractor overheads & profit applies.",
    )
    source_page: str = Field(..., description="Reference page or section in the SoR document.")
    source_url: str = Field(..., description="Official SoR source URL.")
    record_status: RecordStatus = Field(
        default=RecordStatus.SYNTHETIC_MVP_BENCHMARK,
        description="Verification status of the benchmark record.",
    )


class EffectiveRateBreakdown(BaseModel):
    """Transparent step-by-step calculation of an effective SoR unit rate."""

    item_code: str
    edition: str
    part: str
    official_description: str
    unit: str
    zone: Zone
    base_rate: Decimal
    labour_component: Decimal
    material_component: Decimal
    ghmc_labour_allowance: Decimal
    subtotal_before_ohp: Decimal
    overheads_profit_allowance: Decimal
    effective_unit_rate: Decimal
    is_composite: bool
    includes_overheads: bool
    includes_gst: bool
    locality_allowance_applied: bool
    overheads_profit_applied: bool
    source_page: str
    source_url: str
    record_status: RecordStatus
