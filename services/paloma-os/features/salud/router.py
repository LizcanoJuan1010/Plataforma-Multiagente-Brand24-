"""
Salud 360 - Router FastAPI con todos los endpoints del modulo de salud.
Incluye los endpoints legacy de health_router.py como superset.
"""
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from typing import Optional

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .schemas import (
    PacienteCreate, PacienteUpdate, EstadoPatch,
    ContactoCreate, ContactoUpdate,
    AseguramientoCreate,
    CondicionCreate, CondicionUpdate,
    MedicamentoCreate, MedicamentoUpdate,
    AntecedenteCreate,
    ConsentimientoCreate,
    AdjuntoCreate,
)
from .enums import CATALOGOS
from .service import (
    PacienteService,
    SubentityService,
    AseguramientoService,
    AuditoriaService,
    _now_iso,
)


from .alergias.router import router as alergias_router
from .rag.router import router as rag_router
from .examenes.router import router as examenes_router
from .examenes.router import patient_router as examenes_patient_router
from .examenes.router import citas_router as examenes_citas_router
from .wearables.router import (
    router as wearables_router,
    groups_router as wearables_groups_router,
    alerts_router as wearables_alerts_router,
)

router = APIRouter()
router.include_router(alergias_router)
router.include_router(rag_router)
router.include_router(examenes_router)
router.include_router(examenes_patient_router)
router.include_router(examenes_citas_router)
router.include_router(wearables_router)
router.include_router(wearables_groups_router)
router.include_router(wearables_alerts_router)


# ---------------------------------------------------------------------------
# Helper: verificar conexion a DB
# ---------------------------------------------------------------------------

def _check_db():
    """Retorna db o lanza 503."""
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail="No database connection")
    return db


# ===========================================================================
# PACIENTES - CRUD
# ===========================================================================

@router.get("/pacientes", tags=["Pacientes"], summary="Listar pacientes")
async def list_pacientes(
    search: Optional[str] = Query(None, description="Buscar por nombre o documento"),
    estado: Optional[str] = Query(None, description="Filtrar por estado"),
    page: int = Query(1, ge=1, description="Pagina"),
    limit: int = Query(20, ge=1, le=100, description="Resultados por pagina"),
):
    """Lista pacientes con busqueda, filtros y paginacion."""
    _check_db()
    try:
        result = await PacienteService.list_patients(
            search=search, estado=estado, page=page, limit=limit,
        )
        return JSONResponse(content=result)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes", tags=["Pacientes"], summary="Crear paciente", status_code=201)
