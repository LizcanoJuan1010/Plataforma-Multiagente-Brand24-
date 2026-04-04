"""
Alergias - Router FastAPI con todos los endpoints del subsistema de alergias.
"""
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from typing import Optional

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .schemas import (
    PatientAllergyCreate,
    PatientAllergyUpdate,
    EstadoPatchBody,
    DetectionRequest,
)
from .service import AllergyService, CatalogService, DetectionEngine


router = APIRouter()


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _check_db():
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail="No database connection")
    return db


# ===========================================================================
# CATALOG ENDPOINTS
# ===========================================================================

@router.get(
    "/alergias/catalogo/tipos",
    tags=["Alergias - Catalogo"],
    summary="Tipos de alergia",
)
async def list_allergy_types():
    """Retorna los tipos de alergia disponibles."""
    _check_db()
    try:
        data = await CatalogService.get_allergy_types()
        return JSONResponse(content={"items": data, "total": len(data)})
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get(
    "/alergias/catalogo/sustancias",
    tags=["Alergias - Catalogo"],
    summary="Buscar sustancias (autocompletado)",
)
async def search_substances(
    q: Optional[str] = Query(None, description="Texto de busqueda"),
    tipo: Optional[str] = Query(None, description="Filtrar por tipo de alergia"),
    limit: int = Query(20, ge=1, le=100),
):
    """Busca sustancias del catalogo por nombre, nombre cientifico o alias."""
    _check_db()
    try:
        data = await CatalogService.search_substances(query=q or "", tipo=tipo, limit=limit)
        return JSONResponse(content={"items": data, "total": len(data)})
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get(
    "/alergias/catalogo/sustancias/{sustancia_codigo}",
    tags=["Alergias - Catalogo"],
    summary="Detalle de sustancia con aliases y componentes",
)
async def get_substance_detail(sustancia_codigo: str):
    """Retorna detalle completo de una sustancia incluyendo aliases, componentes y reactividad cruzada."""
    _check_db()
    try:
        data = await CatalogService.get_substance_detail(sustancia_codigo)
        if data is None:
            raise HTTPException(status_code=404, detail="Sustancia no encontrada")
        return JSONResponse(content=data)
    except HTTPException:
        raise
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get(
    "/alergias/catalogo/reacciones",
    tags=["Alergias - Catalogo"],
    summary="Tipos de reaccion alergica",
)
async def list_reaction_types():
    """Retorna los tipos de reaccion alergica disponibles."""
    _check_db()
    try:
        data = await CatalogService.get_reaction_types()
        return JSONResponse(content={"items": data, "total": len(data)})
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post(
    "/alergias/catalogo/seed",
    tags=["Alergias - Catalogo"],
    summary="Seed del catalogo de alergenos (idempotente)",
)
async def seed_catalog():
    """Puebla las colecciones del catalogo de alergenos. Idempotente: no inserta si ya hay datos."""
    _check_db()
    try:
        counts = await CatalogService.seed_catalog()
        total = sum(counts.values())
        if total == 0:
            return JSONResponse(content={
                "message": "Catalogo ya existente, no se insertaron registros",
                "counts": counts,
            })
        return JSONResponse(content={
            "message": f"Catalogo sembrado exitosamente ({total} registros)",
            "counts": counts,
        }, status_code=201)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


# ===========================================================================
# PATIENT ALLERGY ENDPOINTS
# ===========================================================================

