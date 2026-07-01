"""Resolución de timezone offline desde lat/lng.

Antes (motor v4): cuando un profile no traía `tz_str`, Kerykeion caía en
geocoding online vía geonames → si la red está caída o la API tarda, el
endpoint se cuelga. Con timezonefinder resolvemos el IANA tz localmente
en <1ms sin depender de internet.

Singleton lazy-load: timezonefinder carga ~45MB de shapefiles a memoria
la primera vez; lo retenemos en el proceso para no pagar ese costo en
cada request.
"""
from __future__ import annotations

from logger import get_logger

logger = get_logger("astro.timezones")

_FALLBACK_TZ = "America/Bogota"
_tf_singleton = None


def _get_tf():
    """Lazy-load del TimezoneFinder (~45MB en memoria, se carga 1 vez)."""
    global _tf_singleton
    if _tf_singleton is None:
        try:
            from timezonefinder import TimezoneFinder
            _tf_singleton = TimezoneFinder()
            logger.info("[Astro/tz] TimezoneFinder cargado")
        except ImportError:
            logger.warning(
                "[Astro/tz] timezonefinder no instalado; fallback a "
                f"{_FALLBACK_TZ}. Instalar: pip install timezonefinder"
            )
            _tf_singleton = False  # sentinel: no reintentes
    return _tf_singleton or None


def resolve_timezone(lat: float | None, lng: float | None) -> str:
    """Devuelve un IANA tz_str (ej. 'America/Bogota') para lat/lng.

    Reglas:
      - Si lat/lng son None o inválidos → fallback Colombia.
      - Si timezonefinder no está instalado → fallback Colombia.
      - Si el punto cae en océano/sin tz definido → fallback Colombia.

    El fallback Colombia es intencional: el despliegue por defecto opera en
    Colombia — si no podemos resolver la zona, es mejor asumir CO que dejar el
    dato vacío (que rompe Kerykeion). Configurable según el despliegue.
    """
    if lat is None or lng is None:
        return _FALLBACK_TZ
    try:
        lat = float(lat)
        lng = float(lng)
    except (TypeError, ValueError):
        return _FALLBACK_TZ

    tf = _get_tf()
    if tf is None:
        return _FALLBACK_TZ

    try:
        tz = tf.timezone_at(lng=lng, lat=lat)
        if tz:
            return tz
    except Exception as e:
        logger.warning(f"[Astro/tz] timezone_at falló para ({lat},{lng}): {e}")
    return _FALLBACK_TZ
