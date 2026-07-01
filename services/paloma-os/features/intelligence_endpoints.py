"""
PipeOs — Endpoints de inteligencia avanzada (Fases 1-3).

Centraliza:
  F1.1  GET  /api/alerts/facets
  F1.2  GET  /api/fiscal/critical-contacts
  F1.3  GET  /api/fiscal/contractor/{nit}/timeline
  F1.4  GET  /api/fiscal/entity/{nombre}/profile
  F1.5  GET  /api/alerts/export                  (CSV streaming)
  F1.6  CRUD /api/watchlists                     y  /api/saved-searches
  F2.3  GET  /api/candidates/{id}/fiscal-footprint
  F3.x  GET  /api/budget/overview, /by-sector, /history

App principal lo importa con:
    from features.intelligence_endpoints import register_intelligence_routes
    register_intelligence_routes(app)
"""
from __future__ import annotations

import csv
import io
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
from typing import Any

from fastapi import FastAPI, Query, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

from db import get_db
from storage.intelligence_storage import (
    watchlist_add, watchlist_remove, watchlist_list,
    saved_search_add, saved_search_list, saved_search_delete,
    candidate_fiscal_links_get,
    budget_overview, budget_by_sector, budget_history,
    budget_alerts, budget_ranking, budget_entities_search,
    budget_tree,
)


# ====================================================================
# Pydantic models
# ====================================================================

class WatchlistItem(BaseModel):
    user_id: str
    kind: str  # nit | entity | candidate | sector | departamento | keyword
    value: str
    label: str = ""


class SavedSearchItem(BaseModel):
    user_id: str
    scope: str  # alerts | fiscal | budget
    name: str
    filters: dict


# ====================================================================
# F1.1 — Facets de alertas para filtros dinámicos
# ====================================================================

async def _alerts_facets_impl(days: int = 30) -> dict:
    db = get_db()
    if db is None:
        return {"available": False}

    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    since_dt = datetime.now(timezone.utc) - timedelta(days=days)

    # consolidamos alerts + monitor_alerts + fiscal_alerts + legal_alerts
    sources = [
        ("alerts", ["timestamp", "ts_date"]),
        ("monitor_alerts", ["created_at", "created_at_dt"]),
        ("fiscal_alerts", ["created_at", "created_at_dt"]),
        ("legal_alerts", ["fecha", "fecha_dt"]),
    ]

    cat_counter: Counter = Counter()
    sev_counter: Counter = Counter()
    cand_counter: Counter = Counter()
    ent_counter: Counter = Counter()
    nit_counter: Counter = Counter()
    nit_pulpo: dict[str, bool] = {}

    for coll_name, ts_fields in sources:
        try:
            ts_or = []
            for f in ts_fields:
                ts_or.append({f: {"$gte": since}})
                ts_or.append({f: {"$gte": since_dt}})
            cursor = db[coll_name].find(
                {"$or": ts_or},
                {
                    "_id": 0, "category": 1, "severity": 1, "entities": 1,
                    "nombre_entidad": 1, "documento_proveedor": 1, "tipo": 1,
                    "source": 1,
                },
            ).limit(5000)
            async for doc in cursor:
                cat = doc.get("category") or doc.get("tipo") or doc.get("source") or "general"
                cat_counter[str(cat).lower()] += 1
                sev = str(doc.get("severity") or "info").lower()
                sev_counter[sev] += 1
                for cid in (doc.get("entities") or []):
                    cand_counter[cid] += 1
                ent = doc.get("nombre_entidad")
                if ent:
                    ent_counter[ent[:80]] += 1
                nit = doc.get("documento_proveedor")
                if nit and nit not in ("No Aplica", "No Definido", ""):
                    nit_counter[nit] += 1
        except Exception:
            continue

    # Detección de NITs pulpo (4+ entidades distintas en flagged contracts)
    try:
        cursor = db["fiscal_contracts"].aggregate([
            {"$match": {"anomaly_score": {"$gte": 7.0}}},
            {"$group": {
                "_id": "$documento_proveedor",
                "entidades": {"$addToSet": "$nombre_entidad"},
            }},
            {"$match": {"entidades.4": {"$exists": True}}},
            {"$limit": 200},
        ])
        async for doc in cursor:
            if doc["_id"]:
                nit_pulpo[doc["_id"]] = True
    except Exception:
        pass

    return {
        "available": True,
        "window_days": days,
        "categories": dict(cat_counter.most_common(20)),
        "severities": dict(sev_counter),
        "candidates": dict(cand_counter.most_common(15)),
        "entities_top10": [{"nombre": e, "count": c} for e, c in ent_counter.most_common(10)],
        "contractors_top10": [
            {"nit": n, "count": c, "is_pulpo": nit_pulpo.get(n, False)}
            for n, c in nit_counter.most_common(10)
        ],
        "time_windows": {"24h": days >= 1, "7d": days >= 7, "30d": days >= 30},
    }


