"""
PalomaOS - Analisis de sentimiento, emociones, hate speech e ironia.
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
_hate_speech_analyzer = None
_irony_analyzer = None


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


def _get_hate_speech_analyzer():
    global _hate_speech_analyzer
    if _hate_speech_analyzer is None and _HAS_PYSENTIMIENTO:
        try:
            _hate_speech_analyzer = create_analyzer(task="hate_speech", lang="es")
        except Exception:
            pass
    return _hate_speech_analyzer


def _get_irony_analyzer():
    global _irony_analyzer
    if _irony_analyzer is None and _HAS_PYSENTIMIENTO:
        try:
            _irony_analyzer = create_analyzer(task="irony", lang="es")
        except Exception:
            pass
    return _irony_analyzer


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
    Emociones: joy, anger, sadness, fear, surprise, disgust, others
    """
    analyzer = _get_emotion_analyzer()
    if analyzer:
        result = analyzer.predict(text)
        return {
            "label": result.output,
            "score": max(result.probas.values()),
            "probabilities": dict(result.probas),
        }
    return {"label": "others", "score": 0.0, "probabilities": {}}


def analyze_hate_speech(text: str) -> dict:
    """Detecta discurso de odio en un texto en espanol.
    Returns: {"is_hateful": bool, "is_targeted": bool, "is_aggressive": bool, "probabilities": dict}
    """
    analyzer = _get_hate_speech_analyzer()
    if analyzer:
        result = analyzer.predict(text)
        probas = dict(result.probas)
        return {
            "is_hateful": result.output == "hateful",
            "is_targeted": probas.get("targeted", 0) > 0.5,
            "is_aggressive": probas.get("aggressive", 0) > 0.5,
            "label": result.output,
            "probabilities": probas,
        }
    return _fallback_hate_speech(text)


def analyze_irony(text: str) -> dict:
    """Detecta ironia/sarcasmo en un texto en espanol.
    Returns: {"is_ironic": bool, "score": float, "probabilities": dict}
    """
    analyzer = _get_irony_analyzer()
    if analyzer:
        result = analyzer.predict(text)
        probas = dict(result.probas)
        return {
            "is_ironic": result.output == "ironic",
            "score": probas.get("ironic", 0.0),
            "probabilities": probas,
        }
    return _fallback_irony(text)


def analyze_full(text: str) -> dict:
    """Analisis completo: sentimiento + emociones + hate speech + ironia + VAD + urgencia.
    Retorna un diccionario unificado con todas las dimensiones.
    """
    sentiment = analyze_sentiment(text)
    emotion = analyze_emotion(text)
    hate_speech = analyze_hate_speech(text)
    irony = analyze_irony(text)
    vad = estimate_vad(emotion, sentiment)
    urgency = classify_urgency(text, sentiment)

    return {
        "sentiment": sentiment,
        "emotion": emotion,
        "hate_speech": hate_speech,
        "irony": irony,
        "vad": vad,
        "urgency": urgency,
    }


# ---- VAD (Valence-Arousal-Dominance) ----

# Mappings de emociones a dimensiones VAD para psicologia del votante
_EMOTION_VAD_MAP = {
    "joy":      {"valence": 0.9,  "arousal": 0.7, "dominance": 0.7},
    "anger":    {"valence": -0.8, "arousal": 0.9, "dominance": 0.7},
    "sadness":  {"valence": -0.7, "arousal": 0.2, "dominance": 0.2},
    "fear":     {"valence": -0.8, "arousal": 0.8, "dominance": 0.1},
    "surprise": {"valence": 0.1,  "arousal": 0.8, "dominance": 0.4},
    "disgust":  {"valence": -0.7, "arousal": 0.6, "dominance": 0.6},
    "others":   {"valence": 0.0,  "arousal": 0.3, "dominance": 0.5},
}

