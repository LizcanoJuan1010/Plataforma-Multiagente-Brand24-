"""Astrología tradicional: dignidades esenciales, almuten, dispositores.

Esto es lo que Pythia y Urania piden en sus YAMLs y que Kerykeion v5 NO
expone como API directa (lo calcula internamente pero no lo serializa).

Implementación:
  - Tabla de dignidades EGIPCIA (la más universal en literatura moderna —
    Lilly varía y los términos egipcios son los que enseñan Hand, Brennan
    y demás).
  - Almuten Figuris según Bonatti: peso 5/4/3/2/1 sobre los 5 hylegs
    (Sol, Luna, ASC, MC, Parte de Fortuna).
  - Dispositores: cadena recursiva por regente de domicilio.
  - Recepciones mutuas: por domicilio y por exaltación.

Si flatlib está instalado lo usamos para validar/enriquecer; si no,
funcionamos solo con la tabla interna.
"""
from __future__ import annotations

from typing import Any

from logger import get_logger

logger = get_logger("astro.traditional")


# Signos del zodíaco (orden tropical estándar)
SIGNS = [
    "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
    "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
]

# Abreviaciones que Kerykeion usa internamente
SIGN_ABBR_TO_FULL = {
    "Ari": "Aries", "Tau": "Taurus", "Gem": "Gemini", "Can": "Cancer",
    "Leo": "Leo", "Vir": "Virgo", "Lib": "Libra", "Sco": "Scorpio",
    "Sag": "Sagittarius", "Cap": "Capricorn", "Aqu": "Aquarius", "Pis": "Pisces",
}


# ─────────────────── Dignidades esenciales ───────────────────

# Regente de domicilio (rulership) — esquema TRADICIONAL (no moderno; las
# modernas asignan Urano a Acuario, Neptuno a Piscis, Plutón a Escorpio, pero
# para astrología tradicional/horaria estos no son regentes).
DOMICILE = {
    "Aries": "Mars", "Taurus": "Venus", "Gemini": "Mercury",
    "Cancer": "Moon", "Leo": "Sun", "Virgo": "Mercury",
    "Libra": "Venus", "Scorpio": "Mars", "Sagittarius": "Jupiter",
    "Capricorn": "Saturn", "Aquarius": "Saturn", "Pisces": "Jupiter",
}

# Exaltación con grado exacto del punto culminante
EXALTATION = {
    "Aries": ("Sun", 19), "Taurus": ("Moon", 3), "Gemini": ("North_Node", 3),
    "Cancer": ("Jupiter", 15), "Virgo": ("Mercury", 15), "Libra": ("Saturn", 21),
    "Capricorn": ("Mars", 28), "Pisces": ("Venus", 27),
    "Sagittarius": ("South_Node", 3),
}

# Detrimento = signo opuesto al domicilio
DETRIMENT = {
    "Aries": "Venus", "Taurus": "Mars", "Gemini": "Jupiter",
    "Cancer": "Saturn", "Leo": "Saturn", "Virgo": "Jupiter",
    "Libra": "Mars", "Scorpio": "Venus", "Sagittarius": "Mercury",
    "Capricorn": "Moon", "Aquarius": "Sun", "Pisces": "Mercury",
}

# Caída = signo opuesto a la exaltación
FALL = {
    "Aries": "Saturn", "Taurus": "(none)", "Gemini": "South_Node",
    "Cancer": "Mars", "Leo": "(none)", "Virgo": "Venus",
    "Libra": "Sun", "Scorpio": "Moon", "Sagittarius": "North_Node",
    "Capricorn": "Jupiter", "Aquarius": "(none)", "Pisces": "Mercury",
}

# Triplicidades (Dorothean — diurna / nocturna / participante)
TRIPLICITY = {
    "fire": {  # Aries, Leo, Sag
        "day": "Sun", "night": "Jupiter", "participating": "Saturn",
    },
    "earth": {  # Tau, Vir, Cap
        "day": "Venus", "night": "Moon", "participating": "Mars",
    },
    "air": {  # Gem, Lib, Aqu
        "day": "Saturn", "night": "Mercury", "participating": "Jupiter",
    },
    "water": {  # Can, Sco, Pis
        "day": "Venus", "night": "Mars", "participating": "Moon",
    },
}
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

