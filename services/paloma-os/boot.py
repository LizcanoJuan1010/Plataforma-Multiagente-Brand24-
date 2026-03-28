"""
PalomaOS - Boot rapido para Render/Cloud.
Abre el puerto inmediatamente con un health check minimo,
luego monta la app completa una vez que todos los imports terminan.
"""
import os
import sys
import time
import asyncio
import importlib
import traceback

print("[BOOT] boot.py iniciando...", flush=True)

from fastapi import FastAPI
from fastapi.responses import JSONResponse
import uvicorn

boot_app = FastAPI(title="PalomaOS-Boot")
_real_app = None
_boot_start = time.time()
_boot_error = None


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
            status_code=200,  # 200 para que Render no mate el servicio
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


async def _load_real_app():
    """Carga la app real en background."""
    global _real_app, _boot_error
    try:
        print("[BOOT] Cargando app.py en background...", flush=True)
        start = time.time()

        # Import the real app module
        print("[BOOT] Importando modulo app...", flush=True)
        app_module = importlib.import_module("app")
        _real_app = app_module.app
        elapsed = round(time.time() - start, 1)
        print(f"[BOOT] App real cargada en {elapsed}s", flush=True)

        # Mount real app - replace routes
        boot_app.routes.clear()
        boot_app.mount("", _real_app)
        print(f"[BOOT] App real montada. Sistema listo.", flush=True)

    except Exception as e:
        _boot_error = e
        print(f"[BOOT] FATAL cargando app: {e}", flush=True)
        traceback.print_exc()


@boot_app.on_event("startup")
async def startup():
    print(f"[BOOT] Puerto abierto, health check disponible.", flush=True)
    # Cargar la app real en background
    asyncio.create_task(_load_real_app())


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    print(f"[BOOT] Arrancando en puerto {port}...", flush=True)
    uvicorn.run(boot_app, host="0.0.0.0", port=port, workers=1)
