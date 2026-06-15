"""
Camera Vision / Video Wall - Router FastAPI.

Mientras no exista la GPU (CV_INFERENCE_URL vacio), el CRUD funciona normal y los
endpoints que dependen de inferencia (probe, snapshot) responden "no disponible"
con 200 + available=false (para que el frontend muestre un estado amable).
"""
import asyncio
import json
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse

from config import CV_INFERENCE_URL, CV_MEDIA_BASE
from core.sse import StreamingSSE

from .schemas import (
    CameraCreate, CameraUpdate, ProbeRequest, ZoneCreate,
    IngestBatch, WatchlistItemCreate,
)
from .service import (
    CameraService, ZoneService, EventService, WatchlistService, audit,
)
from . import providers
from .events import camera_event_subscribers, emit_camera_event

logger = logging.getLogger("paloma.camera.router")

router = APIRouter()


def _db_or_503():
    from db import get_db
    if get_db() is None:
        raise HTTPException(status_code=503, detail="Sin conexion a base de datos")


# ---------------------------------------------------------------------------
# Meta / estado
# ---------------------------------------------------------------------------

@router.get("/providers", tags=["VideoWall"], summary="Fabricantes soportados")
async def get_providers():
    return {"providers": providers.list_providers()}


@router.get("/status", tags=["VideoWall"], summary="Estado del modulo")
async def get_status():
    stats = await EventService.stats()
    return {
        **stats,
        "gpu_configured": bool(CV_INFERENCE_URL),
        "media_configured": bool(CV_MEDIA_BASE),
    }


# ---------------------------------------------------------------------------
# Camaras (CRUD)
# ---------------------------------------------------------------------------

@router.get("/cameras", tags=["VideoWall"], summary="Listar camaras")
async def list_cameras():
    return await CameraService.list()


@router.post("/cameras", tags=["VideoWall"], summary="Registrar camara")
async def create_camera(payload: CameraCreate, user_id: str = Query("sistema")):
    _db_or_503()
    cam = await CameraService.create(payload.model_dump(), created_by=user_id)
    if cam is None:
        raise HTTPException(status_code=500, detail="No se pudo crear la camara")
    await audit(user_id, "camera_create", {"camera_id": cam.get("id"), "name": cam.get("name")})
    return cam


@router.get("/cameras/{camera_id}", tags=["VideoWall"])
async def get_camera(camera_id: str):
    cam = await CameraService.get(camera_id)
    if cam is None:
        raise HTTPException(status_code=404, detail="Camara no encontrada")
    return cam


@router.patch("/cameras/{camera_id}", tags=["VideoWall"])
async def update_camera(camera_id: str, payload: CameraUpdate, user_id: str = Query("sistema")):
    cam = await CameraService.update(camera_id, payload.model_dump(exclude_unset=True))
    if cam is None:
        raise HTTPException(status_code=404, detail="Camara no encontrada")
    await audit(user_id, "camera_update", {"camera_id": camera_id})
    return cam


