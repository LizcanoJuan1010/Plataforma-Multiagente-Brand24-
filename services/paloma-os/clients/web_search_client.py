"""Búsqueda web multi-provider 100% open source con cadena de fallback.

Por qué existe:
- DuckDuckGo y Mojeek bloquean al VPS por IP cloud → ambos retornan timeout.
- Antes el sistema dependía sólo de DDG → cualquier `web_search` de un agente
  fallaba en silencio, degradando todo el chat.

Estrategia:
  Probamos SearXNG self-hosted, pero los engines internos (Google, Bing, etc.)
  también bloquean a SearXNG corriendo en el VPS. Solución pragmática:
  ir directo a los endpoints públicos que SÍ funcionan desde el VPS:

    1. Google News RSS  — público, estable, ideal para queries de noticias
    2. Bing Search HTML — público, sin API key, scraping resiliente
    3. Brave Search HTML — público, sin API key
    4. DuckDuckGo (DDGS) — cuando vuelva (queda en cadena por si)

  Cada provider implementa la misma firma async para unificar el flujo.
  Devuelve siempre [{title, url, snippet, source, provider}].

Robustez:
- Cache Redis 5 min (queries duplicadas no gastan recursos)
- Circuit breaker per provider (5 fails → pausa, half-open al expirar)
- Detección de tipo de query: queries con palabras-noticia priorizan Google News RSS
"""
from __future__ import annotations
import asyncio
import json
import re
import threading
from datetime import datetime, timedelta, timezone
from urllib.parse import quote_plus

import httpx

from clients._loop_cache import LoopClientCache
from logger import get_logger

logger = get_logger("web_search")


# httpx.AsyncClient cacheado por event loop. Cada `async with httpx.AsyncClient()`
# crea+destruye un cliente — bajo carga eso dispara errores 'TCPTransport closed'
# cuando el GC cierra el cliente desde un loop diferente al que lo creó. Con
# LoopClientCache se reutiliza la conexión persistente por loop (mismo patrón
# que telegram_service y AsyncOpenAI).
_http_cache: LoopClientCache[httpx.AsyncClient] = LoopClientCache(
    factory=lambda: httpx.AsyncClient(
        timeout=10.0,
        follow_redirects=True,
        limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
    ),
)


def _http() -> httpx.AsyncClient:
    """Cliente httpx compartido del loop actual. NO cerrar manualmente."""
    return _http_cache.get()


# ─────────── Circuit breaker por provider ───────────


class _CircuitBreaker:
    """Threadsafe. Tras N fallos abre el circuito por T segundos.
    Pasado T permite UN intento (half-open). Éxito → cierra; falla → sigue abierto."""
    def __init__(self, name: str, fail_threshold: int = 5, cooldown_s: int = 600):
        self.name = name
        self._lock = threading.Lock()
        self.fails = 0
        self.opened_at: datetime | None = None
        self.fail_threshold = fail_threshold
        self.cooldown = timedelta(seconds=cooldown_s)
        self.warned_open = False

    def allow(self) -> bool:
        with self._lock:
            if self.opened_at is None:
                return True
            if datetime.now(timezone.utc) - self.opened_at > self.cooldown:
                return True  # half-open
            return False

    def record_fail(self) -> None:
        with self._lock:
            self.fails += 1
            if self.fails >= self.fail_threshold and self.opened_at is None:
                self.opened_at = datetime.now(timezone.utc)
                if not self.warned_open:
                    logger.warning(
                        f"[WebSearch] {self.name} circuit OPEN tras {self.fails} fallos "
                        f"— pausa {self.cooldown.total_seconds():.0f}s"
                    )
                    self.warned_open = True

    def record_success(self) -> None:
        with self._lock:
            was_open = self.opened_at is not None
            self.fails = 0
            self.opened_at = None
            self.warned_open = False
            if was_open:
                logger.info(f"[WebSearch] {self.name} circuit CLOSED")

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "name": self.name,
                "open": self.opened_at is not None,
                "fails": self.fails,
                "opened_at": self.opened_at.isoformat() if self.opened_at else None,
                "fail_threshold": self.fail_threshold,
                "cooldown_s": int(self.cooldown.total_seconds()),
            }


