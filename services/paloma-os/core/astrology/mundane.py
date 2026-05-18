"""Astrología mundana (Gaia).

Gaia.yaml pide:
  1. Ciclos de planetas exteriores (Plutón en Acuario 2024-2044, etc.)
  2. Ingresos cardinales (cartas trimestrales)
  3. Eclipses colectivos (delegado a transits.upcoming_eclipses)
  4. Correlaciones históricas
  5. Cartas de países (seeds/country_charts.json)
  6. Mutaciones Júpiter-Saturno (cada ~20 años)
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from logger import get_logger

logger = get_logger("astro.mundane")

try:
    import swisseph as swe
    SWE_AVAILABLE = True
except ImportError:
    SWE_AVAILABLE = False

_SEEDS_PATH = Path(__file__).parent / "seeds" / "country_charts.json"
_COUNTRY_CHARTS_CACHE: dict[str, dict] | None = None

SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
         "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]


def load_country_charts() -> dict[str, dict]:
    """Carga el catálogo de cartas mundanas (cached)."""
    global _COUNTRY_CHARTS_CACHE
    if _COUNTRY_CHARTS_CACHE is not None:
        return _COUNTRY_CHARTS_CACHE
    try:
        with open(_SEEDS_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        _COUNTRY_CHARTS_CACHE = {k: v for k, v in data.items() if not k.startswith("_")}
        logger.info(f"[Astro/mundane] {len(_COUNTRY_CHARTS_CACHE)} cartas de países cargadas")
    except Exception as e:
        logger.error(f"[Astro/mundane] No se pudo leer {_SEEDS_PATH}: {e}")
        _COUNTRY_CHARTS_CACHE = {}
    return _COUNTRY_CHARTS_CACHE


def get_country_chart(country: str) -> dict | None:
    """Devuelve los datos seed de un país (no construye el subject — solo metadata)."""
    return load_country_charts().get(country.lower())


def list_countries() -> list[dict]:
    """Lista de países disponibles con su evento y fecha (para UI)."""
    charts = load_country_charts()
    return [
        {"key": k, "name": v.get("name", k), "event": v.get("event", ""), "date": v.get("date", "")}
        for k, v in sorted(charts.items())
    ]


def build_country_subject(country: str) -> Any | None:
    """Construye un AstrologicalSubjectModel para un país del catálogo."""
    from core.astrology.engine import build_subject
    data = get_country_chart(country)
    if not data:
        return None
    profile = {
        "name": data["name"],
        "birth_date": data["date"],
        "birth_time": data.get("time", "12:00"),
        "birth_place": data.get("city", ""),
        "lat": data["lat"],
        "lng": data["lng"],
        "tz_str": data["tz_str"],
    }
    return build_subject(profile)


def country_natal_chart(country: str) -> dict:
    """Carta natal completa de un país (para Gaia)."""
    from core.astrology.engine import subject_to_dict, natal_chart_data
    subject = build_country_subject(country)
    if subject is None:
        return {"error": f"País no encontrado: {country!r}. Lista: {list(load_country_charts().keys())[:10]}"}

    data = get_country_chart(country)
    return {
        "metadata": {
            "country": country,
            "name": data["name"],
            "event": data.get("event", ""),
            "source": data.get("source", ""),
            "notes": data.get("notes", ""),
        },
        "natal": subject_to_dict(subject),
        "chart_data": natal_chart_data(subject),
    }


def transits_over_country(country: str, days: int = 90) -> dict:
    """Tránsitos pesados (Júpiter→Plutón) sobre la carta del país."""
    from core.astrology.transits import transits_timeline

    data = get_country_chart(country)
    if not data:
        return {"error": f"País no encontrado: {country!r}"}

    profile = {
        "name": data["name"],
        "birth_date": data["date"],
        "birth_time": data.get("time", "12:00"),
        "lat": data["lat"], "lng": data["lng"], "tz_str": data["tz_str"],
    }
    return transits_timeline(profile, days=days, step_days=7)  # step semanal


# ─────────────────── Ingresos cardinales ───────────────────


# Grado del Sol que define cada ingreso
INGRESS_GRADES = {
    "aries": 0,      # 0° Aries — equinoccio primavera N / otoño S
    "cancer": 90,    # 0° Cancer — solsticio verano N
    "libra": 180,    # 0° Libra — equinoccio otoño N
    "capricorn": 270,  # 0° Capricorn — solsticio invierno N
}


def find_ingress_jd(year: int, ingress: str) -> float | None:
    """Encuentra el JD del momento exacto del ingreso del Sol al grado 0
    de Aries/Cancer/Libra/Capricorn en un año dado.

    Búsqueda: estimación grosera por mes esperado + bisección con swisseph.
    """
    if not SWE_AVAILABLE:
        return None
    target_lon = INGRESS_GRADES.get(ingress.lower())
    if target_lon is None:
        return None

    # Estimación inicial: aries=marzo, cancer=junio, libra=sept, capricorn=dic
    month_guess = {"aries": 3, "cancer": 6, "libra": 9, "capricorn": 12}[ingress.lower()]
    start_jd = swe.julday(year, month_guess - 1, 15, 0.0)
    end_jd = swe.julday(year, month_guess + 1, 5, 0.0)

    def sun_lon(jd):
        pos, _ = swe.calc_ut(jd, swe.SUN, swe.FLG_SWIEPH | swe.FLG_SPEED)
        return pos[0]

    # Buscar cruce de target_lon en pasos de 6h
    step = 0.25  # 6h
    prev_diff = None
    prev_jd = start_jd
    jd = start_jd
    while jd <= end_jd:
        lon = sun_lon(jd)
        if target_lon == 0:
            # Caso especial Aries: cruce de 359→0
            diff = lon if lon < 180 else lon - 360
        else:
            diff = lon - target_lon
        if prev_diff is not None and prev_diff * diff < 0:
            # Bisección
            lo, hi = prev_jd, jd
            for _ in range(30):
                mid = (lo + hi) / 2
                mlon = sun_lon(mid)
                if target_lon == 0:
                    mdiff = mlon if mlon < 180 else mlon - 360
                else:
                    mdiff = mlon - target_lon
                if prev_diff * mdiff < 0:
                    hi = mid
                else:
                    lo = mid
                    prev_diff = mdiff
            return hi
        prev_diff = diff
        prev_jd = jd
        jd += step
    return None


def cardinal_ingress_chart(year: int, ingress: str, lat: float, lng: float,
                            tz_str: str = "UTC") -> dict:
    """Carta del momento exacto del ingreso del Sol al signo cardinal.

    Estos charts mundanos representan la "carta del trimestre" (o semestre
    para equinoccio/solsticio) y se interpretan para predicciones colectivas
    según la doctrina de Ptolemy.
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}
    jd = find_ingress_jd(year, ingress)
    if jd is None:
        return {"error": f"Ingreso {ingress!r} no encontrado en {year}"}

    y, m, d, hf = swe.revjul(jd)
    h = int(hf)
    mi = int((hf - h) * 60)
    s = int(((hf - h) * 60 - mi) * 60)
    dt_utc = datetime(y, m, d, h, mi, s, tzinfo=timezone.utc)

    from core.astrology.engine import build_subject_for_moment, subject_to_dict
    subject = build_subject_for_moment(
        year=y, month=m, day=d, hour=h, minute=mi,
        lat=lat, lng=lng, tz_str=tz_str,
        name=f"Ingreso 0° {ingress.title()} {year}",
    )
    return {
        "ingress": ingress,
        "year": year,
        "datetime_utc": dt_utc.isoformat(),
        "location": {"lat": lat, "lng": lng, "tz_str": tz_str},
        "chart": subject_to_dict(subject),
    }


