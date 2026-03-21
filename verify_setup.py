#!/usr/bin/env python3
"""
VisionSpeak - System Verification Script
Tests ML Models, OCR, and dependencies
"""

import sys
import subprocess
import os
from pathlib import Path

def check_python():
    """Check Python version"""
    print(f"✓ Python {sys.version.split()[0]}")
    return True

def check_dependencies():
    """Check if required packages are installed"""
    required = {
        'torch': 'PyTorch (ML framework)',
        'transformers': 'Transformers (model loading)',
        'flask': 'Flask (web server)',
        'flask_cors': 'Flask-CORS (cross-origin)',
        'pytesseract': 'Pytesseract (OCR)',
        'PyMuPDF': 'PyMuPDF (PDF extraction)',
        'PIL': 'Pillow (image processing)'
    }
    
    missing = []
    for module, name in required.items():
        try:
            __import__(module)
            print(f"✓ {name}")
        except ImportError:
            print(f"✗ {name} - NOT INSTALLED")
            missing.append(name)
    
    return len(missing) == 0

def check_models():
    """Check if trained models exist"""
    models_dir = Path(__file__).parent / "trainedmodels"
    required_models = ['textX', 'emoX', 'toneX']
    
    all_exist = True
    for model in required_models:
        model_path = models_dir / model
        if model_path.exists() and (model_path / 'model.safetensors').exists():
            print(f"✓ {model} model found")
        else:
            print(f"✗ {model} model NOT FOUND at {model_path}")
            all_exist = False
    
    return all_exist

def check_ocr_data():
    """Check if OCR training data exists"""
    ocr_file = Path(__file__).parent / "eng.traineddata"
    if ocr_file.exists():
        size_mb = ocr_file.stat().st_size / (1024 * 1024)
        print(f"✓ OCR training data found ({size_mb:.1f} MB)")
        return True
    else:
        print(f"✗ OCR training data NOT FOUND at {ocr_file}")
        return False

def check_node_modules():
    """Check if Node.js modules are installed"""
    node_dir = Path(__file__).parent / "node_modules"
    if node_dir.exists():
        print(f"✓ Node.js modules installed ({len(list(node_dir.iterdir()))} packages)")
        return True
    else:
        print(f"✗ Node.js modules NOT INSTALLED")
        print("  Run: npm install")
        return False

def main():
    print("\n" + "="*60)
    print("VisionSpeak - System Verification")
    print("="*60 + "\n")
    
    print("🔍 Checking Python Environment...")
    check_python()
    
    print("\n🔍 Checking Python Dependencies...")
    deps_ok = check_dependencies()
    
    if not deps_ok:
        print("\n⚠️  Missing packages. Install with:")
        print("   pip install -r requirements.txt")
    
    print("\n🔍 Checking ML Models...")
    models_ok = check_models()
    
    print("\n🔍 Checking OCR Training Data...")
    ocr_ok = check_ocr_data()
    
    print("\n🔍 Checking Node.js Setup...")
    node_ok = check_node_modules()
    
    print("\n" + "="*60)
    if deps_ok and models_ok and ocr_ok and node_ok:
        print("✅ All systems ready!")
        print("\nYou can now run:")
        print("  - Python: python ml_server.py")
        print("  - Node.js: npm start")
        print("  - Or use: START_VISIONSPEAK_BOTH.bat")
        print("="*60 + "\n")
        return 0
    else:
        print("⚠️  Some components are missing or not installed")
        print("\nQuick fixes:")
        if not deps_ok:
            print("  1. pip install -r requirements.txt")
        if not node_ok:
            print("  2. npm install")
        print("  3. Verify models are in: trainedmodels/")
        print("  4. Verify OCR data exists: eng.traineddata")
        print("="*60 + "\n")
        return 1

if __name__ == '__main__':
    sys.exit(main())
