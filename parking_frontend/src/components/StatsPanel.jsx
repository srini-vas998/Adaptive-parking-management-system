import { Car, ParkingSquare, AlertTriangle } from 'lucide-react';
import useStore from '../store/useStore';

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="card flex items-center gap-4">
      <div className={`p-3 rounded-xl ${color}`}>
        <Icon size={22} />
      </div>
      <div>
        <p className="text-xs text-gray-400 uppercase tracking-wider">{label}</p>
        <p className="text-2xl font-bold text-white mt-0.5">{value}</p>
      </div>
    </div>
  );
}

export default function StatsPanel() {
  const total = useStore((s) => s.slots.length);
  const occupied = useStore((s) => s.slots.filter((x) => x.is_occupied).length);
  const available = total - occupied;
  const pct = total ? Math.round((occupied / total) * 100) : 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <StatCard icon={ParkingSquare} label="Total Slots" value={total} color="bg-blue-600/20 text-blue-400" />
      <StatCard icon={Car} label="Occupied" value={occupied} color="bg-red-600/20 text-red-400" />
      <StatCard
        icon={ParkingSquare}
        label="Available"
        value={available}
        color="bg-green-600/20 text-green-400"
      />
      <StatCard
        icon={AlertTriangle}
        label="Occupancy"
        value={`${pct}%`}
        color={pct > 80 ? 'bg-orange-600/20 text-orange-400' : 'bg-purple-600/20 text-purple-400'}
      />
    </div>
  );
}
