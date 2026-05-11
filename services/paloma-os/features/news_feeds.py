"""
PalomaOS - Monitoreo de noticias via RSS.
Busca noticias de medios colombianos principales sin costo de API.
Cache en memoria para evitar requests repetidas.
"""
import re
from datetime import datetime, timezone, timedelta
from typing import Optional

_HTML_TAG_RE = re.compile(r"<[^>]+>")

# ---- RSS Feed Sources ----

FEEDS: dict[str, list[dict]] = {
    "eltiempo": [
        {"name": "El Tiempo - Politica",            "url": "https://www.eltiempo.com/rss/politica.xml"},
        {"name": "El Tiempo - Politica Gobierno",   "url": "https://www.eltiempo.com/rss/politica_gobierno.xml"},
        {"name": "El Tiempo - Politica Congreso",   "url": "https://www.eltiempo.com/rss/politica_congreso.xml"},
        {"name": "El Tiempo - Partidos Politicos",  "url": "https://www.eltiempo.com/rss/politica_partidos-politicos.xml"},
        {"name": "El Tiempo - Elecciones 2026",     "url": "https://www.eltiempo.com/rss/elecciones-2026/senado-y-camara.xml"},
        {"name": "El Tiempo - Justicia",            "url": "https://www.eltiempo.com/rss/justicia.xml"},
        {"name": "El Tiempo - Colombia",            "url": "https://www.eltiempo.com/rss/colombia.xml"},
        {"name": "El Tiempo - Opinion Editorial",   "url": "https://www.eltiempo.com/rss/opinion_editorial.xml"},
    ],
    "semana": [
        {"name": "Semana - General",        "url": "https://www.semana.com/arc/outboundfeeds/rss/?outputType=xml"},
        {"name": "Semana - Nacion",         "url": "https://www.semana.com/arc/outboundfeeds/rss/category/nacion/?outputType=xml"},
        {"name": "Semana - Politica",       "url": "https://www.semana.com/arc/outboundfeeds/rss/category/politica/?outputType=xml"},
        {"name": "Semana - Economia",       "url": "https://www.semana.com/arc/outboundfeeds/rss/category/economia/?outputType=xml"},
        {"name": "Semana - Confidenciales", "url": "https://www.semana.com/arc/outboundfeeds/rss/category/confidenciales/?outputType=xml"},
    ],
    "regionales": [
        {"name": "El Colombiano - Colombia", "url": "https://www.elcolombiano.com/rss/colombia"},
        {"name": "Vanguardia",               "url": "https://www.vanguardia.com/arc/outboundfeeds/rss/?outputType=xml"},
        {"name": "El Heraldo",               "url": "https://www.elheraldo.co/arc/outboundfeeds/rss/?outputType=xml"},
    ],
    "analisis": [
        {"name": "La Silla Vacia",  "url": "https://www.lasillavacia.com/feed/"},
        {"name": "Las2Orillas",     "url": "https://www.las2orillas.co/feed/"},
        {"name": "Razon Publica",   "url": "https://razonpublica.com/feed/"},
    ],
    "internacional_co": [
        {"name": "Infobae Colombia", "url": "https://www.infobae.com/arc/outboundfeeds/rss/category/colombia/?outputType=xml"},
    ],
    "economia": [
        {"name": "Portafolio Economia", "url": "https://www.portafolio.co/rss/economia.xml"},
    ],
}

# ---- Cache ----

_feed_cache: dict[str, dict] = {}
_CACHE_TTL = 600  # 10 minutes


def _is_cache_valid(key: str) -> bool:
    if key not in _feed_cache:
        return False
    ts = _feed_cache[key].get("timestamp", 0)
    return (datetime.now(timezone.utc).timestamp() - ts) < _CACHE_TTL


# ---- RSS Parsing ----

