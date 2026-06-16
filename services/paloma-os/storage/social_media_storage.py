"""
PalomaOS - Storage para datos de redes sociales.
MongoDB primary, JSON fallback si no hay conexion.
Almacena comentarios, sentimiento, respuestas pendientes/aprobadas/rechazadas y settings.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import SOCIAL_MEDIA_DATA_DIR, SOCIAL_MEDIA_HUMAN_APPROVAL
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget
from core.ttl_cache import async_ttl_cache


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
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return []
    return []


def _load_json_dict(filepath: Path) -> dict:
    if filepath.exists():
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return {}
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
        os.chmod(str(filepath), 0o644)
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


# ---- Settings (MongoDB primary, JSON fallback) ----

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
    global _settings_cache, _settings_mtime

    # Return cache if valid
    if _settings_cache is not None:
        # Try checking mtime for JSON freshness
        filepath = _settings_path()
        try:
            current_mtime = filepath.stat().st_mtime
            if current_mtime == _settings_mtime:
                return _settings_cache
        except OSError:
            return _settings_cache

    # Try MongoDB first
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                async def _get():
                    doc = await db["social_media_settings"].find_one(
                        {"_id": "settings"}, {"_id": 0}
                    )
                    return doc
                doc = asyncio.run(_get())
                if doc:
                    for k, v in _DEFAULT_SETTINGS.items():
                        if k not in doc:
                            doc[k] = v
                    _settings_cache = doc
                    return _settings_cache
        except Exception:
            pass

    # JSON fallback
    filepath = _settings_path()
    if not filepath.exists():
        _save_json(filepath, _DEFAULT_SETTINGS)
        _settings_cache = dict(_DEFAULT_SETTINGS)
        return _settings_cache

    _settings_cache = _load_json_dict(filepath)
    try:
        _settings_mtime = filepath.stat().st_mtime
    except OSError:
        pass
    for k, v in _DEFAULT_SETTINGS.items():
        if k not in _settings_cache:
            _settings_cache[k] = v
    return _settings_cache


def update_settings(updates: dict) -> dict:
    global _settings_cache, _settings_mtime
    settings = get_settings()
    settings.update(updates)

    # JSON siempre
    filepath = _settings_path()
    _save_json(filepath, settings)
    _settings_cache = settings
    try:
        _settings_mtime = filepath.stat().st_mtime
    except OSError:
        pass

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["social_media_settings"].update_one(
                {"_id": "settings"}, {"$set": settings}, upsert=True,
            )
        )

    return settings


def is_human_approval_enabled() -> bool:
    return get_settings().get("human_approval_enabled", True)


# ---- Comments (sync interface — callers are mixed sync/async) ----

def save_comment(comment: dict):
    """Guarda un comentario. JSON siempre + MongoDB best-effort."""
    if "id" not in comment:
        comment["id"] = str(uuid.uuid4())[:12]
    if "collected_at" not in comment:
        comment["collected_at"] = _now_iso()
    comment["_date"] = _today_str()

    # JSON siempre
    directory = _ensure_dir("comments")
    filepath = directory / f"{_today_str()}.json"
    _append_json(filepath, comment)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["social_comments"].update_one(
                {"id": comment["id"]}, {"$set": comment}, upsert=True,
            )
        )


async def save_comment_async(comment: dict):
    """Guarda un comentario individual. MongoDB primary, JSON fallback."""
    if "id" not in comment:
        comment["id"] = str(uuid.uuid4())[:12]
    if "collected_at" not in comment:
        comment["collected_at"] = _now_iso()
    comment["_date"] = _today_str()

    db = get_db()
    if db is not None:
        try:
            await db["social_comments"].update_one(
                {"id": comment["id"]},
                {"$set": comment},
                upsert=True,
            )
            return
        except Exception:
            pass  # Fall through to JSON

    # JSON fallback
    directory = _ensure_dir("comments")
    filepath = directory / f"{_today_str()}.json"
    _append_json(filepath, comment)


async def save_comments_batch(comments: list[dict]):
    """Guarda batch de comentarios. MongoDB primary, JSON fallback."""
    if not comments:
        return
    for c in comments:
        if "id" not in c:
            c["id"] = str(uuid.uuid4())[:12]
        if "collected_at" not in c:
            c["collected_at"] = _now_iso()
        c["_date"] = _today_str()

    db = get_db()
    if db is not None:
        try:
            await db["social_comments"].insert_many(comments, ordered=False)
            return
        except Exception:
            pass  # Fall through to JSON

    # JSON fallback
    directory = _ensure_dir("comments")
    filepath = directory / f"{_today_str()}.json"
    existing = _load_json(filepath)
    existing.extend(comments)
    _save_json(filepath, existing)


def get_comments(
    days: int = 7,
    platform: str = "all",
    sentiment: str = "all",
    source_type: str = "all",
    news_source: str = "all",
    candidate: str = "all",
    limit: int = 50,
) -> list[dict]:
    """Obtiene comentarios filtrados. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                return asyncio.run(
                    get_comments_async(days=days, platform=platform,
                                       sentiment=sentiment, source_type=source_type,
                                       news_source=news_source, candidate=candidate,
                                       limit=limit)
                )
        except Exception:
            pass
    return _get_comments_json(days, platform, sentiment, source_type,
                              news_source, candidate, limit)


