"""
PalomaOS - Herramientas de Astrologia.
Calculo de cartas natales, transitos, sinastria y cartas horarias
usando la libreria kerykeion (Swiss Ephemeris).
"""
import json
from datetime import datetime, timezone

from logger import get_logger

logger = get_logger("astrology_tools")

try:
    from kerykeion import AstrologicalSubject, SynastryAspects, NatalAspects
    KERYKEION_AVAILABLE = True
except ImportError:
    KERYKEION_AVAILABLE = False
    logger.warning("kerykeion no instalado - herramientas de astrologia no disponibles")


def _subject_to_dict(subject: "AstrologicalSubject") -> dict:
    """Convierte un AstrologicalSubject a diccionario con todas las posiciones."""
    planets = {}
    planet_names = [
        "sun", "moon", "mercury", "venus", "mars",
        "jupiter", "saturn", "uranus", "neptune", "pluto",
        "chiron", "mean_node",
    ]

    for name in planet_names:
        planet = getattr(subject, name, None)
        if planet:
            planets[name] = {
                "name": planet.get("name", name),
                "sign": planet.get("sign", ""),
                "position": round(planet.get("position", 0), 2),
                "abs_pos": round(planet.get("abs_pos", 0), 2),
                "house": planet.get("house", ""),
                "retrograde": planet.get("retrograde", False),
            }

    houses = {}
    for i in range(1, 13):
        house = getattr(subject, f"house_{i}", None) if hasattr(subject, f"house_{i}") else None
        if house:
            houses[f"house_{i}"] = {
                "sign": house.get("sign", ""),
                "position": round(house.get("position", 0), 2),
            }

    return {
        "name": subject.name,
        "birth_date": f"{subject.year}-{subject.month:02d}-{subject.day:02d}",
        "birth_time": f"{subject.hour:02d}:{subject.minute:02d}",
        "city": subject.city,
        "planets": planets,
        "houses": houses,
        "zodiac_type": subject.zodiac_type,
        "house_system": "Placidus",
    }


def _make_subject(
    name: str, year: int, month: int, day: int, hour: int, minute: int,
    city: str = "", lat: float | None = None, lng: float | None = None, tz_str: str | None = None,
) -> "AstrologicalSubject":
    """Create AstrologicalSubject using coords (preferred) or city geocoding as fallback."""
    if lat is not None and lng is not None:
        return AstrologicalSubject(
            name, year, month, day, hour, minute,
            lat=lat, lng=lng, tz_str=tz_str or "America/Bogota",
            city=city or "Location", online=False,
        )
    return AstrologicalSubject(
        name, year, month, day, hour, minute, city=city or "Bogota",
    )


