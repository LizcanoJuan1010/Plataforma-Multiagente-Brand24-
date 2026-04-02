"""
PalomaOS - Detector de manipulacion y comportamiento coordinado inautentico.
Detecta campanas de bots, posting coordinado, astroturfing y desinformacion.
"""
import re
import math
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("manipulation")

try:
    import networkx as nx
    _HAS_NETWORKX = True
except ImportError:
    _HAS_NETWORKX = False


# ---- Umbrales de deteccion ----
COORDINATION_TIME_WINDOW = 60  # segundos entre posts "coordinados"
MIN_COORDINATED_ACCOUNTS = 3   # minimo de cuentas para considerarse coordinacion
SIMILARITY_THRESHOLD = 0.7     # similitud minima entre posts para ser "identicos"
BOT_SCORE_THRESHOLD = 0.6      # umbral para clasificar como bot
SUSPICIOUS_POSTING_RATE = 20   # posts/hora que sugieren automatizacion


def detect_coordinated_posting(
    comments: list[dict],
    time_window_seconds: int = COORDINATION_TIME_WINDOW,
    min_accounts: int = MIN_COORDINATED_ACCOUNTS,
) -> list[dict]:
    """Detecta grupos de cuentas que publican contenido similar en ventanas de tiempo cortas.

    Returns: [{
        "alert_type": "coordinated_posting",
        "severity": "alto|medio",
        "accounts": [str],
        "common_text": str,
        "time_window": str,
        "count": int,
    }]
    """
    alerts = []

    # Agrupar por texto similar (normalizando)
    text_groups: dict[str, list[dict]] = defaultdict(list)
    for c in comments:
        normalized = _normalize_for_comparison(c.get("text", ""))
        if len(normalized) < 20:
            continue
        # Usar primeros 100 chars como key de agrupacion
        key = normalized[:100]
        text_groups[key].append(c)

    for key, group in text_groups.items():
        if len(group) < min_accounts:
            continue

        # Verificar que son de cuentas diferentes
        unique_authors = set(c.get("author", "") for c in group)
        if len(unique_authors) < min_accounts:
            continue

        # Verificar ventana temporal
        timestamps = _extract_timestamps(group)
        if timestamps:
            time_span = (max(timestamps) - min(timestamps)).total_seconds()
            if time_span <= time_window_seconds * len(group):
                severity = "alto" if len(unique_authors) >= 5 else "medio"
                alerts.append({
                    "alert_type": "coordinated_posting",
                    "severity": severity,
                    "accounts": list(unique_authors),
                    "common_text": group[0].get("text", "")[:200],
                    "time_window": f"{time_span:.0f}s",
                    "count": len(group),
                    "description": (
                        f"{len(unique_authors)} cuentas publicaron contenido casi identico "
                        f"en {time_span:.0f} segundos"
                    ),
                })

    return alerts


def detect_coordinated_sharing(
    comments: list[dict],
    time_window_seconds: int = 300,
    min_accounts: int = MIN_COORDINATED_ACCOUNTS,
) -> list[dict]:
    """Detecta multiples cuentas compartiendo los mismos links en ventanas cortas."""
    alerts = []

    # Extraer URLs de cada comentario
    url_groups: dict[str, list[dict]] = defaultdict(list)
    for c in comments:
        text = c.get("text", "")
        urls = re.findall(r'https?://\S+', text)
        for url in urls:
            # Normalizar URL (quitar tracking params)
            clean_url = re.sub(r'[?&](utm_\w+|ref|source|fbclid|gclid)=[^&]*', '', url)
            url_groups[clean_url].append(c)

    for url, group in url_groups.items():
        unique_authors = set(c.get("author", "") for c in group)
        if len(unique_authors) < min_accounts:
            continue

        timestamps = _extract_timestamps(group)
        if timestamps:
            time_span = (max(timestamps) - min(timestamps)).total_seconds()
            if time_span <= time_window_seconds:
                alerts.append({
                    "alert_type": "coordinated_link_sharing",
                    "severity": "alto" if len(unique_authors) >= 5 else "medio",
                    "accounts": list(unique_authors),
                    "shared_url": url,
                    "time_window": f"{time_span:.0f}s",
                    "count": len(group),
                    "description": (
                        f"{len(unique_authors)} cuentas compartieron el mismo link "
                        f"en {time_span:.0f} segundos"
                    ),
                })

    return alerts


