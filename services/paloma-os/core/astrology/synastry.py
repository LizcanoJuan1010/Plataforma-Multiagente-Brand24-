"""Sinastría completa + Comparación N-way (multi-subject).

Esta es la pieza que cierra el feature: el usuario podrá seleccionar 2+ sujetos
de su lista y obtener un análisis comparativo profundo. Para N=2 hay sinastría
clásica completa; para N≥3 hay dinámica grupal (matriz pairwise + métricas
agregadas).

Capas:
  - relationship_score(a, b)   → score Discepolo oficial 0-30+ (RelationshipScoreFactory)
  - house_overlay(a, b)        → overlays bidireccionales (HouseComparisonFactory)
  - composite_chart(a, b)      → carta compuesta midpoint (CompositeSubjectFactory)
  - synastry_aspects(a, b)     → aspectos cruzados (AspectsFactory.synastry_aspects)
  - compare_n_subjects(subjects) → núcleo del multi-select (N pairs + group_dynamics)
  - compare_n_from_storage(user_id, subject_ids) → carga desde MongoDB y compara
"""
from __future__ import annotations

import itertools
from typing import Any

from logger import get_logger

logger = get_logger("astro.synastry")

try:
    from kerykeion import (
        RelationshipScoreFactory,
        HouseComparisonFactory,
        CompositeSubjectFactory,
        AspectsFactory,
        ChartDataFactory,
        SynastryAspects,
    )
    KERYKEION_V5_AVAILABLE = True
except ImportError:
    KERYKEION_V5_AVAILABLE = False


# ─────────────────── Sinastría 2-personas ───────────────────


def relationship_score(a: Any, b: Any, *, only_major_aspects: bool = True) -> dict:
    """Score Discepolo (RelationshipScoreFactory) — categorías oficiales 0-30+.

    Niveles:
      0-5: Minimal relationship
      5-10: Medium relationship
      10-15: Important relationship
      15-20: Very important relationship
      20-30: Exceptional relationship
      30+: Rare exceptional relationship
    """
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}
    try:
        rsf = RelationshipScoreFactory(a, b, use_only_major_aspects=only_major_aspects)
        result = rsf.get_relationship_score()
    except Exception as e:
        logger.error(f"[Astro/synastry] RelationshipScoreFactory falló: {e}")
        return {"error": f"RelationshipScoreFactory: {e}"}

    if hasattr(result, "model_dump"):
        return result.model_dump(mode="json")
    if hasattr(result, "dict"):
        return result.dict()
    return {"_raw": str(result)}


def house_overlay(a: Any, b: Any) -> dict:
    """Análisis bidireccional de overlays de casa.

    HouseComparisonFactory pone los planetas de cada sujeto en las casas
    del otro: "tu Venus en su Casa 7" (Venus de A en House 7 de B). Es la
    materia prima narrativa más rica de la sinastría.

    Returns:
      {
        "a_in_b": [{planet, house_in_b, sign_in_b, ...}],
        "b_in_a": [{planet, house_in_a, sign_in_a, ...}],
      }
    """
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}
    try:
        # HouseComparisonFactory(first, second) — bidireccional
        hcf = HouseComparisonFactory(a, b)
        result = hcf.get_house_comparison()
    except Exception as e:
        logger.error(f"[Astro/synastry] HouseComparisonFactory falló: {e}")
        return {"error": f"HouseComparisonFactory: {e}"}

    if hasattr(result, "model_dump"):
        return result.model_dump(mode="json")
    if hasattr(result, "dict"):
        return result.dict()
    return {"_raw": str(result)}


def composite_chart(a: Any, b: Any, *, name: str | None = None) -> dict:
    """Carta compuesta midpoint (CompositeSubjectFactory).

    Representa la 'tercera entidad' que es la relación. Sus aspectos,
    casas y planetas se interpretan como las dinámicas del vínculo.
    """
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}
    try:
        csf = CompositeSubjectFactory(
            a, b,
            chart_name=name or f"{getattr(a, 'name', 'A')} + {getattr(b, 'name', 'B')}",
        )
        composite = csf.get_midpoint_composite_subject_model()
    except Exception as e:
        logger.error(f"[Astro/synastry] CompositeSubjectFactory falló: {e}")
        return {"error": f"CompositeSubjectFactory: {e}"}

    if hasattr(composite, "model_dump"):
        return composite.model_dump(mode="json")
    if hasattr(composite, "dict"):
        return composite.dict()
    return {"_raw": str(composite)}


