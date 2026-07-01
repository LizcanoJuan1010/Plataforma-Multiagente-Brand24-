"""
PipeOs — Reglas dinámicas de despacho de alertas.

Capa de filtrado que decide si una alerta basada en SUJETOS (monitor proactivo,
crisis social, war room) debe despacharse a los canales externos (Telegram),
en función de las reglas configurables `monitoring_alert_rules`:

    {name, subjects[] | "all_active", topics[], keywords[], min_severity (1-5),
     telegram_chat_id?, is_active}

Se consulta JUSTO ANTES de `enqueue_alert()` / `dispatch_alert()`. NO sustituye
ni toca el dispatch genérico (`features/notifications.py`, relevance gate,
routing multi-tenant), solo lo antecede.

Lee del JSON-caché que mantiene `storage/monitoring_subjects_storage.py`
(`monitoring_data/alert_rules.json`), con hot-reload por mtime (patrón de
`core/fiscal_rules.py`). Si no hay reglas activas → fail-OPEN (despacha todo),
para no silenciar el sistema por accidente.
"""
from __future__ import annotations

import json
import logging
import threading
import time
from typing import Any

from core.monitoring_subjects import ALERT_RULES_PATH
from core import monitoring_seed_data as seed

logger = logging.getLogger("paloma.alert_rules")

_RELOAD_TTL = 60.0
_lock = threading.Lock()
_cache: list[dict] | None = None
_last_mtime: float = -1.0
_last_load: float = 0.0


# Severidad: alertas usan "critical"/"warning"/"info"; reglas usan 1-5.
_SEVERITY_MAP = {
    "critical": 5, "critica": 5, "alta": 4, "high": 4,
    "warning": 3, "media": 3, "medium": 3,
    "info": 1, "baja": 1, "low": 1,
}


def _severity_to_int(sev: Any) -> int:
    if isinstance(sev, (int, float)):
        return int(sev)
    return _SEVERITY_MAP.get(str(sev or "").lower(), 1)


def _load() -> list[dict]:
    try:
        if ALERT_RULES_PATH.exists():
            with open(ALERT_RULES_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, list):
                return data
    except Exception:
        logger.exception("[alert_rules] Falló lectura de %s — usando defaults", ALERT_RULES_PATH)
    return seed.default_alert_rules()


def get_alert_rules() -> list[dict]:
    """Reglas vigentes con hot-reload (mtime + TTL). Thread-safe."""
    global _cache, _last_mtime, _last_load
    with _lock:
        now = time.time()
        try:
            mtime = ALERT_RULES_PATH.stat().st_mtime if ALERT_RULES_PATH.exists() else 0.0
        except OSError:
            mtime = 0.0
        if _cache is None or mtime != _last_mtime or (now - _last_load) > _RELOAD_TTL:
            _cache = _load()
            _last_mtime = mtime
            _last_load = now
        return list(_cache)


def should_dispatch(alert: dict) -> bool:
    """True si la alerta debe despacharse según las reglas activas.

    Una regla MATCHEA si: severidad ≥ min_severity Y (la alerta menciona un
    sujeto/tema de la regla, o "all_active", o matchea una keyword). Una regla
    sin sujetos/temas/keywords aplica solo por severidad. Si ninguna regla
    activa matchea → no despacha. Sin reglas activas → fail-open.
    """
    # Los recordatorios del calendario inteligente NO son alertas basadas en
    # sujetos del monitor: son eventos creados/aprobados por el usuario. No deben
    # quedar sujetos a las reglas de sujeto/keyword — siempre se despachan.
    if (alert.get("category") or "").lower() in {"agenda", "hito", "recordatorio"}:
        return True

    try:
        rules = [r for r in get_alert_rules() if r.get("is_active", True)]
    except Exception:
        return True
    if not rules:
        return True

    sev = _severity_to_int(alert.get("severity"))
    ents = set(alert.get("entities") or [])
    text = f"{alert.get('title', '')} {alert.get('message', '')}".lower()

    for r in rules:
        if sev < int(r.get("min_severity", 1) or 1):
            continue
        subs = set(r.get("subjects") or [])
        topics = set(r.get("topics") or [])
        kws = r.get("keywords") or []
        if not subs and not topics and not kws:
            return True  # regla solo por severidad
        if "all_active" in subs:
            return True
        if ents & subs or ents & topics:
            return True
        if kws and any(str(k).lower() in text for k in kws):
            return True
    return False


def get_dispatch_chat_id(alert: dict) -> str | None:
    """Devuelve un telegram_chat_id override de la primera regla que matchea
    (si la regla lo define). Reservado para routing futuro; hoy informativo."""
    try:
        rules = [r for r in get_alert_rules() if r.get("is_active", True)]
    except Exception:
        return None
    sev = _severity_to_int(alert.get("severity"))
    ents = set(alert.get("entities") or [])
    for r in rules:
        if sev < int(r.get("min_severity", 1) or 1):
            continue
        chat = r.get("telegram_chat_id")
        if not chat:
            continue
        subs = set(r.get("subjects") or [])
        topics = set(r.get("topics") or [])
        if "all_active" in subs or ents & subs or ents & topics:
            return chat
    return None
