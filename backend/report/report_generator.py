import re
from pathlib import Path
from datetime import datetime
from xml.sax.saxutils import escape
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    Image,
    PageBreak,
    KeepTogether
)

BASE_DIR = Path(__file__).resolve().parents[2]
_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _esc(value):
    """Escape text for ReportLab Paragraph mini-HTML and drop control chars."""
    text = _CONTROL_CHARS.sub("", str(value))
    return escape(text, {'"': "&quot;", "'": "&apos;"})


def _value(data, key, default="N/A"):
    value = data.get(key)
    return default if value is None or value == "" else value


def _pct(value):
    if value is None:
        return "N/A"
    try:
        value = float(value)
        if value <= 1:
            value *= 100
        return f"{value:.2f}%"
    except Exception:
        return str(value)


def _num(value, digits=2):
    if value is None:
        return "N/A"
    try:
        return f"{float(value):.{digits}f}"
    except Exception:
        return str(value)


def _resolve_path(value):
    if not value:
        return None

    value = str(value).replace("\\", "/")

    if value.startswith("/uploads/"):
        return BASE_DIR / value.lstrip("/")

    if value.startswith("uploads/"):
        return BASE_DIR / value

    path = Path(value)

    if path.is_absolute():
        return path

    return BASE_DIR / path


def _image(value, width=90 * mm, height=None):
    path = _resolve_path(value)

    if not path or not path.exists():
        return None

    try:
        image = Image(str(path))
        image.drawWidth = width

        if height:
            image.drawHeight = height
        else:
            image.drawHeight = width * 0.68

        image.hAlign = "CENTER"
        return image
    except Exception:
        return None


def _section(title, styles):
    return Paragraph(title, styles["Section"])


def _table(data, widths, header=True):
    table = Table(data, colWidths=widths, repeatRows=1 if header else 0)

    commands = [
        ("GRID", (0, 0), (-1, -1), 0.45, colors.HexColor("#d4ddd7")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("PADDING", (0, 0), (-1, -1), 7),
        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
    ]

    if header:
        commands += [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#245c3a")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [
                colors.white,
                colors.HexColor("#f5f8f5")
            ]),
        ]

    table.setStyle(TableStyle(commands))
    return table


def _health_color(status):
    status = str(status).lower()

    if status in ("excellent", "good", "normal", "optimal", "high"):
        return colors.HexColor("#2e7d32")

    if status in ("moderate", "medium"):
        return colors.HexColor("#ef8c00")

    return colors.HexColor("#c62828")


def _health_parameters(data):
    health = data.get("soil_health") or data.get("soil_health_assessment") or {}

    parameters = health.get("parameters") or {}

    if parameters:
        return parameters

    return {
        "nitrogen": {
            "value": data.get("crop_n"),
            "unit": "kg/ha"
        },
        "phosphorus": {
            "value": data.get("crop_p"),
            "unit": "kg/ha"
        },
        "potassium": {
            "value": data.get("crop_k"),
            "unit": "kg/ha"
        },
        "ph": {
            "value": data.get("crop_ph"),
            "unit": ""
        },
        "organic_carbon": {
            "value": data.get("organic_carbon"),
            "unit": "%"
        },
        "moisture": {
            "value": data.get("fertilizer_moisture"),
            "unit": "%"
        },
        "electrical_conductivity": {
            "value": data.get("electrical_conductivity"),
            "unit": "dS/m"
        }
    }


def _build_parameter_rows(parameters):
    rows = [
        ["Parameter", "Value", "Status", "Score"]
    ]

    order = [
        "nitrogen",
        "phosphorus",
        "potassium",
        "ph",
        "organic_carbon",
        "moisture",
        "electrical_conductivity"
    ]

    labels = {
        "nitrogen": "Nitrogen (N)",
        "phosphorus": "Phosphorus (P)",
        "potassium": "Potassium (K)",
        "ph": "Soil pH",
        "organic_carbon": "Organic Carbon",
        "moisture": "Moisture",
        "electrical_conductivity": "Electrical Conductivity"
    }

    for key in order:
        parameter = parameters.get(key)

        if not parameter:
            continue

        value = parameter.get("value", "N/A")
        unit = parameter.get("unit", "")
        status = parameter.get("status", "N/A")
        score = parameter.get("score", "N/A")

        rows.append([
            labels.get(key, key.replace("_", " ").title()),
            f"{_num(value)} {unit}".strip(),
            str(status),
            str(score)
        ])

    return rows


