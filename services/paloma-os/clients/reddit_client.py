"""
PalomaOS - Cliente para monitoreo de Reddit.
API gratuita con limite de 100 req/min (sin autenticacion) o 1000 req/min (con OAuth).
Monitorea subreddits relevantes a politica colombiana.
"""
import httpx
from datetime import datetime, timezone

from logger import get_logger

logger = get_logger("reddit_client")

_BASE_URL = "https://www.reddit.com"
_OAUTH_URL = "https://oauth.reddit.com"

# Subreddits relevantes para politica colombiana
POLITICAL_SUBREDDITS = [
    "Colombia",
    "colombianosporelmundo",
    "LatinAmerica",
    "PoliticaLatam",
]

# User-Agent requerido por Reddit API
_USER_AGENT = "PalomaOS/1.0 (political-monitoring-platform)"


class RedditClient:
    """Cliente async para Reddit API (sin OAuth, JSON endpoints publicos).
    Multi-loop safe: un cliente httpx por event loop (fix cross-loop)."""

    def __init__(self):
        import asyncio as _a
        self._asyncio = _a
        self._clients: dict[int, httpx.AsyncClient] = {}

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
                headers={
                    "User-Agent": _USER_AGENT,
                    "Accept": "application/json",
                },
                timeout=15.0,
                follow_redirects=True,
            )
            self._clients[key] = client
        return client

    async def close(self):
        key = self._loop_key()
        client = self._clients.pop(key, None)
        if client and not client.is_closed:
            await client.aclose()

    async def search_posts(
        self,
        query: str,
        subreddit: str = "",
        sort: str = "relevance",
        time_filter: str = "day",
        limit: int = 25,
    ) -> list[dict]:
        """Buscar posts en Reddit.

        Args:
            query: Terminos de busqueda
            subreddit: Subreddit especifico (vacio = todos)
            sort: relevance, hot, top, new, comments
            time_filter: hour, day, week, month, year, all
            limit: Max resultados (1-100)
        """
        client = self._get_client()
        if subreddit:
            url = f"{_BASE_URL}/r/{subreddit}/search.json"
        else:
            url = f"{_BASE_URL}/search.json"

        try:
            resp = await client.get(url, params={
                "q": query,
                "sort": sort,
                "t": time_filter,
                "limit": min(limit, 100),
                "restrict_sr": "true" if subreddit else "false",
                "type": "link",
            })
            resp.raise_for_status()
            data = resp.json()

            posts = []
            for child in data.get("data", {}).get("children", []):
                post = child.get("data", {})
                posts.append(_normalize_post(post))
            return posts
        except Exception as e:
            logger.warning(f"[Reddit] Error buscando '{query}': {e}")
            return []

    async def get_subreddit_posts(
        self,
        subreddit: str,
        sort: str = "hot",
        limit: int = 25,
    ) -> list[dict]:
        """Obtener posts de un subreddit."""
        client = self._get_client()
        try:
            resp = await client.get(f"{_BASE_URL}/r/{subreddit}/{sort}.json", params={
                "limit": min(limit, 100),
            })
            resp.raise_for_status()
            data = resp.json()

            posts = []
            for child in data.get("data", {}).get("children", []):
                post = child.get("data", {})
                posts.append(_normalize_post(post))
            return posts
        except Exception as e:
            logger.warning(f"[Reddit] Error en r/{subreddit}: {e}")
            return []

    async def get_post_comments(
        self,
        post_id: str,
        subreddit: str,
        sort: str = "best",
        limit: int = 50,
    ) -> list[dict]:
        """Obtener comentarios de un post."""
        client = self._get_client()
        try:
            resp = await client.get(
                f"{_BASE_URL}/r/{subreddit}/comments/{post_id}.json",
                params={"sort": sort, "limit": limit},
            )
            resp.raise_for_status()
            data = resp.json()

            comments = []
            if len(data) > 1:
                for child in data[1].get("data", {}).get("children", []):
                    comment = child.get("data", {})
                    if comment.get("body"):
                        comments.append(_normalize_comment(comment, subreddit))
            return comments
        except Exception as e:
            logger.warning(f"[Reddit] Error obteniendo comentarios: {e}")
            return []

    async def search_political_mentions(
        self,
        keywords: list[str],
        limit_per_keyword: int = 10,
    ) -> list[dict]:
        """Busca menciones politicas en subreddits colombianos."""
        all_results = []
        for keyword in keywords:
            for subreddit in POLITICAL_SUBREDDITS:
                posts = await self.search_posts(
                    query=keyword,
                    subreddit=subreddit,
                    sort="new",
                    time_filter="day",
                    limit=limit_per_keyword,
                )
                all_results.extend(posts)
        return all_results


def _normalize_post(post: dict) -> dict:
    """Normaliza un post de Reddit al formato de PalomaOS."""
    created_utc = post.get("created_utc", 0)
    created_at = datetime.fromtimestamp(created_utc, tz=timezone.utc).isoformat() if created_utc else ""

    title = post.get("title", "")
    selftext = post.get("selftext", "")
    text = f"{title}. {selftext}".strip() if selftext else title

    return {
        "id": f"reddit_{post.get('id', '')}",
        "platform": "reddit",
        "source_type": "forum",
        "author": f"u/{post.get('author', 'deleted')}",
        "text": text[:500],
        "url": f"https://reddit.com{post.get('permalink', '')}",
        "published_at": created_at,
        "likes": post.get("ups", 0) or 0,
        "shares": 0,
        "replies_count": post.get("num_comments", 0) or 0,
        "views": 0,
        "follower_count": 0,
        "subreddit": post.get("subreddit", ""),
        "score": post.get("score", 0),
        "upvote_ratio": post.get("upvote_ratio", 0),
        "is_self": post.get("is_self", True),
        "link_flair_text": post.get("link_flair_text", ""),
    }


def _normalize_comment(comment: dict, subreddit: str) -> dict:
    """Normaliza un comentario de Reddit."""
    created_utc = comment.get("created_utc", 0)
    created_at = datetime.fromtimestamp(created_utc, tz=timezone.utc).isoformat() if created_utc else ""

    return {
        "id": f"reddit_c_{comment.get('id', '')}",
        "platform": "reddit",
        "source_type": "forum",
        "author": f"u/{comment.get('author', 'deleted')}",
        "text": comment.get("body", "")[:500],
        "url": f"https://reddit.com{comment.get('permalink', '')}",
        "published_at": created_at,
        "likes": comment.get("ups", 0) or 0,
        "shares": 0,
        "replies_count": len(comment.get("replies", {}).get("data", {}).get("children", [])) if isinstance(comment.get("replies"), dict) else 0,
        "subreddit": subreddit,
        "score": comment.get("score", 0),
        "is_reply": True,
    }


# Singleton
reddit_client = RedditClient()
