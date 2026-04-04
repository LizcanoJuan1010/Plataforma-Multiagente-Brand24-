"""
PalomaOS - Storage para datos de WhatsApp.
MongoDB primary, JSON fallback si no hay conexion.
Almacena mensajes de grupo, chatbot, encuestas, audit log y alertas.
"""
import json
import os
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import WHATSAPP_DATA_DIR
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget


# ---- Helpers ----

def _ensure_dir(subdir: str) -> Path:
    path = WHATSAPP_DATA_DIR / subdir
    path.mkdir(parents=True, exist_ok=True)
    return path


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_json(filepath: Path) -> list:
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    return []


def _save_json(filepath: Path, data: list):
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


# ---- Monitored Groups Cache (hot path: every incoming message) ----

_monitored_cache: list | None = None
_monitored_jids: set[str] = set()
_monitored_mtime: float = 0


def _invalidate_monitored_cache():
    global _monitored_cache, _monitored_jids, _monitored_mtime
    _monitored_cache = None
    _monitored_jids.clear()
    _monitored_mtime = 0


def _refresh_monitored_cache() -> list:
    global _monitored_cache, _monitored_jids, _monitored_mtime
    filepath = WHATSAPP_DATA_DIR / "monitored_groups.json"
    if not filepath.exists():
        _monitored_cache = []
        _monitored_jids.clear()
        return []
    try:
        current_mtime = filepath.stat().st_mtime
    except OSError:
        return _monitored_cache or []
    if _monitored_cache is not None and current_mtime == _monitored_mtime:
        return _monitored_cache
    _monitored_cache = _load_json(filepath)
    _monitored_jids = {g["jid"] for g in _monitored_cache if g.get("active", True)}
    _monitored_mtime = current_mtime
    return _monitored_cache


# ---- Chatbot Metadata Cache ----

_chatbot_meta_cache: dict[str, dict] | None = None


def _ensure_chatbot_meta_loaded():
    global _chatbot_meta_cache
    if _chatbot_meta_cache is not None:
        return
    _chatbot_meta_cache = {}
    dir_path = WHATSAPP_DATA_DIR / "chatbot"
    if not dir_path.exists():
        return
    for f in dir_path.glob("*.json"):
        phone = f.stem
        messages = _load_json(f)
        if messages:
            _chatbot_meta_cache[phone] = {
                "phone": phone,
                "last_message": messages[-1],
                "message_count": len(messages),
                "mtime": f.stat().st_mtime,
            }


# ---- Group Messages ----

def save_group_message(group_jid: str, message: dict):
    """Guarda un mensaje de grupo. JSON siempre + MongoDB best-effort."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    entry = {
        "timestamp": _now_iso(),
        "sender": message.get("sender", ""),
        "sender_name": message.get("pushName", ""),
        "content": message.get("body", ""),
        "message_id": message.get("id", ""),
        "type": message.get("messageType", "text"),
    }

    # JSON siempre (garantizado)
    dir_path = _ensure_dir(f"groups/{group_jid}")
    filepath = dir_path / f"{today}.json"
    _append_json(filepath, entry)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        doc = {"group_jid": group_jid, "date": today, **entry}
        mongo_fire_and_forget(db["wa_group_messages"].insert_one(doc))


async def save_group_message_async(group_jid: str, message: dict):
    """Async version. MongoDB primary, JSON fallback."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    entry = {
        "timestamp": _now_iso(),
        "sender": message.get("sender", ""),
        "sender_name": message.get("pushName", ""),
        "content": message.get("body", ""),
        "message_id": message.get("id", ""),
        "type": message.get("messageType", "text"),
    }

    db = get_db()
    if db is not None:
        try:
            doc = {"group_jid": group_jid, "date": today, **entry}
            await db["wa_group_messages"].insert_one(doc)
            return
        except Exception:
            pass

    # JSON fallback
    dir_path = _ensure_dir(f"groups/{group_jid}")
    filepath = dir_path / f"{today}.json"
    _append_json(filepath, entry)


