// app.js - updated with Azure TTS narration + Translation + SSML + Auto Dialogue Voices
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
const Tesseract = require('tesseract.js');
const sdk = require("microsoft-cognitiveservices-speech-sdk");
const Sentiment = require('sentiment');
const translate = require('@iamtraction/google-translate');

const User = require('./models/User');

dotenv.config();
const app = express();
const sentiment = new Sentiment();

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

const upload = multer({ dest: 'uploads/' });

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

// ---------- Narration Upload & Processing (with Translation + SSML + Auto Dialogue Voices) ----------
app.post('/narration', upload.single('file'), async (req, res) => {
  if (!req.session.user) return res.redirect('/login');

  const langPref = req.session.language || 'en';
  const filePath = req.file.path;
  let extractedText = "";

  try {
    // --- File Handling ---
    if (req.file.mimetype === 'application/pdf') {
      const data = await pdfParse(fs.readFileSync(filePath));
      extractedText = data.text;
    } else if (req.file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const result = await mammoth.extractRawText({ path: filePath });
      extractedText = result.value;
    } else if (req.file.mimetype.startsWith('image/')) {
      const result = await Tesseract.recognize(filePath, langPref);
      extractedText = result.data.text;
    } else {
      extractedText = fs.readFileSync(filePath, 'utf8');
    }

    if (!extractedText.trim()) {
      return res.send("⚠ No text could be extracted from file.");
    }

    // --- Translate text ---
    let translatedText = extractedText;
    if (langPref !== 'en') {
      const translation = await translate(extractedText, { to: langPref });
      translatedText = translation.text;
    }

    // --- Voice selection per language ---
    let narratorVoice, characterVoice;
    switch (langPref) {
      case 'hi': narratorVoice = "hi-IN-SwaraNeural"; characterVoice = "hi-IN-MadhurNeural"; break;
      case 'ta': narratorVoice = "ta-IN-PallaviNeural"; characterVoice = "ta-IN-ValluvarNeural"; break;
      case 'te': narratorVoice = "te-IN-ShrutiNeural"; characterVoice = "te-IN-MohanNeural"; break;
      case 'ml': narratorVoice = "ml-IN-SobhanaNeural"; characterVoice = "ml-IN-MidhunNeural"; break;
      case 'kn': narratorVoice = "kn-IN-SapnaNeural"; characterVoice = "kn-IN-GaganNeural"; break;
      default: narratorVoice = "en-US-JennyNeural"; characterVoice = "en-US-GuyNeural"; break;
    }

    // --- Detect dialogues (split narration vs character speech) ---
    const dialogueRegex = /"([^"]+)"/g;
    let ssmlParts = [];
    let lastIndex = 0;
    let match;

    while ((match = dialogueRegex.exec(translatedText)) !== null) {
      // Narrator before dialogue
      const before = translatedText.substring(lastIndex, match.index).trim();
      if (before) {
        ssmlParts.push(`
          <voice name='${narratorVoice}'>
            <mstts:express-as style='calm'>
              ${before}
            </mstts:express-as>
          </voice>
        `);
      }
      // Dialogue itself
      const dialogue = match[1];
      if (dialogue) {
        ssmlParts.push(`
          <voice name='${characterVoice}'>
            <mstts:express-as style='cheerful'>
              ${dialogue}
            </mstts:express-as>
          </voice>
        `);
      }
      lastIndex = dialogueRegex.lastIndex;
    }
    // Narrator after last dialogue
    if (lastIndex < translatedText.length) {
      const after = translatedText.substring(lastIndex).trim();
      if (after) {
        ssmlParts.push(`
          <voice name='${narratorVoice}'>
            <mstts:express-as style='calm'>
              ${after}
            </mstts:express-as>
          </voice>
        `);
      }
    }

    // --- Build SSML ---
    const ssml = `
      <speak version='1.0'
             xmlns='http://www.w3.org/2001/10/synthesis'
             xmlns:mstts='https://www.w3.org/2001/mstts'
             xml:lang='${langPref}'>
        ${ssmlParts.join("\n")}
      </speak>
    `;

    // --- Generate Audio ---
    const audioDir = path.join(__dirname, 'public', 'audio');
    if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir);
    const audioFile = `/static/audio/${Date.now()}.mp3`;
    const outputPath = path.join(audioDir, path.basename(audioFile));

    const speechConfig = sdk.SpeechConfig.fromSubscription(
      process.env.AZURE_SPEECH_KEY,
      process.env.AZURE_REGION
    );
    speechConfig.speechSynthesisOutputFormat =
      sdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;

    const audioConfig = sdk.AudioConfig.fromAudioFileOutput(outputPath);
    const synthesizer = new sdk.SpeechSynthesizer(speechConfig, audioConfig);

    await new Promise((resolve, reject) => {
      synthesizer.speakSsmlAsync(
        ssml,
        result => {
          if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
            console.log("✅ Speech synthesis completed.");
            resolve();
          } else {
            console.error("❌ Speech synthesis failed:", result.errorDetails);
            reject(new Error(result.errorDetails));
          }
          synthesizer.close();
        },
        err => {
          console.error("❌ Error synthesizing:", err);
          synthesizer.close();
          reject(err);
        }
      );
    });

    res.render('narration-result', {
      translations: translations[langPref],
      audioFile,
      voice: narratorVoice + " + " + characterVoice,
      tone: "auto (calm for narration, cheerful for dialogue)",
      truncated: extractedText.length > 4900,
      extractedText: translatedText.substring(0, 4900)
    });

  } catch (err) {
    console.error("Narration error:", err);
    res.status(500).send("❌ Error processing narration.");
  } finally {
    fs.unlinkSync(filePath); // cleanup upload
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
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT}`));