def generate_soil_health_report(data, output_path):
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    styles = getSampleStyleSheet()

    styles.add(
        ParagraphStyle(
            name="ReportTitleCustom",
            parent=styles["Title"],
            fontName="Helvetica-Bold",
            fontSize=22,
            leading=26,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#245c3a"),
            spaceAfter=5
        )
    )

    styles.add(
        ParagraphStyle(
            name="SubtitleCustom",
            parent=styles["BodyText"],
            fontSize=9,
            leading=13,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#5f6f65"),
            spaceAfter=10
        )
    )

    styles.add(
        ParagraphStyle(
            name="Section",
            parent=styles["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=13,
            leading=16,
            textColor=colors.HexColor("#245c3a"),
            spaceBefore=9,
            spaceAfter=6
        )
    )

    styles.add(
        ParagraphStyle(
            name="SubSection",
            parent=styles["Heading3"],
            fontName="Helvetica-Bold",
            fontSize=10.5,
            leading=13,
            textColor=colors.HexColor("#245c3a"),
            spaceBefore=7,
            spaceAfter=5
        )
    )

    styles.add(
        ParagraphStyle(
            name="NormalCustom",
            parent=styles["BodyText"],
            fontSize=9,
            leading=13,
            textColor=colors.HexColor("#28352e")
        )
    )

    styles.add(
        ParagraphStyle(
            name="SmallCustom",
            parent=styles["BodyText"],
            fontSize=7.8,
            leading=10,
            textColor=colors.HexColor("#68756d")
        )
    )

    styles.add(
        ParagraphStyle(
            name="Score",
            parent=styles["BodyText"],
            fontName="Helvetica-Bold",
            fontSize=25,
            leading=29,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#245c3a")
        )
    )

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        rightMargin=15 * mm,
        leftMargin=15 * mm,
        topMargin=15 * mm,
        bottomMargin=15 * mm,
        title="Soil Health Report",
        author="AI-Based Soil Health Assessment System"
    )

    story = []

    farmer = _value(data, "farmer_name")
    farm_id = data.get("farm_name") or _value(data, "farm_id")
    location = _value(data, "location")
    version = _value(data, "version")
    created_at = _value(
        data,
        "created_at",
        datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    )

    soil = data.get("soil_analysis") or {}
    crop = data.get("crop_recommendation") or {}
    fertilizer = data.get("fertilizer_recommendation") or {}
    health = (
        data.get("soil_health")
        or data.get("soil_health_assessment")
        or {}
    )

    soil_type = (
        soil.get("soil_type")
        or soil.get("class_name")
        or soil.get("class")
        or "N/A"
    )

    soil_confidence = (
        soil.get("confidence")
        or soil.get("soil_confidence")
    )

    crop_name = (
        crop.get("crop")
        or crop.get("recommended_crop")
        or data.get("recommended_crop")
        or "N/A"
    )

    fertilizer_name = (
        fertilizer.get("fertilizer")
        or fertilizer.get("recommended_fertilizer")
        or data.get("recommended_fertilizer")
        or "N/A"
    )

    fertilizer_confidence = fertilizer.get("confidence")

    health_score = health.get("score", "N/A")
    health_status = health.get("status", "N/A")

    story.append(
        Paragraph(
            "SOIL HEALTH REPORT",
            styles["ReportTitleCustom"]
        )
    )

    story.append(
        Paragraph(
            "Field soil health assessment and crop nutrition advisory",
            styles["SubtitleCustom"]
        )
    )

    farmer_table = _table(
        [
            ["Farmer", "Farm", "Location"],
            [str(farmer), str(farm_id), str(location)],
            ["Analysis Version", "Generated On", "Status"],
            [str(version), str(created_at), "Analysis Completed"]
        ],
        [57 * mm, 57 * mm, 57 * mm]
    )

    story.append(farmer_table)
    story.append(Spacer(1, 8))

    story.append(_section("SOIL HEALTH SUMMARY", styles))

    score_table = Table(
        [
            [
                Paragraph(
                    f"<b>{_esc(health_score)}</b><br/><font size='8'>/ 100</font>",
                    styles["Score"]
                ),
                Paragraph(
                    f"<b>Overall Status</b><br/>"
                    f"<font color='{_health_color(health_status).hexval()}'>{_esc(health_status)}</font>",
                    styles["NormalCustom"]
                )
            ]
        ],
        colWidths=[65 * mm, 106 * mm]
    )

    score_table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (0, 0), colors.HexColor("#edf6ef")),
            ("BACKGROUND", (1, 0), (1, 0), colors.HexColor("#f7faf7")),
            ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#cbd9ce")),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dbe5de")),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("ALIGN", (0, 0), (0, 0), "CENTER"),
            ("PADDING", (0, 0), (-1, -1), 10)
        ])
    )

    story.append(score_table)

    deficiencies = health.get("deficiencies") or []

    story.append(Spacer(1, 6))

    if deficiencies:
        deficiency_text = _esc(", ".join(str(x) for x in deficiencies))
        story.append(
            Paragraph(
                f"<b>Deficiencies detected:</b> {deficiency_text}",
                styles["NormalCustom"]
            )
        )
    else:
        story.append(
            Paragraph(
                "<b>Deficiencies:</b> No major deficiencies detected.",
                styles["NormalCustom"]
            )
        )

    story.append(_section("SOIL TYPE", styles))

    soil_table = _table(
        [
            ["Soil Type", "Model Confidence", "Class ID"],
            [
                str(soil_type),
                _pct(soil_confidence),
                str(
                    soil.get("class_id")
                    or soil.get("class_index")
                    or "N/A"
                )
            ]
        ],
        [70 * mm, 60 * mm, 41 * mm]
    )

    story.append(soil_table)

    gradcam_path = (
        soil.get("explanation_image")
        or soil.get("gradcam_image")
        or data.get("gradcam_image")
    )

    gradcam_img = _image(gradcam_path, 110 * mm)

    if gradcam_img:
        story.append(Spacer(1, 6))
        story.append(
            Paragraph(
                "Grad-CAM — Soil Model Focus",
                styles["SubSection"]
            )
        )
        story.append(gradcam_img)
        story.append(
            Paragraph(
                "The highlighted region represents the image area that contributed most to the soil classification prediction.",
                styles["SmallCustom"]
            )
        )

    story.append(PageBreak())

    story.append(_section("NUTRIENT LEVELS", styles))

    parameters = _health_parameters(data)
    parameter_rows = _build_parameter_rows(parameters)

    parameter_table = _table(
        parameter_rows,
        [62 * mm, 45 * mm, 42 * mm, 22 * mm]
    )

    story.append(parameter_table)

    story.append(Spacer(1, 6))

    story.append(
        Paragraph(
            "The values shown above are the soil parameters supplied to the analysis pipeline. "
            "The health score is an indicative project-level assessment and should not be treated "
            "as an official laboratory Soil Health Card result.",
            styles["SmallCustom"]
        )
    )

    story.append(_section("BEST-SUITED CROP", styles))

    crop_table = _table(
        [
            ["Recommended Crop", "Model Output"],
            [str(crop_name), "AI Crop Recommendation"]
        ],
        [85 * mm, 86 * mm]
    )

    story.append(crop_table)

    story.append(_section("WHAT TO APPLY", styles))

    fertilizer_table = _table(
        [
            ["Recommended Fertilizer", "Model Confidence"],
            [
                str(fertilizer_name),
                _pct(fertilizer_confidence)
            ]
        ],
        [85 * mm, 86 * mm]
    )

    story.append(fertilizer_table)

    story.append(PageBreak())

    story.append(_section("SOIL HEALTH RECOMMENDATIONS", styles))

    recommendations = health.get("recommendations") or []

    if not recommendations:
        recommendations = [
            "Maintain current soil management practices and monitor soil parameters regularly."
        ]

    recommendation_rows = [
        ["#", "Recommendation"]
    ]

    for index, recommendation in enumerate(
        recommendations,
        start=1
    ):
        recommendation_rows.append([
            str(index),
            str(recommendation)
        ])

    recommendation_table = _table(
        recommendation_rows,
        [15 * mm, 156 * mm]
    )

    story.append(recommendation_table)

    story.append(_section("FERTILIZER MODEL EXPLANATION", styles))

    shap_path = (
        fertilizer.get("shap_image")
        or fertilizer.get("explanation_image")
        or data.get("shap_image")
    )

    shap_img = _image(shap_path, 125 * mm)

    if shap_img:
        story.append(
            Paragraph(
                "SHAP — Fertilizer Recommendation Explanation",
                styles["SubSection"]
            )
        )
        story.append(shap_img)
        story.append(Spacer(1, 5))

    top_features = fertilizer.get("top_features") or []

    if top_features:
        story.append(
            Paragraph(
                "Top Influencing Features",
                styles["SubSection"]
            )
        )

        shap_rows = [
            ["Feature", "SHAP Value"]
        ]

        for item in top_features[:10]:
            feature = item.get("feature", "Feature")
            value = item.get("shap_value", 0)

            shap_rows.append([
                str(feature),
                _num(value, 4)
            ])

        story.append(
            _table(
                shap_rows,
                [120 * mm, 51 * mm]
            )
        )

    history = (
        data.get("history")
        or data.get("soil_history")
        or data.get("trend")
        or []
    )

    if history:
        story.append(PageBreak())
        story.append(_section("LONG-TERM TREND", styles))

        trend_rows = [
            ["Date / Season", "N", "P", "K", "pH", "Organic C", "Score"]
        ]

        for item in history:
            trend_rows.append([
                str(
                    item.get("date")
                    or item.get("sampled_at")
                    or item.get("season")
                    or "N/A"
                ),
                _num(item.get("nitrogen")),
                _num(item.get("phosphorus")),
                _num(item.get("potassium")),
                _num(item.get("ph")),
                _num(
                    item.get("organic_carbon")
                    or item.get("organic_matter")
                ),
                _num(
                    item.get("score")
                    or item.get("soil_health_score")
                )
            ])

        story.append(
            _table(
                trend_rows,
                [39 * mm, 22 * mm, 22 * mm, 22 * mm, 22 * mm, 27 * mm, 22 * mm]
            )
        )

    story.append(Spacer(1, 12))

    story.append(
        Paragraph(
            "<b>IMPORTANT NOTE</b><br/>"
            "This report is generated using the CropVeda AI soil advisory system. "
            "Soil classification, crop recommendation and fertilizer recommendation are "
            "model outputs. Soil health scoring is an indicative project-level assessment. "
            "Final fertilizer dosage, soil amendments and field decisions should be validated "
            "using laboratory soil testing and local agricultural recommendations.",
            styles["SmallCustom"]
        )
    )

    doc.build(story)

    return str(output_path)