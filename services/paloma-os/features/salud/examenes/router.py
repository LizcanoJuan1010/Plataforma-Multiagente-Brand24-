"""
Examenes Medicos - Router FastAPI.
Prefijo esperado: /examenes (montado desde el router padre de salud)
"""
import io
from datetime import date
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse
from typing import Optional
from bson import ObjectId

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .schemas import ExamCreate, ExamUpdate, ExamResultCreate, ExamResultUpdate, EstadoPatch
from .service import CatalogService, ExamService, AlertEngine, PatientExamService, _now_iso, _serialize_doc
from .ai_service import ExamAIService
from config import MODEL_NAME

router = APIRouter(prefix="/examenes", tags=["Salud Examenes"])


# ===========================================================================
# Catalogs
# ===========================================================================

@router.post("/catalogo/seed", summary="Sembrar datos maestros de examenes (idempotente)")
async def seed_catalog():
    try:
        counts = await CatalogService.seed_catalog()
        return JSONResponse(content={"ok": True, "insertados": counts}, status_code=201)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al sembrar catalogo: {str(exc)}")


@router.get("/catalogo/categorias", summary="Listar categorias de examenes")
async def get_categories():
    items = await CatalogService.get_categories()
    return {"ok": True, "items": items, "total": len(items)}


@router.get("/catalogo/tipos", summary="Listar tipos de examenes")
async def get_types(categoria: Optional[str] = Query(None)):
    items = await CatalogService.get_types(categoria)
    return {"ok": True, "items": items, "total": len(items)}


@router.get("/catalogo/tipos/{codigo}", summary="Detalle de un tipo de examen")
async def get_type_detail(codigo: str):
    item = await CatalogService.get_type_detail(codigo)
    if not item:
        raise HTTPException(status_code=404, detail="Tipo de examen no encontrado")
    return {"ok": True, "tipo": item}


@router.get("/catalogo/parametros", summary="Buscar parametros de referencia")
async def search_parameters(
    q: Optional[str] = Query(None),
    categoria: Optional[str] = Query(None),
):
    items = await CatalogService.search_parameters(q, categoria)
    return {"ok": True, "items": items, "total": len(items)}


# ===========================================================================
# Exams CRUD
# ===========================================================================