def get_group_messages(group_jid: str, date: str = "") -> list:
    if not date:
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                # Can't block — fall through to JSON
                pass
            else:
                return asyncio.run(_get_group_messages_mongo(group_jid, date))
        except Exception:
            pass

    # JSON fallback
    filepath = WHATSAPP_DATA_DIR / f"groups/{group_jid}/{date}.json"
    return _load_json(filepath)


async def get_group_messages_async(group_jid: str, date: str = "") -> list:
    """Async version. MongoDB primary, JSON fallback."""
    if not date:
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    db = get_db()
    if db is not None:
        try:
            return await _get_group_messages_mongo(group_jid, date)
        except Exception:
            pass

    filepath = WHATSAPP_DATA_DIR / f"groups/{group_jid}/{date}.json"
    return _load_json(filepath)


async def _get_group_messages_mongo(group_jid: str, date: str) -> list:
    db = get_db()
    cursor = db["wa_group_messages"].find(
        {"group_jid": group_jid, "date": date},
        {"_id": 0, "group_jid": 0, "date": 0},
    ).sort("timestamp", 1)
    return await cursor.to_list(length=5000)


def get_group_messages_range(group_jid: str, days: int = 7, limit: int = 0) -> list:
    """Obtiene mensajes de un grupo en los ultimos N dias. Limit=0 retorna todos."""
    messages = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        day_msgs = get_group_messages(group_jid, date)
        messages.extend(day_msgs)
        if limit > 0 and len(messages) >= limit:
            return messages[:limit]
    return messages


async def get_group_messages_range_async(group_jid: str, days: int = 7, limit: int = 0) -> list:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
            query = {"group_jid": group_jid, "date": {"$gte": cutoff}}
            cursor = db["wa_group_messages"].find(
                query, {"_id": 0, "group_jid": 0},
            ).sort("timestamp", -1)
            if limit > 0:
                cursor = cursor.limit(limit)
            return await cursor.to_list(length=limit or 10000)
        except Exception:
            pass

    return get_group_messages_range(group_jid, days, limit)


# ---- Chatbot Conversations ----

def save_chatbot_message(phone: str, message: dict, direction: str = "inbound"):
    """Guarda mensaje de chatbot. JSON siempre + MongoDB best-effort."""
    entry = {
        "timestamp": _now_iso(),
        "direction": direction,
        "content": message.get("body", message.get("content", "")),
        "message_id": message.get("id", ""),
        "agent_id": message.get("agent_id", ""),
        "human_override": message.get("human_override", False),
    }

    # JSON siempre
    dir_path = _ensure_dir("chatbot")
    filepath = dir_path / f"{phone}.json"
    _append_json(filepath, entry, max_entries=200)

    # Update metadata cache
    if _chatbot_meta_cache is not None:
        data = _load_json(filepath)
        _chatbot_meta_cache[phone] = {
            "phone": phone,
            "last_message": data[-1] if data else entry,
            "message_count": len(data),
            "mtime": filepath.stat().st_mtime,
        }

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        doc = {"phone": phone, **entry}
        mongo_fire_and_forget(db["wa_chatbot_messages"].insert_one(doc))


async def save_chatbot_message_async(phone: str, message: dict, direction: str = "inbound"):
    """Async version. MongoDB primary, JSON fallback."""
    entry = {
        "timestamp": _now_iso(),
        "direction": direction,
        "content": message.get("body", message.get("content", "")),
        "message_id": message.get("id", ""),
        "agent_id": message.get("agent_id", ""),
        "human_override": message.get("human_override", False),
    }

    db = get_db()
    if db is not None:
        try:
            doc = {"phone": phone, **entry}
            await db["wa_chatbot_messages"].insert_one(doc)
            return
        except Exception:
            pass

    # JSON fallback
    dir_path = _ensure_dir("chatbot")
    filepath = dir_path / f"{phone}.json"
    _append_json(filepath, entry, max_entries=200)


