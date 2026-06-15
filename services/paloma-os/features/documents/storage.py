"""Almacenamiento de documentos .docx generados por los agentes.

A diferencia de core/file_storage (archivos subidos por el usuario), aquí
guardamos archivos GENERADOS y persistimos `user_id` para validar propiedad en
la descarga. Disco como fuente primaria + metadata JSON; MongoDB best-effort.
"""
from __future__ import annotations

import json
import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR
from db import get_db

logger = logging.getLogger("paloma.documents.storage")

GENERATED_DIR = BASE_DIR / "generated_docs"
DOCX_CT = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

_SLUG_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def _slugify(name: str, default: str = "documento") -> str:
    base = _SLUG_RE.sub("_", (name or "").strip()).strip("._") or default
    return base[:80]


def save_generated_docx(
    content: bytes,
    *,
    filename: str,
    user_id: str = "default",
    agent_id: str = "",
    kind: str = "docx",
    title: str = "",
) -> dict:
    """Guarda un .docx generado y retorna metadata (incluye file_id y user_id)."""
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)
    file_id = str(uuid.uuid4())
    file_dir = GENERATED_DIR / file_id
    file_dir.mkdir(parents=True, exist_ok=True)

    safe_name = _slugify(filename)
    if not safe_name.lower().endswith(".docx"):
        safe_name += ".docx"
    (file_dir / safe_name).write_bytes(content)

    metadata = {
        "id": file_id,
        "filename": safe_name,
        "title": title or filename,
        "content_type": DOCX_CT,
        "size": len(content),
        "user_id": user_id or "default",
        "agent_id": agent_id,
        "kind": kind,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    (file_dir / "metadata.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2)
    )

    db = get_db()
    if db is not None:
        try:
            import asyncio as _aio
            _aio.get_event_loop().create_task(
                db["generated_docs"].update_one(
                    {"id": file_id}, {"$set": metadata}, upsert=True
                )
            )
        except Exception:
            pass

    logger.info(
        f"Documento generado guardado: {safe_name} ({len(content)} bytes) "
        f"-> {file_id} (user={user_id}, agent={agent_id})"
    )
    return metadata


def get_generated_metadata(file_id: str) -> dict | None:
    meta_path = GENERATED_DIR / file_id / "metadata.json"
    if not meta_path.exists():
        return None
    try:
        return json.loads(meta_path.read_text())
    except Exception:
        return None


def get_generated_path(file_id: str, user_id: str | None = None) -> Path | None:
    """Retorna el path del .docx si existe y (si se pasa user_id) pertenece al
    usuario. Devuelve None cuando no existe o el dueño no coincide → 404 limpio."""
    meta = get_generated_metadata(file_id)
    if not meta:
        return None
    if user_id is not None and meta.get("user_id", "default") != user_id:
        logger.warning(
            f"Descarga denegada: file {file_id} no pertenece a user '{user_id}'"
        )
        return None
    fpath = GENERATED_DIR / file_id / meta.get("filename", "")
    return fpath if fpath.exists() else None
