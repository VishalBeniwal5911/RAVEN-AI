
from pathlib import Path
from io import BytesIO
import base64

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageDraw, ImageFont, UnidentifiedImageError
from ultralytics import YOLO


# ==================================================
# PROJECT PATHS AND MODEL LOADING
# ==================================================

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"

POTHOLE_MODEL_PATH = MODELS_DIR / "best.pt"
TRAFFIC_MODEL_PATH = MODELS_DIR / "traffic_best.pt"

if not POTHOLE_MODEL_PATH.exists():
    raise FileNotFoundError(
        f"Pothole model not found: {POTHOLE_MODEL_PATH}"
    )

if not TRAFFIC_MODEL_PATH.exists():
    raise FileNotFoundError(
        f"Traffic model not found: {TRAFFIC_MODEL_PATH}"
    )

pothole_model = YOLO(str(POTHOLE_MODEL_PATH))
traffic_model = YOLO(str(TRAFFIC_MODEL_PATH))


# ==================================================
# FASTAPI APPLICATION
# ==================================================

app = FastAPI(
    title="RAVEN-AI Detection Service",
    description="AI-powered road hazard and traffic violation detection",
    version="2.3.0"
)


# ==================================================
# CORS CONFIGURATION
# ==================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:8080",
        "http://127.0.0.1:8080"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


# ==================================================
# COMMON IMAGE VALIDATION
# ==================================================

async def read_uploaded_image(file: UploadFile):

    allowed_types = {
        "image/jpeg",
        "image/png",
        "image/webp"
    }

    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=415,
            detail="Upload a JPEG, PNG, or WebP image."
        )

    try:
        contents = await file.read()

        if len(contents) > 10 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail="Image must be 10 MB or smaller."
            )

        image = Image.open(
            BytesIO(contents)
        ).convert("RGB")

        return image

    except (UnidentifiedImageError, OSError):
        raise HTTPException(
            status_code=400,
            detail="Invalid image file."
        )

    finally:
        await file.close()


# ==================================================
# CALCULATE BOX OVERLAP
# ==================================================

def calculate_overlap(box1, box2):

    a = box1["bbox"]
    b = box2["bbox"]

    intersection_x1 = max(a["x1"], b["x1"])
    intersection_y1 = max(a["y1"], b["y1"])

    intersection_x2 = min(a["x2"], b["x2"])
    intersection_y2 = min(a["y2"], b["y2"])

    intersection_width = max(
        0,
        intersection_x2 - intersection_x1
    )

    intersection_height = max(
        0,
        intersection_y2 - intersection_y1
    )

    intersection_area = (
        intersection_width * intersection_height
    )

    area_a = (
        max(0, a["x2"] - a["x1"])
        * max(0, a["y2"] - a["y1"])
    )

    area_b = (
        max(0, b["x2"] - b["x1"])
        * max(0, b["y2"] - b["y1"])
    )

    union_area = area_a + area_b - intersection_area

    iou = (
        intersection_area / union_area
        if union_area > 0 else 0
    )

    smaller_area = min(area_a, area_b)

    overlap_ratio = (
        intersection_area / smaller_area
        if smaller_area > 0 else 0
    )

    return iou, overlap_ratio


# ==================================================
# REMOVE DUPLICATE POTHOLE DETECTIONS
# ==================================================

def remove_duplicate_detections(
    detections,
    iou_threshold=0.70,
    overlap_threshold=0.85
):

    sorted_detections = sorted(
        detections,
        key=lambda item: item["confidence"],
        reverse=True
    )

    filtered_detections = []

    for candidate in sorted_detections:

        is_duplicate = False

        for accepted in filtered_detections:

            iou, overlap_ratio = calculate_overlap(
                candidate,
                accepted
            )

            if (
                iou >= iou_threshold
                or overlap_ratio >= overlap_threshold
            ):
                is_duplicate = True
                break

        if not is_duplicate:
            filtered_detections.append(candidate)

    return filtered_detections


# ==================================================
# REMOVE DUPLICATE RIDER DETECTIONS
# ==================================================

def remove_duplicate_riders(
    detections,
    iou_threshold=0.70,
    overlap_threshold=0.85
):

    riders = [
        detection for detection in detections
        if detection["class"] == "Rider"
    ]

    other_detections = [
        detection for detection in detections
        if detection["class"] != "Rider"
    ]

    filtered_riders = []

    riders.sort(
        key=lambda item: item["confidence"],
        reverse=True
    )

    for candidate in riders:

        is_duplicate = False

        for accepted in filtered_riders:

            iou, overlap_ratio = calculate_overlap(
                candidate,
                accepted
            )

            if (
                iou >= iou_threshold
                or overlap_ratio >= overlap_threshold
            ):
                is_duplicate = True
                break

        if not is_duplicate:
            filtered_riders.append(candidate)

    return other_detections + filtered_riders


