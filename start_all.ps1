# ─── APMS v2 — Start All Services ────────────────────────────────────────────
# Run this once:  .\start_all.ps1
# Opens 3 separate windows: Backend | Frontend | CV Engine

$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host ""
Write-Host "  APMS v2  ---  Starting All Services" -ForegroundColor Cyan
Write-Host ""

# ── 1. Backend ────────────────────────────────────────────────────────────────
Write-Host "  [1/3] Backend  -> http://localhost:8000" -ForegroundColor Green
$backendCmd = "Set-Location `"$root\parking_backend`"; uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd

Start-Sleep -Seconds 3

# ── 2. Frontend ───────────────────────────────────────────────────────────────
Write-Host "  [2/3] Frontend -> http://localhost:5173" -ForegroundColor Blue
$frontendCmd = "Set-Location `"$root\parking_frontend`"; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCmd

Start-Sleep -Seconds 3

# ── 3. CV Engine ──────────────────────────────────────────────────────────────
Write-Host "  [3/3] CV Engine (YOLO) + MJPEG stream -> http://localhost:8080" -ForegroundColor Yellow
$cvCmd = "Set-Location `"$root\ParkingSystem`"; python main.py"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $cvCmd

Write-Host ""
Write-Host "  Done! Open browser: http://localhost:5173" -ForegroundColor Cyan
Write-Host ""
