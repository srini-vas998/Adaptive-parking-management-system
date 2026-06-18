import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.database import get_db
from app.models import ParkingLot, Slot
from app.schemas import SlotBulkCreate, SlotUpdate, SlotOut, APIResponse
from app.auth import get_current_user, get_admin_user
from app.models import User

router = APIRouter(prefix="/api", tags=["slots"])


@router.get("/lots/{lot_id}/slots", response_model=APIResponse)
async def get_slots(
    lot_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    lot_check = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    if not lot_check.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    result = await db.execute(
        select(Slot).where(Slot.lot_id == lot_id).order_by(Slot.slot_number)
    )
    slots = result.scalars().all()
    return APIResponse(
        success=True,
        data=[SlotOut.model_validate(s) for s in slots],
        message="ok",
    )


@router.post("/lots/{lot_id}/slots/bulk", response_model=APIResponse, status_code=status.HTTP_201_CREATED)
async def bulk_create_slots(
    lot_id: uuid.UUID,
    body: SlotBulkCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    lot_check = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    if not lot_check.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    # Delete existing slots for this lot
    await db.execute(delete(Slot).where(Slot.lot_id == lot_id))
    await db.flush()

    now = datetime.now(timezone.utc)
    new_slots: list[Slot] = []

    for s in body.slots:
        slot = Slot(
            id=uuid.uuid4(),
            lot_id=lot_id,
            slot_number=s.slot_number,
            x1=s.x1, y1=s.y1,
            x2=s.x2, y2=s.y2,
            x3=s.x3, y3=s.y3,
            x4=s.x4, y4=s.y4,
            is_occupied=False,
            updated_at=now,
        )
        db.add(slot)
        new_slots.append(slot)

    await db.flush()
    for slot in new_slots:
        await db.refresh(slot)

    return APIResponse(
        success=True,
        data=[SlotOut.model_validate(s) for s in new_slots],
        message=f"{len(new_slots)} slots created",
    )


@router.put("/slots/{slot_id}", response_model=APIResponse)
async def update_slot(
    slot_id: uuid.UUID,
    body: SlotUpdate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    result = await db.execute(select(Slot).where(Slot.id == slot_id))
    slot = result.scalar_one_or_none()
    if not slot:
        raise HTTPException(status_code=404, detail="Slot not found")

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(slot, field, value)
    slot.updated_at = datetime.now(timezone.utc)
    await db.flush()
    await db.refresh(slot)
    return APIResponse(success=True, data=SlotOut.model_validate(slot), message="updated")
