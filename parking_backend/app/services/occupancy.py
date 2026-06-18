import uuid
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import Slot, OccupancyLog
from app.schemas import SlotOccupancyItem


class OccupancyService:

    async def update_occupancy(
        self,
        lot_id: uuid.UUID,
        fps: float,
        slots_data: list[SlotOccupancyItem],
        db: AsyncSession,
        ws_manager,
    ) -> dict:
        now = datetime.now(timezone.utc)

        updated_slots: list[dict] = []

        for item in slots_data:
            result = await db.execute(
                select(Slot).where(
                    Slot.lot_id == lot_id,
                    Slot.slot_number == item.slot_number,
                )
            )
            slot = result.scalar_one_or_none()
            if slot is None:
                continue

            # Update occupancy
            slot.is_occupied = item.is_occupied
            slot.updated_at = now
            await db.flush()

            # Insert log
            log = OccupancyLog(
                id=uuid.uuid4(),
                slot_id=slot.id,
                lot_id=lot_id,
                is_occupied=item.is_occupied,
                confidence=item.confidence,
                recorded_at=now,
            )
            db.add(log)

            updated_slots.append({
                "slot_number": item.slot_number,
                "is_occupied": item.is_occupied,
                "confidence": item.confidence,
            })

        await db.flush()

        # Recalculate summary from DB
        all_slots_result = await db.execute(
            select(Slot).where(Slot.lot_id == lot_id)
        )
        all_slots = all_slots_result.scalars().all()
        total = len(all_slots)
        occupied = sum(1 for s in all_slots if s.is_occupied)
        empty = total - occupied
        pct = int(occupied / max(1, total) * 100)

        summary = {
            "total": total,
            "occupied": occupied,
            "empty": empty,
            "pct": pct,
        }

        # Broadcast WebSocket update
        message = {
            "type": "occupancy_update",
            "lot_id": str(lot_id),
            "timestamp": now.isoformat(),
            "fps": round(fps, 2),
            "slots": updated_slots,
            "summary": summary,
        }
        await ws_manager.broadcast_to_lot(str(lot_id), message)

        return summary

    async def get_current_occupancy(
        self, lot_id: uuid.UUID, db: AsyncSession
    ) -> list[Slot]:
        result = await db.execute(
            select(Slot).where(Slot.lot_id == lot_id).order_by(Slot.slot_number)
        )
        return result.scalars().all()

    async def get_history(
        self,
        lot_id: uuid.UUID,
        db: AsyncSession,
        start_date: datetime | None = None,
        end_date: datetime | None = None,
        slot_number: int | None = None,
    ) -> list[OccupancyLog]:
        query = select(OccupancyLog).where(OccupancyLog.lot_id == lot_id)

        if start_date:
            query = query.where(OccupancyLog.recorded_at >= start_date)
        if end_date:
            query = query.where(OccupancyLog.recorded_at <= end_date)
        if slot_number is not None:
            slot_result = await db.execute(
                select(Slot).where(
                    Slot.lot_id == lot_id,
                    Slot.slot_number == slot_number,
                )
            )
            slot = slot_result.scalar_one_or_none()
            if slot:
                query = query.where(OccupancyLog.slot_id == slot.id)
            else:
                return []

        query = query.order_by(OccupancyLog.recorded_at.desc()).limit(1000)
        result = await db.execute(query)
        return result.scalars().all()


occupancy_service = OccupancyService()
