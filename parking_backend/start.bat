@echo off
title Smart Parking Backend

echo ========================================
echo   SMART PARKING BACKEND STARTING...
echo ========================================

:: Start PostgreSQL service if not running
echo [1/3] Starting PostgreSQL...
net start postgresql-x64-16 >nul 2>&1
echo       PostgreSQL OK

:: Go to backend folder
cd /d "%~dp0"

:: Set UTF8 so no emoji errors
set PYTHONUTF8=1

:: Open browser after 4 seconds in background
echo [2/3] Opening browser...
start "" timeout /t 4 >nul & start "" "http://localhost:8000/docs"

:: Start the server (this stays open, shows live logs)
echo [3/3] Starting FastAPI server...
echo ========================================
echo   Server: http://localhost:8000
echo   Docs:   http://localhost:8000/docs
echo   Press CTRL+C to stop
echo ========================================
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

pause