async def get_comments_async(
    days: int = 1,
    hours: int = 0,
    platform: str = "all",
    sentiment: str = "all",
    source_type: str = "all",
    news_source: str = "all",
    candidate: str = "all",
    limit: int = 50,
    sort_by: str = "recent",
    emotion: str = "all",
    offset: int = 0,
) -> list[dict]:
    """Obtiene comentarios filtrados. MongoDB primary, JSON fallback.
    sort_by: 'recent' (timestamp DESC) or 'relevance' (relevance_score DESC).
    hours: si > 0, usa horas en vez de dias para el cutoff.
    limit: 0 = sin límite (devuelve todo lo que matchea). Para paginación usar offset.
    """
    db = get_db()
    if db is not None:
        try:
            time_delta = timedelta(hours=hours) if hours > 0 else timedelta(days=days)
            cutoff = (datetime.now(timezone.utc) - time_delta).isoformat()
            query: dict = {"collected_at": {"$gte": cutoff}}
            if platform != "all":
                query["platform"] = platform
            if sentiment != "all":
                query["sentiment"] = sentiment
            if source_type != "all":
                query["source_type"] = source_type
            if news_source != "all":
                query["news_source"] = news_source
            if candidate and candidate != "all":
                query["entities"] = candidate

            sort_field = "relevance_score" if sort_by == "relevance" else "timestamp"
            cursor = db["social_comments"].find(
                query, {"_id": 0}
            ).sort(sort_field, -1)
            if offset > 0:
                cursor = cursor.skip(offset)
            if limit > 0:
                cursor = cursor.limit(limit)
                return await cursor.to_list(length=limit)
            # limit=0 → todo. Límite superior de seguridad 100k para no OOM
            return await cursor.to_list(length=100000)
        except Exception:
            pass  # Fall through to JSON

    fallback_limit = limit if limit > 0 else 10000
    results = _get_comments_json(days, platform, sentiment, source_type,
                                 news_source, candidate, fallback_limit * 5)
    if sort_by == "relevance":
        results.sort(key=lambda c: c.get("relevance_score", 0), reverse=True)
    return results[:fallback_limit] if limit > 0 else results


@async_ttl_cache(ttl=90.0)
async def get_stats_by_candidate_async(days: int = 7) -> list[dict]:
    """Stats agregados por candidato para la tabla comparativa del dashboard.
    Una sola query con $facet / $group por entity. Devuelve array con
    {candidate_id, total, positive, negative, neutral, crisis, reach_total,
     engagement_total, top_platform, pos_pct, neg_pct}."""
    from datetime import datetime, timezone, timedelta
    db = get_db()
    if db is None:
        return []

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    col = db["social_comments"]

    pipeline = [
        {"$match": {"collected_at": {"$gte": cutoff}, "entities": {"$ne": None, "$not": {"$size": 0}}}},
        {"$unwind": "$entities"},
        {"$group": {
            "_id": "$entities",
            "total":        {"$sum": 1},
            "positive":     {"$sum": {"$cond": [{"$eq": ["$sentiment", "positive"]}, 1, 0]}},
            "negative":     {"$sum": {"$cond": [{"$eq": ["$sentiment", "negative"]}, 1, 0]}},
            "neutral":      {"$sum": {"$cond": [{"$eq": ["$sentiment", "neutral"]}, 1, 0]}},
            "crisis":       {"$sum": {"$cond": [{"$eq": ["$is_crisis", True]}, 1, 0]}},
            "reach_total":  {"$sum": {"$ifNull": ["$reach_estimate", 0]}},
            "engagement_total": {"$sum": {"$ifNull": ["$engagement_score", 0]}},
            "platforms":    {"$push": "$platform"},
        }},
        {"$sort": {"total": -1}},
        {"$limit": 50},
    ]
    try:
        rows = await col.aggregate(pipeline).to_list(length=50)
    except Exception as e:
        return []

    result = []
    for r in rows:
        cand_id = r["_id"]
        plats = r.get("platforms", []) or []
        top_platform = max(set(plats), key=plats.count) if plats else ""
        total = r.get("total", 0)
        pos = r.get("positive", 0)
        neg = r.get("negative", 0)
        neu = r.get("neutral", 0)
        result.append({
            "candidate_id": cand_id,
            "total": total,
            "positive": pos,
            "negative": neg,
            "neutral": neu,
            "pos_pct": round(pos / total * 100, 1) if total else 0,
            "neg_pct": round(neg / total * 100, 1) if total else 0,
            "neu_pct": round(neu / total * 100, 1) if total else 0,
            "crisis": r.get("crisis", 0),
            "reach_total": int(r.get("reach_total", 0) or 0),
            "engagement_total": int(r.get("engagement_total", 0) or 0),
            "top_platform": top_platform,
            "platform_diversity": len(set(plats)),
        })
    return result


