"""
PalomaOS - Legal Storage.
MongoDB primary, JSON fallback si no hay conexion.
"""
import hashlib
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget

LEGAL_DATA_DIR = BASE_DIR / "legal_data"
LEGAL_DATA_DIR.mkdir(parents=True, exist_ok=True)

ALERTS_FILE = LEGAL_DATA_DIR / "alerts.json"
NORMS_FILE = LEGAL_DATA_DIR / "norms.json"
RISKS_FILE = LEGAL_DATA_DIR / "risks.json"
COMMUNICATIONS_FILE = LEGAL_DATA_DIR / "communications.json"
CASES_FILE = LEGAL_DATA_DIR / "cases.json"

# Collection name mapping
_COLLECTIONS = {
    "alerts": "legal_alerts",
    "norms": "legal_norms",
    "risks": "legal_risks",
    "communications": "legal_communications",
    "cases": "legal_cases",
}


def _load_json(path: Path) -> list:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_json(path: Path, data: list):
    """Escritura atomica: temp file + fsync + rename."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(path))
        os.chmod(str(path), 0o644)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


# ---- Alerts ----

def save_alert(alert: dict) -> dict:
    alert.setdefault("id", str(uuid.uuid4())[:8])
    alert.setdefault("fecha", datetime.now(timezone.utc).isoformat())
    alert.setdefault("leida", False)

    # content_hash idempotente: evita 12k duplicados como los observados
    # cuando el scraper re-ingesta las mismas noticias RSS.
    raw = f"{alert.get('titulo','')}|{alert.get('enlace','')}".strip().lower()
    alert.setdefault("content_hash", hashlib.sha1(raw.encode("utf-8")).hexdigest())

    # fecha_dt como BSON Date — alimenta TTL index `fecha_dt_ttl` (90d).
    try:
        fecha_dt = datetime.fromisoformat(alert["fecha"].replace("Z", "+00:00"))
    except Exception:
        fecha_dt = datetime.now(timezone.utc)

    # JSON fallback (cuando no hay DB)
    db = get_db()
    inserted = True
    if db is not None:
        # Upsert por content_hash — si existe ya, no duplica ni toca fecha.
        to_store = {**alert, "fecha_dt": fecha_dt}
        result = mongo_fire_and_forget(
            db[_COLLECTIONS["alerts"]].update_one(
                {"content_hash": alert["content_hash"]},
                {"$setOnInsert": to_store},
                upsert=True,
            )
        )
        # mongo_fire_and_forget no bloquea; tratamos como "probablemente inserted"
        # para dispatch. Si era duplicado, el dispatcher hace dedup por su lado.
    else:
        alerts = _load_json(ALERTS_FILE)
        # Dedup local por content_hash
        if any(a.get("content_hash") == alert["content_hash"] for a in alerts):
            inserted = False
        else:
            alerts.append(alert)
            if len(alerts) > 2000:
                alerts = alerts[-2000:]
            _save_json(ALERTS_FILE, alerts)

    if inserted:
        # Dispatch to Telegram via centralized queue (sync-safe)
        from features.alert_dispatcher import enqueue_alert
        enqueue_alert({
            "title": alert.get("titulo", alert.get("title", "Alerta Legal")),
            "message": str(alert.get("descripcion", alert.get("message", "")))[:500],
            "severity": _map_legal_severity(alert.get("tipo", alert.get("severity", "info"))),
            "category": "legal",
            "timestamp": alert.get("fecha", ""),
        })

    return alert


def _map_legal_severity(tipo: str) -> str:
    tipo_lower = (tipo or "").lower()
    if any(w in tipo_lower for w in ("critico", "critica", "critical", "urgente", "alto")):
        return "critical"
    if any(w in tipo_lower for w in ("advertencia", "warning", "medio", "media")):
        return "warning"
    return "info"


def get_alerts(limit: int = 50, severity: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    return pool.submit(asyncio.run,
                        _get_alerts_mongo(db, limit, severity)).result()
        except Exception:
            pass

    alerts = _load_json(ALERTS_FILE)
    if severity:
        alerts = [a for a in alerts if a.get("tipo") == severity]
    return sorted(alerts, key=lambda x: x.get("fecha", ""), reverse=True)[:limit]


async def _get_alerts_mongo(db, limit, severity) -> list[dict]:
    query = {}
    if severity:
        query["tipo"] = severity
    cursor = db[_COLLECTIONS["alerts"]].find(
        query, {"_id": 0}
    ).sort("fecha", -1).limit(limit)
    return await cursor.to_list(length=limit)


async def get_alerts_async(limit: int = 50, severity: str | None = None) -> list[dict]:
    """Async version for use in async endpoints."""
    db = get_db()
    if db is not None:
        try:
            return await _get_alerts_mongo(db, limit, severity)
        except Exception:
            pass

    alerts = _load_json(ALERTS_FILE)
    if severity:
        alerts = [a for a in alerts if a.get("tipo") == severity]
    return sorted(alerts, key=lambda x: x.get("fecha", ""), reverse=True)[:limit]


# ---- Norms ----

def save_norm(norm: dict) -> dict:
    norm.setdefault("id", str(uuid.uuid4())[:8])
    norm.setdefault("fecha_registro", datetime.now(timezone.utc).isoformat())

    # JSON siempre
    norms = _load_json(NORMS_FILE)
    norms.append(norm)
    if len(norms) > 200:
        norms = norms[-200:]
    _save_json(NORMS_FILE, norms)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db[_COLLECTIONS["norms"]].insert_one({**norm}))

    return norm


def get_norms(limit: int = 50, status: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    return pool.submit(asyncio.run,
                        _get_norms_mongo(db, limit, status)).result()
        except Exception:
            pass

    norms = _load_json(NORMS_FILE)
    if status:
        norms = [n for n in norms if n.get("estado") == status]
    return sorted(norms, key=lambda x: x.get("fecha_registro", ""), reverse=True)[:limit]


async def _get_norms_mongo(db, limit, status) -> list[dict]:
    query = {}
    if status:
        query["estado"] = status
    cursor = db[_COLLECTIONS["norms"]].find(
        query, {"_id": 0}
    ).sort("fecha_registro", -1).limit(limit)
    return await cursor.to_list(length=limit)


async def get_norms_async(limit: int = 50, status: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        try:
            return await _get_norms_mongo(db, limit, status)
        except Exception:
            pass
    norms = _load_json(NORMS_FILE)
    if status:
        norms = [n for n in norms if n.get("estado") == status]
    return sorted(norms, key=lambda x: x.get("fecha_registro", ""), reverse=True)[:limit]


# ---- Risks ----

def save_risk(risk: dict) -> dict:
    risk.setdefault("id", str(uuid.uuid4())[:8])
    risk.setdefault("fecha_identificacion", datetime.now(timezone.utc).isoformat())

    # JSON siempre
    risks = _load_json(RISKS_FILE)
    risks.append(risk)
    _save_json(RISKS_FILE, risks)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db[_COLLECTIONS["risks"]].insert_one({**risk}))

    return risk


def get_risks(limit: int = 50, status: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    return pool.submit(asyncio.run,
                        _get_risks_mongo(db, limit, status)).result()
        except Exception:
            pass

    risks = _load_json(RISKS_FILE)
    if status:
        risks = [r for r in risks if r.get("estado") == status]
    return sorted(risks, key=lambda x: x.get("fecha_identificacion", ""), reverse=True)[:limit]


async def _get_risks_mongo(db, limit, status) -> list[dict]:
    query = {}
    if status:
        query["estado"] = status
    cursor = db[_COLLECTIONS["risks"]].find(
        query, {"_id": 0}
    ).sort("fecha_identificacion", -1).limit(limit)
    return await cursor.to_list(length=limit)


async def get_risks_async(limit: int = 50, status: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        try:
            return await _get_risks_mongo(db, limit, status)
        except Exception:
            pass
    risks = _load_json(RISKS_FILE)
    if status:
        risks = [r for r in risks if r.get("estado") == status]
    return sorted(risks, key=lambda x: x.get("fecha_identificacion", ""), reverse=True)[:limit]


def update_risk(risk_id: str, updates: dict) -> dict | None:
    """Actualiza un riesgo. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument

                async def _update():
                    return await db[_COLLECTIONS["risks"]].find_one_and_update(
                        {"id": risk_id},
                        {"$set": updates},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                return asyncio.run(_update())
        except Exception:
            pass

    # JSON fallback
    risks = _load_json(RISKS_FILE)
    for r in risks:
        if r.get("id") == risk_id:
            r.update(updates)
            _save_json(RISKS_FILE, risks)
            return r
    return None


# ---- Communications ----

def save_communication(comm: dict) -> dict:
    comm.setdefault("id", str(uuid.uuid4())[:8])
    comm.setdefault("fecha_creacion", datetime.now(timezone.utc).isoformat())
    comm.setdefault("estado", "borrador_ia")

    # JSON siempre
    comms = _load_json(COMMUNICATIONS_FILE)
    comms.append(comm)
    _save_json(COMMUNICATIONS_FILE, comms)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db[_COLLECTIONS["communications"]].insert_one({**comm}))

    return comm


