"""
PalomaOS - Storage JSON para datos de redes sociales.
Almacena comentarios, sentimiento, respuestas pendientes/aprobadas/rechazadas y settings.
Mismo patron que whatsapp_storage.py (archivos JSON en disco).
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import SOCIAL_MEDIA_DATA_DIR, SOCIAL_MEDIA_HUMAN_APPROVAL


# ---- Helpers ----

def _ensure_dir(subdir: str) -> Path:
    path = SOCIAL_MEDIA_DATA_DIR / subdir
    path.mkdir(parents=True, exist_ok=True)
    return path


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _load_json(filepath: Path) -> list:
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    return []


def _load_json_dict(filepath: Path) -> dict:
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def _save_json(filepath: Path, data):
    """Escritura atomica: temp file + fsync + rename."""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=filepath.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(filepath))
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _append_json(filepath: Path, entry: dict, max_entries: int = 0):
    data = _load_json(filepath)
    data.append(entry)
    if max_entries > 0 and len(data) > max_entries:
        data = data[-max_entries:]
    _save_json(filepath, data)


# ---- Settings ----

_DEFAULT_SETTINGS = {
    "human_approval_enabled": SOCIAL_MEDIA_HUMAN_APPROVAL,
    "keywords": ["Paloma Valencia", "PalomaValencia", "ConFirmezaYCorazon"],
    "poll_interval_seconds": 900,
    "auto_respond_to_positive": False,
}

_settings_cache: dict | None = None
_settings_mtime: float = 0


def _settings_path() -> Path:
    _ensure_dir("")
    return SOCIAL_MEDIA_DATA_DIR / "settings.json"


def get_settings() -> dict:
    """Lee la configuracion persistente (con cache por mtime)."""
    global _settings_cache, _settings_mtime
    filepath = _settings_path()
    if not filepath.exists():
        _save_json(filepath, _DEFAULT_SETTINGS)
        _settings_cache = dict(_DEFAULT_SETTINGS)
        return _settings_cache

    try:
        current_mtime = filepath.stat().st_mtime
    except OSError:
        return _settings_cache or dict(_DEFAULT_SETTINGS)

    if _settings_cache is not None and current_mtime == _settings_mtime:
        return _settings_cache

    _settings_cache = _load_json_dict(filepath)
    _settings_mtime = current_mtime
    # Merge defaults for any missing keys
    for k, v in _DEFAULT_SETTINGS.items():
        if k not in _settings_cache:
            _settings_cache[k] = v
    return _settings_cache


def update_settings(updates: dict) -> dict:
    """Actualiza campos de configuracion y persiste."""
    global _settings_cache, _settings_mtime
    settings = get_settings()
    settings.update(updates)
    filepath = _settings_path()
    _save_json(filepath, settings)
    _settings_cache = settings
    _settings_mtime = filepath.stat().st_mtime
    return settings


def is_human_approval_enabled() -> bool:
    return get_settings().get("human_approval_enabled", True)


# ---- Comments ----

def save_comment(comment: dict):
    """Guarda un comentario de redes sociales en archivo diario."""
    directory = _ensure_dir("comments")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in comment:
        comment["id"] = str(uuid.uuid4())[:12]
    if "collected_at" not in comment:
        comment["collected_at"] = _now_iso()
    _append_json(filepath, comment)


def get_comments(
    days: int = 7,
    platform: str = "all",
    sentiment: str = "all",
    limit: int = 50,
) -> list[dict]:
    """Obtiene comentarios filtrados de los ultimos N dias."""
    directory = _ensure_dir("comments")
    all_comments = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        all_comments.extend(_load_json(filepath))

    # Filtros
    if platform != "all":
        all_comments = [c for c in all_comments if c.get("platform") == platform]
    if sentiment != "all":
        all_comments = [c for c in all_comments if c.get("sentiment") == sentiment]

    # Ordenar por timestamp descendente
    all_comments.sort(key=lambda c: c.get("timestamp", ""), reverse=True)
    return all_comments[:limit]


# ---- Sentiment History ----

def save_sentiment_aggregate(stats: dict):
    """Guarda un agregado de sentimiento diario."""
    directory = _ensure_dir("sentiment")
    filepath = directory / f"{_today_str()}.json"
    stats["date"] = _today_str()
    stats["updated_at"] = _now_iso()
    _save_json(filepath, stats)


def get_sentiment_history(days: int = 30) -> list[dict]:
    """Obtiene el historial de sentimiento para graficas."""
    directory = _ensure_dir("sentiment")
    history = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if filepath.exists():
            data = _load_json_dict(filepath)
            if data:
                history.append(data)

    history.sort(key=lambda d: d.get("date", ""))
    return history


# ---- Pending Responses ----

def save_pending_response(response: dict) -> str:
    """Guarda una respuesta pendiente de aprobacion. Retorna response_id."""
    directory = _ensure_dir("pending_responses")
    response_id = response.get("id", str(uuid.uuid4())[:12])
    response["id"] = response_id
    response["status"] = "pending"
    response["created_at"] = _now_iso()
    filepath = directory / f"{response_id}.json"
    _save_json(filepath, response)
    return response_id


def get_pending_responses() -> list[dict]:
    """Lista todas las respuestas pendientes de aprobacion."""
    directory = _ensure_dir("pending_responses")
    responses = []
    for filepath in sorted(directory.glob("*.json")):
        data = _load_json_dict(filepath)
        if data and data.get("status") == "pending":
            responses.append(data)
    responses.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return responses


def approve_response(response_id: str) -> dict | None:
    """Aprueba una respuesta: mueve de pending a approved."""
    pending_dir = _ensure_dir("pending_responses")
    filepath = pending_dir / f"{response_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = "approved"
    data["approved_at"] = _now_iso()

    # Guardar en approved
    approved_dir = _ensure_dir("approved_responses")
    approved_file = approved_dir / f"{_today_str()}.json"
    _append_json(approved_file, data)

    # Eliminar de pending
    filepath.unlink()
    return data


def reject_response(response_id: str, reason: str = "") -> dict | None:
    """Rechaza una respuesta: mueve de pending a rejected."""
    pending_dir = _ensure_dir("pending_responses")
    filepath = pending_dir / f"{response_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = "rejected"
    data["rejected_at"] = _now_iso()
    data["rejection_reason"] = reason

    # Guardar en rejected
    rejected_dir = _ensure_dir("rejected_responses")
    rejected_file = rejected_dir / f"{_today_str()}.json"
    _append_json(rejected_file, data)

    # Eliminar de pending
    filepath.unlink()
    return data


# ---- Response Audit ----

def get_response_audit(days: int = 7) -> list[dict]:
    """Obtiene el log combinado de respuestas aprobadas y rechazadas."""
    audit = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        date_str = date.isoformat()

        approved_file = _ensure_dir("approved_responses") / f"{date_str}.json"
        audit.extend(_load_json(approved_file))

        rejected_file = _ensure_dir("rejected_responses") / f"{date_str}.json"
        audit.extend(_load_json(rejected_file))

    audit.sort(key=lambda r: r.get("approved_at", r.get("rejected_at", "")), reverse=True)
    return audit
