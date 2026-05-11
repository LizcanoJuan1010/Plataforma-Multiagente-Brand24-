"""
Almacenamiento de archivos subidos al chat.
MongoDB primary para metadata, disco para archivos binarios, JSON fallback.
"""
import asyncio
import json
import logging
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import UploadFile

from config import UPLOADS_DIR, MAX_UPLOAD_SIZE
from core.file_processing import process_uploaded_file, ALLOWED_CONTENT_TYPES
from db import get_db

logger = logging.getLogger("paloma.file_storage")

# Extensiones por content_type
_EXTENSION_MAP = {
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/msword": ".doc",
    "text/plain": ".txt",
    "text/csv": ".csv",
    "text/markdown": ".md",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    # Office: Excel + PowerPoint
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
    "application/vnd.ms-powerpoint": ".ppt",
}


def _ensure_uploads_dir():
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def _generate_thumbnail(source_path: Path, dest_path: Path, max_size: int = 200):
    """Genera un thumbnail WebP para imagenes."""
    try:
        from PIL import Image

        with Image.open(source_path) as img:
            img.thumbnail((max_size, max_size))
            img.save(dest_path, "WEBP", quality=80)
    except Exception as e:
        logger.error(f"Error generando thumbnail: {e}")


def _save_file_sync(file_id: str, filename: str, content: bytes, content_type: str) -> dict:
    """Guarda archivo en disco, extrae texto y genera metadata (sync)."""
    _ensure_uploads_dir()

    ext = _EXTENSION_MAP.get(content_type, Path(filename).suffix or ".bin")
    file_dir = UPLOADS_DIR / file_id
    file_dir.mkdir(parents=True, exist_ok=True)

    # Guardar archivo original
    original_path = file_dir / f"original{ext}"
    original_path.write_bytes(content)

    # Extraer texto
    result = process_uploaded_file(original_path, content_type)

    # Generar thumbnail para imagenes
    thumbnail_url = None
    if content_type.startswith("image/"):
        thumb_path = file_dir / "thumbnail.webp"
        _generate_thumbnail(original_path, thumb_path)
        if thumb_path.exists():
            thumbnail_url = f"/api/chat/uploads/{file_id}/thumbnail"

    # Metadata
    metadata = {
        "id": file_id,
        "original_name": filename,
        "content_type": content_type,
        "size": len(content),
        "extracted_text": result.get("extracted_text", ""),
        "page_count": result.get("page_count"),
        "char_count": result.get("char_count", 0),
        "width": result.get("width"),
        "height": result.get("height"),
        "thumbnail_url": thumbnail_url,
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
    }

    # Guardar metadata en MongoDB primary, JSON fallback
    db = get_db()
    if db is not None:
        try:
            import asyncio as _aio
            _aio.get_event_loop().create_task(
                db["file_uploads"].update_one(
                    {"id": file_id},
                    {"$set": metadata},
                    upsert=True,
                )
            )
        except Exception:
            pass

    # Always write JSON too (for fast sync reads and file serving)
    meta_path = file_dir / "metadata.json"
    meta_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2))

    return metadata


async def save_uploaded_file(file: UploadFile) -> dict:
    """Guarda un UploadFile y retorna metadata (async-safe)."""
    content_type = file.content_type or "application/octet-stream"

    if content_type not in ALLOWED_CONTENT_TYPES:
        raise ValueError(f"Tipo de archivo no permitido: {content_type}")

    content = await file.read()

    if len(content) > MAX_UPLOAD_SIZE:
        raise ValueError(f"Archivo muy grande: {len(content)} bytes (max {MAX_UPLOAD_SIZE})")

    file_id = str(uuid.uuid4())
    filename = file.filename or f"archivo_{file_id}"

    metadata = await asyncio.to_thread(
        _save_file_sync, file_id, filename, content, content_type
    )

    logger.info(f"Archivo guardado: {filename} ({content_type}, {len(content)} bytes) -> {file_id}")
    return metadata


