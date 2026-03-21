#!/usr/bin/env bash
# VisionSpeak - System Health Check & Startup Verification
# Checks all components before running the application

set -e

echo ""
echo "════════════════════════════════════════════════════════"
echo "  VisionSpeak - System Health Check"
echo "════════════════════════════════════════════════════════"
echo ""

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

success() { echo -e "${GREEN}✅ $1${NC}"; }
error() { echo -e "${RED}❌ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠️  $1${NC}"; }

# Check Python
echo "🔍 Checking Python..."
if command -v python &> /dev/null; then
    PYTHON_VERSION=$(python --version 2>&1 | awk '{print $2}')
    success "Python $PYTHON_VERSION found"
else
    error "Python not found. Install from https://www.python.org/"
    exit 1
fi

# Check Node.js
echo ""
echo "🔍 Checking Node.js..."
if command -v node &> /dev/null; then
    NODE_VERSION=$(node --version)
    success "Node.js $NODE_VERSION found"
else
    error "Node.js not found. Install from https://nodejs.org/"
    exit 1
fi

# Check npm
echo ""
echo "🔍 Checking npm..."
if command -v npm &> /dev/null; then
    NPM_VERSION=$(npm --version)
    success "npm $NPM_VERSION found"
else
    error "npm not found. Install Node.js which includes npm"
    exit 1
fi

# Check Python packages
echo ""
echo "🔍 Checking Python packages..."
REQUIRED_PACKAGES=(
    "torch"
    "transformers"
    "flask"
    "flask_cors"
    "PIL"
    "fitz"
    "pytesseract"
)

for package in "${REQUIRED_PACKAGES[@]}"; do
    if python -c "import $package" 2>/dev/null; then
        success "Python package: $package"
    else
        warn "Python package not installed: $package"
        echo "    Run: pip install -r requirements.txt"
    fi
done

# Check Node modules
echo ""
echo "🔍 Checking Node.js packages..."
if [ -d "node_modules" ]; then
    MODULES_COUNT=$(find node_modules -maxdepth 1 -type d | wc -l)
    success "Node modules installed ($MODULES_COUNT modules)"
else
    warn "Node modules not installed"
    echo "    Run: npm install"
fi

# Check model files
echo ""
echo "🔍 Checking ML models..."
if [ -d "trainedmodels" ]; then
    if [ -d "trainedmodels/textX" ] && [ -f "trainedmodels/textX/model.safetensors" ]; then
        success "textX model found"
    else
        error "textX model not found at trainedmodels/textX/"
    fi
    
    if [ -d "trainedmodels/emoX" ] && [ -f "trainedmodels/emoX/model.safetensors" ]; then
        success "emoX model found"
    else
        error "emoX model not found at trainedmodels/emoX/"
    fi
    
    if [ -d "trainedmodels/toneX" ] && [ -f "trainedmodels/toneX/model.safetensors" ]; then
        success "toneX model found"
    else
        error "toneX model not found at trainedmodels/toneX/"
    fi
else
    error "trainedmodels directory not found"
fi

# Check OCR data
echo ""
echo "🔍 Checking OCR training data..."
if [ -f "eng.traineddata" ]; then
    FILE_SIZE=$(du -h eng.traineddata | cut -f1)
    success "eng.traineddata found ($FILE_SIZE)"
else
    warn "eng.traineddata not found - pytesseract may not work"
fi

# Check MongoDB
echo ""
echo "🔍 Checking MongoDB..."
if command -v mongod &> /dev/null; then
    success "MongoDB found"
else
    warn "MongoDB not installed - app needs MongoDB running"
    echo "    Install from https://www.mongodb.com/"
    echo "    or use MongoDB Atlas (cloud)"
fi

# Check .env file
echo ""
echo "🔍 Checking .env configuration..."
if [ -f ".env" ]; then
    if grep -q "ML_SERVER_URL" .env; then
        success ".env has ML_SERVER_URL"
    else
        warn ".env missing ML_SERVER_URL - adding..."
        echo "" >> .env
        echo "# ML Server Configuration" >> .env
        echo "ML_SERVER_URL=http://localhost:5000" >> .env
    fi
    
    if grep -q "AZURE_SPEECH_KEY" .env; then
        success ".env has AZURE_SPEECH_KEY"
    else
        warn ".env missing AZURE_SPEECH_KEY configuration"
    fi
else
    warn ".env not found - app may not run properly"
fi

# Check key source files
echo ""
echo "🔍 Checking source files..."
REQUIRED_FILES=(
    "app.js"
    "ml_models.py"
    "ml_server.py"
    "ocr_utils.py"
    "ocr_handler.js"
    "CharacterTracker.js"
)

for file in "${REQUIRED_FILES[@]}"; do
    if [ -f "$file" ]; then
        success "Source file: $file"
    else
        error "Missing source file: $file"
    fi
done

# Summary
echo ""
echo "════════════════════════════════════════════════════════"
echo "  Summary"
echo "════════════════════════════════════════════════════════"
echo ""
success "System check complete!"
echo ""
echo "Next steps:"
echo "1. Make sure MongoDB is running:"
echo "   → mongod (or use MongoDB Atlas)"
echo ""
echo "2. Start ML Server (Terminal 1):"
echo "   → python ml_server.py"
echo ""
echo "3. Start Node Backend (Terminal 2):"
echo "   → npm start"
echo ""
echo "4. Open browser:"
echo "   → http://localhost:3000"
echo ""
echo "════════════════════════════════════════════════════════"
echo ""
