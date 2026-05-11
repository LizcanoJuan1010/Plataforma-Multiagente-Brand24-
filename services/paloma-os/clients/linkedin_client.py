"""
PalomaOS - Cliente para extraer informacion publica de LinkedIn.
Usa DuckDuckGo (DDGS) y Google News RSS como fuentes libres.
No requiere API keys ni servicios de pago.
"""
import asyncio
import logging
import re

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None

import httpx

from clients.web_search_client import safe_ddg_text, safe_ddg_news

logger = logging.getLogger("linkedin_client")

# Google News RSS - fuente libre para menciones publicas de LinkedIn
_GOOGLE_NEWS_RSS = "https://news.google.com/rss/search"


async def _async_ddg_search(query: str, max_results: int = 10) -> list[dict]:
    """Búsqueda async via DuckDuckGo. Circuit-breaker protegido en safe_ddg_text."""
    try:
        return await safe_ddg_text(query, max_results=max_results, timelimit="d", region="")
    except Exception as e:
        logger.debug(f"[LinkedIn] DDG text fallo '{query[:40]}': {e}")
        return []


async def _async_ddg_news(query: str, max_results: int = 10) -> list[dict]:
    """Búsqueda async de noticias via DuckDuckGo. Circuit-breaker protegido."""
    try:
        return await safe_ddg_news(query, max_results=max_results, timelimit="d", region="")
    except Exception as e:
        logger.debug(f"[LinkedIn] DDG news fallo '{query[:40]}': {e}")
        return []


def _extract_author_from_title(title: str) -> str:
    """Extrae nombre de autor del titulo de LinkedIn (formato: 'Nombre - texto...')."""
    # LinkedIn titles: "Nombre Apellido - Cargo | LinkedIn"
    # O: "Nombre Apellido on LinkedIn: texto del post"
    patterns = [
        r"^(.+?)\s+on\s+LinkedIn",        # "Author on LinkedIn: post text"
        r"^(.+?)\s*[-–|]\s*LinkedIn",      # "Author - LinkedIn" o "Author | LinkedIn"
        r"^(.+?)\s*[-–|]\s",              # "Author - some text"
    ]
    for pattern in patterns:
        match = re.match(pattern, title, re.IGNORECASE)
        if match:
            author = match.group(1).strip()
            if len(author) < 60:  # Evitar titulos largos como "autor"
                return author
    return "?"


class LinkedInClient:
    """Cliente para extraer datos publicos de LinkedIn via fuentes libres (DDG + RSS)."""

    def __init__(self):
        self._client: httpx.AsyncClient | None = None

    @property
    def is_configured(self) -> bool:
        """Siempre disponible - usa fuentes libres."""
        return DDGS is not None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=30.0)
        return self._client

    async def close(self):
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def search_posts(
        self, query: str, max_results: int = 15
    ) -> list[dict]:
        """Busca posts publicos de LinkedIn por keyword via DuckDuckGo site:linkedin.com."""
        loop = asyncio.get_running_loop()
        results = []

        # Busqueda 1: posts de LinkedIn via DDG
        ddg_query = f'site:linkedin.com/posts OR site:linkedin.com/pulse "{query}"'
        raw = await _async_ddg_search(ddg_query, max_results)
        for r in raw:
            url = r.get("href", "")
            title = r.get("title", "")
            body = r.get("body", "")
            text = f"{title} {body}".strip()
            if text and len(text) > 15:
                results.append({
                    "author": _extract_author_from_title(title),
                    "text": text[:1000],
                    "url": url,
                    "title": title,
                })

        # Busqueda 2: noticias DDG que mencionen LinkedIn + query
        news_query = f'linkedin "{query}"'
        news_raw = await _async_ddg_news(news_query, max_results // 2)
        for n in news_raw:
            title = n.get("title", "")
            body = n.get("body", "")
            url = n.get("url", "") or n.get("link", "")
            text = f"{title} {body}".strip()
            if text and "linkedin" in text.lower():
                results.append({
                    "author": n.get("source", "?"),
                    "text": text[:1000],
                    "url": url,
                    "title": title,
                    "source": "news",
                })

        return results[:max_results]

    async def search_profile_activity(
        self, profile_name: str, max_results: int = 10
    ) -> list[dict]:
        """Busca actividad publica de un perfil de LinkedIn."""
        loop = asyncio.get_running_loop()
        results = []

        # Buscar posts del perfil
        query = f'site:linkedin.com "{profile_name}"'
        raw = await _async_ddg_search(query, max_results)
        for r in raw:
            url = r.get("href", "")
            title = r.get("title", "")
            body = r.get("body", "")
            text = f"{title} {body}".strip()
            if text and len(text) > 15:
                results.append({
                    "author": profile_name,
                    "text": text[:1000],
                    "url": url,
                    "title": title,
                })

        return results[:max_results]

    async def search_company_activity(
        self, company_name: str, max_results: int = 10
    ) -> list[dict]:
        """Busca actividad publica de una empresa en LinkedIn."""
        loop = asyncio.get_running_loop()
        results = []

        query = f'site:linkedin.com/company "{company_name}" OR site:linkedin.com/posts "{company_name}"'
        raw = await _async_ddg_search(query, max_results)
        for r in raw:
            url = r.get("href", "")
            title = r.get("title", "")
            body = r.get("body", "")
            text = f"{title} {body}".strip()
            if text and len(text) > 15:
                results.append({
                    "author": company_name,
                    "text": text[:1000],
                    "url": url,
                    "title": title,
                })

        return results[:max_results]

    async def search_google_news_rss(
        self, query: str, max_results: int = 10
    ) -> list[dict]:
        """Busca menciones via Bing News RSS (Google News bloquea el IP del VPS)."""
        import feedparser
        from urllib.parse import quote_plus
        from datetime import datetime, timezone, timedelta
        from calendar import timegm

        client = self._get_client()
        results = []
        now_utc = datetime.now(timezone.utc)
        max_age = timedelta(hours=24)
        try:
            url = f"https://www.bing.com/news/search?q={quote_plus(f'linkedin {query}')}&format=rss&setLang=es"
            resp = await client.get(url)
            if resp.status_code == 200:
                feed = feedparser.parse(resp.text)
                for entry in feed.entries[:max_results]:
                    pub_parsed = entry.get("published_parsed")
                    if pub_parsed:
                        try:
                            pub_dt = datetime.fromtimestamp(timegm(pub_parsed), tz=timezone.utc)
                            if (now_utc - pub_dt) > max_age:
                                continue
                        except (ValueError, OSError, OverflowError):
                            pass
                    title = entry.get("title", "").strip()
                    link = entry.get("link", "").strip()
                    source = entry.get("source", {}).get("title", "") if hasattr(entry.get("source", {}), "get") else "?"
                    if title:
                        results.append({
                            "author": source or "?",
                            "text": title,
                            "url": link,
                            "title": title,
                            "source": "bing_news_rss",
                        })
        except Exception as e:
            logger.warning(f"[LinkedIn] Bing News RSS error: {e}")

        return results


# Singleton
linkedin_client = LinkedInClient()
