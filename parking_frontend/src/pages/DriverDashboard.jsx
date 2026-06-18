import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LayoutDashboard, Car, ParkingSquare, TrendingUp, RefreshCw, Zap, Navigation, ArrowLeft } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import useStore from "../store/useStore";
import { getLots, getSlots } from "../api/slots";
import { getOccupancyHistory } from "../api/occupancy";

/* ── tiny helpers ─────────────────────────────────────────────────────── */
function count(arr, key, val) { return arr.filter(s => s[key] === val).length; }

function AnimatedNumber({ value }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    let start = display, end = value;
    if (start === end) return;
    const step = (end - start) / 20;
    let cur = start;
    const t = setInterval(() => {
      cur += step;
      if ((step > 0 && cur >= end) || (step < 0 && cur <= end)) { setDisplay(end); clearInterval(t); }
      else setDisplay(Math.round(cur));
    }, 30);
    return () => clearInterval(t);
  }, [value]);
  return <span>{display}</span>;
}

const CT = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-[#0f1629] border border-gray-700 rounded-xl px-4 py-3 text-xs shadow-2xl">
      <p className="text-gray-400 mb-2">{label}</p>
      {payload.map(p => (
        <p key={p.name} style={{ color: p.color }} className="font-semibold">{p.name}: {p.value}%</p>
      ))}
    </div>
  );
};

/* ── stat card ────────────────────────────────────────────────────────── */
function StatCard({ icon: Icon, label, value, sub, iconBg, iconColor, border }) {
  return (
    <div className={`relative overflow-hidden rounded-2xl bg-[#0f1629] border ${border} p-6 flex flex-col gap-3`}>
      <div className="flex items-start justify-between">
        <div className={`p-3 rounded-xl ${iconBg}`}>
          <Icon size={20} className={iconColor} />
        </div>
        <span className="text-xs text-gray-600 font-medium">{sub}</span>
      </div>
      <div>
        <p className="text-4xl font-extrabold text-white tracking-tight"><AnimatedNumber value={value} /></p>
        <p className="text-sm text-gray-400 mt-1">{label}</p>
      </div>
    </div>
  );
}

/* ── parking slot ─────────────────────────────────────────────────────── */
function Slot({ slot, selected, onClick }) {
  const occ = slot.is_occupied;
  const sel = selected?.id === slot.id;
  return (
    <button
      onClick={() => !occ && onClick(slot)}
      disabled={occ}
      title={occ ? `Slot ${slot.slot_number} — Occupied` : `Slot ${slot.slot_number} — Available`}
      className={[
        "relative flex flex-col items-center justify-center rounded-xl transition-all duration-200 h-14 text-xs font-bold select-none",
        occ
          ? "bg-red-500/15 border-2 border-red-500/60 text-red-400 cursor-not-allowed"
          : sel
          ? "bg-blue-500/25 border-2 border-blue-400 text-blue-300 scale-105 shadow-lg shadow-blue-500/30"
          : "bg-green-500/15 border-2 border-green-500/60 text-green-400 hover:bg-green-500/25 hover:scale-105 cursor-pointer",
      ].join(" ")}
    >
      <span className="leading-none">{slot.slot_number}</span>
      <span className="text-[9px] font-normal opacity-70 mt-0.5">{occ ? "OCC" : "FREE"}</span>
    </button>
  );
}

