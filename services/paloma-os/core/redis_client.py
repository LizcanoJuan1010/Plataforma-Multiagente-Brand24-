"""
PalomaOS - Cliente Redis async per-loop.

Mismo patrón que db.py / core/llm_router.py: redis-py ata el cliente al event
loop donde se crea. Si otro loop (worker en thread) reusa el cliente, rompe
en silencio (espera para siempre, o RuntimeError "attached to a different loop").

Este módulo mantiene un cliente por id(loop) con weakref para auto-purge.

Uso:
    client = await get_redis()
    if client is None:
        # REDIS_URL no configurado o conexión falló -> fallback
        return
    await client.xadd(...)
"""
from __future__ import annotations

import asyncio
import threading
import weakref
from typing import Optional

try:
    from redis.asyncio import Redis, from_url
    _REDIS_AVAILABLE = True
except Exception:  # pragma: no cover
    Redis = None  # type: ignore
    from_url = None  # type: ignore
    _REDIS_AVAILABLE = False

from config import REDIS_URL

# Cache {id(loop): (weakref_loop, client)}
_clients: dict[int, tuple] = {}
_lock = threading.Lock()


def _loop_key() -> tuple[int | None, object | None]:
    try:
        loop = asyncio.get_running_loop()
        return id(loop), loop
    except RuntimeError:
        return None, None


def _purge_stale() -> int:
    purged = 0
    with _lock:
        for k in list(_clients.keys()):
            loop_ref, client = _clients[k]
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                # No hacemos await aquí (función sync); dejamos que GC/close del loop
                # libere conexiones. redis.asyncio usa connection pools async,
                # el pool se destruye cuando el loop muere.
                del _clients[k]
                purged += 1
    return purged


async def get_redis() -> Optional["Redis"]:
    """Retorna cliente Redis asociado al loop actual. None si no está configurado
    o si la conexión falla (caller debe tener fallback).
    Idempotente: crea el cliente la primera vez, luego lo reusa.
    """
    if not _REDIS_AVAILABLE or not REDIS_URL:
        return None
    key, loop = _loop_key()
    if key is None:
        return None

    _purge_stale()

    with _lock:
        existing = _clients.get(key)
        if existing:
            existing_loop = existing[0]() if existing[0] else None
            if existing_loop is loop and not loop.is_closed():
                return existing[1]
            # stale (id reusado o loop cerrado) -> purgar
            _clients.pop(key, None)

    try:
        client = from_url(
            REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=5,
            socket_keepalive=True,
            health_check_interval=30,
        )
        # Ping para confirmar conectividad antes de cachear.
        await client.ping()
    except Exception as e:
        print(f"[Redis] Conexión fallida (loop={key}): {e}")
        return None

    with _lock:
        _clients[key] = (weakref.ref(loop), client)
    return client


async def close_redis() -> None:
    """Cierra el cliente asociado al loop actual. Llamar en shutdown del loop."""
    key, _ = _loop_key()
    if key is None:
        return
    with _lock:
        entry = _clients.pop(key, None)
    if entry:
        try:
            await entry[1].aclose()
        except Exception:
            pass


def get_redis_stats() -> dict:
    """Para observabilidad: cuántos clientes Redis hay cacheados."""
    with _lock:
        alive = 0
        stale = 0
        for _, (loop_ref, _c) in _clients.items():
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                stale += 1
            else:
                alive += 1
        return {
            "total_cached": len(_clients),
            "alive": alive,
            "stale": stale,
            "available": _REDIS_AVAILABLE and bool(REDIS_URL),
        }