@router.get("", summary="Listar examenes")
async def list_exams(
    paciente_id: Optional[str] = Query(None),
    categoria: Optional[str] = Query(None),
    estado: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    result = await ExamService.list_exams(paciente_id, categoria, estado, page, limit)
    return {"ok": True, **result}


@router.post("", summary="Crear examen medico")
async def create_exam(body: ExamCreate):
    try:
        exam = await ExamService.create_exam(body.model_dump(), creado_por=None)
        return JSONResponse(content={"ok": True, "examen": exam}, status_code=201)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/{exam_id}", summary="Obtener examen completo con resultados, archivos y alertas")
async def get_exam(exam_id: str):
    exam = await ExamService.get_exam(exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="Examen no encontrado")
    return {"ok": True, "examen": exam}


@router.put("/{exam_id}", summary="Actualizar examen")
async def update_exam(exam_id: str, body: ExamUpdate):
    exam = await ExamService.update_exam(exam_id, body.model_dump(exclude_unset=True))
    if not exam:
        raise HTTPException(status_code=404, detail="Examen no encontrado")
    return {"ok": True, "examen": exam}


@router.patch("/{exam_id}/estado", summary="Cambiar estado de un examen")
async def patch_estado(exam_id: str, body: EstadoPatch):
    valid_states = {"solicitado", "programado", "en_proceso", "completado", "cancelado"}
    if body.estado not in valid_states:
        raise HTTPException(status_code=400, detail=f"Estado invalido. Opciones: {valid_states}")
    exam = await ExamService.patch_estado(exam_id, body.estado, body.motivo)
    if not exam:
        raise HTTPException(status_code=404, detail="Examen no encontrado")
    return {"ok": True, "examen": exam}


@router.delete("/{exam_id}", summary="Eliminar examen (soft delete)")
async def delete_exam(exam_id: str):
    ok = await ExamService.delete_exam(exam_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Examen no encontrado")
    return {"ok": True, "mensaje": "Examen eliminado"}


# ===========================================================================
# Results
# ===========================================================================

@router.get("/{exam_id}/resultados", summary="Listar resultados de un examen")
async def list_results(exam_id: str):
    items = await ExamService.list_results(exam_id)
    return {"ok": True, "items": items, "total": len(items)}


@router.post("/{exam_id}/resultados", summary="Agregar resultado a un examen")
async def add_result(exam_id: str, body: ExamResultCreate):
    try:
        result = await ExamService.add_result(exam_id, body.model_dump())
        return JSONResponse(content={"ok": True, "resultado": result}, status_code=201)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.put("/{exam_id}/resultados/{result_id}", summary="Actualizar resultado")
async def update_result(exam_id: str, result_id: str, body: ExamResultUpdate):
    result = await ExamService.update_result(exam_id, result_id, body.model_dump(exclude_unset=True))
    if not result:
        raise HTTPException(status_code=404, detail="Resultado no encontrado")
    return {"ok": True, "resultado": result}


@router.post("/{exam_id}/resultados/validar", summary="Validar todos los resultados de un examen")
async def validate_results(exam_id: str, validado_por: str = Query(...)):
    count = await ExamService.validate_results(exam_id, validado_por)
    return {"ok": True, "validados": count}


# ===========================================================================
# Files
# ===========================================================================

@router.post("/{exam_id}/archivos/upload", summary="Subir archivo adjunto a un examen")
async def upload_file(
    exam_id: str,
    file: UploadFile = File(...),
    descripcion: str = Form(""),
):
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Sin conexion a MongoDB")

    # Verify exam exists
    from bson import ObjectId
    exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(exam_id), "eliminado": False})
    if not exam:
        raise HTTPException(status_code=404, detail="Examen no encontrado")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Archivo vacio")

    # Extract text from PDF if applicable
    texto_extraido = None
    content_type = file.content_type or "application/octet-stream"
    if content_type == "application/pdf" or (file.filename and file.filename.lower().endswith(".pdf")):
        try:
            import pdfplumber
            pdf = pdfplumber.open(io.BytesIO(file_bytes))
            pages_text = []
            for page in pdf.pages:
                text = page.extract_text()
                if text:
                    pages_text.append(text)
            pdf.close()
            texto_extraido = "\n\n".join(pages_text) if pages_text else None
        except Exception:
            texto_extraido = None

    import base64
    file_doc = {
        "examen_id": exam_id,
        "paciente_id": exam.get("paciente_id"),
        "nombre_archivo": file.filename or "archivo",
        "content_type": content_type,
        "tamano_bytes": len(file_bytes),
        "descripcion": descripcion,
        "texto_extraido": texto_extraido,
        "data_b64": base64.b64encode(file_bytes).decode("utf-8"),
        "creado_en": _now_iso(),
    }

    res = await db["salud_exam_files"].insert_one(file_doc)
    file_doc["_id"] = res.inserted_id
    # Don't return binary data in response
    out = _serialize_doc(file_doc)
    out.pop("data_b64", None)

    return JSONResponse(content={"ok": True, "archivo": out}, status_code=201)


@router.get("/archivos/{archivo_id}/descargar", summary="Descargar archivo original")
async def download_file(archivo_id: str):
    """Sirve el archivo original (PDF/imagen) almacenado en base64."""
    from fastapi.responses import Response
    import base64 as b64mod
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail="Sin conexion a MongoDB")
    try:
        doc = await db["salud_exam_files"].find_one({"_id": ObjectId(archivo_id)})
    except Exception:
        raise HTTPException(status_code=404, detail="Archivo no encontrado")
    if not doc:
        raise HTTPException(status_code=404, detail="Archivo no encontrado")
    data_b64 = doc.get("data_b64")
    if not data_b64:
        raise HTTPException(status_code=404, detail="El archivo original no esta almacenado. Solo se guardo el texto extraido.")
    file_bytes = b64mod.b64decode(data_b64)
    mime = doc.get("mime_type") or doc.get("content_type") or "application/octet-stream"
    filename = doc.get("nombre_archivo") or "archivo"
    return Response(
        content=file_bytes,
        media_type=mime,
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )


@router.get("/{exam_id}/archivos", summary="Listar archivos de un examen")
async def list_files(exam_id: str):
    db = get_db()
    if db is None:
        return {"ok": True, "items": [], "total": 0}
    cursor = db["salud_exam_files"].find(
        {"examen_id": exam_id},
        {"data_b64": 0},  # exclude binary
    ).sort("creado_en", 1)
    items = [_serialize_doc(f) async for f in cursor]
    return {"ok": True, "items": items, "total": len(items)}