# Interpretaciones psicologicas del votante
_VAD_VOTER_PROFILES = {
    "movilizado_positivo":  {"v_min": 0.3,  "a_min": 0.5, "d_min": 0.5},  # Entusiasta, listo para actuar
    "indignado_activo":     {"v_max": -0.3, "a_min": 0.6, "d_min": 0.5},  # Enojado, quiere cambio
    "temeroso_pasivo":      {"v_max": -0.3, "a_min": 0.5, "d_max": 0.3},  # Asustado, necesita seguridad
    "apatico":              {"a_max": 0.4,  "d_max": 0.4},                 # Desinteresado
    "esperanzado":          {"v_min": 0.2,  "a_min": 0.3, "a_max": 0.7},  # Esperanzado pero calmado
}


def estimate_vad(emotion: dict, sentiment: dict) -> dict:
    """Estima dimensiones VAD (Valence-Arousal-Dominance) a partir de emociones.
    Util para psicologia del votante:
    - Valence: positivo/negativo (-1 a 1)
    - Arousal: activacion/calma (0 a 1) - alto = listo para actuar
    - Dominance: control/sumision (0 a 1) - alto = empoderado
    """
    probas = emotion.get("probabilities", {})
    if not probas:
        return {"valence": 0.0, "arousal": 0.3, "dominance": 0.5, "voter_profile": "apatico"}

    # Weighted average de VAD usando probabilidades de emociones
    valence = 0.0
    arousal = 0.0
    dominance = 0.0
    total_weight = 0.0

    for emo, weight in probas.items():
        if emo in _EMOTION_VAD_MAP and weight > 0:
            vad = _EMOTION_VAD_MAP[emo]
            valence += vad["valence"] * weight
            arousal += vad["arousal"] * weight
            dominance += vad["dominance"] * weight
            total_weight += weight

    if total_weight > 0:
        valence /= total_weight
        arousal /= total_weight
        dominance /= total_weight

    # Determinar perfil del votante
    voter_profile = _classify_voter_profile(valence, arousal, dominance)

    return {
        "valence": round(valence, 3),
        "arousal": round(arousal, 3),
        "dominance": round(dominance, 3),
        "voter_profile": voter_profile,
    }


def _classify_voter_profile(v: float, a: float, d: float) -> str:
    """Clasifica el perfil psicologico del votante basado en VAD."""
    if v > 0.3 and a > 0.5 and d > 0.5:
        return "movilizado_positivo"
    if v < -0.3 and a > 0.6 and d > 0.5:
        return "indignado_activo"
    if v < -0.3 and a > 0.5 and d < 0.3:
        return "temeroso_pasivo"
    if a < 0.4 and d < 0.4:
        return "apatico"
    if v > 0.2 and 0.3 <= a <= 0.7:
        return "esperanzado"
    return "mixto"


def analyze_batch(texts: list[str], task: str = "sentiment") -> list[dict]:
    """Analiza sentimiento/emocion de multiples textos."""
    if task == "emotion":
        return [analyze_emotion(t) for t in texts]
    if task == "hate_speech":
        return [analyze_hate_speech(t) for t in texts]
    if task == "irony":
        return [analyze_irony(t) for t in texts]
    if task == "full":
        return [analyze_full(t) for t in texts]
    return [analyze_sentiment(t) for t in texts]


