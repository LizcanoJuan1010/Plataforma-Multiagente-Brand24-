"""
PipeOs - Cliente HTTP async para X.

Tras el cierre de TwitterAPI.io, define X_READ_ORIGIN (origen HTTPS de
confianza, sin ruta) y X_READ_KEY para buscar y leer cronologías. Cada
llamada lee una página y puede tener coste. Reinicia los workers después
de cambiar la configuración. Quita ambas variables para volver al origen
anterior y a TWITTER_API_IO_KEY (el servicio retirado responde con 410).

Multi-loop safe via clients._loop_cache (purga loops muertos).
"""
import os
from datetime import datetime, timedelta, timezone

import httpx

from config import TWITTER_API_IO_KEY
from clients._loop_cache import LoopClientCache

_BASE_URL = "https://api.twitterapi.io/twitter"


class TwitterAPIClient:
    """Cliente async para X con connection pooling per-loop."""

    def __init__(self):
        origin = os.getenv("X_READ_ORIGIN", "").strip()
        key = os.getenv("X_READ_KEY", "").strip()
        self._custom = bool(origin or key)
        self._base_url = _BASE_URL
        self.api_key = TWITTER_API_IO_KEY
        if self._custom:
            self.api_key = ""
            try:
                url = httpx.URL(origin)
            except httpx.InvalidURL:
                url = None
            if (url and url.scheme == "https" and url.host and not url.userinfo
                    and url.raw_path == b"/" and not url.fragment):
                self._base_url = str(url).rstrip("/") + "/twitter"
                self.api_key = key
        self._cache = LoopClientCache(factory=self._make_client)

    def _make_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self._base_url,
            follow_redirects=False,
            headers={
                "X-API-Key": self.api_key,
                "Content-Type": "application/json",
            },
            timeout=30.0,
        )

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def _get_client(self, *, compatible_read: bool = False) -> httpx.AsyncClient:
        if self._custom and not self.is_configured:
            raise ValueError("Configura X_READ_ORIGIN y X_READ_KEY juntos con un origen HTTPS válido")
        if self._custom and not compatible_read:
            raise ValueError("El origen alternativo solo admite búsqueda y cronologías en este cliente")
        return self._cache.get()

    async def close(self):
        await self._cache.close_current()

    async def search_tweets(
        self, query: str, max_results: int = 20, query_type: str = "Latest"
    ) -> dict:
        """Buscar tweets por keyword/hashtag (ultimas 24h)."""
        client = self._get_client(compatible_read=True)
        since_date = (datetime.now(timezone.utc) - timedelta(hours=24)).strftime("%Y-%m-%d")
        filtered_query = f"{query} since:{since_date}"
        resp = await client.get("/tweet/advanced_search", params={
            "query": filtered_query,
            "queryType": query_type,
            "cursor": "",
        })
        resp.raise_for_status()
        data = resp.json()
        tweets = data.get("tweets", [])[:max_results]
        has_next = bool(data.get("next_cursor")) and data.get("has_next_page") is not False
        return {"tweets": tweets, "has_next": has_next}

    async def get_user_tweets(
        self, username: str, max_results: int = 20
    ) -> dict:
        """Obtener tweets recientes de un usuario."""
        client = self._get_client(compatible_read=True)
        resp = await client.get("/user/last_tweets", params={
            "userName": username,
        })
        resp.raise_for_status()
        data = resp.json()
        nested = data.get("data")
        timeline = nested if isinstance(nested, dict) and "tweets" in nested else data
        tweets = timeline.get("tweets", [])[:max_results]
        return {"tweets": tweets, "user": timeline.get("user", data.get("user", {}))}

    async def get_tweet_replies(
        self, tweet_id: str, max_results: int = 20
    ) -> dict:
        """Obtener respuestas a un tweet."""
        client = self._get_client()
        resp = await client.get("/tweet/replies", params={
            "tweetId": tweet_id,
        })
        resp.raise_for_status()
        data = resp.json()
        replies = data.get("tweets", [])[:max_results]
        return {"replies": replies}

    async def get_tweet_detail(self, tweet_id: str) -> dict:
        """Obtener detalle completo de un tweet."""
        client = self._get_client()
        resp = await client.get("/tweet/detail", params={
            "tweetId": tweet_id,
        })
        resp.raise_for_status()
        return resp.json()

    async def get_user_profile(self, username: str) -> dict:
        """Obtener perfil de un usuario de Twitter."""
        client = self._get_client()
        resp = await client.get("/user/profile", params={
            "userName": username,
        })
        resp.raise_for_status()
        return resp.json()

    async def get_trending(self, woeid: int = 23424787) -> dict:
        """Obtener trending topics. WOEID 23424787 = Colombia."""
        client = self._get_client()
        resp = await client.get("/trends", params={"woeid": woeid})
        resp.raise_for_status()
        return resp.json()


# Singleton
twitter_api_client = TwitterAPIClient()
