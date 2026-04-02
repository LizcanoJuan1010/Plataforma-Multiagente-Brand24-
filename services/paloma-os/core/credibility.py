"""
PalomaOS - Evaluacion de credibilidad de fuentes y claims.
Scoring de credibilidad por fuente de noticias y
LLM-as-judge para evaluar afirmaciones factuales.
"""
import json
import re
from datetime import datetime, timezone

from config import get_llm_client, MODEL_NAME
from logger import get_logger

logger = get_logger("credibility")

# ---- Base de conocimiento de fuentes colombianas ----
# Score de credibilidad 0-1 basado en independencia editorial,
# fact-checking, trayectoria, y adherencia a estandares periodisticos

SOURCE_CREDIBILITY_DB: dict[str, dict] = {
    # Medios nacionales de alta credibilidad
    "eltiempo.com": {"score": 0.8, "type": "mainstream", "bias": "centro", "name": "El Tiempo"},
    "elespectador.com": {"score": 0.85, "type": "mainstream", "bias": "centro-izquierda", "name": "El Espectador"},
    "semana.com": {"score": 0.65, "type": "mainstream", "bias": "centro-derecha", "name": "Revista Semana"},
    "lasillavacia.com": {"score": 0.9, "type": "investigativo", "bias": "independiente", "name": "La Silla Vacia"},
    "razonpublica.com": {"score": 0.85, "type": "analisis", "bias": "academico", "name": "Razon Publica"},
    "colombiacheck.com": {"score": 0.95, "type": "fact-check", "bias": "independiente", "name": "ColombiaCheck"},
    "verdadabierta.com": {"score": 0.9, "type": "investigativo", "bias": "independiente", "name": "Verdad Abierta"},
    "cerosetenta.uniandes.edu.co": {"score": 0.85, "type": "universitario", "bias": "academico", "name": "070 Uniandes"},
    "las2orillas.co": {"score": 0.55, "type": "opinion", "bias": "variable", "name": "Las2Orillas"},

    # Radio y TV
    "caracol.com.co": {"score": 0.7, "type": "mainstream", "bias": "centro", "name": "Caracol"},
    "rcnradio.com": {"score": 0.65, "type": "mainstream", "bias": "centro-derecha", "name": "RCN Radio"},
    "bluradio.com": {"score": 0.7, "type": "mainstream", "bias": "centro", "name": "Blu Radio"},
    "wradio.com.co": {"score": 0.7, "type": "mainstream", "bias": "centro", "name": "W Radio"},
    "noticiasuno.com": {"score": 0.75, "type": "mainstream", "bias": "independiente", "name": "Noticias Uno"},

    # Internacionales
    "bbc.com": {"score": 0.9, "type": "internacional", "bias": "centro", "name": "BBC"},
    "reuters.com": {"score": 0.95, "type": "agencia", "bias": "neutral", "name": "Reuters"},
    "apnews.com": {"score": 0.95, "type": "agencia", "bias": "neutral", "name": "AP News"},
    "nytimes.com": {"score": 0.85, "type": "internacional", "bias": "centro-izquierda", "name": "NYT"},
    "france24.com": {"score": 0.85, "type": "internacional", "bias": "centro", "name": "France 24"},

    # Baja credibilidad / opinion / blogs
    "pulzo.com": {"score": 0.5, "type": "agregador", "bias": "variable", "name": "Pulzo"},
    "infobae.com": {"score": 0.6, "type": "digital", "bias": "centro-derecha", "name": "Infobae"},
}

# Patrones URL para identificar tipo de fuente
_SOURCE_PATTERNS = {
    "social_media": re.compile(r"(twitter\.com|x\.com|facebook\.com|instagram\.com|tiktok\.com)"),
    "forum": re.compile(r"(reddit\.com|quora\.com)"),
    "blog": re.compile(r"(medium\.com|substack\.com|blogspot|wordpress\.com)"),
    "government": re.compile(r"\.(gov\.co|gob\.co|mil\.co)"),
}


def score_source_credibility(url: str) -> dict:
    """Evalua la credibilidad de una fuente por URL.

    Returns: {
        "score": float (0-1),
        "source_name": str,
        "source_type": str,
        "bias": str,
        "confidence": str ("high"|"medium"|"low"),
    }
    """
    if not url:
        return {"score": 0.3, "source_name": "desconocida", "source_type": "unknown", "bias": "unknown", "confidence": "low"}

    url_lower = url.lower()

    # Buscar en base de datos de fuentes conocidas
    for domain, info in SOURCE_CREDIBILITY_DB.items():
        if domain in url_lower:
            return {
                "score": info["score"],
                "source_name": info["name"],
                "source_type": info["type"],
                "bias": info["bias"],
                "confidence": "high",
            }

    # Detectar tipo por patron
    for stype, pattern in _SOURCE_PATTERNS.items():
        if pattern.search(url_lower):
            scores = {
                "social_media": 0.3,
                "forum": 0.35,
                "blog": 0.4,
                "government": 0.8,
            }
            return {
                "score": scores.get(stype, 0.3),
                "source_name": _extract_domain(url),
                "source_type": stype,
                "bias": "unknown",
                "confidence": "medium",
            }

    # Fuente desconocida
    return {
        "score": 0.4,
        "source_name": _extract_domain(url),
        "source_type": "unknown",
        "bias": "unknown",
        "confidence": "low",
    }


