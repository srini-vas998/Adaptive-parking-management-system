import matplotlib.pyplot as plt
import cv2
import json
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
IMAGE_PATH = os.path.join(BASE_DIR, "..", "reference_frame.jpg")
OUT_FILE = os.path.join(BASE_DIR, "..", "slot_polygons.json")

img = cv2.imread(IMAGE_PATH)
if img is None:
    raise RuntimeError("reference_frame.jpg not found")

# Convert BGR → RGB for matplotlib
img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

slots = []

print("INSTRUCTIONS:")
print("- Click 4 corners of ONE parking slot")
print("- Press ENTER to finish that slot")
print("- Repeat for next slot")
print("- Close window or press 'q' when done")

plt.figure(figsize=(12, 7))
plt.imshow(img_rgb)
plt.title("Click 4 points → ENTER (close window to finish)")
plt.axis("off")

while True:
    pts = plt.ginput(4, timeout=-1)  # wait for 4 clicks
    if len(pts) < 4:
        break

    slot = [(int(x), int(y)) for x, y in pts]
    slots.append(slot)

    xs = [p[0] for p in slot] + [slot[0][0]]
    ys = [p[1] for p in slot] + [slot[0][1]]
    plt.plot(xs, ys, "g-")
    plt.draw()

plt.close()

with open(OUT_FILE, "w") as f:
    json.dump(slots, f, indent=4)

print(f"✅ Saved {len(slots)} slots to slot_polygons.json")
