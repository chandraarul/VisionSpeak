/**
 * ML Client - Communicates with Python ML Analysis Server
 * Handles all ML model predictions for text analysis
 */

const axios = require('axios');

const ML_SERVER_URL = process.env.ML_SERVER_URL || 'http://localhost:5000';
const REQUEST_TIMEOUT = 30000; // 30 seconds

/**
 * Check if ML server is running
 */
async function isMLServerReady() {
  try {
    const response = await axios.get(`${ML_SERVER_URL}/health`, {
      timeout: 5000
    });
    return response.data.models_loaded === true;
  } catch (error) {
    console.warn('⚠️ ML Server not ready:', error.message);
    return false;
  }
}

/**
 * Analyze a single text
 * @param {string} text - Text to analyze
 * @returns {Promise<{type, emotion, tone, style, rate}>}
 */
async function analyzeText(text) {
  try {
    if (!text || text.trim().length === 0) {
      return {
        type: 'neutral',
        emotion: 'neutral',
        tone: ['neutral'],
        style: 'neutral',
        rate: 1.0
      };
    }

    const response = await axios.post(
      `${ML_SERVER_URL}/analyze`,
      { text },
      { timeout: 5000 }  // Reduced to 5 seconds for faster failover
    );

    return response.data;
  } catch (error) {
    // Silently fail with defaults if ML server not available
    // This allows the app to work without the ML server
    return {
      type: 'neutral',
      emotion: 'neutral',
      tone: ['neutral'],
      style: 'neutral',
      rate: 1.0
    };
  }
}

/**
 * Analyze multiple texts in batch
 * @param {string[]} texts - Array of texts to analyze
 * @returns {Promise<Array>}
 */
async function analyzeTextBatch(texts) {
  try {
    if (!texts || texts.length === 0) {
      return [];
    }

    const response = await axios.post(
      `${ML_SERVER_URL}/analyze_batch`,
      { texts },
      { timeout: 5000 }  // Reduced timeout for faster failover
    );

    return response.data.results;
  } catch (error) {
    // Silently fail with defaults
    return texts.map(() => ({
      type: 'neutral',
      emotion: 'neutral',
      tone: ['neutral'],
      style: 'neutral',
      rate: 1.0
    }));
  }
}

/**
 * Convert emotion to SSML style
 * Maps predicted emotion to appropriate SSML express-as style
 * @param {string} emotion - Predicted emotion
 * @returns {string} SSML style
 */
function emotionToSSMLStyle(emotion) {
  const emotionMap = {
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
    'angry': 'angry',
    'sad': 'sad',
    'optimism': 'hopeful',
    'gratitude': 'friendly'
  };

  return emotionMap[emotion?.toLowerCase()] || 'neutral';
}

/**
 * Get speech rate based on tone
 * @param {string[]} tones - Array of predicted tones
 * @returns {number} Rate multiplier (0.5 to 1.5)
 */
function getToneRate(tones) {
  if (!tones || tones.length === 0) return 1.0;

  const tonesLower = tones.map(t => t.toLowerCase());

  if (tonesLower.includes('formal') || tonesLower.includes('professional')) {
    return 0.9; // Slightly slower
  } else if (tonesLower.includes('casual') || tonesLower.includes('informal')) {
    return 1.1; // Slightly faster
  } else if (tonesLower.includes('humorous') || tonesLower.includes('sarcastic')) {
    return 1.2; // Faster
  } else if (tonesLower.includes('serious') || tonesLower.includes('critical')) {
    return 0.85; // Slower
  }

  return 1.0;
}

module.exports = {
  isMLServerReady,
  analyzeText,
  analyzeTextBatch,
  emotionToSSMLStyle,
  getToneRate
};
