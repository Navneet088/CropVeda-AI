import os
import uuid
import numpy as np
import torch
from PIL import Image
from pytorch_grad_cam import GradCAM
from pytorch_grad_cam.utils.image import show_cam_on_image
from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget
from backend.inference.image_safety import load_rgb_image
from backend.inference.soil_model import model, transform, CLASS_NAMES, device

BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
EXPLANATION_DIR = os.path.join(BASE_DIR, "uploads", "explanations")

target_layers = [model.layer4[-1]]

def generate_gradcam(image_path, output_dir=None):
    image = load_rgb_image(image_path)
    original_image = np.array(image.resize((224, 224))).astype(np.float32) / 255.0
    input_tensor = transform(image).unsqueeze(0).to(device)

    model.eval()

    with torch.no_grad():
        output = model(input_tensor)
        probabilities = torch.softmax(output, dim=1)[0]
        class_id = torch.argmax(probabilities).item()
        confidence = probabilities[class_id].item()

    cam = GradCAM(model=model, target_layers=target_layers)
    targets = [ClassifierOutputTarget(class_id)]
    grayscale_cam = cam(input_tensor=input_tensor, targets=targets)[0]

    visualization = show_cam_on_image(original_image, grayscale_cam, use_rgb=True)

    filename = f"gradcam_{uuid.uuid4().hex}.jpg"
    target_dir = output_dir or EXPLANATION_DIR
    os.makedirs(target_dir, exist_ok=True)
    output_path = os.path.join(target_dir, filename)
    Image.fromarray(visualization).save(output_path)

    return {
        "class_id": class_id,
        "class_name": CLASS_NAMES[class_id],
        "confidence": round(confidence, 4),
        "explanation_image": output_path,
        "explanation_filename": filename
    }