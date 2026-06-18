import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import ParkingLot
from app.schemas import (
    OccupancyUpdateRequest, OccupancyLogOut, SlotOut, APIResponse
)
from app.auth import verify_api_key, get_current_user
from app.models import User
from app.services.occupancy import occupancy_service
from app.websocket import manager

router = APIRouter(prefix="/api", tags=["occupancy"])


@router.post("/occupancy/update", response_model=APIResponse)
async def update_occupancy(
    body: OccupancyUpdateRequest,
    db: AsyncSession = Depends(get_db),
    _: None = Depends(verify_api_key),
):
    lot_result = await db.execute(select(ParkingLot).where(ParkingLot.id == body.lot_id))
    if not lot_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    summary = await occupancy_service.update_occupancy(
        lot_id=body.lot_id,
        fps=body.fps,
        slots_data=body.slots,
        db=db,
        ws_manager=manager,
    )
    return APIResponse(success=True, data=summary, message="occupancy updated")


@router.get("/lots/{lot_id}/occupancy", response_model=APIResponse)
async def get_current_occupancy(
    lot_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    lot_result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    if not lot_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    slots = await occupancy_service.get_current_occupancy(lot_id, db)
    return APIResponse(
        success=True,
        data=[SlotOut.model_validate(s) for s in slots],
        message="ok",
    )


@router.get("/lots/{lot_id}/history", response_model=APIResponse)
async def get_history(
    lot_id: uuid.UUID,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    slot_number: int | None = None,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    lot_result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    if not lot_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    logs = await occupancy_service.get_history(
        lot_id=lot_id,
        db=db,
        start_date=start_date,
        end_date=end_date,
        slot_number=slot_number,
    )
    return APIResponse(
        success=True,
        data=[OccupancyLogOut.model_validate(log) for log in logs],
        message="ok",
    )
