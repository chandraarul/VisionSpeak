#!/usr/bin/env python3
"""
ML Models Module for VisionSpeak
Loads trained models for text type, emotion, and tone analysis
Models are loaded once at startup and reused for all requests
"""

import torch
import numpy as np
from transformers import (
    AutoTokenizer,
    AutoModelForSequenceClassification,
    pipeline
)
import json
import logging
from pathlib import Path

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Model paths
MODELS_DIR = Path(__file__).parent / "trainedmodels"
TEXT_MODEL_PATH = MODELS_DIR / "textX"
EMO_MODEL_PATH = MODELS_DIR / "emoX"
TONE_MODEL_PATH = MODELS_DIR / "toneX"

# Define label mappings
TEXT_LABELS = ["document", "chat", "news", "novel", "poetry"]

EMOTION_LABELS = [
    "admiration", "amusement", "anger", "annoyance", "approval", "caring", "confusion", "curiosity",
    "desire", "disappointment", "disapproval", "disgust", "embarrassment", "excitement", "fear", "gratitude",
    "grief", "joy", "love", "nervousness", "neutral", "optimism", "pride", "realization", "relief",
    "remorse", "sadness", "surprise", "surprised", "embarrassed", "afraid", "furious", "content",
    "guilty", "hopeful", "prepared", "sentimental", "terrified", "angry", "nostalgic", "jealous",
    "faithful", "devastated", "lonely", "apprehensive", "anxious", "anticipating", "disgusted", "trusting",
    "ashamed", "impressed", "confident", "grateful", "excited", "sad", "bored"
]

TONE_LABELS = [
    "formal", "informal", "casual", "professional", "friendly", "sarcastic",
    "humorous", "serious", "critical", "optimistic", "pessimistic", "neutral"
]

# Global model instances (loaded once at startup)
text_model = None
text_tokenizer = None
emo_model = None
emo_tokenizer = None
tone_model = None
tone_tokenizer = None

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")


def load_models():
    """Load all ML models at startup"""
    global text_model, text_tokenizer, emo_model, emo_tokenizer, tone_model, tone_tokenizer
    
    try:
        logger.info("Loading ML models...")
        
        # Load Text Type Model
        logger.info(f"Loading textX model from {TEXT_MODEL_PATH}")
        text_tokenizer = AutoTokenizer.from_pretrained(str(TEXT_MODEL_PATH))
        text_model = AutoModelForSequenceClassification.from_pretrained(str(TEXT_MODEL_PATH))
        text_model.to(device)
        text_model.eval()
        
        # Load Emotion Model
        logger.info(f"Loading emoX model from {EMO_MODEL_PATH}")
        emo_tokenizer = AutoTokenizer.from_pretrained(str(EMO_MODEL_PATH))
        emo_model = AutoModelForSequenceClassification.from_pretrained(str(EMO_MODEL_PATH))
        emo_model.to(device)
        emo_model.eval()
        
        # Load Tone Model
        logger.info(f"Loading toneX model from {TONE_MODEL_PATH}")
        tone_tokenizer = AutoTokenizer.from_pretrained(str(TONE_MODEL_PATH))
        tone_model = AutoModelForSequenceClassification.from_pretrained(str(TONE_MODEL_PATH))
        tone_model.to(device)
        tone_model.eval()
        
        logger.info("✅ All ML models loaded successfully")
        
    except Exception as e:
        logger.error(f"❌ Error loading models: {str(e)}")
        raise


def predict_text_type(text):
    """
    Predict text type using textX model
    Returns: string - one of TEXT_LABELS
    """
    if len(text.strip()) == 0:
        return "neutral"
    
    try:
        # Tokenize
        inputs = text_tokenizer(
            text,
            truncation=True,
            max_length=512,
            return_tensors="pt",
            padding=True
        ).to(device)
        
        # Predict
        with torch.no_grad():
            outputs = text_model(**inputs)
            logits = outputs.logits
            predicted_idx = torch.argmax(logits, dim=1).item()
        
        text_type = TEXT_LABELS[predicted_idx] if predicted_idx < len(TEXT_LABELS) else "neutral"
        return text_type
        
    except Exception as e:
        logger.warning(f"Error predicting text type: {str(e)}")
        return "neutral"


def predict_emotion(text):
    """
    Predict emotion using emoX model
    Returns: string - one of EMOTION_LABELS
    """
    if len(text.strip()) == 0:
        return "neutral"
    
    try:
        # Tokenize
        inputs = emo_tokenizer(
            text,
            truncation=True,
            max_length=512,
            return_tensors="pt",
            padding=True
        ).to(device)
        
        # Predict
        with torch.no_grad():
            outputs = emo_model(**inputs)
            logits = outputs.logits
            predicted_idx = torch.argmax(logits, dim=1).item()
        
        emotion = EMOTION_LABELS[predicted_idx] if predicted_idx < len(EMOTION_LABELS) else "neutral"
        return emotion
        
    except Exception as e:
        logger.warning(f"Error predicting emotion: {str(e)}")
        return "neutral"


