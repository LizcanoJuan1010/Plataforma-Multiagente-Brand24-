"""Tránsitos avanzados.

Kronos.yaml pide:
  A) Tránsitos en tiempo real (rápidos, medios, lentos; aplicativos/separativos)
  B) Retrogradaciones
  C) Eclipses (próximos + ventana ±6 meses)
  D) Progresiones secundarias (1 día = 1 año)
  E) Retornos (Solar, Lunar, Saturno, Júpiter)

El motor v4 solo entrega un snapshot puntual de tránsitos. Acá:
  - `transits_now()` usa la hora ACTUAL exacta (no 12:00 hardcoded).
  - `transits_timeline(days=90)` usa TransitsTimeRangeFactory para fechas
    futuras con sus aspectos exactos.
  - `find_aspect_exact_date()` bisección sobre rango.
  - `upcoming_eclipses()` con swisseph.sol_eclipse_when_glob + lun_*.
  - `progressed_chart()` con swisseph + offset 1d=1y.
  - `next_solar_return()`, `next_lunar_return()` con PlanetaryReturnFactory.
  - `next_saturn_return()`, `next_jupiter_return()` con swisseph crudo
    (Kerykeion v5 solo soporta Sol/Luna).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from logger import get_logger

logger = get_logger("astro.transits")

try:
    import swisseph as swe
    SWE_AVAILABLE = True
except ImportError:
    SWE_AVAILABLE = False

try:
    from kerykeion import (
        TransitsTimeRangeFactory,
        EphemerisDataFactory,
        PlanetaryReturnFactory,
    )
    KERYKEION_V5_AVAILABLE = True
except ImportError:
    KERYKEION_V5_AVAILABLE = False


SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
         "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]

SWE_PLANETS_FULL = {
    "Sun": (swe.SUN if SWE_AVAILABLE else 0),
    "Moon": (swe.MOON if SWE_AVAILABLE else 1),
    "Mercury": (swe.MERCURY if SWE_AVAILABLE else 2),
    "Venus": (swe.VENUS if SWE_AVAILABLE else 3),
    "Mars": (swe.MARS if SWE_AVAILABLE else 4),
    "Jupiter": (swe.JUPITER if SWE_AVAILABLE else 5),
    "Saturn": (swe.SATURN if SWE_AVAILABLE else 6),
    "Uranus": (swe.URANUS if SWE_AVAILABLE else 7),
    "Neptune": (swe.NEPTUNE if SWE_AVAILABLE else 8),
    "Pluto": (swe.PLUTO if SWE_AVAILABLE else 9),
    "Chiron": (swe.CHIRON if SWE_AVAILABLE else 15),
}

# Aspectos clásicos y orbes para tránsitos
TRANSIT_ASPECTS = [
    ("conjunction", 0, 6),
    ("sextile", 60, 3),
    ("square", 90, 5),
    ("trine", 120, 5),
    ("opposition", 180, 6),
]

# Clasificación de velocidad (kronos.yaml)
FAST_PLANETS = {"Sun", "Moon", "Mercury", "Venus", "Mars"}
MEDIUM_PLANETS = {"Jupiter", "Saturn"}
SLOW_PLANETS = {"Uranus", "Neptune", "Pluto"}


def _dt_utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _dt_to_jd(dt: datetime) -> float:
    return swe.julday(dt.year, dt.month, dt.day, dt.hour + dt.minute / 60 + dt.second / 3600)


def _jd_to_dt(jd: float) -> datetime:
    y, m, d, hf = swe.revjul(jd)
    h = int(hf)
    mi = int((hf - h) * 60)
    return datetime(y, m, d, h, mi, tzinfo=timezone.utc)


def _planet_lon_speed(jd: float, planet_id: int) -> tuple[float, float]:
    """Devuelve (longitud, velocidad). Velocidad <0 = retrógrado."""
    pos, _ret = swe.calc_ut(jd, planet_id, swe.FLG_SWIEPH | swe.FLG_SPEED)
    return pos[0] % 360, pos[3]


def _classify_speed(planet: str) -> str:
    if planet in FAST_PLANETS:
        return "fast"
    if planet in MEDIUM_PLANETS:
        return "medium"
    if planet in SLOW_PLANETS:
        return "slow"
    return "other"


def transits_now(natal_profile: dict) -> dict:
    """Snapshot de tránsitos del momento EXACTO (no 12:00 como v4).

    Devuelve para cada planeta en tránsito:
      - posición actual, signo, retrogradación
      - aspectos sobre cada planeta natal con orbe y aplicativo/separativo
      - clasificación por velocidad
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}

    from core.astrology.engine import build_subject, _extract_point

    now = _dt_utc_now()
    now_jd = _dt_to_jd(now)

    natal = build_subject(natal_profile)
    # Recolectar posiciones natales
    natal_points = {}
    for p in list(SWE_PLANETS_FULL.keys()) + ["Ascendant", "Medium_Coeli"]:
        raw = _extract_point(natal, p)
        if raw and raw.get("abs_pos") is not None:
            natal_points[p] = float(raw["abs_pos"]) % 360

    transit_positions = {}
    aspects = []
    retrogrades = []

    for planet, pid in SWE_PLANETS_FULL.items():
        lon, speed = _planet_lon_speed(now_jd, pid)
        sign_idx = int(lon // 30)
        transit_positions[planet] = {
            "longitude": round(lon, 4),
            "sign": SIGNS[sign_idx],
            "degree_in_sign": round(lon - sign_idx * 30, 2),
            "speed_deg_per_day": round(speed, 4),
            "retrograde": speed < 0,
            "category": _classify_speed(planet),
        }
        if speed < 0:
            retrogrades.append({
                "planet": planet,
                "sign": SIGNS[sign_idx],
                "degree_in_sign": round(lon - sign_idx * 30, 2),
                "speed": round(speed, 4),
            })

        # Aspectos a planetas natales
        for natal_planet, natal_lon in natal_points.items():
            diff = (lon - natal_lon + 360) % 360
            for aspect_name, target_angle, orb in TRANSIT_ASPECTS:
                # Distancia al ángulo del aspecto (módulo 360)
                d = abs(((diff - target_angle) + 180) % 360 - 180)
                if d <= orb:
                    # Aplicativo vs separativo: comparar velocidades.
                    # Para aspectos, el tránsito es aplicativo si su movimiento
                    # acerca la diferencia angular al ángulo objetivo.
                    natal_speed = 0  # planetas natales no se mueven en el momento
                    relative_speed = speed - natal_speed
                    # Δ(diff)/Δt = relative_speed; aplicativo si el signo del
                    # (target - current_angular_position) coincide con el del speed.
                    current = (lon - natal_lon) % 360
                    if current > 180:
                        current -= 360
                    # Determinar el target más cercano (firmado)
                    candidates = [
                        target_angle,
                        target_angle - 360,
                    ]
                    target_signed = min(candidates, key=lambda t: abs(t - current))
                    moving_toward = (target_signed - current) * relative_speed > 0
                    applying = moving_toward
                    exact_orb = round(d, 3)
                    aspects.append({
                        "transit_planet": planet,
                        "natal_planet": natal_planet,
                        "aspect": aspect_name,
                        "orb": exact_orb,
                        "applying": applying,
                        "transit_speed_category": _classify_speed(planet),
                    })

    # Ordenar aspectos por orbe ascendente
    aspects.sort(key=lambda a: a["orb"])

    return {
        "timestamp_utc": now.isoformat(),
        "transit_positions": transit_positions,
        "transit_aspects": aspects,
        "retrogrades": retrogrades,
    }


def transits_timeline(natal_profile: dict, days: int = 90, step_days: int = 1) -> dict:
    """Genera timeline de aspectos exactos sobre los próximos N días.

    Usa EphemerisDataFactory para generar 1 subject por día, luego
    TransitsTimeRangeFactory detecta los aspectos exactos en cada momento.
    Para 90 días son ~90 subjects; latencia ~3-5s.
    """
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}

    from core.astrology.engine import build_subject

    natal = build_subject(natal_profile)
    start = _dt_utc_now()
    end = start + timedelta(days=days)

    lat = float(natal_profile.get("lat") or 4.711)
    lng = float(natal_profile.get("lng") or -74.072)
    tz_str = natal_profile.get("tz_str") or "America/Bogota"

    try:
        eph = EphemerisDataFactory(
            start_datetime=start, end_datetime=end,
            step_type="days", step=max(1, step_days),
            lat=lat, lng=lng, tz_str=tz_str,
            max_days=max(days + 30, 730),
        )
        transit_subjects = eph.get_ephemeris_data_as_astrological_subjects()
    except Exception as e:
        logger.error(f"[Astro/transits] EphemerisDataFactory falló: {e}")
        return {"error": f"EphemerisDataFactory error: {e}"}

    try:
        ttr = TransitsTimeRangeFactory(
            natal_chart=natal,
            ephemeris_data_points=transit_subjects,
        )
        result = ttr.get_transit_moments()
    except Exception as e:
        logger.error(f"[Astro/transits] TransitsTimeRangeFactory falló: {e}")
        return {"error": f"TransitsTimeRangeFactory error: {e}"}

    # Serializar
    if hasattr(result, "model_dump"):
        out = result.model_dump(mode="json")
    elif hasattr(result, "dict"):
        out = result.dict()
    else:
        out = {"_raw": str(result)}

    return {
        "start_utc": start.isoformat(),
        "end_utc": end.isoformat(),
        "days": days,
        "transits": out,
    }


