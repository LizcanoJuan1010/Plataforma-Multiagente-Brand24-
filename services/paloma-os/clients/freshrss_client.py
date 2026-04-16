"""
PalomaOS - FreshRSS Client.
Cliente asincrono para FreshRSS Google Reader API.
Permite obtener feeds agregados desde una instancia FreshRSS self-hosted.
Si FreshRSS no esta disponible, las funciones retornan listas vacias (graceful fallback).
"""
import httpx
import os
from datetime import datetime, timezone
from logger import get_logger

logger = get_logger("freshrss")

FRESHRSS_URL = os.getenv("FRESHRSS_URL", "")  # e.g. http://localhost:8080
# Fix M3: default vacio en lugar de "admin" — evita auth con credencial publica
# si alguien configuraba solo URL + password sin setear USER explicitamente.
FRESHRSS_USER = os.getenv("FRESHRSS_USER", "")
FRESHRSS_API_PASSWORD = os.getenv("FRESHRSS_API_PASSWORD", "")

# Google Reader API base path
_API_BASE = "/api/greader.php"
_auth_token: str = ""


async def _authenticate() -> str:
    """Login to FreshRSS and get auth token via Google Reader API."""
    global _auth_token
    if not FRESHRSS_URL or not FRESHRSS_USER or not FRESHRSS_API_PASSWORD:
        return ""
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{FRESHRSS_URL}{_API_BASE}/accounts/ClientLogin",
                data=f"Email={FRESHRSS_USER}&Passwd={FRESHRSS_API_PASSWORD}",
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            resp.raise_for_status()
            # Response format: SID=...\nLSID=...\nAuth=TOKEN
            for line in resp.text.strip().splitlines():
                if line.startswith("Auth="):
                    _auth_token = line[5:]
                    logger.info("FreshRSS: autenticacion exitosa")
                    return _auth_token
        logger.warning("FreshRSS: respuesta de login sin token Auth")
        return ""
    except Exception as e:
        logger.warning(f"FreshRSS: error de autenticacion: {e}")
        return ""


async def is_available() -> bool:
    """Check if FreshRSS is reachable. Never raises."""
    if not FRESHRSS_URL:
        return False
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.head(FRESHRSS_URL)
            return resp.status_code < 500
    except Exception:
        return False


def _normalize_item(item: dict) -> dict:
    """Normalize a Google Reader API item to feedparser-compatible format."""
    title = item.get("title", "")
    # Extract link from alternate or canonical
    link = ""
    for alt in item.get("alternate", []):
        link = alt.get("href", "")
        if link:
            break
    if not link:
        for can in item.get("canonical", []):
            link = can.get("href", "")
            if link:
                break

    # Extract description from summary or content
    description = ""
    if item.get("summary"):
        description = item["summary"].get("content", "")
    elif item.get("content"):
        description = item["content"].get("content", "")

    # Extract source feed name
    source = ""
    origin = item.get("origin", {})
    if origin:
        source = origin.get("title", origin.get("streamId", ""))

    # Published timestamp
    published = ""
    ts = item.get("published", item.get("updated", 0))
    if ts:
        try:
            published = datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
        except (ValueError, OSError):
            published = ""

    return {
        "title": title,
        "link": link,
        "description": description[:1000],
        "published": published,
        "source": source,
    }


async def _get_auth_header() -> dict:
    """Get authorization header, authenticating if needed."""
    global _auth_token
    if not _auth_token:
        await _authenticate()
    if not _auth_token:
        return {}
    return {"Authorization": f"GoogleLogin auth={_auth_token}"}


async def get_unread_items(category: str = None, limit: int = 50) -> list[dict]:
    """
    Fetch unread items from FreshRSS.
    If category is provided, filter by that FreshRSS label/category.
    Returns list of normalized dicts: {title, link, description, published, source}.
    On error returns [].
    """
    if not FRESHRSS_URL:
        return []
    try:
        headers = await _get_auth_header()
        if not headers:
            return []

        params = {
            "n": str(limit),
            "xt": "user/-/state/com.google/read",  # exclude read items
        }
        if category:
            params["s"] = f"user/-/label/{category}"

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/stream/contents/reading-list",
                headers=headers,
                params=params,
            )
            # If 401, try re-auth once
            if resp.status_code == 401:
                global _auth_token
                _auth_token = ""
                headers = await _get_auth_header()
                if not headers:
                    return []
                resp = await client.get(
                    f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/stream/contents/reading-list",
                    headers=headers,
                    params=params,
                )
            resp.raise_for_status()

        data = resp.json()
        items = data.get("items", [])
        return [_normalize_item(item) for item in items]

    except Exception as e:
        logger.warning(f"FreshRSS get_unread_items error: {e}")
        return []


