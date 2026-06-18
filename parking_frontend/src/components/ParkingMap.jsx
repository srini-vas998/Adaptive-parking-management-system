import { useEffect, useRef } from 'react';
import useStore from '../store/useStore';

const CANVAS_W = 600;
const CANVAS_H = 400;
const ENTRY_COLOR = '#3b82f6';
const SLOT_COLORS = { empty: '#22c55e', occupied: '#ef4444', selected: '#fbbf24', route: '#60a5fa' };

function drawArrow(ctx, from, to, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 3]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrowhead
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(to.x - 10 * Math.cos(angle - 0.4), to.y - 10 * Math.sin(angle - 0.4));
  ctx.lineTo(to.x - 10 * Math.cos(angle + 0.4), to.y - 10 * Math.sin(angle + 0.4));
  ctx.closePath();
  ctx.fill();
}

export default function ParkingMap({ slots = [], route = null, onSlotClick }) {
  const canvasRef = useRef(null);
  const selectedSlot = useStore((s) => s.selectedSlotForNav);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let x = 0; x <= CANVAS_W; x += 50) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CANVAS_H); ctx.stroke();
    }
    for (let y = 0; y <= CANVAS_H; y += 50) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); ctx.stroke();
    }

    // Entry point
    ctx.fillStyle = ENTRY_COLOR;
    ctx.shadowColor = ENTRY_COLOR;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(50, CANVAS_H / 2, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('IN', 50, CANVAS_H / 2);

    // Draw route path
    if (route?.route?.length > 1) {
      for (let i = 0; i < route.route.length - 1; i++) {
        const from = route.route[i];
        const to = route.route[i + 1];
        const fx = Math.max(10, Math.min(CANVAS_W - 10, from.x * (CANVAS_W / 100)));
        const fy = Math.max(10, Math.min(CANVAS_H - 10, from.y * (CANVAS_H / 100)));
        const tx = Math.max(10, Math.min(CANVAS_W - 10, to.x * (CANVAS_W / 100)));
        const ty = Math.max(10, Math.min(CANVAS_H - 10, to.y * (CANVAS_H / 100)));
        drawArrow(ctx, { x: fx, y: fy }, { x: tx, y: ty }, SLOT_COLORS.route);
      }
    }

    // Draw slots evenly if no coordinate data
    const cols = Math.ceil(Math.sqrt(slots.length * 1.5));
    slots.forEach((slot, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = slot.x != null ? slot.x * (CANVAS_W / 100) : 120 + col * 70;
      const y = slot.y != null ? slot.y * (CANVAS_H / 100) : 60 + row * 70;
      const isOccupied = slot.is_occupied;
      const isSelected = selectedSlot?.id === slot.id;
      const isOnRoute = route?.route?.some((r) => r.name === `Slot ${slot.slot_number}`);
      const color = isSelected
        ? SLOT_COLORS.selected
        : isOnRoute
        ? SLOT_COLORS.route
        : isOccupied
        ? SLOT_COLORS.occupied
        : SLOT_COLORS.empty;

      // Glow
      ctx.shadowColor = color;
      ctx.shadowBlur = isSelected ? 18 : 8;
      ctx.fillStyle = color + '33';
      ctx.strokeStyle = color;
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.roundRect(x - 18, y - 12, 36, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = color;
      ctx.font = `bold 10px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slot.slot_number, x, y);
    });

  }, [slots, route, selectedSlot]);

  const handleClick = (e) => {
    if (!onSlotClick) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;
    const cols = Math.ceil(Math.sqrt(slots.length * 1.5));
    const hit = slots.find((slot, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = slot.x != null ? slot.x * (CANVAS_W / 100) : 120 + col * 70;
      const y = slot.y != null ? slot.y * (CANVAS_H / 100) : 60 + row * 70;
      return Math.abs(cx - x) < 20 && Math.abs(cy - y) < 20;
    });
    if (hit && !hit.is_occupied) onSlotClick(hit);
  };

  return (
    <div className="card p-0 overflow-hidden">
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <h3 className="font-semibold text-white">Parking Map</h3>
        <div className="flex gap-3 text-xs text-gray-400">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500" />Available</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />Occupied</span>
          {route && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400" />Route</span>}
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        onClick={handleClick}
        className="w-full cursor-pointer"
        style={{ display: 'block' }}
      />
    </div>
  );
}
