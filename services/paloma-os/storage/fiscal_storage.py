"""
PalomaOS - Storage para datos fiscales y de contratacion.
MongoDB primary, JSON fallback si no hay conexion.
Almacena contratos de SECOP, alertas fiscales, perfiles de contratistas,
analisis diarios y reportes de denuncia.
"""
import json
import logging
import os
import tempfile
import uuid
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import FISCAL_DATA_DIR
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget

logger = logging.getLogger("paloma.fiscal_storage")

# Contadores observables — expuestos a /api/health/fiscal
_storage_stats = {
    "mongo_writes_ok": 0,
    "mongo_writes_failed": 0,
    "mongo_reads_ok": 0,
    "mongo_reads_failed": 0,
    "json_fallbacks": 0,
    "last_failure": None,
    "last_failure_type": None,
}


def get_storage_stats() -> dict:
    return dict(_storage_stats)


def _record_failure(op: str, exc: Exception):
    _storage_stats["last_failure"] = f"{op}: {str(exc)[:160]}"
    _storage_stats["last_failure_type"] = type(exc).__name__


# ---- Helpers ----

def _ensure_dir(subdir: str) -> Path:
    path = FISCAL_DATA_DIR / subdir
    path.mkdir(parents=True, exist_ok=True)
    return path


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _load_json(filepath: Path) -> list:
    if filepath.exists():
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return []
    return []


def _load_json_dict(filepath: Path) -> dict:
    if filepath.exists():
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return {}
    return {}


def _save_json(filepath: Path, data):
    """Escritura atomica: temp file + fsync + rename."""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=filepath.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(filepath))
        os.chmod(str(filepath), 0o644)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _append_json(filepath: Path, entry: dict, max_entries: int = 0):
    data = _load_json(filepath)
    data.append(entry)
    if max_entries > 0 and len(data) > max_entries:
        data = data[-max_entries:]
    _save_json(filepath, data)


# ---- Contracts ----

def save_contract(contract: dict):
    """Guarda un contrato. JSON siempre + MongoDB best-effort."""
    if "id" not in contract:
        contract["id"] = str(uuid.uuid4())[:12]
    if "collected_at" not in contract:
        contract["collected_at"] = _now_iso()
    contract["_date"] = _today_str()

    # JSON siempre
    directory = _ensure_dir("contracts")
    filepath = directory / f"{_today_str()}.json"
    _append_json(filepath, contract, max_entries=1000)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db["fiscal_contracts"].insert_one({**contract}))


async def save_contracts_batch(contracts: list[dict]):
    """Guarda batch de contratos. MongoDB primary, JSON fallback."""
    if not contracts:
        return
    for c in contracts:
        if "id" not in c:
            c["id"] = str(uuid.uuid4())[:12]
        if "collected_at" not in c:
            c["collected_at"] = _now_iso()
        c["_date"] = _today_str()

    db = get_db()
    if db is not None:
        try:
            await db["fiscal_contracts"].insert_many(contracts, ordered=False)
            _storage_stats["mongo_writes_ok"] += 1
            return
        except Exception as e:
            _storage_stats["mongo_writes_failed"] += 1
            _record_failure("save_contracts_batch", e)
            logger.exception(
                "[fiscal_storage] Mongo insert_many falló (%d contratos), "
                "cayendo a JSON fallback", len(contracts)
            )

    # JSON fallback (only if MongoDB unavailable o write falló)
    _storage_stats["json_fallbacks"] += 1
    directory = _ensure_dir("contracts")
    filepath = directory / f"{_today_str()}.json"
    existing = _load_json(filepath)
    seen_ids = {c.get("id") for c in existing}
    new_contracts = [c for c in contracts if c.get("id") not in seen_ids]
    if new_contracts:
        existing.extend(new_contracts)
        if len(existing) > 1000:
            existing = existing[-1000:]
        _save_json(filepath, existing)


def update_contract_flags(flagged_contract: dict):
    """Actualiza un contrato existente con sus anomaly_flags/score/severity."""
    update_contract_flags_batch([flagged_contract])