def get_file_metadata(file_id: str) -> dict | None:
    """Lee metadata de un archivo. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                doc = asyncio.run(
                    db["file_uploads"].find_one({"id": file_id}, {"_id": 0})
                )
                if doc:
                    return doc
        except Exception:
            pass

    # JSON fallback
    meta_path = UPLOADS_DIR / file_id / "metadata.json"
    if not meta_path.exists():
        return None
    try:
        return json.loads(meta_path.read_text())
    except Exception:
        return None


def get_file_thumbnail(file_id: str) -> Path | None:
    """Retorna path al thumbnail si existe."""
    thumb_path = UPLOADS_DIR / file_id / "thumbnail.webp"
    return thumb_path if thumb_path.exists() else None


def get_file_original(file_id: str) -> Path | None:
    """Retorna path al archivo original."""
    file_dir = UPLOADS_DIR / file_id
    if not file_dir.exists():
        return None
    originals = list(file_dir.glob("original.*"))
    return originals[0] if originals else None


def cleanup_old_uploads(max_age_hours: int = 24):
    """Elimina uploads mas viejos que max_age_hours."""
    if not UPLOADS_DIR.exists():
        return

    now = datetime.now(timezone.utc)
    removed = 0

    for file_dir in UPLOADS_DIR.iterdir():
        if not file_dir.is_dir():
            continue
        meta_path = file_dir / "metadata.json"
        try:
            if meta_path.exists():
                meta = json.loads(meta_path.read_text())
                uploaded_at = datetime.fromisoformat(meta["uploaded_at"])
                age_hours = (now - uploaded_at).total_seconds() / 3600
                if age_hours < max_age_hours:
                    continue
            shutil.rmtree(file_dir)
            removed += 1
        except Exception as e:
            logger.error(f"Error limpiando {file_dir}: {e}")

    if removed:
        logger.info(f"Limpieza de uploads: {removed} archivos eliminados")


def build_file_context(file_ids: list[str]) -> list[dict]:
    """Carga metadata de multiples archivos para inyectar en contexto de agentes."""
    context = []
    for fid in file_ids:
        meta = get_file_metadata(fid)
        if meta:
            context.append(meta)
    return context


def format_file_context_for_prompt(file_context: list[dict]) -> str:
    """Formatea el contexto de archivos como texto para incluir en prompts de agentes."""
    if not file_context:
        return ""

    parts = ["ARCHIVOS ADJUNTOS POR EL USUARIO:\n"]
    for i, f in enumerate(file_context, 1):
        name = f.get("original_name", "archivo")
        ctype = f.get("content_type", "")
        chars = f.get("char_count", 0)
        pages = f.get("page_count")

        # Header del archivo
        info_parts = []
        if "pdf" in ctype:
            info_parts.append("PDF")
        elif "word" in ctype or "docx" in ctype:
            info_parts.append("DOCX")
        elif "image" in ctype:
            w = f.get("width", "?")
            h = f.get("height", "?")
            info_parts.append(f"Imagen {w}x{h}px")
        elif "csv" in ctype:
            info_parts.append("CSV")
        elif "markdown" in ctype:
            info_parts.append("Markdown")
        else:
            info_parts.append("Texto")

        if pages:
            info_parts.append(f"{pages} paginas")
        if chars:
            info_parts.append(f"{chars:,} chars")

        parts.append(f"[{i}] {name} ({', '.join(info_parts)})")

        # Contenido extraido
        text = f.get("extracted_text", "")
        if text and not text.startswith("[Imagen"):
            # Truncar a 5000 chars por archivo en el prompt
            if len(text) > 5000:
                text = text[:5000] + "\n[... contenido truncado ...]"
            parts.append(f"--- Contenido extraido ---\n{text}\n---\n")
        elif text:
            parts.append(f"{text}\n")

    return "\n".join(parts)
