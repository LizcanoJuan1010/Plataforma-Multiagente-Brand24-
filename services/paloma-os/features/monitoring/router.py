"""
Registro dinámico de sujetos monitoreados — Router FastAPI.

CRUD de sujetos (`monitoring_subjects`), objetivo/evento configurable
(`monitoring_objective`) y reglas de alerta (`monitoring_alert_rules`).
La auth global (`verify_api_key`) ya cubre todas las rutas `/api/*`.
"""
import logging

from fastapi import APIRouter, HTTPException, Query, Request

from storage import monitoring_subjects_storage as store

logger = logging.getLogger("paloma.monitoring")

router = APIRouter(prefix="/api", tags=["monitoring"])


# ---------------------------------------------------------------------------
# Sujetos
# ---------------------------------------------------------------------------

@router.get("/subjects")
async def api_list_subjects(
    active: bool | None = Query(None, description="Filtrar por activos"),
    type: str | None = Query(None, description="Filtrar por tipo"),
):
    items = await store.list_subjects(active_only=bool(active), type_=type)
    return {"subjects": items, "total": len(items)}


@router.get("/subjects/{slug}")
async def api_get_subject(slug: str):
    subj = await store.get_subject(slug)
    if subj is None:
        raise HTTPException(status_code=404, detail=f"Sujeto no encontrado: {slug}")
    return subj


@router.post("/subjects")
async def api_create_subject(request: Request):
    data = await request.json()
    try:
        created = await store.create_subject(data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except FileExistsError as e:
        raise HTTPException(status_code=409, detail=str(e))
    return created


@router.put("/subjects/{slug}")
async def api_update_subject(slug: str, request: Request):
    patch = await request.json()
    try:
        updated = await store.update_subject(slug, patch)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Sujeto no encontrado: {slug}")
    return updated


@router.delete("/subjects/{slug}")
async def api_delete_subject(slug: str):
    ok = await store.delete_subject(slug)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Sujeto no encontrado: {slug}")
    return {"ok": True, "slug": slug, "soft_deleted": True}


@router.post("/subjects/{slug}/primary")
async def api_set_primary(slug: str):
    try:
        subj = await store.set_primary(slug)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Sujeto no encontrado: {slug}")
    return subj


@router.post("/subjects/{slug}/toggle")
async def api_toggle_subject(slug: str, request: Request):
    active = None
    try:
        body = await request.json()
        if isinstance(body, dict) and "active" in body:
            active = bool(body["active"])
    except Exception:
        active = None
    try:
        subj = await store.toggle_active(slug, active)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Sujeto no encontrado: {slug}")
    return subj


@router.post("/subjects/seed")
async def api_seed_subjects():
    """Siembra/reconcilia el registro (idempotente)."""
    res = await store.seed_if_empty()
    return res


# ---------------------------------------------------------------------------
# Objetivo / evento configurable
# ---------------------------------------------------------------------------

@router.get("/objective")
async def api_get_objective():
    return await store.get_objective()


@router.put("/objective")
async def api_set_objective(request: Request):
    data = await request.json()
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="body debe ser objeto")
    return await store.set_objective(data)


# ---------------------------------------------------------------------------
# Reglas de alerta
# ---------------------------------------------------------------------------

@router.get("/alert-rules")
async def api_get_alert_rules():
    rules = await store.get_alert_rules()
    return {"rules": rules, "total": len(rules)}


@router.put("/alert-rules")
async def api_set_alert_rules(request: Request):
    body = await request.json()
    rules = body.get("rules") if isinstance(body, dict) else body
    try:
        saved = await store.set_alert_rules(rules)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"rules": saved, "total": len(saved)}
