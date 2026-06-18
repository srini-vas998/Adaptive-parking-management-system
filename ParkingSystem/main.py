"""
Parking Management System - FINAL VERSION
With backend integration via FastAPI + active_video.json hot-swap
+ MJPEG HTTP stream at http://localhost:8080/video_feed
"""

import argparse
import json
import sys
import threading
import cv2
import requests
from pathlib import Path
from flask import Flask, Response
from video_source_manager import VideoSourceManager
from smart_slot_detector import SmartSlotDetector
from parking_analyzer import ParkingAnalyzer
import config

# ═══════════════════════════════════════════
# MJPEG STREAM SERVER  (runs in background thread)
# Serves annotated frames at http://localhost:8080/video_feed
# ═══════════════════════════════════════════

_latest_frame_jpg = None          # shared between CV loop and Flask
_frame_lock       = threading.Lock()

flask_app = Flask(__name__)

@flask_app.route("/video_feed")
def video_feed():
    def generate():
        import time
        while True:
            with _frame_lock:
                jpg = _latest_frame_jpg
            if jpg is not None:
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + jpg + b"\r\n"
                )
            time.sleep(0.033)   # ~30 fps cap
    return Response(
        generate(),
        mimetype="multipart/x-mixed-replace; boundary=frame",
        headers={"Access-Control-Allow-Origin": "*"},
    )

@flask_app.route("/")
def index():
    return '<html><body style="margin:0"><img src="/video_feed" style="width:100%"></body></html>'

def _start_mjpeg_server():
    import logging
    log = logging.getLogger("werkzeug")
    log.setLevel(logging.ERROR)          # silence Flask request logs
    flask_app.run(host="0.0.0.0", port=8080, threaded=True, use_reloader=False)

def push_frame(frame):
    """Encode frame as JPEG and store for Flask to serve."""
    global _latest_frame_jpg
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
    if ok:
        with _frame_lock:
            _latest_frame_jpg = buf.tobytes()

# Start MJPEG server in daemon thread
_server_thread = threading.Thread(target=_start_mjpeg_server, daemon=True)
_server_thread.start()
print("📡 MJPEG stream  : http://localhost:8080/video_feed")

# ═══════════════════════════════════════════
# BACKEND SETTINGS
# Change these to match your FastAPI backend
# ═══════════════════════════════════════════
BACKEND_URL  = "http://localhost:8000"
API_KEY      = "cv-engine-secret-key"
LOT_ID       = "1950cfa7-a98b-4145-a3d2-f6a05a634e73"   # default lot UUID
SEND_EVERY_N = 10                 # send to backend every N frames


def send_to_backend(lot_id, occupancy, fps):
    """
    Send occupancy results to FastAPI backend.
    Called every SEND_EVERY_N frames.
    Does not crash CV engine if backend is down.
    """
    try:
        payload = {
            "lot_id": lot_id,
            "fps":    round(fps, 2),
            "slots": [
                {
                    "slot_number": i + 1,
                    "is_occupied": bool(occ),
                    "confidence":  0.90
                }
                for i, occ in enumerate(occupancy)
            ]
        }
        response = requests.post(
            f"{BACKEND_URL}/api/occupancy/update",
            json=payload,
            headers={"X-API-Key": API_KEY},
            timeout=1
        )
        if response.status_code == 200:
            pass  # success — silent
        else:
            print(f"⚠️  Backend error: {response.status_code}")

    except requests.exceptions.ConnectionError:
        pass  # backend not running — ignore silently
    except Exception as e:
        print(f"⚠️  Backend send failed: {e}")