def _fetch_feed(url: str, timeout: int = 10) -> list[dict]:
    """Fetch and parse a single RSS feed."""
    import feedparser

    feed = feedparser.parse(url)
    articles = []

    for entry in feed.entries:
        # Parse date
        published = None
        for date_field in ("published_parsed", "updated_parsed"):
            parsed = getattr(entry, date_field, None)
            if parsed:
                try:
                    published = datetime(*parsed[:6], tzinfo=timezone.utc)
                except (TypeError, ValueError):
                    pass
                break

        # Clean HTML from summary
        summary = getattr(entry, "summary", "") or ""
        summary = _HTML_TAG_RE.sub("", summary).strip()
        if len(summary) > 300:
            summary = summary[:300] + "..."

        articles.append({
            "title": getattr(entry, "title", "Sin titulo"),
            "summary": summary,
            "url": getattr(entry, "link", ""),
            "published": published.isoformat() if published else "",
            "published_dt": published,
        })

    return articles


def _matches_query(article: dict, query: str) -> bool:
    """Check if article matches search query (simple keyword matching)."""
    query_lower = query.lower()
    keywords = query_lower.split()

    text = f"{article.get('title', '')} {article.get('summary', '')}".lower()

    # All keywords must be present
    return all(kw in text for kw in keywords)


# ---- Public API ----

def search_news(
    query: str,
    source: str = "all",
    days: int = 1,
) -> str:
    """
    Search for news articles matching a query.
    Returns formatted text for LLM consumption.
    """
    import feedparser  # Verify import early

    if not query.strip():
        return "Error: se requiere una consulta de busqueda."

    # Determine which feeds to search
    if source == "all":
        feed_list = []
        for feeds in FEEDS.values():
            feed_list.extend(feeds)
    elif source in FEEDS:
        feed_list = FEEDS[source]
    else:
        return f"Error: fuente '{source}' no valida. Opciones: all, {', '.join(FEEDS.keys())}"

    # Búsqueda específica vía Bing News RSS (Google News bloquea el IP del VPS).
    from urllib.parse import quote_plus
    bing_url = f"https://www.bing.com/news/search?q={quote_plus(query + ' Colombia')}&format=rss&setLang=es"
    feed_list = feed_list + [{"name": f"Bing News: {query}", "url": bing_url}]

    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    all_articles = []

    for feed_info in feed_list:
        cache_key = feed_info["url"]
        if _is_cache_valid(cache_key):
            articles = _feed_cache[cache_key]["data"]
        else:
            try:
                articles = _fetch_feed(feed_info["url"])
                _feed_cache[cache_key] = {
                    "data": articles,
                    "timestamp": datetime.now(timezone.utc).timestamp(),
                }
            except Exception:
                continue

        for article in articles:
            # Filter by date
            dt = article.get("published_dt")
            if dt and dt < cutoff:
                continue

            # Filter by query (for non-Google News feeds)
            if "google.com/rss/search" not in feed_info["url"]:
                if not _matches_query(article, query):
                    continue

            article["source"] = feed_info["name"]
            all_articles.append(article)

    # Deduplicate by title similarity
    seen_titles: set[str] = set()
    unique_articles = []
    for a in all_articles:
        title_key = a["title"].lower()[:60]
        if title_key not in seen_titles:
            seen_titles.add(title_key)
            unique_articles.append(a)

    # Sort by date (most recent first)
    unique_articles.sort(
        key=lambda a: a.get("published_dt") or datetime.min.replace(tzinfo=timezone.utc),
        reverse=True,
    )

    if not unique_articles:
        return f"No se encontraron noticias recientes para: '{query}' (ultimos {days} dias)."

    # Format output
    lines = [f"## Noticias: '{query}' (ultimos {days} dias)"]
    lines.append(f"Encontradas: {len(unique_articles)} noticias\n")

    for i, a in enumerate(unique_articles[:15], 1):
        lines.append(f"**{i}. {a['title']}**")
        if a.get("summary"):
            lines.append(f"   {a['summary']}")
        lines.append(f"   Fuente: {a.get('source', 'N/A')} | {a.get('published', 'Fecha desconocida')}")
        lines.append(f"   URL: {a.get('url', '')}")
        lines.append("")

    return "\n".join(lines)
