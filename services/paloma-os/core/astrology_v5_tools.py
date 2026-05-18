"""Tools v5 para el LLM: 14 nuevas herramientas + 5 existentes upgradeadas.

Estas funciones son thin wrappers que:
  1. Validan argumentos requeridos (devuelven JSON con `missing_fields` si faltan).
  2. Delegan al paquete `core.astrology/`.
  3. Retornan SIEMPRE un string JSON serializable (lo que el LLM espera).

Patrón de naming: `_v5_<concepto>(arguments: dict) -> str`.

Las firmas OpenAI function-calling viven en `TOOL_SCHEMAS_V5` al final.
Estas se agregan al `TOOL_SCHEMAS` global de tools.py vía un merge.
"""
from __future__ import annotations

import json
from typing import Any

from logger import get_logger

logger = get_logger("astrology_v5_tools")


def _err(msg: str) -> str:
    return json.dumps({"error": msg})


def _profile_from_args(args: dict) -> dict | None:
    """Helper: construye un profile dict desde args del LLM.

    Acepta dos formas:
      A) Inline: {date, time, city, lat, lng, tz_str, name}
      B) Lookup: {user_id, subject_id} → lee de Mongo (asíncrono, requiere await)

    Devolvemos None si los args no son válidos.
    """
    name = args.get("name") or "Consultante"
    date = args.get("date") or args.get("birth_date") or args.get("natal_date")
    time = args.get("time") or args.get("birth_time") or args.get("natal_time") or "12:00"
    if not date:
        return None
    return {
        "name": name,
        "birth_date": date,
        "birth_time": time,
        "birth_place": args.get("city") or args.get("birth_place") or "",
        "lat": args.get("lat"),
        "lng": args.get("lng"),
        "tz_str": args.get("tz_str"),
    }


# ─────────────────── Tools nuevas ───────────────────


async def _v5_relationship_score(args: dict) -> str:
    """ephemeris_relationship_score: score Discepolo oficial entre 2 personas."""
    from core.astrology.engine import build_subject
    from core.astrology.synastry import relationship_score
    try:
        p1 = {
            "name": args.get("person1_name", "Persona 1"),
            "birth_date": args["person1_date"],
            "birth_time": args["person1_time"],
            "birth_place": args.get("person1_city", ""),
            "lat": args.get("person1_lat"), "lng": args.get("person1_lng"),
            "tz_str": args.get("person1_tz"),
        }
        p2 = {
            "name": args.get("person2_name", "Persona 2"),
            "birth_date": args["person2_date"],
            "birth_time": args["person2_time"],
            "birth_place": args.get("person2_city", ""),
            "lat": args.get("person2_lat"), "lng": args.get("person2_lng"),
            "tz_str": args.get("person2_tz"),
        }
    except KeyError as e:
        return _err(f"missing_fields: {e}. Requeridos: person1_date, person1_time, person2_date, person2_time")
    a = build_subject(p1)
    b = build_subject(p2)
    return json.dumps(relationship_score(a, b), ensure_ascii=False)


async def _v5_house_overlay(args: dict) -> str:
    """ephemeris_house_overlay: bidireccional, planetas de A en casas de B y viceversa."""
    from core.astrology.engine import build_subject
    from core.astrology.synastry import house_overlay
    p1 = _profile_from_args({k.replace("person1_", ""): v for k, v in args.items() if k.startswith("person1_")})
    p2 = _profile_from_args({k.replace("person2_", ""): v for k, v in args.items() if k.startswith("person2_")})
    if not p1 or not p2:
        return _err("missing_fields: requiere person1_date, person2_date como mínimo")
    a = build_subject(p1)
    b = build_subject(p2)
    return json.dumps(house_overlay(a, b), ensure_ascii=False)


async def _v5_composite(args: dict) -> str:
    """ephemeris_composite: carta compuesta midpoint."""
    from core.astrology.engine import build_subject
    from core.astrology.synastry import composite_chart
    p1 = _profile_from_args({k.replace("person1_", ""): v for k, v in args.items() if k.startswith("person1_")})
    p2 = _profile_from_args({k.replace("person2_", ""): v for k, v in args.items() if k.startswith("person2_")})
    if not p1 or not p2:
        return _err("missing_fields: requiere person1_date, person2_date como mínimo")
    a = build_subject(p1)
    b = build_subject(p2)
    return json.dumps(composite_chart(a, b), ensure_ascii=False)


