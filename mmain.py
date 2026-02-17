import cv2
import json
import numpy as np
from ultralytics import YOLO
from collections import defaultdict
import time
import sys

# Add color output
class Colors:
    GREEN = '\033[92m'
    RED = '\033[91m'
    BLUE = '\033[94m'
    YELLOW = '\033[93m'
    WHITE = '\033[97m'
    RESET = '\033[0m'
    BOLD = '\033[1m'

# ============================================
# PARKING DETECTION MODEL - LIVE OUTPUT
# ============================================

print(f"\n{Colors.BOLD}{Colors.BLUE}{'='*60}{Colors.RESET}")
print(f"{Colors.BOLD}{Colors.BLUE}PARKING SLOT DETECTION MODEL{Colors.RESET}")
print(f"{Colors.BOLD}{Colors.BLUE}{'='*60}{Colors.RESET}\n")

# ------------ PATHS ----------------
VIDEO_PATH = r"C:\Users\SADI SRINIVAS\Downloads\APMS\data\parking_video_fixed.mp4"
REF_IMAGE = "reference_frame.jpg"
SLOT_FILE = "slot_polygons.json"

# ---------------- LOAD REFERENCE ----------------
ref = cv2.imread(REF_IMAGE)
if ref is None:
    raise RuntimeError("reference_frame.jpg not found")

H, W = ref.shape[:2]
print(f"🎯 Output frame locked to = {W}x{H}")

# ---------------- LOAD SLOTS ----------------
with open(SLOT_FILE, "r") as f:
    slots = json.load(f)

# ---------------- LOAD YOLO ----------------
model = YOLO("yolov8s.pt")

VEHICLE_CLASSES = [2, 3, 5, 7]  # car, motorcycle, bus, truck

# ---------------- TEMPORAL MEMORY ----------------
slot_history = defaultdict(list)

# ---------------- BOX vs POLYGON ----------------
def box_intersects_polygon(box, polygon, thresh=0.15):
    bx1, by1, bx2, by2 = box
    box_pts = np.array(
        [(bx1, by1), (bx2, by1), (bx2, by2), (bx1, by2)],
        dtype=np.float32
    )
    poly_pts = np.array(polygon, dtype=np.float32)

    inter_area, _ = cv2.intersectConvexConvex(box_pts, poly_pts)
    poly_area = cv2.contourArea(poly_pts)

    if poly_area == 0:
        return False

    return (inter_area / poly_area) > thresh

# ---------------- EDGE-BASED VISUAL CHECK ----------------
def slot_has_visual_object(frame, polygon):
    mask = np.zeros(frame.shape[:2], dtype=np.uint8)
    poly = np.array(polygon, dtype=np.int32)
    cv2.fillPoly(mask, [poly], 255)

    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    gray = cv2.GaussianBlur(gray, (5, 5), 0)

    edges = cv2.Canny(gray, 50, 150)
    slot_edges = edges[mask == 255]

    if slot_edges.size == 0:
        return False

    edge_density = np.sum(slot_edges > 0) / slot_edges.size

    # LOWER + UPPER bound (noise-safe)
    return 0.08 < edge_density < 0.35

# ---------------- VIDEO ----------------
cap = cv2.VideoCapture(VIDEO_PATH)
if not cap.isOpened():
    raise RuntimeError("Cannot open video")