async def create_paciente(data: PacienteCreate):
    """Crea un nuevo paciente con datos minimos (Paso 1)."""
    _check_db()
    try:
        result = await PacienteService.create_patient(
            data=data.model_dump(),
            creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get("/pacientes/duplicados", tags=["Pacientes"], summary="Verificar duplicados")
async def check_duplicados(
    tipo_documento: str = Query(..., description="Tipo de documento"),
    numero_documento: str = Query(..., description="Numero de documento"),
    nombre: Optional[str] = Query(None, description="Nombre para busqueda aproximada"),
):
    """Busca posibles pacientes duplicados."""
    _check_db()
    try:
        results = await PacienteService.check_duplicates(
            tipo_documento=tipo_documento,
            numero_documento=numero_documento,
            nombre=nombre,
        )
        return JSONResponse(content=results)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.get("/pacientes/{paciente_id}", tags=["Pacientes"], summary="Obtener paciente")
async def get_paciente(paciente_id: str):
    """Obtiene el perfil completo de un paciente con campos computados."""
    _check_db()
    try:
        result = await PacienteService.get_patient(paciente_id)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not result:
        raise HTTPException(status_code=404, detail="Paciente no encontrado")
    return JSONResponse(content=result)


@router.put("/pacientes/{paciente_id}", tags=["Pacientes"], summary="Actualizar paciente")
@router.patch("/pacientes/{paciente_id}", tags=["Pacientes"], summary="Actualizar paciente (PATCH)")
async def update_paciente(paciente_id: str, data: PacienteUpdate):
    """Actualiza datos base de un paciente. Acepta PUT y PATCH."""
    _check_db()
    try:
        result = await PacienteService.update_patient(
            patient_id=paciente_id,
            data=data.model_dump(exclude_none=True),
            actualizado_por="api_user",
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not result:
        raise HTTPException(status_code=404, detail="Paciente no encontrado")
    return JSONResponse(content=result)


@router.patch("/pacientes/{paciente_id}/estado", tags=["Pacientes"], summary="Cambiar estado")
async def patch_estado(paciente_id: str, body: EstadoPatch):
    """Cambia el estado de un paciente (verificado, inactivo, etc.)."""
    db = _check_db()
    from bson import ObjectId
    try:
        doc = await db["salud_pacientes"].find_one({
            "_id": ObjectId(paciente_id),
            "eliminado": {"$ne": True},
        })
    except Exception:
        raise HTTPException(status_code=400, detail="ID invalido")

    if not doc:
        raise HTTPException(status_code=404, detail="Paciente no encontrado")

    old_estado = doc.get("estado", "borrador")
    new_estado = body.estado.value

    await db["salud_pacientes"].update_one(
        {"_id": ObjectId(paciente_id)},
        {"$set": {"estado": new_estado, "actualizado_en": _now_iso()}},
    )

    await AuditoriaService.log_action(
        paciente_id=paciente_id,
        accion="cambio_estado",
        entidad="paciente",
        entidad_id=paciente_id,
        campo="estado",
        valor_anterior=old_estado,
        valor_nuevo=new_estado,
        descripcion=f"Estado cambiado de '{old_estado}' a '{new_estado}'",
        realizado_por="api_user",
    )

    return JSONResponse(content={"id": paciente_id, "estado": new_estado})


# ===========================================================================
# CONTACTOS
# ===========================================================================

@router.get("/pacientes/{paciente_id}/contactos", tags=["Contactos"])
async def list_contactos(paciente_id: str):
    """Lista contactos de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items("salud_contactos", paciente_id)
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/contactos", tags=["Contactos"], status_code=201)
async def create_contacto(paciente_id: str, data: ContactoCreate):
    """Agrega un contacto a un paciente."""
    _check_db()
    try:
        result = await SubentityService.add_item(
            "salud_contactos", paciente_id, data.model_dump(), creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.put("/pacientes/{paciente_id}/contactos/{contacto_id}", tags=["Contactos"])
async def update_contacto(paciente_id: str, contacto_id: str, data: ContactoUpdate):
    """Actualiza un contacto."""
    _check_db()
    try:
        result = await SubentityService.update_item(
            "salud_contactos", contacto_id, data.model_dump(exclude_none=True),
            actualizado_por="api_user", paciente_id=paciente_id,
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not result:
        raise HTTPException(status_code=404, detail="Contacto no encontrado")
    return JSONResponse(content=result)


@router.delete("/pacientes/{paciente_id}/contactos/{contacto_id}", tags=["Contactos"])
async def delete_contacto(paciente_id: str, contacto_id: str):
    """Elimina (soft) un contacto."""
    _check_db()
    try:
        deleted = await SubentityService.delete_item(
            "salud_contactos", contacto_id, paciente_id=paciente_id, eliminado_por="api_user",
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not deleted:
        raise HTTPException(status_code=404, detail="Contacto no encontrado")
    return JSONResponse(content={"deleted": True})


# ===========================================================================
# ASEGURAMIENTOS
# ===========================================================================

@router.get("/pacientes/{paciente_id}/aseguramientos", tags=["Aseguramientos"])
async def list_aseguramientos(paciente_id: str):
    """Lista historial de aseguramientos de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items("salud_aseguramientos", paciente_id)
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/aseguramientos", tags=["Aseguramientos"], status_code=201)
async def create_aseguramiento(paciente_id: str, data: AseguramientoCreate):
    """Agrega un aseguramiento (cierra el vigente anterior automaticamente)."""
    _check_db()
    try:
        result = await AseguramientoService.add_aseguramiento(
            paciente_id, data.model_dump(), creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


# ===========================================================================
# ALERGIAS — Endpoints manejados por alergias/router.py (sub-router avanzado)
# ===========================================================================
    return JSONResponse(content={"deleted": True})


# ===========================================================================
# CONDICIONES
# ===========================================================================

@router.get("/pacientes/{paciente_id}/condiciones", tags=["Condiciones"])
async def list_condiciones(paciente_id: str):
    """Lista condiciones de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items("salud_condiciones", paciente_id)
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/condiciones", tags=["Condiciones"], status_code=201)
async def create_condicion(paciente_id: str, data: CondicionCreate):
    """Registra una condicion medica."""
    _check_db()
    try:
        result = await SubentityService.add_item(
            "salud_condiciones", paciente_id, data.model_dump(), creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.put("/pacientes/{paciente_id}/condiciones/{condicion_id}", tags=["Condiciones"])
async def update_condicion(paciente_id: str, condicion_id: str, data: CondicionUpdate):
    """Actualiza una condicion medica."""
    _check_db()
    try:
        result = await SubentityService.update_item(
            "salud_condiciones", condicion_id, data.model_dump(exclude_none=True),
            actualizado_por="api_user", paciente_id=paciente_id,
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not result:
        raise HTTPException(status_code=404, detail="Condicion no encontrada")
    return JSONResponse(content=result)


# ===========================================================================
# MEDICAMENTOS
# ===========================================================================

@router.get("/pacientes/{paciente_id}/medicamentos", tags=["Medicamentos"])
async def list_medicamentos(paciente_id: str):
    """Lista medicamentos de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items("salud_medicamentos", paciente_id)
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/medicamentos", tags=["Medicamentos"], status_code=201)
async def create_medicamento(paciente_id: str, data: MedicamentoCreate):
    """Registra un medicamento."""
    _check_db()
    try:
        result = await SubentityService.add_item(
            "salud_medicamentos", paciente_id, data.model_dump(), creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.put("/pacientes/{paciente_id}/medicamentos/{medicamento_id}", tags=["Medicamentos"])
async def update_medicamento(paciente_id: str, medicamento_id: str, data: MedicamentoUpdate):
    """Actualiza un medicamento."""
    _check_db()
    try:
        result = await SubentityService.update_item(
            "salud_medicamentos", medicamento_id, data.model_dump(exclude_none=True),
            actualizado_por="api_user", paciente_id=paciente_id,
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not result:
        raise HTTPException(status_code=404, detail="Medicamento no encontrado")
    return JSONResponse(content=result)


# ===========================================================================
# ANTECEDENTES
# ===========================================================================

@router.get("/pacientes/{paciente_id}/antecedentes", tags=["Antecedentes"])
async def list_antecedentes(paciente_id: str):
    """Lista antecedentes de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items("salud_antecedentes", paciente_id)
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/antecedentes", tags=["Antecedentes"], status_code=201)
async def create_antecedente(paciente_id: str, data: AntecedenteCreate):
    """Registra un antecedente."""
    _check_db()
    try:
        result = await SubentityService.add_item(
            "salud_antecedentes", paciente_id, data.model_dump(), creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


# ===========================================================================
# CONSENTIMIENTOS
# ===========================================================================

@router.get("/pacientes/{paciente_id}/consentimientos", tags=["Consentimientos"])
async def list_consentimientos(paciente_id: str):
    """Lista consentimientos de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items(
            "salud_consentimientos", paciente_id,
            filters={"revocado": {"$ne": True}},
        )
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/consentimientos", tags=["Consentimientos"], status_code=201)
async def create_consentimiento(paciente_id: str, data: ConsentimientoCreate):
    """Registra un consentimiento."""
    _check_db()
    try:
        doc_data = data.model_dump()
        doc_data["revocado"] = False
        result = await SubentityService.add_item(
            "salud_consentimientos", paciente_id, doc_data, creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.patch(
    "/pacientes/{paciente_id}/consentimientos/{consentimiento_id}/revocar",
    tags=["Consentimientos"],
)
async def revocar_consentimiento(paciente_id: str, consentimiento_id: str):
    """Revoca un consentimiento previamente otorgado."""
    db = _check_db()
    from bson import ObjectId as _OID
    try:
        doc = await db["salud_consentimientos"].find_one({
            "_id": _OID(consentimiento_id),
            "paciente_id": paciente_id,
        })
    except Exception:
        raise HTTPException(status_code=400, detail="ID invalido")

    if not doc:
        raise HTTPException(status_code=404, detail="Consentimiento no encontrado")

    if doc.get("revocado"):
        raise HTTPException(status_code=400, detail="El consentimiento ya fue revocado")

    now = _now_iso()
    await db["salud_consentimientos"].update_one(
        {"_id": _OID(consentimiento_id)},
        {"$set": {"revocado": True, "fecha_revocacion": now, "actualizado_en": now}},
    )

    await AuditoriaService.log_action(
        paciente_id=paciente_id,
        accion="revocar",
        entidad="consentimiento",
        entidad_id=consentimiento_id,
        descripcion=f"Consentimiento '{doc.get('tipo_consentimiento', '')}' revocado",
        realizado_por="api_user",
    )

    return JSONResponse(content={"id": consentimiento_id, "revocado": True})


# ===========================================================================
# ADJUNTOS
# ===========================================================================

@router.get("/pacientes/{paciente_id}/adjuntos", tags=["Adjuntos"])
async def list_adjuntos(paciente_id: str):
    """Lista adjuntos de un paciente."""
    _check_db()
    try:
        items = await SubentityService.list_items("salud_adjuntos", paciente_id)
        return JSONResponse(content=items)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.post("/pacientes/{paciente_id}/adjuntos", tags=["Adjuntos"], status_code=201)
async def create_adjunto(paciente_id: str, data: AdjuntoCreate):
    """Registra metadatos de un adjunto."""
    _check_db()
    try:
        result = await SubentityService.add_item(
            "salud_adjuntos", paciente_id, data.model_dump(), creado_por="api_user",
        )
        return JSONResponse(content=result, status_code=201)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@router.delete("/pacientes/{paciente_id}/adjuntos/{adjunto_id}", tags=["Adjuntos"])
async def delete_adjunto(paciente_id: str, adjunto_id: str):
    """Elimina (soft) un adjunto."""
    _check_db()
    try:
        deleted = await SubentityService.delete_item(
            "salud_adjuntos", adjunto_id, paciente_id=paciente_id, eliminado_por="api_user",
        )
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    if not deleted:
        raise HTTPException(status_code=404, detail="Adjunto no encontrado")
    return JSONResponse(content={"deleted": True})


# ===========================================================================
# AUDITORIA & TIMELINE
# ===========================================================================

@router.get("/pacientes/{paciente_id}/auditoria", tags=["Auditoria"])
async def get_auditoria(
    paciente_id: str,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """Obtiene el log de auditoria de un paciente."""
    _check_db()
    try:
        items = await AuditoriaService.get_audit_log(paciente_id, limit=limit, offset=offset)
        return JSONResponse(content=items)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/pacientes/{paciente_id}/timeline", tags=["Timeline"])
async def get_timeline(
    paciente_id: str,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
):
    """Obtiene la linea de tiempo del paciente."""
    _check_db()
    try:
        items = await PacienteService.get_timeline(paciente_id, limit=limit, offset=offset)
        return JSONResponse(content=items)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ===========================================================================
# PESO – Registro rapido y historial
# ===========================================================================

@router.post("/pacientes/{paciente_id}/peso", tags=["Pacientes"], summary="Registrar peso")
async def registrar_peso(paciente_id: str, request: Request):
    """
    Registra una medicion de peso (y opcionalmente estatura).
    Body: { peso_kg: float, estatura_cm?: float }
    Actualiza el paciente y guarda auditoria.
    """
    _check_db()
    body = await request.json()
    peso_kg = body.get("peso_kg")
    if peso_kg is None:
        raise HTTPException(status_code=422, detail="peso_kg es requerido")
    update = {"peso_kg": float(peso_kg)}
    if body.get("estatura_cm"):
        update["estatura_cm"] = float(body["estatura_cm"])
    try:
        result = await PacienteService.update_patient(
            patient_id=paciente_id,
            data=update,
            actualizado_por="api_user",
        )
        return JSONResponse(content=result)
    except RuntimeError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/pacientes/{paciente_id}/peso/historial", tags=["Pacientes"], summary="Historial de peso")
async def historial_peso(paciente_id: str, limit: int = Query(20, ge=1, le=100)):
    """
    Retorna el historial de cambios de peso del paciente
    consultando la tabla de auditoria.
    """
    db = _check_db()
    try:
        cursor = db["salud_auditoria"].find(
            {"paciente_id": paciente_id, "campo": "peso_kg"},
            {"_id": 0, "valor_anterior": 1, "valor_nuevo": 1, "fecha": 1, "realizado_por": 1},
        ).sort("fecha", -1).limit(limit)
        items = await cursor.to_list(length=limit)
        return JSONResponse(content=items)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ===========================================================================
# CATALOGOS
# ===========================================================================

@router.get("/catalogos/{tipo}", tags=["Catalogos"])
async def get_catalogo(tipo: str):
    """
    Retorna datos de catalogo por tipo.
    Tipos disponibles: tipos_documento, eps, departamentos, parentescos, etnias,
    sexos, generos, regimenes, severidades_alergia, vias_administracion,
    tipos_contacto, tipos_antecedente, tipos_adjunto, tipos_consentimiento,
    grupos_sanguineos, zonas, estados_paciente, origenes_dato.
    """
    if tipo not in CATALOGOS:
        raise HTTPException(
            status_code=404,
            detail=f"Catalogo '{tipo}' no encontrado. Disponibles: {list(CATALOGOS.keys())}",
        )
    return JSONResponse(content=CATALOGOS[tipo])


# ===========================================================================
# LEGACY ENDPOINTS (compatibilidad con health_router.py)
# Estos endpoints mantienen la API existente funcionando.
# ===========================================================================

from pydantic import BaseModel as _BM
from typing import Optional as _Opt
from datetime import datetime as _dt, timezone as _tz


class _PatientCreate(_BM):
    user_id: str
    nombre: str
    edad: int
    sexo: str
    peso: float
    estatura: float
    grupo_sanguineo: str
    alergias: str
    condiciones: str
    medicamentos: str
    eps: str
    estilo_vida: str
    historial: str


class _AppointmentCreate(_BM):
    patient_id: str
    title: str
    date: str
    specialty: str
    status: str = "pending"


class _ExamCreate(_BM):
    patient_id: str
    title: str
    date: str
    result_summary: str
    document_url: _Opt[str] = None


class _PrescriptionCreate(_BM):
    patient_id: str
    medication: str
    dosage: str
    frequency: str
    active: bool = True


@router.get("/patients", tags=["Legacy"], summary="[Legacy] List patients")
async def legacy_list_patients():
    """Legacy endpoint: lista pacientes del modulo anterior."""
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No database connection"}, status_code=503)
    patients = await db["health_patients"].find().to_list(50)
    for p in patients:
        p["_id"] = str(p["_id"])
    return JSONResponse(content=patients)


@router.post("/patients", tags=["Legacy"], summary="[Legacy] Create patient")
async def legacy_create_patient(data: _PatientCreate):
    """Legacy endpoint: crea paciente en coleccion anterior."""
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No database connection"}, status_code=503)
    doc = data.model_dump()
    doc["created_at"] = _dt.now(_tz.utc).isoformat()
    await db["health_patients"].update_one(
        {"user_id": doc["user_id"]}, {"$set": doc}, upsert=True,
    )
    return JSONResponse(content={"status": "ok", "user_id": doc["user_id"]})


@router.get("/appointments", tags=["Legacy"], summary="[Legacy] List appointments")
async def legacy_list_appointments(patient_id: _Opt[str] = None):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    query = {"patient_id": patient_id} if patient_id else {}
    items = await db["health_appointments"].find(query).sort("date", 1).to_list(100)
    for item in items:
        item["_id"] = str(item["_id"])
    return JSONResponse(content=items)


@router.post("/appointments", tags=["Legacy"], summary="[Legacy] Create appointment")
async def legacy_create_appointment(data: _AppointmentCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    doc = data.model_dump()
    doc["created_at"] = _dt.now(_tz.utc).isoformat()
    await db["health_appointments"].insert_one(doc)
    doc["_id"] = str(doc["_id"])
    return JSONResponse(content=doc)


@router.get("/exams", tags=["Legacy"], summary="[Legacy] List exams")
async def legacy_list_exams(patient_id: _Opt[str] = None):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    query = {"patient_id": patient_id} if patient_id else {}
    items = await db["health_exams"].find(query).sort("date", -1).to_list(100)
    for item in items:
        item["_id"] = str(item["_id"])
    return JSONResponse(content=items)


@router.post("/exams", tags=["Legacy"], summary="[Legacy] Create exam")
async def legacy_create_exam(data: _ExamCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    doc = data.model_dump()
    doc["created_at"] = _dt.now(_tz.utc).isoformat()
    await db["health_exams"].insert_one(doc)
    doc["_id"] = str(doc["_id"])
    return JSONResponse(content=doc)


@router.post("/ingest", tags=["Legacy"], summary="[Legacy] Ingest document")
async def legacy_ingest(request: Request):
    """Legacy endpoint: ingesta de informacion clinica."""
    data = await request.json()
    return JSONResponse(content={"status": "ingested", "processed": True, "data": data})


@router.get("/medications", tags=["Legacy"], summary="[Legacy] List medications")
async def legacy_list_medications(patient_id: _Opt[str] = None):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    query = {"patient_id": patient_id} if patient_id else {}
    items = await db["health_prescriptions"].find(query).sort("active", -1).to_list(100)
    for item in items:
        item["_id"] = str(item["_id"])
    return JSONResponse(content=items)


@router.post("/medications", tags=["Legacy"], summary="[Legacy] Create medication")
async def legacy_create_medication(data: _PrescriptionCreate):
    db = get_db()
    if db is None:
        return JSONResponse({"error": "No db"}, status_code=503)
    doc = data.model_dump()
    doc["created_at"] = _dt.now(_tz.utc).isoformat()
    await db["health_prescriptions"].insert_one(doc)
    doc["_id"] = str(doc["_id"])
    return JSONResponse(content=doc)
