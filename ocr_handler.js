/**
 * OCR Handler - Multi-format text extraction
 * Supports: TXT, PDF, PNG, JPG, JPEG with intelligent fallback
 */

const axios = require('axios');
const path = require('path');
const fs = require('fs');
const Tesseract = require('tesseract.js');

const ML_SERVER_URL = process.env.ML_SERVER_URL || 'http://localhost:5000';
const REQUEST_TIMEOUT = 60000; // 60 seconds for OCR

/**
 * Extract text from file based on type
 * @param {string} filePath - Full path to file
 * @param {string} mimeType - File MIME type
 * @param {string} language - Language code (default: 'en')
 * @returns {Promise<string>} - Extracted text
 */
async function extractText(filePath, mimeType, language = 'en') {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  // TXT files - simple read
  if (mimeType === 'text/plain' || filePath.endsWith('.txt')) {
    return fs.readFileSync(filePath, 'utf8');
  }

  // PDF files - use Python ML server first, then pdf-parse fallback
  if (mimeType === 'application/pdf' || filePath.endsWith('.pdf')) {
    return await extractPDF(filePath, language);
  }

  // Image files - use Python ML server first, then tesseract.js fallback
  if (mimeType?.startsWith('image/') || /\.(png|jpg|jpeg)$/i.test(filePath)) {
    return await extractImage(filePath, language);
  }

  throw new Error(`Unsupported file type: ${mimeType}`);
}

/**
 * Extract text from PDF
 */
async function extractPDF(filePath, language = 'en') {
  try {
    // Try ML server first
    try {
      const response = await axios.post(
        `${ML_SERVER_URL}/extract_text`,
        { file_path: filePath, language: language },
        { timeout: REQUEST_TIMEOUT }
      );

      if (response.data?.success && response.data?.text) {
        console.log('✅ PDF text extracted via ML server');
        return response.data.text;
      }
    } catch (mlError) {
      console.warn('⚠️ ML server PDF extraction failed, using fallback');
    }

    // Fallback: Use pdf-parse
    const pdfParse = require('pdf-parse');
    const fileBuffer = fs.readFileSync(filePath);
    const data = await pdfParse(fileBuffer);
    console.log('✅ PDF text extracted via pdf-parse fallback');
    return data.text || '';
  } catch (error) {
    console.error('❌ PDF extraction failed:', error.message);
    return '';
  }
}

/**
 * Extract text from image using OCR
 */
async function extractImage(filePath, language = 'en') {
  try {
    // Try ML server first
    try {
      const response = await axios.post(
        `${ML_SERVER_URL}/extract_text`,
        { file_path: filePath, language: language },
        { timeout: REQUEST_TIMEOUT }
      );

      if (response.data?.success && response.data?.text) {
        console.log('✅ Image text extracted via ML server');
        return response.data.text;
      }
    } catch (mlError) {
      console.warn('⚠️ ML server OCR failed, using tesseract.js');
    }

    // Fallback: Use tesseract.js
    const result = await Tesseract.recognize(filePath, language);
    console.log('✅ Image text extracted via tesseract.js fallback');
    return result.data?.text || '';
  } catch (error) {
    console.error('❌ Image OCR failed:', error.message);
    return '';
  }
}

/**
 * Main recognizeImage function for backward compatibility
 */
async function recognizeImage(filePath, language = 'en') {
  try {
    if (!fs.existsSync(filePath)) {
      return '';
    }

    // Determine MIME type
    let mimeType = 'application/octet-stream';
    const ext = path.extname(filePath).toLowerCase();
    
    if (ext === '.txt') mimeType = 'text/plain';
    else if (ext === '.pdf') mimeType = 'application/pdf';
    else if (ext === '.png') mimeType = 'image/png';
    else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';

    return await extractText(filePath, mimeType, language);
  } catch (error) {
    console.warn('⚠️ OCR recognition failed:', error.message);
    return '';
  }
}

/**
 * Fallback OCR using tesseract.js with local training data
 * @param {string} filePath - Path to image file
 * @param {string} language - Language code
 * @returns {Promise<string>} - Extracted text
 */
async function fallbackOCRWithTesseract(filePath, language = 'en') {
  try {
    // Check if tesseract.js is available
    let Tesseract;
    try {
      Tesseract = require('tesseract.js');
    } catch (err) {
      console.warn('⚠️ Tesseract.js not available:', err.message);
      return '';
    }

    // Try to recognize with a shorter timeout
    const timeoutMs = 30000;
    const recognitionPromise = Tesseract.recognize(filePath, language, {
      // Try to use local tessdata if available
      dataPath: path.join(__dirname, 'trainedmodels'),
    });
    
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('OCR timeout after 30 seconds')), timeoutMs)
    );

    const result = await Promise.race([recognitionPromise, timeoutPromise]);
    const text = (result && result.data && result.data.text) || '';
    
    if (text) {
      console.log('✅ Fallback OCR extraction successful');
    }
    
    return text;
  } catch (error) {
    console.warn('⚠️ Fallback OCR failed:', error.message);
    return '';
  }
}

/**
 * Check if OCR is available (either via ML server or tesseract.js)
 */
async function isOCRAvailable() {
  try {
    // Check ML server first
    const response = await axios.get(`${ML_SERVER_URL}/health`, {
      timeout: 5000
    });
    
    if (response.data && response.status === 200) {
      console.log('✅ OCR available via ML server');
      return true;
    }
  } catch (error) {
    // ML server not available, check tesseract.js
    try {
      require.cache[require.resolve('tesseract.js')];
      console.log('✅ OCR available via Tesseract.js fallback');
      return true;
    } catch (e) {
      console.warn('⚠️ No OCR engine available');
      return false;
    }
  }
}

module.exports = {
  recognizeImage,
  isOCRAvailable
};
