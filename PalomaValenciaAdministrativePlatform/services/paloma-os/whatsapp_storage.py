"""
PalomaOS - Storage para datos de WhatsApp.
Almacena mensajes de grupo, chatbot, encuestas, audit log y alertas.
MongoDB primary, JSON fallback si no hay conexion.
Caches en memoria para hot paths.
"""
import json
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import WHATSAPP_DATA_DIR
from db import get_db


# ---- JSON Helpers ----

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
    with open(filepath, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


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


def _refresh_monitored_cache_json() -> list:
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


# ---- Chatbot Metadata Cache (JSON mode only) ----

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

async def save_group_message(group_jid: str, message: dict):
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
        await db["wa_group_messages"].insert_one({
            **entry, "group_jid": group_jid, "date": today,
        })
    else:
        dir_path = _ensure_dir(f"groups/{group_jid}")
        filepath = dir_path / f"{today}.json"
        _append_json(filepath, entry)


async def get_group_messages(group_jid: str, date: str = "") -> list:
    if not date:
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    db = get_db()
    if db is not None:
        cursor = db["wa_group_messages"].find(
            {"group_jid": group_jid, "date": date},
            {"_id": 0, "group_jid": 0, "date": 0},
        ).sort("timestamp", 1)
        return await cursor.to_list(length=None)

    filepath = WHATSAPP_DATA_DIR / f"groups/{group_jid}/{date}.json"
    return _load_json(filepath)


async def get_group_messages_range(group_jid: str, days: int = 7) -> list:
    db = get_db()
    if db is not None:
        dates = [
            (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
            for i in range(days)
        ]
        cursor = db["wa_group_messages"].find(
            {"group_jid": group_jid, "date": {"$in": dates}},
            {"_id": 0, "group_jid": 0},
        ).sort("timestamp", 1)
        return await cursor.to_list(length=None)

    messages = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        filepath = WHATSAPP_DATA_DIR / f"groups/{group_jid}/{date}.json"
        messages.extend(_load_json(filepath))
    return messages


# ---- Chatbot Conversations ----

async def save_chatbot_message(phone: str, message: dict, direction: str = "inbound"):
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
        await db["wa_chatbot_messages"].insert_one({**entry, "phone": phone})
        # Trim: max 200 per phone
        count = await db["wa_chatbot_messages"].count_documents({"phone": phone})
        if count > 200:
            oldest = await db["wa_chatbot_messages"].find(
                {"phone": phone}, {"_id": 1}
            ).sort("timestamp", 1).limit(count - 200).to_list(None)
            if oldest:
                await db["wa_chatbot_messages"].delete_many(
                    {"_id": {"$in": [d["_id"] for d in oldest]}}
                )
    else:
        dir_path = _ensure_dir("chatbot")
        filepath = dir_path / f"{phone}.json"
        _append_json(filepath, entry, max_entries=200)
        if _chatbot_meta_cache is not None:
            data = _load_json(filepath)
            _chatbot_meta_cache[phone] = {
                "phone": phone,
                "last_message": data[-1] if data else entry,
                "message_count": len(data),
                "mtime": filepath.stat().st_mtime,
            }


async def get_chatbot_conversation(phone: str) -> list:
    db = get_db()
    if db is not None:
        cursor = db["wa_chatbot_messages"].find(
            {"phone": phone}, {"_id": 0, "phone": 0}
        ).sort("timestamp", 1)
        return await cursor.to_list(length=None)

    filepath = WHATSAPP_DATA_DIR / f"chatbot/{phone}.json"
    return _load_json(filepath)


async def get_all_chatbot_conversations() -> dict:
    db = get_db()
    if db is not None:
        pipeline = [
            {"$sort": {"timestamp": -1}},
            {"$group": {
                "_id": "$phone",
                "last_message": {"$first": "$$ROOT"},
                "message_count": {"$sum": 1},
            }},
            {"$sort": {"last_message.timestamp": -1}},
        ]
        results = await db["wa_chatbot_messages"].aggregate(pipeline).to_list(length=None)
        convs = {}
        for r in results:
            phone = r["_id"]
            last_msg = r["last_message"]
            last_msg.pop("_id", None)
            last_msg.pop("phone", None)
            convs[phone] = {
                "phone": phone,
                "last_message": last_msg,
                "message_count": r["message_count"],
            }
        return convs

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


# ---- Human Override Tracking (in-memory only, no persistence needed) ----

_human_overrides: set[str] = set()


def set_human_override(phone: str, active: bool):
    if active:
        _human_overrides.add(phone)
    else:
        _human_overrides.discard(phone)


def is_human_override(phone: str) -> bool:
    return phone in _human_overrides


# ---- Polls ----

async def save_poll_result(poll_id: str, voter: str, selected_options: list[str]):
    db = get_db()
    if db is not None:
        await db["wa_poll_votes"].update_one(
            {"poll_id": poll_id, "voter": voter},
            {"$set": {"selected": selected_options, "updated_at": _now_iso()},
             "$setOnInsert": {"voted_at": _now_iso()}},
            upsert=True,
        )
    else:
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


async def create_poll_record(poll_id: str, question: str, options: list[str],
                             recipients: list[str], created_by: str):
    meta = {
        "poll_id": poll_id,
        "question": question,
        "options": options,
        "recipients": recipients,
        "created_by": created_by,
        "created_at": _now_iso(),
        "status": "active",
    }

    db = get_db()
    if db is not None:
        await db["wa_polls"].insert_one({**meta, "_id": poll_id})
    else:
        dir_path = _ensure_dir("polls")
        filepath = dir_path / f"{poll_id}_meta.json"
        _save_json(filepath, [meta])


async def get_poll_results(poll_id: str) -> dict:
    db = get_db()
    if db is not None:
        meta_doc = await db["wa_polls"].find_one({"poll_id": poll_id}, {"_id": 0})
        votes = await db["wa_poll_votes"].find(
            {"poll_id": poll_id}, {"_id": 0, "poll_id": 0}
        ).to_list(length=None)
        meta_info = meta_doc or {}
    else:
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


async def get_active_polls() -> list:
    db = get_db()
    if db is not None:
        polls_cursor = db["wa_polls"].find({}, {"_id": 0}).sort("created_at", -1)
        polls = await polls_cursor.to_list(length=None)
        for poll in polls:
            poll["vote_count"] = await db["wa_poll_votes"].count_documents(
                {"poll_id": poll["poll_id"]}
            )
        return polls

    dir_path = WHATSAPP_DATA_DIR / "polls"
    if not dir_path.exists():
        return []
    polls = []
    for f in dir_path.glob("*_meta.json"):
        meta = _load_json(f)
        if meta:
            poll_id = meta[0].get("poll_id", "")
            votes_path = dir_path / f"{poll_id}.json"
            vote_count = len(_load_json(votes_path))
            polls.append({**meta[0], "vote_count": vote_count})
    return sorted(polls, key=lambda p: p.get("created_at", ""), reverse=True)


# ---- Audit Log ----

async def save_audit_entry(user_id: str, instance: str, recipient: str,
                           message_type: str, message_content: str,
                           compliance_verdict: str, compliance_reason: str,
                           feature: str):
    entry = {
        "timestamp": _now_iso(),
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
        await db["wa_audit"].insert_one(entry)
    else:
        dir_path = _ensure_dir("audit")
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        filepath = dir_path / f"{today}.json"
        _append_json(filepath, entry)


async def get_audit_log(days: int = 7) -> list:
    db = get_db()
    if db is not None:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        cursor = db["wa_audit"].find(
            {"timestamp": {"$gte": cutoff}}, {"_id": 0}
        ).sort("timestamp", -1)
        return await cursor.to_list(length=None)

    dir_path = WHATSAPP_DATA_DIR / "audit"
    if not dir_path.exists():
        return []
    entries = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        filepath = dir_path / f"{date}.json"
        entries.extend(_load_json(filepath))
    return sorted(entries, key=lambda e: e.get("timestamp", ""), reverse=True)


# ---- Crisis Alerts ----

async def save_alert(severity: int, source_group: str, trigger_message: str,
                     ai_analysis: str, suggested_response: str):
    entry = {
        "timestamp": _now_iso(),
        "severity": severity,
        "source_group": source_group,
        "trigger_message": trigger_message,
        "ai_analysis": ai_analysis,
        "suggested_response": suggested_response,
        "status": "new",
    }

    db = get_db()
    if db is not None:
        await db["wa_crisis_alerts"].insert_one(entry)
    else:
        dir_path = _ensure_dir("alerts")
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        filepath = dir_path / f"{today}.json"
        _append_json(filepath, entry)


async def get_alerts(days: int = 3) -> list:
    db = get_db()
    if db is not None:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        cursor = db["wa_crisis_alerts"].find(
            {"timestamp": {"$gte": cutoff}}, {"_id": 0}
        ).sort("timestamp", -1)
        return await cursor.to_list(length=None)

    dir_path = WHATSAPP_DATA_DIR / "alerts"
    if not dir_path.exists():
        return []
    alerts = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        filepath = dir_path / f"{date}.json"
        alerts.extend(_load_json(filepath))
    return sorted(alerts, key=lambda a: a.get("timestamp", ""), reverse=True)


# ---- Monitored Groups Registry ----

async def save_monitored_group(group_jid: str, name: str, instance: str):
    db = get_db()
    if db is not None:
        await db["wa_monitored_groups"].update_one(
            {"jid": group_jid},
            {"$set": {"name": name, "instance": instance, "active": True},
             "$setOnInsert": {"added_at": _now_iso()}},
            upsert=True,
        )
        # Refresh in-memory set
        global _monitored_jids
        docs = await db["wa_monitored_groups"].find(
            {"active": True}, {"jid": 1}
        ).to_list(length=None)
        _monitored_jids = {d["jid"] for d in docs}
    else:
        dir_path = _ensure_dir("")
        filepath = dir_path / "monitored_groups.json"
        data = _load_json(filepath)
        existing = next((g for g in data if g["jid"] == group_jid), None)
        if not existing:
            data.append({
                "jid": group_jid,
                "name": name,
                "instance": instance,
                "added_at": _now_iso(),
                "active": True,
            })
            _save_json(filepath, data)
            _invalidate_monitored_cache()


async def get_monitored_groups() -> list:
    db = get_db()
    if db is not None:
        cursor = db["wa_monitored_groups"].find({}, {"_id": 0})
        return await cursor.to_list(length=None)

    return _refresh_monitored_cache_json()


async def is_monitored_group(group_jid: str) -> bool:
    db = get_db()
    if db is not None:
        if not _monitored_jids:
            docs = await db["wa_monitored_groups"].find(
                {"active": True}, {"jid": 1}
            ).to_list(length=None)
            _monitored_jids.update(d["jid"] for d in docs)
        return group_jid in _monitored_jids

    _refresh_monitored_cache_json()
    return group_jid in _monitored_jids


# ---- Cleanup ----

async def cleanup_old_data(retention_days: int = 30):
    cutoff = datetime.now(timezone.utc) - timedelta(days=retention_days)
    cutoff_iso = cutoff.isoformat()

    db = get_db()
    if db is not None:
        await db["wa_group_messages"].delete_many({"timestamp": {"$lt": cutoff_iso}})
        await db["wa_audit"].delete_many({"timestamp": {"$lt": cutoff_iso}})
        await db["wa_crisis_alerts"].delete_many({"timestamp": {"$lt": cutoff_iso}})
        return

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
