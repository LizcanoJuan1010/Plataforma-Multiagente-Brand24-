"""
PalomaOS - MongoDB helpers para escritura segura desde contextos sync.
Patron: JSON siempre (garantizado), MongoDB best-effort (async).
Para funciones async, se usa await directamente (no necesitan este helper).
"""
import asyncio
import inspect
import logging

logger = logging.getLogger("paloma.mongo_helpers")

# Contadores globales para observabilidad (/api/health/ingest)
_stats = {
    "ok": 0,
    "failed": 0,
    "last_failure": None,
    "last_failure_type": None,
}


def get_stats() -> dict:
    """Retorna stats de escrituras fire-and-forget (para healthchecks)."""
    return dict(_stats)


def mongo_fire_and_forget(coro):
    """
    Ejecuta una coroutine de MongoDB best-effort desde el loop actual.

    - Si el argumento no es coroutine (bug de cross-loop donde Motor ya
      devolvio un Future), registra y descarta en vez de explotar.
    - Si no hay loop corriendo, usa asyncio.run().
    - Si hay loop, crea task con callback de log de errores.
    """
    if not inspect.iscoroutine(coro):
        _stats["failed"] += 1
        _stats["last_failure"] = "not_a_coroutine"
        _stats["last_failure_type"] = type(coro).__name__
        logger.error(
            f"[MongoDB] mongo_fire_and_forget recibió {type(coro).__name__}, "
            f"no una coroutine. Posible cross-loop bug — la escritura se perdió."
        )
        # Si es un Future/Task con .cancel(), limpiarlo
        if hasattr(coro, "cancel"):
            try:
                coro.cancel()
            except Exception:
                pass
        return

    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        # Sin loop activo — ejecutar sync
        try:
            asyncio.run(coro)
            _stats["ok"] += 1
        except Exception as e:
            _stats["failed"] += 1
            _stats["last_failure"] = str(e)[:200]
            _stats["last_failure_type"] = type(e).__name__
            logger.error(f"[MongoDB] Error escritura sync: {e}")
        return

    task = loop.create_task(coro)
    task.add_done_callback(_log_task_error)


def _log_task_error(task):
    """Callback para loguear errores de tasks fire-and-forget."""
    try:
        exc = task.exception()
        if exc:
            _stats["failed"] += 1
            _stats["last_failure"] = str(exc)[:200]
            _stats["last_failure_type"] = type(exc).__name__
            logger.error(f"[MongoDB] Error en tarea async: {exc}")
        else:
            _stats["ok"] += 1
    except asyncio.CancelledError:
        pass
    except Exception:
        pass