def get_chatbot_conversation(phone: str) -> list:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_chatbot_conversation_mongo(phone))
        except Exception:
            pass

    filepath = WHATSAPP_DATA_DIR / f"chatbot/{phone}.json"
    return _load_json(filepath)


async def get_chatbot_conversation_async(phone: str) -> list:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_chatbot_conversation_mongo(phone)
        except Exception:
            pass

    filepath = WHATSAPP_DATA_DIR / f"chatbot/{phone}.json"
    return _load_json(filepath)


async def _get_chatbot_conversation_mongo(phone: str) -> list:
    db = get_db()
    cursor = db["wa_chatbot_messages"].find(
        {"phone": phone}, {"_id": 0, "phone": 0},
    ).sort("timestamp", 1).limit(200)
    return await cursor.to_list(length=200)


def get_all_chatbot_conversations() -> dict:
    """Lista todas las conversaciones de chatbot con metadata."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_all_chatbot_conversations_mongo())
        except Exception:
            pass

    # JSON fallback
    _ensure_chatbot_meta_loaded()
    if not _chatbot_meta_cache:
        return {}
    sorted_phones = sorted(
        _chatbot_meta_cache.keys(),
        key=lambda p: _chatbot_meta_cache[p].get("mtime", 0),
        reverse=True,
    )
    return {
        phone: {
            "phone": phone,
            "last_message": _chatbot_meta_cache[phone]["last_message"],
            "message_count": _chatbot_meta_cache[phone]["message_count"],
        }
        for phone in sorted_phones
    }


async def get_all_chatbot_conversations_async() -> dict:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_all_chatbot_conversations_mongo()
        except Exception:
            pass

    return get_all_chatbot_conversations()


async def _get_all_chatbot_conversations_mongo() -> dict:
    db = get_db()
    pipeline = [
        {"$sort": {"timestamp": -1}},
        {"$group": {
            "_id": "$phone",
            "last_message": {"$first": {
                "timestamp": "$timestamp",
                "direction": "$direction",
                "content": "$content",
                "message_id": "$message_id",
                "agent_id": "$agent_id",
                "human_override": "$human_override",
            }},
            "message_count": {"$sum": 1},
        }},
        {"$sort": {"last_message.timestamp": -1}},
    ]
    results = await db["wa_chatbot_messages"].aggregate(pipeline).to_list(length=500)
    return {
        r["_id"]: {
            "phone": r["_id"],
            "last_message": r["last_message"],
            "message_count": r["message_count"],
        }
        for r in results
    }


# ---- Human Override Tracking (persisted to MongoDB) ----

_human_overrides: set[str] = set()
_human_overrides_loaded: bool = False


async def _load_human_overrides():
    """Load human overrides from MongoDB on first access."""
    global _human_overrides, _human_overrides_loaded
    if _human_overrides_loaded:
        return
    db = get_db()
    if db is not None:
        try:
            cursor = db["wa_human_overrides"].find({"active": True}, {"phone": 1})
            docs = await cursor.to_list(length=500)
            _human_overrides = {d["phone"] for d in docs}
        except Exception:
            pass
    _human_overrides_loaded = True


def set_human_override(phone: str, active: bool):
    """Set human override flag. In-memory + MongoDB best-effort."""
    if active:
        _human_overrides.add(phone)
    else:
        _human_overrides.discard(phone)

    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["wa_human_overrides"].update_one(
                {"phone": phone},
                {"$set": {"phone": phone, "active": active, "updated_at": _now_iso()}},
                upsert=True,
            )
        )


async def set_human_override_async(phone: str, active: bool):
    """Async version. Persists to MongoDB."""
    if active:
        _human_overrides.add(phone)
    else:
        _human_overrides.discard(phone)

    db = get_db()
    if db is not None:
        try:
            await db["wa_human_overrides"].update_one(
                {"phone": phone},
                {"$set": {"phone": phone, "active": active, "updated_at": _now_iso()}},
                upsert=True,
            )
        except Exception:
            pass


def is_human_override(phone: str) -> bool:
    return phone in _human_overrides


# ---- Polls ----

def save_poll_result(poll_id: str, voter: str, selected_options: list[str]):
    """Guarda resultado de encuesta. JSON siempre + MongoDB best-effort."""
    # JSON siempre
    dir_path = _ensure_dir("polls")
    filepath = dir_path / f"{poll_id}.json"
    data = _load_json(filepath)
    existing = next((v for v in data if v["voter"] == voter), None)
    if existing:
        existing["selected"] = selected_options
        existing["updated_at"] = _now_iso()
    else:
        data.append({
            "voter": voter,
            "selected": selected_options,
            "voted_at": _now_iso(),
        })
    _save_json(filepath, data)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["wa_poll_votes"].update_one(
                {"poll_id": poll_id, "voter": voter},
                {"$set": {"selected": selected_options, "updated_at": _now_iso(), "voted_at": _now_iso()}},
                upsert=True,
            )
        )


def create_poll_record(poll_id: str, question: str, options: list[str],
                       recipients: list[str], created_by: str):
    """Crea registro de encuesta. JSON siempre + MongoDB best-effort."""
    meta = {
        "poll_id": poll_id,
        "question": question,
        "options": options,
        "recipients": recipients,
        "created_by": created_by,
        "created_at": _now_iso(),
        "status": "active",
    }

    # JSON siempre
    dir_path = _ensure_dir("polls")
    filepath = dir_path / f"{poll_id}_meta.json"
    _save_json(filepath, [meta])

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["wa_polls"].update_one({"poll_id": poll_id}, {"$set": meta}, upsert=True)
        )


def get_poll_results(poll_id: str) -> dict:
    """Obtiene resultados de encuesta. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_poll_results_mongo(poll_id))
        except Exception:
            pass

    # JSON fallback
    meta_path = WHATSAPP_DATA_DIR / f"polls/{poll_id}_meta.json"
    votes_path = WHATSAPP_DATA_DIR / f"polls/{poll_id}.json"
    meta = _load_json(meta_path)
    votes = _load_json(votes_path)
    meta_info = meta[0] if meta else {}
    option_counts: dict[str, int] = {}
    for option in meta_info.get("options", []):
        option_counts[option] = 0
    for vote in votes:
        for sel in vote.get("selected", []):
            option_counts[sel] = option_counts.get(sel, 0) + 1
    return {
        "meta": meta_info,
        "votes": votes,
        "total_votes": len(votes),
        "total_recipients": len(meta_info.get("recipients", [])),
        "results": option_counts,
    }


