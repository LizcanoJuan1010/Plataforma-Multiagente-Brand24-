"""Helper para cachear clientes async (httpx, etc.) por event loop.

Problema que resuelve: primitivas asyncio (Event, Lock) atadas a un loop no
funcionan en otro. Workers pesados corren en threads con loops propios; un
singleton global falla cross-loop. Este helper mantiene un cliente por id(loop)
con detección de loops cerrados (evita leaks a largo plazo).

Uso:
    from clients._loop_cache import LoopClientCache

    _cache = LoopClientCache(factory=lambda: httpx.AsyncClient(timeout=30))
    client = _cache.get()  # lazy create per-loop
    await _cache.close_current()
"""
import asyncio
import weakref
from typing import Callable, TypeVar, Generic

T = TypeVar("T")


class LoopClientCache(Generic[T]):
    """Cache de cliente async keyed por id(event loop) con purga de loops muertos."""

    def __init__(self, factory: Callable[[], T], closer: Callable[[T], object] | None = None):
        """
        factory: callable que crea un cliente nuevo (llamado dentro del loop target).
        closer: coroutine o callable que cierra el cliente. Default: await client.aclose().
        """
        self._factory = factory
        self._closer = closer
        self._cache: dict[int, tuple] = {}  # {id(loop): (weakref_loop, client)}

    def _key(self) -> tuple[int, object] | tuple[None, None]:
        try:
            loop = asyncio.get_running_loop()
            return id(loop), loop
        except RuntimeError:
            return None, None

    def _purge_stale(self) -> None:
        for k in list(self._cache.keys()):
            loop_ref, client = self._cache[k]
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                self._cache.pop(k, None)

    def get(self) -> T:
        """Devuelve cliente cached para este loop, o crea uno nuevo."""
        self._purge_stale()
        key, loop = self._key()
        if key is None:
            raise RuntimeError("LoopClientCache.get() llamado fuera de un event loop")
        entry = self._cache.get(key)
        if entry:
            cached_loop = entry[0]() if entry[0] else None
            if cached_loop is loop and not loop.is_closed():
                client = entry[1]
                if getattr(client, "is_closed", False):
                    # httpx client cerrado — recrear
                    self._cache.pop(key, None)
                else:
                    return client
        client = self._factory()
        self._cache[key] = (weakref.ref(loop), client)
        return client

    async def close_current(self) -> None:
        """Cierra el cliente del loop actual."""
        key, _ = self._key()
        if key is None:
            return
        entry = self._cache.pop(key, None)
        if not entry:
            return
        client = entry[1]
        try:
            if self._closer:
                res = self._closer(client)
                if asyncio.iscoroutine(res):
                    await res
            else:
                await client.aclose()
        except Exception:
            pass

    def stats(self) -> dict:
        alive, stale = 0, 0
        for k, (loop_ref, _) in self._cache.items():
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                stale += 1
            else:
                alive += 1
        return {"total": len(self._cache), "alive": alive, "stale": stale}