# ===========================================================================
# Alerts
# ===========================================================================

@router.get("/{exam_id}/alertas", summary="Listar alertas de un examen")
async def get_exam_alerts(exam_id: str):
    items = await AlertEngine.get_exam_alerts(exam_id)
    return {"ok": True, "items": items, "total": len(items)}


# ===========================================================================
# AI Ingestion
# ===========================================================================

@router.post("/ingestar", summary="Ingestar examen desde documento (PDF/imagen) con IA")
async def ingest_exam(
    file: UploadFile = File(...),
    paciente_id: str = Form(...),
    titulo: str = Form(""),
    categoria: str = Form(""),
):
    """
    Flujo completo de ingestion inteligente:
    1. Recibe archivo (PDF/imagen)
    2. Extrae texto (OCR/pdfplumber)
    3. Envia a IA para clasificacion y extraccion
    4. Retorna datos estructurados para validacion humana

    NO crea el examen automaticamente - retorna los datos para que el frontend
    los muestre en un formulario de validacion y el usuario confirme.
    """
    from features.salud.rag.text_extractor import extract_text

    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail="No database connection")

    try:
        # 1. Read file
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="Archivo vacio")

        filename = file.filename or "unknown"
        content_type = file.content_type or "application/octet-stream"

        # 2. Extract text (extract_text is async)
        texto_extraido, metadata = await extract_text(file_bytes, filename, content_type)

        if not texto_extraido or not texto_extraido.strip():
            return JSONResponse(content={
                "ok": False,
                "error": "No se pudo extraer texto del documento. Intente con otro formato o ingrese los datos manualmente.",
                "texto_extraido": "",
                "ai_extraction": None,
            }, status_code=200)

        # 3. Get patient context for better AI analysis
        paciente_info = {}
        if paciente_id:
            paciente_doc = await db["salud_pacientes"].find_one({"_id": ObjectId(paciente_id)})
            if paciente_doc:
                fn = paciente_doc.get("fecha_nacimiento")
                edad = None
                if fn:
                    try:
                        if isinstance(fn, str):
                            born = date.fromisoformat(fn)
                        else:
                            born = fn
                        today = date.today()
                        edad = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
                    except Exception:
                        pass

                paciente_info["sexo_biologico"] = paciente_doc.get("sexo_biologico", "")
                paciente_info["edad"] = edad

                # Get conditions
                conds = await db["salud_condiciones"].find(
                    {"paciente_id": str(paciente_doc["_id"]), "eliminado": {"$ne": True}}
                ).to_list(20)
                paciente_info["condiciones"] = [
                    c.get("nombre_condicion", c.get("nombre", "")) for c in conds
                ]

                # Get medications
                meds = await db["salud_medicamentos"].find(
                    {"paciente_id": str(paciente_doc["_id"]), "eliminado": {"$ne": True}}
                ).to_list(20)
                paciente_info["medicamentos"] = [
                    m.get("nombre_medicamento", m.get("nombre", "")) for m in meds
                ]

                # Get allergies
                alergias = await db["salud_alergias"].find(
                    {"paciente_id": str(paciente_doc["_id"]), "eliminado": {"$ne": True}}
                ).to_list(20)
                paciente_info["alergias"] = [a.get("sustancia", "") for a in alergias]

        # 4. Process with AI
        ai_result = await ExamAIService.process_exam_document(
            texto_extraido=texto_extraido,
            paciente_info=paciente_info if paciente_info else None,
        )

        # 5. Try to match extracted parameters with our catalog
        matched_params = []
        for param in ai_result.get("parametros", []):
            codigo = param.get("codigo_sugerido", "")
            nombre = param.get("nombre", "")

            # Try exact match by codigo
            catalog_param = await db["salud_exam_parameter_catalog"].find_one({"codigo": codigo})

            # If not found, try by name (case-insensitive)
            if not catalog_param and nombre:
                catalog_param = await db["salud_exam_parameter_catalog"].find_one({
                    "nombre": {"$regex": f"^{nombre}$", "$options": "i"}
                })

            # If not found, try partial match
            if not catalog_param and nombre:
                catalog_param = await db["salud_exam_parameter_catalog"].find_one({
                    "$or": [
                        {"nombre": {"$regex": nombre, "$options": "i"}},
                        {"abreviatura": {"$regex": f"^{nombre}$", "$options": "i"}},
                    ]
                })

            param_enriched = dict(param)
            if catalog_param:
                param_enriched["catalogo_match"] = True
                param_enriched["catalogo_codigo"] = catalog_param["codigo"]
                param_enriched["catalogo_nombre"] = catalog_param["nombre"]
                param_enriched["catalogo_unidad"] = catalog_param.get("unidad_principal", "")
                # Use catalog ranges if AI didn't extract them
                if param_enriched.get("rango_min") is None:
                    sexo = paciente_info.get("sexo_biologico", "")
                    grupo = "mujer_adulta" if sexo == "femenino" else "hombre_adulto"
                    for rango in catalog_param.get("rangos_referencia", []):
                        if rango["grupo"] == grupo:
                            param_enriched["rango_min"] = rango.get("min")
                            param_enriched["rango_max"] = rango.get("max")
                            break
            else:
                param_enriched["catalogo_match"] = False

            matched_params.append(param_enriched)

        ai_result["parametros"] = matched_params

        # 6. Match exam type with catalog
        tipo_detectado = ai_result.get("tipo_examen_detectado", "")
        tipo_match = None
        if tipo_detectado:
            tipo_match = await db["salud_exam_types"].find_one({"codigo": tipo_detectado})
            if not tipo_match:
                tipo_match = await db["salud_exam_types"].find_one({
                    "nombre": {"$regex": tipo_detectado, "$options": "i"}
                })

        if tipo_match:
            ai_result["tipo_examen_match"] = {
                "codigo": tipo_match["codigo"],
                "nombre": tipo_match["nombre"],
                "categoria_codigo": tipo_match["categoria_codigo"],
            }

        # 7. Store the file temporarily (without an exam_id yet)
        now = _now_iso()
        import base64 as b64mod
        file_doc = {
            "paciente_id": paciente_id,
            "examen_id": None,  # Will be set when exam is confirmed
            "nombre_archivo": filename,
            "mime_type": content_type,
            "tamano_bytes": len(file_bytes),
            "texto_extraido": texto_extraido,
            "paginas": metadata.get("pages"),
            "metadata_extraccion": metadata,
            "data_b64": b64mod.b64encode(file_bytes).decode("utf-8"),
            "estado": "ia_completado",
            "clasificacion_ia": ai_result.get("tipo_examen_detectado"),
            "confianza_clasificacion": ai_result.get("confianza_general"),
            "subido_por": "api_user",
            "creado_en": now,
        }
        file_result = await db["salud_exam_files"].insert_one(file_doc)
        file_id = str(file_result.inserted_id)

        # Store AI extraction
        extraction_doc = {
            "archivo_id": file_id,
            "paciente_id": paciente_id,
            "examen_id": None,
            "tipo_examen_detectado": ai_result.get("tipo_examen_detectado"),
            "confianza_clasificacion": ai_result.get("confianza_general"),
            "parametros_extraidos": ai_result.get("parametros", []),
            "resumen_clinico": ai_result.get("resumen_clinico"),
            "hallazgos": ai_result.get("hallazgos", []),
            "diagnosticos_sugeridos": ai_result.get("diagnosticos_sugeridos", []),
            "recomendaciones": ai_result.get("recomendaciones", []),
            "alertas_sugeridas": ai_result.get("alertas", []),
            "modelo_ia": MODEL_NAME,
            "tokens_usados": ai_result.get("_tokens_used", 0),
            "estado": "completado",
            "revisado_por_humano": False,
            "creado_en": now,
        }
        extraction_result = await db["salud_exam_ai_extractions"].insert_one(extraction_doc)

        return JSONResponse(content={
            "ok": True,
            "archivo_id": file_id,
            "extraccion_id": str(extraction_result.inserted_id),
            "texto_extraido": texto_extraido[:2000],  # First 2000 chars for preview
            "texto_completo_chars": len(texto_extraido),
            "ai_extraction": {
                "tipo_examen_detectado": ai_result.get("tipo_examen_detectado"),
                "tipo_examen_match": ai_result.get("tipo_examen_match"),
                "categoria_detectada": ai_result.get("categoria_detectada"),
                "nombre_examen": ai_result.get("nombre_examen"),
                "fecha_detectada": ai_result.get("fecha_detectada"),
                "institucion_detectada": ai_result.get("institucion_detectada"),
                "profesional_detectado": ai_result.get("profesional_detectado"),
                "parametros": ai_result.get("parametros", []),
                "resumen_clinico": ai_result.get("resumen_clinico"),
                "hallazgos": ai_result.get("hallazgos", []),
                "diagnosticos_sugeridos": ai_result.get("diagnosticos_sugeridos", []),
                "recomendaciones": ai_result.get("recomendaciones", []),
                "alertas": ai_result.get("alertas", []),
                "confianza_general": ai_result.get("confianza_general"),
            },
        }, status_code=200)

    except HTTPException:
        raise
    except Exception as exc:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error procesando documento: {str(exc)}")


