"""
PalomaOS - Telegram Chat History Storage.
Persiste historial de conversacion por chat_id para el orquestador.
MongoDB primary, JSON fallback.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR
from db import get_db

_DATA_DIR = BASE_DIR / "telegram_data" / "conversations"
MAX_HISTORY = 20


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ensure_dir() -> Path:
    _DATA_DIR.mkdir(parents=True, exist_ok=True)
    return _DATA_DIR


def _conv_file(chat_id: int) -> Path:
    return _DATA_DIR / f"{chat_id}.json"


def _load_json(chat_id: int) -> list[dict]:
    _ensure_dir()
    fpath = _conv_file(chat_id)
    if not fpath.exists():
        return []
    try:
        data = json.loads(fpath.read_text(encoding="utf-8"))
        return data.get("messages", [])
    except (json.JSONDecodeError, OSError):
        return []


def _save_json(chat_id: int, messages: list[dict]) -> None:
    _ensure_dir()
    doc = {
        "chat_id": chat_id,
        "messages": messages[-MAX_HISTORY:],
        "updated_at": _now_iso(),
    }
    path = _conv_file(chat_id)
    path.write_text(
        json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    path.chmod(0o644)


async def get_chat_history(chat_id: int) -> list[dict]:
    """Retorna los ultimos N mensajes de conversacion para un chat_id."""
    db = get_db()
    if db is not None:
        try:
            doc = await db["telegram_conversations"].find_one({"chat_id": chat_id})
            if doc:
                return doc.get("messages", [])[-MAX_HISTORY:]
            return []
        except Exception:
            pass
    return _load_json(chat_id)


async def append_message(chat_id: int, role: str, content: str) -> None:
    """Agrega un mensaje al historial y recorta a MAX_HISTORY."""
    msg = {"role": role, "content": content, "timestamp": _now_iso()}
    db = get_db()
    if db is not None:
        try:
            col = db["telegram_conversations"]
            await col.update_one(
                {"chat_id": chat_id},
                {
                    "$push": {
                        "messages": {
                            "$each": [msg],
                            "$slice": -MAX_HISTORY,
                        }
                    },
                    "$set": {"updated_at": _now_iso()},
                    "$setOnInsert": {"chat_id": chat_id},
                },
                upsert=True,
            )
            return
        except Exception:
            pass
    # JSON fallback
    messages = _load_json(chat_id)
    messages.append(msg)
    _save_json(chat_id, messages)


async def clear_chat_history(chat_id: int) -> None:
    """Limpia el historial de conversacion de un chat_id."""
    db = get_db()
    if db is not None:
        try:
            await db["telegram_conversations"].delete_one({"chat_id": chat_id})
            return
        except Exception:
            pass
    # JSON fallback
    fpath = _conv_file(chat_id)
    if fpath.exists():
        fpath.unlink()
