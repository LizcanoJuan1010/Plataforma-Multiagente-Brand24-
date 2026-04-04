"""
PalomaOS - MongoDB helpers para escritura segura desde contextos sync.
Patron: JSON siempre (garantizado), MongoDB best-effort (async).
Para funciones async, se usa await directamente (no necesitan este helper).
"""
import asyncio
import logging

logger = logging.getLogger("paloma.mongo_helpers")


def mongo_fire_and_forget(coro):
    """
    Ejecuta una coroutine de MongoDB de forma best-effort desde contexto sync.
    Si hay un event loop corriendo (FastAPI), agenda la tarea.
    Si no hay loop, la ejecuta de forma bloqueante.
    En ambos casos, los errores se loguean pero no se propagan
    (el caller ya guardo a JSON como respaldo).
    """
    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            # Estamos dentro de FastAPI/uvicorn — agendar tarea
            task = loop.create_task(coro)
            # Agregar callback para loguear errores
            task.add_done_callback(_log_task_error)
        else:
            # Contexto sync sin loop — ejecutar bloqueante
            asyncio.run(coro)
    except RuntimeError:
        # No hay event loop — crear uno temporal
        try:
            asyncio.run(coro)
        except Exception as e:
            logger.error(f"[MongoDB] Error en escritura sync: {e}")
    except Exception as e:
        logger.error(f"[MongoDB] Error agendando tarea: {e}")


def _log_task_error(task):
    """Callback para loguear errores de tasks fire-and-forget."""
    try:
        exc = task.exception()
        if exc:
            logger.error(f"[MongoDB] Error en tarea async: {exc}")
    except asyncio.CancelledError:
        pass
    except Exception:
        pass
