"""Partes Árabes (Lots).

Kerykeion v5 ya calcula Pars_Fortunae, Pars_Spiritus, Pars_Amoris y Pars_Fidei
si las pides en `active_points`. Acá:
  1. Las leemos del subject (cuando vienen activadas).
  2. Calculamos partes adicionales que Kerykeion NO entrega:
     - Parte de la Necesidad (Pars Necessitatis)
     - Parte de la Victoria (Pars Victoriae)
     - Parte del Coraje (Pars Audaciae)
     - Parte de la Catástrofe (Pars Catastrophae)
     - Parte del Matrimonio (Pars Matrimonii)
     - Parte de la Muerte (Pars Mortis)
     - Parte del Padre / Madre / Hermanos / Hijos

Fórmula clásica diurna: punto = Asc + Significador_diurno - Significador_nocturno
Para nocturna se invierten los dos significadores (regla de Paul de Alejandría).
"""
from __future__ import annotations

from typing import Any


# (formula_components, diurnal_inverts_at_night)
# Cada fórmula es (ascendant + a - b)
# El orden importa: a se suma, b se resta. Para carta nocturna, swap (a, b)
# si la parte tiene sect.
ARABIC_PARTS_FORMULAS: dict[str, dict] = {
    "Pars_Fortunae": {
        "spanish": "Parte de Fortuna",
        "asc_plus": "Moon", "asc_minus": "Sun",
        "inverts_at_night": True,
        "domain": "Cuerpo, salud, recursos materiales, suerte tangible.",
    },
    "Pars_Spiritus": {
        "spanish": "Parte del Espíritu",
        "asc_plus": "Sun", "asc_minus": "Moon",
        "inverts_at_night": True,
        "domain": "Alma, propósito espiritual, dirección consciente.",
    },
    "Pars_Amoris": {
        "spanish": "Parte del Amor / Eros",
        "asc_plus": "Venus", "asc_minus": "Sun",
        "inverts_at_night": False,
        "domain": "Naturaleza y dinámica del amor, atracción profunda.",
    },
    "Pars_Necessitatis": {
        "spanish": "Parte de la Necesidad",
        "asc_plus": "Mercury", "asc_minus": "Saturn",
        "inverts_at_night": True,
        "domain": "Lo que la vida impone — restricciones y deberes.",
    },
    "Pars_Victoriae": {
        "spanish": "Parte de la Victoria",
        "asc_plus": "Jupiter", "asc_minus": "Spirit",  # ojo: requiere Spirit calculada
        "inverts_at_night": True,
        "domain": "Triunfos, reconocimiento, gloria pública.",
    },
    "Pars_Audaciae": {
        "spanish": "Parte del Coraje",
        "asc_plus": "Mars", "asc_minus": "Fortune",  # requiere Fortune calculada
        "inverts_at_night": True,
        "domain": "Coraje, intrepidez, capacidad de tomar riesgos.",
    },
    "Pars_Catastrophae": {
        "spanish": "Parte de la Catástrofe",
        "asc_plus": "Uranus", "asc_minus": "Sun",
        "inverts_at_night": False,
        "domain": "Eventos disruptivos súbitos, crisis transformadoras.",
    },
    "Pars_Matrimonii": {
        "spanish": "Parte del Matrimonio",
        "asc_plus": "Descendant", "asc_minus": "Venus",
        "inverts_at_night": False,
        "domain": "Pareja estable, contrato relacional formal.",
    },
    "Pars_Mortis": {
        "spanish": "Parte de la Muerte",
        "asc_plus": "Saturn", "asc_minus": "Moon",
        "inverts_at_night": False,
        "domain": "Transformaciones radicales, ciclos terminales.",
    },
    "Pars_Patris": {
        "spanish": "Parte del Padre",
        "asc_plus": "Sun", "asc_minus": "Saturn",
        "inverts_at_night": True,
        "domain": "Relación con figura paterna, autoridad masculina.",
    },
    "Pars_Matris": {
        "spanish": "Parte de la Madre",
        "asc_plus": "Moon", "asc_minus": "Venus",
        "inverts_at_night": True,
        "domain": "Relación con figura materna, cuidado emocional.",
    },
    "Pars_Filiorum": {
        "spanish": "Parte de los Hijos",
        "asc_plus": "Jupiter", "asc_minus": "Saturn",
        "inverts_at_night": False,
        "domain": "Descendencia, creatividad procreadora.",
    },
}

# Signos del zodíaco (mismo orden que traditional.py)
SIGNS = [
    "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
    "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
]


def _abs_pos(point: dict | None) -> float | None:
    """Posición absoluta 0-360° de un punto."""
    if not point:
        return None
    val = point.get("abs_pos") or point.get("absolute_position")
    if val is None:
        return None
    try:
        return float(val) % 360
    except (TypeError, ValueError):
        return None


