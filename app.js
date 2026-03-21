// app.js - updated with Azure TTS narration + Translation + SSML + Auto Dialogue Voices + ML Enhancement
const express = require('express'); 
const mongoose = require('mongoose');
const session = require('express-session');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const ocrHandler = require('./ocr_handler');
const sdk = require("microsoft-cognitiveservices-speech-sdk");
const Sentiment = require('sentiment');
const Tesseract = require('tesseract.js');
const translate = require('@iamtraction/google-translate');
const killPort = require('kill-port');
const User = require('./models/User');

const mlClient = require('./ml_client');
const CharacterTracker = require('./CharacterTracker');

dotenv.config();
const app = express();
const sentiment = new Sentiment();

// --- Helper: Escape XML special characters for SSML ---
function escapeXml(unsafe) {
  return unsafe.replace(/[<>&'"]/g, function (c) {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&#39;';
      case '"': return '&quot;';
    }
  });
}

function detectLanguage(text) {
  if (!text) return "en";
  
  // Malayalam: U+0D00–U+0D7F
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  // Tamil: U+0B80–U+0BFF
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  // Kannada: U+0C80–U+0CFF
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  // Telugu: U+0C00–U+0C7F
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  // Hindi/Devanagari: U+0900–U+097F
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  
  return "en";
}

