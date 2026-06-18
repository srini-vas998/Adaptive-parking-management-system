import { useState, useRef, useEffect } from "react";
import { Camera, RefreshCw, Maximize2, Activity, AlertCircle, CheckCircle, ExternalLink } from "lucide-react";

const STREAM = "http://localhost:8080/video_feed";

const MOCK_DETECTIONS = [
  { slot: "A1", status: "Occupied",  conf: 97, model: "YOLOv8" },
  { slot: "A3", status: "Occupied",  conf: 94, model: "YOLOv8" },
  { slot: "B2", status: "Available", conf: 99, model: "YOLOv8" },
  { slot: "B4", status: "Occupied",  conf: 91, model: "YOLOv8" },
  { slot: "C1", status: "Available", conf: 98, model: "YOLOv8" },
  { slot: "C3", status: "Occupied",  conf: 88, model: "YOLOv8" },
  { slot: "D2", status: "Available", conf: 96, model: "YOLOv8" },
];

export default function CameraPage() {
  const [key, setKey] = useState(0);
  const [error, setError] = useState(false);
  const [fps, setFps] = useState("—");
  const containerRef = useRef();

  // Simulate FPS counter
  useEffect(() => {
    if (error) return;
    const t = setInterval(() => setFps((25 + Math.round(Math.random() * 5)).toString()), 1500);
    return () => clearInterval(t);
  }, [error]);

  const occ  = MOCK_DETECTIONS.filter(d => d.status === "Occupied").length;
  const free = MOCK_DETECTIONS.filter(d => d.status === "Available").length;

  return (
    <div className="min-h-screen bg-[#0a0e1a] px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="p-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30">
              <Camera size={16} className="text-blue-400" />
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">Live Camera Feed</h1>
          </div>
          <p className="text-gray-400 text-sm">YOLOv8 real-time slot detection · MJPEG stream</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => { setError(false); setKey(k => k+1); }}
            className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium px-4 py-2.5 rounded-xl border border-gray-700 transition-all">
            <RefreshCw size={14} /> Reload
          </button>
          <a href={STREAM} target="_blank" rel="noreferrer"
            className="flex items-center gap-2 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 text-sm font-medium px-4 py-2.5 rounded-xl border border-blue-500/30 transition-all">
            <ExternalLink size={14} /> Open Stream
          </a>
        </div>
      </div>

      <div className="grid xl:grid-cols-3 gap-6">
        {/* Feed */}
        <div className="xl:col-span-2" ref={containerRef}>
          <div className="rounded-2xl bg-[#0f1629] border border-gray-800 overflow-hidden">
            {/* Bar */}
            <div className="px-5 py-3 border-b border-gray-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-lg shadow-red-500/50" />
                <div className="w-2.5 h-2.5 rounded-full bg-yellow-500" />
                <div className="w-2.5 h-2.5 rounded-full bg-green-500" />
                <span className="text-sm font-semibold text-white ml-2">Camera 01 — Overview</span>
              </div>
              <div className="flex items-center gap-4">
                {!error && (
                  <span className="text-xs text-gray-500">{fps} fps</span>
                )}
                <span className={`flex items-center gap-1.5 text-xs font-bold ${error ? "text-red-400" : "text-green-400"}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${error ? "bg-red-400" : "bg-green-400 animate-pulse"}`} />
                  {error ? "OFFLINE" : "LIVE"}
                </span>
                <button onClick={() => containerRef.current?.requestFullscreen()} className="text-gray-600 hover:text-gray-300 transition-colors">
                  <Maximize2 size={15} />
                </button>
              </div>
            </div>

            {/* Stream */}
            <div className="relative bg-black" style={{ minHeight: 380 }}>
              {error ? (
                <div className="flex flex-col items-center justify-center h-96 text-center p-8 gap-5">
                  <div className="p-5 rounded-2xl bg-gray-900 border border-gray-700">
                    <Camera size={44} className="text-gray-600" />
                  </div>
                  <div>
                    <p className="text-white font-bold text-lg">Camera feed unavailable</p>
                    <p className="text-gray-500 text-sm mt-1 max-w-sm">Start the CV engine on port 8080 to enable the live stream</p>
                    <div className="mt-3 rounded-lg bg-gray-900 border border-gray-800 px-4 py-2 inline-block">
                      <code className="text-blue-400 text-xs">cd ParkingSystem &amp;&amp; python main.py</code>
                    </div>
                  </div>
                  <button onClick={() => { setError(false); setKey(k => k+1); }}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-8 py-2.5 rounded-xl transition-all text-sm">
                    Retry Connection
                  </button>
                </div>
              ) : (
                <>
                  <img key={key} src={STREAM} alt="Live parking feed"
                    className="w-full object-contain"
                    style={{ maxHeight: 520, display: "block" }}
                    onError={() => setError(true)}
                  />
                  {/* HUD overlays */}
                  <div className="absolute top-3 left-3 flex items-center gap-2 bg-black/70 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-white/10">
                    <Activity size={12} className="text-green-400" />
                    <span className="text-xs text-green-400 font-bold">YOLOv8 Active</span>
                  </div>
                  <div className="absolute top-3 right-3 bg-black/70 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-white/10">
                    <span className="text-xs text-gray-300 font-mono">{new Date().toLocaleTimeString()}</span>
                  </div>
                  <div className="absolute bottom-3 left-3 flex gap-3">
                    <div className="bg-black/70 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-white/10 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-red-500" />
                      <span className="text-xs text-gray-300">{occ} Occupied</span>
                    </div>
                    <div className="bg-black/70 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-white/10 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-green-500" />
                      <span className="text-xs text-gray-300">{free} Free</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-5">
          {/* Detection list */}
          <div className="rounded-2xl bg-[#0f1629] border border-gray-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between">
              <h3 className="font-bold text-white flex items-center gap-2">
                <Activity size={15} className="text-blue-400" /> ML Detections
              </h3>
              <span className="text-xs text-gray-600">{MOCK_DETECTIONS.length} slots</span>
            </div>
            <div className="p-3 space-y-2">
              {MOCK_DETECTIONS.map(d => (
                <div key={d.slot} className="flex items-center justify-between rounded-xl bg-gray-900/60 border border-gray-800/60 px-3 py-2.5">
                  <div className="flex items-center gap-3">
                    {d.status === "Occupied"
                      ? <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
                      : <CheckCircle size={15} className="text-green-400 flex-shrink-0" />}
                    <div>
                      <p className="text-sm font-semibold text-white">Slot {d.slot}</p>
                      <p className={`text-xs font-medium ${d.status === "Occupied" ? "text-red-400" : "text-green-400"}`}>{d.status}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-white">{d.conf}%</p>
                    <p className="text-[10px] text-gray-600">{d.model}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-4 pb-3">
              <p className="text-[10px] text-gray-700 text-center">* Sample data · Connect CV engine for live detections</p>
            </div>
          </div>

          {/* Stream info */}
          <div className="rounded-2xl bg-[#0f1629] border border-gray-800 p-5 space-y-3">
            <h3 className="font-bold text-white text-sm">Stream Info</h3>
            {[
              ["Model", "YOLOv8-Large"],
              ["Format", "MJPEG"],
              ["Stream URL", ":8080/video_feed"],
              ["Backend push", ":8000/api/occupancy"],
              ["Confidence threshold", "0.85"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between items-center py-1 border-b border-gray-800/60 last:border-0">
                <span className="text-xs text-gray-500">{k}</span>
                <span className={`text-xs font-mono ${v.startsWith(":") ? "text-blue-400" : "text-gray-300"}`}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
