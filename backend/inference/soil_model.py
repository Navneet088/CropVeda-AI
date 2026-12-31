import os
import torch
import torch.nn as nn
from torchvision.models import resnet18
from torchvision import transforms

from backend.inference.image_safety import load_rgb_image
from backend.inference.model_integrity import verify_model_file

MODEL_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../models/best_soil_resnet18.pth"))

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

CLASS_NAMES = ["Black Soil", "Cinder Soil", "Laterite Soil", "Peat Soil", "Yellow Soil"]

NUM_CLASSES = len(CLASS_NAMES)

model = resnet18(weights=None)
model.fc = nn.Linear(model.fc.in_features, NUM_CLASSES)

checkpoint = torch.load(
    verify_model_file(MODEL_PATH),
    map_location=device,
    weights_only=True,
)

if "model_state_dict" in checkpoint:
    state_dict = checkpoint["model_state_dict"]
    CLASS_NAMES = checkpoint["class_names"]
else:
    state_dict = checkpoint
    CLASS_NAMES = ["Black Soil", "Cinder Soil", "Laterite Soil", "Peat Soil", "Yellow Soil"]

NUM_CLASSES = len(CLASS_NAMES)

model = resnet18(weights=None)
model.fc = nn.Linear(model.fc.in_features, NUM_CLASSES)

state_dict = {key.replace("module.", "", 1): value for key, value in state_dict.items()}

model.load_state_dict(state_dict)
model = model.to(device)
model.eval()

transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])
])

def predict_soil_image(image_path):
    image = load_rgb_image(image_path)
    image_tensor = transform(image).unsqueeze(0).to(device)

    with torch.no_grad():
        probabilities = torch.softmax(model(image_tensor), dim=1)[0]
        class_id = torch.argmax(probabilities).item()
        confidence = probabilities[class_id].item()

    return {"class_id": class_id, "class_name": CLASS_NAMES[class_id], "confidence": round(confidence, 4)}