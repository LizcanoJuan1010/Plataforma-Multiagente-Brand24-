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
    "delegated": 0,   # motor ya programó la escritura (Future) — no se pierde
    "last_failure": None,
    "last_failure_type": None,
}


def get_stats() -> dict:
    """Retorna stats de escrituras fire-and-forget (para healthchecks)."""
    return dict(_stats)


def mongo_fire_and_forget(coro):
    """
    Ejecuta una coroutine de MongoDB best-effort desde el loop actual.

    - Si recibimos una coroutine: la scheduleamos.
    - Si recibimos un Future (motor ya lo programó via run_coroutine_threadsafe
      al detectar cross-loop): lo dejamos correr, la escritura no se pierde;
      se contabiliza como "delegated".
    - Si no hay loop corriendo, usa asyncio.run() para coroutines.
    """
    if not inspect.iscoroutine(coro):
        # Motor devolvió un Future atado a otro loop — la escritura ya está
        # en vuelo en el loop correcto, solo no podemos observarla aquí.
        if isinstance(coro, asyncio.Future):
            _stats["delegated"] += 1
            # Opcional: añadir callback para loguear errores si ocurren.
            try:
                def _on_done(f):
                    try:
                        if f.exception():
                            _stats["failed"] += 1
                            _stats["last_failure"] = str(f.exception())[:200]
                            _stats["last_failure_type"] = type(f.exception()).__name__
                        else:
                            _stats["ok"] += 1
                    except Exception:
                        pass
                coro.add_done_callback(_on_done)
            except Exception:
                pass
            return
        # Otro tipo que no es ni coroutine ni Future — sí es bug
        _stats["failed"] += 1
        _stats["last_failure"] = "not_a_coroutine_or_future"
        _stats["last_failure_type"] = type(coro).__name__
        logger.warning(
            f"[MongoDB] mongo_fire_and_forget recibió {type(coro).__name__}, "
            f"ni coroutine ni Future — la escritura probablemente se perdió."
        )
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
