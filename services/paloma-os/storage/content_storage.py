"""
PalomaOS - Content Storage.
MongoDB primary, JSON fallback si no hay conexion.
Calendario de contenido, borradores, aprobados y publicados.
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

CONTENT_DATA_DIR = BASE_DIR / "content_data"
CONTENT_DATA_DIR.mkdir(parents=True, exist_ok=True)

DRAFTS_FILE = CONTENT_DATA_DIR / "drafts.json"
CALENDAR_FILE = CONTENT_DATA_DIR / "calendar.json"
APPROVED_DIR = CONTENT_DATA_DIR / "approved"
PUBLISHED_DIR = CONTENT_DATA_DIR / "published"

APPROVED_DIR.mkdir(parents=True, exist_ok=True)
PUBLISHED_DIR.mkdir(parents=True, exist_ok=True)

VALID_PLATFORMS = ("x", "instagram", "tiktok", "youtube", "linkedin", "facebook")
VALID_POST_TYPES = ("post", "story", "reel", "thread", "short", "carousel", "live")


def _load_json(path: Path) -> list:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_json(path: Path, data: list):
    """Escritura atomica: temp file + fsync + rename."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(path))
        os.chmod(str(path), 0o644)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---- Drafts ----

def create_draft(
    platform: str,
    content: str,
    media_suggestions: str = "",
    scheduled_time: str = "",
    hashtags: str = "",
    post_type: str = "post",
) -> dict:
    """Crea un borrador. MongoDB primary, JSON fallback."""
    now = _now_iso()
    draft = {
        "id": str(uuid.uuid4())[:8],
        "platform": platform,
        "content": content,
        "media_suggestions": media_suggestions,
        "hashtags": hashtags,
        "post_type": post_type if post_type in VALID_POST_TYPES else "post",
        "scheduled_time": scheduled_time,
        "status": "draft",
        "created_at": now,
        "updated_at": now,
    }

    # JSON siempre
    drafts = _load_json(DRAFTS_FILE)
    drafts.append(draft)
    _save_json(DRAFTS_FILE, drafts)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["content_drafts"].insert_one({**draft, "_id": draft["id"]})
        )

    return draft


async def create_draft_async(
    platform: str,
    content: str,
    media_suggestions: str = "",
    scheduled_time: str = "",
    hashtags: str = "",
    post_type: str = "post",
) -> dict:
    """Async version. MongoDB primary, JSON fallback."""
    now = _now_iso()
    draft = {
        "id": str(uuid.uuid4())[:8],
        "platform": platform,
        "content": content,
        "media_suggestions": media_suggestions,
        "hashtags": hashtags,
        "post_type": post_type if post_type in VALID_POST_TYPES else "post",
        "scheduled_time": scheduled_time,
        "status": "draft",
        "created_at": now,
        "updated_at": now,
    }

    db = get_db()
    if db is not None:
        try:
            await db["content_drafts"].insert_one({**draft, "_id": draft["id"]})
            return draft
        except Exception:
            pass

    drafts = _load_json(DRAFTS_FILE)
    drafts.append(draft)
    _save_json(DRAFTS_FILE, drafts)
    return draft


