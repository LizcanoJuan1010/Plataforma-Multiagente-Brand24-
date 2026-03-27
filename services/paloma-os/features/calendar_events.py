"""
PalomaOS - Eventos personalizados del calendario de campana.
CRUD para reuniones, tareas y eventos con estado (pendiente, en_proceso, finalizado).
MongoDB primario con fallback a JSON local.
"""
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from pymongo import ReturnDocument

from db import get_db

_DATA_DIR = Path(__file__).resolve().parent / "calendar_events_data"
_JSON_FILE = _DATA_DIR / "events.json"


def _ensure_dir():
    _DATA_DIR.mkdir(exist_ok=True)
    if not _JSON_FILE.exists():
        _JSON_FILE.write_text("[]", encoding="utf-8")


def _load_json() -> list[dict]:
    _ensure_dir()
    try:
        return json.loads(_JSON_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _save_json(events: list[dict]):
    _ensure_dir()
    _JSON_FILE.write_text(json.dumps(events, ensure_ascii=False, indent=2), encoding="utf-8")


async def get_events(limit: int = 100) -> list[dict]:
    """Lista eventos ordenados por fecha."""
    db = get_db()
    if db is not None:
        col = db["calendar_events"]
        cursor = col.find({}, {"_id": 0}).sort("date", 1).limit(limit)
        return await cursor.to_list(length=limit)
    # JSON fallback
    events = _load_json()
    events.sort(key=lambda e: e.get("date", ""))
    return events[:limit]


async def get_event_by_id(event_id: str) -> dict | None:
    db = get_db()
    if db is not None:
        return await db["calendar_events"].find_one({"id": event_id}, {"_id": 0})
    events = _load_json()
    return next((e for e in events if e.get("id") == event_id), None)


async def create_event(data: dict) -> dict:
    """Crea un nuevo evento."""
    event = {
        "id": uuid.uuid4().hex[:12],
        "title": data.get("title", "").strip(),
        "description": data.get("description", "").strip(),
        "date": data.get("date", ""),  # ISO date string YYYY-MM-DD
        "time": data.get("time", ""),  # HH:MM (optional)
        "link": data.get("link", "").strip(),
        "category": data.get("category", "reunion"),  # reunion, tarea, hito, otro
        "status": "pendiente",  # pendiente, en_proceso, finalizado
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

    db = get_db()
    if db is not None:
        await db["calendar_events"].insert_one({**event, "_id": event["id"]})
    else:
        events = _load_json()
        events.append(event)
        _save_json(events)

    return event


async def update_event(event_id: str, data: dict) -> dict | None:
    """Actualiza un evento existente."""
    allowed_fields = {"title", "description", "date", "time", "link", "category", "status"}
    updates = {k: v for k, v in data.items() if k in allowed_fields and v is not None}
    if not updates:
        return await get_event_by_id(event_id)

    updates["updated_at"] = datetime.now(timezone.utc).isoformat()

    db = get_db()
    if db is not None:
        result = await db["calendar_events"].find_one_and_update(
            {"id": event_id},
            {"$set": updates},
            return_document=ReturnDocument.AFTER,
            projection={"_id": 0},
        )
        return result
    else:
        events = _load_json()
        for e in events:
            if e.get("id") == event_id:
                e.update(updates)
                _save_json(events)
                return e
        return None


async def delete_event(event_id: str) -> bool:
    db = get_db()
    if db is not None:
        result = await db["calendar_events"].delete_one({"id": event_id})
        return result.deleted_count > 0
    else:
        events = _load_json()
        new_events = [e for e in events if e.get("id") != event_id]
        if len(new_events) == len(events):
            return False
        _save_json(new_events)
        return True
