"""
Modulo Financiero - Capa de servicio / logica de negocio.
"""
import math
from datetime import datetime, timezone
from bson import ObjectId

from db import get_db


COLLECTION = "financiero_registros"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _serialize_doc(doc: dict) -> dict:
    if doc is None:
        return doc
    doc["id"] = str(doc.pop("_id"))
    return doc


class FinancieroService:

    # ---- CREATE ----
    @staticmethod
    async def create_registro(data: dict, creado_por: str = "sistema") -> dict:
        db = get_db()
        doc = {
            **data,
            "estado": "pendiente",
            "comprobante_url": None,
            "created_by": creado_por,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        result = await db[COLLECTION].insert_one(doc)
        created = await db[COLLECTION].find_one({"_id": result.inserted_id})
        return _serialize_doc(created)

    # ---- READ (list) ----
    @staticmethod
    async def list_registros(
        tipo: str | None = None,
        categoria: str | None = None,
        estado: str | None = None,
        fecha_desde: str | None = None,
        fecha_hasta: str | None = None,
        search: str | None = None,
        page: int = 1,
        limit: int = 20,
    ) -> dict:
        db = get_db()
        query: dict = {}
        if tipo:
            query["tipo"] = tipo
        if categoria:
            query["categoria"] = categoria
        if estado:
            query["estado"] = estado
        if fecha_desde or fecha_hasta:
            fecha_q: dict = {}
            if fecha_desde:
                fecha_q["$gte"] = fecha_desde
            if fecha_hasta:
                fecha_q["$lte"] = fecha_hasta
            query["fecha"] = fecha_q
        if search:
            query["$or"] = [
                {"descripcion": {"$regex": search, "$options": "i"}},
                {"proveedor_beneficiario": {"$regex": search, "$options": "i"}},
                {"referencia": {"$regex": search, "$options": "i"}},
                {"plataforma_servicio": {"$regex": search, "$options": "i"}},
            ]

        total = await db[COLLECTION].count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            db[COLLECTION]
            .find(query)
            .sort("fecha", -1)
            .skip(skip)
            .limit(limit)
        )
        items = [_serialize_doc(doc) async for doc in cursor]
        return {
            "items": items,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": math.ceil(total / limit) if total else 0,
        }

    # ---- READ (single) ----
    @staticmethod
    async def get_registro(registro_id: str) -> dict | None:
        db = get_db()
        doc = await db[COLLECTION].find_one({"_id": ObjectId(registro_id)})
        return _serialize_doc(doc) if doc else None

    # ---- UPDATE ----
    @staticmethod
    async def update_registro(registro_id: str, data: dict) -> dict | None:
        db = get_db()
        data["updated_at"] = _now_iso()
        await db[COLLECTION].update_one(
            {"_id": ObjectId(registro_id)},
            {"$set": data},
        )
        doc = await db[COLLECTION].find_one({"_id": ObjectId(registro_id)})
        return _serialize_doc(doc) if doc else None

    # ---- UPDATE estado ----
    @staticmethod
    async def patch_estado(registro_id: str, estado: str) -> dict | None:
        db = get_db()
        await db[COLLECTION].update_one(
            {"_id": ObjectId(registro_id)},
            {"$set": {"estado": estado, "updated_at": _now_iso()}},
        )
        doc = await db[COLLECTION].find_one({"_id": ObjectId(registro_id)})
        return _serialize_doc(doc) if doc else None

    # ---- DELETE (soft) ----
    @staticmethod
    async def delete_registro(registro_id: str) -> bool:
        db = get_db()
        result = await db[COLLECTION].update_one(
            {"_id": ObjectId(registro_id)},
            {"$set": {"estado": "anulado", "updated_at": _now_iso()}},
        )
        return result.modified_count > 0

    # ---- UPLOAD comprobante ----
    @staticmethod
    async def set_comprobante(registro_id: str, url: str) -> dict | None:
        db = get_db()
        await db[COLLECTION].update_one(
            {"_id": ObjectId(registro_id)},
            {"$set": {"comprobante_url": url, "updated_at": _now_iso()}},
        )
        doc = await db[COLLECTION].find_one({"_id": ObjectId(registro_id)})
        return _serialize_doc(doc) if doc else None

    # ---- STATS / RESUMEN ----
    @staticmethod
    async def get_resumen(fecha_desde: str | None = None, fecha_hasta: str | None = None) -> dict:
        db = get_db()
        match_stage: dict = {"estado": {"$ne": "anulado"}}
        if fecha_desde or fecha_hasta:
            fecha_q: dict = {}
            if fecha_desde:
                fecha_q["$gte"] = fecha_desde
            if fecha_hasta:
                fecha_q["$lte"] = fecha_hasta
            match_stage["fecha"] = fecha_q

        pipeline = [
            {"$match": match_stage},
            {
                "$group": {
                    "_id": "$tipo",
                    "total": {"$sum": "$monto"},
                    "count": {"$sum": 1},
                }
            },
        ]
        cursor = db[COLLECTION].aggregate(pipeline)
        result = {r["_id"]: {"total": r["total"], "count": r["count"]} async for r in cursor}

        ingresos = result.get("ingreso", {"total": 0, "count": 0})
        gastos = result.get("gasto", {"total": 0, "count": 0})
        pasivos = result.get("pasivo", {"total": 0, "count": 0})

        return {
            "ingresos": ingresos,
            "gastos": gastos,
            "pasivos": pasivos,
            "balance": ingresos["total"] - gastos["total"],
        }

    # ---- GASTOS por categoria ----
    @staticmethod
    async def get_gastos_por_categoria(
        fecha_desde: str | None = None,
        fecha_hasta: str | None = None,
    ) -> list:
        db = get_db()
        match_stage: dict = {"tipo": "gasto", "estado": {"$ne": "anulado"}}
        if fecha_desde or fecha_hasta:
            fecha_q: dict = {}
            if fecha_desde:
                fecha_q["$gte"] = fecha_desde
            if fecha_hasta:
                fecha_q["$lte"] = fecha_hasta
            match_stage["fecha"] = fecha_q

        pipeline = [
            {"$match": match_stage},
            {
                "$group": {
                    "_id": "$categoria",
                    "total": {"$sum": "$monto"},
                    "count": {"$sum": 1},
                }
            },
            {"$sort": {"total": -1}},
        ]
        cursor = db[COLLECTION].aggregate(pipeline)
        return [
            {"categoria": r["_id"], "total": r["total"], "count": r["count"]}
            async for r in cursor
        ]

    # ---- MOVIMIENTOS por mes (para grafico) ----
    @staticmethod
    async def get_movimientos_por_mes(year: int | None = None) -> list:  # noqa: C901
        db = get_db()
        if not year:
            year = datetime.now(timezone.utc).year

        match_stage: dict = {
            "estado": {"$ne": "anulado"},
            "fecha": {"$gte": f"{year}-01-01", "$lte": f"{year}-12-31"},
        }

        pipeline = [
            {"$match": match_stage},
            {
                "$group": {
                    "_id": {
                        "mes": {"$substr": ["$fecha", 0, 7]},
                        "tipo": "$tipo",
                    },
                    "total": {"$sum": "$monto"},
                }
            },
            {"$sort": {"_id.mes": 1}},
        ]
        cursor = db[COLLECTION].aggregate(pipeline)
        results: list = []
        async for r in cursor:
            results.append({
                "mes": r["_id"]["mes"],
                "tipo": r["_id"]["tipo"],
                "total": r["total"],
            })
        return results