# ====================================================================
# F1.2 — Critical contacts
# ====================================================================

async def _critical_contacts_impl(limit: int = 50) -> dict:
    db = get_db()
    if db is None:
        return {"available": False}

    try:
        # NITs pulpo: en ≥4 entidades con score acumulado >X
        pulpo_pipeline = [
            {"$match": {"anomaly_score": {"$gte": 5.0}}},
            {"$group": {
                "_id": "$documento_proveedor",
                "name": {"$first": "$proveedor_adjudicado"},
                "entidades": {"$addToSet": "$nombre_entidad"},
                "total_score": {"$sum": "$anomaly_score"},
                "total_value": {"$sum": "$valor_del_contrato"},
                "contracts": {"$sum": 1},
            }},
            {"$match": {"entidades.3": {"$exists": True}}},  # 4+ entidades
            {"$sort": {"total_score": -1}},
            {"$limit": limit},
        ]

        pulpo_list = []
        cursor = db["fiscal_contracts"].aggregate(pulpo_pipeline)
        async for d in cursor:
            if not d["_id"] or d["_id"] in ("No Aplica", "No Definido", ""):
                continue
            pulpo_list.append({
                "type": "pulpo",
                "nit": d["_id"],
                "name": d.get("name", ""),
                "entidades_count": len(d.get("entidades", [])),
                "entidades": d.get("entidades", [])[:5],
                "total_score": round(d.get("total_score", 0), 1),
                "total_value": d.get("total_value", 0),
                "contracts": d.get("contracts", 0),
                "tags": ["PULPO"],
            })

        # Entidades pesadas: >50% directa o >5 contratos sospechosos
        heavy_entities_pipeline = [
            {"$match": {"anomaly_score": {"$gte": 7.0}}},
            {"$group": {
                "_id": "$nombre_entidad",
                "flagged_count": {"$sum": 1},
                "total_score": {"$sum": "$anomaly_score"},
                "total_value": {"$sum": "$valor_del_contrato"},
                "directa_count": {"$sum": {
                    "$cond": [{"$regexMatch": {"input": {"$ifNull": ["$modalidad_de_contratacion", ""]}, "regex": "(?i)directa"}}, 1, 0]
                }},
            }},
            {"$match": {"flagged_count": {"$gte": 5}}},
            {"$sort": {"total_score": -1}},
            {"$limit": limit},
        ]

        heavy_list = []
        cursor = db["fiscal_contracts"].aggregate(heavy_entities_pipeline)
        async for d in cursor:
            if not d["_id"]:
                continue
            heavy_list.append({
                "type": "entity_heavy",
                "name": d["_id"],
                "flagged_count": d.get("flagged_count", 0),
                "directa_count": d.get("directa_count", 0),
                "total_score": round(d.get("total_score", 0), 1),
                "total_value": d.get("total_value", 0),
                "tags": ["HEAVY"],
            })

        return {
            "available": True,
            "pulpo": pulpo_list[:limit],
            "heavy_entities": heavy_list[:limit],
        }
    except Exception as e:
        return {"available": False, "error": str(e)}


# ====================================================================
# F1.3 — Contractor timeline
# ====================================================================

