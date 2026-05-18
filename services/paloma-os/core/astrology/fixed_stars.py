"""Estrellas fijas: conjunciones a planetas/ángulos natales.

Gaia.yaml habla de "ciclos colectivos" e impacto histórico; las estrellas
fijas son uno de los marcadores más usados (Regulus en MC = liderazgo,
Algol conjunción Marte = violencia, Spica en ASC = bendición creativa, etc.).

Implementación: swisseph.fixstar2_ut() devuelve longitud eclíptica de cada
estrella. Detectamos conjunciones dentro de un orbe pequeño (1° clásico)
con planetas y ángulos del subject.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from logger import get_logger

logger = get_logger("astro.fixed_stars")

try:
    import swisseph as swe
    SWE_AVAILABLE = True
except ImportError:
    SWE_AVAILABLE = False


# Catalog de estrellas relevantes con magnitud aparente y significado clásico.
# Nombres usan la convención swisseph (lo que reconoce swe.fixstar2_ut).
FIXED_STARS: list[dict] = [
    # ─── Royal Stars (Persas — 4 guardianes del cielo) ───
    {"name": "Regulus", "swe_name": "Regulus", "magnitude": 1.4,
     "category": "royal", "domain": "Liderazgo, realeza, éxito si evita venganza"},
    {"name": "Aldebaran", "swe_name": "Aldebaran", "magnitude": 0.9,
     "category": "royal", "domain": "Integridad, honor, éxito por mérito"},
    {"name": "Antares", "swe_name": "Antares", "magnitude": 1.1,
     "category": "royal", "domain": "Pasión guerrera, intensidad, riesgo de extremos"},
    {"name": "Fomalhaut", "swe_name": "Fomalhaut", "magnitude": 1.2,
     "category": "royal", "domain": "Carisma místico, fama artística, riesgo de adicción"},
    # ─── Estrellas notables ───
    {"name": "Algol", "swe_name": "Algol", "magnitude": 2.1,
     "category": "challenging", "domain": "Cabeza de Medusa — pérdida, violencia, decapitación simbólica"},
    {"name": "Spica", "swe_name": "Spica", "magnitude": 1.0,
     "category": "beneficial", "domain": "Bendición pura, talento creativo, protección"},
    {"name": "Sirius", "swe_name": "Sirius", "magnitude": -1.5,
     "category": "beneficial", "domain": "Fama duradera, brillo intelectual, ambición"},
    {"name": "Arcturus", "swe_name": "Arcturus", "magnitude": -0.1,
     "category": "beneficial", "domain": "Logros artísticos, justicia, prosperidad"},
    {"name": "Vega", "swe_name": "Vega", "magnitude": 0.0,
     "category": "beneficial", "domain": "Magnetismo, fama por arte/música, hospitalidad"},
    {"name": "Capella", "swe_name": "Capella", "magnitude": 0.1,
     "category": "neutral", "domain": "Curiosidad insaciable, viajes, complejidad mental"},
    {"name": "Procyon", "swe_name": "Procyon", "magnitude": 0.4,
     "category": "mixed", "domain": "Ascenso rápido seguido de caída si soberbia"},
    {"name": "Betelgeuse", "swe_name": "Betelgeuse", "magnitude": 0.5,
     "category": "beneficial", "domain": "Éxito militar/atlético, honor"},
    {"name": "Rigel", "swe_name": "Rigel", "magnitude": 0.1,
     "category": "beneficial", "domain": "Honores duraderos, prosperidad técnica"},
    {"name": "Pollux", "swe_name": "Pollux", "magnitude": 1.1,
     "category": "challenging", "domain": "Atletismo, audacia, riesgo de violencia"},
    {"name": "Castor", "swe_name": "Castor", "magnitude": 1.6,
     "category": "mixed", "domain": "Pulsión escribir/comunicar, pero riesgo legal"},
    {"name": "Alphard", "swe_name": "Alphard", "magnitude": 2.0,
     "category": "challenging", "domain": "Pasión sin control, intoxicación, riesgo agua"},
    {"name": "Alcyone", "swe_name": "Alcyone", "magnitude": 2.9,
     "category": "mixed", "domain": "Llanto / visión mística (Pléyades central)"},
    {"name": "Deneb", "swe_name": "Deneb Adige", "magnitude": 1.3,
     "category": "beneficial", "domain": "Mente ingeniosa, escritura, viajes inspirados"},
    {"name": "Altair", "swe_name": "Altair", "magnitude": 0.8,
     "category": "mixed", "domain": "Audacia, liderazgo militar, riesgo de impulsividad"},
    {"name": "Achernar", "swe_name": "Achernar", "magnitude": 0.5,
     "category": "beneficial", "domain": "Éxito en religión o filosofía"},
    # Estrellas con peso histórico para mundano (Gaia)
    {"name": "Polaris", "swe_name": "Polaris", "magnitude": 2.0,
     "category": "spiritual", "domain": "Orientación, propósito espiritual fijo"},
    {"name": "Canopus", "swe_name": "Canopus", "magnitude": -0.7,
     "category": "beneficial", "domain": "Viajes largos, navegación, sabiduría"},
]


# Puntos del subject sobre los que detectamos conjunciones
TARGET_POINTS = [
    "Sun", "Moon", "Mercury", "Venus", "Mars",
    "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto",
    "Ascendant", "Medium_Coeli", "Descendant", "Imum_Coeli",
]


def _star_longitude(swe_name: str, jd: float) -> float | None:
    """Devuelve la longitud eclíptica de una estrella fija en grados 0-360."""
    try:
        # swe.fixstar2_ut devuelve (pos, name, retflag). Si la estrella no
        # está en sefstars.txt lanza ValueError.
        pos, _name, _ret = swe.fixstar2_ut(swe_name, jd, swe.FLG_SWIEPH)
        return pos[0] % 360
    except Exception as e:
        logger.debug(f"[Astro/stars] No se pudo calcular {swe_name}: {e}")
        return None


def _jd_for_subject(subject: Any) -> float | None:
    """Construye el JD UT a partir del subject (campos year/month/day/hour/minute UT)."""
    if not SWE_AVAILABLE:
        return None
    # Kerykeion expone iso_utc_time o ut_time. Si no, reconstruimos desde
    # year/month/day/hour/minute (que ya están en UTC en los modelos v5).
    iso = getattr(subject, "iso_utc_time", None) or getattr(subject, "utc_time", None)
    if iso:
        try:
            if isinstance(iso, str):
                dt = datetime.fromisoformat(iso.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return swe.julday(
                    dt.year, dt.month, dt.day, dt.hour + dt.minute / 60 + dt.second / 3600
                )
        except (TypeError, ValueError):
            pass
    # Fallback: usar campos crudos
    try:
        h = float(getattr(subject, "hour", 0))
        m = float(getattr(subject, "minute", 0))
        return swe.julday(
            int(getattr(subject, "year", 2000)),
            int(getattr(subject, "month", 1)),
            int(getattr(subject, "day", 1)),
            h + m / 60,
        )
    except Exception:
        return None


def fixed_star_conjunctions(
    subject: Any,
    *,
    orb: float = 1.0,
    categories: list[str] | None = None,
) -> dict:
    """Detecta conjunciones de planetas y ángulos natales con estrellas fijas.

    Args:
      subject: AstrologicalSubjectModel
      orb: orbe en grados (default 1°, clásico)
      categories: filtrar a estos tipos ('royal', 'beneficial', 'challenging',
                  'mixed', 'neutral', 'spiritual'). None = todas.

    Returns:
      {
        "subject_date": "YYYY-MM-DD",
        "conjunctions": [
          {
            "star": "Regulus", "category": "royal", "magnitude": 1.4,
            "star_longitude": 149.85,
            "natal_point": "Medium_Coeli", "natal_longitude": 149.20,
            "orb": 0.65,
            "domain": "..."
          }, ...
        ]
      }
    """
    if not SWE_AVAILABLE:
        return {"error": "swisseph no disponible", "conjunctions": []}

    from core.astrology.engine import _extract_point

    jd = _jd_for_subject(subject)
    if jd is None:
        return {"error": "no se pudo determinar JD", "conjunctions": []}

    # Recolectar puntos natales con su longitud absoluta
    natal_points: dict[str, float] = {}
    for name in TARGET_POINTS:
        raw = _extract_point(subject, name)
        if not raw:
            continue
        abs_p = raw.get("abs_pos") or raw.get("absolute_position")
        if abs_p is None:
            continue
        try:
            natal_points[name] = float(abs_p) % 360
        except (TypeError, ValueError):
            continue

    # Para cada estrella, calcular su longitud y buscar conjunciones
    star_list = (
        [s for s in FIXED_STARS if s["category"] in categories]
        if categories else FIXED_STARS
    )

    conjunctions = []
    for star in star_list:
        slon = _star_longitude(star["swe_name"], jd)
        if slon is None:
            continue
        for point_name, plon in natal_points.items():
            # Calcular orbe (diferencia angular mínima)
            d = abs((slon - plon + 180) % 360 - 180)
            if d <= orb:
                conjunctions.append({
                    "star": star["name"],
                    "category": star["category"],
                    "magnitude": star["magnitude"],
                    "star_longitude": round(slon, 4),
                    "natal_point": point_name,
                    "natal_longitude": round(plon, 4),
                    "orb": round(d, 3),
                    "domain": star["domain"],
                })

    # Ordenar por orbe ascendente (más exactos primero)
    conjunctions.sort(key=lambda c: c["orb"])

    return {
        "subject_name": getattr(subject, "name", ""),
        "subject_date": f"{getattr(subject, 'year', 0):04d}-"
                        f"{getattr(subject, 'month', 0):02d}-"
                        f"{getattr(subject, 'day', 0):02d}",
        "orb_used": orb,
        "conjunctions": conjunctions,
    }
