"""
PalomaOS - Background Worker Manager.
Ejecuta workers pesados (social, fiscal, monitor, legal, engagement, interviews)
en threads separados con sus propios event loops, para que NUNCA bloqueen
el event loop principal donde corre el chat y la API HTTP.

Workers que necesitan orchestrator reciben needs_orchestrator=True y se les
crea un AgentOrchestrator propio en su thread (AsyncOpenAI no es compartible
entre event loops).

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
from typing import Any, Callable, Coroutine

logger = logging.getLogger("paloma.background")


def _create_orchestrator():
    """Create a fresh AgentOrchestrator for a background thread."""
    from core.agents import AgentOrchestrator
    orch = AgentOrchestrator()
    orch.load_agents()
    return orch


class BackgroundWorkerManager:
    """Manages heavy background coroutines in dedicated threads."""

    def __init__(self):
        self._workers: dict[str, dict] = {}

    def start_worker(
        self,
        name: str,
        coro_func: Callable[..., Coroutine],
        *args: Any,
        needs_orchestrator: bool = False,
    ) -> None:
        """
        Launch an async coroutine in a NEW thread with its own event loop.
        The coroutine runs completely isolated from the main uvicorn loop.

        If needs_orchestrator=True, a fresh AgentOrchestrator is created
        in the thread and passed as the first argument to coro_func.
        """
        def _thread_target():
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            try:
                # Crear cliente Mongo atado a ESTE loop.
                # Sin esto, el worker usa el cliente del loop principal y
                # todas las ops Mongo fallan con "attached to a different loop".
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
                logger.error(f"[BG:{name}] Worker crashed: {e}", exc_info=True)
            finally:
                pending = asyncio.all_tasks(loop)
                for task in pending:
                    task.cancel()
                if pending:
                    loop.run_until_complete(
                        asyncio.gather(*pending, return_exceptions=True)
                    )
                try:
                    from db import close_db as _close_db
                    loop.run_until_complete(_close_db())
                except Exception:
                    pass
                loop.close()

        thread = threading.Thread(
            target=_thread_target,
            name=f"paloma-{name}",
            daemon=True,
        )
        thread.start()
        self._workers[name] = {"thread": thread}
        logger.info(f"[BG] Worker '{name}' started in thread {thread.name}")

    async def shutdown(self) -> None:
        """Signal all workers to stop. Daemon threads die with the process."""
        for name, info in self._workers.items():
            thread = info["thread"]
            if thread.is_alive():
                logger.info(f"[BG] Worker '{name}' stopping (daemon thread)")
        self._workers.clear()

    def get_status(self) -> dict[str, bool]:
        """Returns which workers are alive."""
        return {
            name: info["thread"].is_alive()
            for name, info in self._workers.items()
        }
