"""
PalomaOS - Persistencia del Monitor Proactivo.
MongoDB primary, JSON fallback. Deduplicacion por hash de contenido.
"""
import json
import hashlib
from datetime import datetime, timezone
from pathlib import Path

from db import get_db
from collections import OrderedDict

MONITOR_DIR = Path(__file__).resolve().parent / "monitor_data"

# In-memory seen hashes - OrderedDict para eviccion LRU O(1)
_seen_hashes: OrderedDict[str, None] = OrderedDict()
_MAX_SEEN = 10_000


def content_hash(title: str, source: str = "") -> str:
    """MD5 del titulo normalizado + fuente para dedup."""
    normalized = f"{title.strip().lower()[:80]}|{source.lower()}"
    return hashlib.md5(normalized.encode()).hexdigest()[:16]


def is_seen(h: str) -> bool:
    return h in _seen_hashes


def mark_seen(h: str) -> None:
    if h in _seen_hashes:
        _seen_hashes.move_to_end(h)
    else:
        _seen_hashes[h] = None
        # Evictar los mas viejos con O(1) por pop
        while len(_seen_hashes) > _MAX_SEEN:
            _seen_hashes.popitem(last=False)


# ---- Items (Tier 1-2 collected & scored items) ----

async def save_items(items: list[dict]) -> int:
    """Guarda items recolectados y scored. Retorna cuantos se insertaron."""
    if not items:
        return 0

    db = get_db()
    if db is not None:
        # Upsert by content_hash to avoid duplicates
        ops = []
        from pymongo import UpdateOne
        for item in items:
            ops.append(UpdateOne(
                {"content_hash": item["content_hash"]},
                {"$setOnInsert": item},
                upsert=True,
            ))
        if ops:
            result = await db["monitor_items"].bulk_write(ops, ordered=False)
            return result.upserted_count
        return 0

    # JSON fallback
    MONITOR_DIR.mkdir(exist_ok=True)
    path = MONITOR_DIR / "items.json"
    existing = []
    if path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            existing = []

    existing_hashes = {it["content_hash"] for it in existing}
    new_items = [it for it in items if it["content_hash"] not in existing_hashes]
    combined = (new_items + existing)[:500]  # keep last 500
    path.write_text(json.dumps(combined, ensure_ascii=False, indent=2), encoding="utf-8")
    return len(new_items)


async def get_pending_items(limit: int = 8) -> list[dict]:
    """Obtiene items no analizados con score mas alto."""
    db = get_db()
    if db is not None:
        cursor = db["monitor_items"].find(
            {"tier3_analyzed": False},
            {"_id": 0},
        ).sort("score", -1).limit(limit)
        return await cursor.to_list(length=limit)

    # JSON fallback
    path = MONITOR_DIR / "items.json"
    if not path.exists():
        return []
    try:
        items = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    pending = [it for it in items if not it.get("tier3_analyzed")]
    pending.sort(key=lambda x: x.get("score", 0), reverse=True)
    return pending[:limit]


async def mark_items_analyzed(content_hashes: list[str]) -> None:
    """Marca items como analizados por Tier 3."""
    db = get_db()
    if db is not None:
        await db["monitor_items"].update_many(
            {"content_hash": {"$in": content_hashes}},
            {"$set": {"tier3_analyzed": True}},
        )
        return

    # JSON fallback
    path = MONITOR_DIR / "items.json"
    if not path.exists():
        return
    try:
        items = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return
    hash_set = set(content_hashes)
    for it in items:
        if it["content_hash"] in hash_set:
            it["tier3_analyzed"] = True
    path.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")


# ---- Digests (Tier 3 LLM results) ----

async def save_digest(digest: dict) -> None:
    """Guarda resultado de analisis LLM."""
    db = get_db()
    if db is not None:
        await db["monitor_digests"].insert_one(digest)
        return

    # JSON fallback
    MONITOR_DIR.mkdir(exist_ok=True)
    path = MONITOR_DIR / "digests.json"
    existing = []
    if path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            existing = []
    existing.insert(0, digest)
    path.write_text(
        json.dumps(existing[:100], ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


# ---- Query helpers ----

async def get_recent_items(limit: int = 50) -> list[dict]:
    """Items recientes con NLP data para dashboard."""
    db = get_db()
    if db is not None:
        cursor = db["monitor_items"].find(
            {}, {"_id": 0},
        ).sort("collected_at", -1).limit(limit)
        return await cursor.to_list(length=limit)

    path = MONITOR_DIR / "items.json"
    if not path.exists():
        return []
    try:
        items = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []
    return items[:limit]


async def get_monitor_stats() -> dict:
    """Estadisticas del monitor para el endpoint /status."""
    db = get_db()
    if db is not None:
        total = await db["monitor_items"].count_documents({})
        pending = await db["monitor_items"].count_documents({"tier3_analyzed": False})
        digests = await db["monitor_digests"].count_documents({})
        return {
            "total_items": total,
            "pending_analysis": pending,
            "total_digests": digests,
        }

    path_items = MONITOR_DIR / "items.json"
    path_digests = MONITOR_DIR / "digests.json"
    items_count = 0
    pending_count = 0
    digests_count = 0

    if path_items.exists():
        try:
            items = json.loads(path_items.read_text(encoding="utf-8"))
            items_count = len(items)
            pending_count = sum(1 for it in items if not it.get("tier3_analyzed"))
        except (json.JSONDecodeError, OSError):
            pass

    if path_digests.exists():
        try:
            digests = json.loads(path_digests.read_text(encoding="utf-8"))
            digests_count = len(digests)
        except (json.JSONDecodeError, OSError):
            pass

    return {
        "total_items": items_count,
        "pending_analysis": pending_count,
        "total_digests": digests_count,
    }
