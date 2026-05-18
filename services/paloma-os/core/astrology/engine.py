"""Engine v5: wrapper único sobre Kerykeion v5 factories.

Responsabilidades:
  - `build_subject(profile)`: construye AstrologicalSubjectModel desde el
    formato dict que usa el resto de la app (birth_profile de Mongo).
  - `subject_to_dict(s)`: serializa el modelo Kerykeion a un dict JSON-friendly
    con shape ESTABLE — el frontend y los LLM dependen de la forma exacta.
  - `natal_chart_data` / `synastry_chart_data` / `transit_chart_data`:
    wrappers sobre ChartDataFactory que devuelven el bundle oficial v5 (que
    ya incluye distribuciones por elemento/modalidad/cuadrante).

NO se exponen aspectos individuales aquí — están en `aspects.py` / `synastry.py`
para mantener este módulo enfocado en "construcción de sujetos".

Active points por default: incluimos lo que los YAMLs de los agentes piden
explícitamente (Urania pide Lilith, Parte de Fortuna, Quirón, Nodos; Kronos
pide Vertex; Gaia pide estrellas fijas relevantes).
"""
from __future__ import annotations

import json
from typing import Any

from logger import get_logger

from core.astrology.timezones import resolve_timezone

logger = get_logger("astro.engine")

try:
    from kerykeion import AstrologicalSubjectFactory, ChartDataFactory
    from kerykeion.schemas.kr_models import AstrologicalSubjectModel
    KERYKEION_V5_AVAILABLE = True
except ImportError:  # pragma: no cover
    KERYKEION_V5_AVAILABLE = False
    logger.warning("[Astro/engine] Kerykeion v5 no disponible")


# Active points por default: el set que los prompts de Urania/Kronos/Gaia
# necesitan SIEMPRE. Si un caller quiere menos (ej. tránsitos rápidos) pasa
# `active_points=` explícito a build_subject.
DEFAULT_ACTIVE_POINTS = [
    # Luminarias + planetas
    "Sun", "Moon", "Mercury", "Venus", "Mars",
    "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
    # Nodos lunares (Norte y Sur, media + verdadera)
    "Mean_North_Lunar_Node", "True_North_Lunar_Node",
    # Asteroides + Quirón
    "Chiron", "Mean_Lilith", "True_Lilith",
    # Puntos sensibles
    "Pars_Fortunae", "Pars_Spiritus",
    "Vertex", "Anti_Vertex",
    # Ángulos
    "Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli",
]

# Set reducido para tránsitos / horaria / daily — sin asteroides menores
# para mantener latencia baja en queries en tiempo real.
LIGHT_ACTIVE_POINTS = [
    "Sun", "Moon", "Mercury", "Venus", "Mars",
    "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
    "Mean_North_Lunar_Node", "Chiron",
    "Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli",
]


def _profile_to_dt_parts(profile: dict) -> tuple[int, int, int, int, int]:
    """birth_date 'YYYY-MM-DD' + birth_time 'HH:MM' → (year, month, day, hour, minute)."""
    bd = profile.get("birth_date") or ""
    bt = profile.get("birth_time") or "12:00"
    try:
        y, m, d = (int(x) for x in bd.split("-"))
    except (ValueError, AttributeError):
        raise ValueError(f"birth_date inválido: {bd!r}")
    try:
        hh, mm = (int(x) for x in bt.split(":"))
    except (ValueError, AttributeError):
        raise ValueError(f"birth_time inválido: {bt!r}")
    return y, m, d, hh, mm


