"""
PalomaOS - Cliente HTTP async para Apify TikTok Scrapers.
Permite buscar videos, comentarios y trending de TikTok.
API docs: https://docs.apify.com/api/v2

Quota guard: el plan FREE de Apify da $5/mes. Para evitar quemar saldo
involuntariamente, antes de cada llamada chequeamos `users/me/limits` (1x/h)
y si el uso supera el `_QUOTA_SAFETY_THRESHOLD` (95%) deshabilitamos el cliente
hasta el próximo recheck. También cualquier 402 (payment required) o 429
(rate limit) activa un cooldown de 6h.
"""
import asyncio
import time

import httpx

from config import APIFY_API_KEY
from clients._loop_cache import LoopClientCache
from logger import get_logger

logger = get_logger("tiktok_client")

_BASE_URL = "https://api.apify.com/v2"
_QUOTA_CHECK_INTERVAL_S = 3600  # re-leer cuota cada 1h
_QUOTA_SAFETY_THRESHOLD = 0.95  # bloquear si uso >= 95% del cap mensual
_QUOTA_COOLDOWN_ON_402_S = 6 * 3600  # tras 402/429: dormir 6h antes de reintentar

# Actor IDs de Apify para TikTok
_ACTORS = {
    "search": "clockworks~tiktok-scraper",
    "comments": "clockworks~tiktok-comments-scraper",
    "hashtag": "clockworks~tiktok-hashtag-scraper",
    "profile": "clockworks~tiktok-profile-scraper",
}


class TikTokClient:
    """Cliente async para Apify TikTok scrapers.
    Multi-loop safe via clients._loop_cache.
    Auto-disable cuando se agota el saldo (402/429/cuota >95%)."""

    def __init__(self):
        self.api_key = APIFY_API_KEY
        self._cache = LoopClientCache(factory=self._make_client)
        self._quota_disabled_until: float = 0.0
        self._last_quota_check: float = 0.0
        self._last_quota_snapshot: dict = {}
        self._quota_lock = asyncio.Lock()

    def _make_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=_BASE_URL, timeout=120.0)

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key)

    def _get_client(self) -> httpx.AsyncClient:
        return self._cache.get()

    async def close(self):
        await self._cache.close_current()

    def get_quota_snapshot(self) -> dict:
        """Última lectura conocida de la cuota Apify, para diagnóstico."""
        return dict(self._last_quota_snapshot)

    async def is_quota_ok(self) -> bool:
        """Devuelve True si todavía hay saldo razonable, False si está
        deshabilitado por cooldown o cerca del límite. Cacheado 1h."""
        if not self.api_key:
            return False
        now = time.time()
        if self._quota_disabled_until > now:
            return False
        if now - self._last_quota_check < _QUOTA_CHECK_INTERVAL_S:
            return True  # asumimos OK hasta el próximo refresh
        async with self._quota_lock:
            # Doble-check tras adquirir el lock
            now = time.time()
            if self._quota_disabled_until > now:
                return False
            if now - self._last_quota_check < _QUOTA_CHECK_INTERVAL_S:
                return True
            self._last_quota_check = now
            try:
                client = self._get_client()
                r = await client.get(
                    "/users/me/limits",
                    params={"token": self.api_key},
                    timeout=10.0,
                )
                if r.status_code != 200:
                    # Fallo transitorio del meta-endpoint: no bloqueamos.
                    logger.debug(f"[TikTok/Apify] limits HTTP {r.status_code}")
                    return True
                data = r.json().get("data", {})
                current = float(data.get("current", {}).get("monthlyUsageUsd", 0) or 0)
                cap = float(data.get("limits", {}).get("maxMonthlyUsageUsd", 0) or 0)
                self._last_quota_snapshot = {"used": current, "cap": cap, "checked_at": now}
                if cap > 0 and current / cap >= _QUOTA_SAFETY_THRESHOLD:
                    # Re-chequear en 24h: si rolled-over el mes se re-habilita solo.
                    self._quota_disabled_until = now + 86400
                    logger.warning(
                        f"[TikTok/Apify] Cuota >= {_QUOTA_SAFETY_THRESHOLD*100:.0f}%: "
                        f"${current:.2f}/${cap:.2f}. Cliente DESHABILITADO 24h."
                    )
                    return False
                logger.info(
                    f"[TikTok/Apify] Cuota OK: ${current:.2f}/${cap:.2f} "
                    f"({(current/cap*100) if cap else 0:.1f}%)"
                )
                return True
            except Exception as e:
                logger.warning(f"[TikTok/Apify] Quota check fallo: {e}")
                return True  # fail-open en errores transitorios del check

    async def _run_actor(self, actor_id: str, input_data: dict) -> list[dict]:
        """Ejecuta un actor de Apify y espera resultados (sync run).
        Si el endpoint responde 402 (payment required) o 429 (rate limit),
        marca el cliente como deshabilitado por _QUOTA_COOLDOWN_ON_402_S."""
        client = self._get_client()
        try:
            resp = await client.post(
                f"/acts/{actor_id}/run-sync-get-dataset-items",
                params={"token": self.api_key},
                json=input_data,
                timeout=180.0,
            )
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPStatusError as e:
            status = e.response.status_code
            if status in (402, 429):
                self._quota_disabled_until = time.time() + _QUOTA_COOLDOWN_ON_402_S
                logger.error(
                    f"[TikTok/Apify] HTTP {status} de actor {actor_id} — "
                    f"cooldown {_QUOTA_COOLDOWN_ON_402_S/3600:.0f}h. "
                    f"Body: {e.response.text[:200]}"
                )
            raise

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
