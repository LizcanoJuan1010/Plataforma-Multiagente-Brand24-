"""
PalomaOS - Activity Log.
MongoDB primary, JSON fallback si no hay conexion.
Almacenamiento de actividad de agentes proactivos.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget

ACTIVITY_DIR = BASE_DIR / "proactive_data" / "activities"
ACTIVITY_DIR.mkdir(parents=True, exist_ok=True)

# Retención de activity logs locales (Mongo tiene su propia colección).
# Archivos > ACTIVITY_RETENTION_DAYS se borran en rotate_activity_files() al arrancar.
ACTIVITY_RETENTION_DAYS = 30


def rotate_activity_files() -> dict:
    """Limpia logs diarios viejos y archivos .tmp huérfanos. Idempotente.
    Retorna contadores para logging."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=ACTIVITY_RETENTION_DAYS)
    removed_old = 0
    removed_tmp = 0
    try:
        for p in ACTIVITY_DIR.iterdir():
            try:
                # Borrar .tmp sueltos (writes atómicos que nunca se renombraron)
                if p.name.endswith(".tmp"):
                    p.unlink(missing_ok=True)
                    removed_tmp += 1
                    continue
                # Parsear fecha del nombre YYYY-MM-DD.json
                if p.suffix == ".json" and len(p.stem) == 10:
                    try:
                        d = datetime.strptime(p.stem, "%Y-%m-%d").replace(tzinfo=timezone.utc)
                        if d < cutoff:
                            p.unlink(missing_ok=True)
                            removed_old += 1
                    except ValueError:
                        pass
            except Exception:
                continue
    except Exception:
        pass
    return {"removed_old": removed_old, "removed_tmp": removed_tmp}


def _today_file() -> Path:
    return ACTIVITY_DIR / f"{datetime.now(timezone.utc).strftime('%Y-%m-%d')}.json"


def _load_file(path: Path) -> list[dict]:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_file(path: Path, data: list[dict]):
    """Escritura atomica: temp file + fsync + rename."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(path))
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_activity(
    agent_id: str,
    agent_name: str,
    action: str,
    metadata: dict | None = None,
) -> dict:
    """Crea una actividad en estado 'running'. MongoDB primary, JSON fallback."""
    activity = {
        "id": uuid.uuid4().hex[:12],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "action": action,
        "status": "running",
        "started_at": _now_iso(),
        "completed_at": None,
        "duration_ms": None,
        "metadata": metadata or {},
        "result": {},
        "error": None,
        "tokens_used": 0,
    }

    # JSON siempre
    path = _today_file()
    data = _load_file(path)
    data.append(activity)
    _save_file(path, data)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["agent_activity_log"].insert_one({**activity, "_id": activity["id"]})
        )

    return activity


def complete_activity(
    activity_id: str,
    status: str = "success",
    result: dict | None = None,
    error: str | None = None,
    tokens_used: int = 0,
) -> dict | None:
    """Marca una actividad como completada. MongoDB primary, JSON fallback."""
    # JSON siempre
    json_result = _complete_activity_json(activity_id, status, result, error, tokens_used)

    # MongoDB best-effort
    db = get_db()
    if db is not None and json_result:
        updates = {
            "status": status,
            "completed_at": json_result.get("completed_at", _now_iso()),
            "duration_ms": json_result.get("duration_ms", 0),
            "result": result or {},
            "error": error,
            "tokens_used": tokens_used,
        }
        mongo_fire_and_forget(
            db["agent_activity_log"].update_one(
                {"id": activity_id}, {"$set": updates},
            )
        )

    return json_result


def _complete_activity_json(activity_id, status, result, error, tokens_used) -> dict | None:
    """JSON fallback for complete_activity."""
    path = _today_file()
    data = _load_file(path)
    for act in data:
        if act["id"] == activity_id:
            now = datetime.now(timezone.utc)
            started = datetime.fromisoformat(act["started_at"])
            act["status"] = status
            act["completed_at"] = now.isoformat()
            act["duration_ms"] = int((now - started).total_seconds() * 1000)
            act["result"] = result or {}
            act["error"] = error
            act["tokens_used"] = tokens_used
            _save_file(path, data)
            return act
    return None


def get_activity(activity_id: str) -> dict | None:
    """Busca una actividad por ID. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(
                    db["agent_activity_log"].find_one({"id": activity_id}, {"_id": 0})
                )
        except Exception:
            pass

    # JSON fallback
    for days_back in range(2):
        date = datetime.now(timezone.utc) - timedelta(days=days_back)
        path = ACTIVITY_DIR / f"{date.strftime('%Y-%m-%d')}.json"
        for act in _load_file(path):
            if act["id"] == activity_id:
                return act
    return None


