"""
Extrae slugs de candidatos presidenciales mencionados en un texto.
Se usa en origen (legal_handler, monitor, fiscal) para poblar `entities`
y que el filtro por candidato del dashboard funcione sin regex post-hoc.

Folding de tildes + matching por patrón acotado por límites de palabra.
"""
from __future__ import annotations

import re
import unicodedata
from functools import lru_cache


# Patrones: case-insensitive, sobre texto ya sin tildes.
# Cada candidato tiene `strict` (combinación que identifica sin duda)
# y opcionalmente `loose` (apellidos más comunes, con disambiguadores).
CANDIDATE_PATTERNS: dict[str, list[str]] = {
    "clara_lopez":        ["clara lopez", "lopez obregon", "clara eugenia lopez"],
    "oscar_lizcano":      ["oscar lizcano", "lizcano arango"],
    "raul_botero":        ["raul botero", "botero jaramillo"],
    "miguel_uribe":       ["miguel uribe", "uribe turbay", "uribe londono"],
    "sondra_macollins":   ["sondra macollins", "macollins"],
    "ivan_cepeda":        ["ivan cepeda", "cepeda castro"],
    "abelardo_espriella": ["abelardo de la espriella", "de la espriella", "abelardo espriella"],
    "claudia_lopez":      ["claudia lopez"],
    "paloma_valencia":    ["paloma valencia"],
    "sergio_fajardo":     ["sergio fajardo", "fajardo valderrama"],
    "roy_barreras":       ["roy barreras"],
    "pipe_cordoba":       ["pipe cordoba", "felipe cordoba", "cordoba larrarte", "carlos felipe cordoba", "volvamos a confiar"],
}


def _strip_accents(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn").lower()


@lru_cache(maxsize=1)
def _compile_regex() -> dict[str, re.Pattern[str]]:
    out: dict[str, re.Pattern[str]] = {}
    for slug, pats in CANDIDATE_PATTERNS.items():
        escaped = [re.escape(_strip_accents(p)) for p in pats]
        # \b garantiza match sobre palabras completas.
        out[slug] = re.compile(r"\b(?:" + "|".join(escaped) + r")\b", re.IGNORECASE)
    return out


def extract_candidates(text: str | None) -> list[str]:
    """Devuelve slugs de candidatos mencionados en el texto."""
    if not text:
        return []
    norm = _strip_accents(text)
    matched = []
    for slug, rx in _compile_regex().items():
        if rx.search(norm):
            matched.append(slug)
    return matched
