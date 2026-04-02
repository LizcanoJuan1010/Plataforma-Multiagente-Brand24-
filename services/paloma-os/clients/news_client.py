"""
PalomaOS - Cliente para monitoreo de noticias.
Integra NewsAPI.ai (pago, 150K+ fuentes) y GDELT (gratis, global).
"""
import httpx
from datetime import datetime, timedelta
from config import NEWSAPI_AI_KEY

_NEWSAPI_BASE = "https://eventregistry.org/api/v1"
_GDELT_BASE = "https://api.gdeltproject.org/api/v2"


class NewsAPIClient:
    """Cliente async para NewsAPI.ai (Event Registry)."""

    def __init__(self):
        self.api_key = NEWSAPI_AI_KEY
        self._client: httpx.AsyncClient | None = None

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=30.0)
        return self._client

    async def close(self):
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def search_articles(
        self,
        query: str,
        max_results: int = 20,
        lang: str = "spa",
        days_back: int = 1,
        source_country: str = "CO",
    ) -> list[dict]:
        """Buscar articulos de noticias."""
        client = self._get_client()
        date_start = (datetime.now() - timedelta(days=days_back)).strftime("%Y-%m-%d")
        resp = await client.post(f"{_NEWSAPI_BASE}/article/getArticles", json={
            "apiKey": self.api_key,
            "keyword": query,
            "lang": lang,
            "dateStart": date_start,
            "sourceLocationUri": f"http://en.wikipedia.org/wiki/Colombia" if source_country == "CO" else "",
            "articlesCount": max_results,
            "articlesSortBy": "date",
            "articlesSortByAsc": False,
            "resultType": "articles",
        })
        resp.raise_for_status()
        data = resp.json()
        return data.get("articles", {}).get("results", [])

    async def get_trending_topics(
        self, lang: str = "spa", max_results: int = 10
    ) -> list[dict]:
        """Obtener temas trending en noticias."""
        client = self._get_client()
        resp = await client.post(f"{_NEWSAPI_BASE}/trends/getTrendingConcepts", json={
            "apiKey": self.api_key,
            "lang": lang,
            "conceptCount": max_results,
        })
        resp.raise_for_status()
        return resp.json().get("trendingConcepts", {}).get("results", [])

    async def monitor_entity(
        self, entity: str, max_results: int = 10, days_back: int = 1
    ) -> list[dict]:
        """Monitorear menciones de una entidad (persona, organizacion)."""
        return await self.search_articles(
            query=entity,
            max_results=max_results,
            days_back=days_back,
        )


class GDELTClient:
    """Cliente async para GDELT Project (gratis)."""

    def __init__(self):
        self._client: httpx.AsyncClient | None = None

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(timeout=30.0)
        return self._client

    async def close(self):
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    async def search_articles(
        self,
        query: str,
        max_results: int = 20,
        mode: str = "ArtList",
        timespan: str = "24h",
        country: str = "CO",
    ) -> list[dict]:
        """Buscar articulos en GDELT (ultimas 24h por defecto)."""
        client = self._get_client()
        resp = await client.get(f"{_GDELT_BASE}/doc/doc", params={
            "query": f'{query} sourcecountry:{country}',
            "mode": mode,
            "maxrecords": str(max_results),
            "timespan": timespan,
            "format": "json",
            "sort": "DateDesc",
        })
        resp.raise_for_status()
        data = resp.json()
        return data.get("articles", [])

    async def get_volume_timeline(
        self, query: str, timespan: str = "24h", country: str = "CO"
    ) -> list[dict]:
        """Obtener timeline de volumen de menciones (ultimas 24h por defecto)."""
        client = self._get_client()
        resp = await client.get(f"{_GDELT_BASE}/doc/doc", params={
            "query": f'{query} sourcecountry:{country}',
            "mode": "TimelineVol",
            "timespan": timespan,
            "format": "json",
        })
        resp.raise_for_status()
        return resp.json().get("timeline", [])

    async def get_tone_timeline(
        self, query: str, timespan: str = "24h", country: str = "CO"
    ) -> list[dict]:
        """Obtener timeline de tono/sentimiento en noticias (ultimas 24h por defecto)."""
        client = self._get_client()
        resp = await client.get(f"{_GDELT_BASE}/doc/doc", params={
            "query": f'{query} sourcecountry:{country}',
            "mode": "TimelineTone",
            "timespan": timespan,
            "format": "json",
        })
        resp.raise_for_status()
        return resp.json().get("timeline", [])


# Singletons
news_api_client = NewsAPIClient()
gdelt_client = GDELTClient()