@async_ttl_cache(ttl=90.0)
async def get_comments_stats_async(
    days: int = 1,
    hours: int = 0,
    platform: str = "all",
    source_type: str = "all",
    news_source: str = "all",
    candidate: str = "all",
) -> dict:
    """Estadísticas agregadas de comments en la ventana. Usa count_documents +
    aggregate — NUNCA carga documentos. Devuelve totals reales del universo."""
    from datetime import datetime, timezone, timedelta
    db = get_db()
    time_delta = timedelta(hours=hours) if hours > 0 else timedelta(days=days)
    cutoff = (datetime.now(timezone.utc) - time_delta).isoformat()

    if db is None:
        # Fallback: contar en JSON
        items = _get_comments_json(days, platform, "all", source_type,
                                   news_source, candidate, 100000)
        pos = sum(1 for c in items if c.get("sentiment") == "positive")
        neg = sum(1 for c in items if c.get("sentiment") == "negative")
        neu = sum(1 for c in items if c.get("sentiment") == "neutral")
        return {
            "total": len(items),
            "positive": pos, "negative": neg, "neutral": neu,
            "crisis": sum(1 for c in items if c.get("is_crisis")),
            "by_platform": {},
            "by_source_type": {},
            "source": "json_fallback",
        }

    base_match: dict = {"collected_at": {"$gte": cutoff}}
    if platform != "all":
        base_match["platform"] = platform
    if source_type != "all":
        base_match["source_type"] = source_type
    if news_source != "all":
        base_match["news_source"] = news_source
    if candidate and candidate != "all":
        base_match["entities"] = candidate

    col = db["social_comments"]
    total = await col.count_documents(base_match)

    # Agregar por sentiment, platform, source_type en una sola pipeline
    pipeline = [
        {"$match": base_match},
        {"$facet": {
            "by_sentiment": [
                {"$group": {"_id": "$sentiment", "n": {"$sum": 1}}}
            ],
            "by_platform": [
                {"$group": {"_id": "$platform", "n": {"$sum": 1}}}
            ],
            "by_source_type": [
                {"$group": {"_id": "$source_type", "n": {"$sum": 1}}}
            ],
            "crisis": [
                {"$match": {"is_crisis": True}},
                {"$count": "n"}
            ],
        }},
    ]
    result = await col.aggregate(pipeline).to_list(length=1)
    facets = result[0] if result else {}

    sentiment_map = {d["_id"]: d["n"] for d in facets.get("by_sentiment", []) if d["_id"]}
    platform_map = {d["_id"]: d["n"] for d in facets.get("by_platform", []) if d["_id"]}
    source_type_map = {d["_id"]: d["n"] for d in facets.get("by_source_type", []) if d["_id"]}
    crisis_count = facets.get("crisis", [{}])[0].get("n", 0) if facets.get("crisis") else 0

    return {
        "total": total,
        "positive": sentiment_map.get("positive", 0),
        "negative": sentiment_map.get("negative", 0),
        "neutral": sentiment_map.get("neutral", 0),
        "crisis": crisis_count,
        "by_platform": platform_map,
        "by_source_type": source_type_map,
        "window": {"days": days, "hours": hours, "cutoff": cutoff},
        "candidate": candidate,
        "source": "mongo",
    }