_cb = {
    "google_news_rss": _CircuitBreaker("google_news_rss", fail_threshold=5, cooldown_s=300),
    "bing": _CircuitBreaker("bing", fail_threshold=5, cooldown_s=600),
    "brave": _CircuitBreaker("brave", fail_threshold=3, cooldown_s=600),
    "ddg": _CircuitBreaker("ddg", fail_threshold=5, cooldown_s=900),
}

# Pre-abrir el CB de DDG: sabemos que DuckDuckGo y Mojeek están bloqueados
# desde este VPS por IP cloud. Mantenerlo "cerrado" gasta 6-8s por query
# probando engines que siempre fallan, y cada fallo de DDG dispara internamente
# una llamada a Mojeek (otra IP bloqueada) → doble ruido en logs.
# Cooldown 24h: si DDG vuelve, el sistema reintenta una vez al día (half-open).
# Para forzar reintento manual: reiniciar paloma-os.
_cb["ddg"].opened_at = datetime.now(timezone.utc)
_cb["ddg"].cooldown = timedelta(hours=24)
_cb["ddg"].fails = 999  # marca que está bloqueado, no por accidente


# ─────────── Cache Redis (5 min) ───────────


_redis_cache = None  # False = se intentó y no hay; None = no probado todavía


def _get_redis():
    """Lazy import del cliente Redis. None si no está disponible."""
    global _redis_cache
    if _redis_cache is None:
        try:
            from core.redis_client import get_redis_client
            _redis_cache = get_redis_client()
        except Exception as e:
            logger.debug(f"[WebSearch] Redis no disponible para cache: {e}")
            _redis_cache = False
    return _redis_cache if _redis_cache is not False else None


def _cache_key(query: str, max_results: int, region: str) -> str:
    return f"websearch:{region}:{max_results}:{query.lower().strip()[:200]}"


async def _cache_get(query: str, max_results: int, region: str) -> list[dict] | None:
    r = _get_redis()
    if not r:
        return None
    try:
        raw = await r.get(_cache_key(query, max_results, region))
        if raw:
            return json.loads(raw)
    except Exception:
        pass
    return None


async def _cache_set(query: str, max_results: int, region: str, results: list[dict], ttl: int = 300) -> None:
    r = _get_redis()
    if not r:
        return
    try:
        await r.set(_cache_key(query, max_results, region), json.dumps(results), ex=ttl)
    except Exception:
        pass


# ─────────── Helpers ───────────


def _strip_html(s: str) -> str:
    s = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", s, flags=re.DOTALL)
    s = re.sub(r"<[^>]+>", "", s)
    return (
        s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
         .replace("&quot;", '"').replace("&#39;", "'").replace("&nbsp;", " ")
         .strip()
    )


_BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-CO,es;q=0.9,en;q=0.8",
    "Cache-Control": "no-cache",
}


# ─────────── Provider 1: Google News RSS ───────────


