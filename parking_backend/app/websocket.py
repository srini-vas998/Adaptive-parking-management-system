import json
from datetime import datetime, timezone
from collections import defaultdict

from fastapi import WebSocket
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import Slot


class ConnectionManager:
    def __init__(self):
        self.active_connections: dict[str, list[WebSocket]] = defaultdict(list)

    async def connect(self, websocket: WebSocket, lot_id: str, db: AsyncSession):
        await websocket.accept()
        self.active_connections[lot_id].append(websocket)

        # Send current slot status immediately on connect
        try:
            result = await db.execute(
                select(Slot).where(Slot.lot_id == lot_id)
            )
            slots = result.scalars().all()
            occupied = sum(1 for s in slots if s.is_occupied)
            total = len(slots)
            empty = total - occupied
            pct = int(occupied / max(1, total) * 100)

            initial_message = {
                "type": "initial_status",
                "lot_id": lot_id,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "slots": [
                    {
                        "slot_number": s.slot_number,
                        "is_occupied": s.is_occupied,
                        "confidence": 0.0,
                    }
                    for s in slots
                ],
                "summary": {
                    "total": total,
                    "occupied": occupied,
                    "empty": empty,
                    "pct": pct,
                },
            }
            await websocket.send_text(json.dumps(initial_message))
        except Exception as exc:
            print(f"[WS] Error sending initial status: {exc}")

    async def disconnect(self, websocket: WebSocket, lot_id: str):
        connections = self.active_connections.get(lot_id, [])
        if websocket in connections:
            connections.remove(websocket)
        if not connections:
            self.active_connections.pop(lot_id, None)

    async def broadcast_to_lot(self, lot_id: str, message: dict):
        connections = self.active_connections.get(lot_id, [])
        if not connections:
            return

        text = json.dumps(message, default=str)
        dead: list[WebSocket] = []

        for connection in connections:
            try:
                await connection.send_text(text)
            except Exception:
                dead.append(connection)

        for ws in dead:
            await self.disconnect(ws, lot_id)


manager = ConnectionManager()