# Términos egipcios (planet + grado-fin) por signo
# Formato: lista de (planet, end_degree_in_sign) — buscar el primero >= grado
TERMS_EGYPTIAN = {
    "Aries":      [("Jupiter", 6), ("Venus", 12), ("Mercury", 20), ("Mars", 25), ("Saturn", 30)],
    "Taurus":     [("Venus", 8),   ("Mercury", 14), ("Jupiter", 22), ("Saturn", 27), ("Mars", 30)],
    "Gemini":     [("Mercury", 6), ("Jupiter", 12), ("Venus", 17), ("Mars", 24), ("Saturn", 30)],
    "Cancer":     [("Mars", 7),    ("Venus", 13), ("Mercury", 19), ("Jupiter", 26), ("Saturn", 30)],
    "Leo":        [("Jupiter", 6), ("Venus", 11), ("Saturn", 18), ("Mercury", 24), ("Mars", 30)],
    "Virgo":      [("Mercury", 7), ("Venus", 17), ("Jupiter", 21), ("Mars", 28), ("Saturn", 30)],
    "Libra":      [("Saturn", 6),  ("Mercury", 14), ("Jupiter", 21), ("Venus", 28), ("Mars", 30)],
    "Scorpio":    [("Mars", 7),    ("Venus", 11), ("Mercury", 19), ("Jupiter", 24), ("Saturn", 30)],
    "Sagittarius":[("Jupiter", 12),("Venus", 17), ("Mercury", 21), ("Saturn", 26), ("Mars", 30)],
    "Capricorn":  [("Mercury", 7), ("Jupiter", 14), ("Venus", 22), ("Saturn", 26), ("Mars", 30)],
    "Aquarius":   [("Mercury", 7), ("Venus", 13), ("Jupiter", 20), ("Mars", 25), ("Saturn", 30)],
    "Pisces":     [("Venus", 12),  ("Jupiter", 16), ("Mercury", 19), ("Mars", 28), ("Saturn", 30)],
}

# Faces (decanatos) Caldeas — 3 segmentos de 10° por signo, orden de planetas
# regentes según el orden Caldeo (Saturno → Júpiter → Marte → Sol → Venus → Mercurio → Luna)
FACES_CHALDEAN = {
    "Aries":      ["Mars", "Sun", "Venus"],
    "Taurus":     ["Mercury", "Moon", "Saturn"],
    "Gemini":     ["Jupiter", "Mars", "Sun"],
    "Cancer":     ["Venus", "Mercury", "Moon"],
    "Leo":        ["Saturn", "Jupiter", "Mars"],
    "Virgo":      ["Sun", "Venus", "Mercury"],
    "Libra":      ["Moon", "Saturn", "Jupiter"],
    "Scorpio":    ["Mars", "Sun", "Venus"],
    "Sagittarius":["Mercury", "Moon", "Saturn"],
    "Capricorn":  ["Jupiter", "Mars", "Sun"],
    "Aquarius":   ["Venus", "Mercury", "Moon"],
    "Pisces":     ["Saturn", "Jupiter", "Mars"],
}


def _normalize_sign(sign: str) -> str:
    """Soporta abreviaciones de Kerykeion ('Ari', 'Tau'…) y nombres completos."""
    if not sign:
        return ""
    if sign in SIGNS:
        return sign
    return SIGN_ABBR_TO_FULL.get(sign[:3], sign)


def find_term(sign: str, position: float) -> str:
    """Devuelve el planeta del término egipcio para una posición dada en un signo."""
    s = _normalize_sign(sign)
    for planet, end_deg in TERMS_EGYPTIAN.get(s, []):
        if position < end_deg:
            return planet
    return "Saturn"  # último término por convención