def build_subject(
    profile: dict,
    *,
    active_points: list[str] | None = None,
    name_override: str | None = None,
    houses_system: str = "P",  # Placidus
    zodiac_type: str = "Tropical",
):
    """Construye AstrologicalSubjectModel desde un birth_profile (dict).

    profile shape esperada (del módulo astrology_storage):
      {
        "name": "Juan",
        "birth_date": "1995-06-15",
        "birth_time": "14:30",
        "birth_place": "Bogotá, Colombia",   # solo informativo
        "lat": 4.711, "lng": -74.072,
        "tz_str": "America/Bogota",          # opcional — resolvemos si falta
        ...
      }

    Reglas:
      - Si lat/lng vienen → online=False (sin geocoding network call).
      - Si tz_str falta o es None → timezonefinder offline.
      - active_points default DEFAULT_ACTIVE_POINTS (Lilith, Vertex, Pars
        Fortunae, asteroides estándar incluidos).
    """
    if not KERYKEION_V5_AVAILABLE:
        raise RuntimeError("Kerykeion v5 no disponible (revisar requirements.txt)")

    y, mo, d, h, mi = _profile_to_dt_parts(profile)
    lat = profile.get("lat")
    lng = profile.get("lng")
    tz = profile.get("tz_str") or resolve_timezone(lat, lng)
    name = name_override or profile.get("name") or "Consultante"
    city = profile.get("birth_place") or "Location"

    points = active_points if active_points is not None else DEFAULT_ACTIVE_POINTS

    # Si tenemos lat/lng → siempre offline. Si no, fallback online (Kerykeion
    # geocode vía geonames si geonames_username está; sin él, lanza warning
    # y usa fallback). Suprimimos la advertencia para no contaminar logs.
    if lat is not None and lng is not None:
        return AstrologicalSubjectFactory.from_birth_data(
            name=name,
            year=y, month=mo, day=d, hour=h, minute=mi,
            lat=float(lat), lng=float(lng), tz_str=tz,
            city=city,
            online=False,
            zodiac_type=zodiac_type,
            houses_system_identifier=houses_system,
            active_points=points,
            calculate_lunar_phase=True,
            suppress_geonames_warning=True,
        )
    # Fallback online (solo si caller no aportó coords — caso edge)
    logger.warning(
        f"[Astro/engine] build_subject sin lat/lng para {name!r} — "
        f"intentando geocoding online; preferir pasar coordenadas."
    )
    return AstrologicalSubjectFactory.from_birth_data(
        name=name,
        year=y, month=mo, day=d, hour=h, minute=mi,
        city=city,
        zodiac_type=zodiac_type,
        houses_system_identifier=houses_system,
        active_points=points,
        calculate_lunar_phase=True,
        suppress_geonames_warning=True,
    )


def build_subject_for_moment(
    *,
    year: int, month: int, day: int, hour: int, minute: int,
    lat: float, lng: float, tz_str: str | None = None,
    name: str = "Moment",
    active_points: list[str] | None = None,
    houses_system: str = "P",
):
    """Variante para construir un Subject sobre un momento arbitrario (no un
    profile humano). Usado por tránsitos, horaria, ingresos, retornos."""
    if not KERYKEION_V5_AVAILABLE:
        raise RuntimeError("Kerykeion v5 no disponible")
    tz = tz_str or resolve_timezone(lat, lng)
    points = active_points if active_points is not None else LIGHT_ACTIVE_POINTS
    return AstrologicalSubjectFactory.from_birth_data(
        name=name,
        year=year, month=month, day=day, hour=hour, minute=minute,
        lat=float(lat), lng=float(lng), tz_str=tz,
        city="Moment",
        online=False,
        houses_system_identifier=houses_system,
        active_points=points,
        calculate_lunar_phase=True,
        suppress_geonames_warning=True,
    )


# ─────────────────────── Serialización ───────────────────────

# Mapping de los nombres internos de Kerykeion v5 a las keys que el frontend
# y el shape JSON legacy esperan. v4 usaba snake_case → v5 mantiene mayoría
# pero algunos puntos cambian (ej. "Mean_North_Lunar_Node" vs "mean_node").
# Hacemos el mapping aquí para preservar compat con el SVG renderer y los
# parsers del LLM.
_V5_TO_V4_PLANET_NAMES = {
    "Sun": "sun", "Moon": "moon", "Mercury": "mercury", "Venus": "venus",
    "Mars": "mars", "Jupiter": "jupiter", "Saturn": "saturn",
    "Uranus": "uranus", "Neptune": "neptune", "Pluto": "pluto",
    "Chiron": "chiron",
    "Mean_North_Lunar_Node": "mean_node",
    "True_North_Lunar_Node": "true_node",
    "Mean_South_Lunar_Node": "mean_south_node",
    "True_South_Lunar_Node": "true_south_node",
    "Mean_Lilith": "mean_lilith",
    "True_Lilith": "true_lilith",
    "Pars_Fortunae": "pars_fortunae",
    "Pars_Spiritus": "pars_spiritus",
    "Vertex": "vertex", "Anti_Vertex": "anti_vertex",
    "Ascendant": "ascendant",
    "Medium_Coeli": "medium_coeli",
    "Descendant": "descendant",
    "Imum_Coeli": "imum_coeli",
}


def _extract_point(subject: Any, internal_name: str) -> dict | None:
    """Lee un punto astrológico del modelo Kerykeion v5.

    v5 expone los puntos como attrs en lowercase + underscores (ej. ``s.sun``,
    ``s.mean_north_lunar_node``). Soporta diccionarios planos y modelos
    pydantic uniformemente vía dict() / .__dict__.
    """
    # Intentar varios accessors comunes:
    candidates = [
        internal_name.lower(),                # ej. "sun"
        _V5_TO_V4_PLANET_NAMES.get(internal_name, "").lower(),
        internal_name.replace(" ", "_").lower(),
    ]
    for accessor in candidates:
        if not accessor:
            continue
        val = getattr(subject, accessor, None)
        if val is None:
            continue
        # Puede venir como pydantic model — convertir a dict
        if hasattr(val, "model_dump"):
            return val.model_dump()
        if hasattr(val, "dict"):
            return val.dict()
        if isinstance(val, dict):
            return val
        # Como último recurso: intentar __dict__
        if hasattr(val, "__dict__"):
            return dict(val.__dict__)
    return None


