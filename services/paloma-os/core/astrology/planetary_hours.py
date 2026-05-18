"""Horas planetarias.

Helios.yaml pide: 12 horas diurnas + 12 nocturnas con su planeta regente,
calculadas según el orden CALDEO sobre amanecer/atardecer locales.

Orden Caldeo: Saturno → Júpiter → Marte → Sol → Venus → Mercurio → Luna → (cicla)

Día de la semana → planeta regente del día (= planeta de la primera hora diurna):
  Domingo=Sol, Lunes=Luna, Martes=Marte, Miércoles=Mercurio,
  Jueves=Júpiter, Viernes=Venus, Sábado=Saturno.

Las 24 horas se reparten así:
  - Horas 1-12 = diurnas (entre amanecer y atardecer), cada una dura
    (atardecer - amanecer) / 12.
  - Horas 13-24 = nocturnas (entre atardecer del día y amanecer del siguiente),
    cada una dura (amanecer_siguiente - atardecer) / 12.
  - El planeta regente avanza en el orden Caldeo cada hora.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from logger import get_logger

logger = get_logger("astro.planetary_hours")

try:
    import swisseph as swe
    SWE_AVAILABLE = True
except ImportError:
    SWE_AVAILABLE = False

# Orden Caldeo (más lento → más rápido en velocidad geocéntrica aparente)
CHALDEAN_ORDER = ["Saturn", "Jupiter", "Mars", "Sun", "Venus", "Mercury", "Moon"]

# Planeta regente del día (índice en CHALDEAN_ORDER)
DAY_RULER = {
    0: "Monday",     # lunes 0 en weekday() de Python
    1: "Tuesday",
    2: "Wednesday",
    3: "Thursday",
    4: "Friday",
    5: "Saturday",
    6: "Sunday",
}

# weekday() Python: Monday=0 ... Sunday=6
# Planeta de la primera hora diurna:
WEEKDAY_TO_FIRST_HOUR_PLANET = {
    6: "Sun",       # Sunday
    0: "Moon",      # Monday
    1: "Mars",      # Tuesday
    2: "Mercury",   # Wednesday
    3: "Jupiter",   # Thursday
    4: "Venus",     # Friday
    5: "Saturn",    # Saturday
}

# Actividades recomendadas por planeta (Helios.yaml lo describe)
PLANET_ACTIVITIES = {
    "Saturn": "Estructura, disciplina, trabajo paciente, límites, agricultura, ancianos.",
    "Jupiter": "Expansión, oportunidades, generosidad, contratos, ley, viajes inspirados.",
    "Mars": "Acción, competencia, ejercicio, cirugía, decisiones rápidas, deportes.",
    "Sun": "Liderazgo, visibilidad, autoridad, reuniones con poderosos, vitalidad.",
    "Venus": "Amor, arte, negociación, belleza, compras estéticas, reconciliaciones.",
    "Mercury": "Comunicación, escritura, ventas, viajes cortos, contratos detallados.",
    "Moon": "Intuición, hogar, público, emociones, agua, mujeres, viajes por agua.",
}


def planetary_hours_today(
    lat: float, lng: float,
    date: str | None = None,
    tz_str: str = "UTC",
) -> dict:
    """Calcula las 24 horas planetarias del día.

    Args:
      lat, lng: ubicación geográfica.
      date: 'YYYY-MM-DD' o None para hoy.
      tz_str: para etiquetar la salida (los cálculos van en UTC).

    Returns:
      {
        "date": "YYYY-MM-DD",
        "day_ruler": "Sun" (= planeta del día completo),
        "sunrise_utc": ISO, "sunset_utc": ISO, "next_sunrise_utc": ISO,
        "day_hour_duration_min": float,
        "night_hour_duration_min": float,
        "hours": [
          {
            "hour_number": 1, "kind": "day", "planet": "Sun",
            "start_utc": ISO, "end_utc": ISO,
            "activities": "..."
          }, ...
        ]
      }
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}

    if date:
        target = datetime.fromisoformat(date).replace(tzinfo=timezone.utc)
    else:
        target = datetime.now(timezone.utc)

    # Calcular sunrise + sunset + next_sunrise vía swisseph
    # rise_trans devuelve (retflag, [tret]) donde tret[0] es el JD del evento.
    jd_start = swe.julday(target.year, target.month, target.day, 0.0)

    rsmi_sunrise = swe.CALC_RISE | swe.BIT_DISC_CENTER
    rsmi_sunset = swe.CALC_SET | swe.BIT_DISC_CENTER

    # Firma swisseph 2.10: rise_trans(tjdut, body, rsmi, geopos, atpress=0, attemp=0, flags)
    # geopos = (lng, lat, alt). lng positivo este, lat positivo norte.
    geopos = (lng, lat, 0.0)
    try:
        ret_rise, tret_rise = swe.rise_trans(jd_start, swe.SUN, rsmi_sunrise, geopos)
        ret_set, tret_set = swe.rise_trans(jd_start, swe.SUN, rsmi_sunset, geopos)
        ret_next, tret_next = swe.rise_trans(jd_start + 1, swe.SUN, rsmi_sunrise, geopos)
    except Exception as e:
        return {"error": f"swisseph rise_trans falló: {e}"}

    if any(t[0] == 0 for t in [tret_rise, tret_set, tret_next]):
        return {"error": "No se pudo determinar sunrise/sunset (lat/lng extrema)"}

    sunrise_jd = tret_rise[0]
    sunset_jd = tret_set[0]
    next_sunrise_jd = tret_next[0]

    # Manejar el caso donde sunset ocurre antes que sunrise (rango UTC vs fecha)
    if sunset_jd < sunrise_jd:
        ret_set, tret_set = swe.rise_trans(sunrise_jd, swe.SUN, rsmi_sunset, geopos)
        sunset_jd = tret_set[0]
    if next_sunrise_jd < sunset_jd:
        ret_next, tret_next = swe.rise_trans(sunset_jd, swe.SUN, rsmi_sunrise, geopos)
        next_sunrise_jd = tret_next[0]

    sunrise_dt = _jd_to_dt(sunrise_jd)
    sunset_dt = _jd_to_dt(sunset_jd)
    next_sunrise_dt = _jd_to_dt(next_sunrise_jd)

    day_duration = (sunset_dt - sunrise_dt).total_seconds()
    night_duration = (next_sunrise_dt - sunset_dt).total_seconds()
    day_hour_dur = day_duration / 12
    night_hour_dur = night_duration / 12

    # Determinar día de la semana del sunrise (no del UTC midnight — importante
    # cerca del cambio de fecha local)
    weekday = sunrise_dt.weekday()
    first_planet = WEEKDAY_TO_FIRST_HOUR_PLANET.get(weekday, "Sun")
    first_idx = CHALDEAN_ORDER.index(first_planet)

    hours = []
    for i in range(24):
        planet_idx = (first_idx + i) % 7
        planet = CHALDEAN_ORDER[planet_idx]
        is_day = i < 12
        if is_day:
            start = sunrise_dt + timedelta(seconds=i * day_hour_dur)
            end = sunrise_dt + timedelta(seconds=(i + 1) * day_hour_dur)
        else:
            night_idx = i - 12
            start = sunset_dt + timedelta(seconds=night_idx * night_hour_dur)
            end = sunset_dt + timedelta(seconds=(night_idx + 1) * night_hour_dur)
        hours.append({
            "hour_number": i + 1,
            "kind": "day" if is_day else "night",
            "planet": planet,
            "start_utc": start.isoformat(),
            "end_utc": end.isoformat(),
            "activities": PLANET_ACTIVITIES.get(planet, ""),
        })

    return {
        "date": sunrise_dt.date().isoformat(),
        "weekday": weekday,
        "day_ruler": first_planet,
        "sunrise_utc": sunrise_dt.isoformat(),
        "sunset_utc": sunset_dt.isoformat(),
        "next_sunrise_utc": next_sunrise_dt.isoformat(),
        "day_hour_duration_min": round(day_hour_dur / 60, 2),
        "night_hour_duration_min": round(night_hour_dur / 60, 2),
        "tz_label": tz_str,
        "hours": hours,
    }