def _get_comments_json(days, platform, sentiment, source_type,
                        news_source, candidate, limit) -> list[dict]:
    directory = _ensure_dir("comments")
    all_comments: list[dict] = []
    today = datetime.now(timezone.utc).date()

    check_platform = platform != "all"
    check_sentiment = sentiment != "all"
    check_source = source_type != "all"
    check_news = news_source != "all"
    check_candidate = candidate != "all" and bool(candidate)

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        for c in _load_json(filepath):
            if check_platform and c.get("platform") != platform:
                continue
            if check_sentiment and c.get("sentiment") != sentiment:
                continue
            if check_source and c.get("source_type", "social") != source_type:
                continue
            if check_news and c.get("news_source") != news_source:
                continue
            if check_candidate and candidate not in c.get("entities", []):
                continue
            all_comments.append(c)

    all_comments.sort(key=lambda c: (c.get("relevance_score", 0), c.get("timestamp", "")), reverse=True)
    return all_comments[:limit]


# ---- Sentiment History ----

def save_sentiment_aggregate(stats: dict):
    """Guarda un agregado de sentimiento diario. JSON siempre + MongoDB best-effort."""
    stats["date"] = _today_str()
    stats["updated_at"] = _now_iso()

    # JSON siempre
    directory = _ensure_dir("sentiment")
    filepath = directory / f"{_today_str()}.json"
    _save_json(filepath, stats)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["social_sentiment"].update_one(
                {"date": stats["date"]}, {"$set": stats}, upsert=True,
            )
        )


async def save_sentiment_aggregate_async(stats: dict):
    """Guarda sentimiento diario. MongoDB primary, JSON fallback."""
    stats["date"] = _today_str()
    stats["updated_at"] = _now_iso()

    db = get_db()
    if db is not None:
        try:
            await db["social_sentiment"].update_one(
                {"date": stats["date"]},
                {"$set": stats},
                upsert=True,
            )
            return
        except Exception:
            pass

    # JSON fallback
    directory = _ensure_dir("sentiment")
    filepath = directory / f"{_today_str()}.json"
    _save_json(filepath, stats)

    # Guardar snapshot inmutable en historial (nunca se sobreescribe)
    await _save_daily_snapshot(stats)


async def _save_daily_snapshot(stats: dict):
    """Guarda un snapshot diario inmutable con metricas clave para historial a largo plazo.
    Se almacena en coleccion separada (social_metrics_history) y nunca se sobreescribe.
    Permite reconstruir la evolucion del sentimiento, engagement y alcance en el tiempo.
    """
    date_str = stats.get("date", _today_str())
    snapshot = {
        "date": date_str,
        "saved_at": _now_iso(),
        # Metricas generales
        "total": stats.get("total", 0),
        "total_accumulated": stats.get("total_accumulated", 0),
        "positive": stats.get("positive", 0),
        "negative": stats.get("negative", 0),
        "neutral": stats.get("neutral", 0),
        "positive_pct": stats.get("positive_pct", 0),
        "negative_pct": stats.get("negative_pct", 0),
        "neutral_pct": stats.get("neutral_pct", 0),
        # Engagement y alcance
        "total_reach": stats.get("total_reach", 0),
        "total_engagement": stats.get("total_engagement", 0),
        "total_reactions": stats.get("total_reactions", 0),
        # Por candidato
        "by_entity": stats.get("by_entity", {}),
        # Por plataforma
        "by_platform": stats.get("by_platform", {}),
        # Por tipo de fuente
        "by_source_type": stats.get("by_source_type", {}),
        # Por medio de noticias
        "by_news_source": stats.get("by_news_source", {}),
    }

    db = get_db()
    if db is not None:
        try:
            # Upsert por fecha — actualiza el snapshot del dia pero nunca borra dias anteriores
            await db["social_metrics_history"].update_one(
                {"date": date_str},
                {"$set": snapshot},
                upsert=True,
            )
            return
        except Exception:
            pass

    # JSON fallback — archivo inmutable por dia
    directory = _ensure_dir("metrics_history")
    filepath = directory / f"{date_str}.json"
    _save_json(filepath, snapshot)


async def get_metrics_history_async(days: int = 365) -> list[dict]:
    """Obtiene historial de metricas a largo plazo. Hasta 365 dias."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
            cursor = db["social_metrics_history"].find(
                {"date": {"$gte": cutoff}}, {"_id": 0}
            ).sort("date", 1)
            return await cursor.to_list(length=days)
        except Exception:
            pass

    # JSON fallback
    directory = _ensure_dir("metrics_history")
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


def get_sentiment_history(days: int = 30) -> list[dict]:
    """Obtiene historial de sentimiento. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                return asyncio.run(get_sentiment_history_async(days))
        except Exception:
            pass
    return _get_sentiment_json(days)