# ==================================================
# ENCODE IMAGE AS BASE64
# ==================================================

def encode_image(image):

    buffer = BytesIO()

    image.save(
        buffer,
        format="JPEG",
        quality=85
    )

    encoded = base64.b64encode(
        buffer.getvalue()
    ).decode("utf-8")

    return f"data:image/jpeg;base64,{encoded}"


# ==================================================
# DRAW FILTERED POTHOLE DETECTIONS
# ==================================================

def encode_filtered_pothole_image(image, detections):

    annotated_image = image.copy()
    draw = ImageDraw.Draw(annotated_image)

    try:
        font = ImageFont.truetype("arial.ttf", 18)
    except OSError:
        font = ImageFont.load_default()

    for detection in detections:

        box = detection["bbox"]

        x1 = int(box["x1"])
        y1 = int(box["y1"])
        x2 = int(box["x2"])
        y2 = int(box["y2"])

        label = f"Pothole {detection['confidence']:.2f}"

        draw.rectangle(
            [x1, y1, x2, y2],
            outline=(255, 40, 40),
            width=3
        )

        label_y = max(0, y1 - 23)

        text_bbox = draw.textbbox(
            (x1, label_y),
            label,
            font=font
        )

        draw.rectangle(
            text_bbox,
            fill=(255, 40, 40)
        )

        draw.text(
            (x1, label_y),
            label,
            fill="white",
            font=font
        )

    return encode_image(annotated_image)


# ==================================================
# DRAW FILTERED TRAFFIC DETECTIONS
# ==================================================

def encode_filtered_traffic_image(image, detections):

    annotated_image = image.copy()
    draw = ImageDraw.Draw(annotated_image)

    try:
        font = ImageFont.truetype("arial.ttf", 18)
    except OSError:
        font = ImageFont.load_default()

    colors = {
        "Bike": (0, 80, 255),
        "Rider": (0, 200, 150),
        "Helmet_On": (0, 180, 0),
        "No_helmet": (255, 40, 40),
        "Trippling": (255, 140, 0)
    }

    for detection in detections:

        box = detection["bbox"]

        x1 = int(box["x1"])
        y1 = int(box["y1"])
        x2 = int(box["x2"])
        y2 = int(box["y2"])

        class_name = detection["class"]
        confidence = detection["confidence"]

        color = colors.get(
            class_name,
            (255, 255, 0)
        )

        label = f"{class_name} {confidence:.2f}"

        draw.rectangle(
            [x1, y1, x2, y2],
            outline=color,
            width=3
        )

        label_y = max(0, y1 - 23)

        text_bbox = draw.textbbox(
            (x1, label_y),
            label,
            font=font
        )

        draw.rectangle(
            text_bbox,
            fill=color
        )

        draw.text(
            (x1, label_y),
            label,
            fill="white",
            font=font
        )

    return encode_image(annotated_image)


# ==================================================
# HOME ENDPOINT
# ==================================================

@app.get("/")
def home():

    return {
        "message": "Welcome to RAVEN-AI Detection Service"
    }


# ==================================================
# HEALTH ENDPOINT
# ==================================================

@app.get("/health")
def health():

    return {
        "status": "ok",
        "service": "raven-ai-detection",
        "models": {
            "pothole": True,
            "traffic": True
        }
    }


# ==================================================
# POTHOLE DETECTION
# POST /detect
# ==================================================

@app.post("/detect")
async def detect_potholes(file: UploadFile = File(...)):

    image = await read_uploaded_image(file)

    results = pothole_model.predict(
        source=image,
        imgsz=640,
        conf=0.10,
        iou=0.60,
        verbose=False
    )

    result = results[0]

    detections = []

    for box in result.boxes:

        x1, y1, x2, y2 = box.xyxy[0].cpu().tolist()

        detections.append({
            "class": "pothole",
            "confidence": float(box.conf[0]),
            "bbox": {
                "x1": x1,
                "y1": y1,
                "x2": x2,
                "y2": y2
            }
        })

    original_count = len(detections)

    detections = remove_duplicate_detections(
        detections,
        iou_threshold=0.70,
        overlap_threshold=0.85
    )

    for detection in detections:

        detection["confidence"] = round(
            detection["confidence"], 4
        )

        detection["bbox"] = {
            key: round(value, 2)
            for key, value in detection["bbox"].items()
        }

    annotated_image = encode_filtered_pothole_image(
        image,
        detections
    )

    return {
        "image_width": image.width,
        "image_height": image.height,
        "original_detection_count": original_count,
        "detection_count": len(detections),
        "removed_duplicates": original_count - len(detections),
        "detections": detections,
        "annotated_image": annotated_image
    }


