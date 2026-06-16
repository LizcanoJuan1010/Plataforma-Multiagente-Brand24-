"""
PalomaOS — Loader hot-reload del registro dinámico de sujetos monitoreados.

Diseño (espejo de `core/fiscal_rules.py`, pero la fuente es un JSON local que
la capa de storage mantiene sincronizado con MongoDB):

    MongoDB (durable, multi-instancia)  ──escrito por──▶  storage/monitoring_subjects_storage.py
                                                                │ también escribe
                                                                ▼
    monitoring_data/subjects.json  ◀──leído (sync, hot-reload por mtime)──  ESTE loader

Así el pipeline de extracción (que corre dentro de loops async) lee la
configuración de forma SÍNCRONA y barata, sin tocar Mongo en caliente — igual
que `storage.social_media_storage.get_settings()` usa el JSON como fuente
in-loop. Si el JSON no existe (arranque en frío / sin Mongo), se usan los
defaults de `core/monitoring_seed_data.py`, replicando el comportamiento
histórico hard-codeado.

Solo se consideran los sujetos `is_active=True` para detección/extracción, de
modo que activar/desactivar un sujeto desde la UI cambia el comportamiento sin
reiniciar (máx. `_RELOAD_TTL` de latencia, o inmediato si comparten proceso vía
`invalidate_cache()`).
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
from pathlib import Path
from typing import Any

from config import BASE_DIR
from core import monitoring_seed_data as seed


logger = logging.getLogger("paloma.monitoring_subjects")


# ---- Rutas de la caché local (compartidas con el storage) ----
MONITORING_DATA_DIR: Path = BASE_DIR / "monitoring_data"
SUBJECTS_PATH: Path = MONITORING_DATA_DIR / "subjects.json"
OBJECTIVE_PATH: Path = MONITORING_DATA_DIR / "objective.json"
ALERT_RULES_PATH: Path = MONITORING_DATA_DIR / "alert_rules.json"

# Recarga incluso sin cambio de mtime cada N segundos (defensa multi-instancia).
_RELOAD_TTL: float = 60.0


_lock = threading.RLock()
_subjects_cache: list[dict] | None = None      # lista completa (activos + inactivos)
_last_mtime: float = -1.0
_last_load_ts: float = 0.0

# Derivaciones memoizadas (recalculadas en cada recarga).
_compiled_entities: dict[str, dict] | None = None
_relevance_pattern: re.Pattern | None = None
_crisis_pattern: re.Pattern | None = None


# ---------------------------------------------------------------------------
# Carga / hot-reload
# ---------------------------------------------------------------------------

def _read_subjects_file() -> list[dict] | None:
    if not SUBJECTS_PATH.exists():
        return None
    try:
        with open(SUBJECTS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, list):
            return data
        logger.warning("[monitoring_subjects] %s no es una lista — usando defaults", SUBJECTS_PATH)
    except Exception:
        logger.exception("[monitoring_subjects] Falló lectura de %s — usando defaults", SUBJECTS_PATH)
    return None


def _build_pattern_string(subj: dict) -> str | None:
    """Regex string para un sujeto: usa pattern_raw, o lo arma desde keywords/aliases."""
    raw = (subj.get("pattern_raw") or "").strip()
    if raw:
        return raw
    terms: list[str] = []
    for term in list(subj.get("keywords") or []) + list(subj.get("aliases") or []):
        term = (term or "").strip()
        if not term:
            continue
        # Escapar y permitir espacios flexibles entre palabras.
        parts = [re.escape(p) for p in term.split()]
        terms.append(r"\s*".join(parts))
    if not terms:
        return None
    # Dedup preservando orden.
    seen: set[str] = set()
    uniq = [t for t in terms if not (t in seen or seen.add(t))]
    return "|".join(uniq)


def _recompute(subjects: list[dict]) -> None:
    """Recompila entities/relevance/crisis a partir de la lista (solo activos)."""
    global _compiled_entities, _relevance_pattern, _crisis_pattern

    entities: dict[str, dict] = {}
    relevance_fragments: list[str] = list(seed.BASE_RELEVANCE_FRAGMENTS)

    for subj in subjects:
        if not subj.get("is_active", False):
            continue
        slug = subj.get("slug")
        if not slug:
            continue
        pat_str = _build_pattern_string(subj)
        if not pat_str:
            continue
        try:
            compiled = re.compile(pat_str, re.IGNORECASE)
        except re.error:
            logger.exception("[monitoring_subjects] Regex inválido para '%s' — sujeto omitido", slug)
            continue
        entities[slug] = {
            "label": subj.get("label", slug),
            "pattern": compiled,
            "type": subj.get("type", "person"),
            "color": subj.get("color"),
            "is_comparable": subj.get("is_comparable", True),
        }
        relevance_fragments.append(pat_str)

    _compiled_entities = entities

    try:
        _relevance_pattern = re.compile("|".join(f for f in relevance_fragments if f), re.IGNORECASE)
    except re.error:
        logger.exception("[monitoring_subjects] Falló compilación de relevance — usando solo base")
        _relevance_pattern = re.compile("|".join(seed.BASE_RELEVANCE_FRAGMENTS), re.IGNORECASE)

    try:
        _crisis_pattern = re.compile("|".join(seed.BASE_CRISIS_FRAGMENTS), re.IGNORECASE)
    except re.error:
        _crisis_pattern = re.compile(r"escandalo|denuncia|fraude|crisis", re.IGNORECASE)


def _ensure_loaded() -> None:
    """Carga/recarga la caché si cambió el mtime o expiró el TTL. Thread-safe."""
    global _subjects_cache, _last_mtime, _last_load_ts
    with _lock:
        now = time.time()
        try:
            mtime = SUBJECTS_PATH.stat().st_mtime if SUBJECTS_PATH.exists() else 0.0
        except OSError:
            mtime = 0.0

        needs = (
            _subjects_cache is None
            or mtime != _last_mtime
            or (now - _last_load_ts) > _RELOAD_TTL
        )
        if not needs:
            return

        data = _read_subjects_file()
        if data is None:
            data = seed.default_subjects()
        _subjects_cache = data
        _last_mtime = mtime
        _last_load_ts = now
        _recompute(data)
        logger.debug(
            "[monitoring_subjects] cargados %d sujetos (%d activos)",
            len(data), sum(1 for s in data if s.get("is_active")),
        )


def invalidate_cache() -> None:
    """Fuerza recarga en la próxima lectura (llamado por el storage tras escribir)."""
    global _last_mtime, _last_load_ts
    with _lock:
        _last_mtime = -1.0
        _last_load_ts = 0.0


# ---------------------------------------------------------------------------
# API pública
# ---------------------------------------------------------------------------

def get_subjects(active_only: bool = True) -> list[dict]:
    """Sujetos vigentes (copias superficiales). Por defecto solo activos."""
    _ensure_loaded()
    with _lock:
        data = list(_subjects_cache or [])
    if active_only:
        return [dict(s) for s in data if s.get("is_active", False)]
    return [dict(s) for s in data]


def get_political_entities() -> dict[str, dict]:
    """{slug: {"label", "pattern"(compiled), "type", "color", "is_comparable"}} de activos."""
    _ensure_loaded()
    with _lock:
        return dict(_compiled_entities or {})


def detect_entities(text: str) -> list[str]:
    """Slugs de sujetos activos mencionados en el texto."""
    if not text:
        return []
    entities = get_political_entities()
    return [slug for slug, e in entities.items() if e["pattern"].search(text)]


def get_relevance_pattern() -> re.Pattern:
    """Regex de relevancia: base política/electoral + patrones de sujetos activos."""
    _ensure_loaded()
    with _lock:
        return _relevance_pattern  # type: ignore[return-value]


def get_crisis_pattern() -> re.Pattern:
    """Regex genérico de crisis (la atribución a sujeto la hace detect_entities)."""
    _ensure_loaded()
    with _lock:
        return _crisis_pattern  # type: ignore[return-value]


def get_candidate_ids() -> list[str]:
    """Slugs de personas activas comparables (reemplaza CANDIDATE_IDS)."""
    return [
        s["slug"] for s in get_subjects(active_only=True)
        if s.get("type") == "person" and s.get("is_comparable", True) and s.get("slug")
    ]


def get_candidate_priority() -> dict[str, int]:
    return {s["slug"]: int(s.get("priority", 1)) for s in get_subjects(active_only=True) if s.get("slug")}


def get_candidate_search_terms() -> dict[str, list[str]]:
    return {
        s["slug"]: list(s.get("search_terms") or [])
        for s in get_subjects(active_only=True)
        if s.get("slug") and s.get("search_terms")
    }


def get_official_accounts() -> dict[str, dict]:
    out: dict[str, dict] = {}
    for s in get_subjects(active_only=True):
        accounts = s.get("official_accounts") or {}
        if s.get("slug") and any((accounts or {}).values()):
            out[s["slug"]] = dict(accounts)
    return out


def get_primary_subject() -> dict | None:
    for s in get_subjects(active_only=True):
        if s.get("is_primary"):
            return dict(s)
    actives = get_subjects(active_only=True)
    return dict(actives[0]) if actives else None


def get_entity_labels() -> dict[str, str]:
    """{slug: label} de sujetos activos (para tablas/labels del frontend)."""
    return {slug: e["label"] for slug, e in get_political_entities().items()}


def get_monitor_keywords() -> list[str]:
    """Términos legibles (search_terms + aliases + label) de sujetos activos,
    para el filtro por substring del monitor proactivo. Deduplicado."""
    terms: list[str] = []
    for s in get_subjects(active_only=True):
        terms.extend(s.get("search_terms") or [])
        terms.extend(s.get("aliases") or [])
        if s.get("label"):
            terms.append(s["label"])
    seen: set[str] = set()
    out: list[str] = []
    for t in terms:
        key = (t or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(t)
    return out