# ─────────────────── Mutaciones Júpiter-Saturno ───────────────────


def jupiter_saturn_conjunctions(start_year: int = 1980, end_year: int = 2100) -> list[dict]:
    """Lista todas las conjunciones J↔S en el rango. Cada ~20 años.

    Trigon Mutation (cambio de elemento): cada ~200 años. Marca el cambio.
    """
    if not SWE_AVAILABLE:
        return []
    if end_year - start_year > 300:
        return [{"error": "Rango máximo: 300 años"}]

    # Iterar año a año buscando cruces de aspecto exacto (Jupiter - Saturn ≈ 0).
    step_days = 30
    results = []
    last_element = None
    jd = swe.julday(start_year, 1, 1, 0.0)
    end_jd = swe.julday(end_year, 1, 1, 0.0)

    def j_minus_s(jd):
        jp, _ = swe.calc_ut(jd, swe.JUPITER, swe.FLG_SWIEPH | swe.FLG_SPEED)
        sa, _ = swe.calc_ut(jd, swe.SATURN, swe.FLG_SWIEPH | swe.FLG_SPEED)
        d = (jp[0] - sa[0] + 540) % 360 - 180
        return d, jp[0] % 360

    prev_diff, _ = j_minus_s(jd)
    prev_jd = jd
    while jd < end_jd:
        jd += step_days
        diff, jp_lon = j_minus_s(jd)
        # Detectamos paso por 0° (conjunción) con cambio de signo en diff
        if prev_diff * diff < 0 and abs(prev_diff - diff) < 90:
            # Bisección
            lo, hi = prev_jd, jd
            for _ in range(30):
                mid = (lo + hi) / 2
                m_diff, _ = j_minus_s(mid)
                if prev_diff * m_diff < 0:
                    hi = mid
                else:
                    lo = mid
                    prev_diff = m_diff
            _, conj_lon = j_minus_s(hi)
            sign_idx = int(conj_lon // 30)
            sign = SIGNS[sign_idx]
            elem = {"Aries": "fire", "Taurus": "earth", "Gemini": "air", "Cancer": "water",
                    "Leo": "fire", "Virgo": "earth", "Libra": "air", "Scorpio": "water",
                    "Sagittarius": "fire", "Capricorn": "earth", "Aquarius": "air",
                    "Pisces": "water"}.get(sign, "")
            y, mo, d, _ = swe.revjul(hi)
            is_mutation = last_element is not None and last_element != elem
            results.append({
                "date_utc": f"{y:04d}-{mo:02d}-{d:02d}",
                "sign": sign,
                "element": elem,
                "is_great_mutation": is_mutation,
                "longitude": round(conj_lon, 2),
                "previous_element": last_element if is_mutation else None,
            })
            last_element = elem
        prev_diff = diff
        prev_jd = jd
    return results


# ─────────────────── Briefing global actual ───────────────────


def current_mundane_climate() -> dict:
    """Resumen del clima mundano actual: posiciones de planetas lentos +
    próxima conjunción J↔S + ciclos generacionales conocidos.

    Esto es lo que Gaia debería leer ANTES de cualquier consulta política.
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}

    now = datetime.now(timezone.utc)
    jd = swe.julday(now.year, now.month, now.day, now.hour + now.minute / 60)

    outer_planets = {
        "Jupiter": swe.JUPITER, "Saturn": swe.SATURN,
        "Uranus": swe.URANUS, "Neptune": swe.NEPTUNE, "Pluto": swe.PLUTO,
        "Chiron": swe.CHIRON,
    }
    positions = {}
    for name, pid in outer_planets.items():
        # Quirón usa ficheros seas_*.se1 que no siempre están presentes en el
        # contenedor. Si falta, lo skipeamos sin romper el resto.
        try:
            pos, _ = swe.calc_ut(jd, pid, swe.FLG_SWIEPH | swe.FLG_SPEED)
        except Exception as e:
            logger.warning(f"[Astro/mundane] {name} no calculable (efem faltante?): {e}")
            continue
        lon = pos[0] % 360
        speed = pos[3]
        sign_idx = int(lon // 30)
        positions[name] = {
            "sign": SIGNS[sign_idx],
            "degree_in_sign": round(lon - sign_idx * 30, 2),
            "retrograde": speed < 0,
            "longitude": round(lon, 2),
        }

    # Próxima conjunción J-S
    upcoming_js = jupiter_saturn_conjunctions(now.year, now.year + 25)
    upcoming_js = [c for c in upcoming_js if c.get("date_utc", "0") > now.date().isoformat()]
    next_js = upcoming_js[0] if upcoming_js else None

    # Ciclos generacionales conocidos (data del prompt de Gaia)
    cycles = []
    if positions["Pluto"]["sign"] == "Aquarius":
        cycles.append({
            "cycle": "Plutón en Acuario",
            "range": "2024-2044",
            "domain": "Transformación de estructuras sociales, tecnología, poder colectivo",
        })
    if positions["Neptune"]["sign"] == "Aries":
        cycles.append({
            "cycle": "Neptuno en Aries",
            "range": "2025-2039",
            "domain": "Espiritualidad activa, nuevos idealismos, disolución de fronteras",
        })
    if positions["Uranus"]["sign"] == "Gemini":
        cycles.append({
            "cycle": "Urano en Géminis",
            "range": "2025-2033",
            "domain": "Revolución comunicacional, tecnológica, educativa",
        })

    return {
        "timestamp_utc": now.isoformat(),
        "outer_planet_positions": positions,
        "active_generational_cycles": cycles,
        "next_jupiter_saturn_conjunction": next_js,
    }