async def _search_google_news_rss(query: str, max_results: int, region: str, timelimit: str | None) -> list[dict]:
    """RSS público de Google News. Excelente para queries noticiosas; estable y rápido."""
    hl = "es-CO" if region.startswith("co") else "es"
    when = ""
    if timelimit == "d":
        when = "+when:1d"
    elif timelimit == "w":
        when = "+when:7d"
    elif timelimit == "m":
        when = "+when:30d"
    url = f"https://news.google.com/rss/search?q={quote_plus(query)}{when}&hl={hl}&gl=CO&ceid=CO:es"
    r = await _http().get(url, timeout=8.0)
    r.raise_for_status()
    text = r.text
    items = re.findall(r"<item>(.*?)</item>", text, re.DOTALL)[:max_results]
    out = []
    for raw in items:
        title = re.search(r"<title>(.*?)</title>", raw, re.DOTALL)
        link = re.search(r"<link>(.*?)</link>", raw, re.DOTALL)
        desc = re.search(r"<description>(.*?)</description>", raw, re.DOTALL)
        pub = re.search(r"<pubDate>(.*?)</pubDate>", raw, re.DOTALL)
        source_match = re.search(r"<source[^>]*>(.*?)</source>", raw, re.DOTALL)
        out.append({
            "title": _strip_html(title.group(1) if title else ""),
            "url": (link.group(1).strip() if link else ""),
            "snippet": _strip_html(desc.group(1) if desc else "")[:300],
            "source": _strip_html(source_match.group(1)) if source_match else "google_news",
            "provider": "google_news_rss",
            "date": pub.group(1).strip() if pub else "",
        })
    return out


# ─────────── Provider 2: Bing scraping (público, sin key) ───────────

# Patrón laxo: <h2> con o sin atributos + <a href="..."> + caption opcional.
# Bing rota su HTML con frecuencia; este patrón sólo asume el wrapper b_algo
# y la presencia de <h2> + <a>. Si rompe, cae circuit breaker → siguiente provider.
_BING_RESULT_RE = re.compile(
    r'<li[^>]*class="[^"]*b_algo[^"]*"[^>]*>'
    r'.*?<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>\s*</h2>'
    r'(?:.*?<(?:p|div)[^>]*class="[^"]*b_(?:caption|lineclamp)[^"]*"[^>]*>(.*?)</(?:p|div)>)?',
    re.DOTALL,
)

# Bing envuelve URLs reales en una redirección bing.com/ck/a?...&u=a1<base64>&...
# Decodificar para devolver el destino real al cliente.
_BING_URL_REDIRECT = re.compile(r"^https?://(?:www\.)?bing\.com/ck/a\?.*?[?&]u=a1([A-Za-z0-9_-]+)", re.IGNORECASE)


def _decode_bing_url(url: str) -> str:
    import base64
    m = _BING_URL_REDIRECT.match(url)
    if not m:
        return url
    encoded = m.group(1)
    # base64 url-safe; pad si hace falta
    pad = "=" * ((4 - len(encoded) % 4) % 4)
    try:
        return base64.urlsafe_b64decode(encoded + pad).decode("utf-8", errors="replace")
    except Exception:
        return url


async def _search_bing(query: str, max_results: int, region: str, timelimit: str | None) -> list[dict]:
    """Bing público sin API key. Decodifica URLs ofuscadas (bing.com/ck/a)."""
    params: dict[str, str] = {
        "q": query,
        "setlang": "es",
        "cc": "co",
        "count": str(max_results * 2),
    }
    if timelimit == "d":
        params["filters"] = 'ex1:"ez1"'
    elif timelimit == "w":
        params["filters"] = 'ex1:"ez2"'
    elif timelimit == "m":
        params["filters"] = 'ex1:"ez3"'
    url = f"https://www.bing.com/search?{'&'.join(f'{k}={quote_plus(v)}' for k,v in params.items())}"
    r = await _http().get(url, headers=_BROWSER_HEADERS, timeout=8.0)
    r.raise_for_status()
    html = r.text
    # Parser robusto: split por bloques `class="b_algo"` y extraer pieza por
    # pieza. Evita regex monolítico que rompe cuando Bing rota markup.
    out: list[dict] = []
    blocks = re.split(r'<li[^>]*class="[^"]*b_algo[^"]*"', html)[1:]
    for block in blocks:
        if len(out) >= max_results:
            break
        # Cortar en el siguiente <li> para limitar el bloque
        end = block.find("</li>")
        if end > 0:
            block = block[:end]
        # href del primer <a> dentro de un <h2>
        href_m = re.search(r'<h2[^>]*>\s*<a[^>]*href="([^"]+)"', block)
        if not href_m:
            continue
        # texto entre el <a> del <h2> y su </a>
        title_m = re.search(r'<h2[^>]*>\s*<a[^>]*>(.*?)</a>\s*</h2>', block, re.DOTALL)
        title = _strip_html(title_m.group(1)) if title_m else ""
        if not title:
            continue
        # snippet: primer <p> con clase b_caption/b_lineclamp o cualquier <p>
        snip_m = (
            re.search(r'<p[^>]*class="[^"]*b_(?:lineclamp|caption|paractl)[^"]*"[^>]*>(.*?)</p>', block, re.DOTALL)
            or re.search(r'<p[^>]*>(.*?)</p>', block, re.DOTALL)
        )
        snippet = _strip_html(snip_m.group(1)) if snip_m else ""
        real_url = _decode_bing_url(href_m.group(1).replace("&amp;", "&"))
        out.append({
            "title": title,
            "url": real_url,
            "snippet": snippet[:300],
            "source": "bing",
            "provider": "bing",
        })
    return out


