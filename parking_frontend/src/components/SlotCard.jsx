import { Car } from 'lucide-react';

export default function SlotCard({ slot, selected, onSelect }) {
  const isOccupied = slot.is_occupied;

  return (
    <button
      onClick={() => !isOccupied && onSelect?.(slot)}
      disabled={isOccupied}
      className={[
        'relative flex flex-col items-center justify-center rounded-xl p-3 transition-all duration-200 min-h-[72px]',
        isOccupied
          ? 'bg-red-900/30 border-2 border-red-500 cursor-not-allowed'
          : selected
          ? 'bg-blue-900/30 border-2 border-blue-500 cursor-pointer'
          : 'bg-green-900/30 border-2 border-green-500 cursor-pointer hover:bg-green-800/40 hover:scale-105',
      ].join(' ')}
      style={{
        boxShadow: isOccupied
          ? '0 0 10px rgba(239,68,68,0.25)'
          : selected
          ? '0 0 16px rgba(59,130,246,0.5)'
          : '0 0 10px rgba(34,197,94,0.25)',
      }}
      title={isOccupied ? `Slot ${slot.slot_number} — Occupied` : `Slot ${slot.slot_number} — Available`}
    >
      <Car
        size={18}
        className={isOccupied ? 'text-red-400' : selected ? 'text-blue-400' : 'text-green-400'}
      />
      <span className={`text-xs font-bold mt-1 ${isOccupied ? 'text-red-300' : selected ? 'text-blue-300' : 'text-green-300'}`}>
        {slot.slot_number}
      </span>
      {selected && (
        <span className="absolute -top-1 -right-1 w-3 h-3 bg-blue-500 rounded-full border-2 border-[#0a0e1a]" />
      )}
    </button>
  );
}