async def _contractor_timeline_impl(nit: str, days: int = 365) -> dict:
    db = get_db()
    if db is None:
        return {"available": False}

    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        cursor = db["fiscal_contracts"].find(
            {
                "documento_proveedor": nit,
                "fecha_de_firma": {"$gte": since},
            },
            {
                "_id": 0, "fecha_de_firma": 1, "valor_del_contrato": 1,
                "modalidad_de_contratacion": 1, "nombre_entidad": 1,
                "objeto_del_contrato": 1, "anomaly_score": 1, "anomaly_severity": 1,
                "id": 1,
            },
        ).sort("fecha_de_firma", -1).limit(2000)

        contracts = [c async for c in cursor]
        if not contracts:
            return {"available": True, "nit": nit, "contracts": [], "monthly": [], "by_modality": {}, "entities": []}

        # Agregación mensual
        monthly: dict[str, dict] = defaultdict(lambda: {"count": 0, "value": 0.0, "flagged": 0})
        modality_counter: Counter = Counter()
        entities_set: set[str] = set()

        for c in contracts:
            fecha = (c.get("fecha_de_firma") or "")[:7] or "unknown"
            valor = float(c.get("valor_del_contrato") or 0)
            monthly[fecha]["count"] += 1
            monthly[fecha]["value"] += valor
            if (c.get("anomaly_score") or 0) >= 7:
                monthly[fecha]["flagged"] += 1
            if c.get("modalidad_de_contratacion"):
                modality_counter[c["modalidad_de_contratacion"]] += 1
            if c.get("nombre_entidad"):
                entities_set.add(c["nombre_entidad"])

        monthly_arr = [
            {"month": m, **agg} for m, agg in sorted(monthly.items())
        ]

        return {
            "available": True,
            "nit": nit,
            "name": next((c.get("proveedor_adjudicado") for c in contracts if c.get("proveedor_adjudicado")), ""),
            "contracts": contracts[:200],
            "monthly": monthly_arr,
            "by_modality": dict(modality_counter),
            "entities": sorted(entities_set),
            "total_contracts": len(contracts),
            "total_value": sum(float(c.get("valor_del_contrato") or 0) for c in contracts),
            "is_pulpo": len(entities_set) >= 4,
        }
    except Exception as e:
        return {"available": False, "error": str(e)}


# ====================================================================
# F1.4 — Entity profile
# ====================================================================

# Palabras genéricas que no discriminan una entidad (se ignoran al buscar contratos).
_ENTITY_STOP = {
    "DE", "DEL", "LA", "EL", "LOS", "LAS", "Y", "E", "EN", "CON", "PARA",
    "NACIONAL", "MINISTERIO", "GENERAL", "GESTION", "DIRECCION", "UNIDAD",
    "ADMINISTRATIVA", "ESPECIAL", "AGENCIA", "INSTITUTO", "FONDO", "DEPARTAMENTO",
    "SECRETARIA", "COLOMBIA", "COLOMBIANA", "ESTADO", "REPUBLICA", "SERVICIO",
    "SERVICIOS", "CENTRO", "SALUD", "SUBUNIDAD", "SECCIONAL", "REGIONAL",
}


def _norm_text(s: str) -> str:
    """Mayúsculas + sin tildes (para comparar nombres de entidades de forma robusta)."""
    s = unicodedata.normalize("NFKD", str(s or "").upper())
    return "".join(c for c in s if not unicodedata.combining(c))


def _entity_keywords(nombre: str) -> list[str]:
    """Tokens discriminantes de una entidad presupuestal para buscar sus contratos.

    El PGN usa la estructura "MINISTERIO X - UNIDAD"; la unidad (lo que va tras el
    último ' - ') es lo que discrimina (ARMADA, EJERCITO, FUERZA AEREA, DIMAR...).
    Devuelve los tokens significativos (>=4 chars, sin palabras genéricas).
    """
    n = _norm_text(nombre)
    # Acrónimo entre paréntesis (CORPOBOYACA, DIMAR, CRC, CARDIQUE...) — es el
    # nombre con el que la entidad aparece en SECOP. Si existe, es la mejor clave.
    acro = re.findall(r"\(\s*([A-Z0-9]{3,})\s*\)", n)
    if acro:
        return [acro[-1]]
    # Cortar honorífico/sufijo tras coma (p.ej. "DEFENSA CIVIL COLOMBIANA, GUILLERMO LEÓN VALENCIA").
    n = n.split(",")[0]
    # Si no, la unidad tras el último " - " (o el nombre completo).
    seg = n.split(" - ")[-1] if " - " in n else n
    seg = re.sub(r"\([^)]*\)", " ", seg)  # quitar paréntesis residuales
    seen: set[str] = set()
    out: list[str] = []
    for t in re.split(r"[^A-Z0-9]+", seg):
        if len(t) >= 4 and t not in _ENTITY_STOP and t not in seen:
            seen.add(t)
            out.append(t)
    return out


