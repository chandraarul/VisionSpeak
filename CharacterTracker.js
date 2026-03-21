/**
 * CharacterTracker - Intelligent character management for narration
 * Detects character names, infers gender/age, and assigns consistent voices
 */

function detectGender(text = "") {
  const malePronoun = /\b(he|him|his|himself)\b/i;
  const femalePronoun = /\b(she|her|hers|herself)\b/i;

  if (malePronoun.test(text) && !femalePronoun.test(text)) return "male";
  if (femalePronoun.test(text) && !malePronoun.test(text)) return "female";

  // Gender keywords detection
  const maleKeywords = /\b(man|boy|father|king|uncle|brother|grandfather|old man)\b/i;
  const femaleKeywords = /\b(woman|girl|mother|queen|aunt|sister|grandmother|old woman)\b/i;

  if (maleKeywords.test(text) && !femaleKeywords.test(text)) return "male";
  if (femaleKeywords.test(text) && !maleKeywords.test(text)) return "female";

  const commonMaleNames = ["John", "David", "Michael", "James", "Robert", "Raj", "Arjun", "Vikram", "Ravi", "Amit", "Sanjay", "Rohan", "Kumar", "Raja", "Akhil", "Arun"];
  const commonFemaleNames = ["Mary", "Sarah", "Emma", "Lisa", "Priya", "Ananya", "Neha", "Anjali", "Meera", "Asha", "Pooja", "Sita", "Kavya", "Nisha"];

  const tokens = text.match(/\b[A-Z][a-z]+\b/g) || [];
  for (const token of tokens) {
    if (commonMaleNames.includes(token)) return "male";
    if (commonFemaleNames.includes(token)) return "female";
  }

  return "female";
}

class CharacterTracker {
  constructor(language = 'en') {
    this.characters = new Map(); // name -> { gender, age, voice, timeline }
    this.language = language;
    this.characterVoices = {};
    this.ageGroups = ['child', 'teen', 'adult', 'old'];
    this.genderGroups = ['male', 'female', 'neutral'];
  }

  /**
   * Strict language lock for narrator/character voices
   * Prevents cross-language voice usage
   */
  getLockedVoices(language) {
    if (language === 'en') {
      return {
        narrator: 'en-GB-SoniaNeural',
        male: 'en-US-GuyNeural',
        female: 'en-GB-LibbyNeural',
        neutral: 'en-US-GuyNeural'
      };
    }
    if (language === 'ta') {
      return {
        narrator: 'ta-IN-PallaviNeural',
        male: 'ta-IN-ValluvarNeural',
        female: 'ta-IN-PallaviNeural',
        neutral: 'ta-IN-ValluvarNeural'
      };
    }
    return null;
  }

  /**
   * Select voice for a specific language without mutating tracker state
   */
  selectVoiceForLanguage(language, gender, age) {
    const locked = this.getLockedVoices(language);
    if (locked) return locked[gender] || locked.neutral;

    if (language === 'hi') return this.selectHindiVoice(gender, age);
    if (language === 'ta') return this.selectTamilVoice(gender, age);
    if (language === 'te') return this.selectTeluguVoice(gender, age);
    if (language === 'ml') return this.selectMalayalamVoice(gender, age);
    if (language === 'kn') return this.selectKannadVoice(gender, age);
    return this.selectEnglishVoice(gender, age);
  }

  /**
   * Detect character names from text
   * Looks for capitalized words that appear to be names
   */
  detectCharacterNames(text) {
    // Simple pattern: "said Name", "Name said", etc.
    const namePattern = /(?:said|asked|replied|whispered|murmured|laughed|chuckled|shouted|cried|exclaimed|called|answered|responded|told|explained|described|announced|declared|stated|mentioned|added|concluded|finished|ended|started|opened|closed)\s+([A-Z][a-z]+)|"[^"]*"\s+(?:said|asked|replied|began|continued|exclaimed)\s+([A-Z][a-z]+)|([A-Z][a-z]+)\s+(?:said|asked|replied|began|continued|exclaimed)/g;
    const names = new Set();
    
    let match;
    while ((match = namePattern.exec(text)) !== null) {
      const name = match[1] || match[2] || match[3];
      if (name && name.length >= 3 && !this.isStopword(name)) {
        names.add(name);
      }
    }
    
