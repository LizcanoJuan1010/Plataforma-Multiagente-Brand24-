"""PalomaOS — core/astrology (motor v5).

Paquete nuevo que reemplaza astrology_tools.py legacy. Usa:
  - Kerykeion v5.12+ (factories: AstrologicalSubjectFactory, ChartDataFactory,
    AspectsFactory, SynastryAspects, RelationshipScoreFactory,
    HouseComparisonFactory, CompositeSubjectFactory, MoonPhaseDetailsFactory,
    PlanetaryReturnFactory, TransitsTimeRangeFactory, EphemerisDataFactory)
  - swisseph nativo (eclipses, estrellas fijas, sunrise/sunset, retornos custom)
  - flatlib (astrología tradicional: dignidades, almuten, traslación de luz)
  - timezonefinder (resolución IANA tz offline desde lat/lng)

Diseño:
  - Cada módulo expone funciones puras que reciben dicts/Subjects y devuelven
    JSON-serializable dicts. Sin estado global.
  - `engine.py` es el único lugar que toca AstrologicalSubjectFactory; todos
    los demás reciben el modelo ya construido.
  - Retro-compat: el módulo `astrology_tools.py` legacy delega aquí cuando
    config.ASTROLOGY_ENGINE == "v5" (default) y mantiene sus firmas públicas
    intactas para que app.py y los tools no se enteren.
"""

from core.astrology.engine import (
    build_subject,
    subject_to_dict,
    natal_chart_data,
    transit_chart_data,
    synastry_chart_data,
)
from core.astrology.timezones import resolve_timezone

__all__ = [
    "build_subject",
    "subject_to_dict",
    "natal_chart_data",
    "transit_chart_data",
    "synastry_chart_data",
    "resolve_timezone",
]
