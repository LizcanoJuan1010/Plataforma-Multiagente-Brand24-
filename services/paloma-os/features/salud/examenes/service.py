"""
Examenes Medicos - Capa de servicio / logica de negocio.
CRUD de examenes, resultados, archivos, alertas, catalogos y tendencias.
"""
import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .seed_data import EXAM_CATEGORIES, EXAM_TYPES, EXAM_PARAMETERS, REACTION_TYPES_EXAM


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _serialize_doc(doc: dict) -> dict:
    if doc is None:
        return {}
    doc = dict(doc)
    if "_id" in doc:
        doc["id"] = str(doc["_id"])
        del doc["_id"]
    return doc


# ---------------------------------------------------------------------------
# Color lookup for result status
# ---------------------------------------------------------------------------

_STATUS_COLORS = {r["codigo"]: r["color"] for r in REACTION_TYPES_EXAM}


# ===========================================================================
# CatalogService
# ===========================================================================

class CatalogService:
    """Operaciones sobre catalogos de categorias, tipos y parametros."""

    @staticmethod
    async def seed_catalog() -> Dict[str, int]:
        """Siembra idempotente de datos maestros en MongoDB."""
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")

        counts: Dict[str, int] = {}

        # Categories
        col = db["salud_exam_categories"]
        for cat in EXAM_CATEGORIES:
            await col.update_one(
                {"codigo": cat["codigo"]},
                {"$set": cat},
                upsert=True,
            )
        counts["categorias"] = len(EXAM_CATEGORIES)

        # Types
        col = db["salud_exam_types"]
        for t in EXAM_TYPES:
            await col.update_one(
                {"codigo": t["codigo"]},
                {"$set": t},
                upsert=True,
            )
        counts["tipos"] = len(EXAM_TYPES)

        # Parameters
        col = db["salud_exam_parameter_catalog"]
        for p in EXAM_PARAMETERS:
            await col.update_one(
                {"codigo": p["codigo"]},
                {"$set": p},
                upsert=True,
            )
        counts["parametros"] = len(EXAM_PARAMETERS)

        # Reaction types
        col = db["salud_exam_result_statuses"]
        for r in REACTION_TYPES_EXAM:
            await col.update_one(
                {"codigo": r["codigo"]},
                {"$set": r},
                upsert=True,
            )
        counts["estados_resultado"] = len(REACTION_TYPES_EXAM)

        return counts

    @staticmethod
    async def get_categories() -> List[dict]:
        db = get_db()
        if db is None:
            return []
        cursor = db["salud_exam_categories"].find().sort("orden", 1)
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def get_types(categoria: Optional[str] = None) -> List[dict]:
        db = get_db()
        if db is None:
            return []
        query: dict = {}
        if categoria:
            query["categoria_codigo"] = categoria
        cursor = db["salud_exam_types"].find(query).sort("nombre", 1)
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def get_type_detail(codigo: str) -> dict:
        db = get_db()
        if db is None:
            return {}
        doc = await db["salud_exam_types"].find_one({"codigo": codigo})
        if not doc:
            return {}
        doc = _serialize_doc(doc)
        # Attach parameter details for parametros_esperados
        if doc.get("parametros_esperados"):
            params = []
            for pc in doc["parametros_esperados"]:
                p = await db["salud_exam_parameter_catalog"].find_one({"codigo": pc})
                if p:
                    params.append(_serialize_doc(p))
            doc["parametros_detalle"] = params
        return doc

    @staticmethod
    async def search_parameters(query: Optional[str] = None, categoria: Optional[str] = None) -> List[dict]:
        db = get_db()
        if db is None:
            return []
        filt: dict = {}
        if query:
            filt["$or"] = [
                {"nombre": {"$regex": query, "$options": "i"}},
                {"codigo": {"$regex": query, "$options": "i"}},
                {"abreviatura": {"$regex": query, "$options": "i"}},
            ]
        if categoria:
            filt["categoria_examen"] = categoria
        cursor = db["salud_exam_parameter_catalog"].find(filt).sort("nombre", 1).limit(50)
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def get_parameter(codigo: str) -> dict:
        db = get_db()
        if db is None:
            return {}
        doc = await db["salud_exam_parameter_catalog"].find_one({"codigo": codigo})
        return _serialize_doc(doc) if doc else {}


# ===========================================================================
# ExamService
# ===========================================================================

