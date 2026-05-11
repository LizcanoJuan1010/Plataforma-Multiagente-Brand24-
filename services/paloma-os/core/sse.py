"""SSE wrapper que garantiza streaming progresivo a través de proxies.

Sin esto, nginx (y cualquier proxy que respete `proxy_buffering`) acumula los
tokens del LLM en buffer y los entrega de golpe al final del stream — el
usuario percibe que el texto "llega completo" en vez de tipearse.

`X-Accel-Buffering: no` es el contrato estándar para instruir a nginx que
desactive el buffering en una respuesta específica, sin tener que parchear
cada `location` del nginx.conf con un regex. Cloudflare y otros proxies
compliant también lo respetan.
"""
from sse_starlette.sse import EventSourceResponse


def StreamingSSE(generator, **kwargs):
    headers = dict(kwargs.pop("headers", {}) or {})
    headers.setdefault("X-Accel-Buffering", "no")
    headers.setdefault("Cache-Control", "no-cache")
    return EventSourceResponse(generator, headers=headers, **kwargs)