def classify_urgency(text: str, sentiment: dict | None = None) -> int:
    """Clasifica urgencia politica de un texto (1-5).
    Combina sentimiento + keywords + hate speech + emociones.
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
        "muerte", "asesinato", "bomba", "atentado", "secuestro",
    ]
    opportunity_keywords = [
        "apoyo", "respaldo", "encuesta favorable", "reconocimiento",
        "alianza", "victoria", "logro", "exito",
    ]

    crisis_count = sum(1 for kw in crisis_keywords if kw in text_lower)
    opportunity_count = sum(1 for kw in opportunity_keywords if kw in text_lower)

    # Hate speech detection amplifica urgencia
    hate = analyze_hate_speech(text)
    if hate.get("is_hateful"):
        crisis_count += 2
    if hate.get("is_aggressive"):
        crisis_count += 1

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
    Incluye emociones, hate speech, VAD, y perfiles de votante.
    """
    if not texts:
        return _empty_summary()

    sentiments = analyze_batch(texts, "sentiment")
    emotions = analyze_batch(texts, "emotion")

    pos = sum(1 for s in sentiments if s["label"] == "POS")
    neg = sum(1 for s in sentiments if s["label"] == "NEG")
    neu = sum(1 for s in sentiments if s["label"] == "NEU")
    total = len(texts)

    avg_score = sum(
        s["score"] * (1 if s["label"] == "POS" else -1 if s["label"] == "NEG" else 0)
        for s in sentiments
    ) / max(total, 1)

    # Distribucion de emociones
    emotion_counts: dict[str, int] = {}
    for e in emotions:
        label = e.get("label", "others")
        emotion_counts[label] = emotion_counts.get(label, 0) + 1

    # VAD promedio
    vad_totals = {"valence": 0.0, "arousal": 0.0, "dominance": 0.0}
    voter_profiles: dict[str, int] = {}
    for i, e in enumerate(emotions):
        vad = estimate_vad(e, sentiments[i])
        for k in vad_totals:
            vad_totals[k] += vad[k]
        profile = vad.get("voter_profile", "mixto")
        voter_profiles[profile] = voter_profiles.get(profile, 0) + 1

    avg_vad = {k: round(v / max(total, 1), 3) for k, v in vad_totals.items()}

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
        "emotion_distribution": emotion_counts,
        "dominant_emotion": max(emotion_counts, key=emotion_counts.get) if emotion_counts else "others",
        "avg_vad": avg_vad,
        "voter_profiles": voter_profiles,
        "dominant_voter_profile": max(voter_profiles, key=voter_profiles.get) if voter_profiles else "mixto",
    }


def _empty_summary() -> dict:
    return {
        "total": 0, "positive": 0, "negative": 0, "neutral": 0,
        "positive_pct": 0, "negative_pct": 0, "neutral_pct": 0,
        "avg_score": 0, "sentiment_label": "NEUTRO",
        "emotion_distribution": {}, "dominant_emotion": "others",
        "avg_vad": {"valence": 0, "arousal": 0, "dominance": 0},
        "voter_profiles": {}, "dominant_voter_profile": "mixto",
    }


def is_available() -> bool:
    """Verifica si pysentimiento esta instalado."""
    return _HAS_PYSENTIMIENTO


# ---- Fallbacks sin pysentimiento ----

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
_HATE_WORDS = {
    "hijueputa", "malparido", "gonorrea", "maldito", "basura",
    "asco", "muerase", "rata", "paraco", "guerrillero", "terrorista",
    "asesino", "lacra", "escoria", "indeseable", "plaga",
}
_IRONY_MARKERS = {
    "claro que si", "obvio", "que genio", "que maravilla", "que gran",
    "jajaja", "jajaj", "xd", "lol", "si claro", "como no", "seguro",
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


def _fallback_hate_speech(text: str) -> dict:
    """Deteccion basica de hate speech por keywords."""
    words = set(re.findall(r'\w+', text.lower()))
    hate_count = len(words & _HATE_WORDS)
    is_hateful = hate_count >= 2
    return {
        "is_hateful": is_hateful,
        "is_targeted": is_hateful,
        "is_aggressive": hate_count >= 3,
        "label": "hateful" if is_hateful else "not_hateful",
        "probabilities": {"hateful": min(hate_count * 0.3, 1.0), "not_hateful": max(1.0 - hate_count * 0.3, 0.0)},
    }


def _fallback_irony(text: str) -> dict:
    """Deteccion basica de ironia por marcadores."""
    text_lower = text.lower()
    irony_count = sum(1 for m in _IRONY_MARKERS if m in text_lower)
    is_ironic = irony_count >= 1
    score = min(irony_count * 0.4, 1.0)
    return {
        "is_ironic": is_ironic,
        "score": score,
        "probabilities": {"ironic": score, "not_ironic": 1.0 - score},
    }
