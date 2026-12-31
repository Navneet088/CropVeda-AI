import os
import uuid
import numpy as np
import shap
import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
from backend.inference.fertilizer_model import fertilizer_model, ordinal_encoder, target_encoder

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SHAP_DIR = os.path.join(BASE_DIR, "uploads", "explanations")

FEATURE_NAMES = [
    "Soil Type",
    "Soil pH",
    "Soil Moisture",
    "Organic Carbon",
    "Electrical Conductivity",
    "Nitrogen Level",
    "Phosphorus Level",
    "Potassium Level",
    "Temperature",
    "Humidity",
    "Rainfall",
    "Crop Type",
    "Crop Growth Stage",
    "Season",
    "Irrigation Type",
    "Previous Crop",
    "Region",
    "Fertilizer Used Last Season",
    "Yield Last Season"
]

CATEGORICAL_INDEXES = [0, 11, 12, 13, 14, 15, 16]
NUMERICAL_INDEXES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 18]

def generate_shap_explanation(features, output_dir=None):
    if not isinstance(features, (list, tuple)) or len(features) != 19:
        raise ValueError("Expected exactly 19 fertilizer features")

    categorical = [[features[i] for i in CATEGORICAL_INDEXES]]
    numerical = [[features[i] for i in NUMERICAL_INDEXES]]

    encoded_categorical = ordinal_encoder.transform(categorical)
    numerical = np.asarray(numerical, dtype=float)
    final_features = np.hstack([encoded_categorical, numerical])

    prediction = fertilizer_model.predict(final_features)
    probabilities = fertilizer_model.predict_proba(final_features)[0]
    class_id = int(prediction[0])

    fertilizer_name = target_encoder.inverse_transform(prediction.astype(int))[0]

    explainer = shap.TreeExplainer(fertilizer_model)
    shap_values = explainer.shap_values(final_features)

    if isinstance(shap_values, list):
        values = np.asarray(shap_values[class_id])[0]
    else:
        values = np.asarray(shap_values)
        if values.ndim == 3:
            values = values[0, :, class_id]
        else:
            values = values[0]

    importance = np.abs(values)
    ranking = np.argsort(importance)[::-1][:10]

    plt.figure(figsize=(10, 6))
    plt.barh(
        [FEATURE_NAMES[i] for i in ranking[::-1]],
        values[ranking[::-1]]
    )
    plt.xlabel("SHAP Value")
    plt.title(f"Fertilizer Explanation: {fertilizer_name}")
    plt.tight_layout()

    filename = f"shap_{uuid.uuid4().hex}.png"
    target_dir = output_dir or SHAP_DIR
    os.makedirs(target_dir, exist_ok=True)
    output_path = os.path.join(target_dir, filename)
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    plt.close()

    top_features = [
        {
            "feature": FEATURE_NAMES[i],
            "shap_value": round(float(values[i]), 6)
        }
        for i in ranking
    ]

    return {
        "fertilizer": str(fertilizer_name),
        "confidence": round(float(probabilities[class_id]), 4),
        "shap_image": f"/uploads/explanations/{filename}",
        "shap_filename": filename,
        "top_features": top_features
    }