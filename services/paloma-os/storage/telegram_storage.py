"""
PalomaOS - Telegram Subscribers Storage.
CRUD para suscriptores del bot de Telegram.
MongoDB primary, JSON fallback.
"""
import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from config import BASE_DIR
from db import get_db

_DATA_DIR = BASE_DIR / "telegram_data"
_SUBS_FILE = _DATA_DIR / "subscribers.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _ensure_dir() -> Path:
    _DATA_DIR.mkdir(parents=True, exist_ok=True)
    return _DATA_DIR


def _load_subs_json() -> list[dict]:
    _ensure_dir()
    if not _SUBS_FILE.exists():
        return []
    try:
        return json.loads(_SUBS_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_subs_json(subs: list[dict]) -> None:
    _ensure_dir()
    _SUBS_FILE.write_text(
        json.dumps(subs, ensure_ascii=False, indent=2), encoding="utf-8"
    )


# ---- Public API (async, MongoDB primary, JSON fallback) ----


async def add_subscriber(
    chat_id: int,
    chat_type: str = "private",
    username: str = "",
    first_name: str = "",
    bot_id: str = "",
) -> dict:
    """Registra un nuevo suscriptor de Telegram. Retorna el doc creado.

    bot_id: primer segmento numérico del token del bot por el que se suscribió.
    Permite rutear alertas/briefs multi-tenant (cada subscriber recibe con el
    bot donde se suscribió). Vacío = legacy, se asignará al primer bot.
    """
    now = _now_iso()
    sub = {
        "id": uuid4().hex[:12],
        "chat_id": chat_id,
        "chat_type": chat_type,
        "username": username,
        "first_name": first_name,
        "bot_id": bot_id,
        "active": True,
        "severity_threshold": 3,  # Default: recibe warning y critical
        "categories": [],  # Vacio = todas las categorias
        "receive_briefs": True,
        "created_at": now,
        "updated_at": now,
    }

    db = get_db()
    if db is not None:
        # Upsert: si ya existe con ese chat_id, reactivar
        existing = await db["telegram_subscribers"].find_one({"chat_id": chat_id})
        if existing:
            update_fields = {
                "active": True,
                "updated_at": now,
                "first_name": first_name,
                "username": username,
            }
            # Solo setear bot_id si se proveyó y el existing no tiene uno
            # (no pisar el bot original si el usuario manda /start desde otro).
            if bot_id and not existing.get("bot_id"):
                update_fields["bot_id"] = bot_id
            await db["telegram_subscribers"].update_one(
                {"chat_id": chat_id}, {"$set": update_fields},
            )
            existing.update(update_fields)
            existing.pop("_id", None)
            return existing
        await db["telegram_subscribers"].insert_one({**sub, "_id": sub["id"]})
    else:
        subs = _load_subs_json()
        # Check existing
        for s in subs:
            if s["chat_id"] == chat_id:
                s["active"] = True
                s["updated_at"] = now
                s["first_name"] = first_name
                s["username"] = username
                if bot_id and not s.get("bot_id"):
                    s["bot_id"] = bot_id
                _save_subs_json(subs)
                return s
        subs.append(sub)
        _save_subs_json(subs)

    return sub


async def remove_subscriber(chat_id: int) -> bool:
    """Elimina un suscriptor por chat_id."""
    db = get_db()
    if db is not None:
        result = await db["telegram_subscribers"].delete_one({"chat_id": chat_id})
        return result.deleted_count > 0

    subs = _load_subs_json()
    new_subs = [s for s in subs if s["chat_id"] != chat_id]
    if len(new_subs) < len(subs):
        _save_subs_json(new_subs)
        return True
    return False


async def remove_subscriber_by_id(subscriber_id: str) -> bool:
    """Elimina un suscriptor por ID interno."""
    db = get_db()
    if db is not None:
        result = await db["telegram_subscribers"].delete_one({"id": subscriber_id})
        return result.deleted_count > 0

    subs = _load_subs_json()
    new_subs = [s for s in subs if s["id"] != subscriber_id]
    if len(new_subs) < len(subs):
        _save_subs_json(new_subs)
        return True
    return False


async def get_subscriber(chat_id: int) -> dict | None:
    """Obtiene un suscriptor por chat_id."""
    db = get_db()
    if db is not None:
        doc = await db["telegram_subscribers"].find_one({"chat_id": chat_id}, {"_id": 0})
        return doc

    subs = _load_subs_json()
    for s in subs:
        if s["chat_id"] == chat_id:
            return s
    return None


async def get_all_subscribers() -> list[dict]:
    """Obtiene todos los suscriptores."""
    db = get_db()
    if db is not None:
        cursor = db["telegram_subscribers"].find({}, {"_id": 0})
        return await cursor.to_list(length=500)

    return _load_subs_json()


async def get_active_subscribers() -> list[dict]:
    """Obtiene suscriptores activos."""
    db = get_db()
    if db is not None:
        cursor = db["telegram_subscribers"].find({"active": True}, {"_id": 0})
        return await cursor.to_list(length=500)

    return [s for s in _load_subs_json() if s.get("active")]


async def get_brief_subscribers() -> list[dict]:
    """Obtiene suscriptores activos que reciben briefs."""
    db = get_db()
    if db is not None:
        cursor = db["telegram_subscribers"].find(
            {"active": True, "receive_briefs": True}, {"_id": 0}
        )
        return await cursor.to_list(length=500)

    return [
        s for s in _load_subs_json()
        if s.get("active") and s.get("receive_briefs", True)
    ]


async def get_alert_subscribers(severity: str, category: str) -> list[dict]:
    """
    Obtiene suscriptores activos que deben recibir una alerta
    segun su severity_threshold y categorias configuradas.
    """
    severity_map = {"info": 1, "warning": 3, "critical": 5}
    severity_num = severity_map.get(severity, 1)

    all_active = await get_active_subscribers()
    result = []
    for sub in all_active:
        threshold = sub.get("severity_threshold", 3)
        cats = sub.get("categories", [])
        if severity_num >= threshold:
            if not cats or category in cats:
                result.append(sub)
    return result


async def update_preferences(
    chat_id: int,
    severity_threshold: int | None = None,
    categories: list[str] | None = None,
    receive_briefs: bool | None = None,
) -> bool:
    """Actualiza preferencias de un suscriptor."""
    updates: dict = {"updated_at": _now_iso()}
    if severity_threshold is not None:
        updates["severity_threshold"] = max(1, min(5, severity_threshold))
    if categories is not None:
        updates["categories"] = categories
    if receive_briefs is not None:
        updates["receive_briefs"] = receive_briefs

    db = get_db()
    if db is not None:
        result = await db["telegram_subscribers"].update_one(
            {"chat_id": chat_id}, {"$set": updates}
        )
        return result.modified_count > 0

    subs = _load_subs_json()
    for s in subs:
        if s["chat_id"] == chat_id:
            s.update(updates)
            _save_subs_json(subs)
            return True
    return False


async def update_preferences_by_id(
    subscriber_id: str,
    **kwargs,
) -> bool:
    """Actualiza preferencias de un suscriptor por ID interno."""
    updates: dict = {"updated_at": _now_iso()}
    for key in ("severity_threshold", "categories", "receive_briefs", "active"):
        if key in kwargs and kwargs[key] is not None:
            if key == "severity_threshold":
                updates[key] = max(1, min(5, kwargs[key]))
            else:
                updates[key] = kwargs[key]

    db = get_db()
    if db is not None:
        result = await db["telegram_subscribers"].update_one(
            {"id": subscriber_id}, {"$set": updates}
        )
        return result.modified_count > 0

    subs = _load_subs_json()
    for s in subs:
        if s["id"] == subscriber_id:
            s.update(updates)
            _save_subs_json(subs)
            return True
    return False


async def toggle_subscriber(chat_id: int, active: bool) -> bool:
    """Activa/desactiva un suscriptor."""
    db = get_db()
    if db is not None:
        result = await db["telegram_subscribers"].update_one(
            {"chat_id": chat_id},
            {"$set": {"active": active, "updated_at": _now_iso()}},
        )
        return result.modified_count > 0

    subs = _load_subs_json()
    for s in subs:
        if s["chat_id"] == chat_id:
            s["active"] = active
            s["updated_at"] = _now_iso()
            _save_subs_json(subs)
            return True
    return False