def get_drafts(
    platform: str | None = None, date: str | None = None, limit: int = 50
) -> list[dict]:
    """Obtiene drafts. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_drafts_mongo(platform, date, limit))
        except Exception:
            pass

    return _get_drafts_json(platform, date, limit)


async def get_drafts_async(
    platform: str | None = None, date: str | None = None, limit: int = 50
) -> list[dict]:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_drafts_mongo(platform, date, limit)
        except Exception:
            pass
    return _get_drafts_json(platform, date, limit)


async def _get_drafts_mongo(platform, date, limit) -> list[dict]:
    db = get_db()
    query: dict = {}
    if platform:
        query["platform"] = platform
    if date:
        query["created_at"] = {"$regex": f"^{date}"}
    cursor = db["content_drafts"].find(
        query, {"_id": 0}
    ).sort("created_at", -1).limit(limit)
    return await cursor.to_list(length=limit)


def _get_drafts_json(platform, date, limit) -> list[dict]:
    import heapq
    drafts = _load_json(DRAFTS_FILE)
    if not drafts:
        return []

    def matches(d: dict) -> bool:
        if platform and d.get("platform") != platform:
            return False
        if date and not d.get("created_at", "").startswith(date):
            return False
        return True

    filtered = (d for d in drafts if matches(d))
    return heapq.nlargest(limit, filtered, key=lambda x: x.get("created_at", ""))


# ---- Calendar ----

def get_content_calendar(date: str | None = None) -> dict:
    """Calendario de contenido. MongoDB primary, JSON fallback."""
    today = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_content_calendar_mongo(today))
        except Exception:
            pass

    # JSON fallback
    drafts = _load_json(DRAFTS_FILE)
    platforms: dict[str, list] = {p: [] for p in VALID_PLATFORMS}
    for d in drafts:
        scheduled = d.get("scheduled_time", "")
        created = d.get("created_at", "")
        if scheduled.startswith(today) or created.startswith(today):
            plat = d.get("platform", "")
            if plat in platforms:
                platforms[plat].append(d)
    return {"date": today, "platforms": platforms}


async def get_content_calendar_async(date: str | None = None) -> dict:
    """Async version. MongoDB primary, JSON fallback."""
    today = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    db = get_db()
    if db is not None:
        try:
            return await _get_content_calendar_mongo(today)
        except Exception:
            pass

    return get_content_calendar(date)


async def _get_content_calendar_mongo(today: str) -> dict:
    db = get_db()
    cursor = db["content_drafts"].find(
        {"$or": [
            {"scheduled_time": {"$regex": f"^{today}"}},
            {"created_at": {"$regex": f"^{today}"}},
        ]},
        {"_id": 0},
    )
    drafts = await cursor.to_list(length=500)
    platforms: dict[str, list] = {p: [] for p in VALID_PLATFORMS}
    for d in drafts:
        plat = d.get("platform", "")
        if plat in platforms:
            platforms[plat].append(d)
    return {"date": today, "platforms": platforms}


# ---- Approve / Reject / Publish ----

def _find_and_update_draft(draft_id: str, updates: dict) -> dict | None:
    """Update draft in MongoDB or JSON. Returns updated doc."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                from pymongo import ReturnDocument
                result = asyncio.run(
                    db["content_drafts"].find_one_and_update(
                        {"id": draft_id},
                        {"$set": {**updates, "updated_at": _now_iso()}},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                )
                return result
        except Exception:
            pass

    # JSON fallback
    drafts = _load_json(DRAFTS_FILE)
    for d in drafts:
        if d.get("id") == draft_id:
            d.update(updates)
            d["updated_at"] = _now_iso()
            _save_json(DRAFTS_FILE, drafts)
            return d
    return None


async def _find_and_update_draft_async(draft_id: str, updates: dict) -> dict | None:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            from pymongo import ReturnDocument
            result = await db["content_drafts"].find_one_and_update(
                {"id": draft_id},
                {"$set": {**updates, "updated_at": _now_iso()}},
                return_document=ReturnDocument.AFTER,
                projection={"_id": 0},
            )
            return result
        except Exception:
            pass

    # JSON fallback
    drafts = _load_json(DRAFTS_FILE)
    for d in drafts:
        if d.get("id") == draft_id:
            d.update(updates)
            d["updated_at"] = _now_iso()
            _save_json(DRAFTS_FILE, drafts)
            return d
    return None


def approve_draft(draft_id: str) -> dict | None:
    result = _find_and_update_draft(draft_id, {
        "status": "approved",
        "approved_at": _now_iso(),
    })
    return result


async def approve_draft_async(draft_id: str) -> dict | None:
    return await _find_and_update_draft_async(draft_id, {
        "status": "approved",
        "approved_at": _now_iso(),
    })


def reject_draft(draft_id: str, reason: str = "") -> dict | None:
    updates = {
        "status": "rejected",
        "rejected_at": _now_iso(),
    }
    if reason:
        updates["rejection_reason"] = reason
    return _find_and_update_draft(draft_id, updates)


async def reject_draft_async(draft_id: str, reason: str = "") -> dict | None:
    updates = {
        "status": "rejected",
        "rejected_at": _now_iso(),
    }
    if reason:
        updates["rejection_reason"] = reason
    return await _find_and_update_draft_async(draft_id, updates)


def mark_published(draft_id: str) -> dict | None:
    """Marca como publicado. Solo drafts aprobados o en draft."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_mark_published_mongo(draft_id))
        except Exception:
            pass

    # JSON fallback
    drafts = _load_json(DRAFTS_FILE)
    target = None
    for d in drafts:
        if d.get("id") == draft_id:
            target = d
            break
    if not target or target.get("status") not in ("approved", "draft"):
        return None
    return _find_and_update_draft(draft_id, {
        "status": "published",
        "published_at": _now_iso(),
    })


async def mark_published_async(draft_id: str) -> dict | None:
    """Async version."""
    db = get_db()
    if db is not None:
        try:
            return await _mark_published_mongo(draft_id)
        except Exception:
            pass

    return mark_published(draft_id)


async def _mark_published_mongo(draft_id: str) -> dict | None:
    db = get_db()
    from pymongo import ReturnDocument
    result = await db["content_drafts"].find_one_and_update(
        {"id": draft_id, "status": {"$in": ["approved", "draft"]}},
        {"$set": {"status": "published", "published_at": _now_iso(), "updated_at": _now_iso()}},
        return_document=ReturnDocument.AFTER,
        projection={"_id": 0},
    )
    return result


# ---- Stats ----

def get_content_stats(days: int = 7) -> dict:
    """Estadisticas de contenido. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_content_stats_mongo(days))
        except Exception:
            pass

    return _get_content_stats_json(days)