async def calculate_natal_chart(
    date: str,
    time: str,
    city: str = "",
    name: str = "Consultante",
    lat: float | None = None,
    lng: float | None = None,
    tz_str: str | None = None,
) -> str:
    """
    Calcula una carta natal completa.
    date: formato YYYY-MM-DD
    time: formato HH:MM
    Usa lat/lng si estan disponibles, sino geocodifica city.
    """
    if not KERYKEION_AVAILABLE:
        return json.dumps({"error": "kerykeion no esta instalado. Ejecute: pip install kerykeion"})

    try:
        parts = date.split("-")
        year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
        time_parts = time.split(":")
        hour, minute = int(time_parts[0]), int(time_parts[1])

        subject = _make_subject(name, year, month, day, hour, minute, city, lat, lng, tz_str)

        result = _subject_to_dict(subject)

        # Calcular aspectos
        aspects = NatalAspects(subject)
        aspect_list = []
        for aspect in aspects.all_aspects:
            aspect_list.append({
                "p1": aspect.get("p1_name", ""),
                "p2": aspect.get("p2_name", ""),
                "aspect": aspect.get("aspect", ""),
                "orbit": round(aspect.get("orbit", 0), 2),
                "aspect_degrees": aspect.get("aspect_degrees", 0),
            })
        result["aspects"] = aspect_list

        return json.dumps(result, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.error(f"Error calculando carta natal: {e}", exc_info=True)
        return json.dumps({"error": f"Error calculando carta natal: {str(e)}"})


async def calculate_transits(
    natal_date: str,
    natal_time: str,
    natal_city: str = "",
    transit_date: str = "",
    name: str = "Consultante",
    lat: float | None = None,
    lng: float | None = None,
    tz_str: str | None = None,
) -> str:
    """
    Calcula los transitos actuales sobre una carta natal.
    Si transit_date esta vacio, usa la fecha/hora actual.
    """
    if not KERYKEION_AVAILABLE:
        return json.dumps({"error": "kerykeion no esta instalado"})

    try:
        parts = natal_date.split("-")
        year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
        time_parts = natal_time.split(":")
        hour, minute = int(time_parts[0]), int(time_parts[1])

        natal = _make_subject(name, year, month, day, hour, minute, natal_city, lat, lng, tz_str)

        if transit_date:
            t_parts = transit_date.split("-")
            t_year, t_month, t_day = int(t_parts[0]), int(t_parts[1]), int(t_parts[2])
        else:
            now = datetime.now(timezone.utc)
            t_year, t_month, t_day = now.year, now.month, now.day

        transit = _make_subject("Transitos", t_year, t_month, t_day, 12, 0, natal_city, lat, lng, tz_str)

        natal_data = _subject_to_dict(natal)
        transit_data = _subject_to_dict(transit)

        # Calcular aspectos cruzados (transitos sobre natal)
        synastry = SynastryAspects(transit, natal)
        transit_aspects = []
        for aspect in synastry.all_aspects:
            transit_aspects.append({
                "transit_planet": aspect.get("p1_name", ""),
                "natal_planet": aspect.get("p2_name", ""),
                "aspect": aspect.get("aspect", ""),
                "orbit": round(aspect.get("orbit", 0), 2),
            })

        # Identificar retrogrados
        retrogrades = []
        for pname, pdata in transit_data.get("planets", {}).items():
            if pdata.get("retrograde"):
                retrogrades.append({
                    "planet": pdata["name"],
                    "sign": pdata["sign"],
                    "position": pdata["position"],
                })

        result = {
            "natal_chart": natal_data,
            "transit_positions": transit_data["planets"],
            "transit_aspects": transit_aspects,
            "retrogrades": retrogrades,
            "transit_date": f"{t_year}-{t_month:02d}-{t_day:02d}",
        }

        return json.dumps(result, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.error(f"Error calculando transitos: {e}", exc_info=True)
        return json.dumps({"error": f"Error calculando transitos: {str(e)}"})


async def calculate_synastry(
    person1_date: str, person1_time: str, person1_city: str = "", person1_name: str = "Persona 1",
    person2_date: str = "", person2_time: str = "", person2_city: str = "", person2_name: str = "Persona 2",
    lat: float | None = None, lng: float | None = None, tz_str: str | None = None,
) -> str:
    """Calcula la sinastria entre dos personas."""
    if not KERYKEION_AVAILABLE:
        return json.dumps({"error": "kerykeion no esta instalado"})

    try:
        p1_parts = person1_date.split("-")
        p1_time = person1_time.split(":")
        person1 = _make_subject(
            person1_name,
            int(p1_parts[0]), int(p1_parts[1]), int(p1_parts[2]),
            int(p1_time[0]), int(p1_time[1]),
            person1_city, lat, lng, tz_str,
        )

        p2_parts = person2_date.split("-")
        p2_time = person2_time.split(":")
        person2 = _make_subject(
            person2_name,
            int(p2_parts[0]), int(p2_parts[1]), int(p2_parts[2]),
            int(p2_time[0]), int(p2_time[1]),
            person2_city, lat, lng, tz_str,
        )

        p1_data = _subject_to_dict(person1)
        p2_data = _subject_to_dict(person2)

        synastry = SynastryAspects(person1, person2)
        aspects = []
        for aspect in synastry.all_aspects:
            aspects.append({
                "p1_planet": aspect.get("p1_name", ""),
                "p2_planet": aspect.get("p2_name", ""),
                "aspect": aspect.get("aspect", ""),
                "orbit": round(aspect.get("orbit", 0), 2),
                "aspect_degrees": aspect.get("aspect_degrees", 0),
            })

        result = {
            "person1": p1_data,
            "person2": p2_data,
            "synastry_aspects": aspects,
        }

        return json.dumps(result, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.error(f"Error calculando sinastria: {e}", exc_info=True)
        return json.dumps({"error": f"Error calculando sinastria: {str(e)}"})


async def calculate_horary(
    city: str = "",
    question: str = "",
    lat: float | None = None,
    lng: float | None = None,
    tz_str: str | None = None,
) -> str:
    """
    Genera una carta horaria para el momento actual.
    La carta horaria se levanta en el momento exacto de la pregunta.
    """
    if not KERYKEION_AVAILABLE:
        return json.dumps({"error": "kerykeion no esta instalado"})

    try:
        now = datetime.now(timezone.utc)
        subject = _make_subject(
            "Carta Horaria",
            now.year, now.month, now.day,
            now.hour, now.minute,
            city, lat, lng, tz_str,
        )

        result = _subject_to_dict(subject)
        result["question"] = question
        result["timestamp"] = now.isoformat()

        aspects = NatalAspects(subject)
        aspect_list = []
        for aspect in aspects.all_aspects:
            aspect_list.append({
                "p1": aspect.get("p1_name", ""),
                "p2": aspect.get("p2_name", ""),
                "aspect": aspect.get("aspect", ""),
                "orbit": round(aspect.get("orbit", 0), 2),
            })
        result["aspects"] = aspect_list

        return json.dumps(result, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.error(f"Error calculando carta horaria: {e}", exc_info=True)
        return json.dumps({"error": f"Error calculando carta horaria: {str(e)}"})


async def get_daily_positions(
    city: str = "Bogota",
    lat: float | None = None,
    lng: float | None = None,
    tz_str: str | None = None,
) -> str:
    """Obtiene las posiciones planetarias actuales para el dia de hoy."""
    if not KERYKEION_AVAILABLE:
        return json.dumps({"error": "kerykeion no esta instalado"})

    try:
        now = datetime.now(timezone.utc)
        subject = _make_subject(
            "Posiciones del Dia",
            now.year, now.month, now.day,
            now.hour, now.minute,
            city, lat, lng, tz_str,
        )

        data = _subject_to_dict(subject)

        retrogrades = []
        for pname, pdata in data.get("planets", {}).items():
            if pdata.get("retrograde"):
                retrogrades.append(pdata["name"])

        # Fase lunar simplificada
        moon_pos = data["planets"].get("moon", {}).get("abs_pos", 0)
        sun_pos = data["planets"].get("sun", {}).get("abs_pos", 0)
        diff = (moon_pos - sun_pos) % 360
        if diff < 45:
            moon_phase = "Luna Nueva"
        elif diff < 90:
            moon_phase = "Cuarto Creciente"
        elif diff < 135:
            moon_phase = "Gibosa Creciente"
        elif diff < 180:
            moon_phase = "Luna Llena"
        elif diff < 225:
            moon_phase = "Gibosa Menguante"
        elif diff < 270:
            moon_phase = "Cuarto Menguante"
        elif diff < 315:
            moon_phase = "Menguante"
        else:
            moon_phase = "Balsámica"

        result = {
            "date": now.strftime("%Y-%m-%d"),
            "time_utc": now.strftime("%H:%M"),
            "positions": data["planets"],
            "retrogrades": retrogrades,
            "moon_phase": moon_phase,
            "moon_sign": data["planets"].get("moon", {}).get("sign", ""),
        }

        return json.dumps(result, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.error(f"Error obteniendo posiciones diarias: {e}", exc_info=True)
        return json.dumps({"error": f"Error obteniendo posiciones: {str(e)}"})
