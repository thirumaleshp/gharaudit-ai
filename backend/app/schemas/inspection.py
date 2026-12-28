"""Site inspection and visual evidence schemas."""

from __future__ import annotations

from pydantic import BaseModel, Field

from app.schemas.common import ConfidenceLevel, DefectSeverity


class EvidenceCitation(BaseModel):
    """Pointer to a specific photo, video frame, or inspection artifact."""

    media_id: str = Field(..., description="Identifier for the uploaded photo or media asset.")
    filename: str | None = Field(default=None, description="Original filename if available.")
    timestamp_sec: float | None = Field(default=None, ge=0.0, description="Timestamp in seconds for video evidence.")
    location_hint: str | None = Field(default=None, description="Spatial hint within the image/room.")
    observation: str = Field(..., description="Concise visual observation grounded in the media.")


class DefectFinding(BaseModel):
    """Single physical defect identified from site inspection evidence."""

    defect_id: str = Field(..., description="Unique defect identifier (e.g., DEF-01).")
    room: str = Field(..., description="Room or zone where the defect is observed.")
    surface: str = Field(..., description="Affected surface or fixture (e.g., interior wall, ceiling, bathroom floor).")
    defect_type: str = Field(..., description="Category of defect (e.g., dampness, peeling_paint, hairline_crack).")
    severity: DefectSeverity = Field(..., description="Assessed severity of the defect.")
    description: str = Field(..., description="Plain-language description of the observed issue.")
    recommended_repair_scope: str = Field(..., description="Suggested repair scope to address the defect.")
    estimated_affected_area: str | None = Field(
        default=None,
        description="Approximate affected area or extent if visually estimable.",
    )
    citations: list[EvidenceCitation] = Field(
        default_factory=list,
        description="Media citations supporting this defect finding.",
    )
    confidence: ConfidenceLevel = Field(
        default=ConfidenceLevel.MEDIUM,
        description="Confidence in the visual identification.",
    )


class InspectionReport(BaseModel):
    """Structured site inspection report produced from owner-supplied media."""

    property_context: str | None = Field(default=None, description="Property type or context (e.g., 2BHK apartment, Hyderabad).")
    rooms_inspected: list[str] = Field(default_factory=list, description="List of rooms visible in the provided media.")
    media_reviewed: list[str] = Field(default_factory=list, description="Media IDs or filenames reviewed.")
    defects: list[DefectFinding] = Field(default_factory=list, description="List of observed defects.")
    summary: str = Field(..., description="Executive summary of site condition.")
    limitations: list[str] = Field(
        default_factory=list,
        description="Inspection blind spots (e.g., rooms not photographed, hidden plumbing).",
    )