def planetary_hour_now(lat: float, lng: float) -> dict:
    """Identifica la hora planetaria actual.

    Edge case (fix 2026-05): el "día planetario" en astrología tradicional va
    de sunrise a next-sunrise, no de medianoche a medianoche. Si llamamos
    `planetary_hours_today(now)` cuando `now` está entre medianoche y
    sunrise, las horas de noche que cubren ese rango pertenecen al día
    ANTERIOR. Probamos `today` primero; si no encaja, retrocedemos 1 día.
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}

    now = datetime.now(timezone.utc)

    def _search(data: dict) -> dict | None:
        if "error" in data:
            return None
        for h in data["hours"]:
            start = datetime.fromisoformat(h["start_utc"])
            end = datetime.fromisoformat(h["end_utc"])
            if start <= now < end:
                return {
                    "current_hour": h,
                    "next_hour": (
                        data["hours"][h["hour_number"]]
                        if h["hour_number"] < 24
                        else None
                    ),
                    "day_ruler": data["day_ruler"],
                }
        return None

    # Intento 1: día actual UTC
    today_data = planetary_hours_today(lat, lng)
    found = _search(today_data)
    if found:
        return found

    # Intento 2: día anterior (la noche de ayer cubre la madrugada de hoy
    # entre 00:00 UTC y el sunrise de hoy).
    yesterday = (now - timedelta(days=1)).date().isoformat()
    yesterday_data = planetary_hours_today(lat, lng, date=yesterday)
    found = _search(yesterday_data)
    if found:
        return found

    return {
        "error": "No se pudo determinar la hora planetaria actual (sunrise/sunset extremos?)"
    }


def _jd_to_dt(jd: float) -> datetime:
    y, m, d, hf = swe.revjul(jd)
    h = int(hf)
    mi = int((hf - h) * 60)
    s = int(((hf - h) * 60 - mi) * 60)
    return datetime(y, m, d, h, mi, s, tzinfo=timezone.utc)
