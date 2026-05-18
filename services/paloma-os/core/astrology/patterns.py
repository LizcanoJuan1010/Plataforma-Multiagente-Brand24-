"""Detección de patrones geométricos en cartas natales.

Urania.yaml pide: "PATRONES GEOMETRICOS: Gran Trigono, T-Cuadrada, Yod,
Gran Cruz, Stellium". Kerykeion no detecta esto — lo computamos sobre los
aspectos que sí entrega.

Definiciones (estándar):
  - Stellium: 3+ planetas en el mismo signo, o 4+ en la misma casa.
  - Gran Trígono: 3 trígonos que cierran triángulo equilátero (mismo elemento).
  - T-Cuadrada: 2 cuadraturas + 1 oposición (3 planetas en signos cardinales/
    fijos/mutables del mismo modo).
  - Yod (Dedo de Dios): 2 quincuncios (150°) que convergen en un planeta +
    un sextil entre los otros dos.
  - Gran Cruz: 4 planetas formando 4 cuadraturas + 2 oposiciones.
  - Kite (Cometa): Gran Trígono + 1 planeta opuesto al ápice del trígono,
    formando 2 sextiles a los otros vértices.
  - Mystic Rectangle: 4 planetas con 2 oposiciones + 2 trígonos + 2 sextiles.
"""
from __future__ import annotations

from collections import defaultdict
from itertools import combinations
from typing import Any

# Planetas considerados para detectar patrones (excluimos puntos como ASC/MC
# para no contaminar — pero sí incluimos los 3 transpersonales).
PATTERN_PLANETS = [
    "Sun", "Moon", "Mercury", "Venus", "Mars",
    "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
]

# Mismas constantes de modalidad/elemento que traditional.py — duplicadas
# acá para evitar import circular y mantener este módulo standalone.
SIGN_ELEMENT = {
    "Aries": "fire", "Taurus": "earth", "Gemini": "air", "Cancer": "water",
    "Leo": "fire", "Virgo": "earth", "Libra": "air", "Scorpio": "water",
    "Sagittarius": "fire", "Capricorn": "earth", "Aquarius": "air", "Pisces": "water",
}
SIGN_MODALITY = {
    "Aries": "cardinal", "Taurus": "fixed", "Gemini": "mutable", "Cancer": "cardinal",
    "Leo": "fixed", "Virgo": "mutable", "Libra": "cardinal", "Scorpio": "fixed",
    "Sagittarius": "mutable", "Capricorn": "cardinal", "Aquarius": "fixed", "Pisces": "mutable",
}
SIGN_ABBR_TO_FULL = {
    "Ari": "Aries", "Tau": "Taurus", "Gem": "Gemini", "Can": "Cancer",
    "Leo": "Leo", "Vir": "Virgo", "Lib": "Libra", "Sco": "Scorpio",
    "Sag": "Sagittarius", "Cap": "Capricorn", "Aqu": "Aquarius", "Pis": "Pisces",
}


def _norm_sign(s: str) -> str:
    return SIGN_ABBR_TO_FULL.get((s or "")[:3], s or "")


def _norm_aspect_name(a: str) -> str:
    return (a or "").lower()


def _aspect_pair(asp: dict) -> tuple[str, str, str]:
    """Normaliza una entrada de aspecto a (planet_a, planet_b, type)."""
    p1 = asp.get("p1_name") or asp.get("p1") or asp.get("first_planet") or ""
    p2 = asp.get("p2_name") or asp.get("p2") or asp.get("second_planet") or ""
    a = _norm_aspect_name(asp.get("aspect") or asp.get("aspect_name") or "")
    return p1, p2, a


def _has_aspect(aspects: list[dict], p1: str, p2: str, target: str) -> dict | None:
    """Busca un aspecto específico entre dos planetas (orden indistinto)."""
    for asp in aspects:
        ap1, ap2, atype = _aspect_pair(asp)
        if atype != target:
            continue
        if (ap1 == p1 and ap2 == p2) or (ap1 == p2 and ap2 == p1):
            return asp
    return None


def detect_stellium(planet_signs: dict[str, dict]) -> list[dict]:
    """Detecta stelliums: 3+ planetas en el mismo signo o 4+ en la misma casa.

    planet_signs: {planet_name: {sign, house}}
    """
    by_sign: dict[str, list[str]] = defaultdict(list)
    by_house: dict[str, list[str]] = defaultdict(list)
    for p, info in planet_signs.items():
        if p not in PATTERN_PLANETS:
            continue
        sign = _norm_sign(info.get("sign", ""))
        house = str(info.get("house", "")).replace("_House", "")
        if sign:
            by_sign[sign].append(p)
        if house:
            by_house[house].append(p)

    stelliums = []
    for sign, planets in by_sign.items():
        if len(planets) >= 3:
            stelliums.append({
                "type": "stellium_sign",
                "sign": sign,
                "element": SIGN_ELEMENT.get(sign, ""),
                "modality": SIGN_MODALITY.get(sign, ""),
                "planets": sorted(planets),
                "count": len(planets),
            })
    for house, planets in by_house.items():
        if len(planets) >= 4:
            stelliums.append({
                "type": "stellium_house",
                "house": house,
                "planets": sorted(planets),
                "count": len(planets),
            })
    return stelliums