def apply_cli_video_override():
    """Allow launching with a specific video file.

    Example:
      python main.py --video parking_video_fixed3.mp4
      python main.py --video C:/full/path/to/video.mp4
    """
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--video", type=str, default=None)
    parser.add_argument("--use-active-json", action="store_true")
    args, _ = parser.parse_known_args()

    if args.use_active_json:
        config.USE_ACTIVE_VIDEO_JSON = True

    if not args.video:
        return

    raw = Path(args.video.strip().strip('"'))
    candidates = []
    if raw.is_absolute():
        candidates.append(raw)
    else:
        candidates.append((Path.cwd() / raw).resolve())
        candidates.append((Path(__file__).resolve().parent.parent / "data" / raw).resolve())

    selected = next((p for p in candidates if p.exists()), None)
    if selected is None:
        print(f"❌ Video file not found: {args.video}")
        for c in candidates:
            print(f"   Checked: {c}")
        sys.exit(1)

    config.ACTIVE_SOURCE = "file"
    config.USE_ACTIVE_VIDEO_JSON = False
    config.VIDEO_SOURCES.setdefault("file", {})["path"] = str(selected)
    config.SLOT_DATA_PATH = f"slots_{selected.stem}.json"

    print(f"🎯 CLI video     : {selected.name}")
    print(f"📂 Slot file     : {config.SLOT_DATA_PATH}")


# ═══════════════════════════════════════════
# ACTIVE VIDEO WATCHER
# Admin writes active_video.json via the web UI.
# CV engine picks it up automatically.
# ═══════════════════════════════════════════

ACTIVE_JSON = Path(__file__).parent / "active_video.json"


def read_active_config():
    """Read active_video.json if it exists, else return None."""
    if ACTIVE_JSON.exists():
        try:
            return json.loads(ACTIVE_JSON.read_text())
        except Exception:
            return None
    return None


def apply_active_config():
    """Select input video path.

    If USE_ACTIVE_VIDEO_JSON is True, active_video.json overrides config.py.
    If False, keep config.py video path exactly as set by the user.
    """
    use_active_json = getattr(config, "USE_ACTIVE_VIDEO_JSON", False)

    if not use_active_json:
        cfg_path = config.VIDEO_SOURCES.get("file", {}).get("path", "")
        cfg_name = Path(cfg_path).name if cfg_path else "unknown"
        print(f"🎬 Config video  : {cfg_name}")
        print(f"📂 Slot file     : {config.SLOT_DATA_PATH}")
        return None

    active = read_active_config()
    if active and active.get("video_path"):
        config.VIDEO_SOURCES["file"]["path"] = active["video_path"]
        config.ACTIVE_SOURCE = "file"
        # Also update SLOT_DATA_PATH so SmartSlotDetector uses the matching JSON
        if active.get("slot_json"):
            config.SLOT_DATA_PATH = active["slot_json"]
        else:
            # Derive from video name
            import os as _os
            basename = _os.path.splitext(active["video_name"])[0]
            config.SLOT_DATA_PATH = f"slots_{basename}.json"
        print(f"🎬 Active video  : {active['video_name']}  ({active.get('slot_count', '?')} slots)")
        print(f"📂 Slot file     : {config.SLOT_DATA_PATH}")
        return active

    cfg_path = config.VIDEO_SOURCES.get("file", {}).get("path", "")
    cfg_name = Path(cfg_path).name if cfg_path else "unknown"
    print(f"🎬 Config video  : {cfg_name}")
    print(f"📂 Slot file     : {config.SLOT_DATA_PATH}")
    return None


# ═══════════════════════════════════════════
# STARTUP
# ═══════════════════════════════════════════

print("\n" + "="*70)
print("🚗 PARKING MANAGEMENT SYSTEM")
print("="*70)

apply_cli_video_override()


# ═══════════════════════════════════════════
# OUTER RESTART LOOP
# Runs again whenever admin switches the video
# ═══════════════════════════════════════════
while True:

    # ── Apply active_video.json config (if any) ──────────────────────────────
    apply_active_config()
    active_mtime = ACTIVE_JSON.stat().st_mtime if ACTIVE_JSON.exists() else 0
    video_switched = False

    # ── Connect video source ──────────────────────────────────────────────────
    print("🔌 Connecting to video source...")
    src = VideoSourceManager()
    try:
        connected = src.connect()
        if not connected:
            input("Press Enter to exit...")
            exit()
        print("✅ Connected!")
    except Exception as e:
        print(f"❌ Video error: {e}")
        input("Press Enter to exit...")
        exit()