async def _entity_profile_impl(nombre: str, days: int = 180) -> dict:
    db = get_db()
    if db is None:
        return {"available": False}

    since = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        proj = {
            "_id": 0, "fecha_de_firma": 1, "valor_del_contrato": 1,
            "modalidad_de_contratacion": 1, "documento_proveedor": 1,
            "proveedor_adjudicado": 1, "objeto_del_contrato": 1,
            "nombre_entidad": 1,
            "anomaly_score": 1, "anomaly_severity": 1, "anomaly_flags": 1,
            "id": 1,
        }
        base_query = {"fecha_de_firma": {"$gte": since}}

        # 1) Match exacto (rápido, usa índice {nombre_entidad, fecha}).
        cursor = db["fiscal_contracts"].find(
            {**base_query, "nombre_entidad": nombre}, proj
        ).sort("fecha_de_firma", -1).limit(3000)
        contracts = [c async for c in cursor]
        matched_by = "exact"
        matched_keyword = None

        # 2) Fallback por palabras clave. Las entidades del PGN ("MIN X - UNIDAD")
        #    no coinciden literalmente con los nombres en SECOP (p.ej. la unidad
        #    presupuestal "ARMADA" aparece como "COMANDO ARMADA NACIONAL",
        #    "ARMADA NACIONAL BASE NAVAL ...", etc.). Usamos el índice de texto
        #    para acotar rápido y exigimos (AND) que el nombre contenga TODAS las
        #    palabras clave discriminantes para precisión.
        if not contracts:
            kws = _entity_keywords(nombre)
            if kws:
                text_q = {"$text": {"$search": " ".join(kws)}}
                # 1ª pasada con filtro de fecha; si da 0 (entidades con
                # fecha_de_firma vacía), 2ª pasada sin filtro de fecha.
                for q in ({**base_query, **text_q}, text_q):
                    try:
                        cursor = db["fiscal_contracts"].find(
                            q, {**proj, "score": {"$meta": "textScore"}},
                        ).sort([("score", {"$meta": "textScore"})]).limit(5000)
                        cand = [c async for c in cursor]
                    except Exception:
                        cand = []
                    for c in cand:
                        c.pop("score", None)
                        name_norm = _norm_text(c.get("nombre_entidad", ""))
                        if all(k in name_norm for k in kws):
                            contracts.append(c)
                        if len(contracts) >= 3000:
                            break
                    if contracts:
                        matched_by = "keyword"
                        matched_keyword = " ".join(kws)
                        break

        if not contracts:
            return {
                "available": True, "name": nombre, "contracts": [],
                "top_contractors": [], "monthly": [], "anomaly_flags": {},
                "matched_by": "none", "matched_keyword": None,
            }

        # Top contratistas
        contr_counter: Counter = Counter()
        contr_value: dict[str, float] = defaultdict(float)
        contr_label: dict[str, str] = {}

        # Anomaly flags breakdown
        flag_counter: Counter = Counter()

        # Mensual
        monthly: dict[str, dict] = defaultdict(lambda: {"count": 0, "value": 0.0, "flagged": 0})

        for c in contracts:
            nit = c.get("documento_proveedor") or ""
            valor = float(c.get("valor_del_contrato") or 0)
            if nit and nit not in ("No Aplica", "No Definido", ""):
                contr_counter[nit] += 1
                contr_value[nit] += valor
                if not contr_label.get(nit):
                    contr_label[nit] = (c.get("proveedor_adjudicado") or "")[:80]
            for flag in (c.get("anomaly_flags") or []):
                # flag puede ser dict {name, severity, score} o string
                if isinstance(flag, dict):
                    flag_counter[flag.get("name", "?")] += 1
                else:
                    flag_counter[str(flag).split(":")[0]] += 1

            fecha = (c.get("fecha_de_firma") or "")[:7] or "unknown"
            monthly[fecha]["count"] += 1
            monthly[fecha]["value"] += valor
            if (c.get("anomaly_score") or 0) >= 7:
                monthly[fecha]["flagged"] += 1

        top_contractors = [
            {"nit": nit, "name": contr_label.get(nit, nit), "contracts": cnt, "total_value": contr_value[nit]}
            for nit, cnt in contr_counter.most_common(10)
        ]

        return {
            "available": True,
            "name": nombre,
            "matched_by": matched_by,
            "matched_keyword": matched_keyword,
            "total_contracts": len(contracts),
            "total_value": sum(float(c.get("valor_del_contrato") or 0) for c in contracts),
            "flagged_count": sum(1 for c in contracts if (c.get("anomaly_score") or 0) >= 7),
            "monthly": [{"month": m, **agg} for m, agg in sorted(monthly.items())],
            "top_contractors": top_contractors,
            "anomaly_flags": dict(flag_counter.most_common(20)),
            "contracts": contracts[:200],
        }
    except Exception as e:
        return {"available": False, "error": str(e)}


