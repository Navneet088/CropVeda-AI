import os
import pickle

MODEL_PATH = os.path.abspath(
    os.path.join(
        os.path.dirname(__file__),
        "../../models/crop_recommendation_model.pkl"
    )
)

with open(MODEL_PATH, "rb") as file:
    crop_model = pickle.load(file)

print("Crop Recommendation Model Loaded Successfully")

def predict_crop(features):
    prediction = crop_model.predict([features])
    return prediction[0]