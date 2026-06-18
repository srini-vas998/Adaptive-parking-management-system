import uuid
import math
import heapq
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models import ParkingLot, Slot, Waypoint


def _euclidean(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2)


def astar(
    graph: dict[str, list[tuple[str, float]]],
    positions: dict[str, tuple[float, float]],
    start: str,
    end: str,
) -> list[str]:
    """
    A* pathfinding on the waypoint graph.
    graph      : {waypoint_id: [(neighbor_id, edge_weight), ...]}
    positions  : {waypoint_id: (x, y)}
    Returns ordered list of waypoint ids from start to end.
    Returns [] if no path exists.
    """
    if start not in positions or end not in positions:
        return []

    ex, ey = positions[end]

    # (f_score, g_score, node_id, path)
    heap: list[tuple[float, float, str, list[str]]] = []
    heapq.heappush(heap, (0.0, 0.0, start, [start]))

    visited: set[str] = set()

    while heap:
        f, g, current, path = heapq.heappop(heap)

        if current in visited:
            continue
        visited.add(current)

        if current == end:
            return path

        for neighbor, edge_weight in graph.get(current, []):
            if neighbor in visited:
                continue
            new_g = g + edge_weight
            nx, ny = positions.get(neighbor, (0.0, 0.0))
            h = _euclidean(nx, ny, ex, ey)
            new_f = new_g + h
            heapq.heappush(heap, (new_f, new_g, neighbor, path + [neighbor]))

    return []


class NavigationService:

    async def get_route(
        self,
        lot_id: uuid.UUID,
        slot_id: uuid.UUID,
        db: AsyncSession,
    ) -> Optional[dict]:
        # 1. Load lot entry point
        lot_result = await db.execute(
            select(ParkingLot).where(ParkingLot.id == lot_id)
        )
        lot = lot_result.scalar_one_or_none()
        if not lot:
            return None

        # 2. Load target slot
        slot_result = await db.execute(
            select(Slot).where(Slot.id == slot_id, Slot.lot_id == lot_id)
        )
        slot = slot_result.scalar_one_or_none()
        if not slot:
            return None

        # 3. Load all waypoints for lot
        wp_result = await db.execute(
            select(Waypoint).where(Waypoint.lot_id == lot_id)
        )
        waypoints = wp_result.scalars().all()

        if not waypoints:
            # No waypoints — return direct route entry → slot
            distance = _euclidean(lot.entry_x, lot.entry_y, slot.x1, slot.y1)
            return {
                "route": [
                    {"name": "Entry", "x": lot.entry_x, "y": lot.entry_y},
                    {"name": f"Slot {slot.slot_number}", "x": slot.x1, "y": slot.y1},
                ],
                "distance": round(distance, 2),
            }

        # 4. Build positions map and graph
        positions: dict[str, tuple[float, float]] = {}
        graph: dict[str, list[tuple[str, float]]] = {}

        for wp in waypoints:
            wp_id = str(wp.id)
            positions[wp_id] = (wp.x, wp.y)
            graph[wp_id] = []

        for wp in waypoints:
            wp_id = str(wp.id)
            wx, wy = positions[wp_id]
            for neighbor_id in (wp.connected_to or []):
                if neighbor_id in positions:
                    nx, ny = positions[neighbor_id]
                    dist = _euclidean(wx, wy, nx, ny)
                    graph[wp_id].append((neighbor_id, dist))

        # 5. Find nearest waypoint to entry point
        start_wp_id = min(
            positions.keys(),
            key=lambda wid: _euclidean(lot.entry_x, lot.entry_y, *positions[wid]),
        )

        # 6. Find nearest waypoint to target slot
        slot_cx = (slot.x1 + slot.x3) / 2
        slot_cy = (slot.y1 + slot.y3) / 2
        end_wp_id = min(
            positions.keys(),
            key=lambda wid: _euclidean(slot_cx, slot_cy, *positions[wid]),
        )

        # 7. Run A*
        path_ids = astar(graph, positions, start_wp_id, end_wp_id)

        if not path_ids:
            # Fallback: direct route
            distance = _euclidean(lot.entry_x, lot.entry_y, slot_cx, slot_cy)
            return {
                "route": [
                    {"name": "Entry", "x": lot.entry_x, "y": lot.entry_y},
                    {"name": f"Slot {slot.slot_number}", "x": slot_cx, "y": slot_cy},
                ],
                "distance": round(distance, 2),
            }

        # 8. Build named route
        wp_map: dict[str, Waypoint] = {str(wp.id): wp for wp in waypoints}

        # Add entry point at beginning if different from first waypoint
        route: list[dict] = []

        entry_x, entry_y = lot.entry_x, lot.entry_y
        first_wx, first_wy = positions[path_ids[0]]
        entry_dist = _euclidean(entry_x, entry_y, first_wx, first_wy)
        if entry_dist > 1.0:
            route.append({"name": "Entry", "x": entry_x, "y": entry_y})

        total_dist = entry_dist

        for i, wp_id in enumerate(path_ids):
            wp = wp_map[wp_id]
            route.append({"name": wp.name or f"WP{i+1}", "x": wp.x, "y": wp.y})
            if i > 0:
                prev_id = path_ids[i - 1]
                px, py = positions[prev_id]
                total_dist += _euclidean(px, py, wp.x, wp.y)

        # Add slot endpoint
        last_wx, last_wy = positions[path_ids[-1]]
        slot_dist = _euclidean(last_wx, last_wy, slot_cx, slot_cy)
        if slot_dist > 1.0:
            total_dist += slot_dist
            route.append({
                "name": f"Slot {slot.slot_number}",
                "x": slot_cx,
                "y": slot_cy,
            })

        return {
            "route": route,
            "distance": round(total_dist, 2),
        }


navigation_service = NavigationService()
