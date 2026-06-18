import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.database import get_db
from app.models import ParkingLot, Waypoint
from app.schemas import WaypointBulkCreate, WaypointOut, NavigationRouteOut, APIResponse
from app.auth import get_current_user, get_admin_user
from app.models import User
from app.services.navigation import navigation_service

router = APIRouter(prefix="/api", tags=["navigation"])


@router.get("/navigate/{lot_id}/{slot_id}", response_model=APIResponse)
async def navigate(
    lot_id: uuid.UUID,
    slot_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    route = await navigation_service.get_route(lot_id, slot_id, db)
    if route is None:
        raise HTTPException(status_code=404, detail="Lot or slot not found")

    return APIResponse(
        success=True,
        data=NavigationRouteOut(**route),
        message="route calculated",
    )


@router.post(
    "/lots/{lot_id}/waypoints",
    response_model=APIResponse,
    status_code=status.HTTP_201_CREATED,
)
async def save_waypoints(
    lot_id: uuid.UUID,
    body: WaypointBulkCreate,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_admin_user),
):
    lot_result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    if not lot_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    # Delete existing waypoints for this lot
    await db.execute(delete(Waypoint).where(Waypoint.lot_id == lot_id))
    await db.flush()

    new_waypoints: list[Waypoint] = []
    for wp in body.waypoints:
        waypoint = Waypoint(
            id=uuid.uuid4(),
            lot_id=lot_id,
            name=wp.name,
            x=wp.x,
            y=wp.y,
            connected_to=wp.connected_to,
        )
        db.add(waypoint)
        new_waypoints.append(waypoint)

    await db.flush()
    for wp in new_waypoints:
        await db.refresh(wp)

    return APIResponse(
        success=True,
        data=[WaypointOut.model_validate(wp) for wp in new_waypoints],
        message=f"{len(new_waypoints)} waypoints saved",
    )


@router.get("/lots/{lot_id}/waypoints", response_model=APIResponse)
async def get_waypoints(
    lot_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(get_current_user),
):
    lot_result = await db.execute(select(ParkingLot).where(ParkingLot.id == lot_id))
    if not lot_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Lot not found")

    result = await db.execute(select(Waypoint).where(Waypoint.lot_id == lot_id))
    waypoints = result.scalars().all()
    return APIResponse(
        success=True,
        data=[WaypointOut.model_validate(wp) for wp in waypoints],
        message="ok",
    )
