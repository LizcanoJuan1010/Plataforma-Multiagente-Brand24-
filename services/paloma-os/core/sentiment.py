"""
PalomaOS - Analisis de sentimiento especializado en espanol.
Usa pysentimiento (RoBERTuito) para clasificacion local sin API.
Fallback a analisis simple si pysentimiento no esta instalado.
"""
import re
from functools import lru_cache

try:
    from pysentimiento import create_analyzer
    _HAS_PYSENTIMIENTO = True
except ImportError:
    _HAS_PYSENTIMIENTO = False

# Cache de analyzers (se cargan una sola vez)
_sentiment_analyzer = None
_emotion_analyzer = None


def _get_sentiment_analyzer():
    global _sentiment_analyzer
    if _sentiment_analyzer is None and _HAS_PYSENTIMIENTO:
        _sentiment_analyzer = create_analyzer(task="sentiment", lang="es")
    return _sentiment_analyzer


def _get_emotion_analyzer():
    global _emotion_analyzer
    if _emotion_analyzer is None and _HAS_PYSENTIMIENTO:
        _emotion_analyzer = create_analyzer(task="emotion", lang="es")
    return _emotion_analyzer


def analyze_sentiment(text: str) -> dict:
    """Analiza sentimiento de un texto en espanol.
    Returns: {"label": "POS"|"NEG"|"NEU", "score": float, "probabilities": dict}
    """
    analyzer = _get_sentiment_analyzer()
    if analyzer:
        result = analyzer.predict(text)
        return {
            "label": result.output,
            "score": max(result.probas.values()),
            "probabilities": dict(result.probas),
        }
    return _fallback_sentiment(text)


def analyze_emotion(text: str) -> dict:
    """Analiza emociones en un texto en espanol.
    Returns: {"label": str, "score": float, "probabilities": dict}
    """
    analyzer = _get_emotion_analyzer()
    if analyzer:
        result = analyzer.predict(text)
        return {
            "label": result.output,
            "score": max(result.probas.values()),
            "probabilities": dict(result.probas),
        }
    return {"label": "unknown", "score": 0.0, "probabilities": {}}


def analyze_batch(texts: list[str], task: str = "sentiment") -> list[dict]:
    """Analiza sentimiento/emocion de multiples textos."""
    if task == "emotion":
        return [analyze_emotion(t) for t in texts]
    return [analyze_sentiment(t) for t in texts]


def classify_urgency(text: str, sentiment: dict | None = None) -> int:
    """Clasifica urgencia politica de un texto (1-5).
    Combina sentimiento con keywords de urgencia.
    """
    if sentiment is None:
        sentiment = analyze_sentiment(text)

    text_lower = text.lower()
    score = 1

    # Keywords de alta urgencia politica
    crisis_keywords = [
        "escandalo", "denuncia", "corrupcion", "fraude", "emergencia",
        "crisis", "ataque", "viral", "tendencia", "fake news",
        "desinformacion", "amenaza", "violencia", "protesta",
    ]
    opportunity_keywords = [
        "apoyo", "respaldo", "encuesta favorable", "reconocimiento",
        "alianza", "victoria", "logro", "exito",
    ]

    crisis_count = sum(1 for kw in crisis_keywords if kw in text_lower)
    opportunity_count = sum(1 for kw in opportunity_keywords if kw in text_lower)

    if crisis_count >= 3:
        score = 5
    elif crisis_count >= 2:
        score = 4
    elif crisis_count >= 1:
        score = 3
    elif opportunity_count >= 2:
        score = 3
    elif sentiment["label"] == "NEG" and sentiment["score"] > 0.8:
        score = 3
    elif sentiment["label"] == "NEG":
        score = 2

    return min(score, 5)


def get_political_summary(texts: list[str]) -> dict:
    """Resume sentimiento politico de una coleccion de textos.
    Util para reportes diarios.
    """
    sentiments = analyze_batch(texts, "sentiment")
    pos = sum(1 for s in sentiments if s["label"] == "POS")
    neg = sum(1 for s in sentiments if s["label"] == "NEG")
    neu = sum(1 for s in sentiments if s["label"] == "NEU")
    total = len(texts)

    avg_score = sum(
        s["score"] * (1 if s["label"] == "POS" else -1 if s["label"] == "NEG" else 0)
        for s in sentiments
    ) / max(total, 1)

    return {
        "total": total,
        "positive": pos,
        "negative": neg,
        "neutral": neu,
        "positive_pct": round(pos / max(total, 1) * 100, 1),
        "negative_pct": round(neg / max(total, 1) * 100, 1),
        "neutral_pct": round(neu / max(total, 1) * 100, 1),
        "avg_score": round(avg_score, 3),
        "sentiment_label": "FAVORABLE" if avg_score > 0.1 else "DESFAVORABLE" if avg_score < -0.1 else "NEUTRO",
    }


def is_available() -> bool:
    """Verifica si pysentimiento esta instalado."""
    return _HAS_PYSENTIMIENTO


# ---- Fallback simple sin pysentimiento ----

_POSITIVE_WORDS = {
    "bueno", "excelente", "gran", "mejor", "bien", "feliz", "genial",
    "apoyo", "bravo", "gracias", "correcto", "verdad", "lider",
    "progreso", "avance", "logro", "victoria", "esperanza",
}
_NEGATIVE_WORDS = {
    "malo", "peor", "terrible", "horrible", "corrupto", "ladron",
    "mentiroso", "fracaso", "odio", "asco", "verguenza", "inaceptable",
    "desastre", "incompetente", "culpa", "problema", "crisis", "falso",
}


def _fallback_sentiment(text: str) -> dict:
    """Analisis de sentimiento basico por conteo de palabras."""
    words = set(re.findall(r'\w+', text.lower()))
    pos = len(words & _POSITIVE_WORDS)
    neg = len(words & _NEGATIVE_WORDS)
    total = pos + neg
    if total == 0:
        return {"label": "NEU", "score": 0.5, "probabilities": {"POS": 0.33, "NEG": 0.33, "NEU": 0.34}}
    pos_ratio = pos / total
    if pos_ratio > 0.6:
        return {"label": "POS", "score": pos_ratio, "probabilities": {"POS": pos_ratio, "NEG": 1 - pos_ratio, "NEU": 0.0}}
    if pos_ratio < 0.4:
        return {"label": "NEG", "score": 1 - pos_ratio, "probabilities": {"POS": pos_ratio, "NEG": 1 - pos_ratio, "NEU": 0.0}}
    return {"label": "NEU", "score": 0.5, "probabilities": {"POS": pos_ratio, "NEG": 1 - pos_ratio, "NEU": 0.0}}
