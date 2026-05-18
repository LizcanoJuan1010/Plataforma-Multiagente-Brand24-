"""Luna: fase precisa, Void of Course (VOC), próximos hitos.

Helios.yaml pide "Void of Course: hora de inicio y fin (NO iniciar nada nuevo
durante VOC)". El motor v4 no lo entrega.

Algoritmo VOC:
  1. Posición actual de la Luna.
  2. Buscar el siguiente cambio de signo de la Luna (mod 30° de su long.).
  3. Entre el ahora y el cambio de signo, buscar el último aspecto exacto que
     la Luna hace con un planeta (conjunción/sextil/cuadratura/trígono/oposición).
  4. VOC = ventana entre el último aspecto exacto y el cambio de signo.

Excepciones Lilly (Christian Astrology): Luna en Cáncer, Tauro, Sagitario o
Piscis NO tiene VOC fuerte ("perfometh somewhat though Voyd of Course"). En esos
signos la advertencia se reduce a un warning informativo.
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from typing import Any

from logger import get_logger

logger = get_logger("astro.moon")

try:
    import swisseph as swe
    SWE_AVAILABLE = True
except ImportError:
    SWE_AVAILABLE = False

# Planetas que cuentan para aspectos VOC clásicos (los 7 tradicionales).
VOC_ASPECT_PLANETS = ["Sun", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]

# Mapping swisseph IDs
SWE_PLANETS = {
    "Sun": swe.SUN if SWE_AVAILABLE else 0,
    "Moon": swe.MOON if SWE_AVAILABLE else 1,
    "Mercury": swe.MERCURY if SWE_AVAILABLE else 2,
    "Venus": swe.VENUS if SWE_AVAILABLE else 3,
    "Mars": swe.MARS if SWE_AVAILABLE else 4,
    "Jupiter": swe.JUPITER if SWE_AVAILABLE else 5,
    "Saturn": swe.SATURN if SWE_AVAILABLE else 6,
    "Uranus": swe.URANUS if SWE_AVAILABLE else 7,
    "Neptune": swe.NEPTUNE if SWE_AVAILABLE else 8,
    "Pluto": swe.PLUTO if SWE_AVAILABLE else 9,
}

# Aspectos clásicos (Lilly) y sus ángulos
CLASSICAL_ASPECTS = [
    ("conjunction", 0), ("sextile", 60), ("square", 90),
    ("trine", 120), ("opposition", 180),
]

# Signos VOC-débil según Lilly
VOC_WEAK_SIGNS = {"Cancer", "Taurus", "Sagittarius", "Pisces"}

PHASE_NAMES = [
    "Luna Nueva", "Creciente", "Cuarto Creciente", "Gibosa Creciente",
    "Luna Llena", "Gibosa Menguante", "Cuarto Menguante", "Menguante",
]
PHASE_EMOJI = ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"]
SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
         "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"]


def _dt_to_jd(dt: datetime) -> float:
    """datetime UTC → Julian Day (swisseph)."""
    return swe.julday(dt.year, dt.month, dt.day, dt.hour + dt.minute / 60 + dt.second / 3600)


def _jd_to_dt(jd: float) -> datetime:
    """Julian Day → datetime UTC."""
    y, m, d, h_frac = swe.revjul(jd)
    h = int(h_frac)
    minute = int((h_frac - h) * 60)
    second = int(((h_frac - h) * 60 - minute) * 60)
    return datetime(y, m, d, h, minute, second, tzinfo=timezone.utc)


def _planet_longitude(jd: float, planet_id: int) -> float:
    """Longitud eclíptica del planeta en grados 0-360."""
    pos, _ = swe.calc_ut(jd, planet_id, swe.FLG_SWIEPH | swe.FLG_SPEED)
    return pos[0] % 360


def _signed_diff(a: float, b: float) -> float:
    """Diferencia angular mínima a-b en (-180, 180]."""
    d = (a - b + 180) % 360 - 180
    return d


def moon_phase_now() -> dict:
    """Posición + fase de la Luna en este instante (UTC)."""
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}
    now = datetime.now(timezone.utc)
    jd = _dt_to_jd(now)
    moon_lon = _planet_longitude(jd, swe.MOON)
    sun_lon = _planet_longitude(jd, swe.SUN)
    diff = (moon_lon - sun_lon) % 360
    phase_idx = int(diff // 45)
    illumination = (1 - abs(diff - 180) / 180) * 100

    sign_idx = int(moon_lon // 30)
    deg_in_sign = moon_lon - sign_idx * 30

    return {
        "timestamp_utc": now.isoformat(),
        "moon_longitude": round(moon_lon, 4),
        "moon_sign": SIGNS[sign_idx],
        "moon_degree_in_sign": round(deg_in_sign, 2),
        "sun_longitude": round(sun_lon, 4),
        "phase_name": PHASE_NAMES[phase_idx],
        "phase_emoji": PHASE_EMOJI[phase_idx],
        "illumination_pct": round(illumination, 1),
        "diff_sun_moon": round(diff, 2),
    }


def _next_sign_change(start_jd: float, max_hours: float = 72) -> tuple[float, str]:
    """Encuentra el JD en que la Luna cruza al siguiente signo.

    Bisección sobre el módulo 30° de la longitud. La Luna se mueve ~13°/día,
    así que el cambio de signo siempre cae dentro de 60h.
    """
    start_lon = _planet_longitude(start_jd, swe.MOON)
    start_sign_idx = int(start_lon // 30)
    target_lon = (start_sign_idx + 1) * 30  # cuspide del siguiente signo

    # Búsqueda lineal aproximada (1h step) + refinamiento binario
    lo = start_jd
    hi = start_jd + max_hours / 24
    last_lon = start_lon
    for step_h in range(1, int(max_hours) + 1):
        test_jd = start_jd + step_h / 24
        test_lon = _planet_longitude(test_jd, swe.MOON)
        # Detectar el cruce del target (manejar el wrap de 360→0)
        if (last_lon < target_lon <= test_lon) or (
            target_lon == 0 and last_lon > 300 and test_lon < 60
        ):
            lo = start_jd + (step_h - 1) / 24
            hi = test_jd
            break
        last_lon = test_lon
    # Bisección
    for _ in range(20):  # precisión ~30 segundos
        mid = (lo + hi) / 2
        mid_lon = _planet_longitude(mid, swe.MOON)
        # Comparar contra target_lon mod 360
        if target_lon == 0:
            # cruce de 360→0 vs 0+
            if mid_lon > 180:
                lo = mid
            else:
                hi = mid
        else:
            if mid_lon < target_lon:
                lo = mid
            else:
                hi = mid
    next_sign_idx = (start_sign_idx + 1) % 12
    return hi, SIGNS[next_sign_idx]


def _last_aspect_before(end_jd: float, start_jd: float) -> dict | None:
    """Busca el último aspecto exacto que la Luna hizo con un planeta clásico
    antes del end_jd, desde start_jd.

    Estrategia: en cada step de 30 minutos, calcular la diferencia angular
    entre la Luna y cada planeta. Detectar el último cruce por uno de los
    ángulos clásicos (0/60/90/120/180) dentro de orbe.
    """
    if not SWE_AVAILABLE:
        return None

    step_h = 0.5  # 30 minutos
    n_steps = max(1, int((end_jd - start_jd) * 24 / step_h))
    last_aspect: dict | None = None

    for planet_name in VOC_ASPECT_PLANETS:
        planet_id = SWE_PLANETS[planet_name]
        previous_diff = None
        for step in range(n_steps + 1):
            jd = start_jd + step * step_h / 24
            moon_lon = _planet_longitude(jd, swe.MOON)
            planet_lon = _planet_longitude(jd, planet_id)
            angular_distance = (moon_lon - planet_lon) % 360
            # Para cada aspecto clásico, ver cuán cerca estamos
            for aspect_name, target_angle in CLASSICAL_ASPECTS:
                # Diferencia con respecto al ángulo del aspecto (módulo 360)
                d = ((angular_distance - target_angle) + 180) % 360 - 180
                if previous_diff is not None:
                    p_d = previous_diff.get(aspect_name)
                    # Cruce de signo en la distancia → aspecto exacto en algún punto
                    if p_d is not None and (p_d * d <= 0) and abs(p_d - d) < 30:
                        # Refinar el momento exacto por interpolación lineal
                        if abs(p_d - d) > 1e-9:
                            frac = p_d / (p_d - d)
                            exact_jd = start_jd + (step - 1 + frac) * step_h / 24
                        else:
                            exact_jd = jd
                        candidate = {
                            "planet": planet_name,
                            "aspect": aspect_name,
                            "jd": exact_jd,
                            "datetime_utc": _jd_to_dt(exact_jd).isoformat(),
                        }
                        if (last_aspect is None) or (exact_jd > last_aspect["jd"]):
                            last_aspect = candidate
                previous_diff = previous_diff or {}
                previous_diff[aspect_name] = d
    return last_aspect


def void_of_course() -> dict:
    """Calcula la ventana VOC actual de la Luna.

    Returns:
      {
        "currently_voc": bool,
        "moon_sign": str,
        "next_sign": str,
        "sign_change_at_utc": ISO datetime,
        "last_exact_aspect": {planet, aspect, datetime_utc} | None,
        "voc_window_utc": [start, end] | None,   # None si la Luna acaba de
                                                  # cambiar de signo y aún
                                                  # no hace aspectos
        "weak_voc": bool,                         # Excepción Lilly (Cnc/Tau/Sag/Pis)
      }
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible"}

    now = datetime.now(timezone.utc)
    now_jd = _dt_to_jd(now)
    moon_lon = _planet_longitude(now_jd, swe.MOON)
    sign_idx = int(moon_lon // 30)
    current_sign = SIGNS[sign_idx]

    sign_change_jd, next_sign = _next_sign_change(now_jd)
    sign_change_dt = _jd_to_dt(sign_change_jd)

    # Buscar el último aspecto exacto desde el momento en que la Luna entró
    # a este signo hasta el cambio futuro de signo.
    sign_entry_lon_target = sign_idx * 30
    # Búsqueda hacia atrás del momento en que la Luna estaba en ese grado.
    # Para no recalcular demasiado, usamos backward search en pasos de 1h
    # con bisección al detectar el cruce.
    back_jd = now_jd
    for step_h in range(1, 80):  # hasta ~3 días atrás (la Luna pasa ~2.5 días en signo)
        test_jd = now_jd - step_h / 24
        test_lon = _planet_longitude(test_jd, swe.MOON)
        if int(test_lon // 30) != sign_idx:
            back_jd = test_jd
            break

    last_aspect = _last_aspect_before(sign_change_jd, back_jd)

    currently_voc = False
    voc_window = None
    if last_aspect:
        if last_aspect["jd"] < now_jd < sign_change_jd:
            currently_voc = True
        voc_window = [
            _jd_to_dt(last_aspect["jd"]).isoformat(),
            sign_change_dt.isoformat(),
        ]

    weak_voc = current_sign in VOC_WEAK_SIGNS

    return {
        "currently_voc": currently_voc,
        "moon_sign": current_sign,
        "next_sign": next_sign,
        "sign_change_at_utc": sign_change_dt.isoformat(),
        "last_exact_aspect": (
            {k: v for k, v in last_aspect.items() if k != "jd"}
            if last_aspect else None
        ),
        "voc_window_utc": voc_window,
        "weak_voc": weak_voc,
        "weak_voc_reason": (
            f"Luna en {current_sign} performa aunque esté VOC (Lilly, CA 1647)"
            if weak_voc else None
        ),
    }


def moon_daily_summary() -> dict:
    """Resumen completo de la Luna para hoy (uso de Helios y endpoint /today)."""
    return {
        "phase": moon_phase_now(),
        "void_of_course": void_of_course(),
    }