async def _v5_compare_subjects(args: dict) -> str:
    """ephemeris_compare_subjects: lee subjects desde DB y compara N≥2.

    Esta es LA herramienta del feature multi-select. El frontend manda
    user_id + subject_ids al chat; cuando Eros la llama, lee perfiles del
    contexto sin que el LLM tenga que pasar fechas a mano.
    """
    user_id = args.get("user_id")
    subject_ids = args.get("subject_ids") or []
    if isinstance(subject_ids, str):
        # Permitir CSV "self,abc123,xyz"
        subject_ids = [s.strip() for s in subject_ids.split(",") if s.strip()]
    if not user_id:
        return _err("missing_fields: requiere user_id")
    if len(subject_ids) < 2:
        return _err("subject_ids debe tener al menos 2 elementos")

    from core.astrology.synastry import compare_n_from_storage
    result = await compare_n_from_storage(user_id, subject_ids)
    return json.dumps(result, ensure_ascii=False)


async def _v5_progressions(args: dict) -> str:
    """ephemeris_progressions: progresiones secundarias a target_date."""
    from core.astrology.transits import progressed_chart
    profile = _profile_from_args(args)
    if not profile:
        return _err("missing_fields: requiere date (o birth_date)")
    return json.dumps(progressed_chart(profile, args.get("target_date")), ensure_ascii=False)


async def _v5_planetary_return(args: dict) -> str:
    """ephemeris_planetary_return: solar | lunar | saturn | jupiter."""
    from core.astrology.transits import (
        next_solar_return, next_lunar_return,
        next_saturn_return, next_jupiter_return,
    )
    body = (args.get("body") or "solar").lower()
    profile = _profile_from_args(args)
    if not profile:
        return _err("missing_fields: requiere date (o birth_date)")
    if body == "solar":
        return json.dumps(next_solar_return(profile, args.get("year")), ensure_ascii=False)
    if body == "lunar":
        return json.dumps(next_lunar_return(profile, args.get("year"), args.get("month")), ensure_ascii=False)
    if body == "saturn":
        return json.dumps(next_saturn_return(profile), ensure_ascii=False)
    if body == "jupiter":
        return json.dumps(next_jupiter_return(profile), ensure_ascii=False)
    return _err(f"body inválido: {body!r}. Use solar | lunar | saturn | jupiter")


async def _v5_eclipses(args: dict) -> str:
    """ephemeris_eclipses: próximos N eclipses (solares + lunares)."""
    from core.astrology.transits import upcoming_eclipses
    n = int(args.get("n", 4))
    lat = float(args.get("lat", 4.711))
    lng = float(args.get("lng", -74.072))
    return json.dumps(upcoming_eclipses(lat, lng, n), ensure_ascii=False)


async def _v5_traditional(args: dict) -> str:
    """ephemeris_traditional: dignidades + almuten + dispositores + chart ruler."""
    from core.astrology.engine import build_subject
    from core.astrology.traditional import analyze_traditional
    profile = _profile_from_args(args)
    if not profile:
        return _err("missing_fields: requiere date")
    subject = build_subject(profile)
    return json.dumps(analyze_traditional(subject), ensure_ascii=False)


async def _v5_patterns(args: dict) -> str:
    """ephemeris_patterns: stellium, gran trígono, T-cuadrada, yod, gran cruz, etc."""
    from core.astrology.engine import build_subject
    from core.astrology.patterns import detect_patterns
    profile = _profile_from_args(args)
    if not profile:
        return _err("missing_fields: requiere date")
    subject = build_subject(profile)
    return json.dumps(detect_patterns(subject), ensure_ascii=False)


async def _v5_arabic_parts(args: dict) -> str:
    """ephemeris_arabic_parts: Parte de Fortuna + 11 más."""
    from core.astrology.engine import build_subject
    from core.astrology.parts import calculate_parts
    profile = _profile_from_args(args)
    if not profile:
        return _err("missing_fields: requiere date")
    subject = build_subject(profile)
    return json.dumps(calculate_parts(subject), ensure_ascii=False)


