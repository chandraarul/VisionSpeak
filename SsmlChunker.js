/**
 * SSML Chunker & Audio Synthesizer
 * Handles splitting large narrations into Azure-compliant chunks
 * Manages both voice element limits (50 max) and audio duration limits (10 min max)
 */

const sdk = require("microsoft-cognitiveservices-speech-sdk");
const fs = require('fs');
const path = require('path');

class SsmlChunker {
  constructor(azureKey, azureRegion, outputDir) {
    this.azureKey = azureKey;
    this.azureRegion = azureRegion;
    this.outputDir = outputDir;
    this.maxVoiceElements = 45; // Stay well under 50-element limit
    this.maxAudioDuration = 180000; // 3 minutes in ms (180 seconds)
  }

  /**
   * Split narration segments into chunks
   * Each chunk respects both voice element limit and audio duration limit
   */
  chunkSegments(segments) {
    const chunks = [];
    let currentChunk = [];
    let currentVoiceCount = 0;
    let estimatedDuration = 0;

    for (const segment of segments) {
      // Estimate duration: ~150ms per word (conservative)
      const wordCount = segment.text.split(/\s+/).length;
      const segmentDuration = wordCount * 150;
      
      // If adding this segment would exceed limits, start new chunk
      if (
        (currentVoiceCount >= this.maxVoiceElements ||
         estimatedDuration + segmentDuration > this.maxAudioDuration) &&
        currentChunk.length > 0
      ) {
        chunks.push([...currentChunk]);
        currentChunk = [];
        currentVoiceCount = 0;
        estimatedDuration = 0;
      }

      currentChunk.push(segment);
      
      // Count this as a new voice element only if it differs from last
      if (currentChunk.length === 1 || 
          segment.voice !== currentChunk[currentChunk.length - 2]?.voice ||
          segment.style !== currentChunk[currentChunk.length - 2]?.style) {
        currentVoiceCount++;
      }
      
      estimatedDuration += segmentDuration;
    }

    if (currentChunk.length > 0) {
      chunks.push(currentChunk);
    }

    console.log(`📦 Split narration into ${chunks.length} audio chunk(s)`);
    return chunks;
  }

  /**
   * Build SSML from segments
   */
  buildSsml(segments, langPref = 'en') {
    const ssmlParts = segments.map(seg => `
      <voice name='${seg.voice}'>
        <mstts:express-as style='${seg.style}'>
          ${this.escapeXml(seg.text)}
        </mstts:express-as>
      </voice>
    `);

    return `
      <speak version='1.0'
             xmlns='http://www.w3.org/2001/10/synthesis'
             xmlns:mstts='https://www.w3.org/2001/mstts'
             xml:lang='${langPref}'>
        ${ssmlParts.join("\n")}
      </speak>
    `;
  }

  /**
   * Escape XML special characters
   */
  escapeXml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Synthesize all chunks and combine audio buffers
   * Returns path to final combined audio file
   */
  async synthesizeChunks(chunks, langPref = 'en', outputFileName = null) {
    if (chunks.length === 0) {
      throw new Error('No chunks to synthesize');
    }

    const audioBuffers = [];
    const tempFiles = [];

    try {
      for (let i = 0; i < chunks.length; i++) {
        console.log(`🎵 Synthesizing chunk ${i + 1}/${chunks.length}...`);
        
        const chunk = chunks[i];
        const voiceCount = this.countVoiceElements(chunk);
        
        if (voiceCount > this.maxVoiceElements) {
          console.warn(`⚠️ Chunk ${i + 1} has ${voiceCount} voice elements (limit: ${this.maxVoiceElements})`);
        }

        const ssml = this.buildSsml(chunk, langPref);
        console.log(`   Voice elements in chunk: ${voiceCount}`);

        // Create temp file for this chunk
        const tempFile = path.join(this.outputDir, `chunk-${Date.now()}-${i}.mp3`);
        tempFiles.push(tempFile);

        // Synthesize this chunk to temp file
        await this.synthesizeSsmlToFile(ssml, tempFile);
        
        // Read temp file into buffer
        const audioBuffer = fs.readFileSync(tempFile);
        audioBuffers.push(audioBuffer);
      }

      // Combine all audio buffers
      const finalBuffer = Buffer.concat(audioBuffers);
      
      // Save to file
      const outputPath = outputFileName || path.join(this.outputDir, `narration-${Date.now()}.mp3`);
      fs.writeFileSync(outputPath, finalBuffer);

      console.log(`✅ Combined ${chunks.length} audio chunks into final file (${(finalBuffer.length / 1024 / 1024).toFixed(2)} MB)`);
      return outputPath;
    } finally {
      // Clean up temp files
      tempFiles.forEach(file => {
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      });
    }
  }

  /**
   * Count unique voice elements in segments
   */
  countVoiceElements(segments) {
    let count = 0;
    let lastVoice = null;
    let lastStyle = null;

    for (const seg of segments) {
      if (seg.voice !== lastVoice || seg.style !== lastStyle) {
        count++;
        lastVoice = seg.voice;
        lastStyle = seg.style;
      }
    }

    return count;
  }

  /**
   * Synthesize a single SSML string to audio file
   */
  async synthesizeSsmlToFile(ssml, outputFile) {
    return new Promise((resolve, reject) => {
      const speechConfig = sdk.SpeechConfig.fromSubscription(
        this.azureKey,
        this.azureRegion
      );

      speechConfig.speechSynthesisOutputFormat =
        sdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3;

      const audioConfig = sdk.AudioConfig.fromAudioFileOutput(outputFile);
      const synthesizer = new sdk.SpeechSynthesizer(speechConfig, audioConfig);

      const handleResult = (result) => {
        if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
          console.log("   ✓ Chunk synthesis completed");
          resolve();
        } else {
          const error = result.errorDetails || "Unknown synthesis failure";
          console.error(`   ❌ Synthesis failed: ${error}`);
          reject(new Error(error));
        }
        synthesizer.close();
      };

      const handleError = (error) => {
        console.error(`   ❌ Synthesis error: ${error.message}`);
        synthesizer.close();
        reject(error);
      };

      synthesizer.speakSsmlAsync(ssml, handleResult, handleError);
    });
  }

  /**
   * Validate SSML chunks before synthesis
   */
  validateChunks(chunks) {
    for (let i = 0; i < chunks.length; i++) {
      const voiceCount = this.countVoiceElements(chunks[i]);
      
      if (voiceCount > 50) {
        return {
          valid: false,
          error: `Chunk ${i + 1} exceeds max voice elements (${voiceCount} > 50)`,
          chunkIndex: i
        };
      }

      if (chunks[i].length === 0) {
        return {
          valid: false,
          error: `Chunk ${i + 1} is empty`,
          chunkIndex: i
        };
      }
    }

    return { valid: true };
  }
}

module.exports = SsmlChunker;
