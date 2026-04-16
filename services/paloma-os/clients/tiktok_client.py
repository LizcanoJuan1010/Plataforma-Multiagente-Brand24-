"""
PalomaOS - Cliente HTTP async para Apify TikTok Scrapers.
Permite buscar videos, comentarios y trending de TikTok.
API docs: https://docs.apify.com/api/v2
"""
import httpx
from config import APIFY_API_KEY

_BASE_URL = "https://api.apify.com/v2"

# Actor IDs de Apify para TikTok
_ACTORS = {
    "search": "clockworks~tiktok-scraper",
    "comments": "clockworks~tiktok-comments-scraper",
    "hashtag": "clockworks~tiktok-hashtag-scraper",
    "profile": "clockworks~tiktok-profile-scraper",
}


class TikTokClient:
    """Cliente async para Apify TikTok scrapers.
    Multi-loop safe: un cliente httpx por event loop (fix cross-loop)."""

    def __init__(self):
        import asyncio as _a
        self._asyncio = _a
        self.api_key = APIFY_API_KEY
        self._clients: dict[int, httpx.AsyncClient] = {}

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def _loop_key(self) -> int:
        try:
            return id(self._asyncio.get_running_loop())
        except RuntimeError:
            return 0

    def _get_client(self) -> httpx.AsyncClient:
        key = self._loop_key()
        client = self._clients.get(key)
        if client is None or client.is_closed:
            client = httpx.AsyncClient(
                base_url=_BASE_URL,
                timeout=120.0,
            )
            self._clients[key] = client
        return client

    async def close(self):
        key = self._loop_key()
        client = self._clients.pop(key, None)
        if client and not client.is_closed:
            await client.aclose()

    async def _run_actor(self, actor_id: str, input_data: dict) -> list[dict]:
        """Ejecuta un actor de Apify y espera resultados (sync run)."""
        client = self._get_client()
        resp = await client.post(
            f"/acts/{actor_id}/run-sync-get-dataset-items",
            params={"token": self.api_key},
            json=input_data,
            timeout=180.0,
        )
        resp.raise_for_status()
        return resp.json()

    async def search_videos(
        self, query: str, max_results: int = 20
    ) -> list[dict]:
        """Buscar videos de TikTok por keyword."""
        results = await self._run_actor(_ACTORS["search"], {
            "searchQueries": [query],
            "resultsPerPage": max_results,
            "shouldDownloadCovers": False,
            "shouldDownloadVideos": False,
        })
        return results[:max_results]

    async def get_video_comments(
        self, video_url: str, max_results: int = 50
    ) -> list[dict]:
        """Obtener comentarios de un video de TikTok."""
        results = await self._run_actor(_ACTORS["comments"], {
            "postURLs": [video_url],
            "commentsPerPost": max_results,
        })
        return results[:max_results]

    async def search_hashtag(
        self, hashtag: str, max_results: int = 20
    ) -> list[dict]:
        """Buscar videos por hashtag."""
        tag = hashtag.lstrip("#")
        results = await self._run_actor(_ACTORS["hashtag"], {
            "hashtags": [tag],
            "resultsPerPage": max_results,
            "shouldDownloadCovers": False,
            "shouldDownloadVideos": False,
        })
        return results[:max_results]

    async def get_user_profile(
        self, username: str, max_videos: int = 10
    ) -> list[dict]:
        """Obtener perfil y videos recientes de un usuario."""
        results = await self._run_actor(_ACTORS["profile"], {
            "profiles": [username],
            "resultsPerPage": max_videos,
            "shouldDownloadCovers": False,
            "shouldDownloadVideos": False,
        })
        return results

    async def get_trending_colombia(self, max_results: int = 20) -> list[dict]:
        """Buscar contenido trending relacionado con Colombia."""
        return await self.search_videos(
            "colombia politica elecciones 2026", max_results
        )


# Singleton
tiktok_client = TikTokClient()
