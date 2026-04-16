"""
PalomaOS - Cliente HTTP async para TwitterAPI.io.
Alternativa confiable a twscrape para lectura de tweets.
API docs: https://twitterapi.io/docs

Nota multi-loop: httpx.AsyncClient ata sus primitivas asyncio (Event, Lock) al
event loop que corre cuando se crean. Los workers viven en threads con sus
propios loops; por eso mantenemos un cliente httpx por loop.
"""
import asyncio
import httpx
from datetime import datetime, timedelta
from config import TWITTER_API_IO_KEY

_BASE_URL = "https://api.twitterapi.io/twitter"


class TwitterAPIClient:
    """Cliente async para TwitterAPI.io con connection pooling per-loop."""

    def __init__(self):
        self.api_key = TWITTER_API_IO_KEY
        # Un cliente httpx por event loop (key = id(loop))
        self._clients: dict[int, httpx.AsyncClient] = {}

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def _loop_key(self) -> int:
        try:
            return id(asyncio.get_running_loop())
        except RuntimeError:
            return 0

    def _get_client(self) -> httpx.AsyncClient:
        key = self._loop_key()
        client = self._clients.get(key)
        if client is None or client.is_closed:
            client = httpx.AsyncClient(
                base_url=_BASE_URL,
                headers={
                    "X-API-Key": self.api_key,
                    "Content-Type": "application/json",
                },
                timeout=30.0,
            )
            self._clients[key] = client
        return client

    async def close(self):
        key = self._loop_key()
        client = self._clients.pop(key, None)
        if client and not client.is_closed:
            await client.aclose()

    async def search_tweets(
        self, query: str, max_results: int = 20, query_type: str = "Latest"
    ) -> dict:
        """Buscar tweets por keyword/hashtag (ultimas 24h)."""
        client = self._get_client()
        since_date = (datetime.utcnow() - timedelta(hours=24)).strftime("%Y-%m-%d")
        filtered_query = f"{query} since:{since_date}"
        resp = await client.get("/tweet/advanced_search", params={
            "query": filtered_query,
            "queryType": query_type,
            "cursor": "",
        })
        resp.raise_for_status()
        data = resp.json()
        tweets = data.get("tweets", [])[:max_results]
        return {"tweets": tweets, "has_next": bool(data.get("next_cursor"))}

    async def get_user_tweets(
        self, username: str, max_results: int = 20
    ) -> dict:
        """Obtener tweets recientes de un usuario."""
        client = self._get_client()
        resp = await client.get("/user/last_tweets", params={
            "userName": username,
        })
        resp.raise_for_status()
        data = resp.json()
        tweets = data.get("tweets", [])[:max_results]
        return {"tweets": tweets, "user": data.get("user", {})}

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
