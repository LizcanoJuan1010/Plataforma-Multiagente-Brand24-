"""
PalomaOS - Storage para datos fiscales y de contratacion.
MongoDB primary, JSON fallback si no hay conexion.
Almacena contratos de SECOP, alertas fiscales, perfiles de contratistas,
analisis diarios y reportes de denuncia.
"""
import json
import os
import tempfile
import uuid
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import FISCAL_DATA_DIR
from db import get_db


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
    """Guarda un contrato (sync, JSON)."""
    directory = _ensure_dir("contracts")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in contract:
        contract["id"] = str(uuid.uuid4())[:12]
    if "collected_at" not in contract:
        contract["collected_at"] = _now_iso()
    _append_json(filepath, contract, max_entries=1000)


async def save_contracts_batch(contracts: list[dict]):
    """Guarda batch de contratos. MongoDB primary, always writes JSON too."""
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
        except Exception:
            pass

    # Always write to JSON for consistency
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
    """Batch update: persiste anomaly_flags/score/severity para multiples contratos."""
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
            return
        except Exception:
            pass

    update_contract_flags_batch(flagged_contracts)


def get_contracts(
    days: int = 7,
    entity: str | None = None,
    contractor_nit: str | None = None,
    min_value: float | None = None,
    limit: int = 50,
) -> list[dict]:
    """Obtiene contratos filtrados (sync, JSON)."""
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
            query: dict = {"collected_at": {"$gte": cutoff}}
            if entity:
                query["nombre_entidad"] = {"$regex": entity, "$options": "i"}
            if contractor_nit:
                query["documento_proveedor"] = contractor_nit
            if min_value is not None:
                query["valor_del_contrato"] = {"$gte": min_value}
            cursor = db["fiscal_contracts"].find(
                query, {"_id": 0}
            ).sort("fecha_de_firma", -1).limit(limit)
            results = await cursor.to_list(length=limit)
            if results:
                return results
            # MongoDB empty — fall through to JSON
        except Exception:
            pass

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
    """Guarda una alerta fiscal (sync, JSON + Telegram dispatch)."""
    directory = _ensure_dir("alerts")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in alert:
        alert["id"] = str(uuid.uuid4())[:12]
    if "created_at" not in alert:
        alert["created_at"] = _now_iso()
    alert.setdefault("severity", "info")
    alert.setdefault("title", "")
    alert.setdefault("description", "")
    alert.setdefault("contracts", [])
    _append_json(filepath, alert)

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
    """MongoDB primary, always writes JSON too."""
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
        except Exception:
            pass

    # Always write to JSON for consistency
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
    """Obtiene alertas fiscales (sync, JSON)."""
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
            if results:
                return results
            # MongoDB empty — fall through to JSON
        except Exception:
            pass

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
    """Guarda o actualiza el perfil de un contratista por NIT."""
    directory = _ensure_dir("contractors")
    filepath = directory / f"{nit}.json"
    existing = _load_json_dict(filepath)
    existing.update(data)
    existing["nit"] = nit
    existing["updated_at"] = _now_iso()
    _save_json(filepath, existing)


def get_contractor_profile(nit: str) -> dict | None:
    """Obtiene el perfil de un contratista por NIT."""
    directory = _ensure_dir("contractors")
    filepath = directory / f"{nit}.json"
    if not filepath.exists():
        return None
    data = _load_json_dict(filepath)
    return data if data else None


# ---- Analysis ----

def save_analysis(analysis: dict):
    """Guarda un analisis diario de contratacion."""
    directory = _ensure_dir("analysis")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in analysis:
        analysis["id"] = str(uuid.uuid4())[:12]
    if "analyzed_at" not in analysis:
        analysis["analyzed_at"] = _now_iso()
    _append_json(filepath, analysis, max_entries=50)


# ---- Reports ----

def save_report(report: dict) -> str:
    """Guarda un reporte de denuncia."""
    directory = _ensure_dir("reports")
    report_id = report.get("id", str(uuid.uuid4())[:12])
    report["id"] = report_id
    report["created_at"] = _now_iso()
    report["status"] = "draft"
    filepath = directory / f"{report_id}.json"
    _save_json(filepath, report)
    return report_id


def get_fiscal_reports(limit: int = 20) -> list[dict]:
    """Lista reportes de denuncia."""
    directory = _ensure_dir("reports")
    reports = []
    for filepath in sorted(directory.glob("*.json")):
        data = _load_json_dict(filepath)
        if data:
            reports.append(data)
    reports.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return reports[:limit]


def get_report(report_id: str) -> dict | None:
    """Obtiene un reporte por ID."""
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    if not filepath.exists():
        return None
    data = _load_json_dict(filepath)
    return data if data else None


def update_report_status(report_id: str, status: str, notes: str = "") -> dict | None:
    """Actualiza el estado de un reporte."""
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = status
    data["updated_at"] = _now_iso()
    if notes:
        data["status_notes"] = notes

    history = data.get("status_history", [])
    history.append({"status": status, "notes": notes, "changed_at": _now_iso()})
    data["status_history"] = history

    _save_json(filepath, data)
    return data


# ---- Stats ----

def get_fiscal_stats(hours: int = 24) -> dict:
    """Estadisticas agregadas (sync, JSON)."""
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
                # Contracts aggregation
                pipeline = [
                    {"$match": {"collected_at": {"$gte": cutoff}}},
                    {"$group": {
                        "_id": None,
                        "total_contracts": {"$sum": 1},
                        "total_value": {"$sum": {"$toDouble": {"$ifNull": ["$valor_del_contrato", 0]}}},
                    }},
                ]
                contracts_result = await db["fiscal_contracts"].aggregate(pipeline).to_list(1)

                # Entity counts
                entity_pipeline = [
                    {"$match": {"collected_at": {"$gte": cutoff}}},
                    {"$group": {"_id": "$nombre_entidad", "count": {"$sum": 1}}},
                    {"$sort": {"count": -1}},
                    {"$limit": 10},
                ]
                entities = await db["fiscal_contracts"].aggregate(entity_pipeline).to_list(10)

                # Contractor counts
                contractor_pipeline = [
                    {"$match": {"collected_at": {"$gte": cutoff}, "documento_proveedor": {"$ne": ""}}},
                    {"$group": {
                        "_id": "$documento_proveedor",
                        "count": {"$sum": 1},
                        "name": {"$first": "$proveedor_adjudicado"},
                    }},
                    {"$sort": {"count": -1}},
                    {"$limit": 10},
                ]
                contractors = await db["fiscal_contracts"].aggregate(contractor_pipeline).to_list(10)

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
            # MongoDB empty — fall through to JSON
        except Exception:
            pass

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