# ═══════════════════════════════════════════
    # SLOT LOADING
    # ═══════════════════════════════════════════

    det = SmartSlotDetector()

    if det.load_slots():
        slots = det.get_slots()
        print(f"✅ Loaded {len(slots)} slots from {config.SLOT_DATA_PATH}")
    else:
        print("🔍 No slot file found — detecting slots automatically...")
        try:
            slots = det.detect_slots_from_video(src)
        except Exception as e:
            print(f"❌ Detection error: {e}")
            import traceback
            traceback.print_exc()
            input("Press Enter to exit...")
            exit()

        if not slots or len(slots) == 0:
            print("❌ No slots detected!")
            print("   Tip: Run python slot_editor.py to draw slots manually")
            input("Press Enter to exit...")
            exit()

        # Show detection preview
        src.release()
        src2 = VideoSourceManager()
        src2.connect()
        ret, frame = src2.read_frame()
        if ret and frame is not None:
            vis = det.visualize_detection(frame)
            cv2.imshow("DETECTED SLOTS - Press ANY KEY", vis)
            print("\n👀 Press ANY KEY to start monitoring...")
            cv2.waitKey(0)
            cv2.destroyAllWindows()
        src2.release()

        # Reconnect for monitoring
        src = VideoSourceManager()
        src.connect()

    # ═══════════════════════════════════════════
    # ANALYZER INIT
    # ═══════════════════════════════════════════

    print(f"\n🤖 Initializing analyzer with {len(slots)} slots...")
    try:
        ana = ParkingAnalyzer(slots)
    except Exception as e:
        print(f"❌ Analyzer error: {e}")
        input("Press Enter to exit...")
        exit()

    # ═══════════════════════════════════════════
    # MAIN MONITORING LOOP
    # ═══════════════════════════════════════════

    print("\n" + "="*70)
    print("▶️  LIVE MONITORING STARTED")
    print("="*70)
    if getattr(config, "USE_ACTIVE_VIDEO_JSON", False):
        print("Controls: ESC=Exit | P=Pause | R=Re-detect slots | Admin switches auto-reload")
    else:
        print("Controls: ESC=Exit | P=Pause | R=Re-detect slots")
        print("Mode    : config.py video path (active_video.json override OFF)")
    print(f"Backend : {BACKEND_URL}")
    print(f"Lot ID  : {LOT_ID}")
    print("="*70 + "\n")

    frame_num = 0
    paused    = False

    try:
        while True:
            if not paused:
                ret, frame = src.read_frame()

                if not ret or frame is None:
                    print("🔄 Video ended — restarting...")
                    src.release()
                    src = VideoSourceManager()
                    src.connect()
                    continue

                frame_num += 1

                # Analyze frame
                result = ana.analyze_frame(frame)

                if result and result["frame"] is not None:

                    # Print stats every 30 frames
                    if frame_num % 30 == 0:
                        print(f"📊 Frame {frame_num:5d} | "
                              f"Occupied: {result['occupied']:2d}/"
                              f"{result['total']:2d} | "
                              f"Empty: {result['empty']:2d} | "
                              f"FPS: {result['fps']:.1f}")

                    # Send to backend every N frames
                    if frame_num % SEND_EVERY_N == 0:
                        send_to_backend(
                            lot_id   = LOT_ID,
                            occupancy= result["occupancy"],
                            fps      = result["fps"]
                        )

                    # ── Check for admin video-switch every 150 frames ─────────
                    if (getattr(config, "USE_ACTIVE_VIDEO_JSON", False) and
                            frame_num % 150 == 0 and ACTIVE_JSON.exists()):
                        new_mtime = ACTIVE_JSON.stat().st_mtime
                        if new_mtime > active_mtime:
                            print("\n🔁 Admin switched video — reloading CV engine...")
                            video_switched = True

                    if video_switched:
                        break

                    # ── Upscale to 1280x720 ──────────────────────────────────
                    DISP_W, DISP_H = 1280, 720
                    orig_h, orig_w = result["frame"].shape[:2]
                    display = cv2.resize(result["frame"], (DISP_W, DISP_H),
                                         interpolation=cv2.INTER_LINEAR)

                    # ── Draw YOLO boxes ON THE UPSCALED FRAME ───────────────
                    # Boxes drawn here (not on tiny source frame) so lines
                    # are thick and clearly visible after resize
                    scale_x = DISP_W / orig_w
                    scale_y = DISP_H / orig_h
                    for (bx1, by1, bx2, by2, bconf) in result.get("boxes", []):
                        dx1 = int(bx1 * scale_x)
                        dy1 = int(by1 * scale_y)
                        dx2 = int(bx2 * scale_x)
                        dy2 = int(by2 * scale_y)
                        # Black outer shadow
                        cv2.rectangle(display, (dx1-3, dy1-3), (dx2+3, dy2+3),
                                      (0, 0, 0), 6)
                        # Bright cyan detection box
                        cv2.rectangle(display, (dx1, dy1), (dx2, dy2),
                                      (0, 255, 255), 3)
                        # Label background + text
                        lbl = f"car {bconf:.2f}"
                        (tw, th), _ = cv2.getTextSize(
                            lbl, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
                        cv2.rectangle(display,
                                      (dx1, dy1 - th - 8),
                                      (dx1 + tw + 6, dy1),
                                      (0, 0, 0), -1)
                        cv2.putText(display, lbl,
                                    (dx1 + 3, dy1 - 4),
                                    cv2.FONT_HERSHEY_SIMPLEX,
                                    0.55, (0, 255, 255), 2)

                    # Detection count banner (top right)
                    n_det = len(result.get("boxes", []))
                    banner = f"YOLO: {n_det} vehicles"
                    cv2.rectangle(display, (DISP_W-200, 0), (DISP_W, 30), (0,0,0), -1)
                    cv2.putText(display, banner, (DISP_W-195, 22),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 255), 2)

                    cv2.putText(display, f"Frame: {frame_num}",
                                (DISP_W-200, 55),
                                cv2.FONT_HERSHEY_SIMPLEX,
                                0.5, (255, 255, 255), 1)

                    push_frame(display)
                    cv2.imshow("Parking Management System", display)
                else:
                    display = cv2.resize(frame, (1280, 720),
                                         interpolation=cv2.INTER_LINEAR)
                    push_frame(display)
                    cv2.imshow("Parking Management System", display)

            # Keyboard controls
            key = cv2.waitKey(1) & 0xFF

            if key == 27:               # ESC — exit
                print("\n👋 Exiting...")
                video_switched = False
                break

            elif key == ord('p'):       # P — pause/resume
                paused = not paused
                print("⏸️  PAUSED" if paused else "▶️  RESUMED")

            elif key == ord('r'):       # R — re-detect slots
                print("\n🔄 Re-detecting slots...")
                src.release()
                src = VideoSourceManager()
                src.connect()
                slots = det.detect_slots_from_video(src)
                if slots:
                    ana = ParkingAnalyzer(slots)
                    src.release()
                    src = VideoSourceManager()
                    src.connect()
                    frame_num = 0
                    print(f"✅ Re-detected {len(slots)} slots")

    except KeyboardInterrupt:
        print("\n⚠️  Interrupted by user")
        video_switched = False
    except Exception as e:
        print(f"\n❌ Runtime error: {e}")
        import traceback
        traceback.print_exc()
        video_switched = False
    finally:
        src.release()
        cv2.destroyAllWindows()

    # ── Outer loop decision ────────────────────────────────────────────────────
    if video_switched:
        print("🔁 Restarting with new video...\n")
        continue               # go back to top of while True → re-read active_video.json
    else:
        print("\n✅ System stopped")
        input("Press Enter to exit...")
        break                  # exit outer loop