# ====================================================================
# F1.5 — Export alerts to CSV
# ====================================================================

async def _alerts_export_csv(days: int, category: str | None, severity: str | None, candidate: str | None):
    """Genera CSV streaming de alertas filtradas."""
    db = get_db()
    if db is None:
        return None

    since_dt = datetime.now(timezone.utc) - timedelta(days=days)
    query: dict = {
        "$or": [
            {"timestamp": {"$gte": since_dt.isoformat()}},
            {"created_at": {"$gte": since_dt.isoformat()}},
            {"created_at_dt": {"$gte": since_dt}},
        ]
    }
    if category:
        query["category"] = category
    if severity:
        query["severity"] = severity
    if candidate:
        query["entities"] = candidate

    async def stream():
        # Header
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["timestamp", "category", "severity", "title", "message", "entities", "source", "url"])
        yield out.getvalue()
        out.seek(0); out.truncate()

        for coll_name in ["alerts", "monitor_alerts", "fiscal_alerts"]:
            try:
                cursor = db[coll_name].find(query, {"_id": 0}).limit(5000)
                async for doc in cursor:
                    writer.writerow([
                        doc.get("timestamp") or doc.get("created_at") or "",
                        doc.get("category") or doc.get("source") or "",
                        doc.get("severity") or "",
                        (doc.get("title") or doc.get("triggerMessage") or "")[:300],
                        (doc.get("message") or doc.get("description") or doc.get("aiAnalysis") or "")[:500],
                        ",".join(doc.get("entities") or []),
                        doc.get("source") or coll_name,
                        doc.get("source_url") or "",
                    ])
                    yield out.getvalue()
                    out.seek(0); out.truncate()
            except Exception:
                continue

    return stream()


# ====================================================================
# F2.3 — Candidate fiscal footprint
# ====================================================================

async def _fiscal_footprint_impl(candidate_id: str) -> dict:
    doc = await candidate_fiscal_links_get(candidate_id)
    if not doc:
        return {
            "available": False,
            "candidate_id": candidate_id,
            "disclaimer": "Aún no se ha computado correlación. Se ejecuta cada 6h.",
            "links": [],
        }
    return {
        "available": True,
        "candidate_id": candidate_id,
        "links": doc.get("links", []),
        "evidence_count": doc.get("evidence_count", 0),
        "updated_at": doc.get("updated_at"),
        "disclaimer": (
            "ATENCIÓN: Esta huella es una correlación estadística de menciones públicas, "
            "NO una imputación. Score≥0.5 indica co-ocurrencia notable, no causalidad."
        ),
    }


# ====================================================================
# Registro de rutas en app principal
# ====================================================================