def get_activities(
    hours: int = 24,
    limit: int = 100,
    agent_id: str | None = None,
    agent_ids: list[str] | None = None,
    status: str | None = None,
) -> list[dict]:
    """Retorna actividades recientes. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(
                    _get_activities_mongo(hours, limit, agent_id, agent_ids, status)
                )
        except Exception:
            pass

    return _get_activities_json(hours, limit, agent_id, agent_ids, status)


async def get_activities_async(
    hours: int = 24,
    limit: int = 100,
    agent_id: str | None = None,
    agent_ids: list[str] | None = None,
    status: str | None = None,
) -> list[dict]:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_activities_mongo(hours, limit, agent_id, agent_ids, status)
        except Exception:
            pass
    return _get_activities_json(hours, limit, agent_id, agent_ids, status)


async def _get_activities_mongo(hours, limit, agent_id, agent_ids, status) -> list[dict]:
    db = get_db()
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()
    query: dict = {"started_at": {"$gte": cutoff}}
    if agent_id:
        query["agent_id"] = agent_id
    if agent_ids:
        query["agent_id"] = {"$in": agent_ids}
    if status:
        query["status"] = status
    cursor = db["agent_activity_log"].find(
        query, {"_id": 0}
    ).sort("started_at", -1).limit(limit)
    return await cursor.to_list(length=limit)


def _get_activities_json(hours, limit, agent_id, agent_ids, status) -> list[dict]:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    results = []
    days = (hours // 24) + 2
    agent_ids_set = set(agent_ids) if agent_ids else None
    for days_back in range(days):
        date = datetime.now(timezone.utc) - timedelta(days=days_back)
        path = ACTIVITY_DIR / f"{date.strftime('%Y-%m-%d')}.json"
        if not path.exists():
            continue
        for act in _load_file(path):
            try:
                started = datetime.fromisoformat(act["started_at"])
                if started < cutoff:
                    continue
                if agent_id and act.get("agent_id") != agent_id:
                    continue
                if agent_ids_set and act.get("agent_id") not in agent_ids_set:
                    continue
                if status and act.get("status") != status:
                    continue
                results.append(act)
            except (ValueError, KeyError):
                continue
    results.sort(key=lambda a: a["started_at"], reverse=True)
    return results[:limit]


def get_activity_stats(hours: int = 24, agent_division_map: dict[str, str] | None = None) -> dict:
    """Calcula estadisticas agregadas de actividad, con breakdown por agente y division."""
    activities = get_activities(hours=hours, limit=1000)

    if not activities:
        return {
            "total_activities": 0,
            "by_agent": {},
            "by_division": {},
            "total_tokens": 0,
            "avg_duration_ms": 0,
            "success_rate": 0,
        }

    by_agent: dict[str, dict] = {}
    total_tokens = 0
    total_duration_sum = 0
    total_duration_count = 0
    success_count = 0
    completed_count = 0

    for act in activities:
        aid = act["agent_id"]
        if aid not in by_agent:
            by_agent[aid] = {
                "total": 0, "success": 0, "error": 0, "tokens": 0,
                "_dur_sum": 0, "_dur_count": 0,
                "last_activity_at": None, "last_status": None,
            }
        ba = by_agent[aid]
        ba["total"] += 1
        tokens = act.get("tokens_used", 0)
        ba["tokens"] += tokens
        total_tokens += tokens

        if not ba["last_activity_at"] or act["started_at"] > ba["last_activity_at"]:
            ba["last_activity_at"] = act["started_at"]
            ba["last_status"] = act["status"]

        if act["status"] in ("success", "error"):
            completed_count += 1
            if act["status"] == "success":
                success_count += 1
                ba["success"] += 1
            else:
                ba["error"] += 1
            dur = act.get("duration_ms")
            if dur:
                total_duration_sum += dur
                total_duration_count += 1
                ba["_dur_sum"] += dur
                ba["_dur_count"] += 1

    for agent_stats in by_agent.values():
        ds, dc = agent_stats.pop("_dur_sum"), agent_stats.pop("_dur_count")
        agent_stats["avg_duration_ms"] = round(ds / dc) if dc else None
        completed = agent_stats["success"] + agent_stats["error"]
        agent_stats["success_rate"] = round(
            agent_stats["success"] / completed * 100, 1
        ) if completed else 100.0

    by_division: dict[str, dict] = {}
    if agent_division_map:
        for aid, astats in by_agent.items():
            div = agent_division_map.get(aid, "unknown")
            if div not in by_division:
                by_division[div] = {"total": 0, "success": 0, "error": 0, "tokens": 0, "durations_sum": 0, "durations_count": 0}
            by_division[div]["total"] += astats["total"]
            by_division[div]["success"] += astats["success"]
            by_division[div]["error"] += astats["error"]
            by_division[div]["tokens"] += astats["tokens"]
            if astats.get("avg_duration_ms"):
                by_division[div]["durations_sum"] += astats["avg_duration_ms"] * (astats["success"] + astats["error"])
                by_division[div]["durations_count"] += astats["success"] + astats["error"]
        for dstats in by_division.values():
            completed = dstats["success"] + dstats["error"]
            dstats["success_rate"] = round(dstats["success"] / completed * 100, 1) if completed else 100.0
            dstats["avg_duration_ms"] = round(dstats.pop("durations_sum") / dstats.pop("durations_count")) if dstats.get("durations_count") else None

    return {
        "total_activities": len(activities),
        "by_agent": by_agent,
        "by_division": by_division,
        "total_tokens": total_tokens,
        "avg_duration_ms": round(total_duration_sum / total_duration_count) if total_duration_count else 0,
        "success_rate": round(success_count / completed_count * 100, 1) if completed_count else 0,
    }


async def log_activity_start(
    agent_id: str, agent_name: str, action: str, metadata: dict | None = None
) -> str:
    """Async wrapper: crea actividad y retorna su ID. MongoDB primary."""
    activity = {
        "id": uuid.uuid4().hex[:12],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "action": action,
        "status": "running",
        "started_at": _now_iso(),
        "completed_at": None,
        "duration_ms": None,
        "metadata": metadata or {},
        "result": {},
        "error": None,
        "tokens_used": 0,
    }

    db = get_db()
    if db is not None:
        try:
            await db["agent_activity_log"].insert_one({**activity, "_id": activity["id"]})
            return activity["id"]
        except Exception:
            pass

    # JSON fallback
    path = _today_file()
    data = _load_file(path)
    data.append(activity)
    _save_file(path, data)
    return activity["id"]


async def log_activity_end(
    activity_id: str,
    status: str = "success",
    result: dict | None = None,
    error: str | None = None,
    tokens_used: int = 0,
) -> dict | None:
    """Async wrapper: completa una actividad. MongoDB primary."""
    now = _now_iso()

    db = get_db()
    if db is not None:
        try:
            doc = await db["agent_activity_log"].find_one({"id": activity_id})
            if doc:
                started = datetime.fromisoformat(doc["started_at"])
                duration = int((datetime.now(timezone.utc) - started).total_seconds() * 1000)
                from pymongo import ReturnDocument
                updated = await db["agent_activity_log"].find_one_and_update(
                    {"id": activity_id},
                    {"$set": {
                        "status": status,
                        "completed_at": now,
                        "duration_ms": duration,
                        "result": result or {},
                        "error": error,
                        "tokens_used": tokens_used,
                    }},
                    return_document=ReturnDocument.AFTER,
                    projection={"_id": 0},
                )
                return updated
        except Exception:
            pass

    # JSON fallback
    return _complete_activity_json(activity_id, status, result, error, tokens_used)
