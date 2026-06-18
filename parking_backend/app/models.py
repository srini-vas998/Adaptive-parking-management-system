import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    String, Boolean, Float, Integer, DateTime, ForeignKey, ARRAY
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class ParkingLot(Base):
    __tablename__ = "parking_lots"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    camera_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    map_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    entry_x: Mapped[float] = mapped_column(Float, default=0.0)
    entry_y: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    slots: Mapped[list["Slot"]] = relationship(
        "Slot", back_populates="lot", cascade="all, delete-orphan"
    )
    occupancy_logs: Mapped[list["OccupancyLog"]] = relationship(
        "OccupancyLog", back_populates="lot", cascade="all, delete-orphan"
    )
    waypoints: Mapped[list["Waypoint"]] = relationship(
        "Waypoint", back_populates="lot", cascade="all, delete-orphan"
    )


class Slot(Base):
    __tablename__ = "slots"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    lot_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("parking_lots.id", ondelete="CASCADE"), nullable=False
    )
    slot_number: Mapped[int] = mapped_column(Integer, nullable=False)
    x1: Mapped[float] = mapped_column(Float, default=0.0)
    y1: Mapped[float] = mapped_column(Float, default=0.0)
    x2: Mapped[float] = mapped_column(Float, default=0.0)
    y2: Mapped[float] = mapped_column(Float, default=0.0)
    x3: Mapped[float] = mapped_column(Float, default=0.0)
    y3: Mapped[float] = mapped_column(Float, default=0.0)
    x4: Mapped[float] = mapped_column(Float, default=0.0)
    y4: Mapped[float] = mapped_column(Float, default=0.0)
    is_occupied: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    lot: Mapped["ParkingLot"] = relationship("ParkingLot", back_populates="slots")
    occupancy_logs: Mapped[list["OccupancyLog"]] = relationship(
        "OccupancyLog", back_populates="slot", cascade="all, delete-orphan"
    )


class OccupancyLog(Base):
    __tablename__ = "occupancy_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    slot_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("slots.id", ondelete="CASCADE"), nullable=False
    )
    lot_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("parking_lots.id", ondelete="CASCADE"), nullable=False
    )
    is_occupied: Mapped[bool] = mapped_column(Boolean, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    slot: Mapped["Slot"] = relationship("Slot", back_populates="occupancy_logs")
    lot: Mapped["ParkingLot"] = relationship("ParkingLot", back_populates="occupancy_logs")


class Waypoint(Base):
    __tablename__ = "waypoints"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    lot_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("parking_lots.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str | None] = mapped_column(String(50), nullable=True)
    x: Mapped[float] = mapped_column(Float, default=0.0)
    y: Mapped[float] = mapped_column(Float, default=0.0)
    connected_to: Mapped[list[str]] = mapped_column(
        ARRAY(String), default=list, server_default="{}"
    )

    lot: Mapped["ParkingLot"] = relationship("ParkingLot", back_populates="waypoints")


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), default="user")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
