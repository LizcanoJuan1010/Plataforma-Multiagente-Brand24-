"""
PalomaOS — Storage para módulos de inteligencia avanzada (Fase 1-3).

Contiene helpers async para:
  - user_watchlists       (NIT/entidad/keyword vigilados por el usuario)
  - user_saved_searches   (filtros guardados de alertas/fiscal)
  - candidate_fiscal_links (correlación candidato↔entidad/NIT)
  - presupuesto_ejecucion  (snapshots diarios PGN)
  - budget_alerts          (anomalías presupuestales)

Convención: Mongo primary, JSON fallback per-collection si get_db() es None.
Multi-loop safe: nunca cachea cliente entre loops; usa get_db() siempre.
"""
from __future__ import annotations

import json
import os
import tempfile
import time
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

from config import BASE_DIR
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget


INTEL_DIR = BASE_DIR / "intelligence_data"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now().isoformat()


def _ensure_dir(sub: str) -> Path:
    p = INTEL_DIR / sub
    p.mkdir(parents=True, exist_ok=True)
    return p


def _atomic_write(filepath: Path, data: Any):
    filepath.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=filepath.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2, default=str)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(filepath))
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _load_json(filepath: Path, default):
    if not filepath.exists():
        return default
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


# ============================================================
# WATCHLISTS
# ============================================================

async def watchlist_add(user_id: str, kind: str, value: str, label: str = "") -> dict:
    """kind: nit | entity | candidate | sector | departamento | keyword"""
    item = {
        "id": uuid.uuid4().hex[:12],
        "user_id": user_id,
        "kind": kind,
        "value": value,
        "label": label or value,
        "created_at": _now_iso(),
    }
    db = get_db()
    if db is not None:
        try:
            await db["user_watchlists"].insert_one({**item})
            return item
        except Exception:
            pass
    # JSON fallback
    f = _ensure_dir("watchlists") / f"{user_id}.json"
    items = _load_json(f, [])
    items.append(item)
    _atomic_write(f, items)
    return item


async def watchlist_remove(user_id: str, item_id: str) -> bool:
    db = get_db()
    if db is not None:
        try:
            r = await db["user_watchlists"].delete_one({"user_id": user_id, "id": item_id})
            return r.deleted_count > 0
        except Exception:
            pass
    f = _ensure_dir("watchlists") / f"{user_id}.json"
    items = _load_json(f, [])
    new = [it for it in items if it.get("id") != item_id]
    if len(new) != len(items):
        _atomic_write(f, new)
        return True
    return False


async def watchlist_list(user_id: str) -> list[dict]:
    db = get_db()
    if db is not None:
        try:
            cursor = db["user_watchlists"].find(
                {"user_id": user_id}, {"_id": 0}
            ).sort("created_at", -1).limit(500)
            return [doc async for doc in cursor]
        except Exception:
            pass
    f = _ensure_dir("watchlists") / f"{user_id}.json"
    items = _load_json(f, [])
    return sorted(items, key=lambda x: x.get("created_at", ""), reverse=True)


# ============================================================
# SAVED SEARCHES (filtros guardados)
# ============================================================

async def saved_search_add(user_id: str, scope: str, name: str, filters: dict) -> dict:
    """scope: alerts | fiscal | budget"""
    item = {
        "id": uuid.uuid4().hex[:12],
        "user_id": user_id,
        "scope": scope,
        "name": name,
        "filters": filters,
        "created_at": _now_iso(),
        "last_used_at": _now_iso(),
        "use_count": 0,
    }
    db = get_db()
    if db is not None:
        try:
            await db["user_saved_searches"].insert_one({**item})
            return item
        except Exception:
            pass
    f = _ensure_dir("saved_searches") / f"{user_id}.json"
    items = _load_json(f, [])
    items.append(item)
    _atomic_write(f, items)
    return item


async def saved_search_list(user_id: str, scope: str | None = None) -> list[dict]:
    db = get_db()
    if db is not None:
        try:
            q = {"user_id": user_id}
            if scope:
                q["scope"] = scope
            cursor = db["user_saved_searches"].find(q, {"_id": 0}).sort("last_used_at", -1).limit(200)
            return [doc async for doc in cursor]
        except Exception:
            pass
    f = _ensure_dir("saved_searches") / f"{user_id}.json"
    items = _load_json(f, [])
    if scope:
        items = [it for it in items if it.get("scope") == scope]
    return sorted(items, key=lambda x: x.get("last_used_at", ""), reverse=True)