def update_contract_flags_batch(flagged_contracts: list[dict]):
    """Batch update: persiste anomaly_flags/score/severity. MongoDB primary, JSON fallback."""
    if not flagged_contracts:
        return
    flags_by_id: dict[str, dict] = {}
    for c in flagged_contracts:
        cid = c.get("id")
        if cid:
            flags_by_id[cid] = {
                "anomaly_flags": c.get("anomaly_flags", []),
                "anomaly_score": c.get("anomaly_score", 0),
                "anomaly_severity": c.get("anomaly_severity", "media"),
            }
    if not flags_by_id:
        return

    # JSON siempre
    directory = _ensure_dir("contracts")
    today = datetime.now(timezone.utc).date()
    for i in range(14):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        contracts = _load_json(filepath)
        modified = False
        for c in contracts:
            cid = c.get("id")
            if cid in flags_by_id:
                c.update(flags_by_id[cid])
                modified = True
        if modified:
            _save_json(filepath, contracts)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        from pymongo import UpdateOne
        ops = [
            UpdateOne({"id": cid}, {"$set": flags})
            for cid, flags in flags_by_id.items()
        ]
        mongo_fire_and_forget(db["fiscal_contracts"].bulk_write(ops, ordered=False))


async def update_contract_flags_batch_async(flagged_contracts: list[dict]):
    """MongoDB primary, JSON fallback."""
    if not flagged_contracts:
        return

    db = get_db()
    if db is not None:
        try:
            from pymongo import UpdateOne
            ops = []
            for c in flagged_contracts:
                cid = c.get("id")
                if cid:
                    ops.append(UpdateOne(
                        {"id": cid},
                        {"$set": {
                            "anomaly_flags": c.get("anomaly_flags", []),
                            "anomaly_score": c.get("anomaly_score", 0),
                            "anomaly_severity": c.get("anomaly_severity", "media"),
                        }},
                    ))
            if ops:
                await db["fiscal_contracts"].bulk_write(ops, ordered=False)
                _storage_stats["mongo_writes_ok"] += 1
            return
        except Exception as e:
            _storage_stats["mongo_writes_failed"] += 1
            _record_failure("update_contract_flags_batch_async", e)
            logger.exception(
                "[fiscal_storage] Mongo bulk_write flags falló (%d contratos)",
                len(flagged_contracts),
            )

    _storage_stats["json_fallbacks"] += 1
    update_contract_flags_batch(flagged_contracts)


def get_contracts(
    days: int = 7,
    entity: str | None = None,
    contractor_nit: str | None = None,
    min_value: float | None = None,
    limit: int = 50,
) -> list[dict]:
    """Obtiene contratos filtrados. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(
                    get_contracts_async(days, entity, contractor_nit, min_value, limit)
                )
        except Exception:
            pass
    return _get_contracts_json(days, entity, contractor_nit, min_value, limit)


async def get_contracts_async(
    days: int = 7,
    entity: str | None = None,
    contractor_nit: str | None = None,
    min_value: float | None = None,
    limit: int = 50,
) -> list[dict]:
    """MongoDB primary, JSON fallback (also falls back if MongoDB is empty)."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
            match: dict = {"collected_at": {"$gte": cutoff}}
            if entity:
                if entity.isupper():
                    match["nombre_entidad"] = entity
                else:
                    match["nombre_entidad"] = {
                        "$regex": f"^{entity}", "$options": "i"
                    }
            if contractor_nit:
                match["documento_proveedor"] = contractor_nit
            if min_value is not None:
                match["valor_del_contrato"] = {"$gte": min_value}

            # Dedup por `id` quedándonos con el más reciente. Sin esto el endpoint
            # devolvía hasta 4,661 filas duplicadas por SIIF/SPI/CHIP (IDs no
            # únicos antes del fix de normalizers).
            pipeline = [
                {"$match": match},
                {"$sort": {"collected_at": -1}},
                {"$group": {"_id": "$id", "doc": {"$first": "$$ROOT"}}},
                {"$replaceRoot": {"newRoot": "$doc"}},
                {"$sort": {"fecha_de_firma": -1}},
                {"$limit": limit},
                {"$project": {"_id": 0}},
            ]
            results = await db["fiscal_contracts"].aggregate(
                pipeline, allowDiskUse=True
            ).to_list(length=limit)
            _storage_stats["mongo_reads_ok"] += 1
            if results:
                return results
        except Exception as e:
            _storage_stats["mongo_reads_failed"] += 1
            _record_failure("get_contracts_async", e)
            logger.exception("[fiscal_storage] Mongo read fiscal_contracts falló")

    _storage_stats["json_fallbacks"] += 1
    return _get_contracts_json(days, entity, contractor_nit, min_value, limit)