def score_bot_likelihood(comments_by_author: dict[str, list[dict]]) -> list[dict]:
    """Calcula probabilidad de bot para cada autor basado en patrones de comportamiento.

    Returns: [{
        "author": str,
        "bot_score": float (0-1),
        "indicators": [str],
        "post_count": int,
    }]
    """
    results = []

    for author, comments in comments_by_author.items():
        if len(comments) < 3:
            continue

        score = 0.0
        indicators = []

        # 1. Frecuencia de posting inusual
        timestamps = _extract_timestamps(comments)
        if len(timestamps) >= 2:
            hours = max((max(timestamps) - min(timestamps)).total_seconds() / 3600, 0.1)
            rate = len(comments) / hours
            if rate > SUSPICIOUS_POSTING_RATE:
                score += 0.3
                indicators.append(f"Frecuencia alta: {rate:.0f} posts/hora")

        # 2. Repetitividad del contenido
        texts = [_normalize_for_comparison(c.get("text", "")) for c in comments]
        unique_ratio = len(set(texts)) / len(texts)
        if unique_ratio < 0.5:
            score += 0.2
            indicators.append(f"Contenido repetitivo ({unique_ratio:.0%} unico)")

        # 3. Ausencia de interacciones (solo publica, no responde)
        reply_count = sum(1 for c in comments if c.get("is_reply") or "@" in c.get("text", "")[:3])
        if reply_count == 0 and len(comments) > 5:
            score += 0.15
            indicators.append("Sin interacciones/respuestas")

        # 4. Horario sospechoso (actividad 24/7 sin pausas)
        if timestamps and len(timestamps) >= 10:
            hours_of_day = [t.hour for t in timestamps]
            unique_hours = len(set(hours_of_day))
            if unique_hours >= 20:  # Activo casi todas las horas
                score += 0.15
                indicators.append("Actividad 24/7 sin pausas")

        # 5. Nombre de usuario sospechoso (numeros al final, formato de bot)
        if re.match(r'^@?\w+\d{5,}$', author):
            score += 0.1
            indicators.append("Username con patron de bot")

        # 6. Todos los posts son sobre el mismo tema/keyword
        if len(texts) >= 5:
            all_keywords = []
            for t in texts:
                words = set(t.split())
                all_keywords.extend(words)
            most_common = Counter(all_keywords).most_common(1)
            if most_common and most_common[0][1] / len(texts) > 0.8:
                score += 0.1
                indicators.append(f"Monotematico: '{most_common[0][0]}'")

        if indicators:
            results.append({
                "author": author,
                "bot_score": round(min(score, 1.0), 3),
                "is_likely_bot": score >= BOT_SCORE_THRESHOLD,
                "indicators": indicators,
                "post_count": len(comments),
            })

    return sorted(results, key=lambda x: x["bot_score"], reverse=True)


def detect_astroturfing(
    comments: list[dict],
    candidate_id: str = "",
) -> list[dict]:
    """Detecta campanas de astroturfing: multiples cuentas nuevas o de baja actividad
    que repentinamente apoyan/atacan a un candidato.

    Returns: [{
        "alert_type": "astroturfing",
        "severity": str,
        "description": str,
        "target": str,
        "accounts": [str],
        "sentiment_pattern": str,
    }]
    """
    alerts = []

    # Filtrar por candidato si se especifica
    if candidate_id:
        comments = [c for c in comments if candidate_id in c.get("entities", [])]

    # Agrupar por sentimiento hacia el candidato
    sentiment_groups: dict[str, list[dict]] = defaultdict(list)
    for c in comments:
        sent = c.get("sentiment", "neutral")
        sentiment_groups[sent].append(c)

    for sentiment, group in sentiment_groups.items():
        if len(group) < 5:
            continue

        # Detectar cuentas con baja interaccion historica
        low_engagement = [
            c for c in group
            if (c.get("follower_count", 0) or 0) < 50
            and (c.get("engagement_score", 0) or 0) < 5
        ]

        if len(low_engagement) >= 5 and len(low_engagement) / len(group) > 0.6:
            unique_authors = set(c.get("author", "") for c in low_engagement)
            alerts.append({
                "alert_type": "astroturfing",
                "severity": "alto",
                "description": (
                    f"{len(unique_authors)} cuentas de bajo perfil con sentimiento "
                    f"'{sentiment}' masivo — posible astroturfing"
                ),
                "target": candidate_id,
                "accounts": list(unique_authors)[:20],
                "sentiment_pattern": sentiment,
                "count": len(low_engagement),
            })

    return alerts


def run_full_analysis(comments: list[dict]) -> dict:
    """Ejecuta todos los detectores de manipulacion.

    Returns: {
        "coordinated_posting": [alerts],
        "coordinated_sharing": [alerts],
        "bot_scores": [scores],
        "astroturfing": [alerts],
        "summary": {
            "total_alerts": int,
            "high_severity": int,
            "suspected_bots": int,
        }
    }
    """
    coord_posting = detect_coordinated_posting(comments)
    coord_sharing = detect_coordinated_sharing(comments)

    # Agrupar por autor para bot scoring
    by_author: dict[str, list[dict]] = defaultdict(list)
    for c in comments:
        author = c.get("author", "unknown")
        by_author[author].append(c)

    bot_scores = score_bot_likelihood(by_author)
    astroturfing = detect_astroturfing(comments)

    all_alerts = coord_posting + coord_sharing + astroturfing
    high_severity = sum(1 for a in all_alerts if a.get("severity") == "alto")
    suspected_bots = sum(1 for b in bot_scores if b.get("is_likely_bot"))

    return {
        "coordinated_posting": coord_posting,
        "coordinated_sharing": coord_sharing,
        "bot_scores": bot_scores[:20],  # Top 20
        "astroturfing": astroturfing,
        "summary": {
            "total_alerts": len(all_alerts),
            "high_severity": high_severity,
            "suspected_bots": suspected_bots,
            "total_comments_analyzed": len(comments),
        },
    }


# ---- Helpers ----

def _normalize_for_comparison(text: str) -> str:
    """Normaliza texto para comparacion de similitud."""
    text = text.lower()
    text = re.sub(r'https?://\S+', '', text)
    text = re.sub(r'@\w+', '', text)
    text = re.sub(r'#', '', text)
    text = re.sub(r'[^\w\s]', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    return text


def _extract_timestamps(comments: list[dict]) -> list[datetime]:
    """Extrae timestamps parseados de una lista de comentarios."""
    timestamps = []
    for c in comments:
        ts_str = c.get("published_at") or c.get("timestamp") or c.get("created_at")
        if ts_str:
            try:
                ts = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                timestamps.append(ts)
            except (ValueError, TypeError):
                pass
    return timestamps
