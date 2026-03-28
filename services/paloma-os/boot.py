"""
PalomaOS - Boot rapido para Render/Cloud.
Abre el puerto inmediatamente con un health check minimo,
luego carga la app completa en un thread separado para no bloquear.
"""
import os
import sys
import time
import asyncio
import importlib
import traceback
from contextlib import asynccontextmanager

print("[BOOT] boot.py iniciando...", flush=True)

from fastapi import FastAPI
from fastapi.responses import JSONResponse
import uvicorn

_real_app = None
_boot_start = time.time()
_boot_error = None


def _import_app_sync():
    """Importa app.py de forma sincrona (corre en thread)."""
    print("[BOOT-THREAD] Importando modulo app (esto puede tardar)...", flush=True)
    start = time.time()
    mod = importlib.import_module("app")
    elapsed = round(time.time() - start, 1)
    print(f"[BOOT-THREAD] Import completado en {elapsed}s", flush=True)
    return mod


async def _load_real_app():
    """Carga la app real en un thread para no bloquear el event loop."""
    global _real_app, _boot_error
    # Dar tiempo a uvicorn para abrir el puerto
    await asyncio.sleep(0.5)
    try:
        print("[BOOT] Lanzando import en thread separado...", flush=True)
        loop = asyncio.get_event_loop()
        app_module = await loop.run_in_executor(None, _import_app_sync)
        _real_app = app_module.app
        print(f"[BOOT] App real cargada OK", flush=True)

        # Reemplazar rutas con la app real
        boot_app.routes.clear()
        boot_app.mount("", _real_app)
        print(f"[BOOT] App real montada. Sistema LISTO.", flush=True)

    except Exception as e:
        _boot_error = e
        print(f"[BOOT] FATAL cargando app: {e}", flush=True)
        traceback.print_exc()


@asynccontextmanager
async def lifespan(app: FastAPI):
    print(f"[BOOT] Puerto abierto, health check disponible.", flush=True)
    task = asyncio.create_task(_load_real_app())
    yield
    task.cancel()


boot_app = FastAPI(title="PalomaOS-Boot", lifespan=lifespan)


@boot_app.get("/health")
@boot_app.get("/api/health")
async def boot_health():
    elapsed = round(time.time() - _boot_start, 1)
    if _boot_error:
        return JSONResponse(
            {"status": "error", "error": str(_boot_error), "elapsed": elapsed},
            status_code=500,
        )
    if _real_app is None:
        return JSONResponse(
            {"status": "loading", "message": "PalomaOS cargando...", "elapsed": elapsed},
            status_code=200,
        )
    return {"status": "ok", "elapsed": elapsed}


@boot_app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
async def catch_all(path: str):
    if _real_app is None:
        elapsed = round(time.time() - _boot_start, 1)
        return JSONResponse(
            {"status": "loading", "message": f"PalomaOS aun cargando ({elapsed}s)..."},
            status_code=503,
        )
    return JSONResponse({"status": "error", "message": "Mount failed"}, status_code=500)


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    print(f"[BOOT] Arrancando en puerto {port}...", flush=True)
    uvicorn.run(boot_app, host="0.0.0.0", port=port, workers=1)