def _get_contracts_json(days, entity, contractor_nit, min_value, limit) -> list[dict]:
    directory = _ensure_dir("contracts")
    all_contracts: list[dict] = []
    today = datetime.now(timezone.utc).date()
    entity_lower = entity.lower() if entity is not None else None

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        for c in _load_json(filepath):
            if entity_lower is not None and entity_lower not in c.get("nombre_entidad", "").lower():
                continue
            if contractor_nit is not None and c.get("documento_proveedor") != contractor_nit:
                continue
            if min_value is not None and float(c.get("valor_del_contrato") or 0) < min_value:
                continue
            all_contracts.append(c)

    all_contracts.sort(key=lambda c: c.get("fecha_de_firma", ""), reverse=True)
    return all_contracts[:limit]


# ---- Alerts ----

def save_fiscal_alert(alert: dict):
    """Guarda una alerta fiscal. JSON siempre + MongoDB best-effort + Telegram dispatch."""
    if "id" not in alert:
        alert["id"] = str(uuid.uuid4())[:12]
    if "created_at" not in alert:
        alert["created_at"] = _now_iso()
    alert.setdefault("severity", "info")
    alert.setdefault("title", "")
    alert.setdefault("description", "")
    alert.setdefault("contracts", [])

    # JSON siempre
    _append_json(_ensure_dir("alerts") / f"{_today_str()}.json", alert)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db["fiscal_alerts"].insert_one({**alert}))

    # Dispatch to Telegram via centralized queue (sync-safe)
    from features.alert_dispatcher import enqueue_alert
    sev = alert.get("severity", "info")
    severity_map = {"critica": "critical", "alta": "critical", "media": "warning", "baja": "info"}
    enqueue_alert({
        "title": alert.get("title", "Alerta Fiscal"),
        "message": alert.get("description", "")[:500],
        "severity": severity_map.get(sev, sev),
        "category": "fiscal",
        "timestamp": alert.get("created_at", ""),
    })


async def save_fiscal_alert_async(alert: dict):
    """MongoDB primary, JSON fallback."""
    if "id" not in alert:
        alert["id"] = str(uuid.uuid4())[:12]
    if "created_at" not in alert:
        alert["created_at"] = _now_iso()
    alert.setdefault("severity", "info")
    alert.setdefault("title", "")
    alert.setdefault("description", "")
    alert.setdefault("contracts", [])

    db = get_db()
    if db is not None:
        try:
            await db["fiscal_alerts"].insert_one(alert)
            _storage_stats["mongo_writes_ok"] += 1
        except Exception as e:
            _storage_stats["mongo_writes_failed"] += 1
            _storage_stats["json_fallbacks"] += 1
            _record_failure("save_fiscal_alert_async", e)
            logger.exception(
                "[fiscal_storage] Mongo insert_one fiscal_alerts falló (alert_id=%s)",
                alert.get("id"),
            )
            _append_json(_ensure_dir("alerts") / f"{_today_str()}.json", alert)
    else:
        # JSON fallback when no MongoDB
        _storage_stats["json_fallbacks"] += 1
        _append_json(_ensure_dir("alerts") / f"{_today_str()}.json", alert)

    # Dispatch to Telegram via centralized queue
    from features.alert_dispatcher import enqueue_alert
    sev = alert.get("severity", "info")
    severity_map = {"critica": "critical", "alta": "critical", "media": "warning", "baja": "info"}
    enqueue_alert({
        "title": alert.get("title", "Alerta Fiscal"),
        "message": alert.get("description", "")[:500],
        "severity": severity_map.get(sev, sev),
        "category": "fiscal",
        "timestamp": alert.get("created_at", ""),
    })