def synastry_aspects(a: Any, b: Any) -> list[dict]:
    """Aspectos cruzados entre las dos cartas (planeta de A vs planeta de B).

    Reemplaza el SynastryAspects.all_aspects legacy. Usa AspectsFactory.synastry_aspects
    cuando está disponible (más limpio); fallback al SynastryAspects v4 si falla.
    """
    if not KERYKEION_V5_AVAILABLE:
        return []
    out: list[dict] = []
    try:
        af = AspectsFactory(first_subject=a, second_subject=b)
        aspects = af.synastry_aspects()
    except Exception:
        # Fallback al wrapper viejo (sigue funcionando en v5)
        try:
            sa = SynastryAspects(a, b)
            aspects = sa.all_aspects
        except Exception as e:
            logger.error(f"[Astro/synastry] Aspectos sinastría: {e}")
            return []
    for asp in aspects:
        if hasattr(asp, "model_dump"):
            out.append(asp.model_dump())
        elif isinstance(asp, dict):
            out.append(asp)
        else:
            out.append({
                "p1_name": getattr(asp, "p1_name", ""),
                "p2_name": getattr(asp, "p2_name", ""),
                "aspect": getattr(asp, "aspect", ""),
                "orbit": getattr(asp, "orbit", 0),
                "aspect_degrees": getattr(asp, "aspect_degrees", 0),
            })
    return out


def synastry_full(a: Any, b: Any) -> dict:
    """Sinastría completa entre 2 personas — el caso clásico.

    Bundle de:
      - relationship_score (Discepolo)
      - house_overlay (bidireccional)
      - composite_chart (midpoint)
      - aspects (cross-chart)
      - chart_data_synastry (de ChartDataFactory — incluye element/quality dist.)

    También calcula 'element_balance' y 'modality_balance' del par para que
    Eros pueda hablar de "fuego↔agua" sin que el LLM lo invente.
    """
    if not KERYKEION_V5_AVAILABLE:
        return {"error": "Kerykeion v5 no disponible"}

    from core.astrology.engine import subject_to_dict

    return {
        "a": subject_to_dict(a, include_minor_points=False),
        "b": subject_to_dict(b, include_minor_points=False),
        "relationship_score": relationship_score(a, b),
        "house_overlay": house_overlay(a, b),
        "composite": composite_chart(a, b),
        "aspects": synastry_aspects(a, b),
        "element_balance": _element_modality_balance(a, b),
    }


def _element_modality_balance(a: Any, b: Any) -> dict:
    """Tabla resumida de elementos y modalidades del par."""
    from core.astrology.engine import _extract_point
    from core.astrology.patterns import SIGN_ELEMENT, SIGN_MODALITY, _norm_sign

    PERSONAL = ["Sun", "Moon", "Mercury", "Venus", "Mars"]

    def tally(subject):
        elements = {"fire": 0, "earth": 0, "air": 0, "water": 0}
        modalities = {"cardinal": 0, "fixed": 0, "mutable": 0}
        for p in PERSONAL:
            raw = _extract_point(subject, p)
            if raw:
                sign = _norm_sign(raw.get("sign", ""))
                e = SIGN_ELEMENT.get(sign, "")
                m = SIGN_MODALITY.get(sign, "")
                if e in elements: elements[e] += 1
                if m in modalities: modalities[m] += 1
        return elements, modalities

    ea, ma = tally(a)
    eb, mb = tally(b)
    return {
        "a": {"elements": ea, "modalities": ma},
        "b": {"elements": eb, "modalities": mb},
    }


# ─────────────────── Comparación N-way ───────────────────