async def saved_search_delete(user_id: str, item_id: str) -> bool:
    db = get_db()
    if db is not None:
        try:
            r = await db["user_saved_searches"].delete_one({"user_id": user_id, "id": item_id})
            return r.deleted_count > 0
        except Exception:
            pass
    f = _ensure_dir("saved_searches") / f"{user_id}.json"
    items = _load_json(f, [])
    new = [it for it in items if it.get("id") != item_id]
    if len(new) != len(items):
        _atomic_write(f, new)
        return True
    return False


# ============================================================
# CANDIDATE ↔ FISCAL LINKS (Fase 2)
# ============================================================

async def candidate_fiscal_links_save(candidate_id: str, links: list[dict], evidence_count: int) -> None:
    """links: [{type: entity|contractor_nit, value, label, score, evidence: [...]}, ...]"""
    doc = {
        "_id": candidate_id,
        "candidate_id": candidate_id,
        "links": links,
        "evidence_count": evidence_count,
        "updated_at": _now_iso(),
        "updated_at_dt": _now(),
    }
    db = get_db()
    if db is not None:
        try:
            await db["candidate_fiscal_links"].replace_one(
                {"_id": candidate_id}, doc, upsert=True
            )
            return
        except Exception:
            pass
    f = _ensure_dir("candidate_links") / f"{candidate_id}.json"
    _atomic_write(f, doc)


async def candidate_fiscal_links_get(candidate_id: str) -> dict | None:
    db = get_db()
    if db is not None:
        try:
            doc = await db["candidate_fiscal_links"].find_one(
                {"candidate_id": candidate_id}, {"_id": 0}
            )
            return doc
        except Exception:
            pass
    f = _ensure_dir("candidate_links") / f"{candidate_id}.json"
    return _load_json(f, None)


# ============================================================
# PRESUPUESTO EJECUCIÓN (Fase 3)
# ============================================================

async def budget_snapshot_save(rows: list[dict], observed_date: str) -> int:
    """Guarda snapshot diario completo. Idempotente por (entidad+fuente+fecha)."""
    if not rows:
        return 0

    norm = []
    for r in rows:
        norm.append({
            "observed_date": observed_date,
            "observed_at_dt": _now(),
            "fuente_de_financiacion": r.get("fuente_de_financiaci_n") or r.get("fuente_de_financiacion") or "",
            "situacion_de_fondos": r.get("situacion_de_fondos") or "",
            "recurso_presupuestal": r.get("recurso_presupuestal") or "",
            "codigo_sector": r.get("codigo_del_sector") or "",
            "nombre_sector": r.get("nombre_del_sector") or "",
            "codigo_entidad": r.get("codigo_entidad") or "",
            "nombre_entidad": r.get("nombre_entidad") or "",
            "apropiacion_vigente": _to_float(r.get("apropiaci_n_vigente")),
            "compromisos": _to_float(r.get("compromisos")),
            "obligaciones": _to_float(r.get("obligaciones")),
            "pagos": _to_float(r.get("pagos")),
        })

    db = get_db()
    if db is not None:
        try:
            # delete same-date snapshot first (idempotente para re-run mismo día)
            await db["presupuesto_ejecucion"].delete_many({"observed_date": observed_date})
            res = await db["presupuesto_ejecucion"].insert_many(norm, ordered=False)
            return len(res.inserted_ids)
        except Exception:
            pass

    f = _ensure_dir("budget") / f"{observed_date}.json"
    _atomic_write(f, norm)
    return len(norm)


def _to_float(val) -> float:
    if val is None or val == "":
        return 0.0
    try:
        return float(val)
    except Exception:
        return 0.0


async def budget_overview() -> dict:
    """Resumen agregado del último snapshot."""
    db = get_db()
    if db is None:
        return _budget_overview_json()
    try:
        latest = await db["presupuesto_ejecucion"].find_one(sort=[("observed_date", -1)])
        if not latest:
            return {"available": False}
        observed_date = latest["observed_date"]
        cursor = db["presupuesto_ejecucion"].find({"observed_date": observed_date})
        rows = [r async for r in cursor]
        return _aggregate_overview(rows, observed_date)
    except Exception:
        return _budget_overview_json()