@router.post("/confirmar-ingesta", summary="Confirmar y guardar examen ingestado por IA")
async def confirm_ingested_exam(body: dict):
    """
    After the user validates the AI-extracted data, this endpoint:
    1. Creates the medical exam
    2. Creates structured results
    3. Links the file and extraction records
    4. Generates alerts
    """
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail="No database connection")

    try:
        paciente_id = body.get("paciente_id")
        archivo_id = body.get("archivo_id")
        extraccion_id = body.get("extraccion_id")

        # Exam data (validated by user)
        exam_data = {
            "paciente_id": paciente_id,
            "categoria_codigo": body.get("categoria_codigo", "laboratorio"),
            "tipo_examen_codigo": body.get("tipo_examen_codigo", ""),
            "nombre_examen": body.get("nombre_examen", ""),
            "fecha_realizacion": body.get("fecha_realizacion"),
            "fecha_resultado": body.get("fecha_resultado"),
            "profesional_solicitante": body.get("profesional_solicitante", ""),
            "institucion_realizacion": body.get("institucion_realizacion", ""),
            "observaciones_medico": body.get("observaciones_medico", ""),
            "origen_dato": "ingesta_documento",
        }

        # Create exam
        exam = await ExamService.create_exam(exam_data, creado_por="api_user")
        exam_id = exam["id"]

        # Create results
        resultados = body.get("resultados", [])
        for r in resultados:
            result_data = {
                "parametro_codigo": r.get("parametro_codigo", r.get("codigo_sugerido", "")),
                "parametro_nombre": r.get("parametro_nombre", r.get("nombre", "")),
                "valor": r.get("valor"),
                "valor_texto": str(r.get("valor", "")),
                "unidad": r.get("unidad", ""),
                "rango_min": r.get("rango_min"),
                "rango_max": r.get("rango_max"),
            }
            await ExamService.add_result(exam_id, result_data)

        # Link ALL files to exam (supports multiple documents)
        archivo_ids = body.get("archivo_ids", [])
        if not archivo_ids and archivo_id:
            archivo_ids = [archivo_id]
        for aid in archivo_ids:
            if aid:
                try:
                    await db["salud_exam_files"].update_one(
                        {"_id": ObjectId(aid)},
                        {"$set": {"examen_id": exam_id}},
                    )
                except Exception:
                    pass

        # Link ALL extractions to exam
        extraccion_ids = body.get("extraccion_ids", [])
        if not extraccion_ids and extraccion_id:
            extraccion_ids = [extraccion_id]
        for eid in extraccion_ids:
            if eid:
                try:
                    await db["salud_exam_ai_extractions"].update_one(
                        {"_id": ObjectId(eid)},
                        {"$set": {"examen_id": exam_id, "revisado_por_humano": True}},
                    )
                except Exception:
                    pass

        # Update exam with AI data
        resumen = body.get("resumen_clinico", "")
        interpretacion = body.get("interpretacion", "")
        await db["salud_medical_exams"].update_one(
            {"_id": ObjectId(exam_id)},
            {"$set": {
                "procesado_por_ia": True,
                "estado_ia": "completado",
                "resumen_ia": resumen,
                "interpretacion_ia": interpretacion,
                "estado": "validado",
            }},
        )

        # Generate alerts
        await AlertEngine.check_and_generate_alerts(exam_id)

        # Phase 3: Check medication interactions
        med_interactions = []
        try:
            med_interactions = await AlertEngine.check_medication_interactions(exam_id, paciente_id)
        except Exception:
            pass  # Non-blocking: don't fail ingestion if interaction check errors

        # Phase 3: Feed exam to RAG knowledge base
        rag_result = None
        try:
            rag_result = await ExamService.feed_exam_to_rag(exam_id)
        except Exception:
            pass  # Non-blocking: don't fail ingestion if RAG feed errors

        # Return full exam
        full_exam = await ExamService.get_exam(exam_id)
        return JSONResponse(content={
            "ok": True,
            "examen": full_exam,
            "interacciones_medicamentos": med_interactions,
            "rag_feed": rag_result,
        }, status_code=201)

    except Exception as exc:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error confirmando ingesta: {str(exc)}")