def detect_grand_trine(planet_signs: dict[str, dict], aspects: list[dict]) -> list[dict]:
    """Gran Trígono: 3 planetas formando 3 trígonos cerrados, todos en el
    mismo elemento (fuego/tierra/aire/agua)."""
    available = [p for p in PATTERN_PLANETS if p in planet_signs]
    found = []
    seen = set()
    for trio in combinations(available, 3):
        a, b, c = trio
        if not _has_aspect(aspects, a, b, "trine"): continue
        if not _has_aspect(aspects, b, c, "trine"): continue
        if not _has_aspect(aspects, a, c, "trine"): continue
        elements = {SIGN_ELEMENT.get(_norm_sign(planet_signs[p].get("sign", "")), "") for p in trio}
        if len(elements) != 1 or "" in elements:
            continue
        key = tuple(sorted(trio))
        if key in seen:
            continue
        seen.add(key)
        found.append({
            "type": "grand_trine",
            "element": elements.pop(),
            "planets": sorted(trio),
        })
    return found


def detect_t_square(planet_signs: dict[str, dict], aspects: list[dict]) -> list[dict]:
    """T-Cuadrada: 2 planetas en oposición + un tercero en cuadratura a ambos.
    Los 3 deben estar en signos de la misma modalidad."""
    available = [p for p in PATTERN_PLANETS if p in planet_signs]
    found = []
    seen = set()
    for trio in combinations(available, 3):
        for apex_idx in range(3):
            apex = trio[apex_idx]
            others = [p for i, p in enumerate(trio) if i != apex_idx]
            if not _has_aspect(aspects, others[0], others[1], "opposition"): continue
            if not _has_aspect(aspects, apex, others[0], "square"): continue
            if not _has_aspect(aspects, apex, others[1], "square"): continue
            modalities = {SIGN_MODALITY.get(_norm_sign(planet_signs[p].get("sign", "")), "") for p in trio}
            if len(modalities) > 1 or "" in modalities:
                continue
            key = (apex, tuple(sorted(others)))
            if key in seen:
                continue
            seen.add(key)
            found.append({
                "type": "t_square",
                "modality": modalities.pop(),
                "apex": apex,
                "opposition": sorted(others),
                "planets": sorted(trio),
            })
            break
    return found


def detect_yod(planet_signs: dict[str, dict], aspects: list[dict]) -> list[dict]:
    """Yod (Dedo de Dios): 2 quincuncios convergiendo en un planeta + sextil
    entre los otros dos. Detecta también el quincunx con nombres alternos."""
    available = [p for p in PATTERN_PLANETS if p in planet_signs]
    found = []
    seen = set()

    def has_quincunx(p1, p2):
        return (_has_aspect(aspects, p1, p2, "quincunx")
                or _has_aspect(aspects, p1, p2, "inconjunct"))

    for trio in combinations(available, 3):
        for apex_idx in range(3):
            apex = trio[apex_idx]
            others = [p for i, p in enumerate(trio) if i != apex_idx]
            if not _has_aspect(aspects, others[0], others[1], "sextile"): continue
            if not has_quincunx(apex, others[0]): continue
            if not has_quincunx(apex, others[1]): continue
            key = (apex, tuple(sorted(others)))
            if key in seen:
                continue
            seen.add(key)
            found.append({
                "type": "yod",
                "apex": apex,
                "base": sorted(others),
                "planets": sorted(trio),
            })
            break
    return found


def detect_grand_cross(planet_signs: dict[str, dict], aspects: list[dict]) -> list[dict]:
    """Gran Cruz: 4 planetas con 4 cuadraturas + 2 oposiciones. Misma modalidad."""
    available = [p for p in PATTERN_PLANETS if p in planet_signs]
    found = []
    seen = set()
    for quad in combinations(available, 4):
        squares = 0
        oppositions = 0
        for p1, p2 in combinations(quad, 2):
            if _has_aspect(aspects, p1, p2, "square"):
                squares += 1
            elif _has_aspect(aspects, p1, p2, "opposition"):
                oppositions += 1
        if squares == 4 and oppositions == 2:
            modalities = {SIGN_MODALITY.get(_norm_sign(planet_signs[p].get("sign", "")), "") for p in quad}
            if len(modalities) == 1 and "" not in modalities:
                key = tuple(sorted(quad))
                if key not in seen:
                    seen.add(key)
                    found.append({
                        "type": "grand_cross",
                        "modality": modalities.pop(),
                        "planets": sorted(quad),
                    })
    return found


