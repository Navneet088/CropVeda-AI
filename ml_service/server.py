"""Local ML sidecar for CropVeda AI v2.

Wraps the existing Python models and helpers behind a loopback-only HTTP API.
The Node server starts this process automatically and authenticates every call
with ML_INTERNAL_TOKEN. Soil, crop and fertilizer models load at import time;
the plant disease model loads lazily on its first request, so the sidecar still
starts when its optional ``timm`` dependency or weights are missing.

Run manually from the project root:
    python -m ml_service.server
"""

from __future__ import annotations

import hmac
import logging
import math
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from flask import Flask, jsonify, request  # noqa: E402
from werkzeug.exceptions import HTTPException  # noqa: E402

from backend.inference import explainability, fertilizer_model as fert, plant_disease_model as plant_disease, shap_explainability  # noqa: E402
from backend.inference.crop_model import crop_model  # noqa: E402
from backend.inference.image_safety import load_rgb_image  # noqa: E402
from backend.inference.soil_model import CLASS_NAMES, device, model as soil_model, transform  # noqa: E402
from backend.report.report_generator import generate_soil_health_report  # noqa: E402
from backend.sarvam_voice import SUPPORTED_LANGUAGES, generate_voice, translate_report  # noqa: E402

import numpy as np  # noqa: E402
import torch  # noqa: E402

# Keep PyTorch from spawning a full core set inside the constrained container.
try:
    torch.set_num_threads(max(1, int(os.environ.get("ML_TORCH_THREADS", "1"))))
    torch.set_num_interop_threads(1)
except Exception:  # pragma: no cover - already initialised or unsupported
    pass

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [ml] %(message)s")
log = logging.getLogger("cropveda.ml")

INTERNAL_TOKEN = os.environ.get("ML_INTERNAL_TOKEN", "")
if not INTERNAL_TOKEN:
    raise RuntimeError("ML_INTERNAL_TOKEN must be set for the ML sidecar.")

CACHE_ROOT = Path(os.environ.get("SOIL_CACHE_DIR", PROJECT_ROOT / "runtime" / "cache")).resolve()
CACHE_ROOT.mkdir(parents=True, exist_ok=True)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024
app.json.ensure_ascii = False


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _authorized() -> bool:
    supplied = request.headers.get("X-Internal-Token", "")
    return bool(supplied) and hmac.compare_digest(supplied, INTERNAL_TOKEN)


def _cache_path(value: str, *, must_exist: bool = False) -> Path:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("A cache path is required.")
    path = Path(value).resolve()
    if not path.is_relative_to(CACHE_ROOT):
        raise ValueError("Path is outside the cache directory.")
    if must_exist and not path.is_file():
        raise ValueError("File does not exist in the cache directory.")
    return path


def _finite_number(value, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a number.")
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{name} must be finite.")
    return number


def _json_body() -> dict:
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValueError("Request body must be a JSON object.")
    return body


def _error(code: str, message: str, status: int):
    return jsonify({"error": {"code": code, "message": message}}), status


@app.before_request
def _require_token():
    if request.path == "/health":
        return None
    if not _authorized():
        return _error("UNAUTHORIZED", "Invalid internal token.", 401)
    return None


@app.errorhandler(ValueError)
def _handle_value_error(error: ValueError):
    return _error("INVALID_INPUT", str(error), 422)


@app.errorhandler(HTTPException)
def _handle_http_error(error: HTTPException):
    return _error("HTTP_ERROR", error.description or "Request failed.", error.code or 500)


@app.errorhandler(Exception)
def _handle_unexpected(error: Exception):
    log.exception("Unhandled ML sidecar error")
    return _error("ML_FAILURE", "The prediction service could not complete the request.", 500)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.get("/health")
def health():
    # Unauthenticated liveness probe: never reveal device, classes or config.
    response = jsonify({"ok": True})
    response.headers["Cache-Control"] = "no-store"
    return response


@app.post("/soil")
def soil():
    body = _json_body()
    image_path = _cache_path(body.get("image_path"), must_exist=True)
    output_dir = _cache_path(body.get("output_dir"))
    output_dir.mkdir(parents=True, exist_ok=True)

    rgb = load_rgb_image(image_path)
    tensor = transform(rgb).unsqueeze(0).to(device)

    with torch.no_grad():
        probabilities = torch.softmax(soil_model(tensor), dim=1)[0].cpu().tolist()

    class_id = int(max(range(len(probabilities)), key=lambda i: probabilities[i]))
    class_distribution = [
        {"soilType": str(CLASS_NAMES[i]), "probability": round(float(p), 6)}
        for i, p in enumerate(probabilities)
    ]
    class_distribution.sort(key=lambda item: item["probability"], reverse=True)

    gradcam = explainability.generate_gradcam(str(image_path), output_dir=str(output_dir))
    generated = Path(gradcam["explanation_image"])
    final_gradcam = output_dir / "gradcam.jpg"
    if generated.resolve() != final_gradcam.resolve():
        os.replace(generated, final_gradcam)

    return jsonify({
        "soilType": str(CLASS_NAMES[class_id]),
        "confidence": round(float(probabilities[class_id]), 6),
        "classId": class_id,
        "probabilities": class_distribution,
        "gradcamFile": final_gradcam.name,
    })


@app.post("/crop")
def crop():
    body = _json_body()
    features = body.get("features")
    if not isinstance(features, dict):
        raise ValueError("features must be an object.")
    keys = ["nitrogen", "phosphorus", "potassium", "temperature", "humidity", "ph", "rainfall"]
    vector = [_finite_number(features.get(key), key) for key in keys]

    probabilities = crop_model.predict_proba([vector])[0]
    classes = [str(c) for c in crop_model.classes_]
    ranked = sorted(
        (
            {"crop": classes[i], "probability": round(float(p), 6)}
            for i, p in enumerate(probabilities)
        ),
        key=lambda item: item["probability"],
        reverse=True,
    )
    top = ranked[:5]
    return jsonify({
        "recommendedCrop": top[0]["crop"],
        "confidence": top[0]["probability"],
        "topCrops": top,
    })


@app.post("/fertilizer")
def fertilizer():
    body = _json_body()
    features = body.get("features")
    if not isinstance(features, list) or len(features) != 19:
        raise ValueError("features must contain exactly 19 values.")

    cleaned = []
    for index, value in enumerate(features):
        if index in fert.CATEGORICAL_INDEXES:
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"Feature {index} must be a non-empty category.")
            cleaned.append(value)
        else:
            cleaned.append(_finite_number(value, f"feature {index}"))

    primary = str(fert.predict_fertilizer(cleaned))

    categorical = [[cleaned[i] for i in fert.CATEGORICAL_INDEXES]]
    numerical = [[cleaned[i] for i in fert.NUMERICAL_INDEXES]]
    final_features = np.hstack([
        fert.ordinal_encoder.transform(categorical),
        np.asarray(numerical, dtype=float),
    ])
    probabilities = fert.fertilizer_model.predict_proba(final_features)[0]
    classes = [str(c) for c in fert.target_encoder.classes_]
    ranked = sorted(
        (
            {"fertilizer": classes[i], "probability": round(float(p), 6)}
            for i, p in enumerate(probabilities)
        ),
        key=lambda item: item["probability"],
        reverse=True,
    )
    confidence = next((item["probability"] for item in ranked if item["fertilizer"] == primary), ranked[0]["probability"])

    output_dir = _cache_path(body.get("output_dir"))
    output_dir.mkdir(parents=True, exist_ok=True)
    shap_result = shap_explainability.generate_shap_explanation(cleaned, output_dir=str(output_dir))
    generated = output_dir / shap_result["shap_filename"]
    final_shap = output_dir / "shap.png"
    if generated.resolve() != final_shap.resolve():
        os.replace(generated, final_shap)

    return jsonify({
        "fertilizer": primary,
        "confidence": round(float(confidence), 6),
        "topFertilizers": ranked,
        "topFeatures": shap_result["top_features"],
        "shapFile": final_shap.name,
    })