async def get_poll_results_async(poll_id: str) -> dict:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_poll_results_mongo(poll_id)
        except Exception:
            pass
    return get_poll_results(poll_id)


async def _get_poll_results_mongo(poll_id: str) -> dict:
    db = get_db()
    meta_doc = await db["wa_polls"].find_one({"poll_id": poll_id}, {"_id": 0})
    meta_info = meta_doc or {}
    cursor = db["wa_poll_votes"].find({"poll_id": poll_id}, {"_id": 0})
    votes = await cursor.to_list(length=5000)
    option_counts: dict[str, int] = {}
    for option in meta_info.get("options", []):
        option_counts[option] = 0
    for vote in votes:
        for sel in vote.get("selected", []):
            option_counts[sel] = option_counts.get(sel, 0) + 1
    return {
        "meta": meta_info,
        "votes": votes,
        "total_votes": len(votes),
        "total_recipients": len(meta_info.get("recipients", [])),
        "results": option_counts,
    }


def get_active_polls() -> list:
    """Lista encuestas activas. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_active_polls_mongo())
        except Exception:
            pass

    # JSON fallback
    dir_path = WHATSAPP_DATA_DIR / "polls"
    if not dir_path.exists():
        return []
    polls = []
    for f in dir_path.glob("*_meta.json"):
        meta = _load_json(f)
        if meta:
            poll_id = meta[0].get("poll_id", "")
            votes_path = dir_path / f"{poll_id}.json"
            vote_count = len(_load_json(votes_path)) if votes_path.exists() else 0
            polls.append({**meta[0], "vote_count": vote_count})
    polls.sort(key=lambda p: p.get("created_at", ""), reverse=True)
    return polls


async def get_active_polls_async() -> list:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_active_polls_mongo()
        except Exception:
            pass
    return get_active_polls()


async def _get_active_polls_mongo() -> list:
    db = get_db()
    cursor = db["wa_polls"].find({}, {"_id": 0}).sort("created_at", -1)
    polls = await cursor.to_list(length=200)
    for poll in polls:
        poll_id = poll.get("poll_id", "")
        vote_count = await db["wa_poll_votes"].count_documents({"poll_id": poll_id})
        poll["vote_count"] = vote_count
    return polls


# ---- Audit Log ----

def save_audit_entry(user_id: str, instance: str, recipient: str,
                     message_type: str, message_content: str,
                     compliance_verdict: str, compliance_reason: str,
                     feature: str):
    """Guarda entrada de audit. JSON siempre + MongoDB best-effort."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    entry = {
        "timestamp": _now_iso(),
        "date": today,
        "user_id": user_id,
        "instance": instance,
        "recipient": recipient,
        "message_type": message_type,
        "message_content": message_content,
        "compliance_verdict": compliance_verdict,
        "compliance_reason": compliance_reason,
        "feature": feature,
    }

    # JSON siempre
    dir_path = _ensure_dir("audit")
    filepath = dir_path / f"{today}.json"
    _append_json(filepath, entry)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db["wa_audit"].insert_one({**entry}))


