"""
Salud 360 - Capa de servicios / logica de negocio para el modulo de salud.
"""
import math
from datetime import datetime, date, timezone
from typing import Any, Dict, List, Optional, Tuple

from bson import ObjectId

try:
    from db import get_db
except ImportError:
    def get_db():
        return None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    """Retorna timestamp UTC en formato ISO."""
    return datetime.now(timezone.utc).isoformat()


def _serialize_doc(doc: dict) -> dict:
    """Convierte _id de ObjectId a str y retorna copia."""
    if doc is None:
        return {}
    doc = dict(doc)
    if "_id" in doc:
        doc["id"] = str(doc["_id"])
        del doc["_id"]
    return doc


def _calculate_age(fecha_nacimiento: str | date) -> Optional[int]:
    """Calcula edad a partir de fecha de nacimiento."""
    try:
        if isinstance(fecha_nacimiento, str):
            born = date.fromisoformat(fecha_nacimiento)
        else:
            born = fecha_nacimiento
        today = date.today()
        return today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    except Exception:
        return None


def _calculate_imc(peso_kg: Optional[float], estatura_cm: Optional[float]) -> Optional[float]:
    """Calcula IMC = peso / (estatura_m^2)."""
    if peso_kg and estatura_cm and estatura_cm > 0:
        estatura_m = estatura_cm / 100
        return round(peso_kg / (estatura_m ** 2), 1)
    return None


def _build_nombre_completo(doc: dict) -> str:
    """Construye nombre completo a partir de partes."""
    parts = [
        doc.get("primer_nombre", ""),
        doc.get("segundo_nombre", ""),
        doc.get("primer_apellido", ""),
        doc.get("segundo_apellido", ""),
    ]
    return " ".join(p for p in parts if p).strip()


# ---------------------------------------------------------------------------
# PacienteService
# ---------------------------------------------------------------------------