# ================================================================
#  SOLICITUDES DE COMPRA / PLAN DE ADQUISICIONES
# ================================================================

SOLICITUDES_COLLECTION = "financiero_solicitudes"


class SolicitudCompraService:

    @staticmethod
    async def create(data: dict, solicitado_por: str = "sistema") -> dict:
        db = get_db()
        doc = {
            **data,
            "estado": "pendiente",
            "solicitado_por": solicitado_por,
            "aprobado_por": None,
            "fecha_aprobacion": None,
            "notas_aprobacion": None,
            "registro_financiero_id": None,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
        }
        result = await db[SOLICITUDES_COLLECTION].insert_one(doc)
        created = await db[SOLICITUDES_COLLECTION].find_one({"_id": result.inserted_id})
        return _serialize_doc(created)

    @staticmethod
    async def list_solicitudes(
        estado: str | None = None,
        prioridad: str | None = None,
        search: str | None = None,
        page: int = 1,
        limit: int = 20,
    ) -> dict:
        db = get_db()
        query: dict = {}
        if estado:
            query["estado"] = estado
        if prioridad:
            query["prioridad"] = prioridad
        if search:
            query["$or"] = [
                {"titulo": {"$regex": search, "$options": "i"}},
                {"descripcion": {"$regex": search, "$options": "i"}},
                {"proveedor_sugerido": {"$regex": search, "$options": "i"}},
            ]

        total = await db[SOLICITUDES_COLLECTION].count_documents(query)
        skip = (page - 1) * limit
        cursor = (
            db[SOLICITUDES_COLLECTION]
            .find(query)
            .sort("created_at", -1)
            .skip(skip)
            .limit(limit)
        )
        items = [_serialize_doc(doc) async for doc in cursor]
        return {
            "items": items,
            "total": total,
            "page": page,
            "limit": limit,
            "total_pages": math.ceil(total / limit) if total else 0,
        }

    @staticmethod
    async def get(solicitud_id: str) -> dict | None:
        db = get_db()
        doc = await db[SOLICITUDES_COLLECTION].find_one({"_id": ObjectId(solicitud_id)})
        return _serialize_doc(doc) if doc else None

    @staticmethod
    async def update(solicitud_id: str, data: dict) -> dict | None:
        db = get_db()
        data["updated_at"] = _now_iso()
        await db[SOLICITUDES_COLLECTION].update_one(
            {"_id": ObjectId(solicitud_id)},
            {"$set": data},
        )
        doc = await db[SOLICITUDES_COLLECTION].find_one({"_id": ObjectId(solicitud_id)})
        return _serialize_doc(doc) if doc else None

    @staticmethod
    async def patch_estado(solicitud_id: str, estado: str, notas: str | None = None, aprobado_por: str = "sistema") -> dict | None:
        db = get_db()
        update: dict = {"estado": estado, "updated_at": _now_iso()}
        if notas:
            update["notas_aprobacion"] = notas
        if estado in ("aprobado", "rechazado"):
            update["aprobado_por"] = aprobado_por
            update["fecha_aprobacion"] = _now_iso()
        await db[SOLICITUDES_COLLECTION].update_one(
            {"_id": ObjectId(solicitud_id)},
            {"$set": update},
        )
        doc = await db[SOLICITUDES_COLLECTION].find_one({"_id": ObjectId(solicitud_id)})
        return _serialize_doc(doc) if doc else None

    @staticmethod
    async def delete(solicitud_id: str) -> bool:
        db = get_db()
        result = await db[SOLICITUDES_COLLECTION].update_one(
            {"_id": ObjectId(solicitud_id)},
            {"$set": {"estado": "cancelado", "updated_at": _now_iso()}},
        )
        return result.modified_count > 0