// --- Helper: Normalize OCR/transcription text before segmentation ---
function normalizeText(text) {
  if (!text) return '';
  return String(text)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\r/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSentences(text) {
  if (!text) return [];
  const matches = text.match(/[^.!?]+[.!?"]+/g);
  return matches && matches.length > 0 ? matches.map(s => s.trim()) : [text.trim()];
}

function mergeBrokenQuotes(sentences) {
  const merged = [];
  let buffer = "";
  let insideQuote = false;

  for (let s of sentences) {
    if (s.includes('"') && !insideQuote) {
      buffer = s;
      insideQuote = true;

      if ((s.match(/"/g) || []).length === 2) {
        merged.push(s);
        insideQuote = false;
        buffer = "";
      }
    } else if (insideQuote) {
      buffer += " " + s;

      if (s.includes('"')) {
        merged.push(buffer);
        buffer = "";
        insideQuote = false;
      }
    } else {
      merged.push(s);
    }
  }

  if (buffer) merged.push(buffer);
  return merged;
}

function splitLongText(text, maxLen = 250) {
  if (!text) return [];
  const parts = [];
  let remaining = text.trim();

  while (remaining.length > maxLen) {
    let cut = remaining.lastIndexOf(" ", maxLen);
    if (cut < Math.floor(maxLen * 0.6)) {
      cut = maxLen;
    }
    parts.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) parts.push(remaining);
  return parts;
}

function splitTextByProportion(text, segmentLengths) {
  if (!text) return segmentLengths.map(() => "");
  const totalLen = segmentLengths.reduce((sum, len) => sum + len, 0) || 1;
  let cursor = 0;
  const result = [];

  for (let i = 0; i < segmentLengths.length; i++) {
    const isLast = i === segmentLengths.length - 1;
    const proportion = segmentLengths[i] / totalLen;
    let targetLen = isLast ? (text.length - cursor) : Math.round(proportion * text.length);
    let end = Math.min(text.length, cursor + targetLen);

    if (!isLast && end < text.length) {
      const spaceIndex = text.lastIndexOf(" ", end);
      if (spaceIndex > cursor + Math.floor(targetLen * 0.5)) {
        end = spaceIndex;
      }
    }

    result.push(text.slice(cursor, end).trim());
    cursor = end;
  }

  if (cursor < text.length && result.length > 0) {
    result[result.length - 1] = `${result[result.length - 1]} ${text.slice(cursor).trim()}`.trim();
  }

  return result;
}

function mapOutputSegments(processingSegments, outputText) {
  const outputSentences = mergeBrokenQuotes(splitSentences(outputText));
  if (outputSentences.length === processingSegments.length) {
    return { segments: outputSentences, usedFallback: false, outputSentenceCount: outputSentences.length };
  }

  const fallbackSegments = splitTextByProportion(
    outputText,
    processingSegments.map(s => s.length || 1)
  );

  return {
    segments: fallbackSegments,
    usedFallback: true,
    outputSentenceCount: outputSentences.length
  };
}

function chunkSentences(sentences, maxChars) {
  const chunks = [];
  let current = [];
  let currentLen = 0;

  for (const sentence of sentences) {
    const addLen = sentence.length + (currentLen > 0 ? 1 : 0);
    if (currentLen + addLen > maxChars && current.length > 0) {
      chunks.push(current);
      current = [];
      currentLen = 0;
    }
    current.push(sentence);
    currentLen += addLen;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

const invalidSpeakers = [
  "Once", "Every", "The", "A", "An", "And", "But", "Another"
];

function cleanSpeaker(name) {
  if (!name) return null;
  if (invalidSpeakers.includes(name)) return null;
  if (!/^[A-Z][a-z]+$/.test(name)) return null;
  return name;
}

function extractSpeaker(context, knownCharacters = []) {
  if (!context) return null;

  const match = context.match(/([A-Z][a-z]+)\s+(said|asked|replied|exclaimed|shouted|whispered)/i);
  if (match) {
    const cleaned = cleanSpeaker(match[1]);
    if (cleaned) return cleaned;
  }

  const words = context.match(/\b[A-Z][a-z]+\b/g) || [];
  for (const word of words) {
    const cleaned = cleanSpeaker(word);
    if (!cleaned) continue;
    if (knownCharacters.includes(cleaned)) return cleaned;
  }

  return null;
}

const NARRATOR_VOICE = "en-GB-SoniaNeural";

const VOICE_MAP = {
  Narrator: "en-GB-SoniaNeural",
  Ravi: "en-US-GuyNeural",
  Meera: "en-GB-LibbyNeural"
};

function isValidVoiceForLanguage(voice, language) {
  const languagePrefixes = {
    ta: 'ta-',
    hi: 'hi-',
    ml: 'ml-',
    kn: 'kn-',
    en: 'en-',
    te: 'te-'
  };
  const requiredPrefix = languagePrefixes[language];
  if (!requiredPrefix) return true;
  return voice.startsWith(requiredPrefix);
}

function estimateSegmentSsmlLength(segment) {
  const baseOverhead = 160;
  const voiceLen = segment.voice ? segment.voice.length : 0;
  const styleLen = segment.style ? segment.style.length : 0;
  const rateLen = segment.rate ? String(segment.rate).length : 0;
  const pitchLen = segment.pitch ? String(segment.pitch).length : 0;
  const textLen = segment.ssmlText ? segment.ssmlText.length : (segment.text ? segment.text.length : 0);
  return baseOverhead + voiceLen + styleLen + rateLen + pitchLen + textLen;
}

function buildBatches(segments, maxVoices, maxSsmlChars) {
  const batches = [];
  let current = [];
  let voiceCount = 0;
  let ssmlLen = 0;

  for (const seg of segments) {
    const segLen = estimateSegmentSsmlLength(seg);
    const exceedsVoice = voiceCount + 1 > maxVoices;
    const exceedsSsml = ssmlLen + segLen > maxSsmlChars;

    if ((exceedsVoice || exceedsSsml) && current.length > 0) {
      batches.push(current);
      current = [];
      voiceCount = 0;
      ssmlLen = 0;
    }

    current.push(seg);
    voiceCount += 1;
    ssmlLen += segLen;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

function isWebSocket1006(err) {
  if (!err) return false;
  if (err.code === 1006) return true;
  const message = (err.message || err.errorDetails || String(err));
  return message.includes("1006") || message.includes("1007");
}

function cleanTtsText(text) {
  if (!text) return "";
  let cleaned = String(text).normalize("NFC");
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  cleaned = cleaned.replace(/(.)\1{2,}/g, "$1$1");
  cleaned = cleaned.replace(/([\u0B85-\u0BB9])\s+([\u0BBE-\u0BCD])/g, "$1$2");
  return cleaned;
}

function extractDialogueParts(sentence) {
  const dialogueMatch = sentence.match(/"([^"]+)"/);
  const dialogueText = dialogueMatch ? dialogueMatch[1].trim() : '';
  const contextText = sentence.replace(/"[^"]+"/g, '').replace(/\s+/g, ' ').trim();
  return { contextText, dialogueText };
}

function splitDialogue(sentence) {
  const match = sentence.match(/(.*?)["“](.*?)["”]/);
  if (!match) {
    return { narration: sentence, dialogue: null };
  }
  return {
    narration: match[1].trim(),
    dialogue: match[2].trim()
  };
}

function detectSpeaker(text, characterTracker) {
  // PRIORITY 1: Elder character detection - check FIRST before other methods
  const elderMatch = text.match(/(old man|elderly man|old gentleman|old woman|elderly woman|old lady)\s+(said|asked|replied|whispered|murmured|laughed|chuckled|shouted|cried|exclaimed|responded)/i);
  if (elderMatch) {
    const lowerType = elderMatch[1].toLowerCase();
    return lowerType.includes('woman') ? 'OldWoman' : 'OldMan';
  }

  // PRIORITY 2: Character name detection
  if (characterTracker) {
    const names = characterTracker.detectCharacterNames(text);
    if (names.length > 0) return names[0];
  }

  const nameMatch = text.match(/named\s+([A-Z][a-z]+)/);
  if (nameMatch) return nameMatch[1];

  const speechMatch = text.match(/([A-Z][a-z]+)\s+(said|asked|replied|whispered|murmured|laughed|chuckled|shouted|cried|exclaimed|responded)/);
  if (speechMatch) return speechMatch[1];

  return "Narrator";
}

function getElderVoiceForText(text, language) {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();

  const maleElderPattern = /\b(old man|elderly man|old gentleman)\b/;
  const femaleElderPattern = /\b(old woman|elderly woman|old lady)\b/;

  if (maleElderPattern.test(lower)) {
    if (language === 'ta') return 'ta-IN-ValluvarNeural';
    return 'en-US-DavisNeural';
  }

  if (femaleElderPattern.test(lower)) {
    if (language === 'ta') return 'ta-IN-PallaviNeural';
    return 'en-US-AriaNeural';
  }

  return null;
}

const emotionToStyle = {
  joy: "cheerful",
  admiration: "friendly",
  amusement: "cheerful",
  excitement: "cheerful",
  pride: "cheerful",
  gratitude: "friendly",
  relief: "friendly",
  optimism: "cheerful",
  grief: "sad",
  sadness: "sad",
  disappointment: "sad",
  remorse: "sad",
  embarrassment: "sad",
  fear: "fearful",
  nervousness: "fearful",
  anger: "angry",
  annoyance: "angry",
  disapproval: "angry",
  neutral: "neutral",
  sentimental: "gentle",
  affection: "gentle",
  love: "gentle",
  caring: "gentle",
  lonely: "sad",
  jealous: "angry",
  surprise: "cheerful",
  curiosity: "friendly",
  desire: "friendly",
  realization: "friendly",
  confusion: "neutral",
  approval: "friendly"
};

const EMOTION_ALIASES = {
  angry: "anger",
  anger: "anger",
  sad: "sad",
  sadness: "sad",
  lonely: "sad",
  fear: "fear",
  fearful: "fear",
  joy: "happy",
  cheerful: "happy",
  happy: "happy",
  admiration: "sentimental",
  affection: "sentimental",
  sentimental: "sentimental",
  love: "sentimental",
  neutral: "neutral"
};

function getEmotionProfile(emotion) {
  const key = (emotion || "neutral").toLowerCase();
  const mapped = EMOTION_ALIASES[key] || key;
  return EMOTION_MAP[mapped] || EMOTION_MAP.neutral;
}

function computeProsody(role, emotion) {
  if (role === "narrator") {
    return {
      style: "general",
      pitch: "0%",
      rate: "0.92"
    };
  }

  const profile = getEmotionProfile(emotion);
  const rawRate = profile.rate || 1.05;
  const finalRate = Math.min(1.1, Math.max(1.05, rawRate));
  return {
    style: profile.style || "general",
    pitch: profile.pitch || "0%",
    rate: finalRate.toFixed(2)
  };
}

const emotionalWords = ["love", "fear", "magic", "dark", "alone", "forever"];

function addPauses(text) {
  return text
    .replace(/, /g, ', <break time="150ms"/> ')
    .replace(/\. /g, '. <break time="300ms"/> ');
}

function addDialoguePause(context, dialogue) {
  if (context && dialogue) {
    return `<break time="500ms"/> ` + dialogue;
  }
  return dialogue;
}

function addBreathing(text) {
  if (text.length > 120) {
    return text.replace(/(.{60})/, '$1 <break time="200ms"/>');
  }
  return text;
}

function addEmphasis(text, emotion) {
  if (emotion === "neutral") return text;

  emotionalWords.forEach(word => {
    const regex = new RegExp(`\\b${word}\\b`, "gi");
    text = text.replace(regex, `<emphasis level="moderate">${word}</emphasis>`);
  });

  return text;
}

async function predictEmotion(sentence) {
  return mlClient.analyzeText(sentence);
}

async function translateTo(text, targetLang) {
  if (!text) return "";
  try {
    const result = await translate(text, { to: targetLang });
    return result?.text || text;
  } catch (err) {
    console.warn(`⚠️ Translation failed (${targetLang}): ${err.message}`);
    return text;
  }
}

async function processEmotion(text) {
  const prediction = await predictEmotion(text);
  const emotion = (prediction?.emotion || "neutral").toLowerCase();
  return { text, emotion };
}

async function processLanguagePipeline(text, targetLang) {
  // PART 2 & 6: Use withTimeout and safeTranslate
  async function withTimeout(promise, ms = 10000) {
    return Promise.race([
      promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Timeout")), ms)
      )
    ]);
  }

  async function safeTranslate(text, target) {
    try {
      return await withTimeout(translateTo(text, target), 8000);
    } catch (e) {
      console.log("⚠️ Translation failed, fallback:", text);
      return text; // fallback
    }
  }

  const englishText = await safeTranslate(text, "en");
  const processed = await processEmotion(englishText);
  const finalText = await safeTranslate(processed.text, targetLang);

  return {
    text: finalText,
    emotion: processed.emotion
  };
}

function getStyleForEmotion(emotion) {
  const mood = (emotion || "neutral").toLowerCase();
  if (mood === "neutral") return "neutral";
  const profile = getEmotionProfile(mood);
  return profile?.style || "neutral";
}

function processSegment(segment, lastSpeaker) {
  // Skip empty text
  if (!segment.text || !segment.text.trim()) {
    return { ssml: '', speaker: null };
  }
  let speaker, voice, text, ssml;
  if (segment.type === 'dialogue' && segment.detectedSpeaker) {
    speaker = cleanSpeaker(segment.detectedSpeaker) || 'Narrator';
    voice = getCharacterVoice(speaker) || NARRATOR_VOICE;
    text = escapeXml(segment.text);
    text = addPauses(text);
    text = addBreathing(text);
    text = addEmphasis(text, segment.emotion);
    ssml = `<voice name="${voice}"><prosody rate="${segment.rate}"><mstts:express-as style="${segment.style}" styledegree="1.2">${text}</mstts:express-as></prosody></voice>`;
  } else {
    // Narration
    voice = NARRATOR_VOICE;
    text = escapeXml(segment.text);
    text = addPauses(text);
    text = addBreathing(text);
    ssml = `<voice name="${voice}"><prosody rate="1.0">${text}</prosody></voice>`;
    speaker = null;
  }
  return { ssml, speaker };
}

function wrapSSML(content) {
  // Always return valid <speak> with fallback if content is empty
  const safeContent = content && content.trim() ? content : `<voice name="${NARRATOR_VOICE}"><prosody rate="1.0">[No content]</prosody></voice>`;
  return `
  <speak version="1.0"
    xmlns="http://www.w3.org/2001/10/synthesis"
    xmlns:mstts="http://www.w3.org/2001/mstts"
    xml:lang="en-US">
    ${safeContent}
  </speak>
  `;
}

function synthesizeSsmlToFile(ssml, outputFile) {
  return new Promise((resolve, reject) => {
    const speechConfig = sdk.SpeechConfig.fromSubscription(
      process.env.AZURE_SPEECH_KEY,
      process.env.AZURE_REGION
    );
    speechConfig.speechSynthesisOutputFormat =
      sdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;

    const audioConfig = sdk.AudioConfig.fromAudioFileOutput(outputFile);
    const synthesizer = new sdk.SpeechSynthesizer(speechConfig, audioConfig);

    synthesizer.speakSsmlAsync(
      ssml,
      result => {
        if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
          resolve();
        } else {
          reject(new Error(result.errorDetails || "Unknown synthesis failure"));
        }
        synthesizer.close();
      },
      err => {
        synthesizer.close();
        reject(err);
      }
    );
  });
}

// ---------- Translations ----------
// ---------- Translations ----------
const translations = {
  en: {
    welcome: "Welcome to VisionSpeak - Your Accessibility Assistant",
    myVoiceTitle: "My Voice",
    myVoiceDesc: "Customize your personal voice and speech preferences.",
    myVoiceBtn: "Go to My Voice",
    narrationTitle: "Narration Engine",
    narrationDesc: "Convert text into expressive speech.",
    narrationBtn: "Try Narration",
    senseViewTitle: "Sense View",
    senseViewDesc: "Experience real-time object and text recognition.",
    senseViewBtn: "Start Sense View",
  },
  ta: {
    welcome: "விஷன் ஸ்பீக் - உங்கள் அணுகல் உதவியாளருக்கு வரவேற்கிறோம்",
    myVoiceTitle: "என் குரல்",
    myVoiceDesc: "உங்கள் விருப்ப மொழி மற்றும் குரல் சுயவிவரத்தைத் தேர்ந்தெடுக்கவும்.",
    narrationTitle: "குரல் இயந்திரம்",
    narrationDesc: "எந்த உரையையும் மனிதர்களைப் போன்ற குரலாக மாற்றவும்.",
    senseViewTitle: "சென்ஸ் வியூ",
    senseViewDesc: "உண்மைக்கால பொருள் கண்டறிதல் மற்றும் எச்சரிக்கைகள்.",
    myVoiceBtn: "என் குரல்",
    narrationBtn: "குரல் இயந்திரம்",
    senseViewBtn: "சென்ஸ் வியூ",
  },
  hi: {
    welcome: "विज़नस्पीक में आपका स्वागत है - आपका एक्सेसिबिलिटी सहायक",
    myVoiceTitle: "मेरी आवाज़",
    myVoiceDesc: "अपनी पसंदीदा भाषा और वॉइस प्रोफ़ाइल चुनें।",
    narrationTitle: "कथन इंजन",
    narrationDesc: "किसी भी पाठ को मानव जैसी आवाज़ में बदलें।",
    senseViewTitle: "सेंस व्यू",
    senseViewDesc: "सुरक्षित नेविगेशन और जागरूकता के लिए रीयल-टाइम ऑब्जेक्ट डिटेक्शन।",
    myVoiceBtn: "मेरी आवाज़",
    narrationBtn: "कथन इंजन",
    senseViewBtn: "सेंस व्यू",
  },
  te: {
    welcome: "విజన్ స్పీక్‌కి స్వాగతం - మీ యాక్సెసిబిలిటీ సహాయకుడు",
    myVoiceTitle: "నా వాయిస్",
    myVoiceDesc: "మీ ఇష్టమైన భాష మరియు వాయిస్ ప్రొఫైల్‌ను ఎంచుకోండి.",
    narrationTitle: "నరేషన్ ఇంజిన్",
    narrationDesc: "ఏదైనా టెక్స్ట్‌ను మానవ వలె ఉన్న వాయిస్‌లోకి మార్చండి.",
    senseViewTitle: "సెన్స్ వ్యూ",
    senseViewDesc: "రియల్-టైమ్ ఆబ్జెక్ట్ డిటెక్షన్ మరియు స్మార్ట్ అలర్ట్స్.",
    myVoiceBtn: "నా వాయిస్",
    narrationBtn: "నరేషన్ ఇంజిన్",
    senseViewBtn: "సెన్స్ వ్యూ",
  },
  ml: {
    welcome: "വിഷൻസ്പീക്കിലേക്ക് സ്വാഗതം - നിങ്ങളുടെ ആക്സസിബിലിറ്റി സഹായി",
    myVoiceTitle: "എന്റെ ശബ്ദം",
    myVoiceDesc: "നിങ്ങളുടെ ഇഷ്ടഭാഷയും ശബ്ദ പ്രൊഫൈലും തിരഞ്ഞെടുക്കുക.",
    narrationTitle: "വിവരണ എഞ്ചിൻ",
    narrationDesc: "ഏതെങ്കിലും ടെക്സ്റ്റ് മനുഷ്യനെപ്പോലുള്ള ശബ്ദത്തിലേക്ക് മാറ്റുക.",
    senseViewTitle: "സെൻസ് വ്യൂ",
    senseViewDesc: "സുരക്ഷിതമായ നാവിഗേഷനും ജാഗ്രതക്കും റിയൽ-ടൈം ഒബ്ജക്ട് ഡിറ്റെക്ഷൻ.",
    myVoiceBtn: "എന്റെ ശബ്ദം",
    narrationBtn: "വിവരണ എഞ്ചിൻ",
    senseViewBtn: "സെൻസ് വ്യൂ",
  },
  kn: {
    welcome: "ವಿಷನ್‌ಸ್ಪೀಕ್‌ಗೆ ಸ್ವಾಗತ - ನಿಮ್ಮ ಪ್ರಾಪ್ಯತೆಯ ಸಹಾಯಕ",
    myVoiceTitle: "ನನ್ನ ಧ್ವನಿ",
    myVoiceDesc: "ನಿಮ್ಮ ಇಷ್ಟದ ಭಾಷೆ ಮತ್ತು ಧ್ವನಿ ಪ್ರೊಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ.",
    narrationTitle: "ವಿವರಣೆ ಎಂಜಿನ್",
    narrationDesc: "ಯಾವುದೇ ಪಠ್ಯವನ್ನು ಮಾನವನಂತಹ ಧ್ವನಿಯಾಗಿ ಪರಿವರ್ತಿಸಿ.",
    senseViewTitle: "ಸೆನ್ಸ್ ವ್ಯೂ",
    senseViewDesc: "ಸುರಕ್ಷಿತ ನ್ಯಾವಿಗೇಶನ್‌ಗಾಗಿ ಮತ್ತು ಜಾಗೃತಿಗಾಗಿ ರಿಯಲ್-ಟೈಮ್ ಆಬ್ಜೆಕ್ಟ್ ಡಿಟೆಕ್ಷನ್.",
    myVoiceBtn: "ನನ್ನ ಧ್ವನಿ",
    narrationBtn: "ವಿವರಣೆ ಎಂಜಿನ್",
    senseViewBtn: "ಸೆನ್ಸ್ ವ್ಯೂ",
  },
};

// ---------- Middleware ----------
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/static', express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');

app.use(session({
  secret: 'visionspeak_secret',
  resave: false,
  saveUninitialized: true
}));

// ✅ MongoDB Connection
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch(err => console.error("❌ MongoDB Connection Error:", err));

const upload = multer({ storage: multer.memoryStorage() });

// --- FIX 2: DEFINE AUDIODIR ---
const audioDir = path.join(__dirname, 'public', 'audio');
if (!fs.existsSync(audioDir)) {
  fs.mkdirSync(audioDir, { recursive: true });
}

// ---------- Routes ----------
app.get('/', (req, res) => res.redirect('/welcome'));
app.get('/welcome', (req, res) => res.render('welcome'));
app.get('/signup', (req, res) => res.render('signup'));
app.get('/login', (req, res) => res.render('login'));

app.get('/home', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  const lang = req.session.language || 'en';
  res.render('home', { 
    name: req.session.user.name, 
    email: req.session.user.email, 
    translations: translations[lang] 
  });
});

app.get('/voice-selection', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  res.render('voice-selection', { 
    name: req.session.user.name, 
    email: req.session.user.email 
  });
});
app.post('/voice-selection', (req, res) => {
  req.session.language = req.body.language || 'en';
  res.redirect('/home');
});

app.get('/senseview', (req, res) => res.render('senseview'));
app.get('/about', (req, res) => res.render('about'));
app.get('/narration', (req, res) => {
  if (!req.session.user) return res.redirect('/login');
  res.render('narration', { translations: translations[req.session.language || 'en'] });
});

// ---------- Narration Upload & Processing (Enhanced with Character Tracking + ML Analysis + SSML Chunking) ----------
app.post('/narration', upload.single('file'), async (req, res) => {
  if (!req.session.user) return res.redirect('/login');

  console.log("Starting narration pipeline");

  const file = req.file;
  const filePath = file?.path;
  let extractedText = "";

  try {
    // --- FILE EXTRACTION ---
    const fileExt = file ? path.extname(file.originalname).toLowerCase() : '';
    const mimeType = file ? file.mimetype : '';

    if (fileExt === '.pdf' || mimeType === 'application/pdf') {
      const pdfBuffer = file && file.buffer ? file.buffer : fs.readFileSync(filePath);
      const data = await pdfParse(pdfBuffer);
      extractedText = data.text;
      console.log('✅ Text extracted from PDF');
    } else if (fileExt === '.txt' || mimeType === 'text/plain') {
      extractedText = file && file.buffer
        ? file.buffer.toString('utf8')
        : fs.readFileSync(filePath, 'utf8');
      console.log('✅ Text extracted from TXT');
    } else if (fileExt === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const result = file && file.buffer
        ? await mammoth.extractRawText({ buffer: file.buffer })
        : await mammoth.extractRawText({ path: filePath });
      extractedText = result.value;
      console.log('✅ Text extracted from DOCX');
    } else if (file && file.buffer) {
      console.log('🖼️ Running OCR using buffer');
      const result = await Tesseract.recognize(file.buffer, "eng", {
        logger: m => {} // Suppress Tesseract warnings
      });
      extractedText = result?.data?.text || '';
      if (!extractedText) {
        return res.send("⚠️ Could not extract text from image. Please try a different file.");
      }
      console.log('✅ Text extracted from buffer OCR');
    } else {
      const defaultPath = filePath || (file && file.originalname ? path.join(__dirname, file.originalname) : null);
      if (!defaultPath) {
        return res.send("⚠️ No valid file path or buffer available for extraction.");
      }
      extractedText = fs.readFileSync(defaultPath, 'utf8');
      console.log('✅ Text extracted (default fallback)');
    }

    if (!extractedText.trim()) {
      return res.send("⚠️ No text could be extracted from the file.");
    }

    console.log(`📄 Extracted ${extractedText.length} characters from file`);

    console.log("OCR completed");

    // --- LANGUAGE DETECTION ---
    const detectedLang = detectLanguage(extractedText);
    const selectedLang = req.body.language || req.session.language || 'en';
    const inputLang = detectedLang;
    console.log("Input language:", inputLang);
    console.log("Selected output language:", selectedLang);

    const characterTracker = new CharacterTracker(selectedLang);

    async function translateWithTimeout(text, fromLang, toLang) {
      if (!text) return "";
      if (fromLang === toLang) return text;

      let lastError = null;
      for (let attempt = 1; attempt <= 3; attempt++) { // Retry up to 2 times (3 attempts total)
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);

        try {
          const options = { to: toLang, signal: controller.signal };
          if (fromLang && fromLang !== 'auto') options.from = fromLang;

          const result = await translate(text, options);
          return result?.text || text;
        } catch (err) {
          lastError = err;
          if (err.name === 'AbortError') {
            console.warn(`⚠️ Translation attempt ${attempt} timed out (${fromLang}->${toLang}) for: ${text.substring(0, 20)}...`);
          } else {
            console.warn(`⚠️ Translation attempt ${attempt} failed (${fromLang}->${toLang}):`, err.message || err);
          }
          
          if (attempt < 3) {
            // Add delay between retries
            await new Promise(resolve => setTimeout(resolve, 800));
          }
        } finally {
          clearTimeout(timeoutId);
        }
      }

      // If all retries failed, fallback to original text (English)
      console.error(`❌ Translation failed after 3 attempts (${fromLang}->${toLang}), using fallback: ${text.substring(0, 20)}...`);
      return text; // Fallback to original text
    }

    // --- STEP 1: NORMALIZE + TRANSLATE TO ENGLISH ---
    const normalizedText = normalizeText(extractedText);
    console.log(`🧼 Normalized input length: ${normalizedText.length}`);

    let englishText = normalizedText;
    if (inputLang !== 'en') {
      englishText = await translateWithTimeout(normalizedText, inputLang, 'en');
    }
    console.log(`🌐 Translated to English length: ${englishText.length}`);

    const englishSentences = mergeBrokenQuotes(splitSentences(englishText)).filter(s => s && s.trim());
    console.log(`→ Split into ${englishSentences.length} English sentence(s)`);
    console.log('English sentences:', englishSentences.slice(0, 5));

    // --- STEP 2: ANALYZE ALL SENTENCES IN PARALLEL ---
    const analyses = await Promise.all(
      englishSentences.map(englishSentence => mlClient.analyzeText(englishSentence))
    );

    // --- STEP 3: PROCESS SENTENCES INTO SEGMENTS ---
    let segments = [];
    const narrationCharacters = new Set();

    analyses.forEach((analysis, index) => {
      const englishSentence = englishSentences[index];

      console.log("Processing sentence:", englishSentence);
      console.log("ML ANALYSIS");
      console.log("Emotion:", analysis.emotion);
      console.log("Tone:", analysis.tone);

      const emotion = analysis.emotion || 'neutral';

      // Split dialogue on English text
      const dialogueSplit = splitDialogue(englishSentence);
      const narrationText = dialogueSplit.narration;
      const dialogueText = dialogueSplit.dialogue;

      console.log("Narration:", narrationText);
      console.log("Dialogue:", dialogueText);

      // Detect speaker from English narration
      const speaker = narrationText ? detectSpeaker(narrationText, characterTracker) : 'Narrator';
      console.log("Detected speaker:", speaker);
      if (speaker !== "Narrator") {
        narrationCharacters.add(speaker);
      }

      // Add narration segment
      if (narrationText && narrationText.trim()) {
        segments.push({
          type: 'narration',
          text: narrationText,
          speaker: "Narrator",
          emotion: 'neutral'
        });
      }

      // Add dialogue segment
      if (dialogueText && dialogueText.trim()) {
        segments.push({
          type: 'dialogue',
          text: dialogueText,
          speaker: speaker,
          emotion: emotion
        });
      }
    });

    console.log("Segments created:", segments.length);

    console.log("Sentence parsing completed");

    // --- STEP 4: TRANSLATE TO TARGET LANGUAGE ---
    const segmentsToTranslate = segments.filter(seg => selectedLang !== 'en');
    const translations = await Promise.all(
      segmentsToTranslate.map(seg => translateWithTimeout(seg.text, 'en', selectedLang))
    );

    let transIndex = 0;
    const finalSegments = segments.map(seg => {
      if (selectedLang === 'en') {
        return { ...seg, text: seg.text };
      } else {
        const originalText = seg.text || "";
        let translatedText = translations[transIndex++] || originalText;

        // Translation quality cleanup
        translatedText = translatedText.replace(/\s+/g, " ");
        translatedText = translatedText.replace(/�/g, "");
        translatedText = translatedText.replace(/([?.!,]){2,}/g, "$1");
        translatedText = translatedText.trim();

        if (translatedText.length < (originalText.length * 0.5)) {
          translatedText = originalText;
        }

        console.log("Translation result:", originalText, "->", translatedText);
        return { ...seg, text: translatedText };
      }
    });

    // --- STEP 5: CHARACTER VOICE MAPPING ---
    const narratorVoice = characterTracker.getNarratorVoice(selectedLang);

    // Collect all characters
    finalSegments.forEach(seg => {
      if (seg.speaker !== "Narrator") {
        narrationCharacters.add(seg.speaker);
      }
    });

    // Collect context for each character (first dialogue text)
    const characterContexts = {};
    finalSegments.forEach(seg => {
      if (seg.speaker !== "Narrator" && !characterContexts[seg.speaker]) {
        characterContexts[seg.speaker] = seg.text;
      }
    });

    // Create persistent voice map
    const voiceMap = {};
    narrationCharacters.forEach(character => {
      const context = characterContexts[character] || '';
      voiceMap[character] = characterTracker.getCharacterVoice(character, context, selectedLang);
      console.log("Voice for", character, ":", voiceMap[character]);
    });
    voiceMap["Narrator"] = narratorVoice;
    console.log("Narrator voice:", narratorVoice);

    // --- STEP 6: BUILD SSML ---
    let finalSSML = "";
    for (let i = 0; i < finalSegments.length; i++) {
      const seg = finalSegments[i];
      const voice = voiceMap[seg.speaker];
      const isNarrator = seg.speaker === "Narrator";
      const style = isNarrator ? 'neutral' : (emotionToStyle[seg.emotion] || 'neutral');

      console.log("Segment:", seg.text);
      console.log("Speaker:", seg.speaker);
      console.log("Voice:", voice);
      console.log("Emotion:", seg.emotion);
      console.log("Style:", style);

      let prosodyAttrs = 'rate="0.95" pitch="+2%"'; // default prosody
      if (!isNarrator) {
        // Emotion-based prosody adjustments
        switch (seg.emotion) {
          case 'joy':
            prosodyAttrs = 'rate="1.0" pitch="+4%"';
            break;
          case 'sadness':
            prosodyAttrs = 'rate="0.85" pitch="-2%"';
            break;
          case 'anger':
            prosodyAttrs = 'rate="1.05" pitch="+5%"';
            break;
          case 'fear':
            prosodyAttrs = 'rate="0.9" pitch="+3%"';
            break;
          case 'excitement':
            prosodyAttrs = 'rate="1.1" pitch="+3%"';
            break;
          default:
            prosodyAttrs = 'rate="0.95" pitch="+2%"';
        }
      }

      if (isNarrator) {
        let narrationSSML = `<voice name="${voice}"><prosody rate="1.0">${escapeXml(seg.text)}`;
        // Add break when transitioning from narration to dialogue
        if (i < finalSegments.length - 1 && finalSegments[i + 1].speaker !== "Narrator") {
          narrationSSML += '<break time="300ms"/>';
        }
        narrationSSML += '</prosody></voice>';
        finalSSML += narrationSSML;
      } else {
        finalSSML += `<voice name="${voice}"><mstts:express-as style="${style}"><prosody ${prosodyAttrs}>${escapeXml(seg.text)}</prosody></mstts:express-as></voice>`;
      }
    }

    const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="http://www.w3.org/2001/mstts" xml:lang="en-US">${finalSSML}</speak>`;

    console.log("Final SSML length:", ssml.length);

    // Validate SSML
    if (!ssml || ssml.length < 100) {
      console.error('Invalid SSML generated');
      return res.status(500).json({ success: false, error: 'Failed to generate valid SSML' });
    }

      
    console.log("Final SSML length:", ssml.length);

    // --- STEP 7: SYNTHESIZE AUDIO ---
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });
    const finalAudioPath = path.join(audioDir, `narration-${Date.now()}.mp3`);

    await synthesizeSsmlToFile(ssml, finalAudioPath);

    const audioFile = `/static/audio/${path.basename(finalAudioPath)}`;
    console.log(`✅ Audio synthesis completed`);

    // --- STEP 8: RETURN RENDERED PAGE ---
    const translatedText = finalSegments.map(seg => seg.text);

    res.locals.translations = translations['en'];

    res.render('narration-result', {
      audioFile,
      translatedText,
      voiceMap,
      characters: Array.from(narrationCharacters),
      detectedLanguage: inputLang,
      outputLanguage: selectedLang,
      translations: translations['en'],
      voice: 'Auto-detected',
      tone: 'ML-enhanced',
      extractedText: translatedText.join(' '),
      truncated: false
    });

  } catch (err) {
    console.error("❌ Narration error:", err);
    console.error(err.stack);
    res.locals.translations = translations['en'];
    res.status(500).render('narration', { 
      translations: translations['en'],
      error: err.message 
    });
  } finally {
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (e) {
        console.warn('Could not delete temp file');
      }
    }
  }
});

// ---------- Auth ----------
app.post('/signup', async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.findOne({ email })) return res.send('User already exists');
  await User.create({ name, email, password: await bcrypt.hash(password, 10) });
  res.redirect('/login');
});
app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) return res.send('Invalid email or password');
  req.session.user = { name: user.name, email: user.email };
  res.redirect('/home');
});
app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));

// ---------- Start ----------
async function startServer() {
  const PORT = 3001;
  try {
    await killPort(PORT);
    console.log(`✅ Killed existing process on port ${PORT}`);
  } catch (err) {
    console.warn(`⚠️ Could not kill port ${PORT} (may be free already):`, err.message || err);
  }

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
}

startServer();

