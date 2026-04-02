"""
PalomaOS - Tracking de narrativas politicas.
Usa BERTopic para clustering de narrativas con evolucion temporal.
Fallback a TF-IDF + KMeans si BERTopic no esta instalado.
"""
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("narratives")

try:
    from bertopic import BERTopic
    from sentence_transformers import SentenceTransformer
    _HAS_BERTOPIC = True
except ImportError:
    _HAS_BERTOPIC = False

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.cluster import MiniBatchKMeans
    import numpy as np
    _HAS_SKLEARN = True
except ImportError:
    _HAS_SKLEARN = False

# Spanish stopwords para filtrado
_SPANISH_STOPWORDS = {
    "de", "la", "que", "el", "en", "y", "a", "los", "del", "se", "las", "por",
    "un", "para", "con", "no", "una", "su", "al", "es", "lo", "como", "mas",
    "pero", "sus", "le", "ya", "o", "este", "si", "porque", "esta", "entre",
    "cuando", "muy", "sin", "sobre", "ser", "tambien", "me", "hasta", "hay",
    "donde", "quien", "desde", "todo", "nos", "durante", "todos", "uno", "les",
    "ni", "contra", "otros", "ese", "eso", "ante", "ellos", "e", "esto", "mi",
    "antes", "algunos", "que", "unos", "yo", "otro", "otras", "otra", "el",
    "tanto", "esa", "estos", "mucho", "quienes", "nada", "muchos", "cual",
    "poco", "ella", "cualquier", "fue", "cada", "hoy", "aqui", "solo",
    "http", "https", "www", "com", "co", "rt", "via",
}

# Cache del modelo BERTopic
_topic_model: "BERTopic | None" = None
_embedding_model = None


def _get_embedding_model():
    """Carga modelo de embeddings multilingue (una sola vez)."""
    global _embedding_model
    if _embedding_model is None and _HAS_BERTOPIC:
        _embedding_model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")
    return _embedding_model


def _clean_text(text: str) -> str:
    """Limpia texto para analisis: URLs, menciones, hashtags."""
    text = re.sub(r'https?://\S+', '', text)
    text = re.sub(r'@\w+', '', text)
    text = re.sub(r'#(\w+)', r'\1', text)  # Mantener texto del hashtag
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def extract_narratives(
    texts: list[str],
    timestamps: list[str] | None = None,
    n_topics: int = 10,
    min_topic_size: int = 3,
) -> dict:
    """Extrae narrativas/temas de una coleccion de textos.

    Returns: {
        "narratives": [
            {
                "cluster_id": int,
                "label": str,
                "keywords": [str],
                "document_count": int,
                "example_texts": [str],
                "avg_sentiment": float (if provided),
            }
        ],
        "document_topics": [int],  # topic ID per document
        "method": "bertopic" | "tfidf_kmeans" | "keyword_frequency",
    }
    """
    if not texts or len(texts) < 3:
        return {"narratives": [], "document_topics": [], "method": "none"}

    cleaned = [_clean_text(t) for t in texts]

    if _HAS_BERTOPIC and len(cleaned) >= 10:
        return _extract_bertopic(cleaned, texts, timestamps, n_topics, min_topic_size)
    elif _HAS_SKLEARN and len(cleaned) >= 5:
        return _extract_tfidf_kmeans(cleaned, texts, n_topics)
    else:
        return _extract_keyword_frequency(cleaned, texts)


def _extract_bertopic(
    cleaned: list[str], originals: list[str],
    timestamps: list[str] | None, n_topics: int, min_topic_size: int,
) -> dict:
    """Extraccion de narrativas con BERTopic."""
    embedding_model = _get_embedding_model()
    if not embedding_model:
        return _extract_keyword_frequency(cleaned, originals)

    try:
        topic_model = BERTopic(
            embedding_model=embedding_model,
            nr_topics=n_topics,
            min_topic_size=max(min_topic_size, 2),
            language="multilingual",
            calculate_probabilities=True,
            verbose=False,
        )
        topics, probs = topic_model.fit_transform(cleaned)

        narratives = []
        topic_info = topic_model.get_topic_info()
        for _, row in topic_info.iterrows():
            tid = row["Topic"]
            if tid == -1:
                continue  # Skip outlier topic
            topic_words = topic_model.get_topic(tid)
            keywords = [w for w, _ in topic_words[:10] if w.lower() not in _SPANISH_STOPWORDS]
            doc_indices = [i for i, t in enumerate(topics) if t == tid]
            examples = [originals[i][:200] for i in doc_indices[:3]]

            narratives.append({
                "cluster_id": tid,
                "label": " / ".join(keywords[:3]),
                "keywords": keywords,
                "document_count": len(doc_indices),
                "example_texts": examples,
            })

        return {
            "narratives": sorted(narratives, key=lambda x: x["document_count"], reverse=True),
            "document_topics": topics,
            "method": "bertopic",
        }
    except Exception as e:
        logger.error(f"[Narratives] BERTopic error: {e}")
        return _extract_tfidf_kmeans(cleaned, originals, n_topics)