async def get_sentiment_history_async(days: int = 365) -> list[dict]:
    """Obtiene historial de sentimiento. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
            cursor = db["social_sentiment"].find(
                {"date": {"$gte": cutoff}}, {"_id": 0}
            ).sort("date", 1)
            return await cursor.to_list(length=days)
        except Exception:
            pass

    return _get_sentiment_json(days)


def _get_sentiment_json(days: int) -> list[dict]:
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
    """Guarda una respuesta pendiente. JSON siempre + MongoDB best-effort."""
    response_id = response.get("id", str(uuid.uuid4())[:12])
    response["id"] = response_id
    response["status"] = "pending"
    response["created_at"] = _now_iso()

    # JSON siempre
    directory = _ensure_dir("pending_responses")
    filepath = directory / f"{response_id}.json"
    _save_json(filepath, response)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db["social_responses"].insert_one({**response}))

    return response_id


async def save_pending_response_async(response: dict) -> str:
    """MongoDB primary, JSON fallback."""
    response_id = response.get("id", str(uuid.uuid4())[:12])
    response["id"] = response_id
    response["status"] = "pending"
    response["created_at"] = _now_iso()

    db = get_db()
    if db is not None:
        try:
            await db["social_responses"].insert_one(response)
            return response_id
        except Exception:
            pass

    directory = _ensure_dir("pending_responses")
    filepath = directory / f"{response_id}.json"
    _save_json(filepath, response)
    return response_id


def get_pending_responses() -> list[dict]:
    """Lista respuestas pendientes. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                return asyncio.run(get_pending_responses_async())
        except Exception:
            pass

    # JSON fallback
    directory = _ensure_dir("pending_responses")
    responses = []
    for filepath in sorted(directory.glob("*.json")):
        data = _load_json_dict(filepath)
        if data and data.get("status") == "pending":
            responses.append(data)
    responses.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return responses


async def get_pending_responses_async() -> list[dict]:
    """MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            cursor = db["social_responses"].find(
                {"status": "pending"}, {"_id": 0}
            ).sort("created_at", -1)
            return await cursor.to_list(length=200)
        except Exception:
            pass

    return get_pending_responses()


def approve_response(response_id: str) -> dict | None:
    """Aprueba una respuesta. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                return asyncio.run(approve_response_async(response_id))
        except Exception:
            pass

    # JSON fallback
    pending_dir = _ensure_dir("pending_responses")
    filepath = pending_dir / f"{response_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = "approved"
    data["approved_at"] = _now_iso()

    approved_dir = _ensure_dir("approved_responses")
    approved_file = approved_dir / f"{_today_str()}.json"
    _append_json(approved_file, data)

    filepath.unlink()
    return data


async def approve_response_async(response_id: str) -> dict | None:
    """MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            result = await db["social_responses"].find_one_and_update(
                {"id": response_id, "status": "pending"},
                {"$set": {"status": "approved", "approved_at": _now_iso()}},
                return_document=True,
            )
            if result:
                result.pop("_id", None)
                return result
        except Exception:
            pass

    return approve_response(response_id)


def reject_response(response_id: str, reason: str = "") -> dict | None:
    """Rechaza una respuesta. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                return asyncio.run(reject_response_async(response_id, reason))
        except Exception:
            pass

    # JSON fallback
    pending_dir = _ensure_dir("pending_responses")
    filepath = pending_dir / f"{response_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = "rejected"
    data["rejected_at"] = _now_iso()
    data["rejection_reason"] = reason

    rejected_dir = _ensure_dir("rejected_responses")
    rejected_file = rejected_dir / f"{_today_str()}.json"
    _append_json(rejected_file, data)

    filepath.unlink()
    return data


async def reject_response_async(response_id: str, reason: str = "") -> dict | None:
    """MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            result = await db["social_responses"].find_one_and_update(
                {"id": response_id, "status": "pending"},
                {"$set": {"status": "rejected", "rejected_at": _now_iso(),
                          "rejection_reason": reason}},
                return_document=True,
            )
            if result:
                result.pop("_id", None)
                return result
        except Exception:
            pass

    return reject_response(response_id, reason)


# ---- Response Audit ----

def get_response_audit(days: int = 7) -> list[dict]:
    """Log de respuestas aprobadas/rechazadas. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                return asyncio.run(get_response_audit_async(days))
        except Exception:
            pass

    # JSON fallback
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


async def get_response_audit_async(days: int = 7) -> list[dict]:
    """MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
            cursor = db["social_responses"].find(
                {"status": {"$in": ["approved", "rejected"]},
                 "$or": [{"approved_at": {"$gte": cutoff}},
                         {"rejected_at": {"$gte": cutoff}}]},
                {"_id": 0}
            ).sort("approved_at", -1).limit(200)
            return await cursor.to_list(length=200)
        except Exception:
            pass

    return get_response_audit(days)
