"""
RAG - Extractor de texto de documentos.
Soporta PDF, DOCX, TXT/MD/CSV y placeholder para imagenes (OCR futuro).
"""
import asyncio
import io
from typing import Tuple


async def extract_text(
    file_bytes: bytes, filename: str, content_type: str
) -> Tuple[str, dict]:
    """
    Extrae texto de un documento.  Retorna (texto, metadata_extraccion).

    Los extractores (pdfplumber, python-docx) son CPU-bound y bloquean el event
    loop. Se ejecutan en un threadpool via asyncio.to_thread para no congelar
    toda la API mientras se procesa un PDF grande.
    """
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    try:
        if ext == "pdf" or content_type == "application/pdf":
            return await asyncio.to_thread(_extract_pdf, file_bytes)
        elif ext == "docx" or content_type in (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ):
            return await asyncio.to_thread(_extract_docx, file_bytes)
        elif ext in ("txt", "md", "csv", "log"):
            return _extract_text_file(file_bytes)
        elif ext in ("jpg", "jpeg", "png", "webp", "bmp", "tiff"):
            return _extract_image(file_bytes)
        else:
            raise ValueError(f"Formato no soportado: {ext}")
    except ValueError:
        raise
    except Exception as exc:
        # Graceful fallback for corrupted files
        return "", {
            "format": ext,
            "error": f"Error al extraer texto: {str(exc)}",
        }


# ---------------------------------------------------------------------------
# Extractors
# ---------------------------------------------------------------------------

def _extract_pdf(data: bytes) -> Tuple[str, dict]:
    import pdfplumber

    text_parts: list[str] = []
    metadata: dict = {"pages": 0, "format": "pdf"}
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        metadata["pages"] = len(pdf.pages)
        for page in pdf.pages:
            t = page.extract_text()
            if t:
                text_parts.append(t)
    return "\n\n".join(text_parts), metadata


def _extract_docx(data: bytes) -> Tuple[str, dict]:
    from docx import Document

    doc = Document(io.BytesIO(data))
    paragraphs: list[str] = [p.text for p in doc.paragraphs if p.text.strip()]

    # Also extract text from tables
    for table in doc.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                paragraphs.append(" | ".join(cells))

    return "\n\n".join(paragraphs), {
        "pages": None,
        "format": "docx",
        "paragraphs": len(paragraphs),
    }


def _extract_text_file(data: bytes) -> Tuple[str, dict]:
    text = data.decode("utf-8", errors="replace")
    return text, {"format": "text", "chars": len(text)}


def _extract_image(data: bytes) -> Tuple[str, dict]:
    # Placeholder for future OCR integration (Tesseract / cloud API)
    return "", {
        "format": "image",
        "note": "OCR pendiente - imagen almacenada para procesamiento futuro",
    }
