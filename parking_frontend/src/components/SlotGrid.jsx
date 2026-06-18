import SlotCard from './SlotCard';

export default function SlotGrid({ slots = [], selectedSlot, onSelect }) {
  if (!slots.length) {
    return (
      <div className="card flex items-center justify-center h-40 text-gray-500">
        No slots defined for this lot.
      </div>
    );
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-semibold text-white">Parking Slots</h3>
        <div className="flex gap-4 text-xs text-gray-400">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-green-500" /> Available
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-red-500" /> Occupied
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-blue-500" /> Selected
          </span>
        </div>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(70px, 1fr))' }}>
        {slots.map((slot) => (
          <SlotCard
            key={slot.id}
            slot={slot}
            selected={selectedSlot?.id === slot.id}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}