async def _v5_fixed_stars(args: dict) -> str:
    """ephemeris_fixed_stars: conjunciones a estrellas fijas relevantes."""
    from core.astrology.engine import build_subject
    from core.astrology.fixed_stars import fixed_star_conjunctions
    profile = _profile_from_args(args)
    if not profile:
        return _err("missing_fields: requiere date")
    subject = build_subject(profile)
    orb = float(args.get("orb", 1.0))
    categories = args.get("categories")
    return json.dumps(
        fixed_star_conjunctions(subject, orb=orb, categories=categories),
        ensure_ascii=False,
    )


async def _v5_void_of_course(args: dict) -> str:
    """ephemeris_void_of_course: ventana VOC actual de la Luna."""
    from core.astrology.moon import void_of_course
    return json.dumps(void_of_course(), ensure_ascii=False)


async def _v5_planetary_hours(args: dict) -> str:
    """ephemeris_planetary_hours: 24 horas del día con planeta regente (orden Caldeo)."""
    from core.astrology.planetary_hours import planetary_hours_today, planetary_hour_now
    lat = float(args.get("lat", 4.711))
    lng = float(args.get("lng", -74.072))
    if args.get("mode") == "now":
        return json.dumps(planetary_hour_now(lat, lng), ensure_ascii=False)
    return json.dumps(
        planetary_hours_today(lat, lng, args.get("date"), args.get("tz_str", "UTC")),
        ensure_ascii=False,
    )


async def _v5_horary_full(args: dict) -> str:
    """ephemeris_horary_full: radicality + sigs + traslación + colección + recepción + verdict."""
    from core.astrology.engine import build_subject_for_moment
    from core.astrology.horary import horary_full_analysis
    from datetime import datetime, timezone
    lat = float(args.get("lat", 4.711))
    lng = float(args.get("lng", -74.072))
    tz_str = args.get("tz_str", "UTC")
    question_house = int(args.get("question_house", 7))
    now = datetime.now(timezone.utc)
    horary = build_subject_for_moment(
        year=now.year, month=now.month, day=now.day,
        hour=now.hour, minute=now.minute,
        lat=lat, lng=lng, tz_str=tz_str,
        name="Horary",
    )
    return json.dumps(horary_full_analysis(horary, question_house), ensure_ascii=False)


async def _v5_country_chart(args: dict) -> str:
    """ephemeris_country_chart: carta natal de un país del catálogo."""
    from core.astrology.mundane import country_natal_chart, list_countries
    country = args.get("country")
    if not country:
        return json.dumps({
            "error": "missing_fields: country",
            "available": [c["key"] for c in list_countries()],
        }, ensure_ascii=False)
    return json.dumps(country_natal_chart(country), ensure_ascii=False)


async def _v5_cardinal_ingress(args: dict) -> str:
    """ephemeris_cardinal_ingress: carta del ingreso del Sol a Aries/Cancer/Libra/Capricorn."""
    from core.astrology.mundane import cardinal_ingress_chart
    year = int(args.get("year", 0))
    ingress = args.get("ingress", "aries")
    lat = float(args.get("lat", 4.711))
    lng = float(args.get("lng", -74.072))
    tz_str = args.get("tz_str", "UTC")
    if year < 1900 or year > 2100:
        return _err("year debe estar entre 1900 y 2100")
    return json.dumps(
        cardinal_ingress_chart(year, ingress, lat, lng, tz_str),
        ensure_ascii=False,
    )


async def _v5_mundane_climate(args: dict) -> str:
    """ephemeris_mundane_climate: clima mundano actual (planetas exteriores + ciclos + próxima conj. J-S)."""
    from core.astrology.mundane import current_mundane_climate
    return json.dumps(current_mundane_climate(), ensure_ascii=False)


# ─────────────────── Tools dispatch table ───────────────────

TOOL_HANDLERS_V5: dict[str, Any] = {
    "ephemeris_relationship_score": _v5_relationship_score,
    "ephemeris_house_overlay": _v5_house_overlay,
    "ephemeris_composite": _v5_composite,
    "ephemeris_compare_subjects": _v5_compare_subjects,
    "ephemeris_progressions": _v5_progressions,
    "ephemeris_planetary_return": _v5_planetary_return,
    "ephemeris_eclipses": _v5_eclipses,
    "ephemeris_traditional": _v5_traditional,
    "ephemeris_patterns": _v5_patterns,
    "ephemeris_arabic_parts": _v5_arabic_parts,
    "ephemeris_fixed_stars": _v5_fixed_stars,
    "ephemeris_void_of_course": _v5_void_of_course,
    "ephemeris_planetary_hours": _v5_planetary_hours,
    "ephemeris_horary_full": _v5_horary_full,
    "ephemeris_country_chart": _v5_country_chart,
    "ephemeris_cardinal_ingress": _v5_cardinal_ingress,
    "ephemeris_mundane_climate": _v5_mundane_climate,
}


