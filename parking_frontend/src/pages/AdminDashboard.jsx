import { useState, useEffect, useRef } from "react";
import { PieChart, Pie, Cell } from "recharts";
import {
  ParkingSquare, Activity, Settings, TrendingUp,
  Camera, RefreshCw, Upload, Wifi, Monitor, Link,
  Video, CheckCircle,
} from "lucide-react";
import { getLots, getSlots, getAvailableVideos, getActiveVideo, switchVideo } from "../api/slots";
import useStore from "../store/useStore";

const MJPEG_URL = "http://localhost:8080/video_feed";

/* ── stat card ────────────────────────────────────────────────── */
function StatCard({ icon: Icon, label, value, sub, color }) {
  return (
    <div className={`rounded-2xl bg-[#0f1629] border ${color} p-5 flex flex-col gap-3`}>
      <div className="flex items-start justify-between">
        <Icon size={20} className={color.replace("border-", "text-").replace("/40", "")} />
        <span className="text-xs text-gray-600">{sub}</span>
      </div>
      <div>
        <p className="text-3xl font-extrabold text-white">{value}</p>
        <p className="text-sm text-gray-400 mt-0.5">{label}</p>
      </div>
    </div>
  );
}

/* ── source type button ───────────────────────────────────────── */
function SrcBtn({ id, icon: Icon, label, active, onClick }) {
  return (
    <button
      onClick={() => onClick(id)}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all border ${
        active
          ? "bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/20"
          : "bg-gray-900/60 border-gray-700 text-gray-400 hover:text-white hover:border-gray-600"
      }`}
    >
      <Icon size={14} />
      {label}
    </button>
  );
}

/* ── main ─────────────────────────────────────────────────────── */
const SOURCE_TYPES = [
  { id: "stream", icon: Wifi,    label: "MJPEG Stream" },
  { id: "rtsp",   icon: Link,    label: "RTSP / HLS"   },
  { id: "file",   icon: Upload,  label: "Video File"    },
  { id: "webcam", icon: Monitor, label: "Webcam"        },
];

export default function AdminDashboard() {
  const adminCamState    = useStore((s) => s.adminCamState);
  const setAdminCamState = useStore((s) => s.setAdminCamState);

  const [lots, setLots]   = useState([]);
  const [slots, setSlots] = useState([]);

  // source manager — initialise from persisted store
  const [sourceType,       setSourceTypeLocal]       = useState(adminCamState.sourceType);
  const [streamUrl,        setStreamUrlLocal]        = useState(adminCamState.streamUrl);
  const [rtspUrl,          setRtspUrlLocal]          = useState(adminCamState.rtspUrl);
  const [activeUrl,        setActiveUrlLocal]        = useState(adminCamState.activeUrl);
  const [activeLabel,      setActiveLabelLocal]      = useState(adminCamState.activeLabel);
  const [activeVideo,      setActiveVideoLocal]      = useState(adminCamState.activeVideo);
  const [serverVideoUrl,   setServerVideoUrlLocal]   = useState(adminCamState.serverVideoUrl);
  const [serverVideoName,  setServerVideoNameLocal]  = useState(adminCamState.serverVideoName);

  // helpers that update both local state AND persisted store
  const setSourceType      = (v) => { setSourceTypeLocal(v);       setAdminCamState({ sourceType: v }); };
  const setStreamUrl       = (v) => { setStreamUrlLocal(v);        setAdminCamState({ streamUrl: v }); };
  const setRtspUrl         = (v) => { setRtspUrlLocal(v);          setAdminCamState({ rtspUrl: v }); };
  const setActiveUrl       = (v) => { setActiveUrlLocal(v);        setAdminCamState({ activeUrl: v }); };
  const setActiveLabel     = (v) => { setActiveLabelLocal(v);      setAdminCamState({ activeLabel: v }); };
  const setActiveVideo     = (v) => { setActiveVideoLocal(v);      setAdminCamState({ activeVideo: v }); };
  const setServerVideoUrl  = (v) => { setServerVideoUrlLocal(v);   setAdminCamState({ serverVideoUrl: v }); };
  const setServerVideoName = (v) => { setServerVideoNameLocal(v);  setAdminCamState({ serverVideoName: v }); };

  // ephemeral (no persistence needed)
  const [fileUrl,         setFileUrl]         = useState(null);
  const [fileName,        setFileName]        = useState("");
  const [camKey,          setCamKey]          = useState(0);
  const [camError,        setCamError]        = useState(false);
  const [webcamOn,        setWebcamOn]        = useState(false);
  const [webcamErr,       setWebcamErr]       = useState("");
  const [availableVideos, setAvailableVideos] = useState([]);
  const [activeSwitching, setActiveSwitching] = useState(null);
  const [switchMsg,       setSwitchMsg]       = useState(null);
  const webcamRef    = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    getLots().then(r => {
      const ls = r?.data ?? r ?? [];
      setLots(ls);
      if (ls[0]) getSlots(ls[0].id).then(sr => setSlots(sr?.data ?? sr ?? [])).catch(() => {});
    }).catch(() => {});
    // Sync server's active_video.json into local + store state
    getActiveVideo().then(r => {
      if (r?.data) setActiveVideo(r.data);
    }).catch(() => {});
  }, []);  // eslint-disable-line

  // Lazy-load video list only when admin opens the Video File tab
  useEffect(() => {
    if (sourceType === "file" && availableVideos.length === 0) {
      getAvailableVideos().then(r => setAvailableVideos(r?.data ?? [])).catch(() => {});
    }
  }, [sourceType]); // eslint-disable-line

  // stop webcam when switching away
  useEffect(() => {
    if (sourceType !== "webcam" && webcamRef.current?.srcObject) {
      webcamRef.current.srcObject.getTracks().forEach(t => t.stop());
      webcamRef.current.srcObject = null;
      setWebcamOn(false);
    }
  }, [sourceType]);

  const startWebcam = async () => {
    setWebcamErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (webcamRef.current) {
        webcamRef.current.srcObject = stream;
        webcamRef.current.play();
      }
      setWebcamOn(true);
      setActiveLabel("Webcam · Browser camera");
    } catch {
      setWebcamErr("Could not access webcam. Check browser permissions.");
    }
  };

  const applySource = () => {
    setCamError(false);
    if (sourceType === "stream") {
      setActiveUrl(streamUrl);
      setActiveLabel(`MJPEG Stream · ${streamUrl}`);
      setCamKey(k => k + 1);
    } else if (sourceType === "rtsp") {
      setActiveUrl(rtspUrl);
      setActiveLabel(`RTSP/HLS · ${rtspUrl}`);
      setCamKey(k => k + 1);
    } else if (sourceType === "file") {
      setActiveLabel(`Video File · ${fileName}`);
      setCamKey(k => k + 1);
    } else if (sourceType === "webcam") {
      startWebcam();
    }
  };

  const handleFileChange = e => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    // Clear persisted server video so the local file takes priority
    setServerVideoUrl(null);
    setServerVideoName(null);
    setFileUrl(URL.createObjectURL(f));
    setFileName(f.name);
    setCamError(false);
    setCamKey(k => k + 1);
  };

  const handleSwitchVideo = async (videoName) => {
    if (!lots[0]) return;
    setActiveSwitching(videoName);
    setSwitchMsg(null);
    try {
      const res = await switchVideo(videoName, lots[0].id);
      const newActive = { video_name: videoName, ...(res?.data ?? {}) };
      setActiveVideo(newActive);

      // Serve the video directly from the backend (StaticFiles mount — supports range/seek)
      const vidUrl = `http://localhost:8000/api/videos/${videoName}`;
      setServerVideoUrl(vidUrl);
      setServerVideoName(videoName);

      // Switch feed to Video File tab — video element will play the backend URL
      setSourceType("file");
      setActiveLabel(`Server Video · ${videoName}`);
      setCamError(false);
      setCamKey(k => k + 1);
      setSwitchMsg({ ok: true, text: res?.message ?? `Switched to ${videoName}` });
      // Refresh slot count in stat cards
      getSlots(lots[0].id).then(sr => setSlots(sr?.data ?? sr ?? [])).catch(() => {});
    } catch (e) {
      setSwitchMsg({ ok: false, text: e?.response?.data?.detail ?? 'Switch failed — check backend logs' });
    } finally {
      setActiveSwitching(null);
    }
  };

  const occ   = slots.filter(s => s.is_occupied).length;
  const avail = slots.length - occ;
  const pct   = slots.length ? Math.round((occ / slots.length) * 100) : 0;

  const pieData = [
    { name: "Occupied",  value: occ   || 1 },
    { name: "Available", value: avail || 1 },
  ];

  return (
    <div className="min-h-screen bg-[#0a0e1a] px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4 mb-8">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="p-1.5 rounded-lg bg-purple-600/20 border border-purple-500/30">
              <Settings size={16} className="text-purple-400" />
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">Admin Dashboard</h1>
          </div>
          <p className="text-gray-400 text-sm">System analytics · Parking management</p>
        </div>
      </div>

      <div className="space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-3 gap-4">
          <StatCard icon={ParkingSquare} label="Total Slots" value={slots.length || "—"} sub="capacity"       color="border-blue-500/40"  />
          <StatCard icon={Activity}      label="Occupied"    value={occ}                 sub={`${pct}% full`} color="border-red-500/40"   />
          <StatCard icon={TrendingUp}    label="Available"   value={avail}               sub="free now"       color="border-green-500/40" />
        </div>

        <div className="grid xl:grid-cols-3 gap-6">
          {/* Camera column */}
          <div className="xl:col-span-2 space-y-4">

            {/* ── Source Manager ─────────────────────────────────── */}
            <div className="rounded-2xl bg-[#0f1629] border border-gray-800 p-5">
              <div className="flex items-center gap-2 mb-4">
                <Video size={15} className="text-blue-400" />
                <h3 className="font-bold text-white text-sm">Video Source</h3>
                <span className="ml-auto text-xs text-gray-600">Select the input for the CV engine</span>
              </div>

              {/* Type selector */}
              <div className="flex flex-wrap gap-2 mb-4">
                {SOURCE_TYPES.map(s => (
                  <SrcBtn key={s.id} id={s.id} icon={s.icon} label={s.label}
                    active={sourceType === s.id} onClick={setSourceType} />
                ))}
              </div>

              {/* Config inputs */}
              {sourceType === "stream" && (
                <div className="flex gap-2">
                  <input
                    value={streamUrl}
                    onChange={e => setStreamUrl(e.target.value)}
                    placeholder="http://localhost:8080/video_feed"
                    className="flex-1 bg-gray-900 border border-gray-700 text-white text-sm rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-600"
                  />
                  <button onClick={applySource}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-all">
                    <CheckCircle size={14} /> Apply
                  </button>
                </div>
              )}

              {sourceType === "rtsp" && (
                <div className="space-y-2">
                  <p className="text-xs text-amber-400/80 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
                    ⚠ Browsers cannot play raw RTSP. Enter an HLS (.m3u8) or transcoded HTTP stream URL from your relay server.
                  </p>
                  <div className="flex gap-2">
                    <input
                      value={rtspUrl}
                      onChange={e => setRtspUrl(e.target.value)}
                      placeholder="http://your-relay/stream.m3u8  or  rtsp://..."
                      className="flex-1 bg-gray-900 border border-gray-700 text-white text-sm rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-600"
                    />
                    <button onClick={applySource}
                      className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-all">
                      <CheckCircle size={14} /> Apply
                    </button>
                  </div>
                </div>
              )}

              {sourceType === "file" && (
                <div className="space-y-4">
                  {/* ── Server videos ── */}
                  <div>
                    {availableVideos.length === 0 ? (
                      <p className="text-xs text-gray-600 italic">No videos with matching slot definitions found on server.</p>
                    ) : (
                      <div className="space-y-2">
                        {availableVideos.map(v => {
                          const isActive  = activeVideo?.video_name === v.video_name;
                          const isLoading = activeSwitching === v.video_name;
                          return (
                            <div
                              key={v.video_name}
                              className={`flex items-center justify-between rounded-xl px-4 py-3 border transition-all ${
                                isActive
                                  ? "bg-green-500/10 border-green-500/40"
                                  : "bg-gray-900/60 border-gray-700 hover:border-gray-600"
                              }`}
                            >
                              <div>
                                <p className={`text-sm font-semibold ${isActive ? "text-green-400" : "text-white"}`}>
                                  {v.video_name}
                                </p>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  {v.slot_count} slots · {v.size_mb} MB
                                </p>
                              </div>
                              {isActive ? (
                                <span className="flex items-center gap-1.5 text-xs font-bold text-green-400">
                                  <CheckCircle size={13} /> Active
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleSwitchVideo(v.video_name)}
                                  disabled={!!activeSwitching}
                                  className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold px-4 py-2 rounded-lg transition-all"
                                >
                                  {isLoading
                                    ? <><RefreshCw size={12} className="animate-spin" /> Switching…</>
                                    : <><Upload size={12} /> Load</>
                                  }
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {switchMsg && (
                      <div className={`text-xs px-3 py-2 rounded-lg border font-medium mt-2 ${
                        switchMsg.ok
                          ? "bg-green-500/10 border-green-500/30 text-green-400"
                          : "bg-red-500/10  border-red-500/30  text-red-400"
                      }`}>
                        {switchMsg.ok ? "✅ " : "❌ "}{switchMsg.text}
                        {switchMsg.ok && <span className="ml-2 text-gray-400">· Video now playing in Live Camera Feed below</span>}
                      </div>
                    )}
                  </div>

                  {/* ── Local browser preview ── */}
                  <div className="border-t border-gray-800 pt-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <input ref={fileInputRef} type="file" accept="video/*"
                        onChange={handleFileChange} className="hidden" />
                      <button onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-300 text-sm font-medium px-4 py-2.5 rounded-xl transition-all">
                        <Upload size={14} /> Browse Video File
                      </button>
                      {fileName && (
                        <>
                          <span className="text-sm text-green-400 font-medium truncate max-w-xs">{fileName}</span>
                          <button onClick={applySource}
                            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-all ml-auto">
                            <CheckCircle size={14} /> Preview
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {sourceType === "webcam" && (
                <div className="flex items-center gap-3 flex-wrap">
                  <button onClick={applySource}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-all">
                    <Monitor size={14} /> {webcamOn ? "Restart Webcam" : "Start Webcam"}
                  </button>
                  {webcamErr && <p className="text-xs text-red-400">{webcamErr}</p>}
                  {webcamOn  && (
                    <span className="text-xs text-green-400 font-semibold flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />Webcam active
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* ── Live Camera Feed ────────────────────────────────── */}
            <div className="rounded-2xl bg-[#0f1629] border border-gray-800 overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-blue-600/20 border border-blue-500/30">
                    <Camera size={14} className="text-blue-400" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-sm">Live Camera Feed</h3>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-blue-500/15 border border-blue-500/30 text-blue-300 px-1.5 py-0.5 rounded-md">
                        YOLOv8-Large
                      </span>
                      <span className="text-[10px] text-gray-500 truncate max-w-xs">{activeLabel}</span>
                    </div>
                  </div>
                </div>
                {sourceType !== "webcam" && (
                  <button
                    onClick={() => { setCamError(false); setCamKey(k => k + 1); }}
                    className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg transition-all border border-gray-700"
                  >
                    <RefreshCw size={12} /> Reload
                  </button>
                )}
              </div>

              <div className="relative bg-black aspect-video flex items-center justify-center">
                {/* Webcam */}
                <video
                  ref={webcamRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-contain ${sourceType === "webcam" && webcamOn ? "block" : "hidden"}`}
                />

                {/* Video file — server URL (persisted) takes priority over local blob */}
                {sourceType === "file" && (serverVideoUrl || fileUrl) && (
                  <video
                    key={`file-${camKey}-${serverVideoUrl || fileUrl}`}
                    src={serverVideoUrl || fileUrl}
                    autoPlay
                    loop
                    className="w-full h-full object-contain"
                    onError={() => setCamError(true)}
                  />
                )}

                {/* MJPEG / HLS stream */}
                {(sourceType === "stream" || sourceType === "rtsp") && !camError && (
                  <img
                    key={camKey}
                    src={activeUrl}
                    alt="Live parking camera"
                    onError={() => setCamError(true)}
                    className="w-full h-full object-contain"
                  />
                )}

                {/* Error state */}
                {(sourceType === "stream" || sourceType === "rtsp") && camError && (
                  <div className="flex flex-col items-center gap-3 text-center px-6">
                    <Camera size={40} className="text-gray-700" />
                    <p className="text-gray-400 font-semibold text-sm">Stream not available</p>
                    <p className="text-gray-600 text-xs font-mono">{activeUrl || "No URL set"}</p>
                    <button
                      onClick={() => { setCamError(false); setCamKey(k => k + 1); }}
                      className="mt-1 flex items-center gap-2 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 text-xs font-semibold px-4 py-2 rounded-lg border border-blue-500/30 transition-all"
                    >
                      <RefreshCw size={12} /> Retry
                    </button>
                  </div>
                )}

                {/* File video error state */}
                {sourceType === "file" && camError && (serverVideoUrl || fileUrl) && (
                  <div className="flex flex-col items-center gap-3 text-center px-6">
                    <Camera size={40} className="text-gray-700" />
                    <p className="text-gray-400 font-semibold text-sm">Video not available</p>
                    <p className="text-gray-600 text-xs font-mono">{serverVideoUrl || fileUrl}</p>
                    <button
                      onClick={() => { setCamError(false); setCamKey(k => k + 1); }}
                      className="mt-1 flex items-center gap-2 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 text-xs font-semibold px-4 py-2 rounded-lg border border-blue-500/30 transition-all"
                    >
                      <RefreshCw size={12} /> Retry
                    </button>
                  </div>
                )}

                {/* Placeholder states */}
                {sourceType === "file" && !serverVideoUrl && !fileUrl && (
                  <div className="flex flex-col items-center gap-3 text-center px-6">
                    <Upload size={40} className="text-gray-700" />
                    <p className="text-gray-400 font-semibold text-sm">No video file loaded</p>
                    <p className="text-gray-600 text-xs">Choose a file from the Source panel above</p>
                  </div>
                )}

                {sourceType === "webcam" && !webcamOn && (
                  <div className="flex flex-col items-center gap-3 text-center px-6">
                    <Monitor size={40} className="text-gray-700" />
                    <p className="text-gray-400 font-semibold text-sm">Webcam not started</p>
                    <p className="text-gray-600 text-xs">Click "Start Webcam" in the Source panel above</p>
                  </div>
                )}


              </div>
            </div>
          </div>

          {/* ── Right Panel ─────────────────────────────────────── */}
          <div className="space-y-4">

            {/* Occupancy ring */}
            <div className="rounded-2xl bg-[#0f1629] border border-gray-800 p-5 flex flex-col items-center">
              <p className="text-xs text-gray-500 font-semibold uppercase tracking-widest mb-4">Live Occupancy</p>
              <div className="relative">
                <PieChart width={160} height={160}>
                  <Pie data={pieData} cx={75} cy={75} innerRadius={52} outerRadius={72}
                    paddingAngle={3} dataKey="value" strokeWidth={0} startAngle={90} endAngle={-270}>
                    <Cell fill="#ef4444" />
                    <Cell fill="#22c55e" />
                  </Pie>
                </PieChart>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-3xl font-extrabold text-white">{pct}%</span>
                  <span className="text-[10px] text-gray-500 mt-0.5">in use</span>
                </div>
              </div>
              <div className="flex gap-6 mt-3 w-full justify-center">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0" />
                  <div>
                    <p className="text-[10px] text-gray-500">Occupied</p>
                    <p className="text-lg font-extrabold text-red-400 leading-none">{occ}</p>
                  </div>
                </div>
                <div className="w-px bg-gray-800" />
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-green-500 flex-shrink-0" />
                  <div>
                    <p className="text-[10px] text-gray-500">Available</p>
                    <p className="text-lg font-extrabold text-green-400 leading-none">{avail}</p>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}