# Kerykeion v5 expone el signo como abreviación de 3 letras ("Gem", "Sco",
# "Cap", ...). El frontend espera el nombre completo English ("Gemini",
# "Scorpio", "Capricorn") para mapear elementos/modalidades. Expandimos acá
# para no obligar al frontend a duplicar el dict.
_KER_SIGN_ABBREV_TO_FULL = {
    "Ari": "Aries", "Tau": "Taurus", "Gem": "Gemini", "Can": "Cancer",
    "Leo": "Leo", "Vir": "Virgo", "Lib": "Libra", "Sco": "Scorpio",
    "Sag": "Sagittarius", "Cap": "Capricorn", "Aqu": "Aquarius", "Pis": "Pisces",
}


def _expand_sign(raw_sign: Any) -> str:
    """Devuelve el nombre completo del signo (English) o '' si no se pudo
    determinar. Tolerante a:
      - Abreviaciones de Kerykeion ("Gem" → "Gemini").
      - Nombres ya completos ("Gemini" → "Gemini").
      - Caso vacío / None.
    """
    if not raw_sign:
        return ""
    s = str(raw_sign).strip()
    return _KER_SIGN_ABBREV_TO_FULL.get(s, s)


def _serialize_point(raw: dict | None, default_name: str) -> dict | None:
    """Normaliza un punto al shape estable que usa el frontend."""
    if not raw:
        return None
    pos = raw.get("position") or raw.get("longitude") or raw.get("lon") or 0
    abs_pos = raw.get("abs_pos") or raw.get("absolute_position") or pos
    return {
        "name": raw.get("name") or default_name,
        "sign": _expand_sign(raw.get("sign") or raw.get("zodiac_sign")),
        # Kerykeion v5 ya provee element/quality directamente. Los exponemos
        # para que widgets futuros no tengan que mapearlos desde el signo.
        "element": (raw.get("element") or "").lower() or None,
        "quality": (raw.get("quality") or "").lower() or None,
        "position": round(float(pos), 2),
        "abs_pos": round(float(abs_pos), 2),
        "house": raw.get("house") or raw.get("house_name") or "",
        "retrograde": bool(raw.get("retrograde", False)),
        "speed": raw.get("speed") if raw.get("speed") is not None else None,
    }


def subject_to_dict(subject: Any, *, include_minor_points: bool = True) -> dict:
    """Serializa un AstrologicalSubjectModel a un dict JSON-friendly.

    Shape estable (compat con frontend SVG renderer y prompts):
      {
        "name": str, "birth_date": "YYYY-MM-DD", "birth_time": "HH:MM",
        "city": str,
        "planets": {sun, moon, ..., pluto, chiron, mean_node, ...},
        "houses": {house_1, ..., house_12: {sign, position}},
        "zodiac_type": "Tropical", "house_system": "Placidus",
        "lunar_phase": {...} (si calculate_lunar_phase=True),
      }

    `include_minor_points=False` omite Lilith/Vertex/Pars/asteroides para
    payloads ligeros (tránsitos, daily).
    """
    if subject is None:
        return {}

    # Metadata básica
    year = getattr(subject, "year", 0)
    month = getattr(subject, "month", 0)
    day = getattr(subject, "day", 0)
    hour = getattr(subject, "hour", 0)
    minute = getattr(subject, "minute", 0)
    name = getattr(subject, "name", "Subject")
    city = getattr(subject, "city", "") or ""
    zodiac_type = getattr(subject, "zodiac_type", "Tropical")
    houses_system_name = getattr(subject, "houses_system_name", "Placidus")

    # Planetas principales (siempre)
    main = [
        "Sun", "Moon", "Mercury", "Venus", "Mars",
        "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
        "Chiron", "Mean_North_Lunar_Node",
    ]
    minor = [
        "True_North_Lunar_Node",
        "Mean_Lilith", "True_Lilith",
        "Pars_Fortunae", "Pars_Spiritus",
        "Vertex", "Anti_Vertex",
    ]
    angles = ["Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli"]

    point_list = main + (minor if include_minor_points else []) + angles
    planets: dict[str, dict] = {}
    for internal in point_list:
        v4_key = _V5_TO_V4_PLANET_NAMES.get(internal, internal.lower())
        raw = _extract_point(subject, internal)
        serialized = _serialize_point(raw, v4_key)
        if serialized:
            planets[v4_key] = serialized

    # Casas: v5 expone first_house..twelfth_house O house_1..house_12 según versión.
    house_words = [
        "first", "second", "third", "fourth", "fifth", "sixth",
        "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth",
    ]
    houses: dict[str, dict] = {}
    for i, word in enumerate(house_words, start=1):
        candidates = [f"house_{i}", f"{word}_house"]
        for acc in candidates:
            val = getattr(subject, acc, None)
            if val is None:
                continue
            if hasattr(val, "model_dump"):
                val = val.model_dump()
            elif hasattr(val, "dict"):
                val = val.dict()
            elif hasattr(val, "__dict__"):
                val = dict(val.__dict__)
            if isinstance(val, dict):
                pos = val.get("position") or val.get("longitude") or 0
                houses[f"house_{i}"] = {
                    "sign": _expand_sign(val.get("sign") or val.get("zodiac_sign")),
                    "position": round(float(pos), 2),
                }
                break

    result: dict[str, Any] = {
        "name": name,
        "birth_date": f"{year:04d}-{month:02d}-{day:02d}",
        "birth_time": f"{hour:02d}:{minute:02d}",
        "city": city,
        "planets": planets,
        "houses": houses,
        "zodiac_type": zodiac_type,
        "house_system": houses_system_name,
    }

    # Fase lunar si Kerykeion la calculó (calculate_lunar_phase=True)
    lp = getattr(subject, "lunar_phase", None)
    if lp is not None:
        if hasattr(lp, "model_dump"):
            lp = lp.model_dump()
        elif hasattr(lp, "dict"):
            lp = lp.dict()
        elif hasattr(lp, "__dict__"):
            lp = dict(lp.__dict__)
        if isinstance(lp, dict):
            result["lunar_phase"] = {
                "name": lp.get("moon_phase_name") or lp.get("name") or "",
                "degrees_between_s_m": lp.get("degrees_between_s_m"),
                "sun_phase": lp.get("sun_phase"),
                "moon_phase": lp.get("moon_phase"),
                "moon_emoji": lp.get("moon_emoji"),
            }

    return result


