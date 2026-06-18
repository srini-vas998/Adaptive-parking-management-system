import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-[#1f2937] border border-gray-700 rounded-lg px-3 py-2 text-xs">
      <p className="text-gray-400 mb-1">{label}</p>
      <p className="text-blue-400 font-semibold">Occupied: {payload[0]?.value ?? 0}</p>
      {payload[1] && <p className="text-green-400 font-semibold">Available: {payload[1]?.value ?? 0}</p>}
    </div>
  );
};

export default function OccupancyChart({ data = [] }) {
  if (!data.length) {
    return (
      <div className="card flex items-center justify-center h-48 text-gray-500 text-sm">
        No occupancy history yet.
      </div>
    );
  }

  const chartData = data.slice(-24).map((d) => ({
    time: new Date(d.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    occupied: d.occupied_count,
    available: d.total_slots - d.occupied_count,
  }));

  return (
    <div className="card">
      <h3 className="font-semibold text-white mb-4">Occupancy Trend (Last 24 records)</h3>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="colorOccupied" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="colorAvailable" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#22c55e" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
          <XAxis dataKey="time" tick={{ fill: '#6b7280', fontSize: 11 }} tickLine={false} axisLine={false} />
          <YAxis tick={{ fill: '#6b7280', fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip content={<CustomTooltip />} />
          <Area type="monotone" dataKey="occupied" stroke="#ef4444" fill="url(#colorOccupied)" strokeWidth={2} />
          <Area type="monotone" dataKey="available" stroke="#22c55e" fill="url(#colorAvailable)" strokeWidth={2} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
