import os
import pickle

from backend.inference.model_integrity import verify_model_file

MODEL_PATH = os.path.abspath(
    os.path.join(
        os.path.dirname(__file__),
        "../../models/crop_recommendation_model.pkl"
    )
)

# The checksum manifest pins this pickle before it is deserialised.
with open(verify_model_file(MODEL_PATH), "rb") as file:
    crop_model = pickle.load(file)

print("Crop Recommendation Model Loaded Successfully")

def predict_crop(features):
    prediction = crop_model.predict([features])
    return prediction[0]