def find_aspect_exact_date(
    natal_planet: str, natal_lon: float,
    transit_planet: str, aspect_angle: int,
    search_days: int = 365,
) -> dict | None:
    """Busca la fecha exacta de un aspecto entre un tránsito y un punto natal.

    Estrategia: muestreo diario + bisección al detectar el cruce de signo.
    """
    if not SWE_AVAILABLE:
        return None
    pid = SWE_PLANETS_FULL.get(transit_planet)
    if pid is None:
        return None

    start = _dt_utc_now()
    now_jd = _dt_to_jd(start)
    prev_diff = None
    prev_jd = now_jd
    for d in range(1, search_days + 1):
        test_jd = now_jd + d
        lon, _spd = _planet_lon_speed(test_jd, pid)
        diff = (lon - natal_lon - aspect_angle + 540) % 360 - 180
        if prev_diff is not None and prev_diff * diff < 0:
            # Cruce → bisección
            lo, hi = prev_jd, test_jd
            for _ in range(20):
                mid = (lo + hi) / 2
                mlon, _ = _planet_lon_speed(mid, pid)
                mdiff = (mlon - natal_lon - aspect_angle + 540) % 360 - 180
                if prev_diff * mdiff < 0:
                    hi = mid
                else:
                    lo = mid
                    prev_diff = mdiff
            exact_dt = _jd_to_dt(hi)
            return {
                "transit_planet": transit_planet,
                "natal_planet": natal_planet,
                "aspect_angle": aspect_angle,
                "exact_date_utc": exact_dt.isoformat(),
                "days_from_now": (exact_dt - start).days,
            }
        prev_diff = diff
        prev_jd = test_jd
    return None


