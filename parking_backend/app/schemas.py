import uuid
from datetime import datetime
from typing import Any
from pydantic import BaseModel, EmailStr, field_validator


# ─── Generic response wrapper ────────────────────────────────────────────────

class APIResponse(BaseModel):
    success: bool
    data: Any = None
    message: str = "ok"


# ─── Auth ────────────────────────────────────────────────────────────────────

class UserRegisterRequest(BaseModel):
    email: EmailStr
    password: str
    role: str = "user"

    @field_validator("role")
    @classmethod
    def validate_role(cls, v: str) -> str:
        if v not in ("admin", "user"):
            raise ValueError("role must be 'admin' or 'user'")
        return v


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    role: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ─── Parking Lots ─────────────────────────────────────────────────────────────

class LotCreate(BaseModel):
    name: str
    location: str | None = None
    camera_url: str | None = None
    map_image_url: str | None = None
    entry_x: float = 0.0
    entry_y: float = 0.0


class LotUpdate(BaseModel):
    name: str | None = None
    location: str | None = None
    camera_url: str | None = None
    map_image_url: str | None = None
    entry_x: float | None = None
    entry_y: float | None = None


class OccupancySummary(BaseModel):
    total: int
    occupied: int
    empty: int
    pct: int


class LotOut(BaseModel):
    id: uuid.UUID
    name: str
    location: str | None
    camera_url: str | None
    map_image_url: str | None
    entry_x: float
    entry_y: float
    created_at: datetime
    summary: OccupancySummary | None = None

    model_config = {"from_attributes": True}


# ─── Slots ────────────────────────────────────────────────────────────────────

class SlotData(BaseModel):
    slot_number: int
    x1: float = 0.0
    y1: float = 0.0
    x2: float = 0.0
    y2: float = 0.0
    x3: float = 0.0
    y3: float = 0.0
    x4: float = 0.0
    y4: float = 0.0


class SlotBulkCreate(BaseModel):
    slots: list[SlotData]


class SlotUpdate(BaseModel):
    slot_number: int | None = None
    x1: float | None = None
    y1: float | None = None
    x2: float | None = None
    y2: float | None = None
    x3: float | None = None
    y3: float | None = None
    x4: float | None = None
    y4: float | None = None
    is_occupied: bool | None = None


class SlotOut(BaseModel):
    id: uuid.UUID
    lot_id: uuid.UUID
    slot_number: int
    x1: float
    y1: float
    x2: float
    y2: float
    x3: float
    y3: float
    x4: float
    y4: float
    is_occupied: bool
    updated_at: datetime

    model_config = {"from_attributes": True}


# ─── Occupancy ────────────────────────────────────────────────────────────────

class SlotOccupancyItem(BaseModel):
    slot_number: int
    is_occupied: bool
    confidence: float = 0.0


class OccupancyUpdateRequest(BaseModel):
    lot_id: uuid.UUID
    fps: float = 0.0
    slots: list[SlotOccupancyItem]


class OccupancyLogOut(BaseModel):
    id: uuid.UUID
    slot_id: uuid.UUID
    lot_id: uuid.UUID
    is_occupied: bool
    confidence: float
    recorded_at: datetime

    model_config = {"from_attributes": True}


# ─── Waypoints ────────────────────────────────────────────────────────────────

class WaypointData(BaseModel):
    name: str | None = None
    x: float = 0.0
    y: float = 0.0
    connected_to: list[str] = []


class WaypointBulkCreate(BaseModel):
    waypoints: list[WaypointData]


class WaypointOut(BaseModel):
    id: uuid.UUID
    lot_id: uuid.UUID
    name: str | None
    x: float
    y: float
    connected_to: list[str]

    model_config = {"from_attributes": True}


# ─── Navigation ───────────────────────────────────────────────────────────────

class RouteWaypoint(BaseModel):
    name: str | None
    x: float
    y: float


class NavigationRouteOut(BaseModel):
    route: list[RouteWaypoint]
    distance: float
