# Python Test Suite

This suite covers the Python modules under `backend/` that the Node app uses through the local Flask sidecar (`ml_service/server.py`): the crop model wrapper, fertilizer feature validation and index layout, the plant disease model wrapper, the ReportLab PDF report generator, and the Sarvam voice service.

## Coverage

- Crop model prediction wrapper (`test_crop_model.py`)
- Fertilizer input validation and feature-index partitioning (`test_inference_helpers.py`)
- Plant disease wrapper (`test_plant_disease_model.py`) — 76 labels across 18 crops, availability checks, missing weights/labels handling and top-5 probability shape on a synthetic leaf image
- Report generation, helper formatting and missing-data behavior (`test_report_generator.py`)
- Sarvam translation/TTS validation, unsupported languages, missing client, invalid base64 and success paths (`test_voice_service.py`)

The tests deliberately mock models and Sarvam network calls so the suite is deterministic and needs no external services or database. The plant disease wrapper is loaded lazily, but its real weights and `timm` package must be present for the prediction test to run (they are part of the workspace).

## Install

From the project root, install the app dependencies (see the main [README](../README.md), including `timm`) plus pytest:

    pip install pytest

## Run

    npm run test:py

or directly:

    pytest

Result on 2026-12-30: 23 passed, 5 pre-existing scikit-learn pickle-version warnings.

Generated files are written to pytest's temporary directory (`tmp_path`), not to the project tree. To avoid `.pytest_cache` or `__pycache__`, run with `PYTHONDONTWRITEBYTECODE=1` and `pytest -p no:cacheprovider`.