def _budget_overview_json() -> dict:
    bd = _ensure_dir("budget")
    files = sorted(bd.glob("*.json"))
    if not files:
        return {"available": False}
    latest = files[-1]
    rows = _load_json(latest, [])
    return _aggregate_overview(rows, latest.stem)


def _aggregate_overview(rows: list[dict], observed_date: str) -> dict:
    total_apr = sum(r.get("apropiacion_vigente", 0) for r in rows)
    total_com = sum(r.get("compromisos", 0) for r in rows)
    total_obl = sum(r.get("obligaciones", 0) for r in rows)
    total_pag = sum(r.get("pagos", 0) for r in rows)

    # by sector aggregation
    by_sector: dict[str, dict] = {}
    for r in rows:
        s = r.get("nombre_sector") or "SIN SECTOR"
        agg = by_sector.setdefault(s, {"apropiacion": 0.0, "compromisos": 0.0, "obligaciones": 0.0, "pagos": 0.0, "entidades": 0})
        agg["apropiacion"] += r.get("apropiacion_vigente", 0)
        agg["compromisos"] += r.get("compromisos", 0)
        agg["obligaciones"] += r.get("obligaciones", 0)
        agg["pagos"] += r.get("pagos", 0)
        agg["entidades"] += 1

    sectors = []
    for name, agg in by_sector.items():
        ej_pct = (agg["compromisos"] / agg["apropiacion"] * 100) if agg["apropiacion"] > 0 else 0
        sectors.append({
            "nombre": name,
            "apropiacion": agg["apropiacion"],
            "compromisos": agg["compromisos"],
            "obligaciones": agg["obligaciones"],
            "pagos": agg["pagos"],
            "ejecucion_pct": round(ej_pct, 2),
            "entidades": agg["entidades"],
        })
    sectors.sort(key=lambda x: -x["apropiacion"])

    return {
        "available": True,
        "observed_date": observed_date,
        "totals": {
            "apropiacion_vigente": total_apr,
            "compromisos": total_com,
            "obligaciones": total_obl,
            "pagos": total_pag,
            "ejecucion_pct": round((total_com / total_apr * 100) if total_apr > 0 else 0, 2),
            "obligado_pct": round((total_obl / total_apr * 100) if total_apr > 0 else 0, 2),
            "pagado_pct": round((total_pag / total_apr * 100) if total_apr > 0 else 0, 2),
        },
        "sectors": sectors,
        "total_rows": len(rows),
    }


# Caché en memoria del árbol agregado. El snapshot del PGN sólo cambia una vez
# al día, así que recomputarlo (scan de ~557 docs + agregación) en cada carga de
# página y en cada auto-refresh es desperdicio y, bajo carga de los workers, puede
# hacer timeout. Cacheamos el último resultado BUENO y, si una recomputación falla
# o get_db() está caído, servimos el cacheado (stale) en vez de "no hay snapshot".
_TREE_CACHE: dict[str, Any] = {"ts": 0.0, "data": None}
_TREE_TTL_SECONDS = 300  # 5 min


async def budget_tree() -> dict:
    """Jerarquía sector→entidad del último snapshot (con caché TTL + fallback stale).

    Devuelve el mismo agregado que budget_overview() pero con la lista de
    entidades anidada dentro de cada sector (sectors[].children). Pensado para
    alimentar treemap / sunburst / sankey en una sola llamada.
    """
    now = time.time()
    cached = _TREE_CACHE["data"]
    # 1) Caché fresca → devuelve sin tocar Mongo (rápido y resiliente bajo carga).
    if cached is not None and (now - _TREE_CACHE["ts"]) < _TREE_TTL_SECONDS:
        return cached
    # 2) Recomputar; ante cualquier problema, servir lo último bueno (stale) si existe.
    try:
        db = get_db()
        if db is None:
            return cached if cached is not None else _budget_tree_json()
        latest = await db["presupuesto_ejecucion"].find_one(sort=[("observed_date", -1)])
        if not latest:
            return cached if cached is not None else {"available": False}
        observed_date = latest["observed_date"]
        cursor = db["presupuesto_ejecucion"].find({"observed_date": observed_date}, {"_id": 0})
        rows = [r async for r in cursor]
        result = _aggregate_tree(rows, observed_date)
        if result.get("available"):
            _TREE_CACHE["data"] = result
            _TREE_CACHE["ts"] = now
        elif cached is not None:
            return cached  # no devolver available:false si tenemos algo bueno
        return result
    except Exception:
        return cached if cached is not None else _budget_tree_json()


