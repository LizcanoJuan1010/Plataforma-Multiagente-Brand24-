"""
PipeOs - Eventos personalizados del calendario de campana.
CRUD para reuniones, tareas y eventos con estado (pendiente, en_proceso, finalizado).
Calendario inteligente: prioridad, recordatorios, recurrencia, briefing IA y
deteccion de conflictos de horario.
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

# Offsets de recordatorio por defecto, en minutos: 24h, 2h, 30min.
DEFAULT_REMINDERS = [1440, 120, 30]
VALID_PRIORITIES = {"normal", "alta", "critica"}
VALID_RECURRENCE = {"diaria", "semanal", "mensual"}


def _sanitize_reminders(raw) -> list[int]:
    """Normaliza la lista de offsets de recordatorio a enteros positivos (min),
    ordenados de mayor a menor. Devuelve los defaults si la entrada es invalida."""
    if not isinstance(raw, list):
        return list(DEFAULT_REMINDERS)
    out: set[int] = set()
    for r in raw:
        try:
            v = int(r)
        except (TypeError, ValueError):
            continue
        if v > 0:
            out.add(v)
    return sorted(out, reverse=True) if out else list(DEFAULT_REMINDERS)


def _parse_hhmm(t: str) -> int | None:
    """HH:MM -> minutos desde medianoche. None si no parsea."""
    try:
        parts = (t or "").strip().split(":")
        return int(parts[0]) * 60 + int(parts[1])
    except (ValueError, IndexError):
        return None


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
    """Crea un nuevo evento del calendario inteligente."""
    now = datetime.now(timezone.utc).isoformat()
    priority = data.get("priority")
    recurrence = data.get("recurrence")
    event = {
        "id": uuid.uuid4().hex[:12],
        "title": data.get("title", "").strip(),
        "description": data.get("description", "").strip(),
        "date": data.get("date", ""),       # ISO date string YYYY-MM-DD
        "time": data.get("time", ""),       # HH:MM (optional)
        "end_time": data.get("end_time", ""),  # HH:MM (optional)
        "link": data.get("link", "").strip(),
        "location": (data.get("location") or "").strip(),
        "attendees": (data.get("attendees") or "").strip(),
        "category": data.get("category", "reunion"),  # reunion, tarea, hito, otro
        "priority": priority if priority in VALID_PRIORITIES else "normal",
        "status": "pendiente",  # pendiente, en_proceso, finalizado
        # ---- Calendario inteligente ----
        "reminders": _sanitize_reminders(data.get("reminders")),  # offsets en min
        "reminder_state": {},  # {str(offset): iso_ts_enviado} — idempotencia worker
        "recurrence": recurrence if recurrence in VALID_RECURRENCE else None,
        "recurrence_until": (data.get("recurrence_until") or "").strip(),
        "brief": "",  # briefing IA cacheado
        "created_at": now,
        "updated_at": now,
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
    allowed_fields = {
        "title", "description", "date", "time", "end_time", "link", "location",
        "attendees", "category", "status", "priority", "reminders", "recurrence",
        "recurrence_until", "brief",
    }
    updates = {k: v for k, v in data.items() if k in allowed_fields and v is not None}
    if not updates:
        return await get_event_by_id(event_id)

    # Validacion ligera de enums.
    if "priority" in updates and updates["priority"] not in VALID_PRIORITIES:
        updates.pop("priority")
    if "recurrence" in updates and updates["recurrence"] not in VALID_RECURRENCE:
        updates["recurrence"] = None
    if "reminders" in updates:
        updates["reminders"] = _sanitize_reminders(updates["reminders"])

    # Si cambia fecha/hora o los offsets, reiniciar el estado de recordatorios
    # para que el worker vuelva a evaluarlos sobre el nuevo horario.
    if any(k in updates for k in ("date", "time", "reminders")):
        updates["reminder_state"] = {}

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


async def check_conflicts(
    date: str, time: str, end_time: str = "", exclude_id: str = ""
) -> list[dict]:
    """Devuelve eventos del mismo dia cuyo rango horario solapa con [time, end_time).
    Si no hay end_time, asume 60 min. Eventos sin hora se ignoran. No bloquea:
    el consumidor decide si avisa o no."""
    start = _parse_hhmm(time)
    if start is None:
        return []
    end = _parse_hhmm(end_time)
    if end is None or end <= start:
        end = start + 60

    # Reusa get_events (ya filtra por fecha al iterar) — universo acotado por dia.
    same_day = [
        e for e in await get_events(limit=500)
        if e.get("date") == date
        and e.get("id") != exclude_id
        and e.get("status") != "finalizado"
    ]

    conflicts = []
    for e in same_day:
        e_start = _parse_hhmm(e.get("time", ""))
        if e_start is None:
            continue
        e_end = _parse_hhmm(e.get("end_time", ""))
        if e_end is None or e_end <= e_start:
            e_end = e_start + 60
        # Dos rangos solapan si uno empieza antes de que el otro termine.
        if start < e_end and end > e_start:
            conflicts.append(e)
    return conflicts