async def evaluate_claim(text: str, context: str = "") -> dict:
    """Usa LLM como juez para evaluar la credibilidad de una afirmacion.

    Returns: {
        "credibility": "verificado"|"probable"|"dudoso"|"falso"|"sin_verificar",
        "confidence": float (0-1),
        "reasoning": str,
        "claims_found": [{"claim": str, "assessment": str}],
        "requires_factcheck": bool,
    }
    """
    if not text or len(text.strip()) < 20:
        return {
            "credibility": "sin_verificar",
            "confidence": 0.0,
            "reasoning": "Texto muy corto para evaluar",
            "claims_found": [],
            "requires_factcheck": False,
        }

    prompt = f"""Eres un verificador de hechos experto en politica colombiana.
Analiza el siguiente texto y evalua la credibilidad de las afirmaciones que contiene.

INSTRUCCIONES:
1. Identifica afirmaciones factuales (no opiniones)
2. Para cada afirmacion, evalua si es: verificado, probable, dudoso, falso, o sin_verificar
3. Busca indicadores de desinformacion: cifras sin fuente, generalizaciones absolutas,
   apelaciones emocionales, informacion descontextualizada
4. Considera el contexto politico colombiano actual

{f'CONTEXTO ADICIONAL: {context}' if context else ''}

Responde SOLO con JSON valido:
{{
    "credibility": "verificado|probable|dudoso|falso|sin_verificar",
    "confidence": 0.0-1.0,
    "reasoning": "explicacion breve",
    "claims_found": [{{"claim": "la afirmacion", "assessment": "verificado|probable|dudoso|falso"}}],
    "requires_factcheck": true/false
}}

Texto: {text[:600]}"""

    try:
        client = get_llm_client()
        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )
        raw = response.choices[0].message.content.strip()
        start = raw.find("{")
        end = raw.rfind("}") + 1
        if start >= 0 and end > start:
            return json.loads(raw[start:end])
    except Exception as e:
        logger.warning(f"[Credibility] Error evaluando claim: {e}")

    return {
        "credibility": "sin_verificar",
        "confidence": 0.0,
        "reasoning": "Error en evaluacion",
        "claims_found": [],
        "requires_factcheck": True,
    }


def compute_content_credibility(
    text: str,
    url: str = "",
    source_credibility: dict | None = None,
    sentiment_scores: dict | None = None,
) -> dict:
    """Calcula un score de credibilidad combinado para un contenido.

    Combina:
    - Credibilidad de la fuente
    - Indicadores textuales de calidad
    - Presencia de cifras con/sin fuente
    - Longitud y estructura del texto

    Returns: {"score": float, "indicators": [str], "risk_level": str}
    """
    if source_credibility is None:
        source_credibility = score_source_credibility(url)

    base_score = source_credibility.get("score", 0.4)
    indicators = []

    # Indicadores de calidad textual
    text_lower = text.lower()

    # Cifras sin fuente
    has_numbers = bool(re.search(r'\d+[%,.]?\d*', text))
    has_source_citation = any(w in text_lower for w in [
        "segun", "fuente", "estudio", "informe", "dato", "encuesta",
        "investigacion", "cifra oficial", "dane", "registraduria",
    ])
    if has_numbers and not has_source_citation:
        base_score -= 0.1
        indicators.append("Cifras sin fuente citada")

    # Lenguaje extremista o emocional
    extreme_words = sum(1 for w in [
        "siempre", "nunca", "todos", "nadie", "jamas", "absolutamente",
        "definitivamente", "totalmente", "completamente",
    ] if w in text_lower)
    if extreme_words >= 2:
        base_score -= 0.1
        indicators.append("Lenguaje absolutista/extremo")

    # Mayusculas excesivas (gritar)
    upper_ratio = sum(1 for c in text if c.isupper()) / max(len(text), 1)
    if upper_ratio > 0.3 and len(text) > 50:
        base_score -= 0.1
        indicators.append("Uso excesivo de mayusculas")

    # Exclamaciones multiples
    if text.count("!") >= 3 or text.count("?!") >= 1:
        base_score -= 0.05
        indicators.append("Tono exclamativo excesivo")

    # Texto muy corto (potencialmente superficial)
    if len(text) < 50:
        base_score -= 0.05
        indicators.append("Contenido muy breve")

    # Links a fuentes verificables
    if re.search(r'https?://\S+', text):
        has_credible_link = any(domain in text_lower for domain in SOURCE_CREDIBILITY_DB if SOURCE_CREDIBILITY_DB[domain]["score"] > 0.7)
        if has_credible_link:
            base_score += 0.1
            indicators.append("Enlace a fuente verificable")

    score = max(0.0, min(1.0, base_score))

    if score >= 0.7:
        risk_level = "bajo"
    elif score >= 0.5:
        risk_level = "medio"
    elif score >= 0.3:
        risk_level = "alto"
    else:
        risk_level = "critico"

    return {
        "score": round(score, 3),
        "indicators": indicators,
        "risk_level": risk_level,
        "source": source_credibility,
    }


def _extract_domain(url: str) -> str:
    """Extrae el dominio de una URL."""
    match = re.search(r'https?://(?:www\.)?([^/]+)', url)
    return match.group(1) if match else "unknown"
