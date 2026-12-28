"""Generate synthetic demo images and contractor quotation PDFs for GharAudit AI (HYD-001).

All outputs are explicitly labeled as synthetic demo assets and written into
`settings.DEMO_MEDIA_DIR` (`backend/app/data/demo/`).
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.config import settings

IMG_WIDTH = 800
IMG_HEIGHT = 600


def _load_font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    """Load a clean sans-serif font with safe fallback to Pillow's default font."""
    candidates = [
        "arial.ttf",
        "DejaVuSans.ttf",
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _draw_banner(draw: ImageDraw.ImageDraw, label: str, bg_color: tuple[int, int, int]) -> None:
    """Draw a top synthetic demo banner with legible text."""
    draw.rectangle([(0, 0), (IMG_WIDTH, 44)], fill=bg_color)
    font = _load_font(18)
    draw.text((18, 12), label, fill=(255, 255, 255), font=font)


def _draw_base_bedroom_wall() -> Image.Image:
    """Render a clean 800x600 synthetic bedroom wall with trim, window frame, and baseboard."""
    img = Image.new("RGB", (IMG_WIDTH, IMG_HEIGHT), color=(238, 234, 224))
    draw = ImageDraw.Draw(img)

    # Subtle ceiling band & crown molding
    draw.rectangle([(0, 44), (IMG_WIDTH, 78)], fill=(246, 244, 238))
    draw.line([(0, 78), (IMG_WIDTH, 78)], fill=(208, 202, 190), width=3)
    draw.line([(0, 82), (IMG_WIDTH, 82)], fill=(224, 219, 208), width=2)

    # Subtle wall texture (gentle vertical plaster shading)
    for x in range(0, IMG_WIDTH, 40):
        tint = 236 if (x // 40) % 2 == 0 else 239
        draw.rectangle([(x, 84), (x + 40, 520)], fill=(tint, tint - 4, tint - 14))

    # Window frame on the right half
    win_left, win_top, win_right, win_bottom = 470, 125, 725, 395
    draw.rectangle([(win_left - 12, win_top - 12), (win_right + 12, win_bottom + 12)], fill=(225, 222, 214), outline=(165, 160, 150), width=2)
    draw.rectangle([(win_left, win_top), (win_right, win_bottom)], fill=(198, 222, 238), outline=(120, 125, 130), width=3)
    # Window mullions
    mid_x = (win_left + win_right) // 2
    mid_y = (win_top + win_bottom) // 2
    draw.line([(mid_x, win_top), (mid_x, win_bottom)], fill=(130, 135, 140), width=5)
    draw.line([(win_left, mid_y), (win_right, mid_y)], fill=(130, 135, 140), width=5)
    # Window sill
    draw.rectangle([(win_left - 18, win_bottom + 8), (win_right + 18, win_bottom + 24)], fill=(215, 210, 200), outline=(150, 145, 135), width=2)

    # Electrical switchboard on the left wall
    draw.rectangle([(105, 315), (155, 365)], fill=(248, 248, 245), outline=(175, 175, 170), width=2)
    draw.rectangle([(118, 330), (128, 350)], fill=(230, 230, 225), outline=(150, 150, 145), width=1)
    draw.rectangle([(134, 330), (144, 350)], fill=(230, 230, 225), outline=(150, 150, 145), width=1)

    # Baseboard / tile skirting & floor
    draw.rectangle([(0, 518), (IMG_WIDTH, 552)], fill=(212, 206, 196), outline=(175, 170, 160), width=2)
    draw.rectangle([(0, 552), (IMG_WIDTH, IMG_HEIGHT)], fill=(184, 172, 156))
    for fx in range(0, IMG_WIDTH, 100):
        draw.line([(fx, 552), (fx, IMG_HEIGHT)], fill=(165, 154, 138), width=2)

    return img


def generate_baseline_wall(output_path: Path) -> Path:
    """Generate clean baseline bedroom wall image."""
    img = _draw_base_bedroom_wall()
    draw = ImageDraw.Draw(img)
    _draw_banner(draw, "HYD-001 BASELINE — SYNTHETIC DEMO", bg_color=(24, 92, 68))
    footer_font = _load_font(13)
    draw.text(
        (18, 570),
        "Bedroom North Wall | Clean Reference Baseline (Synthetic Asset)",
        fill=(45, 42, 38),
        font=footer_font,
    )
    img.save(output_path, format="PNG")
    return output_path


def generate_current_wall(output_path: Path) -> Path:
    """Generate current bedroom wall image with damp stain, peeling paint, and hairline cracks."""
    img = _draw_base_bedroom_wall()

    # Soft damp moisture stain overlay on left-center wall
    stain_layer = Image.new("RGBA", (IMG_WIDTH, IMG_HEIGHT), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(stain_layer)
    sdraw.ellipse([(155, 250), (435, 515)], fill=(116, 108, 86, 115))
    sdraw.ellipse([(190, 290), (400, 500)], fill=(92, 86, 68, 125))
    sdraw.ellipse([(225, 345), (370, 495)], fill=(78, 74, 58, 110))
    stain_layer = stain_layer.filter(ImageFilter.GaussianBlur(radius=14))

    composed = Image.alpha_composite(img.convert("RGBA"), stain_layer).convert("RGB")
    draw = ImageDraw.Draw(composed)

    # Peeling paint patches (exposed grey plaster underneath curled paint edges)
    peel_polygons = [
        [(235, 355), (290, 342), (312, 378), (282, 412), (242, 398)],
        [(315, 420), (368, 405), (382, 446), (344, 472), (308, 452)],
        [(205, 445), (248, 434), (262, 468), (228, 490), (196, 474)],
    ]
    for poly in peel_polygons:
        draw.polygon(poly, fill=(176, 170, 160), outline=(105, 98, 88))
        # Inner exposed dark plaster
        cx = sum(p[0] for p in poly) // len(poly)
        cy = sum(p[1] for p in poly) // len(poly)
        inner = [((p[0] + cx) // 2, (p[1] + cy) // 2) for p in poly]
        draw.polygon(inner, fill=(142, 138, 130))

    # Hairline plaster cracks branching near window corner and damp patch
    crack_paths = [
        [(465, 130), (442, 168), (425, 210), (398, 252), (382, 295)],
        [(425, 210), (402, 224), (378, 240)],
        [(282, 260), (268, 295), (275, 330), (260, 355)],
    ]
    for path in crack_paths:
        draw.line(path, fill=(72, 68, 62), width=2)

    # Callout annotations
    tag_font = _load_font(13)
    draw.rectangle([(175, 212), (365, 236)], fill=(158, 42, 43))
    draw.text((183, 216), "DAMP STAIN + PEELING PAINT", fill=(255, 255, 255), font=tag_font)

    draw.rectangle([(345, 104), (465, 126)], fill=(180, 95, 20))
    draw.text((352, 108), "HAIRLINE CRACK", fill=(255, 255, 255), font=tag_font)

    _draw_banner(draw, "HYD-001 CURRENT — SYNTHETIC DEMO", bg_color=(158, 42, 43))
    footer_font = _load_font(13)
    draw.text(
        (18, 570),
        "Bedroom North Wall | Observed Moisture Seepage, Peeling Paint & Hairline Cracks (Synthetic Asset)",
        fill=(45, 42, 38),
        font=footer_font,
    )
    composed.save(output_path, format="PNG")
    return output_path


def generate_blurry_fixture(output_path: Path) -> Path:
    """Generate heavily Gaussian-blurred low-quality fixture photo for Case 4 testing."""
    img = Image.new("RGB", (IMG_WIDTH, IMG_HEIGHT), color=(190, 194, 198))
    draw = ImageDraw.Draw(img)

    # Tiled bathroom background + blurry faucet/valve fixture
    for x in range(0, IMG_WIDTH, 80):
        draw.line([(x, 44), (x, IMG_HEIGHT)], fill=(165, 170, 175), width=3)
    for y in range(44, IMG_HEIGHT, 80):
        draw.line([(0, y), (IMG_WIDTH, y)], fill=(165, 170, 175), width=3)

    # Chrome wall-mixer / valve silhouette
    draw.rounded_rectangle([(270, 230), (530, 310)], radius=24, fill=(130, 138, 146), outline=(90, 96, 102), width=4)
    draw.ellipse([(290, 240), (350, 300)], fill=(160, 168, 176))
    draw.ellipse([(450, 240), (510, 300)], fill=(160, 168, 176))
    draw.rectangle([(380, 280), (420, 410)], fill=(120, 128, 136))

    # Heavy Gaussian blur to simulate unusable low-quality evidence photo
    blurred = img.filter(ImageFilter.GaussianBlur(radius=18))
    bdraw = ImageDraw.Draw(blurred)
    _draw_banner(bdraw, "HYD-001 LOW-QUALITY FIXTURE — SYNTHETIC DEMO", bg_color=(122, 82, 24))
    footer_font = _load_font(13)
    bdraw.text(
        (18, 570),
        "Case 4 Fixture Photo | Intentionally Blurred / Insufficient Visual Evidence (Synthetic Asset)",
        fill=(35, 35, 35),
        font=footer_font,
    )
    blurred.save(output_path, format="PNG")
    return output_path


def _add_watermark(canvas, doc) -> None:
    """Draw a diagonal synthetic watermark and footer disclaimer on every PDF page."""
    canvas.saveState()
    canvas.setFont("Helvetica-Bold", 40)
    canvas.setFillColor(colors.Color(0.85, 0.85, 0.85, alpha=0.45))
    canvas.translate(A4[0] / 2, A4[1] / 2)
    canvas.rotate(35)
    canvas.drawCentredString(0, 0, "SYNTHETIC DEMO QUOTATION")
    canvas.restoreState()

    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(colors.HexColor("#555555"))
    canvas.drawString(
        18 * mm,
        12 * mm,
        "GharAudit AI Synthetic Test Document — For MVP verification only; not an actual contractor invoice.",
    )
    canvas.restoreState()


def generate_hyd001_quote_pdf(output_path: Path) -> Path:
    """Generate the HYD-001 INR 30,000.00 contractor quotation PDF with 5 line items."""
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=22 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "QuoteTitle",
        parent=styles["Heading1"],
        fontSize=16,
        textColor=colors.HexColor("#1B365D"),
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "QuoteSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#444444"),
        spaceAfter=10,
    )
    cell_style = ParagraphStyle("Cell", parent=styles["Normal"], fontSize=8.5, leading=11)

    story = [
        Paragraph("DECCAN HOME WORKS & INTERIORS (SYNTHETIC DEMO)", title_style),
        Paragraph(
            "Quotation Ref: DHW-HYD001-2026 | Date: 2026-08-15 | City: Hyderabad (GHMC)<br/>"
            "Property: Banjara Hills 2BHK — Unit 4B (Synthetic Demo) | Currency: INR",
            sub_style,
        ),
        Spacer(1, 4 * mm),
    ]

    table_data = [
        ["Line", "Description & Room", "Qty", "Unit", "Rate (INR)", "Total (INR)"],
        [
            "L1",
            Paragraph("Interior wall acrylic emulsion painting (Bedroom)", cell_style),
            "200",
            "sqft",
            "11.00",
            "2,200.00",
        ],
        [
            "L2",
            Paragraph("Wall putty & primer surface preparation (Bedroom)", cell_style),
            "200",
            "sqft",
            "8.00",
            "1,600.00",
        ],
        [
            "L3",
            Paragraph("Damp-proof waterproofing coating (Bedroom)", cell_style),
            "100",
            "sqft",
            "100.00",
            "10,000.00",
        ],
        [
            "L4",
            Paragraph("Bundled concealed plumbing & dampness repair (Bedroom/Bath)", cell_style),
            "1",
            "L.S.",
            "13,200.00",
            "13,200.00",
        ],
        [
            "L5",
            Paragraph("Bathroom tile epoxy grouting & joint sealing (Bathroom)", cell_style),
            "40",
            "sqft",
            "75.00",
            "3,000.00",
        ],
        ["", "Subtotal", "", "", "", "30,000.00"],
        ["", "Additional Taxes / GST (Included)", "", "", "", "0.00"],
        ["", "GRAND TOTAL (INR)", "", "", "", "30,000.00"],
    ]

    table = Table(table_data, colWidths=[14 * mm, 82 * mm, 16 * mm, 16 * mm, 22 * mm, 24 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1B365D")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
                ("ALIGN", (0, 0), (0, -1), "CENTER"),
                ("GRID", (0, 0), (-1, 5), 0.5, colors.HexColor("#CCCCCC")),
                ("LINEABOVE", (0, 6), (-1, 6), 1.0, colors.HexColor("#1B365D")),
                ("FONTNAME", (0, 6), (-1, 8), "Helvetica-Bold"),
                ("BACKGROUND", (0, 8), (-1, 8), colors.HexColor("#E8EEF5")),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 8 * mm))
    story.append(
        Paragraph(
            "<b>Disclaimer:</b> Synthetic contractor quotation created for GharAudit AI MVP testing "
            "against synthetic Telangana SoR 2026-27 benchmarks.",
            sub_style,
        )
    )

    doc.build(story, onFirstPage=_add_watermark, onLaterPages=_add_watermark)
    return output_path


def generate_bad_math_quote_pdf(output_path: Path) -> Path:
    """Generate Case 5 bad-math PDF with deliberate line-level and grand-total arithmetic errors."""
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=22 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "BadMathTitle",
        parent=styles["Heading1"],
        fontSize=15,
        textColor=colors.HexColor("#8B1E1E"),
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "BadMathSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=colors.HexColor("#444444"),
        spaceAfter=10,
    )
    cell_style = ParagraphStyle("BadCell", parent=styles["Normal"], fontSize=8.5, leading=11)

    story = [
        Paragraph("SYNTHETIC CASE 5 — ARITHMETIC MISMATCH", title_style),
        Paragraph(
            "Quotation Ref: DHW-HYD001-BADMATH | Date: 2026-08-15 | City: Hyderabad (GHMC)<br/>"
            "Intentional arithmetic errors for deterministic verification testing.",
            sub_style,
        ),
        Spacer(1, 4 * mm),
    ]

    # Deliberate errors:
    # M1: 200 x 11.00 = 2,200.00 (stated 2,800.00)
    # M2: 100 x 35.00 = 3,500.00 (stated 3,500.00)
    # Sum of stated lines = 6,300.00 (stated Subtotal 7,500.00)
    # Grand Total with 0 tax stated as 8,900.00
    table_data = [
        ["Line", "Description", "Qty", "Unit", "Rate (INR)", "Stated Total (INR)"],
        [
            "M1",
            Paragraph("Interior wall painting (Bedroom) [200 x 11 != 2800]", cell_style),
            "200",
            "sqft",
            "11.00",
            "2,800.00",
        ],
        [
            "M2",
            Paragraph("Damp-proof coating (Bedroom) [100 x 35 = 3500]", cell_style),
            "100",
            "sqft",
            "35.00",
            "3,500.00",
        ],
        ["", "Stated Subtotal (True sum: 6,300.00)", "", "", "", "7,500.00"],
        ["", "Additional Taxes", "", "", "", "0.00"],
        ["", "STATED GRAND TOTAL (INR)", "", "", "", "8,900.00"],
    ]

    table = Table(table_data, colWidths=[14 * mm, 82 * mm, 16 * mm, 16 * mm, 22 * mm, 24 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#8B1E1E")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("ALIGN", (2, 1), (-1, -1), "RIGHT"),
                ("ALIGN", (0, 0), (0, -1), "CENTER"),
                ("GRID", (0, 0), (-1, 2), 0.5, colors.HexColor("#CCCCCC")),
                ("LINEABOVE", (0, 3), (-1, 3), 1.0, colors.HexColor("#8B1E1E")),
                ("FONTNAME", (0, 3), (-1, 5), "Helvetica-Bold"),
                ("BACKGROUND", (0, 5), (-1, 5), colors.HexColor("#FDECEC")),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(table)

    doc.build(story, onFirstPage=_add_watermark, onLaterPages=_add_watermark)
    return output_path


def generate_all_demo_assets(output_dir: Path | None = None) -> dict[str, Path]:
    """Generate all 5 synthetic HYD-001 demo assets and return their paths."""
    target_dir = output_dir or settings.DEMO_MEDIA_DIR
    target_dir.mkdir(parents=True, exist_ok=True)

    return {
        "baseline_wall": generate_baseline_wall(target_dir / "hyd001_baseline_wall.png"),
        "current_wall": generate_current_wall(target_dir / "hyd001_current_wall.png"),
        "blurry_fixture": generate_blurry_fixture(target_dir / "hyd001_blurry_fixture.png"),
        "contractor_quote": generate_hyd001_quote_pdf(target_dir / "hyd001_contractor_quote_30000.pdf"),
        "bad_math_quote": generate_bad_math_quote_pdf(target_dir / "hyd001_bad_math_quote.pdf"),
    }


if __name__ == "__main__":
    paths = generate_all_demo_assets()
    print(f"Generated {len(paths)} synthetic demo assets in {settings.DEMO_MEDIA_DIR}:")
    for name, path in paths.items():
        print(f"  - {name}: {path} ({path.stat().st_size} bytes)")
