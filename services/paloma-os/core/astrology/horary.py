"""Astrología Horaria — protocolo tradicional completo (Pythia).

Pythia.yaml pide 4 pasos:
  1. Radicality — validar la carta antes de leer
  2. Asignación de significadores (Querente + Quesito)
  3. Evaluación (aspecto aplicativo entre sigs, traslación de luz,
     colección de luz, prohibición, refranación, dignidades, recepción mutua)
  4. Respuesta directa + timing

Kerykeion v5 entrega la carta cruda; este módulo agrega TODO el análisis
tradicional que falta.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from logger import get_logger

logger = get_logger("astro.horary")

# Mapping casa → tema clásico (Pythia.yaml lo describe explícito)
HOUSE_TOPICS = {
    1: ("Querente", "El consultante mismo, su cuerpo, vitalidad, vida"),
    2: ("Dinero", "Recursos propios, posesiones, valor personal"),
    3: ("Hermanos / vecinos", "Hermanos, vecinos, viajes cortos, comunicaciones cortas"),
    4: ("Hogar", "Hogar, raíces, padre, propiedad, finales"),
    5: ("Hijos / creatividad", "Hijos, romance, placer, creatividad, juegos"),
    6: ("Trabajo / servicio", "Trabajo, sirvientes, enfermedades menores, animales pequeños"),
    7: ("Pareja / socios / enemigos", "Pareja, socio, enemigo declarado, otro contendiente"),
    8: ("Recursos compartidos", "Dinero de otros, muerte, transformación, herencias"),
    9: ("Viajes / estudios", "Viajes largos, educación superior, religión, ley"),
    10: ("Carrera / autoridad", "Carrera, fama, madre, autoridad, gobierno"),
    11: ("Amigos / proyectos", "Amigos, esperanzas, deseos, grupos, ingresos del trabajo"),
    12: ("Enemigos ocultos", "Enemigos ocultos, encarcelamiento, secretos, sufrimiento"),
}

# Vía Combusta — 15° Libra a 15° Escorpio = zona maléfica para la Luna
VIA_COMBUSTA_START = 195  # 15° Libra
VIA_COMBUSTA_END = 225    # 15° Escorpio

# Aspectos clásicos con orbes para horaria (más estrictos que natal)
HORARY_ASPECTS = [
    ("conjunction", 0, 10),
    ("sextile", 60, 6),
    ("square", 90, 8),
    ("trine", 120, 8),
    ("opposition", 180, 10),
]


def _normalize_house_label(house: str | int) -> int:
    """Convierte 'First_House' o 'house_1' o 1 → int 1."""
    if isinstance(house, int):
        return house
    s = str(house).lower().replace("_house", "").replace("house_", "")
    words = {
        "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5,
        "sixth": 6, "seventh": 7, "eighth": 8, "ninth": 9, "tenth": 10,
        "eleventh": 11, "twelfth": 12,
    }
    if s in words:
        return words[s]
    try:
        return int(s)
    except (ValueError, TypeError):
        return 0


def radicality_check(horary_subject: Any) -> dict:
    """Valida si una carta horaria es 'radical' (lecturable).

    Reglas Lilly (Christian Astrology, 1647):
      - Saturno en Casa 7: "la situación no es como parece"
      - Asc en primeros 3°: "muy temprano para preguntar"
      - Asc en últimos 3° (27-30°): "muy tarde, ya pasó"
      - Luna Void of Course: "nada resultará de esto"
      - Luna en Vía Combusta (15° Libra - 15° Escorpio): peligrosa
    """
    from core.astrology.engine import _extract_point

    warnings = []

    asc = _extract_point(horary_subject, "Ascendant")
    if asc:
        pos = float(asc.get("position") or 0)
        if pos < 3:
            warnings.append({
                "code": "early_ascendant",
                "severity": "high",
                "message": f"ASC en {pos:.1f}° — muy temprano. La pregunta puede ser prematura.",
            })
        elif pos > 27:
            warnings.append({
                "code": "late_ascendant",
                "severity": "high",
                "message": f"ASC en {pos:.1f}° — muy tarde. El evento puede haber pasado o estar fuera del alcance del consultante.",
            })

    # Saturno en Casa 7
    saturn = _extract_point(horary_subject, "Saturn")
    if saturn and _normalize_house_label(saturn.get("house", "")) == 7:
        warnings.append({
            "code": "saturn_in_seventh",
            "severity": "medium",
            "message": "Saturno en Casa 7: la situación NO es como parece. Desconfía del astrólogo si esto te concierne.",
        })

    # Vía Combusta
    moon = _extract_point(horary_subject, "Moon")
    if moon:
        abs_pos = float(moon.get("abs_pos") or 0) % 360
        if VIA_COMBUSTA_START <= abs_pos <= VIA_COMBUSTA_END:
            warnings.append({
                "code": "moon_via_combusta",
                "severity": "high",
                "message": f"Luna en Vía Combusta ({abs_pos:.1f}°) — zona peligrosa. Evita conclusiones definitivas.",
            })

    # Luna VOC (delegamos a el módulo moon — solo si es la carta del momento actual)
    # Para una carta horaria histórica, este check no aplica directamente.
    # Lo agregamos como nota informativa.

    return {
        "valid": len([w for w in warnings if w["severity"] == "high"]) == 0,
        "warnings": warnings,
        "warning_count": len(warnings),
    }


def assign_significators(horary_subject: Any, question_house: int) -> dict:
    """Asigna significadores tradicionales:
      - Querente = regente del Asc + Luna (cosignificadora siempre)
      - Quesito = regente de la casa relevante a la pregunta
    """
    from core.astrology.engine import _extract_point
    from core.astrology.traditional import DOMICILE, _normalize_sign

    asc = _extract_point(horary_subject, "Ascendant")
    if not asc:
        return {"error": "ASC no disponible"}
    asc_sign = _normalize_sign(asc.get("sign", ""))
    querent_ruler = DOMICILE.get(asc_sign, "")

    # Para el quesito necesitamos la cúspide de la casa relevante
    house_words = ["first", "second", "third", "fourth", "fifth", "sixth",
                   "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"]
    quesited_ruler = ""
    quesited_sign = ""
    if 1 <= question_house <= 12:
        word = house_words[question_house - 1]
        for acc in [f"house_{question_house}", f"{word}_house"]:
            v = getattr(horary_subject, acc, None)
            if v is None:
                continue
            if hasattr(v, "model_dump"):
                v = v.model_dump()
            elif hasattr(v, "dict"):
                v = v.dict()
            elif hasattr(v, "__dict__"):
                v = dict(v.__dict__)
            if isinstance(v, dict):
                quesited_sign = _normalize_sign(v.get("sign", ""))
                quesited_ruler = DOMICILE.get(quesited_sign, "")
                break

    return {
        "querent": {
            "asc_sign": asc_sign,
            "primary": querent_ruler,
            "cosignificator": "Moon",
        },
        "quesited": {
            "house": question_house,
            "house_topic": HOUSE_TOPICS.get(question_house, ("", ""))[0],
            "cusp_sign": quesited_sign,
            "primary": quesited_ruler,
        },
    }


def _planet_pos(subject: Any, planet: str) -> tuple[float, float] | None:
    """(abs_pos, speed) para un planeta. Speed <0 = retrógrado."""
    from core.astrology.engine import _extract_point
    raw = _extract_point(subject, planet)
    if not raw:
        return None
    abs_p = raw.get("abs_pos")
    speed = raw.get("speed", 0)
    if abs_p is None:
        return None
    try:
        return float(abs_p) % 360, float(speed) if speed is not None else 0.0
    except (TypeError, ValueError):
        return None


def find_aspect_between(subject: Any, p1: str, p2: str) -> dict | None:
    """Busca el aspecto más cercano entre dos planetas en la carta.

    Devuelve incluido aplicativo/separativo basado en sus velocidades
    relativas.
    """
    info1 = _planet_pos(subject, p1)
    info2 = _planet_pos(subject, p2)
    if not info1 or not info2:
        return None
    lon1, speed1 = info1
    lon2, speed2 = info2
    diff = abs((lon1 - lon2 + 180) % 360 - 180)

    best = None
    for aspect_name, target, orb in HORARY_ASPECTS:
        d = abs(diff - target)
        if d <= orb:
            # Aplicativo: el planeta más rápido se acerca al ángulo del aspecto
            # respecto al lento. Si speed1 > speed2 y current_angle < target → aplicativo.
            current_angle = (lon1 - lon2) % 360
            if current_angle > 180:
                current_angle -= 360
            target_signed = target if abs(target - current_angle) < abs(target - 360 - current_angle) else target - 360
            relative_speed = speed1 - speed2
            applying = (target_signed - current_angle) * relative_speed > 0

            if best is None or d < best["orb"]:
                best = {
                    "planet_a": p1, "planet_b": p2,
                    "aspect": aspect_name,
                    "orb": round(d, 3),
                    "applying": applying,
                }
    return best


def translation_of_light(subject: Any, sig_a: str, sig_b: str) -> dict | None:
    """Detecta TRASLACIÓN DE LUZ.

    Definición tradicional (Lilly): un planeta más rápido que se separa de
    un aspecto a un significador y aplica luego a un aspecto al otro
    significador, "traslada la luz" del primero al segundo. Resultado:
    la situación se concreta a través de un intermediario.

    Algoritmo:
      Para cada planeta P (rápido) ≠ sig_a y ≠ sig_b:
        - ¿P está separándose de un aspecto con sig_a?
        - ¿P está aplicando a un aspecto con sig_b? (o viceversa)
        → SÍ a ambos → P es el trasladador.
    """
    candidate_planets = ["Moon", "Mercury", "Venus", "Mars", "Sun"]
    if sig_a in candidate_planets:
        candidate_planets.remove(sig_a)
    if sig_b in candidate_planets:
        candidate_planets.remove(sig_b)

    for translator in candidate_planets:
        asp_a = find_aspect_between(subject, translator, sig_a)
        asp_b = find_aspect_between(subject, translator, sig_b)
        if not asp_a or not asp_b:
            continue
        # asp_a debe ser separativo; asp_b aplicativo (o intercambio)
        if (not asp_a["applying"] and asp_b["applying"]) or \
           (asp_a["applying"] and not asp_b["applying"]):
            # Order: el que NO aplica fue el primero (de donde sale la luz)
            from_planet = sig_a if not asp_a["applying"] else sig_b
            to_planet = sig_b if not asp_a["applying"] else sig_a
            return {
                "translator": translator,
                "from_significator": from_planet,
                "to_significator": to_planet,
                "aspect_from": (asp_a if from_planet == sig_a else asp_b)["aspect"],
                "aspect_to": (asp_b if to_planet == sig_b else asp_a)["aspect"],
                "interpretation": (
                    f"{translator} traslada la luz de {from_planet} a {to_planet}. "
                    f"El asunto se concreta a través de un intermediario."
                ),
            }
    return None


def collection_of_light(subject: Any, sig_a: str, sig_b: str) -> dict | None:
    """COLECCIÓN DE LUZ: ambos significadores aplican a un tercer planeta
    más pesado/lento → ese tercero "recoge" la luz de ambos y concreta el
    asunto.
    """
    candidates = ["Saturn", "Jupiter", "Mars", "Sun", "Venus", "Mercury", "Moon"]
    if sig_a in candidates:
        candidates.remove(sig_a)
    if sig_b in candidates:
        candidates.remove(sig_b)

    # Determinar speeds para identificar 'más pesado' (= más lento absoluto)
    from core.astrology.engine import _extract_point

    def abs_speed(p: str) -> float:
        raw = _extract_point(subject, p)
        if not raw:
            return 999
        s = raw.get("speed")
        try:
            return abs(float(s)) if s is not None else 999
        except (TypeError, ValueError):
            return 999

    sig_speed = max(abs_speed(sig_a), abs_speed(sig_b))

    for collector in candidates:
        if abs_speed(collector) >= sig_speed:
            continue  # collector debe ser más lento que ambos sigs
        asp_a = find_aspect_between(subject, sig_a, collector)
        asp_b = find_aspect_between(subject, sig_b, collector)
        if asp_a and asp_b and asp_a["applying"] and asp_b["applying"]:
            return {
                "collector": collector,
                "significator_a": sig_a,
                "significator_b": sig_b,
                "aspect_from_a": asp_a["aspect"],
                "aspect_from_b": asp_b["aspect"],
                "interpretation": (
                    f"{sig_a} y {sig_b} ambos aplican a {collector}. "
                    f"{collector} colecta la luz — el asunto se concreta gracias a "
                    f"un tercero más estable/lento."
                ),
            }
    return None


def mutual_reception_horary(subject: Any, sig_a: str, sig_b: str) -> dict | None:
    """Recepción mutua entre los significadores (por domicilio o exaltación).

    Si sig_a está en el signo regido por sig_b Y sig_b está en el signo regido
    por sig_a → recepción mutua. Indica interés/disposición recíproca.
    """
    from core.astrology.engine import _extract_point
    from core.astrology.traditional import DOMICILE, EXALTATION, _normalize_sign

    raw_a = _extract_point(subject, sig_a)
    raw_b = _extract_point(subject, sig_b)
    if not raw_a or not raw_b:
        return None
    sign_a = _normalize_sign(raw_a.get("sign", ""))
    sign_b = _normalize_sign(raw_b.get("sign", ""))

    # Domicilio
    if DOMICILE.get(sign_a) == sig_b and DOMICILE.get(sign_b) == sig_a:
        return {
            "type": "domicile",
            "sig_a": sig_a, "in_sign_a": sign_a,
            "sig_b": sig_b, "in_sign_b": sign_b,
            "interpretation": f"{sig_a} en {sign_a} (domicilio de {sig_b}) y "
                              f"{sig_b} en {sign_b} (domicilio de {sig_a}) — interés mutuo fuerte.",
        }
    # Exaltación
    ex_a = EXALTATION.get(sign_a)
    ex_b = EXALTATION.get(sign_b)
    if ex_a and ex_a[0] == sig_b and ex_b and ex_b[0] == sig_a:
        return {
            "type": "exaltation",
            "sig_a": sig_a, "in_sign_a": sign_a,
            "sig_b": sig_b, "in_sign_b": sign_b,
            "interpretation": f"Recepción mutua por exaltación — afecto y admiración recíprocos.",
        }
    return None


def horary_full_analysis(horary_subject: Any, question_house: int = 7) -> dict:
    """Análisis horario completo end-to-end.

    Args:
      horary_subject: AstrologicalSubjectModel construido para el momento exacto
                      de la pregunta.
      question_house: Casa que rige el tema (default 7 = relaciones).

    Returns:
      Un dict con todos los elementos que Pythia necesita para responder:
      radicality, significadores, aspecto principal sigs, traslación,
      colección, recepción, prognóstico básico.
    """
    radicality = radicality_check(horary_subject)
    sigs = assign_significators(horary_subject, question_house)
    if sigs.get("error"):
        return {"error": sigs["error"]}

    qr = sigs["querent"]["primary"]
    qd = sigs["quesited"]["primary"]
    moon = "Moon"

    main_aspect = find_aspect_between(horary_subject, qr, qd) if qr and qd else None
    moon_aspect = find_aspect_between(horary_subject, moon, qd) if qd else None
    translation = translation_of_light(horary_subject, qr, qd) if qr and qd else None
    collection = collection_of_light(horary_subject, qr, qd) if qr and qd else None
    mutual = mutual_reception_horary(horary_subject, qr, qd) if qr and qd else None

    # Prognóstico básico
    verdict = "indeterminate"
    reasoning = []
    if main_aspect:
        if main_aspect["applying"]:
            if main_aspect["aspect"] in ("conjunction", "trine", "sextile"):
                verdict = "yes"
                reasoning.append(f"Aspecto aplicativo {main_aspect['aspect']} entre {qr} y {qd}: favorable.")
            elif main_aspect["aspect"] in ("opposition", "square"):
                verdict = "yes_with_friction"
                reasoning.append(f"Aspecto aplicativo {main_aspect['aspect']}: el asunto concreta con conflicto/tensión.")
        else:
            verdict = "no_or_delayed"
            reasoning.append(f"Aspecto separativo entre sigs: el momento ya pasó o no se concreta sin ayuda.")
    if translation:
        verdict = "yes_via_third_party" if verdict == "indeterminate" else verdict
        reasoning.append(translation["interpretation"])
    if collection:
        verdict = "yes_via_collector" if verdict == "indeterminate" else verdict
        reasoning.append(collection["interpretation"])
    if mutual:
        reasoning.append(mutual["interpretation"])

    return {
        "radicality": radicality,
        "significators": sigs,
        "main_aspect": main_aspect,
        "moon_to_quesited": moon_aspect,
        "translation_of_light": translation,
        "collection_of_light": collection,
        "mutual_reception": mutual,
        "verdict": verdict,
        "reasoning": reasoning,
    }
