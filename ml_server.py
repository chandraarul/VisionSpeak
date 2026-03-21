#!/usr/bin/env python3
"""
ML Analysis Server for VisionSpeak
Flask server that provides ML model predictions
Runs on a separate port and communicates with Node.js backend
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import logging
import json
import ml_models

try:
    import ocr_utils
    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)
CORS(app)

# Load models on startup
models_loaded = False

def init_models():
    """Initialize ML models on server startup"""
    global models_loaded
    try:
        ml_models.load_models()
        models_loaded = True
        logger.info("✅ ML Server initialized successfully")
    except Exception as e:
        logger.error(f"❌ Failed to initialize ML models: {str(e)}")
        models_loaded = False


@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint"""
    return jsonify({
        "status": "ok" if models_loaded else "loading",
        "models_loaded": models_loaded
    })


@app.route('/analyze', methods=['POST'])
def analyze():
    """
    Analyze text and return predictions
    Request: {
        "text": "input text to analyze"
    }
    Response: {
        "type": "text_type",
        "emotion": "emotion",
        "tone": ["tone1", "tone2"],
        "style": "ssml_style",
        "rate": 1.0
    }
    """
    if not models_loaded:
        return jsonify({"error": "Models not loaded"}), 503
    
    try:
        data = request.get_json()
        
        if not data or 'text' not in data:
            return jsonify({"error": "Missing 'text' in request"}), 400
        
        text = data.get('text', '').strip()
        
        if not text:
            return jsonify({
                "type": "neutral",
                "emotion": "neutral",
                "tone": ["neutral"],
                "style": "neutral",
                "rate": 1.0
            }), 200
        
        # Get ML analysis
        analysis = ml_models.analyze(text)
        
        # Get SSML parameters based on predictions
        style = ml_models.get_ssml_style_from_emotion(analysis["emotion"])
        rate = ml_models.get_ssml_rate_from_tone(analysis["tone"])
        
        response = {
            "type": analysis["type"],
            "emotion": analysis["emotion"],
            "tone": analysis["tone"],
            "style": style,
            "rate": rate
        }
        
        return jsonify(response), 200
        
    except Exception as e:
        logger.error(f"Error in /analyze: {str(e)}")
        return jsonify({"error": str(e)}), 500


@app.route('/analyze_batch', methods=['POST'])
def analyze_batch():
    """
    Analyze multiple texts
    Request: {
        "texts": ["text1", "text2", ...]
    }
    Response: {
        "results": [analysis1, analysis2, ...]
    }
    """
    if not models_loaded:
        return jsonify({"error": "Models not loaded"}), 503
    
    try:
        data = request.get_json()
        
        if not data or 'texts' not in data:
            return jsonify({"error": "Missing 'texts' in request"}), 400
        
        texts = data.get('texts', [])
        results = []
        
        for text in texts:
            if not text or len(text.strip()) == 0:
                results.append({
                    "type": "neutral",
                    "emotion": "neutral",
                    "tone": ["neutral"],
                    "style": "neutral",
                    "rate": 1.0
                })
            else:
                analysis = ml_models.analyze(text)
                style = ml_models.get_ssml_style_from_emotion(analysis["emotion"])
                rate = ml_models.get_ssml_rate_from_tone(analysis["tone"])
                
                results.append({
                    "type": analysis["type"],
                    "emotion": analysis["emotion"],
                    "tone": analysis["tone"],
                    "style": style,
                    "rate": rate
                })
        
        return jsonify({"results": results}), 200
        
    except Exception as e:
        logger.error(f"Error in /analyze_batch: {str(e)}")
        return jsonify({"error": str(e)}), 500


@app.route('/extract_text', methods=['POST'])
def extract_text():
    """
    Extract text from file using enhanced OCR
    Request: {
        "file_path": "/path/to/file.pdf",
        "file_type": "pdf|image|text" (optional)
    }
    Response: {
        "text": extracted_text,
        "format": detected_format,
        "success": bool
    }
    """
    if not OCR_AVAILABLE:
        return jsonify({"error": "OCR module not available"}), 503
    
    try:
        data = request.get_json()
        
        if not data or 'file_path' not in data:
            return jsonify({"error": "Missing 'file_path' in request"}), 400
        
        file_path = data.get('file_path')
        file_type = data.get('file_type', None)
        
        result = ocr_utils.extract_from_file(file_path, file_type)
        return jsonify(result), 200
        
    except Exception as e:
        logger.error(f"Error in /extract_text: {str(e)}")
        return jsonify({"error": str(e)}), 500


@app.route('/version', methods=['GET'])
def version():
    """Return API version information"""
    return jsonify({
        "version": "1.0",
        "text_labels": ml_models.TEXT_LABELS,
        "emotion_labels": ml_models.EMOTION_LABELS,
        "tone_labels": ml_models.TONE_LABELS
    })


if __name__ == '__main__':
    # Initialize models
    init_models()
    
    # Start Flask server
    logger.info("🚀 Starting ML Analysis Server on http://localhost:5000")
    app.run(host='0.0.0.0', port=5000, debug=False, use_reloader=False)