# ==================================================
# TRAFFIC VIOLATION DETECTION
# POST /detect/traffic
# ==================================================

@app.post("/detect/traffic")
async def detect_traffic_violations(file: UploadFile = File(...)):

    image = await read_uploaded_image(file)

    results = traffic_model.predict(
        source=image,
        imgsz=640,
        conf=0.25,
        iou=0.60,
        verbose=False
    )

    result = results[0]

    detections = []

    class_names = {
        0: "Bike",
        1: "Helmet_On",
        2: "No_helmet",
        3: "Rider",
        4: "Trippling"
    }

    violation_classes = {
        "No_helmet": "Helmet Violation",
        "Trippling": "Triple Riding"
    }

    # Extract all traffic detections.
    for box in result.boxes:

        class_id = int(box.cls[0])

        class_name = class_names.get(
            class_id,
            result.names.get(class_id, "Unknown")
        )

        confidence = float(box.conf[0])

        x1, y1, x2, y2 = box.xyxy[0].cpu().tolist()

        violation_type = violation_classes.get(
            class_name
        )

        detections.append({
            "class": class_name,
            "confidence": round(confidence, 4),
            "potential_violation": violation_type is not None,
            "violation_type": violation_type,
            "bbox": {
                "x1": round(x1, 2),
                "y1": round(y1, 2),
                "x2": round(x2, 2),
                "y2": round(y2, 2)
            }
        })

    original_detection_count = len(detections)

    # Remove duplicate Rider boxes only.
    detections = remove_duplicate_riders(
        detections,
        iou_threshold=0.70,
        overlap_threshold=0.85
    )

    # ----------------------------------------
    # Count bikes and riders
    # ----------------------------------------

    bike_count = sum(
        1 for detection in detections
        if detection["class"] == "Bike"
    )

    rider_count = sum(
        1 for detection in detections
        if detection["class"] == "Rider"
    )

    # ----------------------------------------
    # Helmet violation detection
    # ----------------------------------------

    helmet_violation = any(
        detection["class"] == "No_helmet"
        for detection in detections
    )

    # ----------------------------------------
    # Triple-riding detection
    # ----------------------------------------

    model_detected_triple = any(
        detection["class"] == "Trippling"
        for detection in detections
    )

    # Basic rule-based triple-riding inference.
    # This assumes the detected riders belong to
    # the same motorcycle.

    rule_detected_triple = (
        bike_count >= 1 and rider_count >= 3
    )

    triple_riding = (
        model_detected_triple or rule_detected_triple
    )

    # ----------------------------------------
    # Prepare violation categories
    # ----------------------------------------

    violations = []

    if helmet_violation:
        violations.append("Helmet Violation")

    if triple_riding:
        violations.append("Triple Riding")

    # ----------------------------------------
    # Count potential violation detections
    # ----------------------------------------

    violation_count = sum(
        1 for detection in detections
        if detection["potential_violation"]
    )

    # The model already counts Trippling detections.
    # Add one for rule-based inference only when the
    # model did not detect the Trippling class.

    potential_violation_count = (
        violation_count
        + (
            1
            if rule_detected_triple and not model_detected_triple
            else 0
        )
    )

    # ----------------------------------------
    # Generate annotated image
    # ----------------------------------------

    annotated_image = encode_filtered_traffic_image(
        image,
        detections
    )

    # ----------------------------------------
    # Final API response
    # ----------------------------------------

    return {
        "image_width": image.width,
        "image_height": image.height,

        "original_detection_count": original_detection_count,
        "detection_count": len(detections),

        "removed_duplicates": (
            original_detection_count - len(detections)
        ),

        "bike_count": bike_count,
        "rider_count": rider_count,

        "triple_riding": triple_riding,
        "helmet_violation": helmet_violation,

        "violations": violations,

        "potential_violation_count": potential_violation_count,

        "detections": detections,
        "annotated_image": annotated_image,

        "verification_required": True
    }