def _sign_and_degree(abs_pos: float) -> tuple[str, float, int]:
    """abs_pos 0-360° → (sign_name, position_in_sign, sign_index)."""
    abs_pos = abs_pos % 360
    idx = int(abs_pos // 30)
    pos_in = abs_pos - idx * 30
    return SIGNS[idx], round(pos_in, 2), idx + 1


def _house_for_position(abs_pos: float, houses_cusps: list[float]) -> str:
    """Determina la casa de una posición dada usando las cuspides.

    houses_cusps: lista de 12 floats con la posición absoluta de cada cúspide
    (la primera = ASC, la décima = MC).
    """
    if not houses_cusps or len(houses_cusps) != 12:
        return ""
    abs_pos = abs_pos % 360
    for i in range(12):
        start = houses_cusps[i] % 360
        end = houses_cusps[(i + 1) % 12] % 360
        # La casa cruza 0° si start > end
        if start < end:
            if start <= abs_pos < end:
                return f"House_{i + 1}"
        else:
            if abs_pos >= start or abs_pos < end:
                return f"House_{i + 1}"
    return ""


def calculate_parts(subject: Any) -> dict:
    """Calcula todas las partes árabes para un subject.

    Returns:
      {
        "is_diurnal": bool,
        "parts": [
          {
            "name": "Pars_Fortunae", "spanish": "Parte de Fortuna",
            "sign": "Libra", "position": 12.5, "abs_pos": 192.5,
            "house": "House_5",
            "domain": "...",
            "source": "kerykeion" | "computed",
          },
          ...
        ]
      }
    """
    from core.astrology.engine import _extract_point

    # Diurnal vs nocturnal — Sol en casas 7-12 = diurna.
    sun = _extract_point(subject, "Sun")
    is_diurnal = True
    if sun:
        house = str(sun.get("house") or "")
        nocturnal_keys = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth",
                          "1", "2", "3", "4", "5", "6"]
        if any(k in house for k in nocturnal_keys):
            is_diurnal = False

    # Recolectar puntos base
    points: dict[str, dict] = {}
    for name in ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn",
                 "Uranus", "Neptune", "Pluto",
                 "Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli"]:
        raw = _extract_point(subject, name)
        if raw:
            points[name] = raw

    asc_pos = _abs_pos(points.get("Ascendant"))
    if asc_pos is None:
        return {"is_diurnal": is_diurnal, "parts": []}

    # Recolectar cúspides de casas — necesarias para asignar la casa a cada parte
    houses_cusps: list[float] = []
    house_words = ["first", "second", "third", "fourth", "fifth", "sixth",
                   "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"]
    for i, word in enumerate(house_words, start=1):
        for acc in [f"house_{i}", f"{word}_house"]:
            v = getattr(subject, acc, None)
            if v is None:
                continue
            if hasattr(v, "model_dump"):
                v = v.model_dump()
            elif hasattr(v, "dict"):
                v = v.dict()
            elif hasattr(v, "__dict__"):
                v = dict(v.__dict__)
            if isinstance(v, dict):
                pos = v.get("abs_pos") or v.get("absolute_position") or v.get("position") or 0
                houses_cusps.append(float(pos))
                break

    # Calcular cada parte. Hay 2 pasadas porque Pars_Victoriae depende de
    # Pars_Spiritus y Pars_Audaciae depende de Pars_Fortunae — la pasada 2
    # las completa.
    computed_pos: dict[str, float] = {}

    def resolve_significator(name: str) -> float | None:
        """Resuelve el abs_pos de cualquier nombre que aparezca en las fórmulas."""
        # Aliases
        if name == "Fortune":
            return computed_pos.get("Pars_Fortunae")
        if name == "Spirit":
            return computed_pos.get("Pars_Spiritus")
        # Punto natal
        raw = points.get(name)
        return _abs_pos(raw) if raw else None

    parts_output = []
    for name, spec in ARABIC_PARTS_FORMULAS.items():
        # ¿Ya viene calculada por Kerykeion?
        existing = _extract_point(subject, name)
        if existing and existing.get("abs_pos") is not None:
            abs_p = _abs_pos(existing) or 0.0
            computed_pos[name] = abs_p
            sign, pos_in, _ = _sign_and_degree(abs_p)
            parts_output.append({
                "name": name,
                "spanish": spec["spanish"],
                "sign": sign,
                "position": pos_in,
                "abs_pos": round(abs_p, 2),
                "house": existing.get("house") or _house_for_position(abs_p, houses_cusps),
                "domain": spec["domain"],
                "source": "kerykeion",
            })
            continue

        # Cálculo manual
        a_pos = resolve_significator(spec["asc_plus"])
        b_pos = resolve_significator(spec["asc_minus"])
        if a_pos is None or b_pos is None:
            continue
        if not is_diurnal and spec["inverts_at_night"]:
            a_pos, b_pos = b_pos, a_pos
        abs_p = (asc_pos + a_pos - b_pos) % 360
        computed_pos[name] = abs_p
        sign, pos_in, _ = _sign_and_degree(abs_p)
        parts_output.append({
            "name": name,
            "spanish": spec["spanish"],
            "sign": sign,
            "position": pos_in,
            "abs_pos": round(abs_p, 2),
            "house": _house_for_position(abs_p, houses_cusps),
            "domain": spec["domain"],
            "source": "computed",
        })

    return {
        "is_diurnal": is_diurnal,
        "parts": parts_output,
    }