def get_fiscal_alerts(
    days: int = 7,
    severity: str | None = None,
    limit: int = 50,
) -> list[dict]:
    """Obtiene alertas fiscales. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(get_fiscal_alerts_async(days, severity, limit))
        except Exception:
            pass
    return _get_fiscal_alerts_json(days, severity, limit)


async def get_fiscal_alerts_async(
    days: int = 7,
    severity: str | None = None,
    limit: int = 50,
) -> list[dict]:
    """MongoDB primary, JSON fallback (also falls back if MongoDB is empty)."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
            query: dict = {"created_at": {"$gte": cutoff}}
            if severity:
                query["severity"] = severity
            cursor = db["fiscal_alerts"].find(
                query, {"_id": 0}
            ).sort("created_at", -1).limit(limit)
            results = await cursor.to_list(length=limit)
            _storage_stats["mongo_reads_ok"] += 1
            if results:
                return results
            # MongoDB sin resultados — fall through to JSON
        except Exception as e:
            _storage_stats["mongo_reads_failed"] += 1
            _record_failure("get_fiscal_alerts_async", e)
            logger.exception("[fiscal_storage] Mongo read fiscal_alerts falló")

    _storage_stats["json_fallbacks"] += 1
    return _get_fiscal_alerts_json(days, severity, limit)


def _get_fiscal_alerts_json(days, severity, limit) -> list[dict]:
    directory = _ensure_dir("alerts")
    all_alerts: list[dict] = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        for a in _load_json(filepath):
            if severity is not None and a.get("severity") != severity:
                continue
            all_alerts.append(a)

    all_alerts.sort(key=lambda a: a.get("created_at", ""), reverse=True)
    return all_alerts[:limit]


# ---- Contractors ----

def save_contractor_profile(nit: str, data: dict):
    """Guarda o actualiza perfil de contratista. JSON siempre + MongoDB best-effort."""
    data["nit"] = nit
    data["updated_at"] = _now_iso()

    # JSON siempre
    directory = _ensure_dir("contractors")
    filepath = directory / f"{nit}.json"
    existing = _load_json_dict(filepath)
    existing.update(data)
    _save_json(filepath, existing)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["fiscal_contractor_profiles"].update_one(
                {"nit": nit}, {"$set": data}, upsert=True,
            )
        )


def get_contractor_profile(nit: str) -> dict | None:
    """Obtiene el perfil de un contratista. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(
                    db["fiscal_contractor_profiles"].find_one({"nit": nit}, {"_id": 0})
                )
        except Exception as e:
            _record_failure("get_contractor_profile", e)
            logger.exception(
                "[fiscal_storage] get_contractor_profile(%s) falló", nit
            )

    # JSON fallback
    directory = _ensure_dir("contractors")
    filepath = directory / f"{nit}.json"
    if not filepath.exists():
        return None
    data = _load_json_dict(filepath)
    return data if data else None


# ---- Analysis ----

def save_analysis(analysis: dict):
    """Guarda un analisis diario. JSON siempre + MongoDB best-effort."""
    if "id" not in analysis:
        analysis["id"] = str(uuid.uuid4())[:12]
    if "analyzed_at" not in analysis:
        analysis["analyzed_at"] = _now_iso()
    analysis["_date"] = _today_str()

    # JSON siempre
    directory = _ensure_dir("analysis")
    filepath = directory / f"{_today_str()}.json"
    _append_json(filepath, analysis, max_entries=50)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db["fiscal_analysis"].insert_one({**analysis}))


# ---- Reports ----

def save_report(report: dict) -> str:
    """Guarda un reporte de denuncia. JSON siempre + MongoDB best-effort."""
    report_id = report.get("id", str(uuid.uuid4())[:12])
    report["id"] = report_id
    report["created_at"] = _now_iso()
    report["status"] = "draft"

    # JSON siempre
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    _save_json(filepath, report)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["fiscal_reports"].insert_one({**report, "_id": report_id})
        )

    return report_id


def get_fiscal_reports(limit: int = 20) -> list[dict]:
    """Lista reportes. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                async def _query():
                    cursor = db["fiscal_reports"].find(
                        {}, {"_id": 0}
                    ).sort("created_at", -1).limit(limit)
                    return await cursor.to_list(length=limit)
                return asyncio.run(_query())
        except Exception as e:
            _record_failure("get_fiscal_reports", e)
            logger.exception("[fiscal_storage] get_fiscal_reports falló")

    # JSON fallback
    _storage_stats["json_fallbacks"] += 1
    directory = _ensure_dir("reports")
    reports = []
    for filepath in sorted(directory.glob("*.json")):
        data = _load_json_dict(filepath)
        if data:
            reports.append(data)
    reports.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return reports[:limit]