def predict_tone(text, threshold=0.4):
    """
    Predict tone using toneX model (multi-label)
    Use sigmoid activation for multi-label
    Returns: list of tone labels where probability > threshold
    If none exceed threshold, returns top 3
    """
    if len(text.strip()) == 0:
        return ["neutral"]
    
    try:
        # Tokenize
        inputs = tone_tokenizer(
            text,
            truncation=True,
            max_length=512,
            return_tensors="pt",
            padding=True
        ).to(device)
        
        # Predict with sigmoid for multi-label
        with torch.no_grad():
            outputs = tone_model(**inputs)
            logits = outputs.logits
            # Apply sigmoid for multi-label classification
            probabilities = torch.sigmoid(logits).squeeze().cpu().numpy()
        
        # Get labels with probability > threshold
        tone_list = []
        for idx, prob in enumerate(probabilities):
            if prob > threshold and idx < len(TONE_LABELS):
                tone_list.append(TONE_LABELS[idx])
        
        # If none exceed threshold, return top 3
        if not tone_list:
            top_indices = np.argsort(probabilities)[-3:][::-1]
            tone_list = [TONE_LABELS[idx] for idx in top_indices if idx < len(TONE_LABELS)]
        
        return tone_list if tone_list else ["neutral"]
        
    except Exception as e:
        logger.warning(f"Error predicting tone: {str(e)}")
        return ["neutral"]


def analyze(text):
    """
    Unified analysis function
    Analyzes text for type, emotion, and tone
    
    Returns:
    {
        "type": text_type_prediction,
        "emotion": emotion_prediction,
        "tone": [tone_labels]
    }
    """
    if not text or len(text.strip()) == 0:
        return {
            "type": "neutral",
            "emotion": "neutral",
            "tone": ["neutral"]
        }
    
    text_type = predict_text_type(text)
    emotion = predict_emotion(text)
    tone = predict_tone(text)
    
    return {
        "type": text_type,
        "emotion": emotion,
        "tone": tone
    }


def get_ssml_style_from_emotion(emotion):
    """
    Convert emotion prediction to Azure TTS SSML style
    Maps emotions to appropriate voice styles
    """
    emotion_map = {
        'joy': 'cheerful',
        'excitement': 'excited',
        'sadness': 'sad',
        'anger': 'angry',
        'fear': 'fearful',
        'surprise': 'surprised',
        'disgust': 'annoyed',
        'trust': 'calm',
        'anticipation': 'hopeful',
        'content': 'calm',
        'neutral': 'neutral',
        'calm': 'calm',
        'happy': 'cheerful',
        'sad': 'sad',
        'optimism': 'hopeful',
        'gratitude': 'friendly',
        'caring': 'friendly',
        'curious': 'calm',
        'curious': 'calm',
        'proud': 'confident',
        'confused': 'calm',
    }
    
    emotion_lower = emotion.lower() if emotion else 'neutral'
    return emotion_map.get(emotion_lower, 'neutral')


def get_ssml_rate_from_tone(tones):
    """
    Get speech rate multiplier based on tone
    Returns rate between 0.5 and 1.5 (Azure range)
    """
    if not tones:
        return 1.0
    
    tones_lower = [t.lower() for t in tones]
    
    # Formal/professional = slightly slower
    if 'formal' in tones_lower or 'professional' in tones_lower:
        return 0.9
    # Casual/informal = slightly faster  
    elif 'casual' in tones_lower or 'informal' in tones_lower:
        return 1.1
    # Humorous/sarcastic = faster
    elif 'humorous' in tones_lower or 'sarcastic' in tones_lower:
        return 1.2
    # Serious/critical = slower
    elif 'serious' in tones_lower or 'critical' in tones_lower:
        return 0.85
    
    return 1.0


def analyze(text):
    """
    Main analysis function
    Runs all three models and returns comprehensive analysis
    
    Args:
        text (str): Input text to analyze
    
    Returns:
        dict: {
            "type": predicted_text_type,
            "emotion": predicted_emotion,
            "tone": [tone_labels]
        }
    """
    if not text or len(text.strip()) == 0:
        return {
            "type": "neutral",
            "emotion": "neutral",
            "tone": ["neutral"]
        }
    
    try:
        result = {
            "type": predict_text_type(text),
            "emotion": predict_emotion(text),
            "tone": predict_tone(text)
        }
        return result
        
    except Exception as e:
        logger.error(f"Error in analyze(): {str(e)}")
        return {
            "type": "neutral",
            "emotion": "neutral",
            "tone": ["neutral"]
        }


def get_ssml_style_from_emotion(emotion):
    """
    Map emotion to SSML express-as style
    Returns appropriate SSML style based on predicted emotion
    """
    emotion_to_style = {
        "joy": "cheerful",
        "excitement": "excited",
        "sadness": "sad",
        "anger": "angry",
        "fear": "fearful",
        "surprise": "surprised",
        "disgust": "annoyed",
        "trust": "calm",
        "anticipation": "hopeful",
        "content": "calm",
        "neutral": "neutral",
        "calm": "calm",
        "happy": "cheerful",
        "angry": "angry",
        "sad": "sad",
        "optimism": "hopeful",
        "gratitude": "friendly"
    }
    
    style = emotion_to_style.get(emotion.lower(), "neutral")
    return style


def get_ssml_rate_from_tone(tones):
    """
    Determine speech rate from tone predictions
    Returns rate multiplier (0.5 to 1.5)
    """
    rate = 1.0
    
    if "formal" in tones or "professional" in tones:
        rate = 0.9  # Slightly slower for formal
    elif "casual" in tones or "informal" in tones:
        rate = 1.1  # Slightly faster for casual
    elif "humorous" in tones or "sarcastic" in tones:
        rate = 1.2  # Faster for humorous
    elif "serious" in tones or "critical" in tones:
        rate = 0.85  # Slower for serious
    
    return rate


if __name__ == "__main__":
    # Test the module
    load_models()
    
    test_text = "I'm so happy and excited about this amazing opportunity!"
    result = analyze(test_text)
    print("Analysis Result:", json.dumps(result, indent=2))
    
    style = get_ssml_style_from_emotion(result["emotion"])
    rate = get_ssml_rate_from_tone(result["tone"])
    print(f"Suggested SSML style: {style}")
    print(f"Suggested speech rate: {rate}")
