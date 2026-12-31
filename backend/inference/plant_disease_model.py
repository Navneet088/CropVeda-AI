"""Plant disease leaf classifier trained in ``plant-disease/plant_disease.ipynb``.

Architecture: ``tf_efficientnet_b2.ns_jft_in1k`` (timm) with 76 output classes
(18 crops, healthy and diseased leaves). Validation transform from the notebook:
Resize((260, 260)), ImageNet normalization. The model is loaded lazily on the
first request so the sidecar can still serve soil/crop/fertilizer if the
optional ``timm`` package or weights are missing.
"""

from __future__ import annotations

import importlib.util
import json
import threading
from pathlib import Path

import torch
from torchvision import transforms

from backend.inference.image_safety import load_rgb_image
from backend.inference.model_integrity import verify_model_file

PROJECT_ROOT = Path(__file__).resolve().parents[2]
MODEL_DIR = PROJECT_ROOT / "plant-disease"
MODEL_PATH = MODEL_DIR / "best_indian_crop_disease_effnetb2.pth"
LABELS_PATH = MODEL_DIR / "class_labels.json"
ARCHITECTURE = "tf_efficientnet_b2.ns_jft_in1k"
IMAGE_SIZE = 260
TOP_K = 5

_DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
_LOAD_LOCK = threading.Lock()
_INFER_LOCK = threading.Lock()
_STATE: dict | None = None


class PlantDiseaseModelUnavailable(RuntimeError):
    """Raised when the leaf model files or the ``timm`` package cannot be used."""


def _load_labels() -> list[str]:
    if not LABELS_PATH.is_file():
        raise PlantDiseaseModelUnavailable("Plant disease class labels are missing.")
    try:
        raw = json.loads(LABELS_PATH.read_text(encoding="utf-8"))
        labels = [raw[str(index)] for index in range(len(raw))]
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise PlantDiseaseModelUnavailable("Plant disease class labels could not be read.") from error
    if not labels or not all(isinstance(label, str) and label for label in labels):
        raise PlantDiseaseModelUnavailable("Plant disease class labels are invalid.")
    try:
        verify_model_file(LABELS_PATH)
    except RuntimeError as error:
        raise PlantDiseaseModelUnavailable("Plant disease class labels failed the integrity check.") from error
    return labels


def is_available() -> bool:
    """Cheap readiness check used by /health without loading the weights."""
    return (
        MODEL_PATH.is_file()
        and LABELS_PATH.is_file()
        and importlib.util.find_spec("timm") is not None
    )


def class_names() -> list[str]:
    return _load_labels()


def _load_state() -> dict:
    global _STATE
    if _STATE is not None:
        return _STATE
    with _LOAD_LOCK:
        if _STATE is not None:
            return _STATE
        if not MODEL_PATH.is_file():
            raise PlantDiseaseModelUnavailable("Plant disease model weights are missing.")
        try:
            import timm
        except Exception as error:  # pragma: no cover - depends on the environment
            raise PlantDiseaseModelUnavailable("The timm package is not installed.") from error

        labels = _load_labels()
        try:
            model = timm.create_model(
                ARCHITECTURE,
                pretrained=False,
                num_classes=len(labels),
                drop_rate=0.3,
            )
            state_dict = torch.load(
                verify_model_file(MODEL_PATH),
                map_location="cpu",
                weights_only=True,
            )
            model.load_state_dict(state_dict, strict=True)
            model.to(_DEVICE)
            model.eval()
        except Exception as error:
            raise PlantDiseaseModelUnavailable("Plant disease model could not be loaded.") from error

        transform = transforms.Compose([
            transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        ])
        _STATE = {"model": model, "labels": labels, "transform": transform}
        return _STATE


def predict_plant_disease_image(image_path: str) -> dict:
    """Return the top-5 class probabilities for one leaf image."""
    path = Path(image_path)
    if not path.is_file():
        raise FileNotFoundError(f"Leaf image not found: {image_path}")
    state = _load_state()
    rgb = load_rgb_image(path)
    tensor = state["transform"](rgb).unsqueeze(0).to(_DEVICE)

    with _INFER_LOCK, torch.inference_mode():
        logits = state["model"](tensor)
        probabilities = torch.softmax(logits, dim=1)[0].float().cpu().tolist()

    labels = state["labels"]
    ranked = sorted(range(len(labels)), key=lambda index: probabilities[index], reverse=True)
    top_index = ranked[0]
    predictions = [
        {"label": labels[index], "probability": round(float(probabilities[index]), 6)}
        for index in ranked[:TOP_K]
    ]
    return {
        "label": labels[top_index],
        "classId": int(top_index),
        "confidence": round(float(probabilities[top_index]), 6),
        "predictions": predictions,
        "classCount": len(labels),
    }
