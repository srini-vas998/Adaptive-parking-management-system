"""
Re-seeds the DB with slots from slots_parking_video_fixed3.json (16 slots)
so the website matches the dynamic fixed3 video.
Run once: python reseed_slots.py
"""
import json, requests

BACKEND_URL = "http://localhost:8000"
LOT_ID      = "1950cfa7-a98b-4145-a3d2-f6a05a634e73"
ADMIN_EMAIL = "admin@parking.com"
ADMIN_PASS  = "admin123"
SLOT_JSON   = "slots_parking_video_fixed3.json"

# 1. Login as admin to get token
r = requests.post(f"{BACKEND_URL}/api/auth/login",
                  json={"email": ADMIN_EMAIL, "password": ADMIN_PASS})
r.raise_for_status()
token = r.json()["data"]["access_token"]
print(f"✅ Logged in — token obtained")

headers = {"Authorization": f"Bearer {token}"}

# 2. Load slot coordinates from JSON
with open(SLOT_JSON) as f:
    raw = json.load(f)

slots = []
for i, s in enumerate(raw):
    # Format: list of 4 [x, y] corner points
    if isinstance(s, list) and len(s) >= 4:
        pts = s
        slots.append({
            "slot_number": i + 1,
            "x1": float(pts[0][0]), "y1": float(pts[0][1]),
            "x2": float(pts[1][0]), "y2": float(pts[1][1]),
            "x3": float(pts[2][0]), "y3": float(pts[2][1]),
            "x4": float(pts[3][0]), "y4": float(pts[3][1]),
        })
    elif isinstance(s, dict):
        pts = s.get("points", s.get("corners", []))
        if len(pts) >= 4:
            slots.append({
                "slot_number": i + 1,
                "x1": float(pts[0][0]), "y1": float(pts[0][1]),
                "x2": float(pts[1][0]), "y2": float(pts[1][1]),
                "x3": float(pts[2][0]), "y3": float(pts[2][1]),
                "x4": float(pts[3][0]), "y4": float(pts[3][1]),
            })
        else:
            slots.append({
                "slot_number": i + 1,
                "x1": float(s.get("x1", 0)), "y1": float(s.get("y1", 0)),
                "x2": float(s.get("x2", 0)), "y2": float(s.get("y2", 0)),
                "x3": float(s.get("x3", 0)), "y3": float(s.get("y3", 0)),
                "x4": float(s.get("x4", 0)), "y4": float(s.get("y4", 0)),
            })

print(f"📂 Loaded {len(slots)} slots from {SLOT_JSON}")

# 3. Bulk-create (replaces all existing slots for this lot)
r2 = requests.post(
    f"{BACKEND_URL}/api/lots/{LOT_ID}/slots/bulk",
    json={"slots": slots},
    headers=headers
)
r2.raise_for_status()
print(f"✅ DB re-seeded with {len(slots)} slots!")
print("👉 Now run:  python main.py   (config already set to fixed3.mp4)")
