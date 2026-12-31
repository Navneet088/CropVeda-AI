"""Regression tests for the security hardening of the Python ML sidecar."""

from __future__ import annotations

import hashlib
from pathlib import Path

import pytest
from PIL import Image

from backend.inference import image_safety, model_integrity


def test_manifest_lists_every_model_artifact():
    manifest = model_integrity._manifest()
    assert len(manifest) == 8
    for relative_path, digest in manifest.items():
        assert len(digest) == 64
        assert (model_integrity.PROJECT_ROOT / relative_path).is_file()
    verified = model_integrity.verify_model_file(
        model_integrity.PROJECT_ROOT / "plant-disease" / "class_labels.json"
    )
    assert verified.name == "class_labels.json"


def test_verify_model_file_rejects_missing_untracked_and_tampered_files(tmp_path, monkeypatch):
    monkeypatch.setattr(model_integrity, "PROJECT_ROOT", tmp_path)
    monkeypatch.setattr(model_integrity, "MANIFEST_PATH", tmp_path / "checksums.sha256")
    model_integrity._manifest.cache_clear()
    try:
        artifact = tmp_path / "model.bin"
        artifact.write_bytes(b"trusted weights", )
        digest = hashlib.sha256(artifact.read_bytes()).hexdigest()
        (tmp_path / "checksums.sha256").write_text(
            f"{digest}  model.bin\n",
            encoding="utf-8",
        )
        assert model_integrity.verify_model_file(artifact) == artifact.resolve()

        # A file that is not in the manifest is refused.
        untracked = tmp_path / "other.bin"
        untracked.write_bytes(b"other")
        with pytest.raises(RuntimeError, match="No checksum is recorded"):
            model_integrity.verify_model_file(untracked)

        # A tampered artifact fails the digest check.
        artifact.write_bytes(b"tampered weights")
        with pytest.raises(RuntimeError, match="Checksum mismatch"):
            model_integrity.verify_model_file(artifact)

        # A path outside the project root is refused.
        with pytest.raises(RuntimeError, match="outside the project directory"):
            model_integrity.verify_model_file(tmp_path.parent / "outside.bin")

        # A malformed manifest fails closed.
        (tmp_path / "checksums.sha256").write_text("not-a-hash  model.bin\n", encoding="utf-8")
        model_integrity._manifest.cache_clear()
        with pytest.raises(RuntimeError, match="malformed"):
            model_integrity.verify_model_file(artifact)
    finally:
        model_integrity._manifest.cache_clear()


def test_load_rgb_image_rejects_oversized_decodes(tmp_path, monkeypatch):
    path = tmp_path / "small.png"
    Image.new("RGB", (3, 3), (10, 20, 30)).save(path, format="PNG")
    rgb = image_safety.load_rgb_image(path)
    assert rgb.mode == "RGB"
    assert rgb.size == (3, 3)

    monkeypatch.setattr(image_safety, "MAX_IMAGE_PIXELS", 4)
    with pytest.raises(ValueError, match="too many pixels"):
        image_safety.load_rgb_image(path)


def test_image_math_eval_is_disabled_when_present():
    from PIL import ImageMath

    if hasattr(ImageMath, "eval"):
        with pytest.raises(RuntimeError, match="ImageMath evaluation is disabled"):
            ImageMath.eval("1 + 1")


def test_report_generator_escapes_paragraph_markup(tmp_path):
    from backend.report.report_generator import _esc, generate_soil_health_report

    assert _esc('<b>&"x"</b>\x00') == "&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;"
    output = tmp_path / "escaped.pdf"
    result = generate_soil_health_report(
        {
            "farmer_name": "<img src=x onerror=alert(1)>",
            "location": "A & B <field>",
            "soil_analysis": {
                "soil_type": "<b>Injected</b> & Soil",
                "confidence": 0.9,
                "class_id": 0,
            },
            "crop_recommendation": {"crop": "<script>x</script>Rice"},
            "fertilizer_recommendation": {"fertilizer": "Urea & DAP", "confidence": 0.8},
            "soil_health": {
                "score": "<b>88</b>",
                "status": "<font color='red'>Bad & Worse</font>",
                "deficiencies": ["<i>Nitrogen</i>", "Potassium & <b>low</b>"],
                "recommendations": ["<b>Apply</b> & check"],
            },
        },
        output,
    )
    assert result == str(output)
    assert output.read_bytes().startswith(b"%PDF")