class ExamService:
    """CRUD principal de examenes medicos."""

    # ---- Create ---------------------------------------------------------

    @staticmethod
    async def create_exam(data: dict, creado_por: Optional[str] = None) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")

        now = _now_iso()
        doc = {
            "paciente_id": data["paciente_id"],
            "categoria_codigo": data["categoria_codigo"],
            "tipo_examen_codigo": data["tipo_examen_codigo"],
            "nombre_examen": data.get("nombre_examen") or "",
            "estado": "solicitado",
            "fecha_solicitud": data.get("fecha_solicitud") or now,
            "fecha_realizacion": data.get("fecha_realizacion"),
            "fecha_resultado": data.get("fecha_resultado"),
            "profesional_solicitante": data.get("profesional_solicitante"),
            "institucion_realizacion": data.get("institucion_realizacion"),
            "observaciones_medico": data.get("observaciones_medico"),
            "cita_origen_id": data.get("cita_origen_id"),
            "creado_por": creado_por,
            "creado_en": now,
            "actualizado_en": now,
            "eliminado": False,
        }

        # Resolve name from catalog if not provided
        if not doc["nombre_examen"]:
            tipo = await db["salud_exam_types"].find_one({"codigo": data["tipo_examen_codigo"]})
            if tipo:
                doc["nombre_examen"] = tipo.get("nombre", data["tipo_examen_codigo"])

        result = await db["salud_medical_exams"].insert_one(doc)
        doc["_id"] = result.inserted_id

        # Audit entry
        await db["salud_exam_audit"].insert_one({
            "examen_id": str(result.inserted_id),
            "paciente_id": data["paciente_id"],
            "accion": "crear_examen",
            "detalle": f"Examen {doc['nombre_examen']} creado",
            "usuario": creado_por,
            "fecha": now,
        })

        return _serialize_doc(doc)

    # ---- Read -----------------------------------------------------------

    @staticmethod
    async def get_exam(exam_id: str) -> dict:
        db = get_db()
        if db is None:
            return {}
        try:
            oid = ObjectId(exam_id)
        except Exception:
            return {}

        doc = await db["salud_medical_exams"].find_one({"_id": oid, "eliminado": False})
        if not doc:
            return {}

        exam = _serialize_doc(doc)

        # Resultados
        cursor = db["salud_exam_results"].find({"examen_id": exam_id}).sort("creado_en", 1)
        exam["resultados"] = [_serialize_doc(r) async for r in cursor]

        # Archivos
        cursor = db["salud_exam_files"].find(
            {"examen_id": exam_id},
            {"data_b64": 0}  # Exclude heavy binary data
        ).sort("creado_en", 1)
        archivos = []
        async for f in cursor:
            af = _serialize_doc(f)
            # Check if original file exists (data_b64 was stored)
            has_original = await db["salud_exam_files"].count_documents(
                {"_id": ObjectId(af["id"]), "data_b64": {"$exists": True, "$ne": None}}
            ) > 0
            af["tiene_archivo_original"] = has_original
            archivos.append(af)
        exam["archivos"] = archivos

        # Alertas
        cursor = db["salud_exam_alerts"].find({"examen_id": exam_id}).sort("creado_en", -1)
        exam["alertas"] = [_serialize_doc(a) async for a in cursor]

        # AI Extractions
        cursor = db["salud_exam_ai_extractions"].find({"examen_id": exam_id}).sort("creado_en", -1)
        exam["ai_extractions"] = [_serialize_doc(e) async for e in cursor]

        return exam

    # ---- Update ---------------------------------------------------------

    @staticmethod
    async def update_exam(exam_id: str, data: dict, actualizado_por: Optional[str] = None) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")
        try:
            oid = ObjectId(exam_id)
        except Exception:
            return {}

        update_fields = {k: v for k, v in data.items() if v is not None}
        update_fields["actualizado_en"] = _now_iso()

        await db["salud_medical_exams"].update_one(
            {"_id": oid, "eliminado": False},
            {"$set": update_fields},
        )

        # Audit
        await db["salud_exam_audit"].insert_one({
            "examen_id": exam_id,
            "accion": "actualizar_examen",
            "detalle": f"Campos actualizados: {list(update_fields.keys())}",
            "usuario": actualizado_por,
            "fecha": _now_iso(),
        })

        return await ExamService.get_exam(exam_id)

    # ---- Patch estado ---------------------------------------------------

    @staticmethod
    async def patch_estado(exam_id: str, estado: str, motivo: Optional[str] = None, usuario: Optional[str] = None) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")
        try:
            oid = ObjectId(exam_id)
        except Exception:
            return {}

        now = _now_iso()
        await db["salud_medical_exams"].update_one(
            {"_id": oid, "eliminado": False},
            {"$set": {"estado": estado, "actualizado_en": now}},
        )

        await db["salud_exam_audit"].insert_one({
            "examen_id": exam_id,
            "accion": "cambiar_estado",
            "detalle": f"Estado cambiado a '{estado}'. Motivo: {motivo or 'N/A'}",
            "usuario": usuario,
            "fecha": now,
        })

        return await ExamService.get_exam(exam_id)

    # ---- List -----------------------------------------------------------

    @staticmethod
    async def list_exams(
        paciente_id: Optional[str] = None,
        categoria: Optional[str] = None,
        estado: Optional[str] = None,
        page: int = 1,
        limit: int = 20,
    ) -> dict:
        db = get_db()
        if db is None:
            return {"items": [], "total": 0, "page": 1, "pages": 0}

        query: dict = {"eliminado": False}
        if paciente_id:
            query["paciente_id"] = paciente_id
        if categoria:
            query["categoria_codigo"] = categoria
        if estado:
            query["estado"] = estado

        total = await db["salud_medical_exams"].count_documents(query)
        pages = math.ceil(total / limit) if limit > 0 else 0
        skip = (page - 1) * limit

        cursor = (
            db["salud_medical_exams"]
            .find(query)
            .sort("creado_en", -1)
            .skip(skip)
            .limit(limit)
        )

        items = []
        async for doc in cursor:
            item = _serialize_doc(doc)
            eid = item["id"]
            item["total_resultados"] = await db["salud_exam_results"].count_documents({"examen_id": eid})
            item["total_alertas"] = await db["salud_exam_alerts"].count_documents({"examen_id": eid, "resuelta": False})
            items.append(item)

        return {"items": items, "total": total, "page": page, "pages": pages}

    # ---- Delete (soft) --------------------------------------------------

    @staticmethod
    async def delete_exam(exam_id: str, usuario: Optional[str] = None) -> bool:
        db = get_db()
        if db is None:
            return False
        try:
            oid = ObjectId(exam_id)
        except Exception:
            return False

        result = await db["salud_medical_exams"].update_one(
            {"_id": oid, "eliminado": False},
            {"$set": {"eliminado": True, "eliminado_en": _now_iso()}},
        )

        if result.modified_count > 0:
            await db["salud_exam_audit"].insert_one({
                "examen_id": exam_id,
                "accion": "eliminar_examen",
                "detalle": "Examen eliminado (soft delete)",
                "usuario": usuario,
                "fecha": _now_iso(),
            })
            return True
        return False

    # ==================================================================
    # Resultados
    # ==================================================================

    @staticmethod
    async def add_result(exam_id: str, data: dict) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")

        now = _now_iso()

        # Get exam to know the patient
        exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(exam_id), "eliminado": False})
        if not exam:
            raise ValueError("Examen no encontrado")

        paciente_id = exam["paciente_id"]

        # Resolve parameter name from catalog if not provided
        parametro_nombre = data.get("parametro_nombre") or ""
        rango_min = data.get("rango_min")
        rango_max = data.get("rango_max")
        valores_criticos = None

        param_catalog = await db["salud_exam_parameter_catalog"].find_one({"codigo": data["parametro_codigo"]})
        if param_catalog:
            if not parametro_nombre:
                parametro_nombre = param_catalog.get("nombre", data["parametro_codigo"])
            # Auto-fill ranges from catalog if not supplied
            if rango_min is None or rango_max is None:
                rangos = param_catalog.get("rangos_referencia", [])
                # Default to hombre_adulto range if available
                for r in rangos:
                    if r["grupo"] == "hombre_adulto":
                        if rango_min is None:
                            rango_min = r.get("min")
                        if rango_max is None:
                            rango_max = r.get("max")
                        break
            valores_criticos = param_catalog.get("valores_criticos")

        # Calculate estado_valor
        valor = data.get("valor")
        estado_valor = "sin_rango"
        if valor is not None and rango_min is not None and rango_max is not None:
            estado_valor = ExamService.calculate_result_status(valor, rango_min, rango_max, valores_criticos)

        # Find previous value for trend
        valor_previo = None
        tendencia = None
        prev = await ExamService.find_previous_result(paciente_id, data["parametro_codigo"])
        if prev and prev.get("valor") is not None and valor is not None:
            valor_previo = prev["valor"]
            diff = valor - valor_previo
            if abs(diff) < 0.001:
                tendencia = "estable"
            elif diff > 0:
                tendencia = "subiendo"
            else:
                tendencia = "bajando"

        result_doc = {
            "examen_id": exam_id,
            "paciente_id": paciente_id,
            "parametro_codigo": data["parametro_codigo"],
            "parametro_nombre": parametro_nombre,
            "valor": valor,
            "valor_texto": data.get("valor_texto"),
            "unidad": data.get("unidad") or (param_catalog.get("unidad_principal") if param_catalog else None),
            "rango_min": rango_min,
            "rango_max": rango_max,
            "estado_valor": estado_valor,
            "color_estado": _STATUS_COLORS.get(estado_valor, "#6B7280"),
            "valor_previo": valor_previo,
            "tendencia": tendencia,
            "validado": False,
            "validado_por": None,
            "validado_en": None,
            "creado_en": now,
        }

        res = await db["salud_exam_results"].insert_one(result_doc)
        result_doc["_id"] = res.inserted_id

        # Check alerts after adding result
        await AlertEngine.check_single_result(exam_id, _serialize_doc(result_doc), valores_criticos)

        return _serialize_doc(result_doc)

    @staticmethod
    async def update_result(exam_id: str, result_id: str, data: dict) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")
        try:
            rid = ObjectId(result_id)
        except Exception:
            return {}

        existing = await db["salud_exam_results"].find_one({"_id": rid, "examen_id": exam_id})
        if not existing:
            return {}

        update_fields = {k: v for k, v in data.items() if v is not None}

        # Recalculate status if valor changed
        if "valor" in update_fields:
            rango_min = update_fields.get("rango_min", existing.get("rango_min"))
            rango_max = update_fields.get("rango_max", existing.get("rango_max"))
            valor = update_fields["valor"]

            valores_criticos = None
            param_catalog = await db["salud_exam_parameter_catalog"].find_one(
                {"codigo": existing.get("parametro_codigo")}
            )
            if param_catalog:
                valores_criticos = param_catalog.get("valores_criticos")

            if rango_min is not None and rango_max is not None:
                estado_valor = ExamService.calculate_result_status(valor, rango_min, rango_max, valores_criticos)
                update_fields["estado_valor"] = estado_valor
                update_fields["color_estado"] = _STATUS_COLORS.get(estado_valor, "#6B7280")

        update_fields["actualizado_en"] = _now_iso()

        await db["salud_exam_results"].update_one({"_id": rid}, {"$set": update_fields})
        doc = await db["salud_exam_results"].find_one({"_id": rid})
        return _serialize_doc(doc) if doc else {}

    @staticmethod
    async def list_results(exam_id: str) -> List[dict]:
        db = get_db()
        if db is None:
            return []
        cursor = db["salud_exam_results"].find({"examen_id": exam_id}).sort("creado_en", 1)
        return [_serialize_doc(r) async for r in cursor]

    @staticmethod
    async def validate_results(exam_id: str, validado_por: str) -> int:
        """Mark all results of an exam as validated. Returns count of validated results."""
        db = get_db()
        if db is None:
            return 0
        now = _now_iso()
        result = await db["salud_exam_results"].update_many(
            {"examen_id": exam_id, "validado": False},
            {"$set": {"validado": True, "validado_por": validado_por, "validado_en": now}},
        )
        # Also update exam status to completado
        try:
            await db["salud_medical_exams"].update_one(
                {"_id": ObjectId(exam_id)},
                {"$set": {"estado": "completado", "actualizado_en": now}},
            )
        except Exception:
            pass
        return result.modified_count

    @staticmethod
    def calculate_result_status(
        valor: float,
        rango_min: float,
        rango_max: float,
        valores_criticos: Optional[dict] = None,
    ) -> str:
        """
        Determine result status:
        critico_bajo  -> valor < critico_bajo
        bajo          -> valor < rango_min
        normal        -> rango_min <= valor <= rango_max
        alto          -> valor > rango_max
        critico_alto  -> valor > critico_alto
        """
        if valores_criticos:
            critico_bajo = valores_criticos.get("critico_bajo")
            critico_alto = valores_criticos.get("critico_alto")
            if critico_bajo is not None and valor < critico_bajo:
                return "critico_bajo"
            if critico_alto is not None and valor > critico_alto:
                return "critico_alto"

        if valor < rango_min:
            return "bajo"
        if valor > rango_max:
            return "alto"
        return "normal"

    @staticmethod
    async def find_previous_result(paciente_id: str, parametro_codigo: str) -> Optional[dict]:
        """Find the most recent previous result for a given parameter and patient."""
        db = get_db()
        if db is None:
            return None
        doc = await db["salud_exam_results"].find_one(
            {"paciente_id": paciente_id, "parametro_codigo": parametro_codigo},
            sort=[("creado_en", -1)],
        )
        return _serialize_doc(doc) if doc else None

    # ==================================================================
    # Patient-level
    # ==================================================================

    @staticmethod
    async def get_patient_exam_summary(paciente_id: str) -> dict:
        db = get_db()
        if db is None:
            return {}

        total = await db["salud_medical_exams"].count_documents({"paciente_id": paciente_id, "eliminado": False})
        completados = await db["salud_medical_exams"].count_documents(
            {"paciente_id": paciente_id, "eliminado": False, "estado": "completado"}
        )
        pendientes = await db["salud_medical_exams"].count_documents(
            {"paciente_id": paciente_id, "eliminado": False, "estado": {"$in": ["solicitado", "programado", "en_proceso"]}}
        )
        alertas_activas = await db["salud_exam_alerts"].count_documents(
            {"paciente_id": paciente_id, "resuelta": False}
        )

        # Last exam
        ultimo = await db["salud_medical_exams"].find_one(
            {"paciente_id": paciente_id, "eliminado": False},
            sort=[("creado_en", -1)],
        )

        # Count by category
        pipeline = [
            {"$match": {"paciente_id": paciente_id, "eliminado": False}},
            {"$group": {"_id": "$categoria_codigo", "total": {"$sum": 1}}},
        ]
        por_categoria = {}
        async for item in db["salud_medical_exams"].aggregate(pipeline):
            por_categoria[item["_id"]] = item["total"]

        return {
            "total_examenes": total,
            "completados": completados,
            "pendientes": pendientes,
            "alertas_activas": alertas_activas,
            "ultimo_examen": _serialize_doc(ultimo) if ultimo else None,
            "por_categoria": por_categoria,
        }

    @staticmethod
    async def get_parameter_trend(paciente_id: str, parametro_codigo: str, limit: int = 10) -> List[dict]:
        db = get_db()
        if db is None:
            return []
        cursor = (
            db["salud_exam_results"]
            .find({"paciente_id": paciente_id, "parametro_codigo": parametro_codigo, "valor": {"$ne": None}})
            .sort("creado_en", -1)
            .limit(limit)
        )
        items = [_serialize_doc(d) async for d in cursor]
        items.reverse()  # chronological order
        return items

    # ==================================================================
    # Appointment-Exam Relations
    # ==================================================================

    @staticmethod
    async def link_appointment(exam_id: str, cita_id: str, tipo_relacion: str, notas: str = "", creado_por: str = "sistema"):
        """Link an exam to an appointment."""
        db = get_db()
        if db is None:
            raise RuntimeError("Sin conexion a MongoDB")
        doc = {
            "examen_id": exam_id,
            "cita_id": cita_id,
            "tipo_relacion": tipo_relacion,  # solicitado_en_cita | previo_a_cita | resultado_seguimiento
            "notas": notas,
            "creado_por": creado_por,
            "creado_en": _now_iso(),
        }
        # Also get paciente_id from exam
        exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(exam_id)})
        if exam:
            doc["paciente_id"] = exam.get("paciente_id")

        await db["salud_exam_appointment_relations"].insert_one(doc)
        return _serialize_doc(doc)

    @staticmethod
    async def get_exam_appointments(exam_id: str):
        """Get appointments linked to an exam."""
        db = get_db()
        if db is None:
            return []
        docs = await db["salud_exam_appointment_relations"].find({"examen_id": exam_id}).to_list(50)
        # Enrich with appointment data
        results = []
        for d in docs:
            rel = _serialize_doc(d)
            cita = await db["health_appointments"].find_one({"_id": ObjectId(d["cita_id"])}) if d.get("cita_id") else None
            if cita:
                rel["cita"] = _serialize_doc(cita)
            results.append(rel)
        return results

    @staticmethod
    async def get_appointment_exams(cita_id: str):
        """Get exams linked to an appointment."""
        db = get_db()
        if db is None:
            return []
        rels = await db["salud_exam_appointment_relations"].find({"cita_id": cita_id}).to_list(50)
        results = []
        for r in rels:
            rel = _serialize_doc(r)
            exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(r["examen_id"])}) if r.get("examen_id") else None
            if exam:
                rel["examen"] = _serialize_doc(exam)
            results.append(rel)
        return results

    @staticmethod
    async def unlink_appointment(exam_id: str, rel_id: str) -> bool:
        """Remove a link between an exam and an appointment."""
        db = get_db()
        if db is None:
            return False
        try:
            result = await db["salud_exam_appointment_relations"].delete_one(
                {"_id": ObjectId(rel_id), "examen_id": exam_id}
            )
            return result.deleted_count > 0
        except Exception:
            return False

    # ==================================================================
    # Feed Exam to RAG
    # ==================================================================

    @staticmethod
    async def feed_exam_to_rag(exam_id: str):
        """Create a RAG document from an exam's AI interpretation for knowledge base."""
        db = get_db()
        if db is None:
            return None

        exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(exam_id)})
        if not exam:
            return None

        # Get results
        results = await db["salud_exam_results"].find({"examen_id": exam_id}).to_list(100)

        # Get AI extraction
        extraction = await db["salud_exam_ai_extractions"].find_one({"examen_id": exam_id})

        # Build document text
        text_parts = []
        text_parts.append(f"EXAMEN: {exam.get('nombre_examen', '')}")
        text_parts.append(f"Tipo: {exam.get('tipo_examen_codigo', '')} | Categoria: {exam.get('categoria_codigo', '')}")
        text_parts.append(f"Fecha: {exam.get('fecha_realizacion', '')}")
        text_parts.append(f"Institucion: {exam.get('institucion_realizacion', '')}")
        text_parts.append("")

        text_parts.append("RESULTADOS:")
        for r in results:
            estado = r.get("estado_valor", "")
            text_parts.append(f"- {r.get('parametro_nombre', '')}: {r.get('valor', '')} {r.get('unidad', '')} ({estado})")
        text_parts.append("")

        if extraction:
            if extraction.get("resumen_clinico"):
                text_parts.append(f"RESUMEN CLINICO: {extraction['resumen_clinico']}")
            if extraction.get("hallazgos"):
                text_parts.append("HALLAZGOS: " + "; ".join(extraction["hallazgos"]))
            if extraction.get("recomendaciones"):
                text_parts.append("RECOMENDACIONES: " + "; ".join(extraction["recomendaciones"]))

        if exam.get("resumen_ia"):
            text_parts.append(f"\nINTERPRETACION IA: {exam['resumen_ia']}")

        full_text = "\n".join(text_parts)

        # Import chunker from RAG module
        from features.salud.rag.chunker import chunk_text

        now = _now_iso()

        # Create RAG document
        rag_doc = {
            "titulo": f"Examen: {exam.get('nombre_examen', '')} - {exam.get('fecha_realizacion', '')}",
            "descripcion": f"Resultados y analisis de {exam.get('nombre_examen', '')}",
            "nombre_archivo": f"exam_{exam_id}.txt",
            "mime_type": "text/plain",
            "tamano_bytes": len(full_text.encode()),
            "categoria": "examenes_clinicos",
            "tags": [exam.get("categoria_codigo", ""), exam.get("tipo_examen_codigo", ""), "examen", "resultados"],
            "texto_completo": full_text,
            "metadata_extraccion": {"source": "exam_module", "exam_id": exam_id},
            "total_chunks": 0,
            "total_caracteres": len(full_text),
            "estado": "procesado",
            "subido_por": "sistema",
            "creado_en": now,
            "actualizado_en": now,
            "eliminado": False,
        }

        result = await db["salud_rag_documents"].insert_one(rag_doc)
        rag_doc_id = str(result.inserted_id)

        # Chunk and store
        chunks = chunk_text(full_text, chunk_size=800, overlap=150, document_id=rag_doc_id, document_title=rag_doc["titulo"])
        if chunks:
            chunk_docs = [{
                "document_id": rag_doc_id,
                "document_titulo": rag_doc["titulo"],
                "categoria": "examenes_clinicos",
                "tags": rag_doc["tags"],
                "texto": ch["text"],
                "indice": ch["index"],
                "start_char": ch["start_char"],
                "creado_en": now,
            } for ch in chunks]
            await db["salud_rag_chunks"].insert_many(chunk_docs)
            await db["salud_rag_documents"].update_one(
                {"_id": result.inserted_id},
                {"$set": {"total_chunks": len(chunks)}}
            )

        return {"rag_document_id": rag_doc_id, "chunks_created": len(chunks) if chunks else 0}

    # ==================================================================
    # Enhanced Trend Analysis
    # ==================================================================

    @staticmethod
    async def get_all_parameter_trends(paciente_id: str, limit_per_param: int = 10):
        """Get trend data for ALL parameters that the patient has results for."""
        db = get_db()
        if db is None:
            return {}
        # Get distinct parameters
        pipeline = [
            {"$match": {"paciente_id": paciente_id}},
            {"$group": {"_id": "$parametro_codigo", "nombre": {"$first": "$parametro_nombre"}, "count": {"$sum": 1}}},
            {"$match": {"count": {"$gt": 1}}},  # Only params with 2+ data points
            {"$sort": {"count": -1}},
        ]
        params = await db["salud_exam_results"].aggregate(pipeline).to_list(50)

        trends = {}
        for p in params:
            codigo = p["_id"]
            data_points = await db["salud_exam_results"].find(
                {"paciente_id": paciente_id, "parametro_codigo": codigo}
            ).sort("creado_en", -1).limit(limit_per_param).to_list(limit_per_param)

            trends[codigo] = {
                "parametro": p["nombre"],
                "total_mediciones": p["count"],
                "puntos": [{
                    "valor": d.get("valor"),
                    "unidad": d.get("unidad", ""),
                    "estado": d.get("estado_valor", ""),
                    "fecha": d.get("creado_en", ""),
                    "examen_id": d.get("examen_id"),
                } for d in reversed(data_points)],
            }

        return trends

    @staticmethod
    async def get_patient_exam_timeline(paciente_id: str, limit: int = 50):
        """Get chronological timeline of all exams for a patient."""
        db = get_db()
        if db is None:
            return []
        exams = await db["salud_medical_exams"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).sort("fecha_realizacion", -1).limit(limit).to_list(limit)

        timeline = []
        for e in exams:
            exam = _serialize_doc(e)
            # Count results and alerts
            results_count = await db["salud_exam_results"].count_documents({"examen_id": exam["id"]})
            alerts_count = await db["salud_exam_alerts"].count_documents({"examen_id": exam["id"], "estado": "activa"})

            timeline.append({
                "id": exam["id"],
                "tipo": "examen",
                "titulo": exam.get("nombre_examen", ""),
                "categoria": exam.get("categoria_codigo", ""),
                "fecha": exam.get("fecha_realizacion", exam.get("creado_en", "")),
                "estado": exam.get("estado", ""),
                "institucion": exam.get("institucion_realizacion", ""),
                "resultados_count": results_count,
                "alertas_count": alerts_count,
                "tiene_alertas": alerts_count > 0,
                "alerta_maxima": exam.get("alerta_maxima"),
                "procesado_por_ia": exam.get("procesado_por_ia", False),
            })

        return timeline

    # ==================================================================
    # Phase 4: AI Data Gathering Methods
    # ==================================================================

    @staticmethod
    async def get_patient_consolidated_data(paciente_id: str) -> list:
        """Gather all exam data with results for consolidated AI analysis."""
        db = get_db()
        if db is None:
            return []

        exams = await db["salud_medical_exams"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).sort("fecha_realizacion", -1).limit(20).to_list(20)

        result = []
        for e in exams:
            exam = _serialize_doc(e)
            results = await db["salud_exam_results"].find(
                {"examen_id": exam["id"]}
            ).to_list(100)
            exam["resultados"] = [_serialize_doc(r) for r in results]
            result.append(exam)
        return result

    @staticmethod
    async def get_existing_exam_summary(paciente_id: str) -> dict:
        """Get summary of existing exams for AI suggestion engine."""
        db = get_db()
        if db is None:
            return {"existing_types": [], "last_dates": {}, "exam_counts": {}}

        pipeline = [
            {"$match": {"paciente_id": paciente_id, "eliminado": {"$ne": True}}},
            {"$group": {
                "_id": "$tipo_examen_codigo",
                "count": {"$sum": 1},
                "last_date": {"$max": "$fecha_realizacion"},
                "nombre": {"$first": "$nombre_examen"},
            }},
        ]
        types = await db["salud_medical_exams"].aggregate(pipeline).to_list(100)
        return {
            "existing_types": [t["_id"] for t in types if t["_id"]],
            "last_dates": {t["_id"]: t["last_date"] for t in types if t["_id"]},
            "exam_counts": {t["_id"]: t["count"] for t in types if t["_id"]},
        }

    @staticmethod
    async def get_patient_context_for_ai(paciente_id: str) -> dict:
        """Get comprehensive patient context for AI analysis."""
        db = get_db()
        if db is None:
            return {}

        paciente = await db["salud_pacientes"].find_one({"_id": ObjectId(paciente_id)})
        if not paciente:
            return {}

        from datetime import date

        edad = None
        fn = paciente.get("fecha_nacimiento")
        if fn:
            try:
                born = date.fromisoformat(fn) if isinstance(fn, str) else fn
                today = date.today()
                edad = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
            except Exception:
                pass

        conds = await db["salud_condiciones"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).to_list(50)
        meds = await db["salud_medicamentos"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).to_list(50)
        alergias = await db["salud_alergias"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).to_list(50)

        return {
            "sexo_biologico": paciente.get("sexo_biologico", ""),
            "edad": edad,
            "condiciones": [c.get("nombre_condicion", c.get("nombre", "")) for c in conds],
            "medicamentos": [m.get("nombre_medicamento", m.get("nombre", "")) for m in meds],
            "alergias": [a.get("sustancia", "") for a in alergias],
        }

    # ==================================================================
    # Phase 4: Analytics
    # ==================================================================

    @staticmethod
    async def get_global_analytics() -> dict:
        """Global exam analytics for dashboard."""
        db = get_db()
        if db is None:
            return {}

        total = await db["salud_medical_exams"].count_documents({"eliminado": {"$ne": True}})

        # By category
        cat_pipeline = [
            {"$match": {"eliminado": {"$ne": True}}},
            {"$group": {"_id": "$categoria_codigo", "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]
        by_category = {}
        async for item in db["salud_medical_exams"].aggregate(cat_pipeline):
            by_category[item["_id"] or "sin_categoria"] = item["count"]

        # By status
        status_pipeline = [
            {"$match": {"eliminado": {"$ne": True}}},
            {"$group": {"_id": "$estado", "count": {"$sum": 1}}},
        ]
        by_status = {}
        async for item in db["salud_medical_exams"].aggregate(status_pipeline):
            by_status[item["_id"] or "sin_estado"] = item["count"]

        # Active alerts
        alertas_activas = await db["salud_exam_alerts"].count_documents({"resuelta": False})

        # Recent activity (last 10 exams)
        recent = await db["salud_medical_exams"].find(
            {"eliminado": {"$ne": True}}
        ).sort("creado_en", -1).limit(10).to_list(10)
        recent_items = []
        for e in recent:
            ex = _serialize_doc(e)
            recent_items.append({
                "id": ex["id"],
                "nombre": ex.get("nombre_examen", ""),
                "categoria": ex.get("categoria_codigo", ""),
                "estado": ex.get("estado", ""),
                "fecha": ex.get("fecha_realizacion", ex.get("creado_en", "")),
                "paciente_id": ex.get("paciente_id", ""),
            })

        # AI-processed count
        ai_processed = await db["salud_medical_exams"].count_documents(
            {"eliminado": {"$ne": True}, "procesado_por_ia": True}
        )

        return {
            "total_examenes": total,
            "por_categoria": by_category,
            "por_estado": by_status,
            "alertas_activas": alertas_activas,
            "procesados_por_ia": ai_processed,
            "actividad_reciente": recent_items,
        }

    @staticmethod
    async def get_patient_analytics(paciente_id: str) -> dict:
        """Detailed exam analytics for a specific patient."""
        db = get_db()
        if db is None:
            return {}

        base_query = {"paciente_id": paciente_id, "eliminado": {"$ne": True}}

        total = await db["salud_medical_exams"].count_documents(base_query)
        completados = await db["salud_medical_exams"].count_documents({**base_query, "estado": "completado"})
        validados = await db["salud_medical_exams"].count_documents({**base_query, "estado": "validado"})
        pendientes = await db["salud_medical_exams"].count_documents(
            {**base_query, "estado": {"$in": ["solicitado", "programado", "en_proceso"]}}
        )

        # By category
        cat_pipeline = [
            {"$match": base_query},
            {"$group": {"_id": "$categoria_codigo", "count": {"$sum": 1}}},
        ]
        by_category = {}
        async for item in db["salud_medical_exams"].aggregate(cat_pipeline):
            by_category[item["_id"] or "sin_categoria"] = item["count"]

        # Alert stats
        alertas_activas = await db["salud_exam_alerts"].count_documents(
            {"paciente_id": paciente_id, "resuelta": False}
        )
        alertas_criticas = await db["salud_exam_alerts"].count_documents(
            {"paciente_id": paciente_id, "resuelta": False, "severidad": "critica"}
        )

        # Total results
        total_resultados = await db["salud_exam_results"].count_documents({"paciente_id": paciente_id})

        # Abnormal results
        abnormal_count = await db["salud_exam_results"].count_documents(
            {"paciente_id": paciente_id, "estado_valor": {"$in": ["alto", "bajo", "critico_alto", "critico_bajo"]}}
        )

        # Parameters with multiple measurements (trending)
        trend_pipeline = [
            {"$match": {"paciente_id": paciente_id}},
            {"$group": {"_id": "$parametro_codigo", "count": {"$sum": 1}, "nombre": {"$first": "$parametro_nombre"}}},
            {"$match": {"count": {"$gt": 1}}},
            {"$sort": {"count": -1}},
            {"$limit": 10},
        ]
        trending_params = []
        async for item in db["salud_exam_results"].aggregate(trend_pipeline):
            trending_params.append({
                "parametro": item["_id"],
                "nombre": item["nombre"],
                "mediciones": item["count"],
            })

        # Last exam date
        ultimo = await db["salud_medical_exams"].find_one(base_query, sort=[("fecha_realizacion", -1)])
        ultima_fecha = None
        if ultimo:
            ultima_fecha = ultimo.get("fecha_realizacion", ultimo.get("creado_en"))

        return {
            "total_examenes": total,
            "completados": completados,
            "validados": validados,
            "pendientes": pendientes,
            "por_categoria": by_category,
            "alertas_activas": alertas_activas,
            "alertas_criticas": alertas_criticas,
            "total_resultados": total_resultados,
            "resultados_anormales": abnormal_count,
            "parametros_con_tendencia": trending_params,
            "ultima_fecha_examen": ultima_fecha,
        }


# ===========================================================================
# AlertEngine
# ===========================================================================

class AlertEngine:
    """Generates alerts when results are outside critical ranges."""

    @staticmethod
    async def check_single_result(exam_id: str, result: dict, valores_criticos: Optional[dict] = None) -> Optional[dict]:
        """Check a single result and generate an alert if critical."""
        db = get_db()
        if db is None:
            return None

        estado = result.get("estado_valor", "")
        if estado not in ("critico_bajo", "critico_alto", "bajo", "alto"):
            return None

        severidad_map = {
            "critico_bajo": "critica",
            "critico_alto": "critica",
            "bajo": "moderada",
            "alto": "moderada",
        }

        mensaje_map = {
            "critico_bajo": f"{result.get('parametro_nombre', '')} con valor CRITICAMENTE BAJO: {result.get('valor')} {result.get('unidad', '')}",
            "critico_alto": f"{result.get('parametro_nombre', '')} con valor CRITICAMENTE ALTO: {result.get('valor')} {result.get('unidad', '')}",
            "bajo": f"{result.get('parametro_nombre', '')} por debajo del rango normal: {result.get('valor')} {result.get('unidad', '')}",
            "alto": f"{result.get('parametro_nombre', '')} por encima del rango normal: {result.get('valor')} {result.get('unidad', '')}",
        }

        valor_critico = None
        if valores_criticos and estado == "critico_bajo":
            valor_critico = valores_criticos.get("critico_bajo")
        elif valores_criticos and estado == "critico_alto":
            valor_critico = valores_criticos.get("critico_alto")

        # Get paciente_id from exam
        exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(exam_id)}) if exam_id else None
        paciente_id = exam.get("paciente_id") if exam else result.get("paciente_id")

        alert_doc = {
            "examen_id": exam_id,
            "paciente_id": paciente_id,
            "resultado_id": result.get("id"),
            "parametro_codigo": result.get("parametro_codigo"),
            "parametro_nombre": result.get("parametro_nombre"),
            "tipo_alerta": estado,
            "severidad": severidad_map.get(estado, "informativa"),
            "mensaje": mensaje_map.get(estado, ""),
            "valor": result.get("valor"),
            "rango_min": result.get("rango_min"),
            "rango_max": result.get("rango_max"),
            "valor_critico": valor_critico,
            "resuelta": False,
            "creado_en": _now_iso(),
        }

        res = await db["salud_exam_alerts"].insert_one(alert_doc)
        alert_doc["_id"] = res.inserted_id
        return _serialize_doc(alert_doc)

    @staticmethod
    async def check_and_generate_alerts(exam_id: str) -> List[dict]:
        """Check all results of an exam and generate alerts as needed."""
        db = get_db()
        if db is None:
            return []

        # Remove old non-resolved alerts for this exam
        await db["salud_exam_alerts"].delete_many({"examen_id": exam_id, "resuelta": False})

        results = await ExamService.list_results(exam_id)
        alerts = []
        for r in results:
            estado = r.get("estado_valor", "")
            if estado in ("critico_bajo", "critico_alto", "bajo", "alto"):
                valores_criticos = None
                param = await db["salud_exam_parameter_catalog"].find_one({"codigo": r.get("parametro_codigo")})
                if param:
                    valores_criticos = param.get("valores_criticos")
                alert = await AlertEngine.check_single_result(exam_id, r, valores_criticos)
                if alert:
                    alerts.append(alert)
        return alerts

    @staticmethod
    async def get_exam_alerts(exam_id: str) -> List[dict]:
        db = get_db()
        if db is None:
            return []
        cursor = db["salud_exam_alerts"].find({"examen_id": exam_id}).sort("creado_en", -1)
        return [_serialize_doc(a) async for a in cursor]

    @staticmethod
    async def get_patient_exam_alerts(paciente_id: str) -> List[dict]:
        db = get_db()
        if db is None:
            return []
        cursor = (
            db["salud_exam_alerts"]
            .find({"paciente_id": paciente_id, "resuelta": False})
            .sort("creado_en", -1)
        )
        return [_serialize_doc(a) async for a in cursor]

    @staticmethod
    async def check_medication_interactions(exam_id: str, paciente_id: str):
        """Check if exam results interact with patient's current medications."""
        db = get_db()
        if db is None:
            return []

        # Get patient medications
        meds = await db["salud_medicamentos"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}, "estado": "activo"}
        ).to_list(50)

        if not meds:
            return []

        # Get exam results
        results = await db["salud_exam_results"].find({"examen_id": exam_id}).to_list(100)

        # Known interactions (simplified - expandable)
        KNOWN_INTERACTIONS = {
            "warfarina": {"inr": "INR elevado puede indicar sobredosis de warfarina", "alt": "Monitorear hepatotoxicidad"},
            "metformina": {"creatinina": "Creatinina elevada - evaluar ajuste de dosis de metformina", "lactato": "Riesgo de acidosis lactica"},
            "enalapril": {"potasio": "IECA puede elevar potasio - monitorear hiperkalemia", "creatinina": "Monitorear funcion renal con IECA"},
            "losartan": {"potasio": "ARA-II puede elevar potasio", "creatinina": "Monitorear funcion renal"},
            "atorvastatina": {"alt": "Monitorear transaminasas con estatinas", "ast": "Monitorear transaminasas", "cpk": "Riesgo de rabdomiolisis"},
            "levotiroxina": {"tsh": "Ajustar dosis segun TSH"},
            "insulina": {"glicemia": "Monitorear glicemia con insulina", "hemoglobina_glicosilada": "Evaluar control glicemico"},
            "furosemida": {"sodio": "Monitorear hiponatremia", "potasio": "Monitorear hipokalemia con diureticos"},
            "amiodarona": {"tsh": "Amiodarona puede alterar funcion tiroidea", "t4_libre": "Monitorear T4 libre"},
            "litio": {"tsh": "Litio puede causar hipotiroidismo", "creatinina": "Monitorear funcion renal"},
        }

        interaction_alerts = []

        for med in meds:
            med_name = (med.get("nombre_medicamento") or med.get("nombre", "")).lower()

            for drug_key, param_interactions in KNOWN_INTERACTIONS.items():
                if drug_key in med_name:
                    for result in results:
                        param_code = (result.get("parametro_codigo") or "").lower()
                        if param_code in param_interactions and result.get("estado_valor") in ("alto", "critico_alto", "bajo", "critico_bajo"):
                            interaction_alerts.append({
                                "nivel": "warning",
                                "tipo_alerta": "interaccion_medicamento",
                                "titulo": f"Interaccion: {med.get('nombre_medicamento', med.get('nombre', ''))} + {result.get('parametro_nombre', '')}",
                                "mensaje": param_interactions[param_code],
                                "contexto": {
                                    "medicamento": med.get("nombre_medicamento", med.get("nombre", "")),
                                    "parametro": result.get("parametro_nombre", ""),
                                    "valor": result.get("valor"),
                                    "estado": result.get("estado_valor"),
                                }
                            })

        # Store interaction alerts
        now = _now_iso()
        for alert in interaction_alerts:
            alert_doc = {
                "examen_id": exam_id,
                "paciente_id": paciente_id,
                "nivel": alert["nivel"],
                "tipo_alerta": alert["tipo_alerta"],
                "titulo": alert["titulo"],
                "mensaje": alert["mensaje"],
                "contexto": alert.get("contexto", {}),
                "estado": "activa",
                "creado_en": now,
            }
            await db["salud_exam_alerts"].insert_one(alert_doc)

        return interaction_alerts