def get_report(report_id: str) -> dict | None:
    """Obtiene un reporte por ID. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(
                    db["fiscal_reports"].find_one({"id": report_id}, {"_id": 0})
                )
        except Exception as e:
            _record_failure("get_report", e)
            logger.exception("[fiscal_storage] get_report(%s) falló", report_id)

    # JSON fallback
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    if not filepath.exists():
        return None
    data = _load_json_dict(filepath)
    return data if data else None


def update_report_status(report_id: str, status: str, notes: str = "") -> dict | None:
    """Actualiza el estado de un reporte. MongoDB primary, JSON fallback."""
    now = _now_iso()
    history_entry = {"status": status, "notes": notes, "changed_at": now}

    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument
                updates = {"status": status, "updated_at": now}
                if notes:
                    updates["status_notes"] = notes

                async def _update():
                    return await db["fiscal_reports"].find_one_and_update(
                        {"id": report_id},
                        {"$set": updates, "$push": {"status_history": history_entry}},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                return asyncio.run(_update())
        except Exception as e:
            _record_failure("update_report_status", e)
            logger.exception(
                "[fiscal_storage] update_report_status(%s) falló", report_id
            )

    # JSON fallback
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = status
    data["updated_at"] = now
    if notes:
        data["status_notes"] = notes

    history = data.get("status_history", [])
    history.append(history_entry)
    data["status_history"] = history

    _save_json(filepath, data)
    return data


# ---- Stats ----

def get_fiscal_stats(hours: int = 24) -> dict:
    """Estadisticas agregadas. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(get_fiscal_stats_async(hours))
        except Exception as e:
            _record_failure("get_fiscal_stats", e)
            logger.exception("[fiscal_storage] get_fiscal_stats sync wrapper falló")
    _storage_stats["json_fallbacks"] += 1
    return _get_fiscal_stats_json(hours)


