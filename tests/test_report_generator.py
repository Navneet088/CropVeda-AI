from pathlib import Path

def test_report_helpers():
    from backend.report.report_generator import _pct, _num, _value
    assert _pct(None) == "N/A"
    assert _pct(0.5) == "50.00%"
    assert _pct(50) == "50.00%"
    assert _num(None) == "N/A"
    assert _num("1.234") == "1.23"
    assert _value({"x": ""}, "x") == "N/A"

def test_report_generator_creates_pdf(tmp_path):
    from backend.report.report_generator import generate_soil_health_report
    output = tmp_path / "report.pdf"
    data = {
        "farmer_name": "Test Farmer",
        "farm_id": "F001",
        "location": "Patna",
        "version": "v1",
        "soil_analysis": {
            "soil_type": "Black Soil",
            "confidence": 0.91,
            "class_id": 0,
        },
        "crop_recommendation": {"crop": "Rice"},
        "fertilizer_recommendation": {"fertilizer": "Urea", "confidence": 0.88},
        "soil_health": {
            "score": 89.29,
            "status": "Excellent",
            "deficiencies": [],
            "parameters": {
                "nitrogen": {"value": 400, "unit": "kg/ha", "status": "Medium", "score": 75},
                "phosphorus": {"value": 20, "unit": "kg/ha", "status": "Medium", "score": 75},
            },
        },
    }
    result = generate_soil_health_report(data, output)
    assert result == str(output)
    assert output.exists()
    assert output.read_bytes().startswith(b"%PDF")

def test_report_generator_handles_missing_sections(tmp_path):
    from backend.report.report_generator import generate_soil_health_report
    output = tmp_path / "minimal.pdf"
    result = generate_soil_health_report({}, output)
    assert result == str(output)
    assert output.exists()