# ─────────────────── OpenAI function-calling schemas ───────────────────

TOOL_SCHEMAS_V5: dict[str, dict] = {
    "ephemeris_relationship_score": {
        "type": "function",
        "function": {
            "name": "ephemeris_relationship_score",
            "description": "Calcula el SCORE OFICIAL DE COMPATIBILIDAD (método Ciro Discepolo, 0-30+ puntos) entre 2 personas. Categorías: 0-5 mínima, 5-10 media, 10-15 importante, 15-20 muy importante, 20-30 excepcional, 30+ rara excepcional. PREFERIR esta tool antes de inventar números 0-100.",
            "parameters": {
                "type": "object",
                "properties": {
                    "person1_date": {"type": "string", "description": "YYYY-MM-DD"},
                    "person1_time": {"type": "string", "description": "HH:MM"},
                    "person1_city": {"type": "string"},
                    "person1_name": {"type": "string"},
                    "person1_lat": {"type": "number"},
                    "person1_lng": {"type": "number"},
                    "person1_tz": {"type": "string", "description": "IANA timezone"},
                    "person2_date": {"type": "string", "description": "YYYY-MM-DD"},
                    "person2_time": {"type": "string", "description": "HH:MM"},
                    "person2_city": {"type": "string"},
                    "person2_name": {"type": "string"},
                    "person2_lat": {"type": "number"},
                    "person2_lng": {"type": "number"},
                    "person2_tz": {"type": "string"},
                },
                "required": ["person1_date", "person1_time", "person2_date", "person2_time"],
            },
        },
    },
    "ephemeris_house_overlay": {
        "type": "function",
        "function": {
            "name": "ephemeris_house_overlay",
            "description": "House overlays bidireccional: dónde caen los planetas de la persona A en las casas de B, y viceversa. La materia prima más rica de sinastría narrativa: 'tu Venus en su Casa 7', 'su Saturno en tu Casa 10'.",
            "parameters": {
                "type": "object",
                "properties": {
                    "person1_date": {"type": "string"}, "person1_time": {"type": "string"},
                    "person1_city": {"type": "string"}, "person1_name": {"type": "string"},
                    "person1_lat": {"type": "number"}, "person1_lng": {"type": "number"},
                    "person1_tz": {"type": "string"},
                    "person2_date": {"type": "string"}, "person2_time": {"type": "string"},
                    "person2_city": {"type": "string"}, "person2_name": {"type": "string"},
                    "person2_lat": {"type": "number"}, "person2_lng": {"type": "number"},
                    "person2_tz": {"type": "string"},
                },
                "required": ["person1_date", "person2_date"],
            },
        },
    },
    "ephemeris_composite": {
        "type": "function",
        "function": {
            "name": "ephemeris_composite",
            "description": "Carta compuesta (midpoint) entre 2 personas — representa la 'tercera entidad' que es la relación. Devuelve posiciones de planetas compuestos y casas.",
            "parameters": {
                "type": "object",
                "properties": {
                    "person1_date": {"type": "string"}, "person1_time": {"type": "string"},
                    "person1_lat": {"type": "number"}, "person1_lng": {"type": "number"},
                    "person1_tz": {"type": "string"}, "person1_name": {"type": "string"},
                    "person2_date": {"type": "string"}, "person2_time": {"type": "string"},
                    "person2_lat": {"type": "number"}, "person2_lng": {"type": "number"},
                    "person2_tz": {"type": "string"}, "person2_name": {"type": "string"},
                },
                "required": ["person1_date", "person2_date"],
            },
        },
    },
    "ephemeris_compare_subjects": {
        "type": "function",
        "function": {
            "name": "ephemeris_compare_subjects",
            "description": "MULTI-SUBJECT: Compara N (2-6) sujetos guardados del usuario. Lee birth_profiles desde DB; el LLM solo pasa user_id y subject_ids. Para N=2 devuelve sinastría clásica (score+overlays+composite+aspects). Para N>=3 agrega group_dynamics (harmony_index, tension_index, elementos agregados, planeta dominante). USAR cuando el contexto traiga [PERFILES_EN_COMPARACION] o el usuario refiera a varios sujetos.",
            "parameters": {
                "type": "object",
                "properties": {
                    "user_id": {"type": "string", "description": "ID del usuario (viene del contexto)"},
                    "subject_ids": {
                        "type": "array", "items": {"type": "string"},
                        "description": "Lista de subject_ids a comparar (mínimo 2, máximo 6)"
                    },
                },
                "required": ["user_id", "subject_ids"],
            },
        },
    },
    "ephemeris_progressions": {
        "type": "function",
        "function": {
            "name": "ephemeris_progressions",
            "description": "Progresiones secundarias (1 día = 1 año). Devuelve carta progresada a una fecha objetivo. Útil para 'qué viene en esta etapa de mi vida'.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "birth_date YYYY-MM-DD"},
                    "time": {"type": "string", "description": "HH:MM"},
                    "lat": {"type": "number"}, "lng": {"type": "number"},
                    "tz_str": {"type": "string"},
                    "target_date": {"type": "string", "description": "Fecha hacia la cual progresar (default hoy)"},
                },
                "required": ["date"],
            },
        },
    },
    "ephemeris_planetary_return": {
        "type": "function",
        "function": {
            "name": "ephemeris_planetary_return",
            "description": "Próximo RETORNO planetario: solar (anual), lunar (mensual), saturn (~29.5 años) o jupiter (~12 años).",
            "parameters": {
                "type": "object",
                "properties": {
                    "body": {"type": "string", "enum": ["solar", "lunar", "saturn", "jupiter"]},
                    "date": {"type": "string"}, "time": {"type": "string"},
                    "lat": {"type": "number"}, "lng": {"type": "number"}, "tz_str": {"type": "string"},
                    "year": {"type": "integer", "description": "Año del retorno (default año actual)"},
                    "month": {"type": "integer", "description": "Solo para lunar (default mes actual)"},
                },
                "required": ["body", "date"],
            },
        },
    },
    "ephemeris_eclipses": {
        "type": "function",
        "function": {
            "name": "ephemeris_eclipses",
            "description": "Próximos N eclipses (solares + lunares) con tipo, fecha exacta UTC y eje zodiacal.",
            "parameters": {
                "type": "object",
                "properties": {
                    "n": {"type": "integer", "description": "Cantidad de cada tipo (default 4)"},
                    "lat": {"type": "number"}, "lng": {"type": "number"},
                },
                "required": [],
            },
        },
    },
    "ephemeris_traditional": {
        "type": "function",
        "function": {
            "name": "ephemeris_traditional",
            "description": "Análisis TRADICIONAL: dignidades esenciales (domicilio/exaltación/detrimento/caída/triplicidad/término/face), almuten figuris, dispositores, recepciones mutuas y regente del Ascendente (chart ruler). LO QUE PYTHIA Y URANIA NECESITAN.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string"}, "time": {"type": "string"},
                    "lat": {"type": "number"}, "lng": {"type": "number"}, "tz_str": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["date"],
            },
        },
    },
    "ephemeris_patterns": {
        "type": "function",
        "function": {
            "name": "ephemeris_patterns",
            "description": "Detecta PATRONES GEOMÉTRICOS: stellium (3+ planetas mismo signo), gran trígono, T-cuadrada, yod (dedo de Dios), gran cruz, kite/cometa, rectángulo místico.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string"}, "time": {"type": "string"},
                    "lat": {"type": "number"}, "lng": {"type": "number"}, "tz_str": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["date"],
            },
        },
    },
    "ephemeris_arabic_parts": {
        "type": "function",
        "function": {
            "name": "ephemeris_arabic_parts",
            "description": "Calcula las 12 PARTES ÁRABES principales: Fortuna, Espíritu, Amor/Eros, Necesidad, Victoria, Coraje, Catástrofe, Matrimonio, Muerte, Padre, Madre, Hijos. Con signo, grado, casa.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string"}, "time": {"type": "string"},
                    "lat": {"type": "number"}, "lng": {"type": "number"}, "tz_str": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["date"],
            },
        },
    },
    "ephemeris_fixed_stars": {
        "type": "function",
        "function": {
            "name": "ephemeris_fixed_stars",
            "description": "Detecta conjunciones de planetas/ángulos natales con ESTRELLAS FIJAS relevantes (Regulus, Algol, Spica, Antares, Sirius, etc.). Orbe default 1°.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string"}, "time": {"type": "string"},
                    "lat": {"type": "number"}, "lng": {"type": "number"}, "tz_str": {"type": "string"},
                    "name": {"type": "string"},
                    "orb": {"type": "number", "description": "Orbe en grados (default 1.0)"},
                    "categories": {
                        "type": "array",
                        "items": {"type": "string", "enum": ["royal", "beneficial", "challenging", "mixed", "neutral", "spiritual"]},
                        "description": "Filtrar a estos tipos. Default: todas",
                    },
                },
                "required": ["date"],
            },
        },
    },
    "ephemeris_void_of_course": {
        "type": "function",
        "function": {
            "name": "ephemeris_void_of_course",
            "description": "Calcula la ventana VOID OF COURSE actual de la Luna: último aspecto exacto antes del cambio de signo + ventana VOC. Pythia y Helios lo usan para decidir si iniciar algo nuevo.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    "ephemeris_planetary_hours": {
        "type": "function",
        "function": {
            "name": "ephemeris_planetary_hours",
            "description": "Horas planetarias del día (orden Caldeo): 12 diurnas + 12 nocturnas con su planeta regente y actividades recomendadas. Modo 'now' devuelve solo la hora actual.",
            "parameters": {
                "type": "object",
                "properties": {
                    "lat": {"type": "number"}, "lng": {"type": "number"},
                    "tz_str": {"type": "string"},
                    "date": {"type": "string", "description": "YYYY-MM-DD (default hoy)"},
                    "mode": {"type": "string", "enum": ["day", "now"], "description": "'day' = 24h completas, 'now' = solo la hora actual"},
                },
                "required": ["lat", "lng"],
            },
        },
    },
    "ephemeris_horary_full": {
        "type": "function",
        "function": {
            "name": "ephemeris_horary_full",
            "description": "Carta horaria completa para una pregunta del momento: radicality check (Lilly), asignación de significadores (querente+quesito), aspecto principal, TRASLACIÓN DE LUZ, COLECCIÓN DE LUZ, recepción mutua y veredicto. Para Pythia.",
            "parameters": {
                "type": "object",
                "properties": {
                    "lat": {"type": "number"}, "lng": {"type": "number"},
                    "tz_str": {"type": "string"},
                    "question_house": {
                        "type": "integer", "minimum": 1, "maximum": 12,
                        "description": "Casa del tema: 2=dinero, 5=hijos/romance, 7=pareja/socio/enemigo, 10=carrera, etc. Default 7.",
                    },
                },
                "required": ["lat", "lng"],
            },
        },
    },
    "ephemeris_country_chart": {
        "type": "function",
        "function": {
            "name": "ephemeris_country_chart",
            "description": "Carta natal de un PAÍS (independencia/fundación). Disponibles: colombia, usa, mexico, argentina, brasil, chile, peru, venezuela, ecuador, spain, uk, france, etc. Para Gaia.",
            "parameters": {
                "type": "object",
                "properties": {
                    "country": {"type": "string", "description": "Key del catálogo (lowercase). Ej: 'colombia', 'usa'."},
                },
                "required": ["country"],
            },
        },
    },
    "ephemeris_cardinal_ingress": {
        "type": "function",
        "function": {
            "name": "ephemeris_cardinal_ingress",
            "description": "Carta del momento exacto del ingreso del Sol a 0° Aries/Cancer/Libra/Capricorn — base de las predicciones trimestrales (Ptolemy) en astrología mundana.",
            "parameters": {
                "type": "object",
                "properties": {
                    "year": {"type": "integer", "minimum": 1900, "maximum": 2100},
                    "ingress": {"type": "string", "enum": ["aries", "cancer", "libra", "capricorn"]},
                    "lat": {"type": "number"}, "lng": {"type": "number"},
                    "tz_str": {"type": "string"},
                },
                "required": ["year", "ingress", "lat", "lng"],
            },
        },
    },
    "ephemeris_mundane_climate": {
        "type": "function",
        "function": {
            "name": "ephemeris_mundane_climate",
            "description": "Resumen del clima MUNDANO actual: posiciones de planetas exteriores (Júpiter, Saturno, Urano, Neptuno, Plutón, Quirón), ciclos generacionales activos (Plutón Acuario 2024-44, etc.) y próxima conjunción Júpiter-Saturno. Para Gaia.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
}
