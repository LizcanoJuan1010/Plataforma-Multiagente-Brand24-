"""
Alergias - Capa de servicios / logica de negocio del subsistema de alergias.
"""
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .seed_data import (
    ALLERGY_TYPES,
    ALLERGEN_SUBSTANCES,
    ALLERGEN_ALIASES,
    ALLERGEN_COMPONENTS,
    REACTION_TYPES,
)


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
# Collection names
# ---------------------------------------------------------------------------

COL_ALLERGY_TYPES = "salud_allergy_types"
COL_ALLERGEN_SUBSTANCES = "salud_allergen_substances"
COL_ALLERGEN_ALIASES = "salud_allergen_aliases"
COL_ALLERGEN_COMPONENTS = "salud_allergen_components"
COL_REACTION_TYPES = "salud_reaction_types"
COL_PATIENT_ALLERGIES = "salud_patient_allergies"
COL_AUDIT = "salud_auditoria"


# ===========================================================================
# CatalogService
# ===========================================================================

class CatalogService:
    """Operaciones sobre el catalogo maestro de alergenos."""

    @staticmethod
    async def seed_catalog() -> Dict[str, Any]:
        """Seed idempotente del catalogo. Retorna conteo de registros insertados."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        counts = {}

        # --- Allergy Types ---
        col = db[COL_ALLERGY_TYPES]
        existing = await col.count_documents({})
        if existing == 0:
            ts = _now_iso()
            docs = [{**t, "creado_en": ts} for t in ALLERGY_TYPES]
            await col.insert_many(docs)
            counts["allergy_types"] = len(docs)
        else:
            counts["allergy_types"] = 0

        # --- Substances ---
        col = db[COL_ALLERGEN_SUBSTANCES]
        existing = await col.count_documents({})
        if existing == 0:
            ts = _now_iso()
            docs = [{**s, "creado_en": ts} for s in ALLERGEN_SUBSTANCES]
            await col.insert_many(docs)
            counts["allergen_substances"] = len(docs)
        else:
            counts["allergen_substances"] = 0

        # --- Aliases ---
        col = db[COL_ALLERGEN_ALIASES]
        existing = await col.count_documents({})
        if existing == 0:
            ts = _now_iso()
            docs = [{**a, "creado_en": ts} for a in ALLERGEN_ALIASES]
            await col.insert_many(docs)
            counts["allergen_aliases"] = len(docs)
        else:
            counts["allergen_aliases"] = 0

        # --- Components ---
        col = db[COL_ALLERGEN_COMPONENTS]
        existing = await col.count_documents({})
        if existing == 0:
            ts = _now_iso()
            docs = [{**c, "creado_en": ts} for c in ALLERGEN_COMPONENTS]
            await col.insert_many(docs)
            counts["allergen_components"] = len(docs)
        else:
            counts["allergen_components"] = 0

        # --- Reaction Types ---
        col = db[COL_REACTION_TYPES]
        existing = await col.count_documents({})
        if existing == 0:
            ts = _now_iso()
            docs = [{**r, "creado_en": ts} for r in REACTION_TYPES]
            await col.insert_many(docs)
            counts["reaction_types"] = len(docs)
        else:
            counts["reaction_types"] = 0

        return counts

    @staticmethod
    async def get_allergy_types() -> List[dict]:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")
        cursor = db[COL_ALLERGY_TYPES].find({}).sort("orden", 1)
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def get_reaction_types() -> List[dict]:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")
        cursor = db[COL_REACTION_TYPES].find({})
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def search_substances(
        query: str = "",
        tipo: Optional[str] = None,
        limit: int = 20,
    ) -> List[dict]:
        """Busca sustancias por nombre principal, cientifico o alias."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        results: List[dict] = []

        if not query or len(query.strip()) < 2:
            # Return all or filtered by type
            filt: Dict[str, Any] = {}
            if tipo:
                filt["tipo_alergia"] = tipo
            cursor = db[COL_ALLERGEN_SUBSTANCES].find(filt).limit(limit)
            async for doc in cursor:
                d = _serialize_doc(doc)
                d["match_tipo"] = "nombre"
                d["match_texto"] = d.get("nombre_principal", "")
                results.append(d)
            return results

        q = query.strip()
        regex = {"$regex": re.escape(q), "$options": "i"}

        # 1. Search by nombre_principal
        filt = {"nombre_principal": regex}
        if tipo:
            filt["tipo_alergia"] = tipo
        cursor = db[COL_ALLERGEN_SUBSTANCES].find(filt).limit(limit)
        seen_codigos = set()
        async for doc in cursor:
            d = _serialize_doc(doc)
            d["match_tipo"] = "nombre"
            d["match_texto"] = d.get("nombre_principal", "")
            results.append(d)
            seen_codigos.add(d.get("codigo"))

        # 2. Search by nombre_cientifico
        if len(results) < limit:
            filt2 = {"nombre_cientifico": regex}
            if tipo:
                filt2["tipo_alergia"] = tipo
            cursor2 = db[COL_ALLERGEN_SUBSTANCES].find(filt2).limit(limit - len(results))
            async for doc in cursor2:
                d = _serialize_doc(doc)
                if d.get("codigo") not in seen_codigos:
                    d["match_tipo"] = "cientifico"
                    d["match_texto"] = d.get("nombre_cientifico", "")
                    results.append(d)
                    seen_codigos.add(d.get("codigo"))

        # 3. Search aliases
        if len(results) < limit:
            alias_cursor = db[COL_ALLERGEN_ALIASES].find({"alias": regex}).limit(limit * 2)
            alias_codigos = {}
            async for adoc in alias_cursor:
                sc = adoc.get("sustancia_codigo")
                if sc and sc not in seen_codigos and sc not in alias_codigos:
                    alias_codigos[sc] = adoc.get("alias", "")

            if alias_codigos:
                sub_filt: Dict[str, Any] = {"codigo": {"$in": list(alias_codigos.keys())}}
                if tipo:
                    sub_filt["tipo_alergia"] = tipo
                sub_cursor = db[COL_ALLERGEN_SUBSTANCES].find(sub_filt).limit(limit - len(results))
                async for doc in sub_cursor:
                    d = _serialize_doc(doc)
                    if d.get("codigo") not in seen_codigos:
                        d["match_tipo"] = "alias"
                        d["match_texto"] = alias_codigos.get(d.get("codigo"), "")
                        results.append(d)
                        seen_codigos.add(d.get("codigo"))

        return results[:limit]

    @staticmethod
    async def get_substance_detail(sustancia_codigo: str) -> Optional[dict]:
        """Obtiene detalle completo de una sustancia con aliases y componentes."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        doc = await db[COL_ALLERGEN_SUBSTANCES].find_one({"codigo": sustancia_codigo})
        if not doc:
            return None

        result = _serialize_doc(doc)

        # Fetch aliases
        alias_cursor = db[COL_ALLERGEN_ALIASES].find({"sustancia_codigo": sustancia_codigo})
        result["aliases"] = [_serialize_doc(a) async for a in alias_cursor]

        # Fetch components
        comp_cursor = db[COL_ALLERGEN_COMPONENTS].find({"sustancia_codigo": sustancia_codigo})
        result["componentes"] = [_serialize_doc(c) async for c in comp_cursor]

        return result


# ===========================================================================
# AllergyService
# ===========================================================================

class AllergyService:
    """CRUD y logica de negocio para alergias de pacientes."""

    @staticmethod
    async def list_patient_allergies(
        paciente_id: str,
        estado: Optional[str] = None,
        include_inactive: bool = False,
    ) -> List[dict]:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        filt: Dict[str, Any] = {"paciente_id": paciente_id, "eliminado": False}
        if estado:
            filt["estado"] = estado
        elif not include_inactive:
            filt["estado"] = {"$in": ["activa", "en_seguimiento"]}

        cursor = db[COL_PATIENT_ALLERGIES].find(filt).sort("creado_en", -1)
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def create_patient_allergy(paciente_id: str, data: dict) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Check for duplicates
        existing = await db[COL_PATIENT_ALLERGIES].find_one({
            "paciente_id": paciente_id,
            "sustancia_codigo": data.get("sustancia_codigo"),
            "eliminado": False,
            "estado": {"$ne": "descartada"},
        })
        if existing:
            raise ValueError(
                f"El paciente ya tiene registrada la alergia a {data.get('sustancia_nombre', data.get('sustancia_codigo'))}"
            )

        # Enrich with cross-reactivity from catalog
        sustancia = await db[COL_ALLERGEN_SUBSTANCES].find_one({"codigo": data.get("sustancia_codigo")})
        reactividad_cruzada = []
        if sustancia:
            reactividad_cruzada = sustancia.get("reactividad_cruzada", [])

        ts = _now_iso()
        doc = {
            "paciente_id": paciente_id,
            "sustancia_codigo": data.get("sustancia_codigo"),
            "sustancia_nombre": data.get("sustancia_nombre"),
            "tipo_alergia": data.get("tipo_alergia"),
            "severidad": data.get("severidad", "leve"),
            "estado": data.get("estado", "activa"),
            "fecha_diagnostico": data.get("fecha_diagnostico"),
            "diagnosticado_por": data.get("diagnosticado_por"),
            "fuente_informacion": data.get("fuente_informacion", "autoreporte"),
            "reacciones": [r if isinstance(r, dict) else r.dict() for r in data.get("reacciones", [])],
            "notas_clinicas": data.get("notas_clinicas"),
            "verificada": data.get("verificada", False),
            "requiere_epipen": data.get("requiere_epipen", False),
            "reactividad_cruzada": reactividad_cruzada,
            "registrado_por": data.get("registrado_por", "api_user"),
            "actualizado_por": None,
            "creado_en": ts,
            "actualizado_en": ts,
            "eliminado": False,
        }
        result = await db[COL_PATIENT_ALLERGIES].insert_one(doc)
        doc["_id"] = result.inserted_id

        # Audit
        await _audit_log(db, paciente_id, "alergia", "crear", _serialize_doc(doc))

        return _serialize_doc(doc)

    @staticmethod
    async def get_patient_allergy(paciente_id: str, allergy_id: str) -> Optional[dict]:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(allergy_id)
        except Exception:
            return None

        doc = await db[COL_PATIENT_ALLERGIES].find_one({
            "_id": oid,
            "paciente_id": paciente_id,
            "eliminado": False,
        })
        return _serialize_doc(doc) if doc else None

    @staticmethod
    async def update_patient_allergy(paciente_id: str, allergy_id: str, data: dict) -> Optional[dict]:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(allergy_id)
        except Exception:
            return None

        # Build update set - only non-None fields
        update_fields: Dict[str, Any] = {}
        allowed = [
            "severidad", "estado", "fecha_diagnostico", "diagnosticado_por",
            "fuente_informacion", "reacciones", "notas_clinicas",
            "verificada", "requiere_epipen",
        ]
        for key in allowed:
            if key in data and data[key] is not None:
                val = data[key]
                if key == "reacciones" and isinstance(val, list):
                    val = [r if isinstance(r, dict) else r.dict() for r in val]
                update_fields[key] = val

        if not update_fields:
            # Nothing to update, return current
            return await AllergyService.get_patient_allergy(paciente_id, allergy_id)

        update_fields["actualizado_en"] = _now_iso()
        update_fields["actualizado_por"] = data.get("actualizado_por", "api_user")

        result = await db[COL_PATIENT_ALLERGIES].find_one_and_update(
            {"_id": oid, "paciente_id": paciente_id, "eliminado": False},
            {"$set": update_fields},
            return_document=True,
        )
        if result:
            serialized = _serialize_doc(result)
            await _audit_log(db, paciente_id, "alergia", "actualizar", serialized)
            return serialized
        return None

    @staticmethod
    async def patch_allergy_state(paciente_id: str, allergy_id: str, data: dict) -> Optional[dict]:
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(allergy_id)
        except Exception:
            return None

        ts = _now_iso()
        update_fields = {
            "estado": data["estado"],
            "actualizado_en": ts,
            "actualizado_por": data.get("actualizado_por", "api_user"),
        }

        result = await db[COL_PATIENT_ALLERGIES].find_one_and_update(
            {"_id": oid, "paciente_id": paciente_id, "eliminado": False},
            {"$set": update_fields},
            return_document=True,
        )
        if result:
            serialized = _serialize_doc(result)
            await _audit_log(
                db, paciente_id, "alergia", "cambio_estado",
                {"allergy_id": allergy_id, "nuevo_estado": data["estado"], "motivo": data.get("motivo")},
            )
            return serialized
        return None

    @staticmethod
    async def get_active_alerts(paciente_id: str) -> List[dict]:
        """Retorna alertas activas: alergias severas, anafilaxia, con epipen, etc."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        cursor = db[COL_PATIENT_ALLERGIES].find({
            "paciente_id": paciente_id,
            "eliminado": False,
            "estado": "activa",
            "$or": [
                {"severidad": {"$in": ["severa", "anafilaxia"]}},
                {"requiere_epipen": True},
            ],
        }).sort("severidad", -1)

        alerts = []
        severity_order = {"anafilaxia": 4, "severa": 3, "moderada": 2, "leve": 1}

        async for doc in cursor:
            d = _serialize_doc(doc)

            # Determine alert level
            sev = d.get("severidad", "leve")
            if sev in ("anafilaxia",) or d.get("requiere_epipen"):
                nivel_alerta = "critical"
            elif sev == "severa":
                nivel_alerta = "warning"
            else:
                nivel_alerta = "info"

            # Look up anafilaxia flag from catalog
            sustancia = await db[COL_ALLERGEN_SUBSTANCES].find_one({"codigo": d.get("sustancia_codigo")})
            puede_anafilaxia = sustancia.get("puede_causar_anafilaxia", False) if sustancia else False

            alerts.append({
                "paciente_id": paciente_id,
                "sustancia_codigo": d.get("sustancia_codigo"),
                "sustancia_nombre": d.get("sustancia_nombre"),
                "tipo_alergia": d.get("tipo_alergia"),
                "severidad": sev,
                "requiere_epipen": d.get("requiere_epipen", False),
                "puede_causar_anafilaxia": puede_anafilaxia,
                "reactividad_cruzada": d.get("reactividad_cruzada", []),
                "nivel_alerta": nivel_alerta,
            })

        # Sort by severity desc
        alerts.sort(key=lambda a: severity_order.get(a.get("severidad", ""), 0), reverse=True)
        return alerts

    @staticmethod
    async def get_clinical_summary(paciente_id: str) -> dict:
        """Resumen clinico de alergias del paciente."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        all_allergies = await AllergyService.list_patient_allergies(
            paciente_id, include_inactive=True,
        )

        activas = [a for a in all_allergies if a.get("estado") == "activa"]
        resueltas = [a for a in all_allergies if a.get("estado") == "resuelta"]
        descartadas = [a for a in all_allergies if a.get("estado") == "descartada"]

        tiene_anafilaxia = any(a.get("severidad") == "anafilaxia" for a in activas)
        requiere_epipen = any(a.get("requiere_epipen") for a in activas)

        por_tipo: Dict[str, int] = {}
        for a in activas:
            t = a.get("tipo_alergia", "otro")
            por_tipo[t] = por_tipo.get(t, 0) + 1

        # Collect all cross-reactivity warnings
        sustancias_cruzadas = set()
        for a in activas:
            for cr in a.get("reactividad_cruzada", []):
                sustancias_cruzadas.add(cr.get("sustancia_codigo", ""))

        return {
            "paciente_id": paciente_id,
            "total_alergias": len(all_allergies),
            "activas": len(activas),
            "resueltas": len(resueltas),
            "descartadas": len(descartadas),
            "tiene_antecedente_anafilaxia": tiene_anafilaxia,
            "requiere_epipen": requiere_epipen,
            "por_tipo": por_tipo,
            "sustancias_reactividad_cruzada": list(sustancias_cruzadas),
            "alergias_activas": activas,
            "timestamp": _now_iso(),
        }


# ===========================================================================
# DetectionEngine
# ===========================================================================

class DetectionEngine:
    """Motor basico de deteccion de alergias."""

    @staticmethod
    async def detect(
        paciente_id: str,
        texto_entrada: Optional[str] = None,
        sustancia_codigos: Optional[List[str]] = None,
    ) -> dict:
        """
        Detecta posibles conflictos de alergias para un paciente.
        - texto_entrada: texto libre (nombre de medicamento, ingrediente, etc.)
        - sustancia_codigos: codigos especificos a verificar
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Get patient active allergies
        patient_allergies = await AllergyService.list_patient_allergies(paciente_id)
        if not patient_allergies:
            return {
                "paciente_id": paciente_id,
                "tiene_alertas": False,
                "nivel_maximo": "ninguno",
                "matches": [],
                "sustancias_seguras": sustancia_codigos or [],
                "timestamp": _now_iso(),
            }

        # Build lookup maps
        allergy_by_code: Dict[str, dict] = {}
        allergy_cross: Dict[str, dict] = {}  # cross-reactivity target -> source allergy
        for a in patient_allergies:
            code = a.get("sustancia_codigo", "")
            allergy_by_code[code] = a
            for cr in a.get("reactividad_cruzada", []):
                cr_code = cr.get("sustancia_codigo", "")
                if cr_code:
                    allergy_cross[cr_code] = {**a, "_cr_prob": cr.get("probabilidad", 0)}

        matches = []
        safe = []
        severity_order = {"anafilaxia": 4, "severa": 3, "moderada": 2, "leve": 1, "ninguno": 0}

        # --- Check by code ---
        if sustancia_codigos:
            for code in sustancia_codigos:
                if code in allergy_by_code:
                    a = allergy_by_code[code]
                    matches.append({
                        "sustancia_codigo": code,
                        "sustancia_nombre": a.get("sustancia_nombre", ""),
                        "tipo_match": "exacto",
                        "confianza": 1.0,
                        "detalle": f"Alergia directa registrada: {a.get('sustancia_nombre')}",
                        "alergia_paciente_id": a.get("id"),
                        "severidad": a.get("severidad"),
                    })
                elif code in allergy_cross:
                    src = allergy_cross[code]
                    prob = src.get("_cr_prob", 0)
                    matches.append({
                        "sustancia_codigo": code,
                        "sustancia_nombre": code,
                        "tipo_match": "reactividad_cruzada",
                        "confianza": prob,
                        "detalle": f"Reactividad cruzada con {src.get('sustancia_nombre')} (prob: {prob})",
                        "alergia_paciente_id": src.get("id"),
                        "severidad": src.get("severidad"),
                    })
                else:
                    safe.append(code)

        # --- Check by text ---
        if texto_entrada and len(texto_entrada.strip()) >= 2:
            text = texto_entrada.strip().lower()

            # 1. Exact name match against patient allergens
            for a in patient_allergies:
                name = (a.get("sustancia_nombre") or "").lower()
                if name and name in text or text in name:
                    if not any(m.get("sustancia_codigo") == a.get("sustancia_codigo") and m.get("tipo_match") == "exacto" for m in matches):
                        matches.append({
                            "sustancia_codigo": a.get("sustancia_codigo", ""),
                            "sustancia_nombre": a.get("sustancia_nombre", ""),
                            "tipo_match": "exacto",
                            "confianza": 0.95,
                            "detalle": f"Nombre coincide con alergia registrada: {a.get('sustancia_nombre')}",
                            "alergia_paciente_id": a.get("id"),
                            "severidad": a.get("severidad"),
                        })

            # 2. Alias match
            allergy_codes = list(allergy_by_code.keys())
            if allergy_codes:
                regex = {"$regex": re.escape(text), "$options": "i"}
                alias_cursor = db[COL_ALLERGEN_ALIASES].find({
                    "sustancia_codigo": {"$in": allergy_codes},
                    "alias": regex,
                })
                async for adoc in alias_cursor:
                    sc = adoc.get("sustancia_codigo", "")
                    if not any(m.get("sustancia_codigo") == sc for m in matches):
                        a = allergy_by_code.get(sc, {})
                        matches.append({
                            "sustancia_codigo": sc,
                            "sustancia_nombre": a.get("sustancia_nombre", sc),
                            "tipo_match": "alias",
                            "confianza": 0.85,
                            "detalle": f"Alias '{adoc.get('alias')}' coincide con alergia a {a.get('sustancia_nombre')}",
                            "alergia_paciente_id": a.get("id"),
                            "severidad": a.get("severidad"),
                        })

            # 3. Component / keyword match
            if allergy_codes:
                comp_cursor = db[COL_ALLERGEN_COMPONENTS].find({
                    "sustancia_codigo": {"$in": allergy_codes},
                    "causa_reaccion": True,
                })
                async for cdoc in comp_cursor:
                    keywords = cdoc.get("palabras_clave_etiqueta", [])
                    for kw in keywords:
                        if kw.lower() in text or text in kw.lower():
                            sc = cdoc.get("sustancia_codigo", "")
                            if not any(m.get("sustancia_codigo") == sc and m.get("tipo_match") == "componente" for m in matches):
                                a = allergy_by_code.get(sc, {})
                                matches.append({
                                    "sustancia_codigo": sc,
                                    "sustancia_nombre": a.get("sustancia_nombre", sc),
                                    "tipo_match": "componente",
                                    "confianza": 0.75,
                                    "detalle": f"Componente/derivado '{cdoc.get('nombre')}' (keyword: '{kw}') vinculado a alergia a {a.get('sustancia_nombre')}",
                                    "alergia_paciente_id": a.get("id"),
                                    "severidad": a.get("severidad"),
                                })
                            break

        # Determine max severity level
        nivel_maximo = "ninguno"
        if matches:
            max_sev = 0
            for m in matches:
                sv = severity_order.get(m.get("severidad", ""), 0)
                if sv > max_sev:
                    max_sev = sv
            for name, val in severity_order.items():
                if val == max_sev:
                    nivel_maximo = name
                    break

        return {
            "paciente_id": paciente_id,
            "tiene_alertas": len(matches) > 0,
            "nivel_maximo": nivel_maximo,
            "matches": matches,
            "sustancias_seguras": safe,
            "timestamp": _now_iso(),
        }


# ---------------------------------------------------------------------------
# Audit helper
# ---------------------------------------------------------------------------

async def _audit_log(db, paciente_id: str, entidad: str, accion: str, datos: Any) -> None:
    """Registra evento en la auditoria."""
    try:
        await db[COL_AUDIT].insert_one({
            "paciente_id": paciente_id,
            "entidad": entidad,
            "accion": accion,
            "datos": datos,
            "fecha": _now_iso(),
        })
    except Exception:
        pass  # Audit should never break the main flow