async def save_audit_entry_async(user_id: str, instance: str, recipient: str,
                                  message_type: str, message_content: str,
                                  compliance_verdict: str, compliance_reason: str,
                                  feature: str):
    """Async version. MongoDB primary, JSON fallback."""
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    entry = {
        "timestamp": _now_iso(),
        "date": today,
        "user_id": user_id,
        "instance": instance,
        "recipient": recipient,
        "message_type": message_type,
        "message_content": message_content,
        "compliance_verdict": compliance_verdict,
        "compliance_reason": compliance_reason,
        "feature": feature,
    }

    db = get_db()
    if db is not None:
        try:
            await db["wa_audit"].insert_one(entry)
            return
        except Exception:
            pass

    dir_path = _ensure_dir("audit")
    filepath = dir_path / f"{today}.json"
    _append_json(filepath, entry)


def get_audit_log(days: int = 7) -> list:
    """Obtiene audit log. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_audit_log_mongo(days))
        except Exception:
            pass

    # JSON fallback
    dir_path = WHATSAPP_DATA_DIR / "audit"
    if not dir_path.exists():
        return []
    entries = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        filepath = dir_path / f"{date}.json"
        entries.extend(_load_json(filepath))
    return sorted(entries, key=lambda e: e.get("timestamp", ""), reverse=True)


async def get_audit_log_async(days: int = 7) -> list:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_audit_log_mongo(days)
        except Exception:
            pass
    return get_audit_log(days)


async def _get_audit_log_mongo(days: int) -> list:
    db = get_db()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    cursor = db["wa_audit"].find(
        {"timestamp": {"$gte": cutoff}}, {"_id": 0},
    ).sort("timestamp", -1).limit(500)
    return await cursor.to_list(length=500)


# ---- Crisis Alerts ----

def save_alert(severity: int, source_group: str, trigger_message: str,
               ai_analysis: str, suggested_response: str):
    """Guarda alerta de crisis. JSON siempre + MongoDB best-effort."""
    entry = {
        "timestamp": _now_iso(),
        "severity": severity,
        "source_group": source_group,
        "trigger_message": trigger_message,
        "ai_analysis": ai_analysis,
        "suggested_response": suggested_response,
        "status": "new",
    }

    # JSON siempre
    dir_path = _ensure_dir("alerts")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filepath = dir_path / f"{today}.json"
    _append_json(filepath, entry)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db["wa_crisis_alerts"].insert_one({**entry}))

    # Dispatch to Telegram via centralized queue (sync-safe)
    from features.alert_dispatcher import enqueue_alert
    severity_map = {1: "info", 2: "info", 3: "warning", 4: "critical", 5: "critical"}
    enqueue_alert({
        "title": f"Crisis WhatsApp — {source_group}",
        "message": f"{trigger_message[:300]}\n\nAnalisis: {ai_analysis[:200]}",
        "severity": severity_map.get(severity, "warning"),
        "category": "crisis",
        "timestamp": entry["timestamp"],
    })


def get_alerts(days: int = 3) -> list:
    """Obtiene alertas de crisis. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_crisis_alerts_mongo(days))
        except Exception:
            pass

    # JSON fallback
    dir_path = WHATSAPP_DATA_DIR / "alerts"
    if not dir_path.exists():
        return []
    alerts = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        filepath = dir_path / f"{date}.json"
        alerts.extend(_load_json(filepath))
    return sorted(alerts, key=lambda a: a.get("timestamp", ""), reverse=True)