async def get_fiscal_stats_async(hours: int = 24) -> dict:
    """MongoDB primary, JSON fallback (also falls back if MongoDB is empty)."""
    db = get_db()
    if db is not None:
        try:
            cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).isoformat()

            # Quick check: if MongoDB has fiscal data at all
            has_contracts = await db["fiscal_contracts"].count_documents({}, limit=1)
            if has_contracts > 0:
                # Contracts aggregation — dedup por `id`, sumando valor solo
                # del doc más reciente por id (evita inflar el valor total con
                # duplicados generados antes del fix de IDs únicos).
                pipeline = [
                    {"$match": {"collected_at": {"$gte": cutoff}}},
                    {"$sort": {"collected_at": -1}},
                    {"$group": {
                        "_id": "$id",
                        "value": {"$first": {"$toDouble": {"$ifNull": ["$valor_del_contrato", 0]}}},
                    }},
                    {"$group": {
                        "_id": None,
                        "total_contracts": {"$sum": 1},
                        "total_value": {"$sum": "$value"},
                    }},
                ]
                _storage_stats["mongo_reads_ok"] += 1
                contracts_result = await db["fiscal_contracts"].aggregate(
                    pipeline, allowDiskUse=True
                ).to_list(1)

                # Entity counts — dedup primero por id, luego group por entidad.
                entity_pipeline = [
                    {"$match": {"collected_at": {"$gte": cutoff}}},
                    {"$sort": {"collected_at": -1}},
                    {"$group": {
                        "_id": "$id",
                        "nombre_entidad": {"$first": "$nombre_entidad"},
                    }},
                    {"$group": {"_id": "$nombre_entidad", "count": {"$sum": 1}}},
                    {"$match": {"_id": {"$ne": None, "$ne": ""}}},
                    {"$sort": {"count": -1}},
                    {"$limit": 10},
                ]
                entities = await db["fiscal_contracts"].aggregate(
                    entity_pipeline, allowDiskUse=True
                ).to_list(10)

                # Contractor counts — mismo patrón de dedup.
                contractor_pipeline = [
                    {"$match": {
                        "collected_at": {"$gte": cutoff},
                        "documento_proveedor": {"$ne": ""},
                    }},
                    {"$sort": {"collected_at": -1}},
                    {"$group": {
                        "_id": "$id",
                        "documento_proveedor": {"$first": "$documento_proveedor"},
                        "proveedor_adjudicado": {"$first": "$proveedor_adjudicado"},
                    }},
                    {"$match": {"documento_proveedor": {
                        "$nin": [None, "", "No Definido", "No Aplica"],
                    }}},
                    {"$group": {
                        "_id": "$documento_proveedor",
                        "count": {"$sum": 1},
                        "name": {"$first": "$proveedor_adjudicado"},
                    }},
                    {"$sort": {"count": -1}},
                    {"$limit": 10},
                ]
                contractors = await db["fiscal_contracts"].aggregate(
                    contractor_pipeline, allowDiskUse=True
                ).to_list(10)

                # Alerts
                alert_pipeline = [
                    {"$match": {"created_at": {"$gte": cutoff}}},
                    {"$group": {"_id": "$severity", "count": {"$sum": 1}}},
                ]
                alert_results = await db["fiscal_alerts"].aggregate(alert_pipeline).to_list(10)
                sev_counts = {r["_id"]: r["count"] for r in alert_results}
                total_alerts = sum(sev_counts.values())

                cr = contracts_result[0] if contracts_result else {}
                return {
                    "total_contracts": cr.get("total_contracts", 0),
                    "total_alerts": total_alerts,
                    "alerts_by_severity": {
                        "critica": sev_counts.get("critica", 0),
                        "media": sev_counts.get("media", 0),
                        "info": sev_counts.get("info", 0),
                    },
                    "total_value": cr.get("total_value", 0),
                    "top_entities": [
                        {"name": e["_id"] or "desconocida", "count": e["count"]}
                        for e in entities
                    ],
                    "top_contractors": [
                        {"nit": c["_id"], "name": c.get("name", c["_id"]), "count": c["count"]}
                        for c in contractors
                    ],
                    "period_hours": hours,
                }
            # MongoDB sin contratos — fall through to JSON
        except Exception as e:
            _storage_stats["mongo_reads_failed"] += 1
            _record_failure("get_fiscal_stats_async", e)
            logger.exception("[fiscal_storage] get_fiscal_stats_async falló")

    _storage_stats["json_fallbacks"] += 1
    return _get_fiscal_stats_json(hours)


def _get_fiscal_stats_json(hours: int) -> dict:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    cutoff_iso = cutoff.isoformat()
    days = (hours // 24) + 2
    today = datetime.now(timezone.utc).date()

    directory = _ensure_dir("contracts")
    total_contracts = 0
    total_value = 0.0
    entity_counter: Counter = Counter()
    contractor_counter: Counter = Counter()
    contractor_names: dict[str, str] = {}

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        for c in _load_json(filepath):
            if c.get("collected_at", "") < cutoff_iso:
                continue
            total_contracts += 1
            total_value += float(c.get("valor_del_contrato", 0) or 0)
            entity_counter[c.get("nombre_entidad", "desconocida")] += 1
            nit = c.get("documento_proveedor", "")
            if nit:
                contractor_counter[nit] += 1
                contractor_names[nit] = c.get("proveedor_adjudicado", nit)

    alert_dir = _ensure_dir("alerts")
    total_alerts = 0
    severity_counter: Counter = Counter()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = alert_dir / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        for a in _load_json(filepath):
            if a.get("created_at", "") < cutoff_iso:
                continue
            total_alerts += 1
            severity_counter[a.get("severity", "info")] += 1

    return {
        "total_contracts": total_contracts,
        "total_alerts": total_alerts,
        "alerts_by_severity": {
            "critica": severity_counter.get("critica", 0),
            "media": severity_counter.get("media", 0),
            "info": severity_counter.get("info", 0),
        },
        "total_value": total_value,
        "top_entities": [
            {"name": name, "count": count}
            for name, count in entity_counter.most_common(10)
        ],
        "top_contractors": [
            {"nit": nit, "name": contractor_names.get(nit, nit), "count": count}
            for nit, count in contractor_counter.most_common(10)
        ],
        "period_hours": hours,
    }