def upcoming_eclipses(lat: float = 4.711, lng: float = -74.072, n: int = 4) -> dict:
    """Próximos N eclipses (mezcla solares + lunares).

    swisseph.sol_eclipse_when_glob() busca el próximo eclipse solar globalmente.
    Iteramos para obtener los siguientes N. Lo mismo con lun_eclipse_when_glob.
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}

    eclipses = []
    now_jd = _dt_to_jd(_dt_utc_now())

    # Solar eclipses
    jd = now_jd
    for _ in range(n):
        try:
            retflag, tret = swe.sol_eclipse_when_glob(jd, swe.FLG_SWIEPH, 0)
            eclipse_jd = tret[0]
            eclipse_dt = _jd_to_dt(eclipse_jd)
            # Tipo
            eclipse_type = "annular"
            if retflag & swe.ECL_TOTAL: eclipse_type = "total"
            elif retflag & swe.ECL_PARTIAL: eclipse_type = "partial"
            elif retflag & swe.ECL_ANNULAR_TOTAL: eclipse_type = "annular_total"
            elif retflag & swe.ECL_HYBRID: eclipse_type = "hybrid"
            # Posición del Sol en el momento del eclipse
            sun_lon, _ = _planet_lon_speed(eclipse_jd, swe.SUN)
            sign_idx = int(sun_lon // 30)
            eclipses.append({
                "kind": "solar",
                "type": eclipse_type,
                "datetime_utc": eclipse_dt.isoformat(),
                "sun_sign": SIGNS[sign_idx],
                "sun_degree_in_sign": round(sun_lon - sign_idx * 30, 2),
                "axis": f"{SIGNS[sign_idx]}-{SIGNS[(sign_idx + 6) % 12]}",
            })
            jd = eclipse_jd + 1
        except Exception as e:
            logger.warning(f"[Astro/transits] sol_eclipse búsqueda fallo en jd={jd}: {e}")
            break

    # Lunar eclipses
    jd = now_jd
    for _ in range(n):
        try:
            retflag, tret = swe.lun_eclipse_when(jd, swe.FLG_SWIEPH, 0)
            eclipse_jd = tret[0]
            eclipse_dt = _jd_to_dt(eclipse_jd)
            eclipse_type = "partial"
            if retflag & swe.ECL_TOTAL: eclipse_type = "total"
            elif retflag & swe.ECL_PENUMBRAL: eclipse_type = "penumbral"
            moon_lon, _ = _planet_lon_speed(eclipse_jd, swe.MOON)
            sign_idx = int(moon_lon // 30)
            eclipses.append({
                "kind": "lunar",
                "type": eclipse_type,
                "datetime_utc": eclipse_dt.isoformat(),
                "moon_sign": SIGNS[sign_idx],
                "moon_degree_in_sign": round(moon_lon - sign_idx * 30, 2),
                "axis": f"{SIGNS[sign_idx]}-{SIGNS[(sign_idx + 6) % 12]}",
            })
            jd = eclipse_jd + 1
        except Exception as e:
            logger.warning(f"[Astro/transits] lun_eclipse búsqueda fallo en jd={jd}: {e}")
            break

    eclipses.sort(key=lambda e: e["datetime_utc"])
    return {"eclipses": eclipses[:n * 2]}


def progressed_chart(natal_profile: dict, target_date: str | None = None) -> dict:
    """Progresiones secundarias: 1 día tras nacimiento = 1 año de vida.

    target_date: 'YYYY-MM-DD' a la fecha que queremos calcular las
    progresiones. Si None, usa hoy.
    """
    from core.astrology.engine import (
        build_subject_for_moment, subject_to_dict,
    )

    target = datetime.fromisoformat(target_date) if target_date else _dt_utc_now()
    natal_date_str = natal_profile.get("birth_date", "")
    try:
        y, m, d = (int(x) for x in natal_date_str.split("-"))
        bt = natal_profile.get("birth_time", "12:00")
        bh, bmin = (int(x) for x in bt.split(":"))
    except (ValueError, AttributeError):
        return {"error": f"birth_date inválido: {natal_date_str}"}

    natal_dt = datetime(y, m, d, bh, bmin, tzinfo=timezone.utc)
    years_elapsed = (target - natal_dt).days / 365.25
    progressed_dt = natal_dt + timedelta(days=years_elapsed)

    progressed_subject = build_subject_for_moment(
        year=progressed_dt.year, month=progressed_dt.month, day=progressed_dt.day,
        hour=progressed_dt.hour, minute=progressed_dt.minute,
        lat=float(natal_profile.get("lat") or 4.711),
        lng=float(natal_profile.get("lng") or -74.072),
        tz_str=natal_profile.get("tz_str") or "America/Bogota",
        name=f"Progressed {target.date().isoformat()}",
    )
    return {
        "target_date": target.date().isoformat(),
        "years_elapsed": round(years_elapsed, 2),
        "progressed_chart": subject_to_dict(progressed_subject),
    }


def next_solar_return(natal_profile: dict, year: int | None = None) -> dict:
    """Próximo retorno solar usando PlanetaryReturnFactory v5."""
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}
    from core.astrology.engine import build_subject, subject_to_dict

    natal = build_subject(natal_profile)
    target_year = year or _dt_utc_now().year
    lat = float(natal_profile.get("lat") or 4.711)
    lng = float(natal_profile.get("lng") or -74.072)
    tz_str = natal_profile.get("tz_str") or "America/Bogota"
    try:
        prf = PlanetaryReturnFactory(
            subject=natal,
            lat=lat, lng=lng, tz_str=tz_str, online=False,
        )
        ret_model = prf.next_return_from_year(target_year, return_type="Solar")
    except Exception as e:
        return {"error": f"PlanetaryReturnFactory falló: {e}"}

    # ret_model es PlanetReturnModel — incluye chart, return_datetime, etc.
    return _planetary_return_to_dict("Solar", ret_model)


def next_lunar_return(natal_profile: dict, year: int | None = None, month: int | None = None) -> dict:
    """Próximo retorno lunar (mensual)."""
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}
    from core.astrology.engine import build_subject

    natal = build_subject(natal_profile)
    now = _dt_utc_now()
    target_year = year or now.year
    target_month = month or now.month
    lat = float(natal_profile.get("lat") or 4.711)
    lng = float(natal_profile.get("lng") or -74.072)
    tz_str = natal_profile.get("tz_str") or "America/Bogota"

    try:
        prf = PlanetaryReturnFactory(
            subject=natal,
            lat=lat, lng=lng, tz_str=tz_str, online=False,
        )
        ret_model = prf.next_return_from_date(
            target_year, target_month, day=1, return_type="Lunar"
        )
    except Exception as e:
        return {"error": f"PlanetaryReturnFactory lunar falló: {e}"}
    return _planetary_return_to_dict("Lunar", ret_model)


def next_saturn_return(natal_profile: dict) -> dict:
    """Saturn return: cuando Saturno tránsito vuelve a la posición natal exacta.

    Kerykeion v5 no soporta Saturn returns directamente — bisección con swisseph.
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}
    from core.astrology.engine import build_subject, _extract_point

    natal = build_subject(natal_profile)
    raw = _extract_point(natal, "Saturn")
    if not raw or raw.get("abs_pos") is None:
        return {"error": "No se encontró Saturno natal"}
    natal_saturn_lon = float(raw["abs_pos"]) % 360

    # Saturno orbita ~29.5 años. Búsqueda hacia adelante hasta encontrar
    # el primer cruce exacto desde la edad estimada del nativo.
    now_jd = _dt_to_jd(_dt_utc_now())
    # Saturno avanza ~12°/año. Buscar en pasos de 30 días hasta detectar cruce.
    prev_diff = None
    prev_jd = now_jd
    for d in range(0, 365 * 35, 30):  # hasta 35 años de búsqueda
        test_jd = now_jd + d
        lon, _ = _planet_lon_speed(test_jd, swe.SATURN)
        diff = (lon - natal_saturn_lon + 540) % 360 - 180
        if prev_diff is not None and prev_diff * diff < 0 and abs(prev_diff - diff) < 90:
            # Bisección
            lo, hi = prev_jd, test_jd
            for _ in range(25):
                mid = (lo + hi) / 2
                mlon, _ = _planet_lon_speed(mid, swe.SATURN)
                mdiff = (mlon - natal_saturn_lon + 540) % 360 - 180
                if prev_diff * mdiff < 0:
                    hi = mid
                else:
                    lo = mid
                    prev_diff = mdiff
            return {
                "type": "saturn_return",
                "natal_saturn_longitude": round(natal_saturn_lon, 4),
                "return_date_utc": _jd_to_dt(hi).isoformat(),
                "years_from_now": round(d / 365.25, 2),
            }
        prev_diff = diff
        prev_jd = test_jd
    return {"error": "No se encontró Saturn return en los próximos 35 años"}


