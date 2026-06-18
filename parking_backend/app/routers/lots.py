import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.database import get_db
from app.models import ParkingLot, Slot
from app.schemas import LotCreate, LotUpdate, LotOut, OccupancySummary, APIResponse
from app.auth import get_current_user, get_admin_user
from app.models import User

router = APIRouter(prefix="/api/lots", tags=["lots"])


async def _build_summary(lot_id: uuid.UUID, db: AsyncSession) -> OccupancySummary:
    result = await db.execute(select(Slot).where(Slot.lot_id == lot_id))
    slots = result.scalars().all()
    total = len(slots)
    occupied = sum(1 for s in slots if s.is_occupied)
    empty = total - occupied
    pct = int(occupied / max(1, total) * 100)
    return OccupancySummary(total=total, occupied=occupied, empty=empty, pct=pct)


@router.get("", response_model=APIResponse)
async def list_lots(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(select(ParkingLot).order_by(ParkingLot.created_at.desc()))
    lots = result.scalars().all()
    data = []
    for lot in lots:
        summary = await _build_summary(lot.id, db)
        lot_out = LotOut.model_validate(lot)
        lot_out.summary = summary
        data.append(lot_out)
    return APIResponse(success=True, data=data, message="ok")


@router.post("", response_model=APIResponse, status_code=status.HTTP_201_CREATED)
async def create_lot(
    body: LotCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    lot = ParkingLot(id=uuid.uuid4(), **body.model_dump())
    db.add(lot)
    await db.flush()
    await db.refresh(lot)
    return APIResponse(
        success=True,
        data=LotOut.model_validate(lot),
        message="lot created",
    )


@router.get("/{lot_id}", response_model=APIResponse)
async def get_lot(
    lot_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    lot = result.scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    summary = await _build_summary(lot.id, db)
    lot_out = LotOut.model_validate(lot)
    lot_out.summary = summary
    return APIResponse(success=True, data=lot_out, message="ok")


@router.put("/{lot_id}", response_model=APIResponse)
async def update_lot(
    lot_id: uuid.UUID,
    body: LotUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    lot = result.scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(lot, field, value)
    await db.flush()
    await db.refresh(lot)
    return APIResponse(success=True, data=LotOut.model_validate(lot), message="updated")


@router.delete("/{lot_id}", response_model=APIResponse)
async def delete_lot(
    lot_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    lot = result.scalar_one_or_none()
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    await db.delete(lot)
    return APIResponse(success=True, data=None, message="lot deleted")
