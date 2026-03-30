"""
Extraccion de texto de archivos subidos (PDF, DOCX, TXT, imagenes).
"""
import logging
from pathlib import Path

logger = logging.getLogger("paloma.file_processing")

MAX_TEXT_PER_FILE = 15_000  # chars


def extract_text_from_pdf(file_path: Path) -> dict:
    """Extrae texto de un PDF usando pdfplumber."""
    try:
        import pdfplumber

        pages_text: list[str] = []
        with pdfplumber.open(file_path) as pdf:
            page_count = len(pdf.pages)
            for page in pdf.pages:
                text = page.extract_text() or ""
                pages_text.append(text)

        full_text = "\n\n".join(pages_text).strip()
        if len(full_text) > MAX_TEXT_PER_FILE:
            full_text = full_text[:MAX_TEXT_PER_FILE] + "\n\n[... texto truncado ...]"

        return {
            "extracted_text": full_text,
            "page_count": page_count,
            "char_count": len(full_text),
        }
    except Exception as e:
        logger.error(f"Error extrayendo texto de PDF {file_path}: {e}")
        return {"extracted_text": "", "page_count": 0, "char_count": 0}


def extract_text_from_docx(file_path: Path) -> dict:
    """Extrae texto de un DOCX usando python-docx."""
    try:
        from docx import Document

        doc = Document(str(file_path))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        full_text = "\n".join(paragraphs)

        if len(full_text) > MAX_TEXT_PER_FILE:
            full_text = full_text[:MAX_TEXT_PER_FILE] + "\n\n[... texto truncado ...]"

        return {
            "extracted_text": full_text,
            "page_count": None,
            "char_count": len(full_text),
        }
    except Exception as e:
        logger.error(f"Error extrayendo texto de DOCX {file_path}: {e}")
        return {"extracted_text": "", "page_count": None, "char_count": 0}


def extract_text_from_txt(file_path: Path) -> dict:
    """Extrae texto de archivos de texto plano (TXT, CSV, MD)."""
    try:
        for encoding in ("utf-8", "latin-1", "cp1252"):
            try:
                text = file_path.read_text(encoding=encoding)
                break
            except UnicodeDecodeError:
                continue
        else:
            text = file_path.read_text(encoding="utf-8", errors="replace")

        if len(text) > MAX_TEXT_PER_FILE:
            text = text[:MAX_TEXT_PER_FILE] + "\n\n[... texto truncado ...]"

        return {
            "extracted_text": text,
            "page_count": None,
            "char_count": len(text),
        }
    except Exception as e:
        logger.error(f"Error leyendo archivo de texto {file_path}: {e}")
        return {"extracted_text": "", "page_count": None, "char_count": 0}


def extract_text_from_image(file_path: Path) -> dict:
    """Extrae metadata basica de una imagen."""
    try:
        from PIL import Image

        with Image.open(file_path) as img:
            width, height = img.size
            fmt = img.format or "desconocido"

        description = f"[Imagen adjunta: {file_path.name}, formato {fmt}, {width}x{height}px]"
        return {
            "extracted_text": description,
            "page_count": None,
            "char_count": len(description),
            "width": width,
            "height": height,
        }
    except Exception as e:
        logger.error(f"Error leyendo imagen {file_path}: {e}")
        return {"extracted_text": f"[Imagen adjunta: {file_path.name}]", "page_count": None, "char_count": 0}


# Mapa de content_type -> extractor
_EXTRACTORS = {
    "application/pdf": extract_text_from_pdf,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": extract_text_from_docx,
    "application/msword": extract_text_from_docx,
    "text/plain": extract_text_from_txt,
    "text/csv": extract_text_from_txt,
    "text/markdown": extract_text_from_txt,
    "image/png": extract_text_from_image,
    "image/jpeg": extract_text_from_image,
    "image/webp": extract_text_from_image,
    "image/gif": extract_text_from_image,
}

ALLOWED_CONTENT_TYPES = set(_EXTRACTORS.keys())


def process_uploaded_file(file_path: Path, content_type: str) -> dict:
    """Procesa un archivo subido y extrae su contenido textual."""
    extractor = _EXTRACTORS.get(content_type)
    if not extractor:
        return {
            "extracted_text": f"[Archivo adjunto: {file_path.name}, tipo {content_type}]",
            "page_count": None,
            "char_count": 0,
        }
    return extractor(file_path)