while True:
    ret, frame = cap.read()
    if not ret:
        break

    frame = cv2.resize(frame, (W, H))

    # ---------------- YOLO DETECTION ----------------
    results = model(
        frame,
        imgsz=1280,
        conf=0.15,
        iou=0.5,
        verbose=False
    )

    detected_boxes = []

    for r in results:
        for b in r.boxes:
            cls = int(b.cls[0])
            if cls in VEHICLE_CLASSES:
                x1, y1, x2, y2 = map(int, b.xyxy[0])
                detected_boxes.append((x1, y1, x2, y2))
                cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 0, 0), 2)

    # ---------------- SLOT OCCUPANCY ----------------
    occupied_count = 0

    for slot in slots:
        pts = [(int(x), int(y)) for x, y in slot]
        pts_np = np.array(pts, dtype=np.int32).reshape((-1, 1, 2))
        slot_id = str(pts)

        occupied = False

        # 1️⃣ YOLO overlap
        for box in detected_boxes:
            if box_intersects_polygon(box, pts):
                occupied = True
                break

        # 2️⃣ Edge-based fallback
        if not occupied:
            if slot_has_visual_object(frame, pts):
                occupied = True

        # ---------------- TEMPORAL CONFIDENCE ----------------
        slot_history[slot_id].append(1 if occupied else 0)
        if len(slot_history[slot_id]) > 5:
            slot_history[slot_id].pop(0)

        confidence = sum(slot_history[slot_id]) / len(slot_history[slot_id])
        confidence_percent = int(confidence * 100)

        final_state = confidence >= 0.6

        if final_state:
            color = (0, 0, 255)   # OCCUPIED
            occupied_count += 1
        else:
            color = (0, 255, 0)   # EMPTY

        # draw slot
        cv2.polylines(frame, [pts_np], True, color, 2)

        # draw confidence %
        cx = int(np.mean([p[0] for p in pts]))
        cy = int(np.mean([p[1] for p in pts]))
        cv2.putText(
            frame,
            f"{confidence_percent}%",
            (cx - 18, cy + 6),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.45,
            (255, 255, 255),
            1
        )

    # ---------------- STATUS PANEL ----------------
    total_slots = len(slots)
    empty_slots = total_slots - occupied_count
    occupancy = (occupied_count / total_slots) * 100 if total_slots else 0
    system_confidence = int((occupied_count / total_slots) * 100) if total_slots else 0

    # ============ CONSOLE OUTPUT ============
    frame_number = int(cap.get(cv2.CAP_PROP_POS_FRAMES))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    
    # Print status every 30 frames
    if frame_number % 30 == 0:
        print(f"{Colors.BOLD}{Colors.WHITE}Frame: {frame_number}/{total_frames}{Colors.RESET}")
        print(f"  {Colors.BOLD}Total Slots:{Colors.RESET} {total_slots}")
        print(f"  {Colors.GREEN}{Colors.BOLD}Empty:{Colors.RESET} {empty_slots}")
        print(f"  {Colors.RED}{Colors.BOLD}Occupied:{Colors.RESET} {occupied_count}")
        print(f"  {Colors.YELLOW}{Colors.BOLD}Occupancy Rate:{Colors.RESET} {occupancy:.1f}%")
        print(f"  {Colors.BLUE}{Colors.BOLD}Detection Confidence:{Colors.RESET} {system_confidence}%")
        print(f"{Colors.WHITE}{'-'*50}{Colors.RESET}\n")
    
    # ====== END CONSOLE OUTPUT ======

    panel = np.zeros((120, 360, 3), dtype=np.uint8)

    cv2.putText(panel, f"Total Slots: {total_slots}", (10, 30),
                cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    cv2.putText(panel, f"Occupied: {occupied_count}", (10, 60),
                cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
    cv2.putText(panel, f"Empty: {empty_slots}", (10, 90),
                cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
    cv2.putText(panel, f"Detection Confidence: {system_confidence}%",
                (180, 90),
                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)

    frame[0:120, 0:360] = panel

    cv2.imshow("Smart Parking Management System", frame)

    if cv2.waitKey(1) & 0xFF == 27:
        break

cap.release()
cv2.destroyAllWindows()

# Print final summary
print(f"\n{Colors.BOLD}{Colors.BLUE}{'='*60}{Colors.RESET}")
print(f"{Colors.BOLD}{Colors.BLUE}DETECTION COMPLETE{Colors.RESET}")
print(f"{Colors.BOLD}{Colors.BLUE}{'='*60}{Colors.RESET}\n")
print(f"{Colors.BOLD}{Colors.WHITE}Final Summary:{Colors.RESET}")
print(f"  {Colors.BOLD}Total Slots:{Colors.RESET} {total_slots}")
print(f"  {Colors.GREEN}{Colors.BOLD}Empty/Vacant:{Colors.RESET} {empty_slots}")
print(f"  {Colors.RED}{Colors.BOLD}Occupied/Taken:{Colors.RESET} {occupied_count}")
print(f"  {Colors.YELLOW}{Colors.BOLD}Occupancy Rate:{Colors.RESET} {occupancy:.1f}%")
print(f"  {Colors.BLUE}{Colors.BOLD}Detection Confidence:{Colors.RESET} {system_confidence}%")
print(f"{Colors.BOLD}{Colors.BLUE}{'='*60}{Colors.RESET}\n")