@app.post("/plant-disease")
def plant_disease_scan():
    body = _json_body()
    image_path = _cache_path(body.get("image_path"), must_exist=True)
    try:
        result = plant_disease.predict_plant_disease_image(str(image_path))
    except plant_disease.PlantDiseaseModelUnavailable as error:
        log.warning("Plant disease model unavailable: %s", error)
        return _error("PLANT_MODEL_UNAVAILABLE", "The plant disease model is not available on this server.", 503)
    return jsonify(result)


@app.post("/report")
def report():
    body = _json_body()
    data = body.get("data")
    if not isinstance(data, dict):
        raise ValueError("data must be an object.")
    output_path = _cache_path(body.get("output_path"))
    output_path.parent.mkdir(parents=True, exist_ok=True)
    generate_soil_health_report(data, str(output_path))
    if not output_path.is_file():
        raise RuntimeError("Report generator did not write a PDF file.")
    return jsonify({"ok": True, "filename": output_path.name, "bytes": output_path.stat().st_size})


@app.post("/voice")
def voice():
    body = _json_body()
    text = body.get("text")
    language = body.get("language", "en-IN")
    if not isinstance(text, str) or not text.strip():
        raise ValueError("text is required.")
    if len(text) > 4000:
        raise ValueError("text is too long.")
    if language not in SUPPORTED_LANGUAGES:
        raise ValueError("Unsupported language.")
    if not os.environ.get("SARVAM_API_KEY"):
        return _error("VOICE_UNAVAILABLE", "Voice reports are not configured on this server.", 503)
    try:
        translated = translate_report(text.strip(), language)
        audio = generate_voice(translated, language)
    except RuntimeError as error:
        log.warning("Voice generation failed: %s", error)
        if "not configured" in str(error).lower():
            return _error("VOICE_UNAVAILABLE", "Voice reports are not configured on this server.", 503)
        return _error("VOICE_FAILED", "The voice service could not generate audio right now.", 502)
    return jsonify({"audio": audio, "translatedText": translated, "language": language})


@app.get("/meta")
def meta():
    return jsonify({
        "soilClasses": [str(c) for c in CLASS_NAMES],
        "cropClasses": [str(c) for c in crop_model.classes_],
        "fertilizerClasses": [str(c) for c in fert.target_encoder.classes_],
        "categoricalOptions": {
            "soilType": [str(c) for c in fert.ordinal_encoder.categories_[0]],
            "cropType": [str(c) for c in fert.ordinal_encoder.categories_[1]],
            "growthStage": [str(c) for c in fert.ordinal_encoder.categories_[2]],
            "season": [str(c) for c in fert.ordinal_encoder.categories_[3]],
            "irrigationType": [str(c) for c in fert.ordinal_encoder.categories_[4]],
            "previousCrop": [str(c) for c in fert.ordinal_encoder.categories_[5]],
            "region": [str(c) for c in fert.ordinal_encoder.categories_[6]],
        },
        "voiceLanguages": sorted(SUPPORTED_LANGUAGES),
        "plantDiseaseAvailable": plant_disease.is_available(),
    })


if __name__ == "__main__":
    host = os.environ.get("ML_SERVICE_HOST", "127.0.0.1")
    port = int(os.environ.get("ML_SERVICE_PORT", "5055"))
    log.info("Starting ML sidecar on http://%s:%s (device=%s, cache=%s)", host, port, device, CACHE_ROOT)
    app.run(host=host, port=port, debug=False, threaded=True, use_reloader=False)