@router.get(
    "/pacientes/{paciente_id}/alergias",
    tags=["Alergias - Paciente"],
    summary="Listar alergias de un paciente",
)
async def list_patient_allergies(
    paciente_id: str,
    estado: Optional[str] = Query(None, description="Filtrar por estado"),
    include_inactive: bool = Query(False, description="Incluir inactivas"),
):
    """Lista las alergias registradas para un paciente."""
    _check_db()
    try:
        data = await AllergyService.list_patient_allergies(
            paciente_id=paciente_id,
            estado=estado,
            include_inactive=include_inactive,
        )
        return JSONResponse(content={"items": data, "total": len(data)})
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post(
    "/pacientes/{paciente_id}/alergias",
    tags=["Alergias - Paciente"],
    summary="Registrar alergia de paciente",
    status_code=201,
)
async def create_patient_allergy(paciente_id: str, data: PatientAllergyCreate):
    """Registra una nueva alergia para un paciente."""
    _check_db()
    try:
        result = await AllergyService.create_patient_allergy(
            paciente_id=paciente_id,
            data=data.model_dump(),
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get(
    "/pacientes/{paciente_id}/alergias/alertas",
    tags=["Alergias - Paciente"],
    summary="Alertas activas de alergia",
)
async def get_allergy_alerts(paciente_id: str):
    """Retorna alertas activas de alergia (severas, anafilaxia, epipen)."""
    _check_db()
    try:
        data = await AllergyService.get_active_alerts(paciente_id)
        return JSONResponse(content={"items": data, "total": len(data)})
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get(
    "/pacientes/{paciente_id}/alergias/resumen",
    tags=["Alergias - Paciente"],
    summary="Resumen clinico de alergias",
)
async def get_allergy_summary(paciente_id: str):
    """Resumen clinico completo de las alergias del paciente."""
    _check_db()
    try:
        data = await AllergyService.get_clinical_summary(paciente_id)
        return JSONResponse(content=data)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get(
    "/pacientes/{paciente_id}/alergias/{allergy_id}",
    tags=["Alergias - Paciente"],
    summary="Detalle de alergia de paciente",
)
async def get_patient_allergy(paciente_id: str, allergy_id: str):
    """Retorna el detalle de una alergia especifica del paciente."""
    _check_db()
    try:
        data = await AllergyService.get_patient_allergy(paciente_id, allergy_id)
        if data is None:
            raise HTTPException(status_code=404, detail="Alergia no encontrada")
        return JSONResponse(content=data)
    except HTTPException:
        raise
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.put(
    "/pacientes/{paciente_id}/alergias/{allergy_id}",
    tags=["Alergias - Paciente"],
    summary="Actualizar alergia de paciente",
)
async def update_patient_allergy(paciente_id: str, allergy_id: str, data: PatientAllergyUpdate):
    """Actualiza los datos de una alergia registrada."""
    _check_db()
    try:
        result = await AllergyService.update_patient_allergy(
            paciente_id=paciente_id,
            allergy_id=allergy_id,
            data=data.model_dump(exclude_none=True),
        )
        if result is None:
            raise HTTPException(status_code=404, detail="Alergia no encontrada")
        return JSONResponse(content=result)
    except HTTPException:
        raise
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.patch(
    "/pacientes/{paciente_id}/alergias/{allergy_id}/estado",
    tags=["Alergias - Paciente"],
    summary="Cambiar estado de alergia",
)
async def patch_allergy_state(paciente_id: str, allergy_id: str, data: EstadoPatchBody):
    """Cambia el estado de una alergia (activa, inactiva, resuelta, descartada)."""
    _check_db()
    try:
        result = await AllergyService.patch_allergy_state(
            paciente_id=paciente_id,
            allergy_id=allergy_id,
            data=data.model_dump(),
        )
        if result is None:
            raise HTTPException(status_code=404, detail="Alergia no encontrada")
        return JSONResponse(content=result)
    except HTTPException:
        raise
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


# ===========================================================================
# DETECTION ENDPOINT
# ===========================================================================

@router.post(
    "/alergias/detectar",
    tags=["Alergias - Deteccion"],
    summary="Detectar conflictos de alergia",
)
async def detect_allergies(data: DetectionRequest):
    """Ejecuta el motor de deteccion de alergias contra el perfil del paciente."""
    _check_db()
    try:
        result = await DetectionEngine.detect(
            paciente_id=data.paciente_id,
            texto_entrada=data.texto_entrada,
            sustancia_codigos=data.sustancia_codigos,
        )
        return JSONResponse(content=result)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))