def _budget_tree_json() -> dict:
    bd = _ensure_dir("budget")
    files = sorted(bd.glob("*.json"))
    if not files:
        return {"available": False}
    latest = files[-1]
    rows = _load_json(latest, [])
    return _aggregate_tree(rows, latest.stem)


def _aggregate_tree(rows: list[dict], observed_date: str) -> dict:
    base = _aggregate_overview(rows, observed_date)
    if not base.get("available"):
        return base

    # Agrupar filas por sector y, dentro, por entidad (una entidad puede venir
    # en varias filas: distinta fuente de financiación / situación de fondos).
    by_sector: dict[str, dict] = {}
    for r in rows:
        s = r.get("nombre_sector") or "SIN SECTOR"
        node = by_sector.setdefault(s, {"codigo_sector": r.get("codigo_sector", ""), "children": {}})
        cod = r.get("codigo_entidad") or r.get("nombre_entidad") or "?"
        ent = node["children"].setdefault(cod, {
            "codigo_entidad": r.get("codigo_entidad", ""),
            "nombre_entidad": r.get("nombre_entidad", ""),
            "nombre_sector": s,
            "apropiacion_vigente": 0.0, "compromisos": 0.0,
            "obligaciones": 0.0, "pagos": 0.0,
        })
        ent["apropiacion_vigente"] += r.get("apropiacion_vigente", 0)
        ent["compromisos"] += r.get("compromisos", 0)
        ent["obligaciones"] += r.get("obligaciones", 0)
        ent["pagos"] += r.get("pagos", 0)

    sectors = []
    for s in base["sectors"]:
        name = s["nombre"]
        node = by_sector.get(name, {"codigo_sector": "", "children": {}})
        children = []
        for ent in node["children"].values():
            apr = ent["apropiacion_vigente"]
            ent["ejecucion_pct"] = round((ent["compromisos"] / apr * 100) if apr > 0 else 0, 2)
            ent["obligado_pct"] = round((ent["obligaciones"] / apr * 100) if apr > 0 else 0, 2)
            ent["pagado_pct"] = round((ent["pagos"] / apr * 100) if apr > 0 else 0, 2)
            children.append(ent)
        children.sort(key=lambda x: -x["apropiacion_vigente"])
        sectors.append({**s, "codigo_sector": node["codigo_sector"], "entidades": len(children), "children": children})

    return {**base, "sectors": sectors}


async def budget_by_sector(sector: str) -> list[dict]:
    db = get_db()
    if db is None:
        return []
    try:
        latest = await db["presupuesto_ejecucion"].find_one(sort=[("observed_date", -1)])
        if not latest:
            return []
        cursor = db["presupuesto_ejecucion"].find(
            {"observed_date": latest["observed_date"], "nombre_sector": sector},
            {"_id": 0, "observed_at_dt": 0},  # excluir datetime (rompe JSONResponse)
        )
        rows = [r async for r in cursor]
        for r in rows:
            r["ejecucion_pct"] = round(
                (r.get("compromisos", 0) / r["apropiacion_vigente"] * 100)
                if r.get("apropiacion_vigente", 0) > 0 else 0, 2
            )
        rows.sort(key=lambda x: -x.get("apropiacion_vigente", 0))
        return rows
    except Exception:
        return []