# ─────────── Provider 3: Brave Search HTML ───────────


_BRAVE_RESULT_RE = re.compile(
    r'<a[^>]+class="[^"]*result-header[^"]*"[^>]+href="([^"]+)"[^>]*>'
    r'.*?<span[^>]*class="[^"]*title[^"]*"[^>]*>(.*?)</span>'
    r'.*?<div[^>]*class="[^"]*snippet[^"]*"[^>]*>(.*?)</div>',
    re.DOTALL,
)


async def _search_brave(query: str, max_results: int, region: str, timelimit: str | None) -> list[dict]:
    """Brave Search HTML público. Buena calidad, sin tracking."""
    url = f"https://search.brave.com/search?q={quote_plus(query)}&source=web&country=co"
    r = await _http().get(url, headers=_BROWSER_HEADERS, timeout=8.0)
    r.raise_for_status()
    html = r.text
    out = []
    # Brave cambia su HTML con frecuencia: extracción defensiva de <a> + título.
    for m in re.finditer(
        r'<a[^>]+href="(https?://[^"#?][^"]*)"[^>]*>[\s\S]{0,800}?'
        r'(?:<div[^>]*class="[^"]*title[^"]*"[^>]*>|<span[^>]*class="[^"]*title[^"]*"[^>]*>)'
        r'(.*?)</(?:div|span)>',
        html,
    ):
        if len(out) >= max_results:
            break
        url_r = m.group(1)
        if "search.brave.com" in url_r:
            continue
        title = _strip_html(m.group(2))[:200]
        if not title or len(title) < 5:
            continue
        out.append({
            "title": title,
            "url": url_r,
            "snippet": "",
            "source": "brave",
            "provider": "brave",
        })
    return out


# ─────────── Provider 4: DuckDuckGo (cuando vuelva) ───────────


async def _search_ddg(query: str, max_results: int, region: str, timelimit: str | None) -> list[dict]:
    """DDG legacy. Sigue en la cadena por si vuelve a funcionar."""
    try:
        from ddgs import DDGS  # type: ignore
    except ImportError:
        try:
            from duckduckgo_search import DDGS  # type: ignore
        except ImportError:
            return []

    def _do() -> list[dict]:
        kwargs: dict = {"max_results": max_results}
        if region: kwargs["region"] = region
        if timelimit: kwargs["timelimit"] = timelimit
        with DDGS(timeout=6) as ddgs:
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("href", "") or r.get("link", ""),
                    "snippet": (r.get("body", "") or "")[:300],
                    "source": "duckduckgo",
                    "provider": "ddg",
                }
                for r in (ddgs.text(query, **kwargs) or [])
            ]
    return await asyncio.to_thread(_do)


