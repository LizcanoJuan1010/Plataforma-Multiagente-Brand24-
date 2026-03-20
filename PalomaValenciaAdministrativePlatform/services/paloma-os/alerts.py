"""
PalomaOS - Sistema de alertas proactivas.
Los agentes pueden crear alertas que aparecen como notificaciones
en la plataforma Next.js via el proxy de rewrites.
Optimizado: cache en memoria, orden descendente pre-computado, O(1) lookups por ID.
"""
import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

ALERTS_DIR = Path(__file__).resolve().parent / "alerts"
MAX_ALERTS = 100

# In-memory cache (already sorted: newest first)
_alerts_cache: list[dict] | None = None
_unread_count: int = 0


def _alerts_file() -> Path:
    ALERTS_DIR.mkdir(exist_ok=True)
    return ALERTS_DIR / "alerts.json"


def _load_alerts() -> list[dict]:
    global _alerts_cache, _unread_count
    if _alerts_cache is not None:
        return _alerts_cache
    path = _alerts_file()
    if not path.exists():
        _alerts_cache = []
        _unread_count = 0
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        data = []
    _alerts_cache = data
    _unread_count = sum(1 for a in data if not a.get("read"))
    return data


def _save_alerts(alerts: list[dict]) -> None:
    global _alerts_cache, _unread_count
    trimmed = alerts[:MAX_ALERTS]
    path = _alerts_file()
    path.write_text(json.dumps(trimmed, ensure_ascii=False, indent=2), encoding="utf-8")
    _alerts_cache = trimmed
    _unread_count = sum(1 for a in trimmed if not a.get("read"))


def _build_index(alerts: list[dict]) -> dict[str, int]:
    return {a["id"]: i for i, a in enumerate(alerts)}


def create_alert(
    agent_id: str,
    agent_name: str,
    title: str,
    message: str,
    severity: str = "info",
    category: str = "general",
) -> dict:
    """
    Crea una nueva alerta.
    severity: info | warning | critical
    """
    alert = {
        "id": uuid4().hex[:12],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "title": title,
        "message": message,
        "severity": severity,
        "category": category,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "read": False,
    }
    alerts = _load_alerts()
    # Prepend: newest first, already sorted
    alerts = [alert] + alerts
    _save_alerts(alerts)
    return alert


def get_alerts(
    limit: int = 20,
    unread_only: bool = False,
) -> list[dict]:
    """Obtiene alertas, mas recientes primero (ya pre-ordenadas)."""
    alerts = _load_alerts()
    if unread_only:
        return [a for a in alerts if not a.get("read")][:limit]
    return alerts[:limit]


def mark_alert_read(alert_id: str) -> bool:
    """Marca una alerta como leida."""
    alerts = _load_alerts()
    idx = _build_index(alerts).get(alert_id)
    if idx is not None:
        alerts[idx]["read"] = True
        _save_alerts(alerts)
        return True
    return False


def mark_all_read() -> int:
    """Marca todas las alertas como leidas. Retorna el conteo."""
    alerts = _load_alerts()
    count = 0
    for a in alerts:
        if not a.get("read"):
            a["read"] = True
            count += 1
    if count > 0:
        _save_alerts(alerts)
    return count


def delete_alert(alert_id: str) -> bool:
    """Elimina una alerta."""
    alerts = _load_alerts()
    idx = _build_index(alerts).get(alert_id)
    if idx is not None:
        del alerts[idx]
        _save_alerts(alerts)
        return True
    return False


def get_unread_count() -> int:
    """Conteo rapido de alertas no leidas (cached)."""
    _load_alerts()
    return _unread_count
