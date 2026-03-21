"""
PalomaOS - Activity Log persistente.
Registra actividades de agentes proactivos (monitor, scheduler, briefs,
compliance audit, profiler) en MongoDB con fallback a JSON local.
Emite eventos al Centro Neural via event_bus.
"""
import json
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from config import BASE_DIR
from db import get_db
from event_bus import emit

_LOG_DIR = BASE_DIR / "activity_log_data"

# In-memory cache for running activities (id -> start_time)
_running: dict[str, float] = {}


async def log_activity_start(
    agent_id: str,
    agent_name: str,
    action: str,
    metadata: dict | None = None,
) -> str:
    """Record the start of an activity. Returns activity_id."""
    activity_id = uuid4().hex[:12]
    now = datetime.now(timezone.utc)

    record = {
        "id": activity_id,
        "agent_id": agent_id,
        "agent_name": agent_name,
        "action": action,
        "status": "running",
        "started_at": now.isoformat(),
        "completed_at": None,
        "duration_ms": None,
        "metadata": metadata or {},
        "result": None,
        "error": None,
        "tokens_used": 0,
    }

    _running[activity_id] = time.monotonic()

    db = get_db()
    if db is not None:
        await db["agent_activity_log"].insert_one({**record, "_id": activity_id})
    else:
        _save_json(record)

    emit("activity_update", {
        "activity_id": activity_id,
        "agent_id": agent_id,
        "agent_name": agent_name,
        "action": action,
        "status": "running",
    })

    return activity_id


async def log_activity_end(
    activity_id: str,
    status: str = "success",
    result: dict | None = None,
    tokens_used: int = 0,
    error: str | None = None,
) -> None:
    """Update an activity with its outcome."""
    now = datetime.now(timezone.utc)
    start_mono = _running.pop(activity_id, None)
    duration_ms = int((time.monotonic() - start_mono) * 1000) if start_mono else None

    update = {
        "status": status,
        "completed_at": now.isoformat(),
        "duration_ms": duration_ms,
        "result": result,
        "tokens_used": tokens_used,
        "error": error,
    }

    db = get_db()
    if db is not None:
        await db["agent_activity_log"].update_one(
            {"_id": activity_id},
            {"$set": update},
        )
    else:
        _update_json(activity_id, update)

    emit("activity_update", {
        "activity_id": activity_id,
        "status": status,
        "duration_ms": duration_ms,
        "tokens_used": tokens_used,
        "error": error,
    })


# ---------------------------------------------------------------------------
# Query helpers
# ---------------------------------------------------------------------------

async def get_recent_activities(
    limit: int = 50,
    agent_id: str | None = None,
    action: str | None = None,
    status: str | None = None,
) -> list[dict]:
    """Paginated list of activities, newest first."""
    db = get_db()
    if db is not None:
        query: dict = {}
        if agent_id:
            query["agent_id"] = agent_id
        if action:
            query["action"] = action
        if status:
            query["status"] = status
        cursor = db["agent_activity_log"].find(
            query, {"_id": 0}
        ).sort("started_at", -1).limit(limit)
        return await cursor.to_list(length=limit)

    # JSON fallback
    return _read_all_json(limit, agent_id, action, status)


async def get_activity_by_id(activity_id: str) -> dict | None:
    """Full detail of a single activity."""
    db = get_db()
    if db is not None:
        doc = await db["agent_activity_log"].find_one(
            {"_id": activity_id}, {"_id": 0}
        )
        # Also try by id field
        if not doc:
            doc = await db["agent_activity_log"].find_one(
                {"id": activity_id}, {"_id": 0}
            )
        return doc

    # JSON fallback
    all_items = _read_all_json(limit=500)
    for item in all_items:
        if item.get("id") == activity_id:
            return item
    return None


