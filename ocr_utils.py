#!/usr/bin/env python3
"""
Enhanced OCR Module for VisionSpeak
Uses PyMuPDF and pytesseract for better text extraction from various formats

Optional module - can be called from Node.js for enhanced extraction
"""

import os
import logging
from pathlib import Path

try:
    import fitz  # PyMuPDF
    PYMUPDF_AVAILABLE = True
except ImportError:
    PYMUPDF_AVAILABLE = False

try:
    import pytesseract
    from PIL import Image
    PYTESSERACT_AVAILABLE = True
    # Try to set Tesseract executable path automatically if not already found
    if not pytesseract.pytesseract.tesseract_cmd:
        tesseract_path = None
        from shutil import which
        tesseract_path = which('tesseract')
        if not tesseract_path:
            # Windows default install path
            win_path = Path('C:/Program Files/Tesseract-OCR/tesseract.exe')
            if win_path.exists():
                tesseract_path = str(win_path)
        if tesseract_path:
            pytesseract.pytesseract.tesseract_cmd = tesseract_path
except ImportError:
    PYTESSERACT_AVAILABLE = False

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def extract_from_pdf(file_path, use_ocr=True):
    """
    Extract text from PDF file
    Falls back to OCR for image-based PDFs
    
    Args:
        file_path (str): Path to PDF file
        use_ocr (bool): Use OCR if text extraction fails
    
    Returns:
        str: Extracted text
    """
    if not PYMUPDF_AVAILABLE:
        logger.warning("PyMuPDF not installed, cannot extract from PDF")
        return ""
    
    try:
        doc = fitz.open(file_path)
        text = ""
        
        for page_num in range(len(doc)):
            page = doc[page_num]
            # Try text extraction
            page_text = page.get_text()
            
            if page_text.strip():
                text += page_text
            elif use_ocr:
                # If no text found, try OCR on page image
                logger.info(f"Page {page_num + 1}: No text found, attempting OCR...")
                pix = page.get_pixmap(matrix=fitz.Matrix(2, 2))
                pix.save(f"/tmp/page_{page_num}.png")
                ocr_text = extract_from_image(f"/tmp/page_{page_num}.png")
                text += ocr_text
        
        doc.close()
        return text.strip()
        
    except Exception as e:
        logger.error(f"Error extracting from PDF: {str(e)}")
        return ""


def extract_from_image(file_path):
    """
    Extract text from image using OCR
    
    Args:
        file_path (str): Path to image file
    
    Returns:
        str: Extracted text
    """
    if not PYTESSERACT_AVAILABLE:
        logger.warning("pytesseract/PIL not installed, cannot extract from image")
        return ""
    
    try:
        image = Image.open(file_path)
        text = pytesseract.image_to_string(image)
        return text.strip()
    except Exception as e:
        logger.error(f"Error extracting from image: {str(e)} - tesseract_cmd={pytesseract.pytesseract.tesseract_cmd}")
        return ""


def extract_from_file(file_path, file_type=None):
    """
    Extract text from any supported file format
    Automatic format detection
    
    Args:
        file_path (str): Path to file
        file_type (str, optional): File type hint (pdf, image, etc.)
    
    Returns:
        dict: {
            "text": extracted_text,
            "format": detected_format,
            "success": bool
        }
    """
    try:
        path = Path(file_path)
        
        if not path.exists():
            return {"text": "", "format": None, "success": False, "error": "File not found"}
        
        file_ext = path.suffix.lower()
        
        # Detect format
        if file_type is None:
            if file_ext in ['.pdf']:
                file_type = 'pdf'
            elif file_ext in ['.png', '.jpg', '.jpeg', '.bmp', '.gif', '.tiff']:
                file_type = 'image'
            elif file_ext in ['.txt', '.md']:
                file_type = 'text'
            else:
                file_type = 'unknown'
        
        # Extract based on format
        extracted_text = ""
        
        if file_type == 'pdf':
            extracted_text = extract_from_pdf(file_path)
        elif file_type == 'image':
            extracted_text = extract_from_image(file_path)
        elif file_type == 'text':
            with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                extracted_text = f.read()
        else:
            # Try as text default
            with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
                extracted_text = f.read()
        
        return {
            "text": extracted_text,
            "format": file_type,
            "success": len(extracted_text) > 0
        }
        
    except Exception as e:
        logger.error(f"Error extracting from file: {str(e)}")
        return {"text": "", "format": None, "success": False, "error": str(e)}


def extract_from_docx(file_path):
    """
    Extract text from DOCX file
    
    Note: This is handled by mammoth in Node.js, included here for reference
    
    Args:
        file_path (str): Path to DOCX file
    
    Returns:
        str: Extracted text
    """
    try:
        from docx import Document
        doc = Document(file_path)
        text = "\n".join([para.text for para in doc.paragraphs])
        return text.strip()
    except ImportError:
        logger.warning("python-docx not installed")
        return ""
    except Exception as e:
        logger.error(f"Error extracting from DOCX: {str(e)}")
        return ""


if __name__ == "__main__":
    # Test OCR module
    import json
    
    print("OCR Module Test")
    print(f"PyMuPDF available: {PYMUPDF_AVAILABLE}")
    print(f"pytesseract available: {PYTESSERACT_AVAILABLE}")
    
    # Example usage
    # result = extract_from_file("sample.pdf")
    # print(json.dumps(result, indent=2))
