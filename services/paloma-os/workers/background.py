"""
PalomaOS - Background Worker Manager.
Ejecuta workers pesados (social, fiscal, monitor, legal, engagement, interviews)
en threads separados con sus propios event loops, para que NUNCA bloqueen
el event loop principal donde corre el chat y la API HTTP.

Workers que necesitan orchestrator reciben needs_orchestrator=True y se les
crea un AgentOrchestrator propio en su thread (AsyncOpenAI no es compartible
entre event loops).

Auto-restart: si un worker crashea (excepción no capturada), el thread supervisor
lo reinicia con backoff exponencial (min 30s, max 600s). Tras 10 crashes
consecutivos sin corridas largas entre medias, se marca dead y no reinicia mas.

Uso:
    from workers.background import BackgroundWorkerManager
    bg = BackgroundWorkerManager()
    bg.start_worker("social", collection_loop)
    bg.start_worker("fiscal", fiscal_monitor_loop, needs_orchestrator=True)
    ...
    await bg.shutdown()
"""
import asyncio
import logging
import threading
import time
from typing import Any, Callable, Coroutine

logger = logging.getLogger("paloma.background")

# Auto-restart config
_MAX_CRASHES = 10           # despues de 10 crashes consecutivos, worker marcado dead
_CRASH_RESET_WINDOW = 1800  # si el worker corrio > 30 min sin crash, reset counter
_BACKOFF_MIN = 30
_BACKOFF_MAX = 600


def _create_orchestrator():
    """Create a fresh AgentOrchestrator for a background thread."""
    from core.agents import AgentOrchestrator
    orch = AgentOrchestrator()
    orch.load_agents()
    return orch


class BackgroundWorkerManager:
    """Manages heavy background coroutines in dedicated threads with auto-restart."""

    def __init__(self):
        self._workers: dict[str, dict] = {}
        self._stop_event = threading.Event()

    def start_worker(
        self,
        name: str,
        coro_func: Callable[..., Coroutine],
        *args: Any,
        needs_orchestrator: bool = False,
    ) -> None:
        """
        Launch an async coroutine in a NEW supervised thread.
        El supervisor reinicia el worker si crashea (con backoff exponencial).
        """
        info = {
            "thread": None,
            "crashes": 0,
            "restarts": 0,
            "last_crash_at": None,
            "last_start_at": None,
            "dead": False,
        }
        self._workers[name] = info

        def _run_once() -> bool:
            """Una ejecución del worker. Devuelve True si corrió limpio (o fue cancelado),
            False si crasheó."""
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            info["last_start_at"] = time.time()
            crashed = False
            try:
                from db import connect_db as _connect_db
                try:
                    loop.run_until_complete(_connect_db())
                except Exception as e:
                    logger.error(f"[BG:{name}] Mongo connect fallo en thread: {e}")

                if needs_orchestrator:
                    orch = _create_orchestrator()
                    loop.run_until_complete(coro_func(orch, *args))
                else:
                    loop.run_until_complete(coro_func(*args))
            except asyncio.CancelledError:
                pass
            except Exception as e:
                crashed = True
                logger.error(f"[BG:{name}] Worker crashed: {e}", exc_info=True)
            finally:
                pending = asyncio.all_tasks(loop)
                for task in pending:
                    task.cancel()
                if pending:
                    try:
                        loop.run_until_complete(
                            asyncio.gather(*pending, return_exceptions=True)
                        )
                    except Exception:
                        pass
                try:
                    from db import close_db as _close_db
                    loop.run_until_complete(_close_db())
                except Exception:
                    pass
                loop.close()
            return not crashed

        def _supervisor():
            """Supervisor loop: mantiene el worker vivo reiniciando con backoff."""
            while not self._stop_event.is_set():
                start_time = time.time()
                ok = _run_once()
                elapsed = time.time() - start_time

                if self._stop_event.is_set():
                    break

                if ok:
                    # Terminó limpio (no re-arrancar). Algunos workers tienen su propio
                    # while True — si llegan aquí es porque decidieron salir.
                    logger.info(f"[BG:{name}] Worker terminó limpio; supervisor sale.")
                    break

                # Crashed — reset counter si corrió lo suficiente
                if elapsed > _CRASH_RESET_WINDOW:
                    info["crashes"] = 0

                info["crashes"] += 1
                info["last_crash_at"] = time.time()

                if info["crashes"] >= _MAX_CRASHES:
                    info["dead"] = True
                    logger.error(
                        f"[BG:{name}] Worker DEAD tras {info['crashes']} crashes consecutivos. "
                        "Revisar logs y reiniciar servicio."
                    )
                    break

                backoff = min(_BACKOFF_MIN * (2 ** (info["crashes"] - 1)), _BACKOFF_MAX)
                info["restarts"] += 1
                logger.warning(
                    f"[BG:{name}] Reiniciando en {backoff}s "
                    f"(crash #{info['crashes']}, restart #{info['restarts']})"
                )
                # Sleep interrumpible por stop_event
                self._stop_event.wait(timeout=backoff)

        thread = threading.Thread(target=_supervisor, name=f"paloma-{name}", daemon=True)
        info["thread"] = thread
        thread.start()
        logger.info(f"[BG] Worker '{name}' started con supervisor (auto-restart habilitado)")

    async def shutdown(self, timeout_per_thread: float = 10.0) -> None:
        """Signal all workers to stop y espera que terminen limpiamente.

        Cada supervisor loop chequea _stop_event y sale cooperativamente.
        Esperamos con join(timeout) para que cierren event loops y conexiones
        Mongo (close_db per-loop) sin leaks. Daemon threads mueren con el
        proceso, pero el join explicito evita el hang que dejaba sockets
        abiertos en shutdown caliente (bug A11 del audit).
        """
        self._stop_event.set()
        deadline_total = time.time() + max(timeout_per_thread * 2, timeout_per_thread)
        for name, info in self._workers.items():
            thread = info["thread"]
            if not thread or not thread.is_alive():
                continue
            remaining = max(1.0, min(timeout_per_thread, deadline_total - time.time()))
            logger.info(f"[BG] Worker '{name}' joining (timeout={remaining:.1f}s)")
            thread.join(timeout=remaining)
            if thread.is_alive():
                logger.warning(
                    f"[BG] Worker '{name}' no termino en {remaining:.1f}s "
                    "(daemon thread morira con el proceso)"
                )
            else:
                logger.info(f"[BG] Worker '{name}' terminado limpiamente")
        self._workers.clear()

    def get_status(self) -> dict[str, dict]:
        """Returns detailed status per worker (alive, crashes, restarts, dead)."""
        return {
            name: {
                "alive": info["thread"].is_alive() if info["thread"] else False,
                "crashes": info["crashes"],
                "restarts": info["restarts"],
                "dead": info["dead"],
                "last_crash_at": info["last_crash_at"],
                "last_start_at": info["last_start_at"],
            }
            for name, info in self._workers.items()
        }