/* ── main ─────────────────────────────────────────────────────────────── */
export default function DriverDashboard() {
  // Individual selectors — each re-renders ONLY when its value changes
  const navigate     = useNavigate();
  const slots        = useStore((s) => s.slots);
  const setSlots     = useStore((s) => s.setSlots);
  const selectedLotId = useStore((s) => s.selectedLotId);
  const setSelectedSlotForNav = useStore((s) => s.setSelectedSlotForNav);
  const notify       = useStore((s) => s.notify);

  const [lots, setLots]       = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);

  const occupied    = slots.filter(s => s.is_occupied);
  const available   = slots.filter(s => !s.is_occupied);
  const pct         = slots.length ? Math.round((occupied.length / slots.length) * 100) : 0;
  const recommended = available[0] ?? null;

  // ── initial full load (with history) ────────────────────────────────────
  const load = async (lotId) => {
    if (!lotId) return;
    setLoading(true);
    try {
      const [sr, hr] = await Promise.all([
        getSlots(lotId),
        getOccupancyHistory(lotId, { limit: 24 }).catch(() => ({ data: [] })),
      ]);
      const freshSlots = sr?.data ?? sr ?? [];
      setSlots(freshSlots);
      const raw  = hr?.data ?? hr ?? [];
      const hist = raw.slice(-12).map((h, i) => ({
        time: `${i * 2}h`,
        occupancy: Math.round(((h.occupied_count ?? 0) / Math.max(h.total_slots ?? 1, 1)) * 100),
      }));
      setHistory(hist.length ? hist : Array.from({ length: 8 }, (_, i) => ({ time: `${i * 3}h`, occupancy: 20 + Math.round(Math.random() * 60) })));
    } catch { notify('Failed to load slots', 'error'); }
    finally   { setLoading(false); }
  };

  // ── load lot list once ───────────────────────────────────────────────────
  useEffect(() => {
    getLots().then(r => setLots(r?.data ?? r ?? [])).catch(() => {});
  }, []);

  // ── full load when lot changes ───────────────────────────────────────────
  useEffect(() => { load(selectedLotId); }, [selectedLotId]); // eslint-disable-line

  // ── POLL every 2 s — simple, no useCallback/useRef complications ─────────
  useEffect(() => {
    if (!selectedLotId) return;
    const id = setInterval(async () => {
      try {
        const res  = await getSlots(selectedLotId);
        const data = res?.data ?? res ?? [];
        if (data.length > 0) {
          setSlots(data);
        }
      } catch { /* silent */ }
    }, 2000);
    return () => clearInterval(id);
  }, [selectedLotId]); // eslint-disable-line

  // Row grouping — 8 per row
  const COLS = 8;
  const rows = [];
  for (let i = 0; i < slots.length; i += COLS) rows.push(slots.slice(i, i + COLS));

  return (
    <div className="min-h-screen bg-[#0a0e1a] px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 mb-8">
        <div className="flex items-center gap-3">
          {/* Back button */}
          <button
            onClick={() => navigate('/login')}
            className="flex items-center justify-center w-9 h-9 rounded-xl bg-[#0f1629] border border-gray-700 hover:border-blue-500/50 hover:bg-blue-600/10 text-gray-400 hover:text-blue-400 transition-all"
            title="Back to login">
            <ArrowLeft size={16} />
          </button>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30">
                <LayoutDashboard size={16} className="text-blue-400" />
              </div>
              <h1 className="text-2xl font-extrabold text-white tracking-tight">Driver Dashboard</h1>
            </div>
            <p className="text-gray-400 text-sm">Real-time parking availability</p>
          </div>
        </div>
        <button
          onClick={() => load(selectedLotId)}
          disabled={loading}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard icon={ParkingSquare} label="Total Slots"    value={slots.length}     sub="Capacity"        iconBg="bg-blue-600/20"   iconColor="text-blue-400"   border="border-blue-800/40" />
        <StatCard icon={Car}           label="Occupied"       value={occupied.length}  sub={`${pct}% full`}  iconBg="bg-red-600/20"    iconColor="text-red-400"    border="border-red-800/40" />
        <StatCard icon={Zap}           label="Available"      value={available.length} sub="Ready now"       iconBg="bg-green-600/20"  iconColor="text-green-400"  border="border-green-800/40" />
        <StatCard icon={TrendingUp}    label="Occupancy"      value={pct}              sub="Percent"         iconBg="bg-purple-600/20" iconColor="text-purple-400" border="border-purple-800/40" />
      </div>

      <div className="grid xl:grid-cols-3 gap-6">
        {/* Parking Grid */}
        <div className="xl:col-span-2 rounded-2xl bg-[#0f1629] border border-gray-800 overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-800 flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-bold text-white text-lg">Parking Grid</h2>
            <div className="flex items-center gap-5 text-xs text-gray-400">
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-green-500/60 border border-green-500" />Available</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-500/60 border border-red-500" />Occupied</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-blue-500/60 border border-blue-400" />Selected</span>
            </div>
          </div>



          {/* Grid */}
          <div className="p-6">
            {loading ? (
              <div className="flex items-center justify-center h-40">
                <RefreshCw size={28} className="animate-spin text-blue-400" />
              </div>
            ) : slots.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-gray-600">
                <ParkingSquare size={40} className="mb-2 opacity-40" />
                <p className="text-sm">No slots found. Select a parking lot.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {rows.map((row, ri) => (
                  <div key={ri} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                    {row.map(slot => (
                      <Slot key={slot.id} slot={slot} recommended={null} selected={selected} onClick={setSelected} />
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Occupancy bar */}
          <div className="px-6 pb-5">
            <div className="flex justify-between text-xs text-gray-500 mb-1.5">
              <span>Occupancy</span><span>{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-gray-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${pct > 80 ? "bg-red-500" : pct > 50 ? "bg-yellow-500" : "bg-green-500"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          {/* Most Suitable Slot */}
          {recommended ? (
            <div className="rounded-2xl bg-[#0f1629] border border-green-700/40 p-5">
              <div className="flex items-center gap-2 mb-4">
                <div className="p-1.5 rounded-lg bg-green-600/20 border border-green-500/30">
                  <Navigation size={14} className="text-green-400" />
                </div>
                <h3 className="font-bold text-white text-sm">Most Suitable Slot</h3>
              </div>
              <div className="text-6xl font-extrabold text-green-400 text-center py-4 tracking-tight">
                {selected ? selected.slot_number : recommended.slot_number}
              </div>
              <p className="text-center text-xs text-gray-400 mb-1">
                {selected ? 'Your selected slot' : 'Best available from entrance'}
              </p>
              <p className="text-center text-xs text-green-500 font-medium mb-5">Available · Ready to park</p>
              <button
                onClick={() => {
                  const slot = selected ?? recommended;
                  setSelectedSlotForNav(slot);
                  navigate('/navigation');
                }}
                className="w-full flex items-center justify-center gap-2 bg-green-600 hover:bg-green-500 text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-green-900/30"
              >
                <Navigation size={16} />
                Navigate to Slot {selected ? selected.slot_number : recommended.slot_number}
              </button>
              {selected && (
                <button
                  onClick={() => setSelected(null)}
                  className="w-full mt-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-medium py-2 rounded-xl transition-all"
                >
                  Clear Selection
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0f1629] border border-gray-800 p-5 text-center">
              <ParkingSquare size={32} className="text-gray-700 mx-auto mb-2" />
              <p className="text-gray-500 text-sm">No available slots right now</p>
            </div>
          )}

          {/* Occupancy trend chart */}
          <div className="rounded-2xl bg-[#0f1629] border border-gray-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-800">
              <h3 className="font-bold text-white text-sm">Occupancy Trend</h3>
              <p className="text-xs text-gray-500 mt-0.5">Last 24 hours</p>
            </div>
            <div className="p-4">
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={history} margin={{ top: 4, right: 4, left: -28, bottom: 0 }}>
                  <defs>
                    <linearGradient id="occ" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" tick={{ fill: "#6b7280", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "#6b7280", fontSize: 10 }} axisLine={false} tickLine={false} domain={[0, 100]} />
                  <Tooltip content={<CT />} />
                  <Area type="monotone" dataKey="occupancy" stroke="#3b82f6" fill="url(#occ)" strokeWidth={2} name="Occupancy" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Lot selector */}
          {lots.length > 1 && (
            <div className="rounded-2xl bg-[#0f1629] border border-gray-800 p-5">
              <h3 className="font-bold text-white text-sm mb-3">Parking Lots</h3>
              {lots.map(lot => (
                <button key={lot.id} onClick={() => useStore.getState().setSelectedLotId(lot.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl text-sm mb-1.5 transition-all ${selectedLotId === lot.id ? "bg-blue-600/20 border border-blue-500/40 text-blue-300" : "hover:bg-gray-800 text-gray-400"}`}>
                  {lot.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
