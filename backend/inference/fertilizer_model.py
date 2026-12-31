import os
import joblib
import numpy as np
import xgboost as xgb

from backend.inference.model_integrity import verify_model_file


BASE_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "../..")
)

MODEL_DIR = os.path.join(BASE_DIR, "models")


XGB_MODEL_PATH = os.path.join(
    MODEL_DIR,
    "fertilizer_xgb_model.json"
)

XGB_PKL_PATH = os.path.join(
    MODEL_DIR,
    "fertilizer_xgb_model.pkl"
)

ORDINAL_ENCODER_PATH = os.path.join(
    MODEL_DIR,
    "ordinal_encoder.pkl"
)

TARGET_ENCODER_PATH = os.path.join(
    MODEL_DIR,
    "target_encoder.pkl"
)


if os.path.exists(XGB_MODEL_PATH):

    fertilizer_model = xgb.XGBClassifier()

    fertilizer_model.load_model(
        verify_model_file(XGB_MODEL_PATH)
    )

    print("XGBoost JSON Model Loaded")

elif os.path.exists(XGB_PKL_PATH):

    fertilizer_model = joblib.load(
        verify_model_file(XGB_PKL_PATH)
    )

    print("XGBoost PKL Model Loaded")

else:

    raise FileNotFoundError(
        "No fertilizer XGBoost model found in models folder."
    )


ordinal_encoder = joblib.load(
    verify_model_file(ORDINAL_ENCODER_PATH)
)

target_encoder = joblib.load(
    verify_model_file(TARGET_ENCODER_PATH)
)


print("=" * 50)
print("XGBoost Fertilizer Model Loaded")
print("Ordinal Encoder Loaded")
print("Target Encoder Loaded")
print("=" * 50)

print("Model Type:", type(fertilizer_model))
print(
    "Categorical Features:",
    ordinal_encoder.n_features_in_
)
print(
    "Model Features:",
    fertilizer_model.n_features_in_
)
print(
    "Classes:",
    target_encoder.classes_
)
print(
    "Model Directory:",
    MODEL_DIR
)


CATEGORICAL_INDEXES = [
    0,
    11,
    12,
    13,
    14,
    15,
    16
]

NUMERICAL_INDEXES = [
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
    10,
    17,
    18
]


def predict_fertilizer(features):

    if not isinstance(features, (list, tuple)):
        raise ValueError(
            "Fertilizer features must be a list or tuple."
        )

    if len(features) != 19:
        raise ValueError(
            f"Expected 19 fertilizer features, "
            f"got {len(features)}"
        )

    categorical_features = [[
        features[i]
        for i in CATEGORICAL_INDEXES
    ]]

    numerical_features = [[
        features[i]
        for i in NUMERICAL_INDEXES
    ]]

    encoded_categorical = ordinal_encoder.transform(
        categorical_features
    )

    numerical_features = np.asarray(
        numerical_features,
        dtype=float
    )

    final_features = np.hstack([
        encoded_categorical,
        numerical_features
    ])

    if final_features.shape[1] != 19:
        raise ValueError(
            f"Final feature count mismatch: "
            f"{final_features.shape[1]}"
        )

    print(
        "\nFertilizer Input Shape:",
        final_features.shape
    )

    prediction = fertilizer_model.predict(
        final_features
    )

    probabilities = fertilizer_model.predict_proba(
        final_features
    )[0]

    fertilizer_name = target_encoder.inverse_transform(
        prediction.astype(int)
    )[0]

    print("\nFertilizer Probabilities:")

    for cls, probability in zip(
        target_encoder.classes_,
        probabilities
    ):
        print(
            f"{cls:20s}: {probability:.4f}"
        )

    print(
        "\nPrediction:",
        fertilizer_name
    )

    return fertilizer_name