class PacienteService:
    """Logica de negocio para la entidad Paciente."""

    COLLECTION = "salud_pacientes"

    @staticmethod
    async def create_patient(data: dict, creado_por: str = "sistema") -> dict:
        """
        Crea un nuevo paciente.
        - Valida que no exista duplicado exacto (tipo_doc + numero_doc).
        - Calcula estado y completitud.
        - Genera alertas iniciales.
        - Crea entrada de auditoria.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Verificar duplicado exacto
        existing = await db[PacienteService.COLLECTION].find_one({
            "tipo_documento": data["tipo_documento"],
            "numero_documento": data["numero_documento"],
        })
        if existing:
            raise ValueError(
                f"Ya existe un paciente con {data['tipo_documento']} {data['numero_documento']}"
            )

        now = _now_iso()

        # Convertir date a string para MongoDB
        if isinstance(data.get("fecha_nacimiento"), date):
            data["fecha_nacimiento"] = data["fecha_nacimiento"].isoformat()

        # Extract inline sub-entities before building the main document
        inline_aseguramiento = data.pop("aseguramiento", None)
        inline_alergias = data.pop("alergias", None)
        inline_condiciones = data.pop("condiciones", None)
        inline_medicamentos = data.pop("medicamentos", None)
        inline_contactos = data.pop("contactos", None)
        inline_consentimientos = data.pop("consentimientos", None)

        doc = {
            **data,
            "estado": "borrador",
            "creado_en": now,
            "actualizado_en": now,
            "creado_por": creado_por,
            "eliminado": False,
        }

        # Calcular completitud y estado
        completitud = PacienteService._calculate_completitud(doc)
        doc["completitud"] = completitud
        doc["estado"] = PacienteService._calculate_estado(doc, completitud)

        result = await db[PacienteService.COLLECTION].insert_one(doc)
        doc["_id"] = result.inserted_id
        paciente_id = str(result.inserted_id)

        # Auditoria
        await AuditoriaService.log_action(
            paciente_id=paciente_id,
            accion="crear",
            entidad="paciente",
            entidad_id=paciente_id,
            descripcion="Paciente creado",
            realizado_por=creado_por,
        )

        # ---------------------------------------------------------------
        # Insert inline sub-entities
        # ---------------------------------------------------------------
        if inline_aseguramiento:
            aseg_doc = dict(inline_aseguramiento)
            aseg_doc.update({
                "paciente_id": paciente_id,
                "vigente": True,
                "fecha_inicio": now,
                "creado_en": now,
                "actualizado_en": now,
                "creado_por": creado_por,
            })
            await db["salud_aseguramientos"].insert_one(aseg_doc)

        if inline_alergias:
            for item in inline_alergias:
                alergia_doc = dict(item)
                alergia_doc.update({
                    "paciente_id": paciente_id,
                    "confirmada": False,
                    "origen_dato": data.get("origen_dato", "manual"),
                    "creado_en": now,
                    "actualizado_en": now,
                    "creado_por": creado_por,
                    "eliminado": False,
                })
                await db["salud_alergias"].insert_one(alergia_doc)

        if inline_condiciones:
            for item in inline_condiciones:
                cond_doc = {
                    "nombre_condicion": item.get("nombre", ""),
                    "codigo_cie10": item.get("codigo_cie10"),
                    "estado": item.get("estado", "activa"),
                    "paciente_id": paciente_id,
                    "origen_dato": data.get("origen_dato", "manual"),
                    "creado_en": now,
                    "actualizado_en": now,
                    "creado_por": creado_por,
                    "eliminado": False,
                }
                await db["salud_condiciones"].insert_one(cond_doc)

        if inline_medicamentos:
            for item in inline_medicamentos:
                med_doc = {
                    "nombre_medicamento": item.get("nombre", ""),
                    "dosis": item.get("dosis"),
                    "via_administracion": item.get("via_administracion", "oral"),
                    "frecuencia": item.get("frecuencia"),
                    "fecha_inicio": item.get("fecha_inicio"),
                    "fecha_fin": item.get("fecha_fin"),
                    "estado": item.get("estado", "activo"),
                    "paciente_id": paciente_id,
                    "origen_dato": data.get("origen_dato", "manual"),
                    "creado_en": now,
                    "actualizado_en": now,
                    "creado_por": creado_por,
                    "eliminado": False,
                }
                await db["salud_medicamentos"].insert_one(med_doc)

        if inline_contactos:
            for item in inline_contactos:
                cont_doc = {
                    "nombre_completo": item.get("nombre", ""),
                    "parentesco": item.get("parentesco"),
                    "celular": item.get("celular"),
                    "correo": item.get("correo"),
                    "es_acudiente_legal": item.get("es_acudiente_legal", False),
                    "paciente_id": paciente_id,
                    "creado_en": now,
                    "actualizado_en": now,
                    "creado_por": creado_por,
                    "eliminado": False,
                }
                await db["salud_contactos"].insert_one(cont_doc)

        if inline_consentimientos:
            for item in inline_consentimientos:
                cons_doc = dict(item)
                cons_doc.update({
                    "paciente_id": paciente_id,
                    "revocado": False,
                    "creado_en": now,
                    "actualizado_en": now,
                    "creado_por": creado_por,
                })
                await db["salud_consentimientos"].insert_one(cons_doc)

        # Alertas iniciales
        edad = _calculate_age(doc.get("fecha_nacimiento"))
        if edad is not None and edad < 18:
            # Verificar si tiene acudiente
            contactos = await db["salud_contactos"].find({
                "paciente_id": paciente_id,
                "es_acudiente_legal": True,
            }).to_list(1)
            if not contactos:
                await AuditoriaService.log_action(
                    paciente_id=paciente_id,
                    accion="alerta",
                    entidad="paciente",
                    descripcion="Menor de edad sin acudiente legal registrado",
                    realizado_por="sistema",
                )

        return _serialize_doc(doc)

    @staticmethod
    async def get_patient(patient_id: str) -> Optional[dict]:
        """
        Obtiene un paciente completo con campos computados:
        edad, imc, nombre_completo, alertas.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            doc = await db[PacienteService.COLLECTION].find_one({
                "_id": ObjectId(patient_id),
                "eliminado": {"$ne": True},
            })
        except Exception:
            return None

        if not doc:
            return None

        result = _serialize_doc(doc)
        result["nombre_completo"] = _build_nombre_completo(result)
        result["edad"] = _calculate_age(result.get("fecha_nacimiento"))
        result["imc"] = _calculate_imc(result.get("peso_kg"), result.get("estatura_cm"))
        result["alertas"] = await PacienteService.calculate_alertas(patient_id)

        # Backward compat: if old doc has "celular" but not "celular_principal"
        if "celular" in result and "celular_principal" not in result:
            result["celular_principal"] = result.pop("celular")

        # ---------------------------------------------------------------
        # Load sub-entities from separate collections
        # ---------------------------------------------------------------
        pid = patient_id

        # Alergias
        alergias_docs = await db["salud_alergias"].find(
            {"paciente_id": pid, "eliminado": {"$ne": True}}
        ).sort("creado_en", -1).to_list(100)
        result["alergias"] = [_serialize_doc(a) for a in alergias_docs]

        # Condiciones (map nombre_condicion → nombre for frontend compat)
        cond_docs = await db["salud_condiciones"].find(
            {"paciente_id": pid, "eliminado": {"$ne": True}}
        ).sort("creado_en", -1).to_list(100)
        cond_list = []
        for c in cond_docs:
            cd = _serialize_doc(c)
            if "nombre_condicion" in cd and "nombre" not in cd:
                cd["nombre"] = cd["nombre_condicion"]
            cond_list.append(cd)
        result["condiciones"] = cond_list

        # Medicamentos (map nombre_medicamento → nombre for frontend compat)
        med_docs = await db["salud_medicamentos"].find(
            {"paciente_id": pid, "eliminado": {"$ne": True}}
        ).sort("creado_en", -1).to_list(100)
        med_list = []
        for m in med_docs:
            md = _serialize_doc(m)
            if "nombre_medicamento" in md and "nombre" not in md:
                md["nombre"] = md["nombre_medicamento"]
            med_list.append(md)
        result["medicamentos"] = med_list

        # Contactos
        cont_docs = await db["salud_contactos"].find(
            {"paciente_id": pid, "eliminado": {"$ne": True}}
        ).sort("creado_en", -1).to_list(50)
        result["contactos"] = [_serialize_doc(ct) for ct in cont_docs]

        # Aseguramiento vigente
        aseg_doc = await db["salud_aseguramientos"].find_one(
            {"paciente_id": pid, "vigente": True}
        )
        result["aseguramiento"] = _serialize_doc(aseg_doc) if aseg_doc else None

        # Consentimientos
        cons_docs = await db["salud_consentimientos"].find(
            {"paciente_id": pid, "revocado": {"$ne": True}}
        ).sort("creado_en", -1).to_list(50)
        result["consentimientos"] = [_serialize_doc(cs) for cs in cons_docs]

        return result

    @staticmethod
    async def update_patient(
        patient_id: str,
        data: dict,
        actualizado_por: str = "sistema",
    ) -> Optional[dict]:
        """
        Actualiza un paciente.
        - Compara valores viejos vs nuevos para auditoria.
        - Recalcula completitud y estado.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            old_doc = await db[PacienteService.COLLECTION].find_one({"_id": ObjectId(patient_id)})
        except Exception:
            return None

        if not old_doc:
            return None

        # Filtrar campos no-None
        update_fields = {k: v for k, v in data.items() if v is not None}
        if not update_fields:
            return _serialize_doc(old_doc)

        # Convertir dates a strings
        for k, v in update_fields.items():
            if isinstance(v, date):
                update_fields[k] = v.isoformat()

        update_fields["actualizado_en"] = _now_iso()

        # Registrar cambios en auditoria
        for field, new_val in update_fields.items():
            if field in ("actualizado_en",):
                continue
            old_val = old_doc.get(field)
            if old_val != new_val:
                await AuditoriaService.log_action(
                    paciente_id=patient_id,
                    accion="actualizar",
                    entidad="paciente",
                    entidad_id=patient_id,
                    campo=field,
                    valor_anterior=old_val,
                    valor_nuevo=new_val,
                    descripcion=f"Campo '{field}' actualizado",
                    realizado_por=actualizado_por,
                )

        await db[PacienteService.COLLECTION].update_one(
            {"_id": ObjectId(patient_id)},
            {"$set": update_fields},
        )

        # Recalcular completitud y estado
        updated_doc = await db[PacienteService.COLLECTION].find_one({"_id": ObjectId(patient_id)})
        completitud = PacienteService._calculate_completitud(updated_doc)
        estado = PacienteService._calculate_estado(updated_doc, completitud)
        await db[PacienteService.COLLECTION].update_one(
            {"_id": ObjectId(patient_id)},
            {"$set": {"completitud": completitud, "estado": estado}},
        )

        return await PacienteService.get_patient(patient_id)

    @staticmethod
    async def list_patients(
        search: Optional[str] = None,
        estado: Optional[str] = None,
        page: int = 1,
        limit: int = 20,
    ) -> dict:
        """
        Lista pacientes con busqueda por texto, filtro por estado y paginacion.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        query: Dict[str, Any] = {"eliminado": {"$ne": True}}

        if estado:
            query["estado"] = estado

        if search:
            search_regex = {"$regex": search, "$options": "i"}
            query["$or"] = [
                {"primer_nombre": search_regex},
                {"primer_apellido": search_regex},
                {"segundo_apellido": search_regex},
                {"numero_documento": search_regex},
            ]

        total = await db[PacienteService.COLLECTION].count_documents(query)
        skip = (page - 1) * limit
        pages = math.ceil(total / limit) if limit > 0 else 0

        cursor = (
            db[PacienteService.COLLECTION]
            .find(query)
            .sort("creado_en", -1)
            .skip(skip)
            .limit(limit)
        )
        docs = await cursor.to_list(limit)

        # Collect patient IDs to batch-lookup EPS
        serialized_docs = []
        patient_ids = []
        for doc in docs:
            d = _serialize_doc(doc)
            d["nombre_completo"] = _build_nombre_completo(d)
            d["edad"] = _calculate_age(d.get("fecha_nacimiento"))
            serialized_docs.append(d)
            patient_ids.append(d["id"])

        # Batch lookup current EPS for all patients in this page
        eps_map: Dict[str, str] = {}
        if patient_ids:
            eps_docs = await db["salud_aseguramientos"].find({
                "paciente_id": {"$in": patient_ids},
                "vigente": True,
            }).to_list(len(patient_ids))
            for edoc in eps_docs:
                eps_map[edoc["paciente_id"]] = edoc.get("eps_codigo", "")

        # Batch lookup EPS names
        eps_name_map: Dict[str, str] = {}
        if patient_ids:
            for edoc in eps_docs:
                eps_name_map[edoc["paciente_id"]] = edoc.get("eps_nombre") or edoc.get("eps_codigo", "")

        items = []
        for d in serialized_docs:
            items.append({
                "id": d["id"],
                "tipo_documento": d.get("tipo_documento", ""),
                "numero_documento": d.get("numero_documento", ""),
                "nombre_completo": d.get("nombre_completo", ""),
                "primer_nombre": d.get("primer_nombre", ""),
                "segundo_nombre": d.get("segundo_nombre"),
                "primer_apellido": d.get("primer_apellido", ""),
                "segundo_apellido": d.get("segundo_apellido"),
                "fecha_nacimiento": d.get("fecha_nacimiento", ""),
                "edad": d.get("edad"),
                "sexo_biologico": d.get("sexo_biologico", ""),
                "celular_principal": d.get("celular_principal") or d.get("celular"),
                "correo": d.get("correo"),
                "grupo_sanguineo": d.get("grupo_sanguineo"),
                "rh": d.get("rh"),
                "peso_kg": d.get("peso_kg"),
                "estatura_cm": d.get("estatura_cm"),
                "eps": eps_map.get(d["id"]),
                "eps_nombre": eps_name_map.get(d["id"]),
                "estado": d.get("estado", "borrador"),
                "foto_url": d.get("foto_url"),
                "completitud": d.get("completitud", {}),
                "creado_en": d.get("creado_en", ""),
            })

        return {
            "items": items,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": pages,
        }

    @staticmethod
    async def check_duplicates(
        tipo_documento: str,
        numero_documento: str,
        nombre: Optional[str] = None,
    ) -> List[dict]:
        """
        Busca posibles duplicados por documento exacto o por nombre similar.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        results = []

        # Duplicado exacto por documento
        docs = await db[PacienteService.COLLECTION].find({
            "tipo_documento": tipo_documento,
            "numero_documento": numero_documento,
            "eliminado": {"$ne": True},
        }).to_list(10)

        for doc in docs:
            d = _serialize_doc(doc)
            results.append({
                "id": d["id"],
                "tipo_documento": d.get("tipo_documento", ""),
                "numero_documento": d.get("numero_documento", ""),
                "nombre_completo": _build_nombre_completo(d),
                "fecha_nacimiento": d.get("fecha_nacimiento", ""),
                "coincidencia": "documento_exacto",
            })

        # Duplicado por nombre similar (si se proporciona)
        if nombre and len(nombre) >= 3:
            name_regex = {"$regex": nombre, "$options": "i"}
            name_docs = await db[PacienteService.COLLECTION].find({
                "$or": [
                    {"primer_nombre": name_regex},
                    {"primer_apellido": name_regex},
                ],
                "eliminado": {"$ne": True},
            }).to_list(10)

            existing_ids = {r["id"] for r in results}
            for doc in name_docs:
                d = _serialize_doc(doc)
                if d["id"] not in existing_ids:
                    results.append({
                        "id": d["id"],
                        "tipo_documento": d.get("tipo_documento", ""),
                        "numero_documento": d.get("numero_documento", ""),
                        "nombre_completo": _build_nombre_completo(d),
                        "fecha_nacimiento": d.get("fecha_nacimiento", ""),
                        "coincidencia": "nombre_similar",
                    })

        return results

    @staticmethod
    def _calculate_completitud(doc: dict) -> dict:
        """Calcula que secciones del perfil estan completas."""
        return {
            "datos_basicos": all([
                doc.get("tipo_documento"),
                doc.get("numero_documento"),
                doc.get("primer_nombre"),
                doc.get("primer_apellido"),
                doc.get("fecha_nacimiento"),
                doc.get("sexo_biologico"),
            ]),
            "contacto": any([
                doc.get("celular_principal"),
                doc.get("celular"),
                doc.get("correo"),
            ]),
            "ubicacion": any([
                doc.get("direccion"),
                doc.get("municipio"),
            ]),
            "datos_fisicos": all([
                doc.get("peso_kg"),
                doc.get("estatura_cm"),
            ]),
            "grupo_sanguineo": bool(doc.get("grupo_sanguineo")),
        }

    @staticmethod
    def _calculate_estado(doc: dict, completitud: dict) -> str:
        """Determina el estado del paciente segun completitud."""
        if doc.get("estado") == "inactivo":
            return "inactivo"
        if doc.get("estado") == "verificado":
            return "verificado"

        if all(completitud.values()):
            return "perfil_completo"
        elif completitud.get("datos_basicos"):
            return "basico_completo"
        return "borrador"

    @staticmethod
    async def calculate_alertas(patient_id: str) -> List[dict]:
        """Calcula alertas activas para un paciente."""
        db = get_db()
        if db is None:
            return []

        alertas = []

        try:
            doc = await db[PacienteService.COLLECTION].find_one({"_id": ObjectId(patient_id)})
        except Exception:
            return []

        if not doc:
            return []

        # 1. Alergias severas
        alergias_severas = await db["salud_alergias"].find({
            "paciente_id": patient_id,
            "severidad": {"$in": ["severa", "anafilaxia"]},
            "eliminado": {"$ne": True},
        }).to_list(100)
        for a in alergias_severas:
            alertas.append({
                "tipo": "alergia_severa",
                "nivel": "critico",
                "mensaje": f"Alergia severa: {a.get('sustancia', 'desconocida')}",
            })

        # 2. Menor sin acudiente
        edad = _calculate_age(doc.get("fecha_nacimiento"))
        if edad is not None and edad < 18:
            acudientes = await db["salud_contactos"].find({
                "paciente_id": patient_id,
                "es_acudiente_legal": True,
                "eliminado": {"$ne": True},
            }).to_list(1)
            if not acudientes:
                alertas.append({
                    "tipo": "menor_sin_acudiente",
                    "nivel": "alto",
                    "mensaje": "Paciente menor de edad sin acudiente legal registrado",
                })

        # 3. Sin EPS vigente
        eps_vigente = await db["salud_aseguramientos"].find({
            "paciente_id": patient_id,
            "vigente": True,
        }).to_list(1)
        if not eps_vigente:
            alertas.append({
                "tipo": "sin_eps_vigente",
                "nivel": "medio",
                "mensaje": "Paciente no tiene EPS vigente registrada",
            })

        # 4. Consentimiento pendiente
        consentimientos = await db["salud_consentimientos"].find({
            "paciente_id": patient_id,
            "tipo_consentimiento": "tratamiento_datos",
            "aceptado": True,
            "revocado": {"$ne": True},
        }).to_list(1)
        if not consentimientos:
            alertas.append({
                "tipo": "consentimiento_pendiente",
                "nivel": "medio",
                "mensaje": "Consentimiento de tratamiento de datos pendiente",
            })

        return alertas

    @staticmethod
    async def get_timeline(
        patient_id: str,
        limit: int = 50,
        offset: int = 0,
    ) -> List[dict]:
        """Obtiene la linea de tiempo del paciente combinando auditorias."""
        db = get_db()
        if db is None:
            return []

        cursor = (
            db["salud_auditoria"]
            .find({"paciente_id": patient_id})
            .sort("fecha", -1)
            .skip(offset)
            .limit(limit)
        )
        entries = await cursor.to_list(limit)

        timeline = []
        for entry in entries:
            e = _serialize_doc(entry)

            # Determinar icono segun entidad
            iconos = {
                "paciente": "user",
                "contacto": "users",
                "aseguramiento": "shield",
                "alergia": "alert-triangle",
                "condicion": "activity",
                "medicamento": "pill",
                "antecedente": "clock",
                "consentimiento": "file-text",
                "adjunto": "paperclip",
            }

            timeline.append({
                "id": e.get("id", ""),
                "paciente_id": patient_id,
                "tipo": e.get("accion", ""),
                "titulo": e.get("descripcion", e.get("accion", "")),
                "descripcion": e.get("descripcion"),
                "fecha": e.get("fecha", ""),
                "entidad": e.get("entidad"),
                "entidad_id": e.get("entidad_id"),
                "icono": iconos.get(e.get("entidad", ""), "circle"),
            })

        return timeline


# ---------------------------------------------------------------------------
# SubentityService - CRUD generico para sub-entidades
# ---------------------------------------------------------------------------

class SubentityService:
    """CRUD generico para sub-entidades de un paciente."""

    @staticmethod
    async def add_item(
        collection_name: str,
        paciente_id: str,
        data: dict,
        creado_por: str = "sistema",
    ) -> dict:
        """Agrega un item a una coleccion de sub-entidad."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Verificar que el paciente existe
        try:
            patient = await db[PacienteService.COLLECTION].find_one({
                "_id": ObjectId(paciente_id),
                "eliminado": {"$ne": True},
            })
        except Exception:
            raise ValueError("ID de paciente invalido")

        if not patient:
            raise ValueError("Paciente no encontrado")

        now = _now_iso()

        # Convertir dates
        for k, v in data.items():
            if isinstance(v, date):
                data[k] = v.isoformat()

        doc = {
            **data,
            "paciente_id": paciente_id,
            "creado_en": now,
            "actualizado_en": now,
            "creado_por": creado_por,
            "eliminado": False,
        }

        result = await db[collection_name].insert_one(doc)
        doc["_id"] = result.inserted_id

        # Entidad nombre from collection (salud_contactos -> contacto)
        entidad = collection_name.replace("salud_", "").rstrip("s")

        await AuditoriaService.log_action(
            paciente_id=paciente_id,
            accion="crear",
            entidad=entidad,
            entidad_id=str(result.inserted_id),
            descripcion=f"{entidad.capitalize()} creado/a",
            realizado_por=creado_por,
        )

        return _serialize_doc(doc)

    @staticmethod
    async def update_item(
        collection_name: str,
        item_id: str,
        data: dict,
        actualizado_por: str = "sistema",
        paciente_id: Optional[str] = None,
    ) -> Optional[dict]:
        """Actualiza un item de sub-entidad."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            query: Dict[str, Any] = {"_id": ObjectId(item_id)}
        except Exception:
            return None

        if paciente_id:
            query["paciente_id"] = paciente_id

        old_doc = await db[collection_name].find_one(query)
        if not old_doc:
            return None

        update_fields = {k: v for k, v in data.items() if v is not None}
        if not update_fields:
            return _serialize_doc(old_doc)

        for k, v in update_fields.items():
            if isinstance(v, date):
                update_fields[k] = v.isoformat()

        update_fields["actualizado_en"] = _now_iso()

        entidad = collection_name.replace("salud_", "").rstrip("s")
        pid = paciente_id or str(old_doc.get("paciente_id", ""))

        # Auditoria por campo
        for field, new_val in update_fields.items():
            if field in ("actualizado_en",):
                continue
            old_val = old_doc.get(field)
            if old_val != new_val:
                await AuditoriaService.log_action(
                    paciente_id=pid,
                    accion="actualizar",
                    entidad=entidad,
                    entidad_id=item_id,
                    campo=field,
                    valor_anterior=old_val,
                    valor_nuevo=new_val,
                    descripcion=f"{entidad.capitalize()}: campo '{field}' actualizado",
                    realizado_por=actualizado_por,
                )

        await db[collection_name].update_one(
            {"_id": ObjectId(item_id)},
            {"$set": update_fields},
        )

        updated = await db[collection_name].find_one({"_id": ObjectId(item_id)})
        return _serialize_doc(updated)

    @staticmethod
    async def delete_item(
        collection_name: str,
        item_id: str,
        paciente_id: Optional[str] = None,
        eliminado_por: str = "sistema",
    ) -> bool:
        """Soft-delete de un item de sub-entidad."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            query: Dict[str, Any] = {"_id": ObjectId(item_id)}
        except Exception:
            return False

        if paciente_id:
            query["paciente_id"] = paciente_id

        doc = await db[collection_name].find_one(query)
        if not doc:
            return False

        await db[collection_name].update_one(
            {"_id": ObjectId(item_id)},
            {"$set": {"eliminado": True, "eliminado_en": _now_iso(), "eliminado_por": eliminado_por}},
        )

        entidad = collection_name.replace("salud_", "").rstrip("s")
        pid = paciente_id or str(doc.get("paciente_id", ""))

        await AuditoriaService.log_action(
            paciente_id=pid,
            accion="eliminar",
            entidad=entidad,
            entidad_id=item_id,
            descripcion=f"{entidad.capitalize()} eliminado/a",
            realizado_por=eliminado_por,
        )

        return True

    @staticmethod
    async def list_items(
        collection_name: str,
        paciente_id: str,
        filters: Optional[dict] = None,
    ) -> List[dict]:
        """Lista items de una sub-entidad para un paciente."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        query: Dict[str, Any] = {
            "paciente_id": paciente_id,
            "eliminado": {"$ne": True},
        }
        if filters:
            query.update(filters)

        docs = await db[collection_name].find(query).sort("creado_en", -1).to_list(500)
        return [_serialize_doc(d) for d in docs]


# ---------------------------------------------------------------------------
# AseguramientoService - Logica especial para historial de seguros
# ---------------------------------------------------------------------------

class AseguramientoService:
    """Manejo especial de historial de aseguramiento (EPS)."""

    COLLECTION = "salud_aseguramientos"

    @staticmethod
    async def add_aseguramiento(
        paciente_id: str,
        data: dict,
        creado_por: str = "sistema",
    ) -> dict:
        """
        Agrega un nuevo aseguramiento.
        - Cierra el vigente actual (fecha_fin, vigente=false).
        - Inserta nuevo con vigente=true.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Verificar paciente
        try:
            patient = await db[PacienteService.COLLECTION].find_one({
                "_id": ObjectId(paciente_id),
                "eliminado": {"$ne": True},
            })
        except Exception:
            raise ValueError("ID de paciente invalido")

        if not patient:
            raise ValueError("Paciente no encontrado")

        now = _now_iso()

        # Cerrar aseguramiento vigente actual
        current = await db[AseguramientoService.COLLECTION].find_one({
            "paciente_id": paciente_id,
            "vigente": True,
        })
        if current:
            await db[AseguramientoService.COLLECTION].update_one(
                {"_id": current["_id"]},
                {"$set": {
                    "vigente": False,
                    "fecha_fin": now,
                    "actualizado_en": now,
                }},
            )
            await AuditoriaService.log_action(
                paciente_id=paciente_id,
                accion="actualizar",
                entidad="aseguramiento",
                entidad_id=str(current["_id"]),
                campo="vigente",
                valor_anterior=True,
                valor_nuevo=False,
                descripcion="Aseguramiento anterior cerrado por nuevo registro",
                realizado_por=creado_por,
            )

        # Convertir dates
        for k, v in data.items():
            if isinstance(v, date):
                data[k] = v.isoformat()

        doc = {
            **data,
            "paciente_id": paciente_id,
            "vigente": True,
            "fecha_inicio": now,
            "creado_en": now,
            "actualizado_en": now,
            "creado_por": creado_por,
        }

        result = await db[AseguramientoService.COLLECTION].insert_one(doc)
        doc["_id"] = result.inserted_id

        await AuditoriaService.log_action(
            paciente_id=paciente_id,
            accion="crear",
            entidad="aseguramiento",
            entidad_id=str(result.inserted_id),
            descripcion=f"Nuevo aseguramiento: {data.get('eps_nombre', '')} ({data.get('regimen', '')})",
            realizado_por=creado_por,
        )

        return _serialize_doc(doc)


