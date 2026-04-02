"""
PalomaOS - Deteccion de postura politica (Stance Detection).
Zero-shot stance detection usando LLM para clasificar postura
sobre temas clave de campana.
"""
import asyncio
import json
from datetime import datetime, timezone

from config import get_llm_client, MODEL_NAME
from logger import get_logger

logger = get_logger("stance")

# Temas clave de la campana presidencial colombiana 2026
CAMPAIGN_TOPICS = {
    "seguridad": "Seguridad ciudadana, lucha contra el crimen, narcotrafico, extradicion, fuerza publica",
    "economia": "Politica economica, impuestos, reforma tributaria, empleo, inflacion, costo de vida",
    "paz": "Proceso de paz, dialogo con guerrillas, paz total, ELN, FARC disidencias, cese al fuego",
    "corrupcion": "Lucha contra la corrupcion, transparencia, contratacion publica, control fiscal",
    "salud": "Sistema de salud, reforma EPS, acceso a salud, pensiones",
    "educacion": "Educacion publica, universidades, acceso, calidad educativa",
    "medio_ambiente": "Medio ambiente, fracking, mineria, cambio climatico, glifosato",
    "migracion": "Migracion venezolana, fronteras, integracion de migrantes",
    "reforma_politica": "Reforma politica, instituciones, democracia, elecciones",
    "derechos_sociales": "Derechos de minorias, igualdad, inclusion, genero",
}

_STANCE_PROMPT = """Eres un analista politico experto en Colombia. Analiza el siguiente texto y determina la postura del autor sobre cada tema politico que sea relevante.

TEMAS POLITICOS A EVALUAR:
{topics}

INSTRUCCIONES:
- Solo incluye temas que esten claramente referenciados en el texto
- Para cada tema, clasifica la postura como: "a_favor", "en_contra", "neutral", o "ambiguo"
- Incluye la confianza (0.0-1.0) y la evidencia textual
- Si el texto no menciona ningun tema, retorna una lista vacia

Responde UNICAMENTE con JSON valido:
{{"stances": [{{"topic": "tema", "stance": "a_favor|en_contra|neutral|ambiguo", "confidence": 0.8, "evidence": "fragmento del texto"}}], "target_candidate": "nombre si aplica", "narrative_frame": "ataque|defensa|propuesta|denuncia|logro|crisis|opinion|noticia"}}

Texto: {text}"""


async def detect_stance(text: str, topics: dict[str, str] | None = None) -> dict:
    """Detecta postura sobre temas politicos usando LLM.

    Returns: {
        "stances": [{"topic": str, "stance": str, "confidence": float, "evidence": str}],
        "target_candidate": str,
        "narrative_frame": str,
    }
    """
    if not text or len(text.strip()) < 20:
        return {"stances": [], "target_candidate": "", "narrative_frame": "opinion"}

    topics = topics or CAMPAIGN_TOPICS
    topics_str = "\n".join(f"- {k}: {v}" for k, v in topics.items())

    try:
        client = get_llm_client()
        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[{
                "role": "user",
                "content": _STANCE_PROMPT.format(topics=topics_str, text=text[:800]),
            }],
            temperature=0.1,
            max_tokens=500,
        )
        raw = response.choices[0].message.content.strip()
        start = raw.find("{")
        end = raw.rfind("}") + 1
        if start >= 0 and end > start:
            result = json.loads(raw[start:end])
            return {
                "stances": result.get("stances", []),
                "target_candidate": result.get("target_candidate", ""),
                "narrative_frame": result.get("narrative_frame", "opinion"),
            }
    except Exception as e:
        logger.warning(f"[Stance] Error: {e}")

    return {"stances": [], "target_candidate": "", "narrative_frame": "opinion"}


async def detect_stance_batch(texts: list[str], max_concurrent: int = 5) -> list[dict]:
    """Detecta stance en batch con concurrencia limitada."""
    semaphore = asyncio.Semaphore(max_concurrent)

    async def _detect(text: str) -> dict:
        async with semaphore:
            return await detect_stance(text)

    return await asyncio.gather(*[_detect(t) for t in texts])


def aggregate_stances(stances_list: list[dict]) -> dict:
    """Agrega stances de multiples textos por tema.

    Returns: {
        "topic_name": {
            "a_favor": count,
            "en_contra": count,
            "neutral": count,
            "ambiguo": count,
            "total": count,
            "dominant_stance": str,
            "avg_confidence": float,
        }
    }
    """
    topic_stats: dict[str, dict] = {}

    for result in stances_list:
        for stance in result.get("stances", []):
            topic = stance.get("topic", "")
            label = stance.get("stance", "neutral")
            confidence = stance.get("confidence", 0.5)

            if topic not in topic_stats:
                topic_stats[topic] = {
                    "a_favor": 0, "en_contra": 0, "neutral": 0, "ambiguo": 0,
                    "total": 0, "confidence_sum": 0.0,
                }
            topic_stats[topic][label] = topic_stats[topic].get(label, 0) + 1
            topic_stats[topic]["total"] += 1
            topic_stats[topic]["confidence_sum"] += confidence

    # Calcular dominantes y promedios
    for topic, stats in topic_stats.items():
        total = stats["total"]
        stats["avg_confidence"] = round(stats.pop("confidence_sum") / max(total, 1), 3)
        counts = {k: stats[k] for k in ("a_favor", "en_contra", "neutral", "ambiguo")}
        stats["dominant_stance"] = max(counts, key=counts.get)

    return topic_stats


def get_candidate_stances(stances_list: list[dict]) -> dict:
    """Agrupa stances por candidato mencionado.

    Returns: {"candidate_name": {"topic": {"a_favor": n, "en_contra": n, ...}}}
    """
    by_candidate: dict[str, list[dict]] = {}

    for result in stances_list:
        candidate = result.get("target_candidate", "")
        if candidate:
            by_candidate.setdefault(candidate, []).append(result)

    return {
        candidate: aggregate_stances(results)
        for candidate, results in by_candidate.items()
    }


def get_narrative_distribution(stances_list: list[dict]) -> dict:
    """Distribucion de marcos narrativos.

    Returns: {"ataque": n, "defensa": n, ...}
    """
    distribution: dict[str, int] = {}
    for result in stances_list:
        frame = result.get("narrative_frame", "opinion")
        distribution[frame] = distribution.get(frame, 0) + 1
    return distribution