def detect_kite(planet_signs: dict[str, dict], aspects: list[dict]) -> list[dict]:
    """Kite (Cometa): Gran Trígono + cuarto planeta opuesto a uno de los
    vértices, formando 2 sextiles a los otros dos vértices."""
    grand_trines = detect_grand_trine(planet_signs, aspects)
    available = [p for p in PATTERN_PLANETS if p in planet_signs]
    found = []
    seen = set()
    for gt in grand_trines:
        trine_planets = gt["planets"]
        for tail in available:
            if tail in trine_planets:
                continue
            for apex in trine_planets:
                if not _has_aspect(aspects, apex, tail, "opposition"):
                    continue
                wings = [p for p in trine_planets if p != apex]
                if not _has_aspect(aspects, tail, wings[0], "sextile"): continue
                if not _has_aspect(aspects, tail, wings[1], "sextile"): continue
                key = tuple(sorted(trine_planets + [tail]))
                if key in seen:
                    continue
                seen.add(key)
                found.append({
                    "type": "kite",
                    "element": gt["element"],
                    "trine_apex": apex,
                    "wings": sorted(wings),
                    "tail": tail,
                    "planets": sorted(trine_planets + [tail]),
                })
                break
    return found


def detect_mystic_rectangle(planet_signs: dict[str, dict], aspects: list[dict]) -> list[dict]:
    """Rectángulo Místico: 4 planetas con 2 oposiciones + 2 trígonos + 2 sextiles."""
    available = [p for p in PATTERN_PLANETS if p in planet_signs]
    found = []
    seen = set()
    for quad in combinations(available, 4):
        trines = 0
        oppositions = 0
        sextiles = 0
        for p1, p2 in combinations(quad, 2):
            if _has_aspect(aspects, p1, p2, "trine"): trines += 1
            elif _has_aspect(aspects, p1, p2, "opposition"): oppositions += 1
            elif _has_aspect(aspects, p1, p2, "sextile"): sextiles += 1
        if trines == 2 and oppositions == 2 and sextiles == 2:
            key = tuple(sorted(quad))
            if key not in seen:
                seen.add(key)
                found.append({
                    "type": "mystic_rectangle",
                    "planets": sorted(quad),
                })
    return found


def detect_patterns(subject: Any, aspects: list[dict] | None = None) -> dict:
    """Detección integral de todos los patrones geométricos de una carta.

    Args:
      subject: AstrologicalSubjectModel de Kerykeion v5
      aspects: lista de aspectos pre-calculada. Si es None, los calcula con
               AspectsFactory.natal_aspects(subject).
    """
    from core.astrology.engine import _extract_point

    # Recolectar posiciones (signo + casa) por planeta
    planet_signs: dict[str, dict] = {}
    for p in PATTERN_PLANETS:
        raw = _extract_point(subject, p)
        if raw:
            planet_signs[p] = {
                "sign": raw.get("sign", ""),
                "house": raw.get("house", ""),
                "position": raw.get("position", 0),
            }

    # Aspectos: si no vienen, computamos con AspectsFactory v5
    if aspects is None:
        try:
            from kerykeion import AspectsFactory
            af = AspectsFactory(subject)
            raw_aspects = af.natal_aspects()
            aspects = []
            for asp in raw_aspects:
                if hasattr(asp, "model_dump"):
                    aspects.append(asp.model_dump())
                elif isinstance(asp, dict):
                    aspects.append(asp)
                else:
                    aspects.append({
                        "p1_name": getattr(asp, "p1_name", ""),
                        "p2_name": getattr(asp, "p2_name", ""),
                        "aspect": getattr(asp, "aspect", ""),
                        "orbit": getattr(asp, "orbit", 0),
                    })
        except Exception:
            aspects = []

    return {
        "stelliums": detect_stellium(planet_signs),
        "grand_trines": detect_grand_trine(planet_signs, aspects),
        "t_squares": detect_t_square(planet_signs, aspects),
        "yods": detect_yod(planet_signs, aspects),
        "grand_crosses": detect_grand_cross(planet_signs, aspects),
        "kites": detect_kite(planet_signs, aspects),
        "mystic_rectangles": detect_mystic_rectangle(planet_signs, aspects),
    }