def get_communications(limit: int = 50, status: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    return pool.submit(asyncio.run,
                        _get_comms_mongo(db, limit, status)).result()
        except Exception:
            pass

    comms = _load_json(COMMUNICATIONS_FILE)
    if status:
        comms = [c for c in comms if c.get("estado") == status]
    return sorted(comms, key=lambda x: x.get("fecha_creacion", ""), reverse=True)[:limit]


async def _get_comms_mongo(db, limit, status) -> list[dict]:
    query = {}
    if status:
        query["estado"] = status
    cursor = db[_COLLECTIONS["communications"]].find(
        query, {"_id": 0}
    ).sort("fecha_creacion", -1).limit(limit)
    return await cursor.to_list(length=limit)


def update_communication_status(
    comm_id: str, status: str, reviewer: str | None = None
) -> dict | None:
    """Actualiza estado de comunicacion. MongoDB primary, JSON fallback."""
    updates: dict = {"estado": status}
    if reviewer:
        updates["abogado_revisor"] = reviewer
    if status == "aprobado":
        updates["fecha_aprobacion"] = datetime.now(timezone.utc).isoformat()

    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument

                async def _update():
                    return await db[_COLLECTIONS["communications"]].find_one_and_update(
                        {"id": comm_id},
                        {"$set": updates},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                return asyncio.run(_update())
        except Exception:
            pass

    # JSON fallback
    comms = _load_json(COMMUNICATIONS_FILE)
    for c in comms:
        if c.get("id") == comm_id:
            c.update(updates)
            _save_json(COMMUNICATIONS_FILE, comms)
            return c
    return None


# ---- Cases ----

def save_case(case: dict) -> dict:
    case.setdefault("id", str(uuid.uuid4())[:8])
    case.setdefault("fecha_apertura", datetime.now(timezone.utc).isoformat())
    case.setdefault("estado", "activo")
    case.setdefault("documentos_count", 0)

    # JSON siempre
    cases = _load_json(CASES_FILE)
    count = len(cases) + 1
    case.setdefault("referencia", f"CAS-2026-{count:03d}")
    cases.append(case)
    _save_json(CASES_FILE, cases)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(db[_COLLECTIONS["cases"]].insert_one({**case}))

    return case


def get_cases(
    limit: int = 50, tipo: str | None = None, status: str | None = None
) -> list[dict]:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                import concurrent.futures
                with concurrent.futures.ThreadPoolExecutor() as pool:
                    return pool.submit(asyncio.run,
                        _get_cases_mongo(db, limit, tipo, status)).result()
        except Exception:
            pass

    cases = _load_json(CASES_FILE)
    if tipo:
        cases = [c for c in cases if c.get("tipo") == tipo]
    if status:
        cases = [c for c in cases if c.get("estado") == status]
    return sorted(cases, key=lambda x: x.get("fecha_apertura", ""), reverse=True)[:limit]


async def _get_cases_mongo(db, limit, tipo, status) -> list[dict]:
    query = {}
    if tipo:
        query["tipo"] = tipo
    if status:
        query["estado"] = status
    cursor = db[_COLLECTIONS["cases"]].find(
        query, {"_id": 0}
    ).sort("fecha_apertura", -1).limit(limit)
    return await cursor.to_list(length=limit)


def update_case(case_id: str, updates: dict) -> dict | None:
    """Actualiza un caso. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument

                async def _update():
                    return await db[_COLLECTIONS["cases"]].find_one_and_update(
                        {"id": case_id},
                        {"$set": updates},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                return asyncio.run(_update())
        except Exception:
            pass

    # JSON fallback
    cases = _load_json(CASES_FILE)
    for c in cases:
        if c.get("id") == case_id:
            c.update(updates)
            _save_json(CASES_FILE, cases)
            return c
    return None


# ---- Stats ----

def get_legal_stats() -> dict:
    """Sync version — reads from JSON."""
    alerts = _load_json(ALERTS_FILE)
    norms = _load_json(NORMS_FILE)
    risks = _load_json(RISKS_FILE)
    comms = _load_json(COMMUNICATIONS_FILE)
    cases = _load_json(CASES_FILE)

    active_risks = [r for r in risks if r.get("estado") == "activo"]
    critical_alerts = [a for a in alerts if a.get("tipo") == "critica"]
    pending_comms = [c for c in comms if c.get("estado") in ("borrador_ia", "en_revision")]
    active_cases = [c for c in cases if c.get("estado") in ("activo", "en_espera")]

    return {
        "alertas_activas": len([a for a in alerts if not a.get("leida")]),
        "alertas_criticas": len(critical_alerts),
        "normas_monitoreadas": len(norms),
        "riesgos_activos": len(active_risks),
        "riesgos_criticos": len([r for r in active_risks if r.get("probabilidad") == "alta" and r.get("impacto") == "alto"]),
        "comunicaciones_pendientes": len(pending_comms),
        "comunicaciones_total": len(comms),
        "casos_activos": len(active_cases),
        "casos_defensa": len([c for c in active_cases if c.get("tipo") == "defensa"]),
        "casos_ofensivo": len([c for c in active_cases if c.get("tipo") == "ofensivo"]),
        "casos_preventivo": len([c for c in active_cases if c.get("tipo") == "preventivo"]),
    }


async def get_legal_stats_async() -> dict:
    """MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            alerts_count = await db[_COLLECTIONS["alerts"]].count_documents({"leida": False})
            critical_count = await db[_COLLECTIONS["alerts"]].count_documents({"tipo": "critica"})
            norms_count = await db[_COLLECTIONS["norms"]].count_documents({})
            risks_active = await db[_COLLECTIONS["risks"]].count_documents({"estado": "activo"})
            risks_critical = await db[_COLLECTIONS["risks"]].count_documents({
                "estado": "activo", "probabilidad": "alta", "impacto": "alto"
            })
            comms_pending = await db[_COLLECTIONS["communications"]].count_documents({
                "estado": {"$in": ["borrador_ia", "en_revision"]}
            })
            comms_total = await db[_COLLECTIONS["communications"]].count_documents({})
            cases_active = await db[_COLLECTIONS["cases"]].count_documents({
                "estado": {"$in": ["activo", "en_espera"]}
            })
            cases_defensa = await db[_COLLECTIONS["cases"]].count_documents({
                "estado": {"$in": ["activo", "en_espera"]}, "tipo": "defensa"
            })
            cases_ofensivo = await db[_COLLECTIONS["cases"]].count_documents({
                "estado": {"$in": ["activo", "en_espera"]}, "tipo": "ofensivo"
            })
            cases_preventivo = await db[_COLLECTIONS["cases"]].count_documents({
                "estado": {"$in": ["activo", "en_espera"]}, "tipo": "preventivo"
            })
            return {
                "alertas_activas": alerts_count,
                "alertas_criticas": critical_count,
                "normas_monitoreadas": norms_count,
                "riesgos_activos": risks_active,
                "riesgos_criticos": risks_critical,
                "comunicaciones_pendientes": comms_pending,
                "comunicaciones_total": comms_total,
                "casos_activos": cases_active,
                "casos_defensa": cases_defensa,
                "casos_ofensivo": cases_ofensivo,
                "casos_preventivo": cases_preventivo,
            }
        except Exception:
            pass

    return get_legal_stats()