@router.delete("/cameras/{camera_id}", tags=["VideoWall"])
async def delete_camera(camera_id: str, user_id: str = Query("sistema")):
    ok = await CameraService.delete(camera_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Camara no encontrada")
    await audit(user_id, "camera_delete", {"camera_id": camera_id})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Probar conexion (ONVIF discover + snapshot) — requiere GPU/tunel
# ---------------------------------------------------------------------------

@router.post("/cameras/probe", tags=["VideoWall"], summary="Probar conexion a camara")
async def probe_camera(payload: ProbeRequest):
    # Preview de la URL RTSP (sin credenciales) para feedback inmediato.
    rtsp_preview = providers.build_rtsp_url(
        payload.provider, payload.host, payload.port, payload.channel,
        username="", password="", manual_path=payload.stream_path or "",
    )

    if not CV_INFERENCE_URL:
        return JSONResponse({
            "available": False,
            "rtsp_preview": rtsp_preview,
            "detail": "El servicio de vision (GPU) aun no esta configurado. "
                      "Podras probar la conexion y ver snapshots cuando la GPU este lista.",
        })

    # Con GPU: reenviar al cv-inference (que esta dentro del tunel y SI alcanza la camara).
    try:
        import httpx
        async with httpx.AsyncClient(timeout=20.0) as client:
            r = await client.post(f"{CV_INFERENCE_URL.rstrip('/')}/probe", json=payload.model_dump())
            r.raise_for_status()
            data = r.json()
            data.setdefault("available", True)
            data.setdefault("rtsp_preview", rtsp_preview)
            return data
    except Exception as e:
        logger.warning(f"[camera] probe via cv-inference fallo: {e}")
        return JSONResponse({
            "available": False,
            "rtsp_preview": rtsp_preview,
            "detail": f"No se pudo contactar el servicio de vision: {e}",
        }, status_code=502)


# ---------------------------------------------------------------------------
# Zonas / reglas
# ---------------------------------------------------------------------------

@router.get("/cameras/{camera_id}/zones", tags=["VideoWall"])
async def list_zones(camera_id: str):
    return await ZoneService.list_by_camera(camera_id)


@router.post("/cameras/{camera_id}/zones", tags=["VideoWall"])
async def create_zone(camera_id: str, payload: ZoneCreate):
    _db_or_503()
    zone = await ZoneService.create(camera_id, payload.model_dump())
    if zone is None:
        raise HTTPException(status_code=500, detail="No se pudo crear la zona")
    return zone


@router.delete("/zones/{zone_id}", tags=["VideoWall"])
async def delete_zone(zone_id: str):
    ok = await ZoneService.delete(zone_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Zona no encontrada")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Eventos
# ---------------------------------------------------------------------------

@router.get("/events", tags=["VideoWall"], summary="Histórico de eventos")
async def list_events(
    camera_id: Optional[str] = Query(None),
    since: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
):
    return await EventService.list(camera_id=camera_id, since=since, limit=limit)


@router.get("/events/stream", tags=["VideoWall"], summary="SSE de eventos en vivo")
async def events_stream(camera_id: Optional[str] = Query(None)):
    queue: asyncio.Queue = asyncio.Queue(maxsize=200)
    camera_event_subscribers.append(queue)

    async def generator():
        try:
            # Snapshot inicial: ultimos eventos
            initial = await EventService.list(camera_id=camera_id, limit=30)
            for ev in reversed(initial):
                yield {"event": "camera_event", "data": json.dumps(ev, default=str)}
            # Stream en vivo
            while True:
                data = await queue.get()
                # Filtrado opcional por camara (el payload trae camera_id)
                if camera_id:
                    try:
                        if json.loads(data).get("camera_id") != camera_id:
                            continue
                    except Exception:
                        pass
                yield {"event": "camera_event", "data": data}
        finally:
            try:
                camera_event_subscribers.remove(queue)
            except ValueError:
                pass

    return StreamingSSE(generator())


# ---------------------------------------------------------------------------
# Ingest (callback del cv-inference)
# ---------------------------------------------------------------------------

@router.post("/ingest", tags=["VideoWall"], summary="Callback de detecciones/eventos (GPU)")
async def ingest(batch: IngestBatch):
    """Recibe detecciones/eventos del servicio cv-inference, los persiste,
    los difunde por SSE y dispara alertas si son criticos."""
    persisted = 0
    for ev in batch.events:
        doc = ev.model_dump()
        # Solo persistimos 'event' (no cada deteccion suelta) para no inflar Mongo.
        if doc.get("kind") == "event":
            saved = await EventService.record(doc)
            persisted += 1
            emit_camera_event(saved)
            if doc.get("severity") in ("warn", "critical"):
                await _maybe_alert(saved)
            # marca la camara como online (heartbeat)
            if doc.get("camera_id"):
                await CameraService.set_status(doc["camera_id"], "online")
        else:
            # detecciones en vivo: solo difundir (overlay), no persistir
            emit_camera_event(doc)
    return {"ok": True, "persisted": persisted}


async def _maybe_alert(event: dict) -> None:
    """Best-effort: emite alerta a event_bus + intenta canales existentes.
    Nunca rompe el ingest."""
    try:
        import event_bus
        event_bus.emit("alert_created", {
            "source": "camera_vision",
            "title": event.get("label") or event.get("type") or "Evento de cámara",
            "severity": event.get("severity", "warn"),
            "camera_id": event.get("camera_id"),
        })
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Watchlist (Fase 2)
# ---------------------------------------------------------------------------

@router.get("/watchlist", tags=["VideoWall"])
async def list_watchlist():
    return await WatchlistService.list()


@router.post("/watchlist", tags=["VideoWall"])
async def create_watchlist(payload: WatchlistItemCreate, user_id: str = Query("sistema")):
    _db_or_503()
    item = await WatchlistService.create(payload.model_dump(), created_by=user_id)
    if item is None:
        raise HTTPException(status_code=500, detail="No se pudo crear el item")
    await audit(user_id, "watchlist_create", {"kind": payload.kind})
    return item


@router.delete("/watchlist/{item_id}", tags=["VideoWall"])
async def delete_watchlist(item_id: str, user_id: str = Query("sistema")):
    ok = await WatchlistService.delete(item_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Item no encontrado")
    await audit(user_id, "watchlist_delete", {"item_id": item_id})
    return {"ok": True}
