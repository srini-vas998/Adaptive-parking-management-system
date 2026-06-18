"""
Admin-only endpoints:
  GET  /api/admin/available-videos   → list videos that have matching slot JSON
  GET  /api/admin/active-video       → current active video
  POST /api/admin/switch-video       → re-seed DB slots + write active_video.json
"""
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.database import get_db
from app.models import ParkingLot, Slot
from app.auth import get_admin_user
from app.models import User
from app.schemas import APIResponse

router = APIRouter(prefix="/api/admin", tags=["admin"])

# ── Paths ─────────────────────────────────────────────────────────────────────
# parking_backend/app/routers/admin.py  →  up 4 levels = APMS_v2/
_APMS_ROOT  = Path(__file__).resolve().parent.parent.parent.parent
PS_DIR      = _APMS_ROOT / "ParkingSystem"
DATA_DIR    = _APMS_ROOT / "data"
ACTIVE_JSON = PS_DIR / "active_video.json"


# ── Helpers ───────────────────────────────────────────────────────────────────
def _parse_slots(raw: list) -> list[dict]:
    """Parse any slot JSON format into a uniform list of dicts."""
    result = []
    for i, s in enumerate(raw):
        if isinstance(s, list) and len(s) >= 4:          # [[x,y],[x,y],[x,y],[x,y]]
            pts = s
            result.append({
                "slot_number": i + 1,
                "x1": float(pts[0][0]), "y1": float(pts[0][1]),
                "x2": float(pts[1][0]), "y2": float(pts[1][1]),
                "x3": float(pts[2][0]), "y3": float(pts[2][1]),
                "x4": float(pts[3][0]), "y4": float(pts[3][1]),
            })
        elif isinstance(s, dict):
            pts = s.get("points", s.get("corners", []))
            if len(pts) >= 4:
                result.append({
                    "slot_number": i + 1,
                    "x1": float(pts[0][0]), "y1": float(pts[0][1]),
                    "x2": float(pts[1][0]), "y2": float(pts[1][1]),
                    "x3": float(pts[2][0]), "y3": float(pts[2][1]),
                    "x4": float(pts[3][0]), "y4": float(pts[3][1]),
                })
            else:
                result.append({
                    "slot_number": i + 1,
                    "x1": float(s.get("x1", 0)), "y1": float(s.get("y1", 0)),
                    "x2": float(s.get("x2", 0)), "y2": float(s.get("y2", 0)),
                    "x3": float(s.get("x3", 0)), "y3": float(s.get("y3", 0)),
                    "x4": float(s.get("x4", 0)), "y4": float(s.get("y4", 0)),
                })
    return result


def _available_videos() -> list[dict]:
    """Return videos in data/ that have a matching slots_*.json in ParkingSystem/."""
    results = []
    if not DATA_DIR.exists():
        return results
    for mp4 in sorted(DATA_DIR.glob("*.mp4")):
        slot_json = PS_DIR / f"slots_{mp4.stem}.json"
        if slot_json.exists():
            raw = json.loads(slot_json.read_text())
            results.append({
                "video_name": mp4.name,
                "slot_count": len(raw),
                "slot_json":  slot_json.name,
                "size_mb":    round(mp4.stat().st_size / 1_048_576, 1),
            })
    return results


# ── Routes ────────────────────────────────────────────────────────────────────
@router.get("/available-videos", response_model=APIResponse)
async def get_available_videos(_: User = Depends(get_admin_user)):
    """List all videos that have a matching slot definition file."""
    return APIResponse(success=True, data=_available_videos(), message="ok")


@router.get("/active-video", response_model=APIResponse)
async def get_active_video(_: User = Depends(get_admin_user)):
    """Return the currently active video config (from active_video.json)."""
    if ACTIVE_JSON.exists():
        data = json.loads(ACTIVE_JSON.read_text())
        return APIResponse(success=True, data=data, message="ok")
    return APIResponse(success=True, data=None, message="no active video set")


class SwitchVideoRequest(BaseModel):
    video_name: str
    lot_id: uuid.UUID


@router.post("/switch-video", response_model=APIResponse)
async def switch_video(
    body: SwitchVideoRequest,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    """
    1. Find the matching slots JSON
    2. Delete all existing slots for the lot
    3. Insert new slots from the JSON
    4. Write active_video.json so CV engine auto-switches
    """
    # 1. Find slot JSON
    basename     = Path(body.video_name).stem
    slot_json_path = PS_DIR / f"slots_{basename}.json"
    if not slot_json_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"No slot definition file for '{body.video_name}'. "
                   f"Expected: slots_{basename}.json in ParkingSystem/"
        )

    # 2. Verify lot exists
    lot_result = await db.execute(select(ParkingLot).where(ParkingLot.id == body.lot_id))
    if not lot_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    # 3. Parse slots
    raw        = json.loads(slot_json_path.read_text())
    slots_data = _parse_slots(raw)
    if not slots_data:
        raise HTTPException(status_code=422, detail="Could not parse any slots from JSON file")

    # 4. Re-seed DB
    await db.execute(delete(Slot).where(Slot.lot_id == body.lot_id))
    await db.flush()

    now = datetime.now(timezone.utc)
    for s in slots_data:
        db.add(Slot(
            id=uuid.uuid4(),
            lot_id=body.lot_id,
            slot_number=s["slot_number"],
            x1=s["x1"], y1=s["y1"],
            x2=s["x2"], y2=s["y2"],
            x3=s["x3"], y3=s["y3"],
            x4=s["x4"], y4=s["y4"],
            is_occupied=False,
            updated_at=now,
        ))
    await db.flush()

    # 5. Write active_video.json — CV engine polls this file and auto-switches
    video_path   = DATA_DIR / body.video_name
    active_config = {
        "video_name": body.video_name,
        "video_path": str(video_path),
        "slot_json":  slot_json_path.name,
        "slot_count": len(slots_data),
        "updated_at": now.isoformat(),
    }
    ACTIVE_JSON.write_text(json.dumps(active_config, indent=2))
    print(f"[ADMIN] Switched to {body.video_name} ({len(slots_data)} slots)")

    return APIResponse(
        success=True,
        data={
            "video_name": body.video_name,
            "slot_count": len(slots_data),
            "slot_json":  slot_json_path.name,
        },
        message=f"Switched to {body.video_name} — {len(slots_data)} slots loaded",
    )