def _extract_tfidf_kmeans(cleaned: list[str], originals: list[str], n_topics: int = 10) -> dict:
    """Fallback: TF-IDF + KMeans clustering."""
    n_topics = min(n_topics, len(cleaned) // 2, 15)
    if n_topics < 2:
        return _extract_keyword_frequency(cleaned, originals)

    try:
        vectorizer = TfidfVectorizer(
            max_features=1000,
            stop_words=list(_SPANISH_STOPWORDS),
            min_df=2,
            max_df=0.95,
        )
        tfidf_matrix = vectorizer.fit_transform(cleaned)
        feature_names = vectorizer.get_feature_names_out()

        kmeans = MiniBatchKMeans(n_clusters=n_topics, random_state=42, batch_size=100)
        labels = kmeans.fit_predict(tfidf_matrix)

        narratives = []
        for cid in range(n_topics):
            doc_indices = [i for i, l in enumerate(labels) if l == cid]
            if not doc_indices:
                continue

            # Top keywords por cluster
            center = kmeans.cluster_centers_[cid]
            top_indices = center.argsort()[::-1][:10]
            keywords = [feature_names[i] for i in top_indices if feature_names[i] not in _SPANISH_STOPWORDS]
            examples = [originals[i][:200] for i in doc_indices[:3]]

            narratives.append({
                "cluster_id": cid,
                "label": " / ".join(keywords[:3]),
                "keywords": keywords[:10],
                "document_count": len(doc_indices),
                "example_texts": examples,
            })

        return {
            "narratives": sorted(narratives, key=lambda x: x["document_count"], reverse=True),
            "document_topics": labels.tolist(),
            "method": "tfidf_kmeans",
        }
    except Exception as e:
        logger.error(f"[Narratives] TF-IDF error: {e}")
        return _extract_keyword_frequency(cleaned, originals)


def _extract_keyword_frequency(cleaned: list[str], originals: list[str]) -> dict:
    """Fallback minimo: frecuencia de palabras clave."""
    word_counter = Counter()
    for text in cleaned:
        words = re.findall(r'\b[a-záéíóúñü]{4,}\b', text.lower())
        filtered = [w for w in words if w not in _SPANISH_STOPWORDS]
        word_counter.update(filtered)

    top_words = word_counter.most_common(30)
    narratives = []
    for i in range(0, min(len(top_words), 15), 3):
        chunk = top_words[i:i+3]
        keywords = [w for w, _ in chunk]
        count = sum(c for _, c in chunk)
        narratives.append({
            "cluster_id": i // 3,
            "label": " / ".join(keywords),
            "keywords": keywords,
            "document_count": count,
            "example_texts": [],
        })

    return {
        "narratives": narratives,
        "document_topics": [],
        "method": "keyword_frequency",
    }


def track_narrative_evolution(
    narratives_by_period: dict[str, list[dict]],
) -> list[dict]:
    """Trackea como evolucionan las narrativas en el tiempo.

    Args:
        narratives_by_period: {"2026-04-01": [narratives], "2026-04-02": [narratives]}

    Returns: [
        {
            "label": str,
            "keywords": [str],
            "timeline": [{"period": str, "count": int}],
            "trend": "emergente" | "creciente" | "estable" | "decreciente" | "extinta",
            "first_seen": str,
            "last_seen": str,
        }
    ]
    """
    # Agrupar narrativas similares por overlap de keywords
    all_narratives = []
    for period, narrs in sorted(narratives_by_period.items()):
        for n in narrs:
            all_narratives.append({**n, "period": period})

    if not all_narratives:
        return []

    # Simple keyword overlap clustering
    clusters: list[dict] = []
    for narr in all_narratives:
        kw_set = set(narr.get("keywords", []))
        matched = False
        for cluster in clusters:
            overlap = len(kw_set & set(cluster["keywords"]))
            if overlap >= 2:
                cluster["timeline"].append({
                    "period": narr["period"],
                    "count": narr.get("document_count", 0),
                })
                cluster["keywords"] = list(set(cluster["keywords"]) | kw_set)
                cluster["last_seen"] = narr["period"]
                matched = True
                break
        if not matched:
            clusters.append({
                "label": narr.get("label", ""),
                "keywords": narr.get("keywords", []),
                "timeline": [{"period": narr["period"], "count": narr.get("document_count", 0)}],
                "first_seen": narr["period"],
                "last_seen": narr["period"],
            })

    # Classify trends
    for cluster in clusters:
        timeline = cluster["timeline"]
        if len(timeline) <= 1:
            cluster["trend"] = "emergente" if timeline[0]["count"] > 0 else "estable"
        else:
            counts = [t["count"] for t in timeline]
            first_half = sum(counts[:len(counts)//2])
            second_half = sum(counts[len(counts)//2:])
            if second_half > first_half * 1.5:
                cluster["trend"] = "creciente"
            elif second_half < first_half * 0.5:
                cluster["trend"] = "decreciente"
            elif counts[-1] == 0:
                cluster["trend"] = "extinta"
            else:
                cluster["trend"] = "estable"

    return sorted(clusters, key=lambda c: sum(t["count"] for t in c["timeline"]), reverse=True)


def detect_emerging_narratives(
    current_narratives: list[dict],
    previous_narratives: list[dict],
    threshold: float = 0.3,
) -> list[dict]:
    """Detecta narrativas nuevas que no existian en el periodo anterior.
    Util para alertas de narrativas emergentes.
    """
    prev_keywords = set()
    for n in previous_narratives:
        prev_keywords.update(n.get("keywords", []))

    emerging = []
    for n in current_narratives:
        kw = set(n.get("keywords", []))
        if not kw:
            continue
        overlap = len(kw & prev_keywords) / len(kw) if kw else 1.0
        if overlap < threshold:
            emerging.append({
                **n,
                "novelty_score": round(1.0 - overlap, 3),
            })

    return sorted(emerging, key=lambda x: x["novelty_score"], reverse=True)


def is_available() -> bool:
    """Verifica si BERTopic o sklearn estan disponibles."""
    return _HAS_BERTOPIC or _HAS_SKLEARN