async def search_items(query: str, limit: int = 20) -> list[dict]:
    """
    Search items in FreshRSS by query string.
    Returns list of normalized dicts.
    On error returns [].
    """
    if not FRESHRSS_URL or not query:
        return []
    try:
        headers = await _get_auth_header()
        if not headers:
            return []

        # Step 1: Search for item IDs
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/search/items/ids",
                headers=headers,
                params={"q": query, "n": str(limit)},
            )
            resp.raise_for_status()
            data = resp.json()

        item_ids = [item.get("id", "") for item in data.get("results", data.get("items", []))]
        if not item_ids:
            return []

        # Step 2: Fetch full items by IDs
        async with httpx.AsyncClient(timeout=15.0) as client:
            # Build form data with multiple 'i' params
            form_data = "&".join(f"i={iid}" for iid in item_ids[:limit])
            resp = await client.post(
                f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/stream/items/contents",
                headers={**headers, "Content-Type": "application/x-www-form-urlencoded"},
                content=form_data,
            )
            resp.raise_for_status()
            data = resp.json()

        return [_normalize_item(item) for item in data.get("items", [])]

    except Exception as e:
        logger.warning(f"FreshRSS search_items error: {e}")
        return []


async def get_categories() -> list[dict]:
    """
    Get list of categories/labels from FreshRSS.
    Returns list of {id, label} dicts.
    """
    if not FRESHRSS_URL:
        return []
    try:
        headers = await _get_auth_header()
        if not headers:
            return []

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/tag/list",
                headers=headers,
            )
            resp.raise_for_status()

        data = resp.json()
        tags = data.get("tags", [])
        return [
            {"id": tag.get("id", ""), "label": tag.get("id", "").rsplit("/", 1)[-1]}
            for tag in tags
            if "/label/" in tag.get("id", "")
        ]

    except Exception as e:
        logger.warning(f"FreshRSS get_categories error: {e}")
        return []


async def mark_as_read(item_ids: list[str]) -> bool:
    """
    Mark items as read in FreshRSS.
    Returns True on success, False on error.
    """
    if not FRESHRSS_URL or not item_ids:
        return False
    try:
        headers = await _get_auth_header()
        if not headers:
            return False

        form_data = "&".join(f"i={iid}" for iid in item_ids)
        form_data += "&a=user/-/state/com.google/read"

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/edit-tag",
                headers={**headers, "Content-Type": "application/x-www-form-urlencoded"},
                content=form_data,
            )
            resp.raise_for_status()

        return True

    except Exception as e:
        logger.warning(f"FreshRSS mark_as_read error: {e}")
        return False


async def get_feed_list() -> list[dict]:
    """
    Get list of subscribed feeds from FreshRSS.
    Returns list of {id, title, url, categories} dicts.
    """
    if not FRESHRSS_URL:
        return []
    try:
        headers = await _get_auth_header()
        if not headers:
            return []

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{FRESHRSS_URL}{_API_BASE}/reader/api/0/subscription/list",
                headers=headers,
            )
            resp.raise_for_status()

        data = resp.json()
        feeds = []
        for sub in data.get("subscriptions", []):
            categories = []
            for cat in sub.get("categories", []):
                categories.append({
                    "id": cat.get("id", ""),
                    "label": cat.get("label", ""),
                })
            feeds.append({
                "id": sub.get("id", ""),
                "title": sub.get("title", ""),
                "url": sub.get("url", sub.get("htmlUrl", "")),
                "categories": categories,
            })
        return feeds

    except Exception as e:
        logger.warning(f"FreshRSS get_feed_list error: {e}")
        return []