async def get_content_stats_async(days: int = 7) -> dict:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_content_stats_mongo(days)
        except Exception:
            pass
    return _get_content_stats_json(days)


async def _get_content_stats_mongo(days: int) -> dict:
    db = get_db()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    pipeline = [
        {"$match": {"created_at": {"$gte": cutoff}}},
        {"$group": {
            "_id": {"status": "$status", "platform": "$platform"},
            "count": {"$sum": 1},
        }},
    ]
    results = await db["content_drafts"].aggregate(pipeline).to_list(length=200)

    STATUSES = ("draft", "approved", "rejected", "published")
    totals = {s: 0 for s in STATUSES}
    by_platform: dict[str, dict[str, int]] = {
        p: {"total": 0, **{s: 0 for s in STATUSES}} for p in VALID_PLATFORMS
    }
    total_recent = 0

    for r in results:
        status = r["_id"].get("status", "")
        platform = r["_id"].get("platform", "")
        count = r["count"]
        total_recent += count
        if status in totals:
            totals[status] += count
        if platform in by_platform:
            by_platform[platform]["total"] += count
            if status in totals:
                by_platform[platform][status] += count

    return {
        "periodo_dias": days,
        "total_drafts": total_recent,
        **totals,
        "by_platform": by_platform,
    }


def _get_content_stats_json(days: int) -> dict:
    drafts = _load_json(DRAFTS_FILE)
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    STATUSES = ("draft", "approved", "rejected", "published")
    totals = {s: 0 for s in STATUSES}
    by_platform: dict[str, dict[str, int]] = {
        p: {"total": 0, **{s: 0 for s in STATUSES}} for p in VALID_PLATFORMS
    }
    total_recent = 0

    for d in drafts:
        if d.get("created_at", "") < cutoff:
            continue
        total_recent += 1
        status = d.get("status", "")
        if status in totals:
            totals[status] += 1
        plat = d.get("platform", "")
        if plat in by_platform:
            by_platform[plat]["total"] += 1
            if status in totals:
                by_platform[plat][status] += 1

    return {
        "periodo_dias": days,
        "total_drafts": total_recent,
        **totals,
        "by_platform": by_platform,
    }
