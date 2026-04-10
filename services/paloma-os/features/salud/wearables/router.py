"""
Salud Wearables router — Apple Watch + Whoop via Terra.

Mounted under /api/salud (so paths become /api/salud/wearables/...).
Auth: this router accepts user_id via query param / body for now, matching the
rest of the salud module which is consumed by NextAuth-protected pages.
Wire it to a real dependency injection auth layer when one exists.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Body, Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field
from sse_starlette.sse import EventSourceResponse

from clients import terra_client

from .service import (
    AlertService,
    ConnectionService,
    GroupService,
    SampleService,
    KNOWN_METRICS,
)
from .terra_normalizer import normalize_payload
from .rules_engine import evaluate_samples
from .sse_hub import publish_user, subscribe, unsubscribe

log = logging.getLogger("salud.wearables")

router = APIRouter(prefix="/wearables", tags=["Salud - Wearables"])
groups_router = APIRouter(prefix="/groups", tags=["Salud - Wearables Groups"])
alerts_router = APIRouter(prefix="/alerts", tags=["Salud - Wearables Alerts"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class ConnectRequest(BaseModel):
    user_id: str
    providers: Optional[list[str]] = None  # default ["APPLE", "WHOOP"]
    success_url: Optional[str] = None
    failure_url: Optional[str] = None


class SharingUpdate(BaseModel):
    user_id: str
    provider: str
    metrics: list[str]


class GroupCreate(BaseModel):
    owner_id: str
    name: str = Field(min_length=1, max_length=80)


class InviteCreate(BaseModel):
    email: EmailStr


class InviteAccept(BaseModel):
    user_id: str
    email: EmailStr


class GroupSharingUpdate(BaseModel):
    user_id: str
    metrics: list[str]


# ---------------------------------------------------------------------------
# Connection endpoints
# ---------------------------------------------------------------------------


@router.post("/connect", summary="Iniciar conexion con un wearable (Terra Widget)")
async def connect(req: ConnectRequest):
    if not terra_client.is_configured():
        raise HTTPException(
            status_code=503,
            detail="Terra API no configurada (TERRA_API_KEY/TERRA_DEV_ID)",
        )
    try:
        session = await terra_client.generate_widget_session(
            reference_id=req.user_id,
            providers=req.providers,
            auth_success_redirect_url=req.success_url,
            auth_failure_redirect_url=req.failure_url,
        )
    except terra_client.TerraClientError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {"url": session.get("url"), "session_id": session.get("session_id")}


@router.get("/connections", summary="Listar conexiones del usuario")
async def list_connections(user_id: str = Query(...)):
    items = await ConnectionService.list_for_user(user_id)
    return {"items": items, "total": len(items)}


@router.delete("/connections/{provider}", summary="Desconectar un wearable")
async def disconnect(provider: str, user_id: str = Query(...)):
    conns = await ConnectionService.list_for_user(user_id)
    target = next((c for c in conns if c.get("provider") == provider), None)
    if not target:
        raise HTTPException(status_code=404, detail="Conexion no encontrada")
    try:
        if target.get("terra_user_id"):
            await terra_client.deauthenticate_user(target["terra_user_id"])
    except Exception as e:
        log.warning("Terra deauth failed: %s", e)
    ok = await ConnectionService.disconnect(user_id, provider)
    return {"ok": ok}


@router.patch("/sharing", summary="Cambiar metricas compartidas (mi propio dispositivo)")
async def update_sharing(body: SharingUpdate):
    bad = [m for m in body.metrics if m not in KNOWN_METRICS]
    if bad:
        raise HTTPException(status_code=400, detail=f"Metricas desconocidas: {bad}")
    ok = await ConnectionService.update_sharing(body.user_id, body.provider, body.metrics)
    return {"ok": ok}


# ---------------------------------------------------------------------------
# Webhook (Terra → us)
# ---------------------------------------------------------------------------


@router.post("/webhook", summary="Webhook de Terra (receptor)")
async def terra_webhook(
    request: Request,
    terra_signature: Optional[str] = Header(default=None, alias="terra-signature"),
):
    raw = await request.body()
    if not terra_client.verify_webhook_signature(raw, terra_signature):
        raise HTTPException(status_code=401, detail="Firma invalida")
    try:
        payload = json.loads(raw.decode("utf-8") or "{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="JSON invalido")

    # Terra "auth" event when widget completes
    event_type = (payload.get("type") or "").lower()
    user_block = payload.get("user") or {}
    terra_user_id = user_block.get("user_id")
    provider = (user_block.get("provider") or "").lower()
    reference_id = user_block.get("reference_id")  # our user_id

    if event_type == "auth":
        if reference_id and terra_user_id:
            await ConnectionService.upsert_connection(
                user_id=reference_id,
                provider=provider or "unknown",
                terra_user_id=terra_user_id,
                scopes=user_block.get("scopes") or [],
                status="connected",
            )
        return {"ok": True, "handled": "auth"}

    if event_type == "deauth":
        if reference_id and provider:
            await ConnectionService.disconnect(reference_id, provider)
        return {"ok": True, "handled": "deauth"}

    # Data events: resolve our user via terra_user_id
    if not terra_user_id:
        return {"ok": True, "handled": "ignored_no_user"}
    conn = await ConnectionService.find_by_terra_user_id(terra_user_id)
    if not conn:
        log.warning("Webhook for unknown terra_user_id=%s", terra_user_id)
        return {"ok": True, "handled": "unknown_user"}
    user_id = conn["user_id"]
    provider = conn.get("provider") or provider or "unknown"

    samples = normalize_payload(payload, user_id=user_id, provider=provider)
    if samples:
        await SampleService.insert_samples(samples)
        # Push raw samples to subscribers (lightweight payload)
        for s in samples:
            await publish_user(
                user_id,
                "sample",
                {
                    "metric": s["metric"],
                    "value": s["value"],
                    "unit": s["unit"],
                    "ts": s["ts"].isoformat() if isinstance(s["ts"], datetime) else s["ts"],
                    "provider": provider,
                },
            )
        # Evaluate rules + AI alerts asynchronously so the webhook returns fast
        asyncio.create_task(_safe_evaluate(user_id, samples))
    return {"ok": True, "handled": event_type, "samples": len(samples)}


async def _safe_evaluate(user_id: str, samples: list[dict]):
    try:
        await evaluate_samples(user_id, samples)
    except Exception as e:
        log.exception("evaluate_samples failed for user_id=%s: %s", user_id, e)


# ---------------------------------------------------------------------------
# Data endpoints
# ---------------------------------------------------------------------------


@router.get("/latest", summary="Ultimos valores por metrica")
async def latest(
    user_id: str = Query(...),
    metrics: Optional[str] = Query(None, description="CSV de metricas a filtrar"),
):
    metric_list = [m.strip() for m in metrics.split(",")] if metrics else None
    data = await SampleService.latest(user_id, metric_list)
    return {"items": data}


@router.get("/history", summary="Serie historica de una metrica")
async def history(
    user_id: str = Query(...),
    metric: str = Query(...),
    from_ts: Optional[str] = Query(None, alias="from"),
    to_ts: Optional[str] = Query(None, alias="to"),
    limit: int = Query(1000, ge=1, le=5000),
):
    def _p(x: Optional[str]):
        if not x:
            return None
        try:
            return datetime.fromisoformat(x.replace("Z", "+00:00"))
        except Exception:
            return None

    items = await SampleService.history(
        user_id=user_id,
        metric=metric,
        from_dt=_p(from_ts),
        to_dt=_p(to_ts),
        limit=limit,
    )
    return {"metric": metric, "items": items, "total": len(items)}


@router.get("/stream", summary="SSE en tiempo real (samples + alertas)")
async def stream(
    user_id: str = Query(...),
    group_ids: Optional[str] = Query(None, description="CSV de group_id"),
):
    gids = [g.strip() for g in group_ids.split(",")] if group_ids else []
    sub = subscribe(user_id, gids)

    async def event_generator():
        # Initial hello + latest snapshot
        latest_snapshot = await SampleService.latest(user_id)
        yield {
            "event": "hello",
            "data": json.dumps(
                {"user_id": user_id, "snapshot": latest_snapshot, "ts": datetime.now(timezone.utc).isoformat()}
            ),
        }
        try:
            while True:
                try:
                    msg = await asyncio.wait_for(sub.queue.get(), timeout=25.0)
                    yield {"event": msg["type"], "data": json.dumps(msg["data"])}
                except asyncio.TimeoutError:
                    # keep-alive ping
                    yield {"event": "ping", "data": "{}"}
        finally:
            unsubscribe(sub)

    return EventSourceResponse(event_generator())


# ---------------------------------------------------------------------------
# Groups
# ---------------------------------------------------------------------------


@groups_router.post("", summary="Crear grupo")
async def create_group(body: GroupCreate):
    g = await GroupService.create_group(body.owner_id, body.name)
    return g


@groups_router.get("", summary="Listar mis grupos")
async def list_groups(user_id: str = Query(...)):
    items = await GroupService.list_for_user(user_id)
    return {"items": items, "total": len(items)}


@groups_router.get("/{group_id}/dashboard", summary="Dashboard agregado del grupo")
async def group_dashboard(group_id: str):
    data = await GroupService.aggregate_dashboard(group_id)
    if not data:
        raise HTTPException(status_code=404, detail="Grupo no encontrado")
    return data


@groups_router.post("/{group_id}/invite", summary="Invitar a miembro por email")
async def invite_to_group(group_id: str, body: InviteCreate):
    g = await GroupService.get(group_id)
    if not g:
        raise HTTPException(status_code=404, detail="Grupo no encontrado")
    invite = await GroupService.create_invite(group_id, body.email)
    # Email delivery: integrate with existing clients/email_service if desired.
    return invite


@groups_router.post("/join/{token}", summary="Aceptar invitacion a grupo")
async def join_group(token: str, body: InviteAccept):
    g = await GroupService.accept_invite(token, body.user_id, body.email)
    if not g:
        raise HTTPException(status_code=400, detail="Invitacion invalida o expirada")
    return g


@groups_router.patch("/{group_id}/sharing", summary="Cambiar mis metricas compartidas en el grupo")
async def update_group_sharing(group_id: str, body: GroupSharingUpdate):
    bad = [m for m in body.metrics if m not in KNOWN_METRICS]
    if bad:
        raise HTTPException(status_code=400, detail=f"Metricas desconocidas: {bad}")
    ok = await GroupService.update_member_sharing(group_id, body.user_id, body.metrics)
    return {"ok": ok}


# ---------------------------------------------------------------------------
# Alerts
# ---------------------------------------------------------------------------


@alerts_router.get("", summary="Listar alertas del usuario")
async def list_alerts(user_id: str = Query(...), limit: int = Query(50, ge=1, le=200)):
    items = await AlertService.list_for_user(user_id, limit=limit)
    return {"items": items, "total": len(items)}


@alerts_router.post("/{alert_id}/ack", summary="Marcar alerta como leida")
async def ack_alert(alert_id: str, user_id: str = Query(...)):
    ok = await AlertService.acknowledge(alert_id, user_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Alerta no encontrada")
    return {"ok": True}


@router.get("/metrics", summary="Metricas conocidas (para UI)")
async def known_metrics():
    return {"items": sorted(KNOWN_METRICS)}