# ---------------------------------------------------------------------------
# AuditoriaService
# ---------------------------------------------------------------------------

class AuditoriaService:
    """Servicio de auditoria para registrar acciones sobre el paciente."""

    COLLECTION = "salud_auditoria"

    @staticmethod
    async def log_action(
        paciente_id: str,
        accion: str,
        entidad: str,
        entidad_id: Optional[str] = None,
        campo: Optional[str] = None,
        valor_anterior: Any = None,
        valor_nuevo: Any = None,
        descripcion: Optional[str] = None,
        realizado_por: str = "sistema",
    ) -> None:
        """Registra una accion en el log de auditoria."""
        db = get_db()
        if db is None:
            return

        doc = {
            "paciente_id": paciente_id,
            "accion": accion,
            "entidad": entidad,
            "entidad_id": entidad_id,
            "campo": campo,
            "valor_anterior": valor_anterior,
            "valor_nuevo": valor_nuevo,
            "descripcion": descripcion,
            "realizado_por": realizado_por,
            "fecha": _now_iso(),
        }

        try:
            await db[AuditoriaService.COLLECTION].insert_one(doc)
        except Exception:
            pass  # No falla el flujo principal si la auditoria falla

    @staticmethod
    async def get_audit_log(
        paciente_id: str,
        limit: int = 50,
        offset: int = 0,
    ) -> List[dict]:
        """Obtiene el log de auditoria de un paciente."""
        db = get_db()
        if db is None:
            return []

        cursor = (
            db[AuditoriaService.COLLECTION]
            .find({"paciente_id": paciente_id})
            .sort("fecha", -1)
            .skip(offset)
            .limit(limit)
        )
        docs = await cursor.to_list(limit)
        return [_serialize_doc(d) for d in docs]