async def budget_history(entity_codigo: str, days: int = 60) -> list[dict]:
    """Serie temporal de un código de entidad (codigo_entidad) días recientes.

    Una entidad aparece en VARIAS filas por snapshot (distinta fuente de
    financiación / situación de fondos), así que agregamos por observed_date
    para tener un único punto por día y que la serie sea legible.
    """
    db = get_db()
    if db is None:
        return []
    since = (_now() - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        cursor = db["presupuesto_ejecucion"].find(
            {"codigo_entidad": entity_codigo, "observed_date": {"$gte": since}},
            {"_id": 0, "observed_date": 1, "apropiacion_vigente": 1, "compromisos": 1,
             "obligaciones": 1, "pagos": 1, "nombre_entidad": 1},
        )
        by_date: dict[str, dict] = {}
        async for r in cursor:
            d = r.get("observed_date")
            if not d:
                continue
            agg = by_date.setdefault(d, {
                "observed_date": d,
                "nombre_entidad": r.get("nombre_entidad", ""),
                "apropiacion_vigente": 0.0, "compromisos": 0.0,
                "obligaciones": 0.0, "pagos": 0.0,
            })
            agg["apropiacion_vigente"] += r.get("apropiacion_vigente", 0) or 0
            agg["compromisos"] += r.get("compromisos", 0) or 0
            agg["obligaciones"] += r.get("obligaciones", 0) or 0
            agg["pagos"] += r.get("pagos", 0) or 0
        return [by_date[k] for k in sorted(by_date)]
    except Exception:
        return []


# ---- PGN: alerts, ranking, entities (sub-pagina financiero/presupuesto-nacion) ----

async def budget_alerts(
    limit: int = 50,
    severity: str | None = None,
    sector: str | None = None,
) -> list[dict]:
    """Alertas de la colección unificada 'alerts' con category='budget'.

    Soporta filtros opcionales por severity (info|warning|critical) y sector
    (busqueda case-insensitive en el message).
    """
    db = get_db()
    if db is None:
        return []
    query: dict = {"category": "budget"}
    if severity in ("info", "warning", "critical"):
        query["severity"] = severity
    if sector:
        query["message"] = {"$regex": sector, "$options": "i"}
    try:
        cursor = (
            db["alerts"]
            .find(query, {"_id": 0, "ts_date": 0})  # excluir datetime (rompe JSONResponse)
            .sort("timestamp", -1)
            .limit(max(1, min(limit, 500)))
        )
        return [r async for r in cursor]
    except Exception:
        return []


async def budget_ranking(
    order: str = "desc",
    limit: int = 20,
    min_apropiacion: float = 1_000_000_000.0,
) -> list[dict]:
    """Top/bottom entidades por % ejecución (compromisos/apropiacion).

    order='desc' → ejecución más alta primero (acelerada)
    order='asc'  → ejecución más baja primero (estancada)
    Filtra entidades con apropiación menor a `min_apropiacion` para evitar
    ruido (entidades chicas con porcentajes engañosos).
    """
    db = get_db()
    if db is None:
        return []
    try:
        latest = await db["presupuesto_ejecucion"].find_one(
            sort=[("observed_date", -1)]
        )
        if not latest:
            return []
        cursor = db["presupuesto_ejecucion"].find(
            {
                "observed_date": latest["observed_date"],
                "apropiacion_vigente": {"$gte": min_apropiacion},
            },
            {"_id": 0, "observed_at_dt": 0},  # excluir datetime (rompe JSONResponse)
        )
        rows = [r async for r in cursor]
        for r in rows:
            apr = r.get("apropiacion_vigente", 0) or 0
            com = r.get("compromisos", 0) or 0
            obl = r.get("obligaciones", 0) or 0
            pag = r.get("pagos", 0) or 0
            r["ejecucion_pct"] = round((com / apr * 100) if apr > 0 else 0, 2)
            r["obligado_pct"] = round((obl / apr * 100) if apr > 0 else 0, 2)
            r["pagado_pct"] = round((pag / apr * 100) if apr > 0 else 0, 2)
        reverse = order != "asc"
        rows.sort(key=lambda r: r["ejecucion_pct"], reverse=reverse)
        return rows[: max(1, min(limit, 200))]
    except Exception:
        return []


async def budget_entities_search(q: str = "", limit: int = 20) -> list[dict]:
    """Busca entidades del último snapshot por nombre o código (autocomplete)."""
    db = get_db()
    if db is None:
        return []
    try:
        latest = await db["presupuesto_ejecucion"].find_one(
            sort=[("observed_date", -1)]
        )
        if not latest:
            return []
        match: dict = {"observed_date": latest["observed_date"]}
        q = (q or "").strip()
        if q:
            match["$or"] = [
                {"nombre_entidad": {"$regex": q, "$options": "i"}},
                {"codigo_entidad": {"$regex": q, "$options": "i"}},
            ]
        cursor = db["presupuesto_ejecucion"].find(
            match,
            {
                "_id": 0,
                "codigo_entidad": 1,
                "nombre_entidad": 1,
                "nombre_sector": 1,
                "apropiacion_vigente": 1,
            },
        ).limit(max(1, min(limit, 100)))
        return [r async for r in cursor]
    except Exception:
        return []