# ─────────── Orquestador con cadena de fallback ───────────


_PROVIDERS = [
    ("google_news_rss", _search_google_news_rss),
    ("bing", _search_bing),
    ("brave", _search_brave),
    ("ddg", _search_ddg),
]


_NEWS_HINTS = re.compile(
    r"\b(noticia|noticias|hoy|ayer|últim|recient|breaking|news|reportaje|titular|prensa)\b",
    re.IGNORECASE,
)


def _provider_chain_for(query: str) -> list[tuple[str, callable]]:
    """Si la query es claramente noticiosa, Google News RSS al frente
    (más fresco); en otros casos Bing primero (mejor cobertura general)."""
    if _NEWS_HINTS.search(query):
        return _PROVIDERS  # ya empieza con google_news_rss
    # Para queries genéricas: Bing → Brave → Google News → DDG
    return [
        ("bing", _search_bing),
        ("brave", _search_brave),
        ("google_news_rss", _search_google_news_rss),
        ("ddg", _search_ddg),
    ]


async def safe_search(
    query: str,
    max_results: int = 5,
    region: str = "co-es",
    timelimit: str | None = None,
) -> list[dict]:
    """Búsqueda multi-provider 100% open source.

    Args:
        query: la consulta.
        max_results: tope de resultados (1-20).
        region: locale ("co-es", "us-en", etc.). Default Colombia/español.
        timelimit: "d"|"w"|"m"|None — restringe a último día/semana/mes.

    Returns:
        Lista [{title, url, snippet, source, provider}]. Vacía si todos los
        providers están degradados (no lanza excepción).
    """
    if not query or not query.strip():
        return []
    max_results = max(1, min(int(max_results), 20))

    cached = await _cache_get(query, max_results, region)
    if cached is not None:
        return cached

    chain = _provider_chain_for(query)
    last_err: Exception | None = None
    for name, fn in chain:
        cb = _cb[name]
        if not cb.allow():
            continue
        try:
            results = await fn(query, max_results, region, timelimit)
            cb.record_success()
            if results:
                await _cache_set(query, max_results, region, results)
                return results
        except Exception as e:
            last_err = e
            cb.record_fail()
            logger.debug(f"[WebSearch] {name} falló: {e}")
            continue
    if last_err:
        # DEBUG (no WARNING): caer al final de la cadena es comportamiento
        # esperado para queries muy específicas (site:facebook.com/X, etc.).
        # Sólo se loguea como WARNING si las queries fallidas crecen mucho.
        logger.debug(f"[WebSearch] cadena agotada para query. Último error: {last_err}")
    return []


# ─────────── Compat con el cliente anterior (Sprint 2 #3b) ───────────


async def safe_ddg_text(query: str, max_results: int = 10, region: str = "co-es",
                        timelimit: str | None = None, timeout: int = 8) -> list[dict]:
    """Compat: alias del nuevo safe_search. El nombre se mantiene porque
    `linkedin_client.py` y otros call-sites ya importan `safe_ddg_text`."""
    return await safe_search(query, max_results=max_results, region=region, timelimit=timelimit)


async def safe_ddg_news(query: str, max_results: int = 10, region: str = "co-es",
                       timelimit: str | None = None, timeout: int = 8) -> list[dict]:
    """Compat para queries específicas de noticias. Internamente prioriza
    Google News RSS via _provider_chain_for."""
    enriched = f"{query} noticias" if not _NEWS_HINTS.search(query) else query
    return await safe_search(enriched, max_results=max_results, region=region, timelimit=timelimit)


# ─────────── Health / observabilidad ───────────


def get_circuit_state() -> dict:
    """Estado de todos los providers + cache. Para /api/health/search."""
    return {
        "providers": {name: cb.snapshot() for name, cb in _cb.items()},
        "cache_backend": "redis" if _get_redis() else "none",
        "chain_default": [p[0] for p in _PROVIDERS],
    }