# ===========================================================================
# Patient-level Exam Files & Multi-Exam AI Analysis
# ===========================================================================

class PatientExamService:
    """Operations across multiple exams for a patient."""

    @staticmethod
    async def get_patient_exam_files(paciente_id: str) -> List[dict]:
        """Return all exam files for a patient, enriched with exam metadata."""
        db = get_db()
        if db is None:
            return []

        # Get all exam IDs for this patient
        exams = await db["salud_medical_exams"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}},
            {"_id": 1, "nombre_examen": 1, "fecha_realizacion": 1}
        ).to_list(100)

        exam_map = {}
        exam_ids = []
        for e in exams:
            eid = str(e["_id"])
            exam_ids.append(eid)
            exam_map[eid] = {
                "nombre_examen": e.get("nombre_examen", ""),
                "fecha": e.get("fecha_realizacion", ""),
            }

        if not exam_ids:
            return []

        files = await db["salud_exam_files"].find(
            {"examen_id": {"$in": exam_ids}}
        ).sort("creado_en", -1).to_list(200)

        result = []
        for f in files:
            doc = _serialize_doc(f)
            exam_info = exam_map.get(doc.get("examen_id", ""), {})
            doc["nombre_examen"] = exam_info.get("nombre_examen", "")
            doc["fecha_examen"] = exam_info.get("fecha", "")
            # Don't include heavy fields in listing
            doc.pop("texto_extraido", None)
            doc.pop("data_b64", None)
            result.append(doc)

        return result

    @staticmethod
    async def analyze_multiple_exams(paciente_id: str, exam_ids: list, pregunta: str = "") -> dict:
        """Analyze multiple exams with AI, including RAG context."""
        db = get_db()
        if db is None:
            return {"error": "No database"}

        # Get patient info
        paciente = await db["salud_pacientes"].find_one({"_id": ObjectId(paciente_id)})
        paciente_info = ""
        if paciente:
            paciente_info = f"Paciente: {paciente.get('primer_nombre', '')} {paciente.get('primer_apellido', '')}, "
            paciente_info += f"Edad: {paciente.get('edad_calculada', '?')}, Sexo: {paciente.get('sexo_biologico', '?')}"

        # Get all results for selected exams
        all_results = []
        exam_summaries = []
        for eid in exam_ids:
            try:
                exam = await db["salud_medical_exams"].find_one({"_id": ObjectId(eid)})
            except Exception:
                continue
            if not exam:
                continue

            results = await db["salud_exam_results"].find({"examen_id": eid}).to_list(100)

            exam_text = f"\n--- {exam.get('nombre_examen', 'Examen')} ({exam.get('fecha_realizacion', '')}) ---\n"
            for r in results:
                estado = r.get("estado_valor", "")
                flag = " ⚠" if estado in ("alto", "critico_alto", "bajo", "critico_bajo") else ""
                exam_text += f"  {r.get('parametro_nombre', '')}: {r.get('valor', '')} {r.get('unidad', '')} (ref: {r.get('rango_min', '')}-{r.get('rango_max', '')}) [{estado}]{flag}\n"

            if exam.get("resumen_ia"):
                exam_text += f"  Resumen IA: {exam['resumen_ia']}\n"

            exam_summaries.append(exam_text)
            all_results.extend(results)

        # Get medications and allergies
        meds = await db["salud_medicamentos"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).to_list(20)
        alergias = await db["salud_alergias"].find(
            {"paciente_id": paciente_id, "eliminado": {"$ne": True}}
        ).to_list(20)

        meds_text = ", ".join(
            [m.get("nombre_medicamento", m.get("nombre", "")) for m in meds]
        ) if meds else "Ninguno"
        alergias_text = ", ".join(
            [a.get("sustancia", a.get("sustancia_texto_libre", "")) for a in alergias]
        ) if alergias else "Ninguna"

        # Also get RAG context
        rag_text = ""
        try:
            from features.salud.rag.service import RAGService
            rag_context = await RAGService.get_context_for_chat(
                pregunta or "analisis de examenes medicos del paciente",
                paciente_id=paciente_id,
                max_chunks=5,
            )
            rag_text = rag_context.get("contexto", "")
        except Exception:
            rag_text = ""

        # Build prompt
        context = f"""{paciente_info}
Medicamentos actuales: {meds_text}
Alergias: {alergias_text}

EXAMENES SELECCIONADOS:
{"".join(exam_summaries)}
"""

        if rag_text:
            context += f"\nCONTEXTO DE BASE DE CONOCIMIENTO:\n{rag_text}\n"

        pregunta_final = pregunta or (
            "Realiza un analisis clinico integral de todos los examenes del paciente. "
            "Identifica: 1) Hallazgos relevantes, 2) Posibles diagnosticos, "
            "3) Valores de alerta, 4) Tendencias preocupantes, "
            "5) Recomendaciones de seguimiento. "
            "Se especifico y usa los datos proporcionados."
        )

        prompt = f"""Eres un medico especialista analizando examenes de laboratorio.

{context}

PREGUNTA/SOLICITUD: {pregunta_final}

Responde de forma clara, estructurada y profesional. Usa viñetas y secciones. Incluye valores especificos cuando sea relevante."""

        # Call DeepSeek
        from openai import AsyncOpenAI
        from config import OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_API_BASE)
        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {"role": "system", "content": "Eres un medico especialista en medicina interna con experiencia en interpretacion de examenes de laboratorio."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_tokens=3000,
        )

        analysis = response.choices[0].message.content

        return {
            "analisis": analysis,
            "examenes_analizados": len(exam_ids),
            "total_parametros": len(all_results),
            "contexto_paciente": paciente_info,
            "contexto_rag_usado": bool(rag_text),
            "prompt_usado": prompt,
        }
