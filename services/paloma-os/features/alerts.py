"""
PalomaOS - Sistema de alertas proactivas.
Los agentes pueden crear alertas que aparecen como notificaciones
en la plataforma Next.js via el proxy de rewrites.
Optimizado: cache en memoria, orden descendente pre-computado, O(1) lookups por ID.
MongoDB primary, JSON fallback si no hay conexion.
"""
import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from db import get_db
from event_bus import emit

ALERTS_DIR = Path(__file__).resolve().parent / "alerts"
# Tope del fallback JSON (solo local, no destructivo sobre MongoDB).
# La retención real la gobierna el TTL index `ts_date_ttl` en `alerts`.
MAX_ALERTS_JSON = 2000

# In-memory cache (already sorted: newest first)
_alerts_cache: list[dict] | None = None
_unread_count: int = 0


# ---- JSON fallback helpers (sin cambios) ----

def _alerts_file() -> Path:
    ALERTS_DIR.mkdir(exist_ok=True)
    return ALERTS_DIR / "alerts.json"


def _load_alerts_json() -> list[dict]:
    global _alerts_cache, _unread_count
    if _alerts_cache is not None:
        return _alerts_cache
    path = _alerts_file()
    if not path.exists():
        _alerts_cache = []
        _unread_count = 0
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        data = []
    _alerts_cache = data
    _unread_count = sum(1 for a in data if not a.get("read"))
    return data


def _save_alerts_json(alerts: list[dict]) -> None:
    global _alerts_cache, _unread_count
    trimmed = alerts[:MAX_ALERTS_JSON]
    path = _alerts_file()
    path.write_text(json.dumps(trimmed, ensure_ascii=False, indent=2), encoding="utf-8")
    path.chmod(0o644)
    _alerts_cache = trimmed
    _unread_count = sum(1 for a in trimmed if not a.get("read"))


def _build_index(alerts: list[dict]) -> dict[str, int]:
    return {a["id"]: i for i, a in enumerate(alerts)}


# ---- Public API (async, MongoDB primary, JSON fallback) ----

async def create_alert(
    agent_id: str,
    agent_name: str,
    title: str,
    message: str,
    severity: str = "info",
    category: str = "general",
    # Monitor-specific optional fields
    source_type: str = "",
    source_name: str = "",
    source_url: str = "",
    sentiment: str = "",
    sentiment_score: float = 0.0,
    entities: list[str] | None = None,
    monitor_keywords: list[str] | None = None,
    monitor_score: float = 0.0,
) -> dict:
    """Crea una nueva alerta. severity: info | warning | critical"""
    alert = {
        "id": uuid4().hex[:12],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "title": title,
        "message": message,
        "severity": severity,
        "category": category,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "read": False,
    }

    # Add monitor fields if present
    if source_type:
        alert["source_type"] = source_type
    if source_name:
        alert["source_name"] = source_name
    if source_url:
        alert["source_url"] = source_url
    if sentiment:
        alert["sentiment"] = sentiment
        alert["sentiment_score"] = sentiment_score
    # entities[]: si caller no los pasó, auto-extraer del title+message para
    # que el filtro por candidato del dashboard funcione sin regex post-hoc
    # (mismo patrón que monitor._save_alert / _save_item_async).
    if not entities:
        try:
            from features.entity_extractor import extract_candidates
            entities = extract_candidates(f"{title} {message}")
        except Exception:
            entities = []
    alert["entities"] = entities or []

    if monitor_keywords:
        alert["monitor_keywords"] = monitor_keywords
    if monitor_score:
        alert["monitor_score"] = monitor_score

    db = get_db()
    if db is not None:
        # ts_date es campo Date BSON que alimenta el TTL index `ts_date_ttl`.
        ts_raw = alert.get("timestamp")
        try:
            ts_dt = datetime.fromisoformat(ts_raw.replace("Z", "+00:00")) if ts_raw else datetime.now(timezone.utc)
        except Exception:
            ts_dt = datetime.now(timezone.utc)
        await db["alerts"].insert_one({**alert, "_id": alert["id"], "ts_date": ts_dt})
    else:
        alerts = _load_alerts_json()
        alerts = [alert] + alerts
        _save_alerts_json(alerts)

    emit("alert_created", {
        "agent_id": agent_id,
        "agent_name": agent_name,
        "title": title,
        "severity": severity,
        "category": category,
    })

    # Dispatch to notification channels (fire-and-forget), gated by las reglas
    # dinámicas de sujeto/severidad. La alerta SIEMPRE se almacena arriba; aquí
    # solo se decide si se empuja a Telegram/canales externos.
    try:
        from features.alert_rules import should_dispatch
        _do_dispatch = should_dispatch(alert)
    except Exception:
        _do_dispatch = True  # fail-open: nunca bloquear por error de reglas
    if _do_dispatch:
        try:
            from features.notifications import dispatch_alert
            asyncio.create_task(dispatch_alert(alert))
        except Exception:
            pass  # Never block alert creation

    return alert


async def get_alerts(
    limit: int = 20,
    unread_only: bool = False,
) -> list[dict]:
    """Obtiene alertas, mas recientes primero."""
    db = get_db()
    if db is not None:
        query = {"read": False} if unread_only else {}
        cursor = db["alerts"].find(query, {"_id": 0}).sort("timestamp", -1).limit(limit)
        return await cursor.to_list(length=limit)

    alerts = _load_alerts_json()
    if unread_only:
        return [a for a in alerts if not a.get("read")][:limit]
    return alerts[:limit]


async def mark_alert_read(alert_id: str) -> bool:
    """Marca una alerta como leida."""
    db = get_db()
    if db is not None:
        result = await db["alerts"].update_one(
            {"id": alert_id}, {"$set": {"read": True}}
        )
        return result.modified_count > 0

    alerts = _load_alerts_json()
    idx = _build_index(alerts).get(alert_id)
    if idx is not None:
        alerts[idx]["read"] = True
        _save_alerts_json(alerts)
        return True
    return False


async def mark_all_read() -> int:
    """Marca todas las alertas como leidas. Retorna el conteo."""
    db = get_db()
    if db is not None:
        result = await db["alerts"].update_many(
            {"read": False}, {"$set": {"read": True}}
        )
        return result.modified_count

    alerts = _load_alerts_json()
    count = 0
    for a in alerts:
        if not a.get("read"):
            a["read"] = True
            count += 1
    if count > 0:
        _save_alerts_json(alerts)
    return count


async def delete_alert(alert_id: str) -> bool:
    """Elimina una alerta."""
    db = get_db()
    if db is not None:
        result = await db["alerts"].delete_one({"id": alert_id})
        return result.deleted_count > 0

    alerts = _load_alerts_json()
    idx = _build_index(alerts).get(alert_id)
    if idx is not None:
        del alerts[idx]
        _save_alerts_json(alerts)
        return True
    return False


async def get_unread_count() -> int:
    """Conteo de alertas no leidas."""
    db = get_db()
    if db is not None:
        return await db["alerts"].count_documents({"read": False})

    _load_alerts_json()
    return _unread_count