def compare_n_subjects(subjects: list[Any]) -> dict:
    """Núcleo del feature multi-select. Recibe N subjects (N>=2) y devuelve:
      - subjects: serialización ligera de cada uno
      - pairwise: C(N,2) pares con score + overlays + composite + aspects
      - group_dynamics: métricas agregadas del grupo (tensión, armonía, elementos)

    Para N=2 esto es equivalente a synastry_full() pero con el mismo shape;
    Eros y el frontend pueden tratar 2 y 3+ uniformemente.
    """
    if len(subjects) < 2:
        return {"error": "Se requieren al menos 2 sujetos para comparar"}
    if len(subjects) > 6:
        return {"error": "Máximo 6 sujetos por comparación (latencia y claridad)"}

    from core.astrology.engine import subject_to_dict, natal_chart_data

    serialized = [subject_to_dict(s, include_minor_points=False) for s in subjects]

    # Distribución ponderada Kerykeion por sujeto — el frontend la usa para
    # mostrar el mismo % de elementos/modalidades que el SVG. Si falla
    # silenciosamente (subject inválido, etc.), lo dejamos en None y el
    # frontend cae al conteo simple como fallback.
    for ser, s in zip(serialized, subjects):
        try:
            cd = natal_chart_data(s)
            ser["element_distribution"] = cd.get("element_distribution") or {}
            ser["quality_distribution"] = cd.get("quality_distribution") or {}
        except Exception as e:  # noqa: BLE001
            logger.warning(f"[synastry] distribution falló para {getattr(s, 'name', '?')}: {e}")
            ser["element_distribution"] = None
            ser["quality_distribution"] = None

    pairwise = []
    # Métricas agregadas para group_dynamics
    total_aspects = 0
    harmonious = 0   # trine + sextile
    tense = 0        # square + opposition
    neutral = 0      # conjunction + others

    for i, j in itertools.combinations(range(len(subjects)), 2):
        a, b = subjects[i], subjects[j]
        name_a = getattr(a, "name", f"Subject{i}")
        name_b = getattr(b, "name", f"Subject{j}")
        try:
            score = relationship_score(a, b)
        except Exception as e:
            score = {"error": str(e)}
        try:
            overlays = house_overlay(a, b)
        except Exception as e:
            overlays = {"error": str(e)}
        try:
            composite = composite_chart(a, b, name=f"{name_a} ↔ {name_b}")
        except Exception as e:
            composite = {"error": str(e)}
        try:
            aspects = synastry_aspects(a, b)
        except Exception as e:
            aspects = []

        # Tally para group_dynamics
        for asp in aspects:
            atype = (asp.get("aspect") or "").lower()
            total_aspects += 1
            if atype in ("trine", "sextile"): harmonious += 1
            elif atype in ("square", "opposition"): tense += 1
            else: neutral += 1

        pairwise.append({
            "a_index": i, "b_index": j,
            "a_name": name_a, "b_name": name_b,
            "score": score,
            "house_overlay": overlays,
            "composite": composite,
            "aspects": aspects,
            "element_balance": _element_modality_balance(a, b),
        })

    # Group dynamics — solo sentido si N>=3
    group_dynamics: dict = {}
    if len(subjects) >= 3:
        harmony_index = harmonious / total_aspects if total_aspects > 0 else 0
        tension_index = tense / total_aspects if total_aspects > 0 else 0

        # Distribución agregada de elementos para todo el grupo
        from core.astrology.engine import _extract_point
        from core.astrology.patterns import SIGN_ELEMENT, SIGN_MODALITY, _norm_sign

        elements_group = {"fire": 0, "earth": 0, "air": 0, "water": 0}
        modalities_group = {"cardinal": 0, "fixed": 0, "mutable": 0}
        for s in subjects:
            for p in ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"]:
                raw = _extract_point(s, p)
                if raw:
                    sign = _norm_sign(raw.get("sign", ""))
                    e = SIGN_ELEMENT.get(sign, "")
                    m = SIGN_MODALITY.get(sign, "")
                    if e in elements_group: elements_group[e] += 1
                    if m in modalities_group: modalities_group[m] += 1

        # Identificar el planeta más aspectado (= dominant_planet del grupo)
        planet_aspect_count: dict[str, int] = {}
        for pair in pairwise:
            for asp in pair["aspects"]:
                p1 = asp.get("p1_name") or asp.get("p1") or ""
                p2 = asp.get("p2_name") or asp.get("p2") or ""
                planet_aspect_count[p1] = planet_aspect_count.get(p1, 0) + 1
                planet_aspect_count[p2] = planet_aspect_count.get(p2, 0) + 1
        dominant = max(planet_aspect_count.items(), key=lambda kv: kv[1])[0] if planet_aspect_count else None

        group_dynamics = {
            "n_subjects": len(subjects),
            "n_pairs": len(pairwise),
            "total_cross_aspects": total_aspects,
            "harmony_index": round(harmony_index, 3),
            "tension_index": round(tension_index, 3),
            "neutral_index": round(neutral / total_aspects, 3) if total_aspects > 0 else 0,
            "elements_distribution": elements_group,
            "modalities_distribution": modalities_group,
            "dominant_planet": dominant,
            "dominant_aspect_count": planet_aspect_count.get(dominant, 0) if dominant else 0,
        }

    return {
        "n_subjects": len(subjects),
        "subjects": serialized,
        "pairwise": pairwise,
        "group_dynamics": group_dynamics,
    }


async def compare_n_from_storage(
    user_id: str, subject_ids: list[str],
) -> dict:
    """Carga los birth_profiles desde MongoDB y construye los subjects.

    Esta es la función que se llama desde el endpoint REST y desde el tool
    LLM `ephemeris_compare_subjects`. Encapsula toda la complejidad:
    multi-tenant, sanitización, manejo de errores parciales.
    """
    from core.astrology_storage import get_birth_profile
    from core.astrology.engine import build_subject

    if not subject_ids:
        return {"error": "subject_ids vacío"}

    subjects = []
    missing = []
    for sid in subject_ids:
        profile = await get_birth_profile(user_id, sid)
        if not profile:
            missing.append(sid)
            continue
        try:
            s = build_subject(profile)
            subjects.append(s)
        except Exception as e:
            logger.error(f"[Astro/compare] build_subject({sid}) falló: {e}")
            missing.append(sid)

    if len(subjects) < 2:
        return {
            "error": "Se necesitan al menos 2 sujetos con perfil completo.",
            "missing": missing,
            "loaded": len(subjects),
        }

    result = compare_n_subjects(subjects)
    if missing:
        result["partial"] = True
        result["missing_subjects"] = missing
    return result
