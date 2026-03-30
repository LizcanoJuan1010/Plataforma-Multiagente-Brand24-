"""
PalomaOS - Analytics Storage.
Almacenamiento de metricas time-series para reportes.
"""
import json
import os
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import SOCIAL_MEDIA_DATA_DIR


_ANALYTICS_DIR = SOCIAL_MEDIA_DATA_DIR / "analytics"
_MAX_DAYS_STORED = 90


def _ensure_dir() -> Path:
    _ANALYTICS_DIR.mkdir(parents=True, exist_ok=True)
    return _ANALYTICS_DIR


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_json_dict(filepath: Path) -> dict:
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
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


def _purge_old_files():
    """Remove analytics files older than _MAX_DAYS_STORED to bound disk usage."""
    directory = _ensure_dir()
    cutoff = datetime.now(timezone.utc).date() - timedelta(days=_MAX_DAYS_STORED)
    for filepath in directory.glob("*.json"):
        try:
            file_date = datetime.strptime(filepath.stem, "%Y-%m-%d").date()
            if file_date < cutoff:
                filepath.unlink()
        except ValueError:
            # Filename doesn't match date pattern, skip
            pass


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def save_daily_metrics(metrics: dict) -> dict:
    """
    Save daily aggregated metrics (sentiment counts, mentions, engagement).

    *metrics* should contain keys like:
        positive, negative, neutral, total_mentions,
        engagement_total, crisis_alerts, content_published,
        content_approved, content_rejected, platforms (dict of per-platform stats).

    Overwrites the file for today (idempotent; the latest run wins).
    Automatically purges files older than 90 days.

    Returns the persisted record with added metadata.
    """
    directory = _ensure_dir()
    date_str = _today_str()
    filepath = directory / f"{date_str}.json"

    record = dict(metrics)
    record["date"] = date_str
    record["updated_at"] = _now_iso()

    # Ensure required keys have defaults
    record.setdefault("positive", 0)
    record.setdefault("negative", 0)
    record.setdefault("neutral", 0)
    record.setdefault("total_mentions", record.get("positive", 0) + record.get("negative", 0) + record.get("neutral", 0))
    record.setdefault("engagement_total", 0)
    record.setdefault("crisis_alerts", 0)
    record.setdefault("content_published", 0)
    record.setdefault("content_approved", 0)
    record.setdefault("content_rejected", 0)
    record.setdefault("platforms", {})

    _save_json(filepath, record)
    _purge_old_files()
    return record


def get_daily_metrics(days: int = 7) -> list[dict]:
    """
    Get recent daily metrics for the last *days* days.

    Returns a list of dicts sorted by date ascending (oldest first).
    Days without data are omitted.
    """
    directory = _ensure_dir()
    today = datetime.now(timezone.utc).date()
    results: list[dict] = []

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        data = _load_json_dict(filepath)
        if data:
            results.append(data)

    results.sort(key=lambda d: d.get("date", ""))
    return results


def get_metrics_summary(days: int = 7) -> dict:
    """
    Aggregated summary over *days* days.

    Returns a dict with:
        - totals: sum of all metrics across the period
        - averages: daily averages
        - trends: comparison of most recent day vs average (positive = improving)
        - days_with_data: how many days actually had data
        - period: start and end dates
    """
    daily = get_daily_metrics(days)
    days_with_data = len(daily)

    if days_with_data == 0:
        return {
            "totals": {},
            "averages": {},
            "trends": {},
            "days_with_data": 0,
            "period": {
                "start": (datetime.now(timezone.utc).date() - timedelta(days=days - 1)).isoformat(),
                "end": _today_str(),
            },
        }

    # Summable numeric keys
    sum_keys = [
        "positive", "negative", "neutral", "total_mentions",
        "engagement_total", "crisis_alerts",
        "content_published", "content_approved", "content_rejected",
    ]

    totals: dict[str, int | float] = {}
    for key in sum_keys:
        totals[key] = sum(d.get(key, 0) for d in daily)

    averages: dict[str, float] = {}
    for key in sum_keys:
        averages[key] = round(totals[key] / days_with_data, 2)

    # Sentiment percentages over the whole period
    total_mentions = totals.get("total_mentions", 0) or 1  # avoid division by zero
    totals["positive_pct"] = round(totals.get("positive", 0) / total_mentions * 100, 1)
    totals["negative_pct"] = round(totals.get("negative", 0) / total_mentions * 100, 1)
    totals["neutral_pct"] = round(totals.get("neutral", 0) / total_mentions * 100, 1)

    # Trends: compare most recent day vs average
    latest = daily[-1]  # sorted ascending, last is most recent
    trends: dict[str, float] = {}
    for key in sum_keys:
        avg = averages.get(key, 0)
        latest_val = latest.get(key, 0)
        if avg > 0:
            trends[key] = round((latest_val - avg) / avg * 100, 1)
        else:
            trends[key] = 0.0

    # Sentiment score: ranges from -100 (all negative) to +100 (all positive)
    latest_total = latest.get("total_mentions", 0) or 1
    latest_pos = latest.get("positive", 0)
    latest_neg = latest.get("negative", 0)
    sentiment_score = round((latest_pos - latest_neg) / latest_total * 100, 1)

    return {
        "totals": totals,
        "averages": averages,
        "trends": trends,
        "sentiment_score": sentiment_score,
        "days_with_data": days_with_data,
        "period": {
            "start": daily[0].get("date", ""),
            "end": daily[-1].get("date", ""),
        },
    }
