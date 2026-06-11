"""
File processing module for PDF, DOCX, TXT, and image files.
"""
import io
import os
import base64
import logging
from PIL import Image

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 20 * 1024 * 1024  # 20 MB
ALLOWED_TEXT_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".csv", ".json"}
ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"}

UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)


def validate_file(filename, file_bytes):
    """Validate file size and type."""
    ext = os.path.splitext(filename)[1].lower()
    allowed = ALLOWED_TEXT_EXTENSIONS | ALLOWED_IMAGE_EXTENSIONS

    if ext not in allowed:
        return False, f"Unsupported file type: {ext}. Allowed: {', '.join(sorted(allowed))}"

    if len(file_bytes) > MAX_FILE_SIZE:
        return False, f"File too large. Maximum size: {MAX_FILE_SIZE // (1024*1024)} MB"

    return True, "OK"


def extract_text(filename, file_bytes):
    """Extract text content from a file."""
    ext = os.path.splitext(filename)[1].lower()

    try:
        if ext == ".txt" or ext == ".md" or ext == ".csv":
            return file_bytes.decode("utf-8", errors="replace")

        elif ext == ".json":
            return file_bytes.decode("utf-8", errors="replace")

        elif ext == ".pdf":
            return _extract_pdf(file_bytes)

        elif ext == ".docx":
            return _extract_docx(file_bytes)

        else:
            return None

    except Exception as e:
        logger.error(f"Text extraction error for '{filename}': {e}")
        return f"[Error extracting text: {e}]"


def _extract_pdf(file_bytes):
    """Extract text from a PDF file."""
    try:
        from PyPDF2 import PdfReader
        reader = PdfReader(io.BytesIO(file_bytes))
        pages = []
        for i, page in enumerate(reader.pages):
            text = page.extract_text()
            if text:
                pages.append(f"--- Page {i+1} ---\n{text}")
        return "\n\n".join(pages) if pages else "[No text found in PDF]"
    except ImportError:
        return "[PyPDF2 not installed — cannot extract PDF text]"
    except Exception as e:
        return f"[PDF extraction error: {e}]"


def _extract_docx(file_bytes):
    """Extract text from a DOCX file."""
    try:
        from docx import Document
        doc = Document(io.BytesIO(file_bytes))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        return "\n\n".join(paragraphs) if paragraphs else "[No text found in document]"
    except ImportError:
        return "[python-docx not installed — cannot extract DOCX text]"
    except Exception as e:
        return f"[DOCX extraction error: {e}]"


def process_image(file_bytes, max_dim=1024):
    """
    Process an image: resize, convert to JPEG, return base64.
    Returns (base64_string, mime_type).
    """
    try:
        img = Image.open(io.BytesIO(file_bytes))
        if img.mode != "RGB":
            img = img.convert("RGB")
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
        return b64, "image/jpeg"
    except Exception as e:
        logger.error(f"Image processing error: {e}")
        return None, None


def is_image(filename):
    """Check if a file is an image based on extension."""
    ext = os.path.splitext(filename)[1].lower()
    return ext in ALLOWED_IMAGE_EXTENSIONS


def save_upload(filename, file_bytes):
    """Save an uploaded file to disk and return the path."""
    safe_name = "".join(c for c in filename if c.isalnum() or c in "._- ")[:100]
    path = os.path.join(UPLOAD_DIR, safe_name)

    # Avoid overwriting
    base, ext = os.path.splitext(path)
    counter = 1
    while os.path.exists(path):
        path = f"{base}_{counter}{ext}"
        counter += 1

    with open(path, "wb") as f:
        f.write(file_bytes)

    logger.info(f"Saved upload: {path} ({len(file_bytes)} bytes)")
    return path
