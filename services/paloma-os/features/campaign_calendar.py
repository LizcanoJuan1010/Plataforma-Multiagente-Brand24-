"""
PipeOs - Lector del calendario de campana (campaign_calendar.yaml).

Hasta ahora el YAML existia pero NINGUN codigo lo leia: los hitos legales y sus
`alert_days_before` eran configuracion muerta y el frontend corria con datos
hardcodeados de fallback (badge "Datos locales" permanente).

Este modulo es la fuente unica de verdad para:
  - GET /api/calendar           (overview de hitos + fases para la UI)
  - workers/calendar_reminder   (disparo de recordatorios por alert_days_before)

Cache por mtime para no releer el archivo en cada request/tick.
"""
from datetime import datetime, timezone
from pathlib import Path

import yaml

from config import BASE_DIR
from logger import get_logger

logger = get_logger("campaign_calendar")

_YAML_PATH = BASE_DIR / "campaign_calendar.yaml"

_cache: dict | None = None
_cache_mtime: float = 0.0


def load_calendar() -> dict:
    """Carga campaign_calendar.yaml con cache por mtime. {} si falta o falla."""
    global _cache, _cache_mtime
    try:
        mtime = _YAML_PATH.stat().st_mtime
    except OSError:
        return {}
    if _cache is not None and mtime == _cache_mtime:
        return _cache
    try:
        with open(_YAML_PATH, "r", encoding="utf-8") as f:
            data = yaml.safe_load(f) or {}
        if not isinstance(data, dict):
            data = {}
        _cache = data
        _cache_mtime = mtime
        return data
    except Exception as e:  # noqa: BLE001 — fail-soft, la UI tiene fallback
        logger.warning(f"No se pudo leer campaign_calendar.yaml: {e}")
        return _cache or {}


def _parse_date(raw: str) -> datetime | None:
    try:
        dt = datetime.fromisoformat(str(raw).strip())
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt
    except (ValueError, TypeError):
        return None


def get_milestones(now: datetime | None = None) -> list[dict]:
    """Hitos con `days_remaining` calculado, ordenados por fecha ascendente."""
    now = now or datetime.now(timezone.utc)
    today = now.date()
    out: list[dict] = []
    for m in load_calendar().get("milestones", []):
        dt = _parse_date(m.get("date", ""))
        if dt is None:
            continue
        out.append({
            "name": m.get("name", ""),
            "date": dt.date().isoformat(),
            "days_remaining": (dt.date() - today).days,
            "severity": m.get("severity", "info"),
            "description": m.get("description", ""),
            "alert_days_before": m.get("alert_days_before", []),
            "action": m.get("action", ""),
        })
    out.sort(key=lambda x: x["date"])
    return out


def get_phases() -> list[dict]:
    phases = load_calendar().get("phases", [])
    return [
        {
            "name": p.get("name", ""),
            "until_days": p.get("until_days", 0),
            "monitor_weight_multiplier": p.get("monitor_weight_multiplier", 1.0),
            "alert_threshold": p.get("alert_threshold", "normal"),
        }
        for p in phases
    ]


def get_overview() -> dict:
    """Overview completo para el frontend: dias a eleccion, fase actual, hitos
    y fases. Combina get_calendar_info() (objetivo configurable) con el YAML."""
    from workers.scheduler import get_calendar_info

    info = get_calendar_info()
    days_left = info.get("days_to_election", 0)

    phases = get_phases()
    # Fase actual: la de menor `until_days` que aun cubre los dias restantes.
    current_phase = None
    for p in sorted(phases, key=lambda x: x["until_days"]):
        if days_left <= p["until_days"]:
            current_phase = p
            break
    if current_phase is None and phases:
        current_phase = max(phases, key=lambda x: x["until_days"])

    milestones = get_milestones()
    return {
        "election_date": info.get("election_date"),
        "days_to_election": days_left,
        "current_phase": current_phase,
        "phases": phases,
        "all_milestones": milestones,
        "upcoming_milestones": [m for m in milestones if m["days_remaining"] > 0],
        "objective_active": info.get("objective_active", True),
        "objective_name": info.get("objective_name"),
    }
