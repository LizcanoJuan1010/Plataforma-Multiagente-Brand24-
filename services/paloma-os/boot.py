"""
PalomaOS - Fast boot for cloud deployment.
Opens port instantly with health check, loads real app in background,
then swaps ASGI handler once ready (including lifespan trigger).
"""
import os
import sys
import time
import asyncio
import importlib
import traceback
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn

print("[BOOT] boot.py iniciando...", flush=True)

_boot_start = time.time()
_state = "loading"
_error = None
_real_app = None
_real_lifespan_shutdown = None


# ---- Minimal boot app (health checks only) ----

@asynccontextmanager
async def boot_lifespan(app):
    print("[BOOT] Puerto abierto, health check listo.", flush=True)
    task = asyncio.create_task(_load_real_app())
    yield
    # On shutdown, also shutdown real app if loaded
    task.cancel()
    if _real_lifespan_shutdown:
        _real_lifespan_shutdown.set()
        await asyncio.sleep(1)  # give real app time to cleanup


boot_app = FastAPI(title="PalomaOS-Boot", lifespan=boot_lifespan)
boot_app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@boot_app.get("/health")
@boot_app.get("/api/health")
async def boot_health():
    elapsed = round(time.time() - _boot_start, 1)
    if _error:
        return JSONResponse(
            {"status": "error", "error": str(_error), "elapsed": elapsed},
            status_code=500,
        )
    if _state == "loading":
        return {"status": "loading", "elapsed": elapsed}
    return {"status": "ok", "elapsed": elapsed}


@boot_app.api_route(
    "/{path:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
)
async def catch_all(path: str):
    elapsed = round(time.time() - _boot_start, 1)
    return JSONResponse(
        {"status": "loading", "message": f"PalomaOS cargando ({elapsed}s)..."},
        status_code=503,
    )


# ---- ASGI-level app swapper ----

class SwappableASGI:
    """ASGI wrapper that can swap the underlying app at runtime."""

    def __init__(self, initial_app):
        self._app = initial_app

    async def __call__(self, scope, receive, send):
        # Lifespan is always handled by boot_app (uvicorn sends it once)
        if scope["type"] == "lifespan":
            await boot_app(scope, receive, send)
            return
        # HTTP/WebSocket requests go to current app
        await self._app(scope, receive, send)


swappable = SwappableASGI(boot_app)


# ---- Real app loader ----

async def _trigger_real_lifespan(asgi_app):
    """Manually trigger an ASGI app's lifespan startup."""
    global _real_lifespan_shutdown
    started = asyncio.Event()
    _real_lifespan_shutdown = asyncio.Event()
    startup_failed = False

    async def receive():
        if not started.is_set():
            return {"type": "lifespan.startup"}
        # Block here until shutdown is requested
        await _real_lifespan_shutdown.wait()
        return {"type": "lifespan.shutdown"}

    async def send(message):
        nonlocal startup_failed
        msg_type = message.get("type", "")
        if msg_type == "lifespan.startup.complete":
            started.set()
        elif msg_type == "lifespan.startup.failed":
            startup_failed = True
            started.set()

    scope = {"type": "lifespan", "asgi": {"version": "3.0", "spec_version": "2.3"}}
    task = asyncio.create_task(asgi_app(scope, receive, send))
    await started.wait()

    if startup_failed:
        raise RuntimeError("Real app lifespan startup failed")

    return task


def _import_app_sync():
    """Synchronous import of the real app module (runs in thread)."""
    return importlib.import_module("app")


async def _load_real_app():
    """Import real app in thread, trigger its lifespan, then swap."""
    global _state, _error, _real_app
    await asyncio.sleep(1)  # let uvicorn fully bind the port

    try:
        # Step 1: Import (heavy, in thread so we don't block event loop)
        print("[BOOT] Importando app en thread separado...", flush=True)
        t0 = time.time()
        loop = asyncio.get_event_loop()
        app_module = await loop.run_in_executor(None, _import_app_sync)
        real_app = app_module.app
        print(f"[BOOT] Import OK ({round(time.time()-t0,1)}s)", flush=True)

        # Step 2: Trigger real app's lifespan (connects DB, loads agents, etc)
        print("[BOOT] Ejecutando lifespan (MongoDB, agentes, workers)...", flush=True)
        t1 = time.time()
        await _trigger_real_lifespan(real_app)
        print(f"[BOOT] Lifespan OK ({round(time.time()-t1,1)}s)", flush=True)

        # Step 3: Swap! All HTTP requests now go to the real app
        _real_app = real_app
        swappable._app = real_app
        _state = "ready"

        total = round(time.time() - _boot_start, 1)
        print(f"[BOOT] === SISTEMA LISTO ({total}s) ===", flush=True)

    except Exception as e:
        _state = "error"
        _error = str(e)
        print(f"[BOOT] FATAL: {e}", flush=True)
        traceback.print_exc()


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    print(f"[BOOT] Arrancando en puerto {port}...", flush=True)
    uvicorn.run(swappable, host="0.0.0.0", port=port, workers=1)
