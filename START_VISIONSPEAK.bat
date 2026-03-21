@echo off
REM VisionSpeak - Complete Startup Script for Windows
REM This script starts both the Python ML server and Node.js backend

echo.
echo ================================
echo  VisionSpeak ML Integration
echo  Startup Script (Windows)
echo ================================
echo.

REM Check if Python is installed
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH
    echo Please install Python from https://www.python.org/
    pause
    exit /b 1
)

REM Check if Node.js is installed
node --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

echo [OK] Python found: 
python --version

echo [OK] Node.js found:
node --version

echo.
echo ================================
echo  Step 1: Python Setup
echo ================================
echo.

REM Check if virtual environment exists
if not exist "venv" (
    echo [*] Creating Python virtual environment...
    python -m venv venv
    echo [OK] Virtual environment created
) else (
    echo [OK] Virtual environment already exists
)

REM Activate virtual environment
echo [*] Activating Python virtual environment...
call venv\Scripts\activate.bat

REM Install/update Python dependencies
echo [*] Installing Python dependencies...
pip install -q -r requirements.txt
if errorlevel 1 (
    echo [ERROR] Failed to install Python dependencies
    pause
    exit /b 1
)
echo [OK] Python dependencies installed

echo.
echo ================================
echo  Step 2: Node.js Setup
echo ================================
echo.

if not exist "node_modules" (
    echo [*] Installing Node.js dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Failed to install Node.js dependencies
        pause
        exit /b 1
    )
    echo [OK] Node.js dependencies installed
) else (
    echo [OK] Node.js dependencies already installed
)

echo.
echo ================================
echo  Step 3: Starting Services
echo ================================
echo.

echo [*] Starting Python ML Server on port 5000...
echo [*] Starting Node.js Backend on port 3000...
echo.

REM Create two new terminals for the services
start "VisionSpeak - ML Server" cmd /k "venv\Scripts\activate.bat && python ml_server.py"

REM Give ML server time to start
timeout /t 3 /nobreak

start "VisionSpeak - Node Backend" cmd /k "npm start"

echo.
echo ================================
echo  Services Starting...
echo ================================
echo.
echo ML Server: http://localhost:5000
echo Node Backend: http://localhost:3000
echo.
echo Waiting for services to be ready...
timeout /t 5 /nobreak
echo.
echo Opening browser to http://localhost:3000
start http://localhost:3000

echo.
echo [OK] VisionSpeak is starting!
echo [*] ML Server should show "All ML models loaded successfully"
echo [*] Node Backend should show "Server running on http://localhost:3000"
echo.
echo Press Ctrl+C in any terminal to stop services.
echo.
setlocal endlocal

pause
