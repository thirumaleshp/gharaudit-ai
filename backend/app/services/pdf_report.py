"""Branded ReportLab PDF generator for GharAudit AI inspection & quotation audit reports."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from typing import Any
import unicodedata
from xml.sax.saxutils import escape

from PIL import Image as PILImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Image as RLImage,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.config import get_settings

FOREST_GREEN = colors.HexColor("#143A2E")
FOREST_LIGHT = colors.HexColor("#EAF2EE")
SLATE_TEXT = colors.HexColor("#1F2933")
MUTED_TEXT = colors.HexColor("#52606D")
BORDER_GRAY = colors.HexColor("#D2D6DC")
ROW_ALT = colors.HexColor("#F8FAFC")
WARN_BG = colors.HexColor("#FEF3C7")
ALERT_BG = colors.HexColor("#FEE2E2")
OK_BG = colors.HexColor("#ECFDF5")

PROVENANCE_FOOTER = (
    "Gemini understands the evidence. Python verifies the numbers. The owner makes the decision."
)


MAX_PDF_TEXT_LEN = 800


def _esc(val: Any) -> str:
    """Safely normalize to WinAnsi, cap length, and XML-escape text for ReportLab Paragraph."""
    if val is None:
        return "—"
    text = str(val).strip()
    if not text:
        return "—"
    text = text.replace("₹", "INR ")
    text = unicodedata.normalize("NFKC", text)
    text = text.encode("cp1252", errors="ignore").decode("cp1252").strip()
    if not text:
        return "—"
    if len(text) > MAX_PDF_TEXT_LEN:
        text = text[: MAX_PDF_TEXT_LEN - 3].rstrip() + "..."
    return escape(text)


def _resolve_local_media_path(media_url: str | None) -> Path | None:
    """Resolve an API media URL (/api/media/demo/... or /api/media/uploads/...) to a local Path."""
    if not media_url or not isinstance(media_url, str):
        return None
    cleaned = media_url.strip()
    cfg = get_settings()

    demo_prefix = "/api/media/demo/"
    uploads_prefix = "/api/media/uploads/"

    candidate: Path | None = None
    if cleaned.startswith(demo_prefix):
        rel = cleaned[len(demo_prefix) :].lstrip("/")
        candidate = (cfg.DEMO_MEDIA_DIR / rel).resolve()
        if not str(candidate).startswith(str(cfg.DEMO_MEDIA_DIR.resolve())):
            return None
    elif cleaned.startswith(uploads_prefix):
        rel = cleaned[len(uploads_prefix) :].lstrip("/")
        candidate = (cfg.UPLOADS_DIR / rel).resolve()
        if not str(candidate).startswith(str(cfg.UPLOADS_DIR.resolve())):
            return None
    else:
        return None

    return candidate if candidate.is_file() else None


def _build_scaled_image(path: Path, max_w: float, max_h: float) -> RLImage | None:
    """Load a local image safely, convert to RGB PNG in memory, and scale proportionally."""
    try:
        with PILImage.open(path) as img:
            rgb_img = img.convert("RGB")
            w, h = rgb_img.size
            if w <= 0 or h <= 0:
                return None
            img_buf = BytesIO()
            rgb_img.save(img_buf, format="PNG")
            img_buf.seek(0)
        scale = min(max_w / w, max_h / h)
        return RLImage(img_buf, width=w * scale, height=h * scale)
    except Exception:
        return None


def _format_status_label(raw_status: str | None) -> str:
    mapping = {
        "within_reference_range": "Within SoR Band",
        "above_reference_range": "Above SoR Band",
        "below_reference_range": "Below SoR Band",
        "needs_clarification": "Needs Clarification",
        "unverified": "Unverified",
    }
    return mapping.get((raw_status or "").strip().lower(), str(raw_status or "—"))


def _draw_footer(canvas: Any, doc: Any) -> None:
    """Draw provenance disclaimer footer and page number on every page."""
    canvas.saveState()
    page_w, _ = A4
    canvas.setStrokeColor(BORDER_GRAY)
    canvas.setLineWidth(0.5)
    canvas.line(16 * mm, 16 * mm, page_w - 16 * mm, 16 * mm)

    canvas.setFont("Helvetica-Oblique", 8)
    canvas.setFillColor(FOREST_GREEN)
    canvas.drawString(16 * mm, 11.5 * mm, PROVENANCE_FOOTER)

    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(MUTED_TEXT)
    canvas.drawRightString(page_w - 16 * mm, 11.5 * mm, f"Page {doc.page}")

    canvas.setFont("Helvetica", 7)
    canvas.drawString(
        16 * mm,
        7.5 * mm,
        "GharAudit AI — Deterministic Telangana SoR 2026-27 (GHMC) audit report. Verify official rates before final settlement.",
    )
    canvas.restoreState()


def generate_audit_pdf(audit: dict[str, Any]) -> bytes:
    """Generate a branded multi-section ReportLab PDF report for an audit record."""
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=14 * mm,
        bottomMargin=22 * mm,
        title=f"GharAudit AI Report — {audit.get('audit_id', 'audit')}",
        author="GharAudit AI",
    )

    styles = getSampleStyleSheet()
    banner_title = ParagraphStyle(
        "BannerTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=14,
        leading=18,
        textColor=colors.white,
        spaceAfter=2,
    )
    banner_sub = ParagraphStyle(
        "BannerSub",
        parent=styles["Normal"],
        fontName="Helvetica-Oblique",
        fontSize=9.5,
        leading=12,
        textColor=colors.HexColor("#D1FAE5"),
    )
    section_heading = ParagraphStyle(
        "SectionHeading",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=14,
        textColor=FOREST_GREEN,
        spaceBefore=8,
        spaceAfter=4,
    )
    cell_style = ParagraphStyle(
        "Cell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8,
        leading=10.5,
        textColor=SLATE_TEXT,
    )
    cell_bold = ParagraphStyle(
        "CellBold",
        parent=cell_style,
        fontName="Helvetica-Bold",
    )
    small_muted = ParagraphStyle(
        "SmallMuted",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=7.5,
        leading=10,
        textColor=MUTED_TEXT,
    )
    hdr_style = ParagraphStyle(
        "TableHeaderWhite",
        parent=cell_bold,
        textColor=colors.white,
        fontSize=7.8,
        leading=10,
    )

    usable_w = A4[0] - 32 * mm
    story: list[Any] = []

    # 1. Forest-Green Header Banner
    banner_table = Table(
        [
            [
                Paragraph(
                    "GharAudit AI — Property Inspection &amp; Quotation Audit Report",
                    banner_title,
                )
            ],
            [Paragraph("Inspect. Verify. Protect.", banner_sub)],
        ],
        colWidths=[usable_w],
    )
    banner_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), FOREST_GREEN),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 10),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
                ("TOPPADDING", (0, 1), (-1, 1), 0),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 9),
            ]
        )
    )
    story.append(banner_table)
    story.append(Spacer(1, 5 * mm))

    # 2. Property Metadata Grid
    meta_rows = [
        [
            Paragraph("<b>Property ID</b>", cell_style),
            Paragraph(_esc(audit.get("property_id")), cell_style),
            Paragraph("<b>Audit ID</b>", cell_style),
            Paragraph(_esc(audit.get("audit_id")), cell_style),
        ],
        [
            Paragraph("<b>Property Name</b>", cell_style),
            Paragraph(_esc(audit.get("property_name")), cell_style),
            Paragraph("<b>Created At</b>", cell_style),
            Paragraph(_esc(audit.get("created_at")), cell_style),
        ],
        [
            Paragraph("<b>City / Zone</b>", cell_style),
            Paragraph(
                f"{_esc(audit.get('city'))} / {_esc(audit.get('zone'))}",
                cell_style,
            ),
            Paragraph("<b>Execution Mode</b>", cell_style),
            Paragraph(
                _esc(audit.get("execution_mode") or audit.get("analysis_mode")),
                cell_style,
            ),
        ],
    ]
    meta_table = Table(
        meta_rows,
        colWidths=[usable_w * 0.17, usable_w * 0.36, usable_w * 0.17, usable_w * 0.30],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), FOREST_LIGHT),
                ("BACKGROUND", (2, 0), (2, -1), FOREST_LIGHT),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_GRAY),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GRAY),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 4 * mm))

    # 3. Executive Summary KPI Table
    summary = audit.get("summary") or {}
    arith = audit.get("arithmetic_check") or {}
    arith_ok = arith.get("is_valid", True)
    arith_label = "PASS (Verified)" if arith_ok else "DISCREPANCY DETECTED"
    currency = _esc(audit.get("currency") or "INR")

    story.append(Paragraph("Executive Summary", section_heading))
    kpi_rows = [
        [
            Paragraph("<b>Quoted Total</b>", cell_bold),
            Paragraph("<b>Verified SoR Reference Total</b>", cell_bold),
            Paragraph("<b>Flagged Variance / Amount</b>", cell_bold),
            Paragraph("<b>Arithmetic Check</b>", cell_bold),
        ],
        [
            Paragraph(f"{currency} {_esc(summary.get('quoted_total'))}", cell_bold),
            Paragraph(
                f"{currency} {_esc(summary.get('verified_reference_total'))}",
                cell_bold,
            ),
            Paragraph(f"{currency} {_esc(summary.get('flagged_amount'))}", cell_bold),
            Paragraph(_esc(arith_label), cell_bold),
        ],
    ]
    kpi_table = Table(kpi_rows, colWidths=[usable_w / 4.0] * 4)
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), FOREST_LIGHT),
                ("BACKGROUND", (3, 1), (3, 1), OK_BG if arith_ok else ALERT_BG),
                ("BOX", (0, 0), (-1, -1), 0.6, FOREST_GREEN),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GRAY),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(kpi_table)

    # 4. Embedded Baseline & Current Photos Side-by-Side (if files exist on disk)
    media = audit.get("media") or {}
    base_path = _resolve_local_media_path(media.get("baseline_wall_url"))
    curr_path = _resolve_local_media_path(media.get("current_wall_url"))
    photo_cells: list[Any] = []
    caption_cells: list[Any] = []
    max_img_w = (usable_w / 2.0) - 8 * mm
    max_img_h = 52 * mm

    if base_path is not None:
        base_img = _build_scaled_image(base_path, max_img_w, max_img_h)
        if base_img is not None:
            photo_cells.append(base_img)
            caption_cells.append(Paragraph("<b>Baseline Reference Photo</b>", small_muted))
    if curr_path is not None:
        curr_img = _build_scaled_image(curr_path, max_img_w, max_img_h)
        if curr_img is not None:
            photo_cells.append(curr_img)
            caption_cells.append(Paragraph("<b>Current Inspection Photo</b>", small_muted))

    if photo_cells:
        story.append(Spacer(1, 3 * mm))
        story.append(Paragraph("Visual Evidence Comparison", section_heading))
        col_w = usable_w / len(photo_cells)
        photo_table = Table([photo_cells, caption_cells], colWidths=[col_w] * len(photo_cells))
        photo_table.setStyle(
            TableStyle(
                [
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("BOX", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                    ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_GRAY),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(photo_table)

    # 5. Inspection Findings Table
    findings = audit.get("inspection_findings") or []
    story.append(Spacer(1, 3 * mm))
    story.append(Paragraph("Inspection Findings", section_heading))
    finding_rows: list[list[Any]] = [
        [
            Paragraph("<b>Room</b>", hdr_style),
            Paragraph("<b>Defect</b>", hdr_style),
            Paragraph("<b>Severity</b>", hdr_style),
            Paragraph("<b>Visible Change</b>", hdr_style),
            Paragraph("<b>Uncertainty Note</b>", hdr_style),
        ]
    ]
    if findings:
        for f in findings:
            finding_rows.append(
                [
                    Paragraph(_esc(f.get("room")), cell_style),
                    Paragraph(_esc(f.get("defect_type") or f.get("description")), cell_style),
                    Paragraph(_esc(str(f.get("severity") or "—").title()), cell_style),
                    Paragraph(
                        _esc(f.get("visible_change_from_baseline") or f.get("description")),
                        cell_style,
                    ),
                    Paragraph(
                        _esc(
                            f.get("uncertainty_note")
                            or (
                                "Low image sharpness — verify on site."
                                if f.get("evidence_quality") == "low"
                                else "Surface visual observation only; verify concealed scope on site."
                            )
                        ),
                        cell_style,
                    ),
                ]
            )
    else:
        finding_rows.append(
            [Paragraph("No inspection findings recorded.", cell_style), "", "", "", ""]
        )

    findings_table = Table(
        finding_rows,
        colWidths=[
            usable_w * 0.16,
            usable_w * 0.18,
            usable_w * 0.10,
            usable_w * 0.28,
            usable_w * 0.28,
        ],
        repeatRows=1,
    )
    findings_style: list[Any] = [
        ("BACKGROUND", (0, 0), (-1, 0), FOREST_GREEN),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
        ("INNERGRID", (0, 0), (-1, -1), 0.35, BORDER_GRAY),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]
    for r_idx in range(1, len(finding_rows)):
        if r_idx % 2 == 0:
            findings_style.append(("BACKGROUND", (0, r_idx), (-1, r_idx), ROW_ALT))
    if not findings:
        findings_style.append(("SPAN", (0, 1), (-1, 1)))
    # Override header paragraph text color cleanly by using white bold style for header
    findings_table.setStyle(TableStyle(findings_style))
    story.append(findings_table)

    # 6. Line-by-Line Telangana SoR 2026-27 Pricing Audit Table
    line_audits = audit.get("line_audits") or []
    story.append(Spacer(1, 4 * mm))
    story.append(
        Paragraph("Line-by-Line Telangana SoR 2026-27 Pricing Audit", section_heading)
    )

    pricing_rows: list[list[Any]] = [
        [
            Paragraph("<b>Line</b>", hdr_style),
            Paragraph("<b>Description</b>", hdr_style),
            Paragraph("<b>Qty / Unit</b>", hdr_style),
            Paragraph("<b>Quoted INR</b>", hdr_style),
            Paragraph("<b>SoR Code</b>", hdr_style),
            Paragraph("<b>Reference Band INR</b>", hdr_style),
            Paragraph("<b>Status</b>", hdr_style),
        ]
    ]

    pricing_style: list[Any] = [
        ("BACKGROUND", (0, 0), (-1, 0), FOREST_GREEN),
        ("BOX", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
        ("INNERGRID", (0, 0), (-1, -1), 0.35, BORDER_GRAY),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]

    for idx, line in enumerate(line_audits, start=1):
        qty_unit = f"{_esc(line.get('quoted_quantity'))} {_esc(line.get('quoted_unit'))}"
        band_low = line.get("band_low")
        band_high = line.get("band_high")
        if band_low is not None and band_high is not None:
            band_text = f"{_esc(band_low)} – {_esc(band_high)}"
        else:
            band_text = "—"

        raw_status = str(line.get("pricing_status") or "")
        status_text = _format_status_label(raw_status)
        if line.get("evidence_supported") is False:
            status_text += " (No Photo Evidence)"

        pricing_rows.append(
            [
                Paragraph(_esc(line.get("line_id")), cell_bold),
                Paragraph(_esc(line.get("description")), cell_style),
                Paragraph(qty_unit, cell_style),
                Paragraph(_esc(line.get("quoted_line_total")), cell_style),
                Paragraph(_esc(line.get("sor_item_code")), cell_style),
                Paragraph(band_text, cell_style),
                Paragraph(_esc(status_text), cell_style),
            ]
        )

        if raw_status == "above_reference_range":
            pricing_style.append(("BACKGROUND", (6, idx), (6, idx), ALERT_BG))
        elif raw_status == "needs_clarification" or line.get("evidence_supported") is False:
            pricing_style.append(("BACKGROUND", (6, idx), (6, idx), WARN_BG))
        elif raw_status == "within_reference_range":
            pricing_style.append(("BACKGROUND", (6, idx), (6, idx), OK_BG))

        if idx % 2 == 0:
            pricing_style.append(("BACKGROUND", (0, idx), (5, idx), ROW_ALT))

    if not line_audits:
        pricing_rows.append(
            [Paragraph("No quotation lines available.", cell_style), "", "", "", "", "", ""]
        )
        pricing_style.append(("SPAN", (0, 1), (-1, 1)))

    pricing_table = Table(
        pricing_rows,
        colWidths=[
            usable_w * 0.07,
            usable_w * 0.27,
            usable_w * 0.12,
            usable_w * 0.12,
            usable_w * 0.14,
            usable_w * 0.14,
            usable_w * 0.14,
        ],
        repeatRows=1,
    )
    pricing_table.setStyle(TableStyle(pricing_style))
    story.append(pricing_table)

    # Disclaimer note below table
    if audit.get("disclaimer"):
        story.append(Spacer(1, 5 * mm))
        story.append(
            Paragraph(f"<b>Provenance &amp; Disclaimer:</b> {_esc(audit.get('disclaimer'))}", small_muted)
        )

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    return buf.getvalue()
