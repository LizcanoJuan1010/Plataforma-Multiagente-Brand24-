"""
PalomaOS — Caché TTL en memoria para funciones async pesadas.

Motivación: el dashboard (auto-refresh cada 60s + cambio entre pocos sujetos)
re-ejecuta agregaciones de Mongo costosas una y otra vez, saturando el worker
único. Cachear el resultado por TTL corto (la data se actualiza despacio: la
recolección corre cada ~3 min) reduce drásticamente la carga sostenida.

Diseño deliberadamente simple y SEGURO en multi-loop: el store es un dict plano
(operaciones atómicas bajo el GIL), sin Futures atados a un event loop concreto
— por eso es seguro llamarlo desde el loop HTTP y desde los workers en hilos
propios. No hace single-flight (un cold-miss concurrente puede computar 2 veces),
lo cual es aceptable y nunca peor que el comportamiento actual.
"""
from __future__ import annotations

import functools
import time
from typing import Any


def async_ttl_cache(ttl: float = 90.0, maxsize: int = 512):
    """Decorador para funciones async puras-por-argumentos. Cachea (args,kwargs)->valor."""
    def decorator(fn):
        cache: dict[Any, tuple[float, Any]] = {}

        @functools.wraps(fn)
        async def wrapper(*args, **kwargs):
            key = (args, tuple(sorted(kwargs.items())))
            now = time.time()
            hit = cache.get(key)
            if hit is not None and hit[0] > now:
                return hit[1]
            value = await fn(*args, **kwargs)
            cache[key] = (now + ttl, value)
            if len(cache) > maxsize:
                # Limpieza barata: elimina expirados; si aún sobra, los más viejos.
                for k in [k for k, (exp, _) in list(cache.items()) if exp <= now]:
                    cache.pop(k, None)
                while len(cache) > maxsize:
                    cache.pop(next(iter(cache)), None)
            return value

        wrapper._ttl_cache = cache  # type: ignore[attr-defined]
        return wrapper

    return decorator
