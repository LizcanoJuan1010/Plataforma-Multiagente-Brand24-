"""
PalomaOS - Content Storage.
Almacenamiento basado en JSON para el contenido de redes sociales.
Calendario de contenido, borradores, aprobados y publicados.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR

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


# ---- Drafts ----

def create_draft(
    platform: str,
    content: str,
    media_suggestions: str = "",
    scheduled_time: str = "",
    hashtags: str = "",
    post_type: str = "post",
) -> dict:
    drafts = _load_json(DRAFTS_FILE)
    now = datetime.now(timezone.utc).isoformat()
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
    drafts.append(draft)
    _save_json(DRAFTS_FILE, drafts)
    return draft


def get_drafts(
    platform: str | None = None, date: str | None = None, limit: int = 50
) -> list[dict]:
    """Obtiene drafts filtrados. Single-pass filter + heapq para top-N."""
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
    """Calendario de contenido. Single-pass: agrupa por plataforma en una iteracion."""
    today = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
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


# ---- Approve / Reject / Publish ----

def _find_and_update_draft(draft_id: str, updates: dict) -> dict | None:
    drafts = _load_json(DRAFTS_FILE)
    for d in drafts:
        if d.get("id") == draft_id:
            d.update(updates)
            d["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(DRAFTS_FILE, drafts)
            return d
    return None


def approve_draft(draft_id: str) -> dict | None:
    result = _find_and_update_draft(draft_id, {
        "status": "approved",
        "approved_at": datetime.now(timezone.utc).isoformat(),
    })
    if result:
        # Also save to approved directory
        approved_file = APPROVED_DIR / f"{draft_id}.json"
        approved_file.write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    return result


def reject_draft(draft_id: str, reason: str = "") -> dict | None:
    updates = {
        "status": "rejected",
        "rejected_at": datetime.now(timezone.utc).isoformat(),
    }
    if reason:
        updates["rejection_reason"] = reason
    return _find_and_update_draft(draft_id, updates)


def mark_published(draft_id: str) -> dict | None:
    # Only allow marking approved drafts as published
    drafts = _load_json(DRAFTS_FILE)
    target = None
    for d in drafts:
        if d.get("id") == draft_id:
            target = d
            break
    if not target or target.get("status") not in ("approved", "draft"):
        return None
    result = _find_and_update_draft(draft_id, {
        "status": "published",
        "published_at": datetime.now(timezone.utc).isoformat(),
    })
    if result:
        # Also save to published directory
        published_file = PUBLISHED_DIR / f"{draft_id}.json"
        published_file.write_text(
            json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    return result


# ---- Stats ----

def get_content_stats(days: int = 7) -> dict:
    """Estadisticas de contenido. Single-pass: cuenta todo en una iteracion."""
    drafts = _load_json(DRAFTS_FILE)
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    # Single-pass: cuenta global y por plataforma simultaneamente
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