async def get_activity_stats(hours: int = 24) -> dict:
    """Aggregated stats for the last N hours."""
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()

    db = get_db()
    if db is not None:
        pipeline = [
            {"$match": {"started_at": {"$gte": cutoff}}},
            {"$group": {
                "_id": "$agent_id",
                "total": {"$sum": 1},
                "success": {"$sum": {"$cond": [{"$eq": ["$status", "success"]}, 1, 0]}},
                "error": {"$sum": {"$cond": [{"$eq": ["$status", "error"]}, 1, 0]}},
                "tokens": {"$sum": "$tokens_used"},
                "avg_duration": {"$avg": "$duration_ms"},
            }},
        ]
        results = await db["agent_activity_log"].aggregate(pipeline).to_list(length=50)

        by_agent = {}
        total = 0
        total_success = 0
        total_error = 0
        total_tokens = 0
        durations = []

        for r in results:
            aid = r["_id"]
            by_agent[aid] = {
                "total": r["total"],
                "success": r["success"],
                "error": r["error"],
                "tokens": r["tokens"],
                "avg_duration_ms": round(r["avg_duration"] or 0),
            }
            total += r["total"]
            total_success += r["success"]
            total_error += r["error"]
            total_tokens += r["tokens"]
            if r["avg_duration"]:
                durations.append(r["avg_duration"])

        return {
            "total_activities": total,
            "by_agent": by_agent,
            "total_tokens": total_tokens,
            "avg_duration_ms": round(sum(durations) / len(durations)) if durations else 0,
            "success_rate": round(total_success / total * 100, 1) if total else 100,
        }

    # JSON fallback
    items = _read_all_json(limit=500)
    items = [i for i in items if i.get("started_at", "") >= cutoff]

    by_agent: dict = {}
    total_tokens = 0
    durations = []

    for item in items:
        aid = item.get("agent_id", "unknown")
        if aid not in by_agent:
            by_agent[aid] = {"total": 0, "success": 0, "error": 0, "tokens": 0}
        by_agent[aid]["total"] += 1
        if item.get("status") == "success":
            by_agent[aid]["success"] += 1
        elif item.get("status") == "error":
            by_agent[aid]["error"] += 1
        by_agent[aid]["tokens"] += item.get("tokens_used", 0)
        total_tokens += item.get("tokens_used", 0)
        if item.get("duration_ms"):
            durations.append(item["duration_ms"])

    total = len(items)
    total_success = sum(a["success"] for a in by_agent.values())

    return {
        "total_activities": total,
        "by_agent": by_agent,
        "total_tokens": total_tokens,
        "avg_duration_ms": round(sum(durations) / len(durations)) if durations else 0,
        "success_rate": round(total_success / total * 100, 1) if total else 100,
    }


# ---------------------------------------------------------------------------
# JSON fallback helpers
# ---------------------------------------------------------------------------

def _save_json(record: dict) -> None:
    """Append activity record to daily JSON file."""
    _LOG_DIR.mkdir(exist_ok=True)
    date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filepath = _LOG_DIR / f"activity_{date_str}.json"
    existing = []
    if filepath.exists():
        try:
            existing = json.loads(filepath.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            existing = []
    existing.append(record)
    filepath.write_text(
        json.dumps(existing, ensure_ascii=False, indent=2), encoding="utf-8"
    )


def _update_json(activity_id: str, update: dict) -> None:
    """Update an activity in daily JSON files."""
    _LOG_DIR.mkdir(exist_ok=True)
    for filepath in sorted(_LOG_DIR.glob("activity_*.json"), reverse=True)[:3]:
        try:
            data = json.loads(filepath.read_text(encoding="utf-8"))
            for item in data:
                if item.get("id") == activity_id:
                    item.update(update)
                    filepath.write_text(
                        json.dumps(data, ensure_ascii=False, indent=2),
                        encoding="utf-8",
                    )
                    return
        except (json.JSONDecodeError, OSError):
            continue


def _read_all_json(
    limit: int = 50,
    agent_id: str | None = None,
    action: str | None = None,
    status: str | None = None,
) -> list[dict]:
    """Read activities from JSON files, newest first."""
    _LOG_DIR.mkdir(exist_ok=True)
    items = []
    for filepath in sorted(_LOG_DIR.glob("activity_*.json"), reverse=True)[:7]:
        try:
            data = json.loads(filepath.read_text(encoding="utf-8"))
            items.extend(data)
        except (json.JSONDecodeError, OSError):
            continue

    # Filter
    if agent_id:
        items = [i for i in items if i.get("agent_id") == agent_id]
    if action:
        items = [i for i in items if i.get("action") == action]
    if status:
        items = [i for i in items if i.get("status") == status]

    # Sort newest first
    items.sort(key=lambda x: x.get("started_at", ""), reverse=True)
    return items[:limit]