# ─────────────────────── ChartData wrappers ───────────────────────


def natal_chart_data(subject: Any, *, active_points: list[str] | None = None) -> dict:
    """Bundle oficial Kerykeion v5 para una carta natal.

    Incluye: aspects, dignities, distribution (elementos/modalidades/cuadrantes
    con método 'weighted'). Devuelve dict serializable.
    """
    if not KERYKEION_V5_AVAILABLE:
        raise RuntimeError("Kerykeion v5 no disponible")
    cd = ChartDataFactory.create_natal_chart_data(
        subject=subject,
        active_points=active_points,
    )
    return _chart_data_to_dict(cd)


def synastry_chart_data(
    a: Any, b: Any, *,
    include_house_comparison: bool = True,
    include_relationship_score: bool = True,
) -> dict:
    """Bundle Kerykeion v5 para sinastría 2 personas.

    v5 incluye automáticamente:
      - aspectos cruzados (synastry_aspects)
      - house comparison bidireccional (a-en-b y b-en-a)
      - relationship score (método Ciro Discepolo oficial 0-30+)
    """
    if not KERYKEION_V5_AVAILABLE:
        raise RuntimeError("Kerykeion v5 no disponible")
    cd = ChartDataFactory.create_synastry_chart_data(
        first_subject=a,
        second_subject=b,
        include_house_comparison=include_house_comparison,
        include_relationship_score=include_relationship_score,
    )
    return _chart_data_to_dict(cd)


def transit_chart_data(natal: Any, transit: Any) -> dict:
    """Bundle Kerykeion v5 para tránsitos sobre carta natal."""
    if not KERYKEION_V5_AVAILABLE:
        raise RuntimeError("Kerykeion v5 no disponible")
    cd = ChartDataFactory.create_transit_chart_data(
        first_subject=natal,
        second_subject=transit,
    )
    return _chart_data_to_dict(cd)


def _chart_data_to_dict(cd: Any) -> dict:
    """Convierte un SingleChartDataModel o DualChartDataModel a dict.

    Robusto a cambios de naming entre versiones de Kerykeion: intenta
    model_dump() primero (pydantic v2), luego dict() (pydantic v1), luego
    serialización manual del __dict__.
    """
    if cd is None:
        return {}
    if hasattr(cd, "model_dump"):
        try:
            return cd.model_dump(mode="json")
        except Exception:
            return cd.model_dump()
    if hasattr(cd, "dict"):
        return cd.dict()
    if hasattr(cd, "__dict__"):
        # Serializar recursivamente — usamos json.loads(json.dumps(default=str))
        # como hack para resolver objetos Pydantic anidados.
        try:
            return json.loads(json.dumps(cd, default=lambda o: getattr(o, "__dict__", str(o))))
        except (TypeError, ValueError):
            return {"_raw": str(cd)}
    return {"_raw": str(cd)}