# ===========================================================================
# Appointment-Exam Relations
# ===========================================================================

@router.post("/{exam_id}/citas", summary="Vincular examen a una cita")
async def link_appointment(exam_id: str, body: dict):
    cita_id = body.get("cita_id")
    tipo_relacion = body.get("tipo_relacion", "solicitado_en_cita")
    notas = body.get("notas", "")
    creado_por = body.get("creado_por", "sistema")
    if not cita_id:
        raise HTTPException(status_code=400, detail="cita_id es requerido")
    valid_tipos = {"solicitado_en_cita", "previo_a_cita", "resultado_seguimiento"}
    if tipo_relacion not in valid_tipos:
        raise HTTPException(status_code=400, detail=f"tipo_relacion invalido. Opciones: {valid_tipos}")
    try:
        rel = await ExamService.link_appointment(exam_id, cita_id, tipo_relacion, notas, creado_por)
        return JSONResponse(content={"ok": True, "relacion": rel}, status_code=201)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/{exam_id}/citas", summary="Obtener citas vinculadas a un examen")
async def get_exam_appointments(exam_id: str):
    items = await ExamService.get_exam_appointments(exam_id)
    return {"ok": True, "items": items, "total": len(items)}


@router.delete("/{exam_id}/citas/{rel_id}", summary="Desvincular examen de una cita")
async def unlink_appointment(exam_id: str, rel_id: str):
    ok = await ExamService.unlink_appointment(exam_id, rel_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Relacion no encontrada")
    return {"ok": True, "mensaje": "Relacion eliminada"}


# ===========================================================================
# RAG Feed
# ===========================================================================

@router.post("/{exam_id}/feed-rag", summary="Alimentar base de conocimiento RAG con datos del examen")
async def feed_exam_to_rag(exam_id: str):
    try:
        result = await ExamService.feed_exam_to_rag(exam_id)
        if result is None:
            raise HTTPException(status_code=404, detail="Examen no encontrado")
        return {"ok": True, **result}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ===========================================================================
# Medication Interactions
# ===========================================================================

@router.post("/{exam_id}/check-interacciones", summary="Verificar interacciones entre resultados y medicamentos")
async def check_medication_interactions(exam_id: str, paciente_id: str = Query(...)):
    try:
        items = await AlertEngine.check_medication_interactions(exam_id, paciente_id)
        return {"ok": True, "items": items, "total": len(items)}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ===========================================================================
# Phase 4: Advanced AI Endpoints
# ===========================================================================

@router.post("/ia/resumen-consolidado/{paciente_id}", summary="Resumen clinico consolidado por IA")
async def generate_consolidated_summary(paciente_id: str):
    """Genera un resumen clinico consolidado de todos los examenes del paciente."""
    try:
        exams_data = await ExamService.get_patient_consolidated_data(paciente_id)
        paciente_info = await ExamService.get_patient_context_for_ai(paciente_id)

        result = await ExamAIService.generate_consolidated_summary(
            paciente_id=paciente_id,
            exams_data=exams_data,
            paciente_info=paciente_info if paciente_info else None,
        )
        return {"ok": True, "resumen": result}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error generando resumen consolidado: {str(exc)}")


@router.get("/ia/sugerencias-examenes/{paciente_id}", summary="Examenes sugeridos por IA")
async def suggest_exams(paciente_id: str):
    """Sugiere examenes faltantes basado en perfil del paciente y guias clinicas."""
    try:
        paciente_info = await ExamService.get_patient_context_for_ai(paciente_id)
        if not paciente_info:
            raise HTTPException(status_code=404, detail="Paciente no encontrado")

        exam_summary = await ExamService.get_existing_exam_summary(paciente_id)

        sugerencias = await ExamAIService.suggest_missing_exams(
            paciente_info=paciente_info,
            existing_exam_types=exam_summary["existing_types"],
            last_exam_dates=exam_summary["last_dates"],
        )
        return {"ok": True, "sugerencias": sugerencias, "total": len(sugerencias)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error generando sugerencias: {str(exc)}")


@router.post("/ia/patrones-longitudinales/{paciente_id}", summary="Deteccion de patrones por IA")
async def detect_patterns(paciente_id: str):
    """Analiza tendencias de todos los parametros para detectar patrones clinicos."""
    try:
        trends_data = await ExamService.get_all_parameter_trends(paciente_id)
        paciente_info = await ExamService.get_patient_context_for_ai(paciente_id)

        result = await ExamAIService.detect_longitudinal_patterns(
            paciente_id=paciente_id,
            trends_data=trends_data,
            paciente_info=paciente_info if paciente_info else None,
        )
        return {"ok": True, "analisis": result}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error detectando patrones: {str(exc)}")


@router.post("/ia/comparar-examenes", summary="Comparar dos examenes")
async def compare_two_exams(body: dict):
    """Compara dos examenes del mismo tipo y genera analisis comparativo."""
    try:
        exam_id_current = body.get("exam_id_current")
        exam_id_previous = body.get("exam_id_previous")

        if not exam_id_current or not exam_id_previous:
            raise HTTPException(
                status_code=400,
                detail="Se requieren exam_id_current y exam_id_previous",
            )

        exam_current = await ExamService.get_exam(exam_id_current)
        if not exam_current:
            raise HTTPException(status_code=404, detail="Examen actual no encontrado")

        exam_previous = await ExamService.get_exam(exam_id_previous)
        if not exam_previous:
            raise HTTPException(status_code=404, detail="Examen anterior no encontrado")

        # Get patient context from the current exam
        paciente_id = exam_current.get("paciente_id")
        paciente_info = None
        if paciente_id:
            paciente_info = await ExamService.get_patient_context_for_ai(paciente_id)

        result = await ExamAIService.compare_exams(
            exam_current=exam_current,
            exam_previous=exam_previous,
            paciente_info=paciente_info,
        )
        return {"ok": True, "comparacion": result}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error comparando examenes: {str(exc)}")


@router.post("/ia/interpretar-resultados/{exam_id}", summary="Interpretar resultados con IA")
async def interpret_exam_results(exam_id: str):
    """Genera interpretacion clinica de los resultados de un examen."""
    try:
        exam = await ExamService.get_exam(exam_id)
        if not exam:
            raise HTTPException(status_code=404, detail="Examen no encontrado")

        resultados = exam.get("resultados", [])
        if not resultados:
            return {"ok": True, "interpretacion": {"interpretacion": "No hay resultados registrados para interpretar.", "modelo": MODEL_NAME}}

        # Get patient context
        paciente_id = exam.get("paciente_id")
        paciente_info = None
        if paciente_id:
            paciente_info = await ExamService.get_patient_context_for_ai(paciente_id)

        result = await ExamAIService.interpret_results(
            resultados=resultados,
            paciente_info=paciente_info,
        )
        return {"ok": True, "interpretacion": result}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error interpretando resultados: {str(exc)}")


# ===========================================================================
# Dashboard Analytics
# ===========================================================================

@router.get("/analytics/dashboard", summary="Dashboard analitico de examenes")
async def get_analytics_dashboard():
    """Estadisticas globales de examenes para dashboard."""
    try:
        analytics = await ExamService.get_global_analytics()
        return {"ok": True, "analytics": analytics}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/analytics/paciente/{paciente_id}", summary="Analytics por paciente")
async def get_patient_analytics(paciente_id: str):
    """Estadisticas de examenes para un paciente especifico."""
    try:
        analytics = await ExamService.get_patient_analytics(paciente_id)
        return {"ok": True, "analytics": analytics}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


# ===========================================================================
# Appointment-level exam lookup
# ===========================================================================

citas_router = APIRouter(prefix="/citas", tags=["Salud Examenes - Citas"])


@citas_router.get("/{cita_id}/examenes", summary="Obtener examenes vinculados a una cita")
async def get_appointment_exams(cita_id: str):
    items = await ExamService.get_appointment_exams(cita_id)
    return {"ok": True, "items": items, "total": len(items)}


# ===========================================================================
# Patient-level endpoints (prefix: /pacientes)
# ===========================================================================

patient_router = APIRouter(prefix="/pacientes", tags=["Salud Examenes - Paciente"])


@patient_router.get("/{paciente_id}/examenes", summary="Listar examenes de un paciente")
async def patient_exams(
    paciente_id: str,
    categoria: Optional[str] = Query(None),
    estado: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    result = await ExamService.list_exams(paciente_id, categoria, estado, page, limit)
    return {"ok": True, **result}


@patient_router.get("/{paciente_id}/examenes/resumen", summary="Resumen de examenes de un paciente")
async def patient_exam_summary(paciente_id: str):
    summary = await ExamService.get_patient_exam_summary(paciente_id)
    return {"ok": True, "resumen": summary}


@patient_router.get("/{paciente_id}/examenes/tendencias", summary="Tendencia historica de un parametro")
async def patient_trends(
    paciente_id: str,
    parametro: str = Query(...),
    limit: int = Query(10, ge=1, le=50),
):
    items = await ExamService.get_parameter_trend(paciente_id, parametro, limit)
    return {"ok": True, "items": items, "total": len(items)}


@patient_router.get("/{paciente_id}/examenes/alertas", summary="Alertas activas de examenes de un paciente")
async def patient_alerts(paciente_id: str):
    items = await AlertEngine.get_patient_exam_alerts(paciente_id)
    return {"ok": True, "items": items, "total": len(items)}


@patient_router.get("/{paciente_id}/examenes/tendencias-todas", summary="Tendencias de todos los parametros del paciente")
async def patient_all_trends(
    paciente_id: str,
    limit_per_param: int = Query(10, ge=1, le=50),
):
    trends = await ExamService.get_all_parameter_trends(paciente_id, limit_per_param)
    return {"ok": True, "tendencias": trends, "total_parametros": len(trends)}


@patient_router.get("/{paciente_id}/examenes/timeline", summary="Linea de tiempo de examenes del paciente")
async def patient_exam_timeline(
    paciente_id: str,
    limit: int = Query(50, ge=1, le=200),
):
    items = await ExamService.get_patient_exam_timeline(paciente_id, limit)
    return {"ok": True, "items": items, "total": len(items)}


@patient_router.get("/{paciente_id}/examenes/analytics", summary="Analytics de examenes del paciente")
async def patient_exam_analytics(paciente_id: str):
    """Estadisticas detalladas de examenes para un paciente especifico."""
    try:
        analytics = await ExamService.get_patient_analytics(paciente_id)
        return {"ok": True, "analytics": analytics}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@patient_router.get("/{paciente_id}/examenes/sugerencias", summary="Examenes sugeridos por IA para el paciente")
async def patient_suggested_exams(paciente_id: str):
    """Sugiere examenes faltantes basado en perfil del paciente y guias clinicas."""
    try:
        paciente_info = await ExamService.get_patient_context_for_ai(paciente_id)
        if not paciente_info:
            raise HTTPException(status_code=404, detail="Paciente no encontrado")

        exam_summary = await ExamService.get_existing_exam_summary(paciente_id)

        sugerencias = await ExamAIService.suggest_missing_exams(
            paciente_info=paciente_info,
            existing_exam_types=exam_summary["existing_types"],
            last_exam_dates=exam_summary["last_dates"],
        )
        return {"ok": True, "sugerencias": sugerencias, "total": len(sugerencias)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@patient_router.get("/{paciente_id}/examenes/archivos", summary="Archivos de examenes del paciente")
async def get_patient_exam_files(paciente_id: str):
    """Lista todos los archivos adjuntos de examenes de un paciente."""
    files = await PatientExamService.get_patient_exam_files(paciente_id)
    return JSONResponse(content={"ok": True, "archivos": files, "total": len(files)})


@patient_router.post("/{paciente_id}/examenes/analizar-ia", summary="Analizar multiples examenes con IA")
async def analyze_patient_exams(paciente_id: str, body: dict):
    """Analiza examenes seleccionados con IA, incluyendo contexto RAG."""
    exam_ids = body.get("exam_ids", [])
    pregunta = body.get("pregunta", "")
    if not exam_ids:
        raise HTTPException(status_code=400, detail="Se requiere al menos un exam_id")
    try:
        result = await PatientExamService.analyze_multiple_exams(paciente_id, exam_ids, pregunta)
        return JSONResponse(content={"ok": True, **result})
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error analizando examenes: {str(exc)}")
