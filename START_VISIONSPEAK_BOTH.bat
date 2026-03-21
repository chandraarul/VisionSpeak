@echo off
REM VisionSpeak - Complete Startup for ML Models + Narration + OCR
REM Windows startup script - starts both Python ML Server and Node.js Backend
REM This ensures models are loaded and OCR works properly

color 0B
title VisionSpeak - Startup

echo.
echo ============================================================
echo   VisionSpeak - Complete Application Startup
echo ============================================================
echo.
echo   This will start:
echo   1. Python ML Server on http://localhost:5000
echo   2. Node.js Backend on http://localhost:3000
echo.
echo   Both services are required for:
echo   - Narration with emotion/tone analysis (ML models)
echo   - OCR for images and PDFs (enhanced extraction)
echo.
echo ============================================================
echo.

REM Check if Python is installed
echo [Checking dependencies...]
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3 is not installed or not in PATH
    echo Please install Python from https://www.python.org/
    echo Make sure to select "Add Python to PATH" during installation
    pause
    exit /b 1
)

REM Check if Node.js is installed
node --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH
    echo Please install Node.js from https://nodejs.org/
    echo Make sure to select "Add to PATH" during installation
    pause
    exit /b 1
)

echo [OK] Python found: 
python --version

echo [OK] Node.js found:
node --version

echo.
echo [Step 1] Checking virtual environment...
if not exist "venv" (
    echo [Creating virtual environment...]
    python -m venv venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment
        pause
        exit /b 1
    )
    echo [OK] Virtual environment created
) else (
    echo [OK] Virtual environment already exists
)

echo.
echo [Step 2] Installing Python dependencies...
call venv\Scripts\activate.bat
pip install -q -r requirements.txt >nul 2>&1
if errorlevel 1 (
    echo [WARNING] Some Python dependencies may not be installed
    echo Attempting to continue...
) else (
    echo [OK] Python dependencies ready
)

echo.
echo [Step 3] Checking Node.js dependencies...
if not exist "node_modules" (
    echo [Installing Node.js packages...]
    call npm install >nul 2>&1
    if errorlevel 1 (
        echo [WARNING] Failed to install node modules
        pause
        exit /b 1
    )
    echo [OK] Node.js packages installed
) else (
    echo [OK] Node.js packages already installed
)

echo.
echo ============================================================
echo   STARTING SERVICES...
echo ============================================================
echo.

REM Start ML Server in new window
echo [Starting Python ML Server...]
start "VisionSpeak - ML Server" cmd /k "venv\Scripts\activate.bat & python ml_server.py"

REM Give ML server time to initialize
echo [Waiting for ML Server to initialize...]
timeout /t 4 /nobreak

REM Start Node.js Backend in new window
echo [Starting Node.js Backend...]
start "VisionSpeak - Node Backend" cmd /k "npm start"

REM Give Node.js time to start
timeout /t 3 /nobreak

echo.
echo ============================================================
echo   STARTUP COMPLETE
echo ============================================================
echo.
echo   Services should now be running:
echo   - ML Server: http://localhost:5000/health
echo   - Node Backend: http://localhost:3000
echo.
echo   Features now available:
echo   ✓ Narration Engine with emotion/tone analysis
echo   ✓ OCR for images and PDFs
echo   ✓ Text analysis models
echo.
echo   Opening browser to http://localhost:3000 in 3 seconds...
echo.
timeout /t 3 /nobreak
start http://localhost:3000

echo.
echo   To stop services:
echo   - Close the ML Server window (or press Ctrl+C)
echo   - Close the Node Backend window (or press Ctrl+C)
echo.
echo   Logs will appear in separate windows above.
echo ============================================================
echo.

pause
