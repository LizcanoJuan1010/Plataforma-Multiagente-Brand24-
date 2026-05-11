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


def extract_text_from_xlsx(file_path: Path) -> dict:
    """Extrae texto de un XLSX (Excel moderno) usando openpyxl.

    Estrategia: enumera hojas, en cada una serializa filas no vacías como
    `valor1 | valor2 | …`. Cap por hoja para evitar archivos masivos. El LLM
    recibe contexto tabular legible aunque no tenga la estructura original.
    """
    try:
        from openpyxl import load_workbook
        wb = load_workbook(file_path, read_only=True, data_only=True)
        parts = []
        sheet_count = len(wb.sheetnames)
        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            parts.append(f"## Hoja: {sheet_name}")
            row_lines = []
            for row in ws.iter_rows(values_only=True):
                # Filtrar filas completamente vacías
                cells = [str(c) if c is not None else "" for c in row]
                if not any(cells):
                    continue
                row_lines.append(" | ".join(cells))
                if len(row_lines) >= 200:  # cap por hoja
                    row_lines.append("[… filas truncadas …]")
                    break
            if row_lines:
                parts.append("\n".join(row_lines))
        wb.close()

        full_text = "\n\n".join(parts).strip()
        if len(full_text) > MAX_TEXT_PER_FILE:
            full_text = full_text[:MAX_TEXT_PER_FILE] + "\n\n[... texto truncado ...]"
        return {
            "extracted_text": full_text or f"[Excel adjunto: {file_path.name} (sin contenido legible)]",
            "page_count": sheet_count,
            "char_count": len(full_text),
        }
    except Exception as e:
        logger.error(f"Error extrayendo XLSX {file_path}: {e}")
        return {
            "extracted_text": f"[Archivo Excel adjunto: {file_path.name} — extracción falló: {str(e)[:120]}]",
            "page_count": None,
            "char_count": 0,
        }


def extract_text_from_xls(file_path: Path) -> dict:
    """Extrae texto de un XLS legacy. Si xlrd no está disponible, devuelve metadata.
    xlrd>=2.0 ya no soporta xlsx (solo xls binario), por eso es un extractor aparte.
    """
    try:
        import xlrd  # type: ignore
        wb = xlrd.open_workbook(str(file_path))
        parts = []
        for sheet_idx in range(wb.nsheets):
            sh = wb.sheet_by_index(sheet_idx)
            parts.append(f"## Hoja: {sh.name}")
            row_lines = []
            for r in range(min(sh.nrows, 200)):
                cells = [str(sh.cell_value(r, c)) for c in range(sh.ncols)]
                if not any(cells):
                    continue
                row_lines.append(" | ".join(cells))
            if row_lines:
                parts.append("\n".join(row_lines))
        full_text = "\n\n".join(parts).strip()
        if len(full_text) > MAX_TEXT_PER_FILE:
            full_text = full_text[:MAX_TEXT_PER_FILE] + "\n\n[... texto truncado ...]"
        return {
            "extracted_text": full_text or f"[Excel legacy adjunto: {file_path.name}]",
            "page_count": wb.nsheets,
            "char_count": len(full_text),
        }
    except ImportError:
        return {
            "extracted_text": f"[Excel legacy adjunto: {file_path.name} — formato .xls requiere xlrd, conviértelo a .xlsx para análisis textual]",
            "page_count": None,
            "char_count": 0,
        }
    except Exception as e:
        logger.error(f"Error extrayendo XLS {file_path}: {e}")
        return {
            "extracted_text": f"[Archivo Excel legacy: {file_path.name} — extracción falló]",
            "page_count": None,
            "char_count": 0,
        }


def extract_text_from_pptx(file_path: Path) -> dict:
    """Extrae texto de un PPTX usando python-pptx. Concatena texto de cada slide."""
    try:
        from pptx import Presentation
        prs = Presentation(str(file_path))
        slides_text = []
        for i, slide in enumerate(prs.slides, start=1):
            chunks = []
            for shape in slide.shapes:
                if shape.has_text_frame:
                    for p in shape.text_frame.paragraphs:
                        line = "".join(run.text for run in p.runs).strip()
                        if line:
                            chunks.append(line)
                # Notas de speaker (si las hay)
            try:
                if slide.has_notes_slide:
                    notes = slide.notes_slide.notes_text_frame.text.strip()
                    if notes:
                        chunks.append(f"[notas] {notes}")
            except Exception:
                pass
            if chunks:
                slides_text.append(f"## Slide {i}\n" + "\n".join(chunks))

        full_text = "\n\n".join(slides_text).strip()
        if len(full_text) > MAX_TEXT_PER_FILE:
            full_text = full_text[:MAX_TEXT_PER_FILE] + "\n\n[... texto truncado ...]"
        return {
            "extracted_text": full_text or f"[Presentación adjunta: {file_path.name} (sin texto extraíble)]",
            "page_count": len(prs.slides),
            "char_count": len(full_text),
        }
    except Exception as e:
        logger.error(f"Error extrayendo PPTX {file_path}: {e}")
        return {
            "extracted_text": f"[Presentación adjunta: {file_path.name} — extracción falló: {str(e)[:120]}]",
            "page_count": None,
            "char_count": 0,
        }


def extract_text_from_ppt(file_path: Path) -> dict:
    """PPT legacy (binario). python-pptx solo soporta pptx; degradar a metadata."""
    return {
        "extracted_text": f"[Presentación legacy: {file_path.name} — formato .ppt no soportado para extracción textual; conviértelo a .pptx]",
        "page_count": None,
        "char_count": 0,
    }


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
    # Excel
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": extract_text_from_xlsx,  # .xlsx
    "application/vnd.ms-excel": extract_text_from_xls,  # .xls legacy
    # PowerPoint
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": extract_text_from_pptx,  # .pptx
    "application/vnd.ms-powerpoint": extract_text_from_ppt,  # .ppt legacy (degraded)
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
