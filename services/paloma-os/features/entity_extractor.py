"""
Extrae slugs de sujetos monitoreados mencionados en un texto.
Se usa en origen (legal_handler, monitor, fiscal, alerts) para poblar
`entities` y que el filtro por sujeto del dashboard funcione sin regex post-hoc.

DINÁMICO: las patrones provienen del registro de sujetos ACTIVOS
(core/monitoring_subjects.py), no de una lista hard-codeada. Conserva el
folding de tildes + matching acotado por límites de palabra que ya tenía.
"""
from __future__ import annotations

import re
import unicodedata


# Fallback estático mínimo por si el loader no está disponible (resiliencia).
_FALLBACK_PATTERNS: dict[str, list[str]] = {
    "ivan_cepeda":        ["ivan cepeda", "cepeda castro"],
    "abelardo_espriella": ["abelardo de la espriella", "de la espriella", "abelardo espriella"],
}


def _strip_accents(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn").lower()


# Caché de regex invalidada por la firma (slug, updated_at) de los activos.
_cache: dict = {"sig": None, "regex": {}}


def _active_signature() -> tuple:
    try:
        from core.monitoring_subjects import get_subjects
        subs = get_subjects(active_only=True)
        return tuple(sorted((s.get("slug"), s.get("updated_at", "")) for s in subs))
    except Exception:
        return ("__fallback__",)


def _build_from_subjects() -> dict[str, re.Pattern[str]]:
    from core.monitoring_subjects import get_subjects
    out: dict[str, re.Pattern[str]] = {}
    for s in get_subjects(active_only=True):
        slug = s.get("slug")
        if not slug:
            continue
        terms = list(s.get("keywords") or []) + list(s.get("aliases") or [])
        escaped = [re.escape(_strip_accents(t)) for t in terms if t and t.strip()]
        if not escaped:
            continue
        out[slug] = re.compile(r"\b(?:" + "|".join(escaped) + r")\b", re.IGNORECASE)
    return out


def _build_fallback() -> dict[str, re.Pattern[str]]:
    out: dict[str, re.Pattern[str]] = {}
    for slug, pats in _FALLBACK_PATTERNS.items():
        escaped = [re.escape(_strip_accents(p)) for p in pats]
        out[slug] = re.compile(r"\b(?:" + "|".join(escaped) + r")\b", re.IGNORECASE)
    return out


def _compile_regex() -> dict[str, re.Pattern[str]]:
    sig = _active_signature()
    if _cache["sig"] == sig and _cache["regex"]:
        return _cache["regex"]
    try:
        regex = _build_from_subjects()
        if not regex:
            regex = _build_fallback()
    except Exception:
        regex = _build_fallback()
    _cache["sig"] = sig
    _cache["regex"] = regex
    return regex


def extract_candidates(text: str | None) -> list[str]:
    """Devuelve slugs de sujetos activos mencionados en el texto."""
    if not text:
        return []
    norm = _strip_accents(text)
    return [slug for slug, rx in _compile_regex().items() if rx.search(norm)]
