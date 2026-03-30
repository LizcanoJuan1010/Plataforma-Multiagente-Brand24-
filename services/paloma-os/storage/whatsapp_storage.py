"""
PalomaOS - Storage JSON para datos de WhatsApp.
Almacena mensajes de grupo, chatbot, encuestas, audit log y alertas.
Mismo patron que memory.py (archivos JSON en disco).
Optimizado con caches en memoria para hot paths.
"""
import json
import os
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import WHATSAPP_DATA_DIR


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
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    dir_path = _ensure_dir(f"groups/{group_jid}")
    filepath = dir_path / f"{today}.json"
    entry = {
        "timestamp": _now_iso(),
        "sender": message.get("sender", ""),
        "sender_name": message.get("pushName", ""),
        "content": message.get("body", ""),
        "message_id": message.get("id", ""),
        "type": message.get("messageType", "text"),
    }
    _append_json(filepath, entry)


def get_group_messages(group_jid: str, date: str = "") -> list:
    if not date:
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filepath = WHATSAPP_DATA_DIR / f"groups/{group_jid}/{date}.json"
    return _load_json(filepath)


def get_group_messages_range(group_jid: str, days: int = 7, limit: int = 0) -> list:
    """Obtiene mensajes de un grupo en los ultimos N dias. Limit=0 retorna todos."""
    messages = []
    for i in range(days):
        date = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        day_msgs = get_group_messages(group_jid, date)
        messages.extend(day_msgs)
        # Early exit si ya tenemos suficientes mensajes
        if limit > 0 and len(messages) >= limit:
            return messages[:limit]
    return messages


# ---- Chatbot Conversations ----

def save_chatbot_message(phone: str, message: dict, direction: str = "inbound"):
    dir_path = _ensure_dir("chatbot")
    filepath = dir_path / f"{phone}.json"
    entry = {
        "timestamp": _now_iso(),
        "direction": direction,
        "content": message.get("body", message.get("content", "")),
        "message_id": message.get("id", ""),
        "agent_id": message.get("agent_id", ""),
        "human_override": message.get("human_override", False),
    }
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


def get_chatbot_conversation(phone: str) -> list:
    filepath = WHATSAPP_DATA_DIR / f"chatbot/{phone}.json"
    return _load_json(filepath)


def get_all_chatbot_conversations() -> dict:
    _ensure_chatbot_meta_loaded()
    if not _chatbot_meta_cache:
        return {}
    # Return sorted by mtime descending (most recent first)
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


# ---- Human Override Tracking ----

_human_overrides: set[str] = set()


def set_human_override(phone: str, active: bool):
    if active:
        _human_overrides.add(phone)
    else:
        _human_overrides.discard(phone)


def is_human_override(phone: str) -> bool:
    return phone in _human_overrides


# ---- Polls ----

def save_poll_result(poll_id: str, voter: str, selected_options: list[str]):
    dir_path = _ensure_dir("polls")
    filepath = dir_path / f"{poll_id}.json"
    data = _load_json(filepath)
    # Update or append vote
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


def create_poll_record(poll_id: str, question: str, options: list[str],
                       recipients: list[str], created_by: str):
    dir_path = _ensure_dir("polls")
    filepath = dir_path / f"{poll_id}_meta.json"
    meta = {
        "poll_id": poll_id,
        "question": question,
        "options": options,
        "recipients": recipients,
        "created_by": created_by,
        "created_at": _now_iso(),
        "status": "active",
    }
    _save_json(filepath, [meta])


def get_poll_results(poll_id: str) -> dict:
    meta_path = WHATSAPP_DATA_DIR / f"polls/{poll_id}_meta.json"
    votes_path = WHATSAPP_DATA_DIR / f"polls/{poll_id}.json"
    meta = _load_json(meta_path)
    votes = _load_json(votes_path)
    meta_info = meta[0] if meta else {}
    # Aggregate results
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
    dir_path = WHATSAPP_DATA_DIR / "polls"
    if not dir_path.exists():
        return []
    polls = []
    for f in dir_path.glob("*_meta.json"):
        meta = _load_json(f)
        if meta:
            poll_id = meta[0].get("poll_id", "")
            votes_path = dir_path / f"{poll_id}.json"
            # Contar votos sin cargar todo el archivo: leer tamaño y estimar
            # o cargar solo para conteo (inevitablr con JSON)
            vote_count = len(_load_json(votes_path)) if votes_path.exists() else 0
            polls.append({**meta[0], "vote_count": vote_count})
    polls.sort(key=lambda p: p.get("created_at", ""), reverse=True)
    return polls


# ---- Audit Log ----

def save_audit_entry(user_id: str, instance: str, recipient: str,
                     message_type: str, message_content: str,
                     compliance_verdict: str, compliance_reason: str,
                     feature: str):
    dir_path = _ensure_dir("audit")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filepath = dir_path / f"{today}.json"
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
    _append_json(filepath, entry)


def get_audit_log(days: int = 7) -> list:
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

def save_alert(severity: int, source_group: str, trigger_message: str,
               ai_analysis: str, suggested_response: str):
    dir_path = _ensure_dir("alerts")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    filepath = dir_path / f"{today}.json"
    entry = {
        "timestamp": _now_iso(),
        "severity": severity,
        "source_group": source_group,
        "trigger_message": trigger_message,
        "ai_analysis": ai_analysis,
        "suggested_response": suggested_response,
        "status": "new",
    }
    _append_json(filepath, entry)

    # Dispatch to Telegram (fire-and-forget)
    try:
        import asyncio
        from features.notifications import dispatch_alert
        severity_map = {1: "info", 2: "info", 3: "warning", 4: "critical", 5: "critical"}
        telegram_alert = {
            "title": f"Crisis WhatsApp — {source_group}",
            "message": f"{trigger_message[:300]}\n\nAnalisis: {ai_analysis[:200]}",
            "severity": severity_map.get(severity, "warning"),
            "category": "crisis",
            "timestamp": entry["timestamp"],
        }
        asyncio.create_task(dispatch_alert(telegram_alert))
    except Exception:
        pass


def get_alerts(days: int = 3) -> list:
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

def save_monitored_group(group_jid: str, name: str, instance: str):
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


def get_monitored_groups() -> list:
    return _refresh_monitored_cache()


def is_monitored_group(group_jid: str) -> bool:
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
                # Extract date from filename (YYYY-MM-DD.json)
                date_str = filename.replace(".json", "")
                try:
                    file_date = datetime.strptime(date_str, "%Y-%m-%d").replace(
                        tzinfo=timezone.utc
                    )
                    if file_date < cutoff:
                        os.remove(os.path.join(dirpath, filename))
                except ValueError:
                    continue
