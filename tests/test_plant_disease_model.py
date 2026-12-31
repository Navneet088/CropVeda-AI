from pathlib import Path

import pytest
from PIL import Image

import backend.inference.plant_disease_model as pdm


def _write_leaf(path: Path) -> Path:
    Image.new("RGB", (300, 300), (60, 120, 55)).save(path, format="JPEG")
    return path


def test_class_labels_cover_eighteen_crops():
    labels = pdm.class_names()
    assert len(labels) == 76
    assert len(set(labels)) == 76
    assert all("___" in label for label in labels)
    crops = {label.split("___")[0] for label in labels}
    assert len(crops) == 18
    assert {"Tomato", "Potato", "Rice", "Wheat", "Cotton", "Sugarcane"} <= crops


def test_is_available_checks_weights_labels_and_timm():
    assert pdm.is_available() is True


def test_missing_image_fails_before_loading_model(tmp_path):
    with pytest.raises(FileNotFoundError):
        pdm.predict_plant_disease_image(str(tmp_path / "missing.jpg"))


def test_missing_weights_raise_unavailable(tmp_path, monkeypatch):
    monkeypatch.setattr(pdm, "MODEL_PATH", tmp_path / "missing.pth")
    monkeypatch.setattr(pdm, "_STATE", None)
    assert pdm.is_available() is False
    with pytest.raises(pdm.PlantDiseaseModelUnavailable, match="weights are missing"):
        pdm.predict_plant_disease_image(str(_write_leaf(tmp_path / "leaf.jpg")))


def test_unreadable_labels_file_raises_unavailable(tmp_path, monkeypatch):
    bad = tmp_path / "labels.json"
    bad.write_text("{not valid json", encoding="utf-8")
    monkeypatch.setattr(pdm, "LABELS_PATH", bad)
    with pytest.raises(pdm.PlantDiseaseModelUnavailable, match="could not be read"):
        pdm.class_names()


def test_predict_returns_sorted_top_five_probabilities(tmp_path):
    assert pdm.is_available() is True
    labels = pdm.class_names()
    result = pdm.predict_plant_disease_image(str(_write_leaf(tmp_path / "leaf.jpg")))

    assert set(result) == {"label", "classId", "confidence", "predictions", "classCount"}
    assert result["classCount"] == 76
    assert 0.0 <= result["confidence"] <= 1.0
    assert result["label"] == labels[result["classId"]]

    predictions = result["predictions"]
    assert len(predictions) == 5
    probabilities = [item["probability"] for item in predictions]
    assert probabilities == sorted(probabilities, reverse=True)
    assert probabilities[0] == pytest.approx(result["confidence"], abs=1e-6)
    assert all(0.0 <= value <= 1.0 for value in probabilities)
    assert sum(probabilities) <= 1.0 + 1e-6
    assert predictions[0]["label"] == result["label"]
    assert all(item["label"] in labels for item in predictions)
