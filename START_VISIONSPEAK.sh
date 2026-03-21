#!/bin/bash

# VisionSpeak - Complete Startup Script for macOS/Linux
# This script starts both the Python ML server and Node.js backend

echo ""
echo "================================"
echo " VisionSpeak ML Integration"
echo " Startup Script (macOS/Linux)"
echo "================================"
echo ""

# Check if Python is installed
if ! command -v python3 &> /dev/null; then
    echo "[ERROR] Python 3 is not installed"
    echo "Please install Python 3 from https://www.python.org/"
    exit 1
fi

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo "[ERROR] Node.js is not installed"
    echo "Please install Node.js from https://nodejs.org/"
    exit 1
fi

echo "[OK] Python found:"
python3 --version

echo "[OK] Node.js found:"
node --version

echo ""
echo "================================"
echo " Step 1: Python Setup"
echo "================================"
echo ""

# Check if virtual environment exists
if [ ! -d "venv" ]; then
    echo "[*] Creating Python virtual environment..."
    python3 -m venv venv
    echo "[OK] Virtual environment created"
else
    echo "[OK] Virtual environment already exists"
fi

# Activate virtual environment
echo "[*] Activating Python virtual environment..."
source venv/bin/activate

# Install/update Python dependencies
echo "[*] Installing Python dependencies..."
pip install -q -r requirements.txt
if [ $? -ne 0 ]; then
    echo "[ERROR] Failed to install Python dependencies"
    exit 1
fi
echo "[OK] Python dependencies installed"

echo ""
echo "================================"
echo " Step 2: Node.js Setup"
echo "================================"
echo ""

if [ ! -d "node_modules" ]; then
    echo "[*] Installing Node.js dependencies..."
    npm install
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to install Node.js dependencies"
        exit 1
    fi
    echo "[OK] Node.js dependencies installed"
else
    echo "[OK] Node.js dependencies already installed"
fi

echo ""
echo "================================"
echo " Step 3: Starting Services"
echo "================================"
echo ""

echo "[*] Starting services..."
echo ""

# Start ML server in background
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Starting Python ML Server..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
source venv/bin/activate
python ml_server.py &
ML_PID=$!

# Give ML server time to start
sleep 3

# Start Node.js backend
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Starting Node.js Backend..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
npm start &
NODE_PID=$!

sleep 2

echo ""
echo "================================"
echo " Services Starting..."
echo "================================"
echo ""
echo "ML Server: http://localhost:5000"
echo "Node Backend: http://localhost:3000"
echo ""
echo "ML Process ID: $ML_PID"
echo "Node Process ID: $NODE_PID"
echo ""

# Try to open browser
if command -v open &> /dev/null; then
    echo "[*] Opening browser..."
    open http://localhost:3000
elif command -v xdg-open &> /dev/null; then
    echo "[*] Opening browser..."
    xdg-open http://localhost:3000
fi

echo ""
echo "[OK] VisionSpeak is starting!"
echo "[*] Check terminal for startup messages"
echo "[*] To stop services: press Ctrl+C or kill $ML_PID and $NODE_PID"
echo ""

# Wait for processes
wait
