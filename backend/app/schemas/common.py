"""Common enums and shared types for GharAudit AI schemas."""

from __future__ import annotations

from enum import Enum


class Zone(str, Enum):
    """Telangana geographic pricing zone."""

    GHMC = "ghmc"
    NON_GHMC = "non_ghmc"


class PricingStatus(str, Enum):
    """Deterministic pricing comparison status for a quotation line item."""

    BELOW_REFERENCE_RANGE = "below_reference_range"
    WITHIN_REFERENCE_RANGE = "within_reference_range"
    ABOVE_REFERENCE_RANGE = "above_reference_range"
    UNVERIFIED = "unverified"
    NEEDS_CLARIFICATION = "needs_clarification"


class EvidenceStatus(str, Enum):
    """Visual/site evidence support status for a quotation line item."""

    SUPPORTED_BY_EVIDENCE = "supported_by_evidence"
    NOT_SUPPORTED_BY_EVIDENCE = "not_supported_by_evidence"
    UNCERTAIN = "uncertain"
    NOT_APPLICABLE = "not_applicable"


class DefectSeverity(str, Enum):
    """Severity of an observed physical defect."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class AuditSeverity(str, Enum):
    """Audit flag severity for a line item or finding."""

    OK = "ok"
    INFO = "info"
    WARNING = "warning"
    CRITICAL = "critical"


class RecordStatus(str, Enum):
    """Provenance status of an SoR benchmark record."""

    SYNTHETIC_MVP_BENCHMARK = "synthetic_mvp_benchmark"
    VERIFIED_OFFICIAL = "verified_official"


class ConfidenceLevel(str, Enum):
    """Qualitative confidence level for model-extracted findings."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