def next_jupiter_return(natal_profile: dict) -> dict:
    """Jupiter return — ciclo de ~12 años."""
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}
    from core.astrology.engine import build_subject, _extract_point

    natal = build_subject(natal_profile)
    raw = _extract_point(natal, "Jupiter")
    if not raw or raw.get("abs_pos") is None:
        return {"error": "No se encontró Júpiter natal"}
    natal_lon = float(raw["abs_pos"]) % 360

    now_jd = _dt_to_jd(_dt_utc_now())
    prev_diff = None
    prev_jd = now_jd
    for d in range(0, 365 * 15, 20):
        test_jd = now_jd + d
        lon, _ = _planet_lon_speed(test_jd, swe.JUPITER)
        diff = (lon - natal_lon + 540) % 360 - 180
        if prev_diff is not None and prev_diff * diff < 0 and abs(prev_diff - diff) < 90:
            lo, hi = prev_jd, test_jd
            for _ in range(25):
                mid = (lo + hi) / 2
                mlon, _ = _planet_lon_speed(mid, swe.JUPITER)
                mdiff = (mlon - natal_lon + 540) % 360 - 180
                if prev_diff * mdiff < 0:
                    hi = mid
                else:
                    lo = mid
                    prev_diff = mdiff
            return {
                "type": "jupiter_return",
                "natal_jupiter_longitude": round(natal_lon, 4),
                "return_date_utc": _jd_to_dt(hi).isoformat(),
                "years_from_now": round(d / 365.25, 2),
            }
        prev_diff = diff
        prev_jd = test_jd
    return {"error": "No se encontró Jupiter return en próximos 15 años"}


def _planetary_return_to_dict(return_kind: str, ret_model: Any) -> dict:
    """Serializa un PlanetReturnModel a dict."""
    if hasattr(ret_model, "model_dump"):
        d = ret_model.model_dump(mode="json")
    elif hasattr(ret_model, "dict"):
        d = ret_model.dict()
    else:
        d = {"_raw": str(ret_model)}
    return {"type": f"{return_kind.lower()}_return", "return_data": d}