async def get_alerts_async(days: int = 3) -> list:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_crisis_alerts_mongo(days)
        except Exception:
            pass
    return get_alerts(days)


async def _get_crisis_alerts_mongo(days: int) -> list:
    db = get_db()
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    cursor = db["wa_crisis_alerts"].find(
        {"timestamp": {"$gte": cutoff}}, {"_id": 0},
    ).sort("timestamp", -1)
    return await cursor.to_list(length=500)


# ---- Monitored Groups Registry ----

def save_monitored_group(group_jid: str, name: str, instance: str):
    """Guarda grupo monitoreado. JSON siempre + MongoDB best-effort."""
    group_data = {
        "jid": group_jid,
        "name": name,
        "instance": instance,
        "added_at": _now_iso(),
        "active": True,
    }

    # JSON siempre
    dir_path = _ensure_dir("")
    filepath = dir_path / "monitored_groups.json"
    data = _load_json(filepath)
    existing = next((g for g in data if g["jid"] == group_jid), None)
    if not existing:
        data.append(group_data)
        _save_json(filepath, data)
    _invalidate_monitored_cache()

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["wa_monitored_groups"].update_one(
                {"jid": group_jid}, {"$set": group_data}, upsert=True,
            )
        )


def get_monitored_groups() -> list:
    """Obtiene grupos monitoreados. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_monitored_groups_mongo())
        except Exception:
            pass

    return _refresh_monitored_cache()


async def get_monitored_groups_async() -> list:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_monitored_groups_mongo()
        except Exception:
            pass
    return _refresh_monitored_cache()


async def _get_monitored_groups_mongo() -> list:
    db = get_db()
    cursor = db["wa_monitored_groups"].find({}, {"_id": 0})
    return await cursor.to_list(length=500)


def is_monitored_group(group_jid: str) -> bool:
    """Verifica si un grupo esta monitoreado. Usa cache + MongoDB."""
    db = get_db()
    if db is not None and _monitored_cache is None:
        # Si hay MongoDB pero no cache, intentar cargar de MongoDB
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if not loop.is_running():
                groups = asyncio.run(_get_monitored_groups_mongo())
                global _monitored_jids
                _monitored_jids = {g["jid"] for g in groups if g.get("active", True)}
                return group_jid in _monitored_jids
        except Exception:
            pass

    _refresh_monitored_cache()
    return group_jid in _monitored_jids


# ---- Cleanup ----

def cleanup_old_data(retention_days: int = 30):
    cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)
    for subdir in ["groups", "audit", "alerts"]:
        base = WHATSAPP_DATA_DIR / subdir
        if not base.exists():
            continue
        for dirpath, _, filenames in os.walk(base):
            for filename in filenames:
                if not filename.endswith(".json"):
                    continue
                date_str = filename.replace(".json", "")
                try:
                    file_date = datetime.strptime(date_str, "%Y-%m-%d").replace(
                        tzinfo=timezone.utc
                    )
                    if file_date < cutoff:
                        os.remove(os.path.join(dirpath, filename))
                except ValueError:
                    continue