    return Array.from(names);
  }

  /**
   * Check if a word is a common stopword that shouldn't be treated as a character
   */
  isStopword(word) {
    const STOPWORDS = ["and", "the", "but", "then", "that", "this", "with", "for", "are", "was", "were", "has", "had", "have", "will", "can", "could", "would", "should", "may", "might", "must", "shall", "did", "does", "doing", "done"];
    return STOPWORDS.includes(word.toLowerCase());
  }

  /**
   * Infer gender from context clues
   * Uses titles, pronouns, and name hints
   */
  inferGender(context, name = '') {
    // Title-based detection
    const maleTitle = /\b(Mr|Dr|Prof|Sir)\b/i;
    const femaleTitle = /\b(Mrs|Ms|Miss|Dr|Prof|Lady)\b/i;
    
    // Pronoun-based detection
    const malePronoun = /\b(he|him|his|himself)\b/i;
    const femalePronoun = /\b(she|her|hers|herself)\b/i;
    
    let maleScore = 0;
    let femaleScore = 0;
    
    if (maleTitle.test(context)) maleScore += 2;
    if (femaleTitle.test(context)) femaleScore += 2;
    if (malePronoun.test(context)) maleScore += 1;
    if (femalePronoun.test(context)) femaleScore += 1;
    
    // Common name hints (basic)
    const commonMaleNames = ['John', 'David', 'Michael', 'James', 'Robert', 'Raj', 'Arjun', 'Vikram', 'Ravi', 'Amit', 'Sanjay', 'Rohan', 'Kumar', 'Raja', 'Akhil'];
    const commonFemaleNames = ['Mary', 'Sarah', 'Emma', 'Lisa', 'Priya', 'Ananya', 'Neha', 'Anjali', 'Meera', 'Asha', 'Pooja', 'Sita', 'Kavya', 'Nisha'];
    
    if (commonMaleNames.includes(name)) maleScore += 2;
    if (commonFemaleNames.includes(name)) femaleScore += 2;
    
    if (maleScore > femaleScore) return 'male';
    if (femaleScore > maleScore) return 'female';
    return 'neutral';
  }

  /**
   * Infer age from context clues
   * Looks for age indicators: child, teen, adult, old
   */
  inferAge(context, name = '') {
    const childIndicators = /\b(child|boy|girl|kid|little|young|baby|infant|childhood|son|daughter)\b/i;
    const teenIndicators = /\b(teen|teenager|adolescent|youth|young man|young woman|high school|schoolboy|schoolgirl)\b/i;
    const oldIndicators = /\b(elderly|senior|grandpa|grandma|grandfather|grandmother|aged|old man|old woman|aged man|aged woman)\b/i;

    if (childIndicators.test(context)) return 'child';
    if (teenIndicators.test(context)) return 'teen';
    if (oldIndicators.test(context)) return 'old';

    // Try infer from explicit age patterns
    const ageMatch = context.match(/\b(\d{1,2})\b/);
    if (ageMatch) {
      const age = parseInt(ageMatch[1], 10);
      if (age <= 12) return 'child';
      if (age <= 19) return 'teen';
      if (age >= 60) return 'old';
      return 'adult';
    }

    return 'adult'; // default
  }

  /**
   * Get or create character with inferred properties
   */
  getCharacter(name, context = '') {
    if (this.characters.has(name)) {
      return this.characters.get(name);
    }
    
    const gender = this.inferGender(context, name);
    const age = this.inferAge(context, name);
    const voice = this.getCharacterVoice(name, context, this.language);
    
    const character = {
      name,
      gender,
      age,
      voice,
      timeline: [], // track age progression
    };
    
    this.characters.set(name, character);
    return character;
  }

  /**
   * Update character age based on timeline
   * Allows age progression: child -> teen -> adult -> old
   */
  updateCharacterAge(name, newAge) {
    if (!this.characters.has(name)) {
      this.getCharacter(name);
    }
    
    const character = this.characters.get(name);
    const ageIndex = this.ageGroups.indexOf(character.age);
    const newAgeIndex = this.ageGroups.indexOf(newAge);
    
    // Only allow progression (age can't go backward)
    if (newAgeIndex > ageIndex) {
      character.age = newAge;
      if (!character.voice) {
        character.voice = this.selectVoice(character.gender, newAge);
      }
      character.timeline.push({ age: newAge, timestamp: Date.now() });
    }
  }

  /**
   * Select appropriate Azure TTS voice based on gender and age
   * Must match available Azure Neural voices
   */
  selectVoice(gender, age) {
    return this.selectVoiceForLanguage(this.language, gender, age);
  }

  selectEnglishVoice(gender, age) {
    if (gender === 'female') {
      return (age === 'old') ? 'en-US-AriaNeural' : 'en-GB-LibbyNeural';
    }
    if (gender === 'male') {
      return (age === 'old') ? 'en-US-DavisNeural' : 'en-US-GuyNeural';
    }
    return 'en-US-GuyNeural';
  }

  selectHindiVoice(gender, age) {
    if (gender === 'female') {
      return (age === 'child' || age === 'teen') ? 'hi-IN-MadhurNeural' : 'hi-IN-SwaraNeural';
    }
    // male/neutral
    return 'hi-IN-MadhurNeural';
  }

  selectTamilVoice(gender, age) {
    if (gender === 'female') {
      return 'ta-IN-PallaviNeural';
    }
    return 'ta-IN-ValluvarNeural';
  }

  selectTeluguVoice(gender, age) {
    if (gender === 'female') {
      return 'te-IN-ShrutiNeural';
    }
    return 'te-IN-MohanNeural';
  }

  selectMalayalamVoice(gender, age) {
    if (gender === 'female') {
      return 'ml-IN-SobhanaNeural';
    }
    return 'ml-IN-MidhunNeural';
  }

  selectKannadVoice(gender, age) {
    if (gender === 'female') {
      return 'kn-IN-SapnaNeural';
    }
    return 'kn-IN-GaganNeural';
  }

  /**
   * Get voice for a character
   * Creates character if doesn't exist
   */
  getCharacterVoice(name, text = '', language = this.language) {
    // Handle special elder character voices
    if (name === 'OldMan') {
      if (language === 'en') return 'en-US-DavisNeural';
      if (language === 'ta') return 'ta-IN-ValluvarNeural';
      if (language === 'hi') return 'hi-IN-MadhurNeural';
      if (language === 'ml') return 'ml-IN-MidhunNeural';
      if (language === 'kn') return 'kn-IN-GaganNeural';
      if (language === 'te') return 'te-IN-MohanNeural';
    }

    if (name === 'OldWoman') {
      if (language === 'en') return 'en-US-AriaNeural';
      if (language === 'ta') return 'ta-IN-PallaviNeural';
      if (language === 'hi') return 'hi-IN-SwaraNeural';
      if (language === 'ml') return 'ml-IN-SobhanaNeural';
      if (language === 'kn') return 'kn-IN-SapnaNeural';
      if (language === 'te') return 'te-IN-ShrutiNeural';
    }

    if (this.characters.has(name) && this.characters.get(name).voice) {
      return this.characters.get(name).voice;
    }
    if (this.characterVoices[name]) {
      return this.characterVoices[name];
    }

    const gender = detectGender(name);
    let voice = null;

    if (language === 'en') {
      voice = gender === 'male' ? 'en-US-GuyNeural' : 'en-GB-LibbyNeural';
    } else if (language === 'ta') {
      voice = gender === 'male' ? 'ta-IN-ValluvarNeural' : 'ta-IN-PallaviNeural';
    } else if (language === 'hi') {
      voice = gender === 'male' ? 'hi-IN-MadhurNeural' : 'hi-IN-SwaraNeural';
    } else if (language === 'ml') {
      voice = gender === 'male' ? 'ml-IN-MidhunNeural' : 'ml-IN-SobhanaNeural';
    } else if (language === 'kn') {
      voice = gender === 'male' ? 'kn-IN-GaganNeural' : 'kn-IN-SapnaNeural';
    } else if (language === 'te') {
      voice = gender === 'male' ? 'te-IN-MohanNeural' : 'te-IN-ShrutiNeural';
    } else {
      const age = this.inferAge(text, name);
      voice = this.selectVoiceForLanguage(language, gender, age);
    }

    this.characterVoices[name] = voice;

    const age = this.inferAge(text, name);
    if (!this.characters.has(name)) {
      this.characters.set(name, {
        name,
        gender,
        age,
        voice,
        timeline: []
      });
    }

    return voice;
  }

  ensureCharacter(name, context = '') {
    if (!this.characters.has(name)) {
      this.getCharacter(name, context);
    }
    return this.characters.get(name);
  }

  getAlternateVoice(language, narratorVoice, speakerName = '') {
    const gender = detectGender(speakerName);
    const maleVoice = this.selectVoiceForLanguage(language, 'male', 'adult');
    const femaleVoice = this.selectVoiceForLanguage(language, 'female', 'adult');
    const preferred = gender === 'male' ? maleVoice : femaleVoice;
    if (preferred && preferred !== narratorVoice) return preferred;
    return narratorVoice === maleVoice ? femaleVoice : maleVoice;
  }

  /**
   * Get voice for a character in a specific language (strictly locked)
   */
  getCharacterVoiceForLanguage(name, text = '', language = this.language) {
    return this.getCharacterVoice(name, text, language);
  }

  /**
   * Get all tracked characters
   */
  getAllCharacters() {
    return Array.from(this.characters.values());
  }

  /**
   * Get narrator voice (consistent, separate from characters)
   */
  getNarratorVoice(language = this.language) {
    const locked = this.getLockedVoices(language);
    if (locked) return locked.narrator;
    if (language === 'hi') return 'hi-IN-SwaraNeural';
    if (language === 'ta') return 'ta-IN-PallaviNeural';
    if (language === 'te') return 'te-IN-ShrutiNeural';
    if (language === 'ml') return 'ml-IN-SobhanaNeural';
    if (language === 'kn') return 'kn-IN-SapnaNeural';
    return 'en-GB-SoniaNeural'; // default English narrator
  }

  /**
   * Reset tracker for new narration
   */
  reset() {
    this.characters.clear();
    this.characterVoices = {};
  }
}

module.exports = CharacterTracker;
