from pathlib import Path
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager

from app.config import settings
from app.database import create_tables, get_db, AsyncSessionLocal
from app.auth import router as auth_router
from app.routers.lots import router as lots_router
from app.routers.slots import router as slots_router
from app.routers.occupancy import router as occupancy_router
from app.routers.navigation import router as navigation_router
from app.routers.admin import router as admin_router
from app.websocket import manager


# ─── Lifespan ────────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("[STARTUP] Smart Parking Management System Backend starting...")
    try:
        await create_tables()
        print("[OK] Database tables ready")
    except Exception as e:
        print(f"[WARN] Database not available at startup: {e}")
        print("   Server will run -- connect PostgreSQL and restart to enable DB features.")
    yield
    print("[STOP] Shutting down...")


# ─── App ──────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="Smart Parking Management System API",
    description=(
        "Production-ready backend for APMS. "
        "Receives CV engine occupancy data, stores in PostgreSQL, "
        "broadcasts via WebSocket to frontend clients."
    ),
    version="2.0.0",
    lifespan=lifespan,
)


# ─── CORS ────────────────────────────────────────────────────────────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list + ["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Routers ─────────────────────────────────────────────────────────────────

# ─── Static video files (for in-browser playback, supports range/seek) ──────
_DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"
if _DATA_DIR.exists():
    app.mount("/api/videos", StaticFiles(directory=str(_DATA_DIR)), name="videos")

# ─── Routers (registered after static mounts) ────────────────────────────────
app.include_router(auth_router)
app.include_router(lots_router)
app.include_router(slots_router)
app.include_router(occupancy_router)
app.include_router(navigation_router)
app.include_router(admin_router)


# ─── WebSocket ────────────────────────────────────────────────────────────────

@app.websocket("/ws/{lot_id}")
async def websocket_endpoint(websocket: WebSocket, lot_id: str):
    async with AsyncSessionLocal() as db:
        await manager.connect(websocket, lot_id, db)
    try:
        while True:
            # Keep connection alive — client can send pings
            data = await websocket.receive_text()
            if data == "ping" or '"ping"' in data:
                await websocket.send_text('{"type":"pong"}')
    except WebSocketDisconnect:
        await manager.disconnect(websocket, lot_id)
    except Exception:
        await manager.disconnect(websocket, lot_id)


# ─── Root ────────────────────────────────────────────────────────────────────

@app.get("/", tags=["system"])
async def root():
    return {
        "success": True,
        "data": {
            "name": "Smart Parking Management System API",
            "version": "2.0.0",
            "docs": "/docs",
            "redoc": "/redoc",
            "websocket": "ws://localhost:8000/ws/{lot_id}",
            "status": "running",
        },
        "message": "ok",
    }


@app.get("/health", tags=["system"])
async def health():
    return {"success": True, "data": {"status": "healthy"}, "message": "ok"}
