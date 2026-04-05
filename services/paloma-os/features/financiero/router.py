"""
Modulo Financiero - Router FastAPI.
Endpoints REST para CRUD de registros financieros, comprobantes y reportes.
"""
import os
import uuid
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, UploadFile, File
from fastapi.responses import JSONResponse

from .schemas import RegistroCreate, RegistroUpdate, EstadoPatch, SolicitudCompraCreate, SolicitudCompraUpdate, SolicitudEstadoPatch
from .service import FinancieroService, SolicitudCompraService
from .enums import CATALOGOS_FINANCIERO

logger = logging.getLogger("paloma.financiero")

router = APIRouter()

UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "uploads", "comprobantes")
os.makedirs(UPLOAD_DIR, exist_ok=True)


# ================================================================
#  CATALOGOS
# ================================================================

@router.get("/catalogos/{tipo}")
async def get_catalogo(tipo: str):
    data = CATALOGOS_FINANCIERO.get(tipo)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Catalogo '{tipo}' no encontrado")
    return data


# ================================================================
#  REGISTROS - CRUD
# ================================================================

@router.get("/registros")
async def list_registros(
    tipo: Optional[str] = None,
    categoria: Optional[str] = None,
    estado: Optional[str] = None,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    result = await FinancieroService.list_registros(
        tipo=tipo, categoria=categoria, estado=estado,
        fecha_desde=fecha_desde, fecha_hasta=fecha_hasta,
        search=search, page=page, limit=limit,
    )
    return JSONResponse(content=result)


@router.post("/registros", status_code=201)
async def create_registro(body: RegistroCreate, user: str = Query("sistema")):
    try:
        registro = await FinancieroService.create_registro(body.dict(), creado_por=user)
        return JSONResponse({"ok": True, "registro": registro}, status_code=201)
    except Exception as exc:
        logger.error("Error creando registro financiero: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/registros/{registro_id}")
async def get_registro(registro_id: str):
    registro = await FinancieroService.get_registro(registro_id)
    if not registro:
        raise HTTPException(status_code=404, detail="Registro no encontrado")
    return registro


@router.patch("/registros/{registro_id}")
async def update_registro(registro_id: str, body: RegistroUpdate):
    updates = body.dict(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")
    registro = await FinancieroService.update_registro(registro_id, updates)
    if not registro:
        raise HTTPException(status_code=404, detail="Registro no encontrado")
    return registro


@router.patch("/registros/{registro_id}/estado")
async def patch_estado(registro_id: str, body: EstadoPatch):
    registro = await FinancieroService.patch_estado(registro_id, body.estado.value)
    if not registro:
        raise HTTPException(status_code=404, detail="Registro no encontrado")
    return registro


@router.delete("/registros/{registro_id}")
async def delete_registro(registro_id: str):
    ok = await FinancieroService.delete_registro(registro_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Registro no encontrado")
    return {"ok": True}


# ================================================================
#  COMPROBANTE (foto/adjunto)
# ================================================================

@router.post("/registros/{registro_id}/comprobante")
async def upload_comprobante(registro_id: str, file: UploadFile = File(...)):
    # Validate registro exists
    registro = await FinancieroService.get_registro(registro_id)
    if not registro:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    # Save file
    ext = os.path.splitext(file.filename or "file.jpg")[1]
    filename = f"{registro_id}_{uuid.uuid4().hex[:8]}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)

    content = await file.read()
    with open(filepath, "wb") as f:
        f.write(content)

    url = f"/uploads/comprobantes/{filename}"
    updated = await FinancieroService.set_comprobante(registro_id, url)
    return {"ok": True, "comprobante_url": url, "registro": updated}


# ================================================================
#  REPORTES / ESTADISTICAS
# ================================================================

@router.get("/resumen")
async def get_resumen(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
):
    return await FinancieroService.get_resumen(fecha_desde, fecha_hasta)


@router.get("/gastos-por-categoria")
async def get_gastos_por_categoria(
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
):
    return await FinancieroService.get_gastos_por_categoria(fecha_desde, fecha_hasta)


@router.get("/movimientos-por-mes")
async def get_movimientos_por_mes(year: Optional[int] = None):
    return await FinancieroService.get_movimientos_por_mes(year)


# ================================================================
#  SOLICITUDES DE COMPRA / PLAN DE ADQUISICIONES
# ================================================================

@router.get("/solicitudes")
async def list_solicitudes(
    estado: Optional[str] = None,
    prioridad: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    result = await SolicitudCompraService.list_solicitudes(
        estado=estado, prioridad=prioridad, search=search, page=page, limit=limit,
    )
    return JSONResponse(content=result)


@router.post("/solicitudes", status_code=201)
async def create_solicitud(body: SolicitudCompraCreate, user: str = Query("sistema")):
    try:
        solicitud = await SolicitudCompraService.create(body.dict(), solicitado_por=user)
        return JSONResponse({"ok": True, "solicitud": solicitud}, status_code=201)
    except Exception as exc:
        logger.error("Error creando solicitud de compra: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/solicitudes/{solicitud_id}")
async def get_solicitud(solicitud_id: str):
    solicitud = await SolicitudCompraService.get(solicitud_id)
    if not solicitud:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return solicitud


@router.patch("/solicitudes/{solicitud_id}")
async def update_solicitud(solicitud_id: str, body: SolicitudCompraUpdate):
    updates = body.dict(exclude_none=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")
    solicitud = await SolicitudCompraService.update(solicitud_id, updates)
    if not solicitud:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return solicitud


@router.patch("/solicitudes/{solicitud_id}/estado")
async def patch_estado_solicitud(solicitud_id: str, body: SolicitudEstadoPatch):
    solicitud = await SolicitudCompraService.patch_estado(
        solicitud_id, body.estado, body.notas_aprobacion,
    )
    if not solicitud:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return solicitud


@router.delete("/solicitudes/{solicitud_id}")
async def delete_solicitud(solicitud_id: str):
    ok = await SolicitudCompraService.delete(solicitud_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Solicitud no encontrada")
    return {"ok": True}