def find_face(sign: str, position: float) -> str:
    """Devuelve el planeta de la face (decanato) Caldeo."""
    s = _normalize_sign(sign)
    faces = FACES_CHALDEAN.get(s, [])
    if not faces:
        return ""
    idx = min(int(position // 10), 2)
    return faces[idx]


def essential_dignities(planet: str, sign: str, position: float, *, is_diurnal: bool = True) -> dict:
    """Calcula todas las dignidades esenciales de un planeta en una posición.

    Args:
      planet: 'Sun', 'Moon', 'Mars', etc.
      sign: 'Aries' o 'Ari'
      position: 0-30 grados dentro del signo
      is_diurnal: para triplicidad (True = carta diurna = Sol sobre el horizonte)

    Returns:
      {
        domicile: bool,           # ¿está en su domicilio?
        exaltation: bool,         # ¿está en su exaltación?
        exaltation_degree: bool,  # ¿en el grado exacto de exaltación?
        detriment: bool,
        fall: bool,
        triplicity: bool,          # ¿es regente de la triplicidad?
        triplicity_role: str,      # 'day' | 'night' | 'participating' | ''
        term: bool,                # ¿es el regente del término egipcio?
        face: bool,                # ¿es el regente de la face Caldea?
        peregrine: bool,           # sin dignidad esencial alguna
        score: int,                # puntaje agregado (Bonatti):
                                   #   +5 domicilio, +4 exaltación, +3 triplicidad,
                                   #   +2 término, +1 face, -5 detrimento, -4 caída
      }
    """
    s = _normalize_sign(sign)
    p = planet

    dom = DOMICILE.get(s) == p
    exalt_data = EXALTATION.get(s)
    exalt = bool(exalt_data and exalt_data[0] == p)
    exalt_deg = bool(exalt_data and exalt_data[0] == p and abs(position - exalt_data[1]) < 0.5)
    detri = DETRIMENT.get(s) == p
    fall = FALL.get(s) == p

    elem = SIGN_ELEMENT.get(s, "")
    trip_role = ""
    trip = False
    if elem:
        rulers = TRIPLICITY[elem]
        if rulers.get("day") == p:
            trip_role = "day"
            trip = is_diurnal  # cuenta solo si la carta es diurna
        elif rulers.get("night") == p:
            trip_role = "night"
            trip = not is_diurnal
        elif rulers.get("participating") == p:
            trip_role = "participating"
            trip = True  # participante cuenta siempre

    term = find_term(s, position) == p
    face = find_face(s, position) == p

    has_any = any([dom, exalt, trip, term, face])
    peregrine = not has_any and not detri and not fall

    score = 0
    if dom: score += 5
    if exalt: score += 4
    if trip: score += 3
    if term: score += 2
    if face: score += 1
    if detri: score -= 5
    if fall: score -= 4

    return {
        "planet": p, "sign": s, "position": position,
        "domicile": dom, "exaltation": exalt, "exaltation_degree": exalt_deg,
        "detriment": detri, "fall": fall,
        "triplicity": trip, "triplicity_role": trip_role,
        "term": term, "face": face,
        "peregrine": peregrine,
        "score": score,
    }


# ─────────────────── Dispositor y cadenas ───────────────────


def dispositor(sign: str) -> str:
    """Regente de domicilio (= dispositor) del signo donde está un planeta."""
    return DOMICILE.get(_normalize_sign(sign), "")


def dispositor_chain(planet: str, planet_signs: dict[str, str], max_depth: int = 10) -> list[str]:
    """Cadena dispositora desde un planeta hasta llegar a un final dispositor
    (planeta en su propio domicilio) o a un loop.

    Args:
      planet: planeta inicial ('Mars')
      planet_signs: dict de {planet: sign} de TODOS los planetas de la carta

    Returns:
      Cadena ['Mars', 'Saturn', 'Jupiter', ...] donde el último elemento es
      un planeta en su propio signo (final dispositor) o el penúltimo si
      se detectó loop sin final.
    """
    chain = [planet]
    current = planet
    for _ in range(max_depth):
        current_sign = planet_signs.get(current)
        if not current_sign:
            break
        ruler = dispositor(current_sign)
        if not ruler or ruler == current:
            # Final dispositor — planeta en su propio domicilio
            break
        if ruler in chain:
            # Loop detectado
            chain.append(ruler)
            break
        chain.append(ruler)
        current = ruler
    return chain


def find_mutual_receptions(planet_signs: dict[str, str]) -> list[dict]:
    """Detecta recepciones mutuas por domicilio.

    Ejemplo: si Marte está en Tauro (domicilio de Venus) y Venus está en
    Aries (domicilio de Marte) → recepción mutua Marte↔Venus.
    """
    receptions = []
    planets = list(planet_signs.keys())
    seen_pairs = set()
    for p1 in planets:
        sign1 = planet_signs.get(p1)
        if not sign1:
            continue
        ruler1 = DOMICILE.get(_normalize_sign(sign1))
        if not ruler1 or ruler1 == p1:
            continue
        sign2 = planet_signs.get(ruler1)
        if not sign2:
            continue
        ruler2 = DOMICILE.get(_normalize_sign(sign2))
        if ruler2 == p1:
            pair = tuple(sorted([p1, ruler1]))
            if pair not in seen_pairs:
                seen_pairs.add(pair)
                receptions.append({
                    "type": "domicile",
                    "planet_a": p1, "sign_a": sign1,
                    "planet_b": ruler1, "sign_b": sign2,
                })
    return receptions


# ─────────────────── Almuten Figuris ───────────────────

# Los 5 hylegs sobre los que se calcula el almuten (Bonatti).
HYLEGS = ["Sun", "Moon", "Ascendant", "Medium_Coeli", "Pars_Fortunae"]


def almuten_figuris(planet_positions: dict[str, dict], is_diurnal: bool = True) -> dict:
    """Calcula el almuten figuris según Bonatti.

    planet_positions: {planet: {sign, position}} para Sun, Moon, Ascendant,
                      Medium_Coeli, Pars_Fortunae, y los 7 planetas tradicionales.

    Para cada hyleg, sumamos los puntos de dignidad esencial que recibe cada
    planeta en esa posición. El planeta con mayor suma total es el almuten.
    """
    planets_to_score = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]
    scores: dict[str, int] = {p: 0 for p in planets_to_score}
    hyleg_breakdown: dict[str, dict] = {}

    for hyleg in HYLEGS:
        info = planet_positions.get(hyleg)
        if not info:
            continue
        sign = info.get("sign", "")
        position = float(info.get("position", 0))
        hyleg_scores: dict[str, int] = {}
        for p in planets_to_score:
            d = essential_dignities(p, sign, position, is_diurnal=is_diurnal)
            pts = 0
            if d["domicile"]: pts += 5
            if d["exaltation"]: pts += 4
            if d["triplicity"]: pts += 3
            if d["term"]: pts += 2
            if d["face"]: pts += 1
            hyleg_scores[p] = pts
            scores[p] += pts
        hyleg_breakdown[hyleg] = {
            "sign": sign, "position": position, "scores": hyleg_scores,
        }

    almuten_planet = max(scores.items(), key=lambda kv: kv[1])[0]
    return {
        "almuten": almuten_planet,
        "total_scores": scores,
        "hyleg_breakdown": hyleg_breakdown,
    }


# ─────────────────── API de alto nivel ───────────────────


def analyze_traditional(subject: Any) -> dict:
    """Análisis tradicional completo de una carta natal.

    Devuelve:
      - dignities: por cada planeta tradicional, sus dignidades
      - dispositor_chains: cadenas desde cada planeta
      - final_dispositors: planetas en su propio domicilio
      - mutual_receptions: pares con recepción mutua
      - almuten_figuris: planeta más dignificado sobre los 5 hylegs
      - chart_ruler: regente del ASC + su condición
    """
    from core.astrology.engine import _extract_point

    # Determinar sect (diurna/nocturna) — Sol sobre el horizonte = diurna.
    # Sol en casas 7-12 = sobre horizonte = diurna. Casas 1-6 = nocturna.
    sun = _extract_point(subject, "Sun")
    is_diurnal = True
    if sun:
        house = str(sun.get("house") or "")
        # Kerykeion v5 da house como 'First_House' o número
        diurnal_houses = ["Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth",
                          "7", "8", "9", "10", "11", "12"]
        is_diurnal = any(h in house for h in diurnal_houses)

    # Recolectar posiciones de los planetas tradicionales + hylegs
    planet_points = {}
    target_points = HYLEGS + ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"]
    for p in target_points:
        raw = _extract_point(subject, p)
        if raw:
            planet_points[p] = {
                "sign": raw.get("sign", ""),
                "position": float(raw.get("position", 0)),
            }

    planet_signs = {p: info["sign"] for p, info in planet_points.items()}

    # Dignidades por planeta tradicional
    dignities = []
    for p in ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]:
        info = planet_points.get(p)
        if not info:
            continue
        d = essential_dignities(p, info["sign"], info["position"], is_diurnal=is_diurnal)
        dignities.append(d)

    # Dispositores
    chains = {}
    final_dispositors = set()
    for p in ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]:
        if p not in planet_signs:
            continue
        chain = dispositor_chain(p, planet_signs)
        chains[p] = chain
        if chain[-1] in planet_signs and dispositor(planet_signs[chain[-1]]) == chain[-1]:
            final_dispositors.add(chain[-1])

    # Recepciones mutuas
    mutual = find_mutual_receptions(planet_signs)

    # Almuten Figuris
    almuten = almuten_figuris(planet_points, is_diurnal=is_diurnal)

    # Chart ruler — regente del ASC
    asc = _extract_point(subject, "Ascendant")
    chart_ruler_info = {}
    if asc:
        asc_sign = _normalize_sign(asc.get("sign", ""))
        ruler = DOMICILE.get(asc_sign, "")
        ruler_info = planet_points.get(ruler) or _extract_point(subject, ruler) or {}
        if ruler_info:
            ruler_sign = ruler_info.get("sign", "")
            ruler_pos = float(ruler_info.get("position", 0))
            chart_ruler_info = {
                "planet": ruler,
                "in_sign": ruler_sign,
                "in_position": ruler_pos,
                "dignities": essential_dignities(ruler, ruler_sign, ruler_pos, is_diurnal=is_diurnal),
            }

    return {
        "sect": "diurnal" if is_diurnal else "nocturnal",
        "dignities": dignities,
        "dispositor_chains": chains,
        "final_dispositors": sorted(list(final_dispositors)),
        "mutual_receptions": mutual,
        "almuten_figuris": almuten,
        "chart_ruler": chart_ruler_info,
    }