def register_intelligence_routes(app: FastAPI) -> None:
    # ---- F1.1 facets ----
    @app.get("/api/alerts/facets")
    async def alerts_facets(days: int = Query(30, ge=1, le=365)):
        return JSONResponse(await _alerts_facets_impl(days=days))

    # ---- F1.2 critical contacts ----
    @app.get("/api/fiscal/critical-contacts")
    async def fiscal_critical_contacts(limit: int = Query(50, ge=1, le=200)):
        return JSONResponse(await _critical_contacts_impl(limit=limit))

    # ---- F1.3 contractor timeline ----
    @app.get("/api/fiscal/contractor/{nit}/timeline")
    async def fiscal_contractor_timeline(nit: str, days: int = Query(365, ge=30, le=1825)):
        return JSONResponse(await _contractor_timeline_impl(nit=nit, days=days))

    # ---- F1.4 entity profile ----
    @app.get("/api/fiscal/entity/{nombre}/profile")
    async def fiscal_entity_profile(nombre: str, days: int = Query(180, ge=30, le=1825)):
        return JSONResponse(await _entity_profile_impl(nombre=nombre, days=days))

    # ---- F1.5 export CSV ----
    @app.get("/api/alerts/export")
    async def alerts_export(
        days: int = Query(30, ge=1, le=365),
        category: str | None = Query(None),
        severity: str | None = Query(None),
        candidate: str | None = Query(None),
        format: str = Query("csv"),
    ):
        if format != "csv":
            raise HTTPException(400, "Solo formato 'csv' soportado")
        gen = await _alerts_export_csv(days, category, severity, candidate)
        if gen is None:
            raise HTTPException(503, "DB no disponible")
        filename = f"alerts_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        return StreamingResponse(
            gen,
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # ---- F1.6 watchlists CRUD ----
    @app.get("/api/watchlists")
    async def watchlist_get(user_id: str = Query(...)):
        return JSONResponse({"items": await watchlist_list(user_id)})

    @app.post("/api/watchlists")
    async def watchlist_post(item: WatchlistItem):
        created = await watchlist_add(item.user_id, item.kind, item.value, item.label)
        return JSONResponse(created, status_code=201)

    @app.delete("/api/watchlists/{item_id}")
    async def watchlist_delete(item_id: str, user_id: str = Query(...)):
        ok = await watchlist_remove(user_id, item_id)
        return JSONResponse({"deleted": ok}, status_code=200 if ok else 404)

    # ---- F1.6 saved searches CRUD ----
    @app.get("/api/saved-searches")
    async def saved_search_get(user_id: str = Query(...), scope: str | None = Query(None)):
        return JSONResponse({"items": await saved_search_list(user_id, scope)})

    @app.post("/api/saved-searches")
    async def saved_search_post(item: SavedSearchItem):
        created = await saved_search_add(item.user_id, item.scope, item.name, item.filters)
        return JSONResponse(created, status_code=201)

    @app.delete("/api/saved-searches/{item_id}")
    async def saved_search_del(item_id: str, user_id: str = Query(...)):
        ok = await saved_search_delete(user_id, item_id)
        return JSONResponse({"deleted": ok}, status_code=200 if ok else 404)

    # ---- F2.3 fiscal footprint ----
    @app.get("/api/candidates/{candidate_id}/fiscal-footprint")
    async def candidate_fiscal_footprint(candidate_id: str):
        return JSONResponse(await _fiscal_footprint_impl(candidate_id))

    # ---- F3 budget ----
    @app.get("/api/budget/overview")
    async def budget_overview_endpoint():
        return JSONResponse(await budget_overview())

    @app.get("/api/budget/tree")
    async def budget_tree_endpoint():
        """Jerarquía sector→entidad del último snapshot (treemap/sunburst/sankey)."""
        return JSONResponse(await budget_tree())

    @app.get("/api/budget/by-sector")
    async def budget_by_sector_endpoint(sector: str = Query(...)):
        return JSONResponse({"rows": await budget_by_sector(sector)})

    @app.get("/api/budget/history")
    async def budget_history_endpoint(
        codigo_entidad: str = Query(...),
        days: int = Query(60, ge=7, le=365),
    ):
        return JSONResponse({"rows": await budget_history(codigo_entidad, days)})

    @app.post("/api/budget/scan-now")
    async def budget_scan_now():
        """Ejecuta budget_monitor on-demand (para test/manual trigger)."""
        from workers.budget_monitor import run_budget_scan
        result = await run_budget_scan()
        return JSONResponse(result)

    @app.get("/api/budget/alerts")
    async def budget_alerts_endpoint(
        limit: int = Query(50, ge=1, le=500),
        severity: str | None = Query(None),
        sector: str | None = Query(None),
    ):
        rows = await budget_alerts(limit=limit, severity=severity, sector=sector)
        return JSONResponse({"rows": rows, "total": len(rows)})

    @app.get("/api/budget/ranking")
    async def budget_ranking_endpoint(
        order: str = Query("desc", regex="^(asc|desc)$"),
        limit: int = Query(20, ge=1, le=200),
        min_apropiacion: float = Query(1_000_000_000.0, ge=0),
    ):
        rows = await budget_ranking(order=order, limit=limit, min_apropiacion=min_apropiacion)
        return JSONResponse({"rows": rows, "order": order, "total": len(rows)})

    @app.get("/api/budget/entities")
    async def budget_entities_endpoint(
        q: str = Query("", max_length=200),
        limit: int = Query(20, ge=1, le=100),
    ):
        rows = await budget_entities_search(q=q, limit=limit)
        return JSONResponse({"rows": rows, "total": len(rows)})

    @app.post("/api/correlator/run-now")
    async def correlator_run_now():
        """Ejecuta candidate_fiscal_correlator on-demand."""
        from workers.candidate_fiscal_correlator import run_correlator
        result = await run_correlator()
        return JSONResponse(result)
