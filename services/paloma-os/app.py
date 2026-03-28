"""
PalomaOS - Aplicacion principal.
Servidor FastAPI con Jinja2, SSE streaming y memoria persistente.
Herramientas (web search, file reader) integradas directamente — sin MCP.
Optimizado para free-tier deployment (Railway, Render, Fly.io).
"""
import sys
print("[BOOT] app.py cargando — imports iniciando...", flush=True)

try:
    import asyncio
    import json
    import os
    from contextlib import asynccontextmanager

    from datetime import datetime, timezone
    print("[BOOT] stdlib OK", flush=True)

    from fastapi import Depends, FastAPI, HTTPException, Request, Query
    from fastapi.middleware.cors import CORSMiddleware
    print("[BOOT] fastapi OK", flush=True)

    from fastapi.responses import HTMLResponse, JSONResponse
    from fastapi.staticfiles import StaticFiles
    from fastapi.templating import Jinja2Templates
    from pydantic import BaseModel, Field
    from sse_starlette.sse import EventSourceResponse
    print("[BOOT] web frameworks OK", flush=True)

    from config import TEMPLATES_DIR, STATIC_DIR, MCP_SERVERS_DIR
    print("[BOOT] config OK", flush=True)

    print("[BOOT] importando core.tools (ddgs, pytrends)...", flush=True)
    from core.tools import get_tools_schema, call_tool, set_mcp_manager
    print("[BOOT] core.tools OK", flush=True)

    print("[BOOT] importando core.agents...", flush=True)
    from core.agents import AgentOrchestrator, DIVISIONS
    print("[BOOT] core.agents OK", flush=True)

    from core.mcp_client import MCPManager, MCPServerConfig
    from core.memory import add_memory, get_memories, clear_memories
    print("[BOOT] core (mcp, memory) OK", flush=True)

    from handlers.whatsapp_handler import (
        handle_webhook_event, alert_subscribers, inbound_subscribers,
        recent_alerts, qr_cache, connection_cache, compliance_gate,
    )
    print("[BOOT] whatsapp_handler OK", flush=True)

    from clients.evolution_client import evolution_client
    print("[BOOT] evolution_client OK", flush=True)

    from storage.whatsapp_storage import (
        get_alerts, get_audit_log, get_group_messages_range,
        get_all_chatbot_conversations, get_chatbot_conversation,
        get_poll_results, get_active_polls, get_monitored_groups,
        set_human_override,
    )
    from features.territorial import fetch_territorial_data
    from handlers.social_media_handler import (
        collection_loop, collect_social_mentions,
        social_media_subscribers, pending_response_subscribers,
        recent_social_items, handle_approve, handle_reject,
    )
    from storage.social_media_storage import (
        get_comments as sm_get_comments, get_pending_responses,
        get_sentiment_history, get_response_audit,
        get_settings as sm_get_settings, update_settings as sm_update_settings,
    )
    from features.activity_log import (
        get_activity, get_activities, get_activity_stats,
    )
    from core.orchestrator_telemetry import (
        telemetry_subscribers, recent_telemetry,
        emit_event, get_stats_with_divisions,
    )
    from workers.scheduler import (
        scheduler_loop, get_scheduler_status, get_scheduler_history,
    )
    from workers.monitor import (
        monitor_loop, get_monitor_status, get_monitor_items,
        get_monitor_alerts, monitor_alert_subscribers,
    )
    from workers.fiscal_monitor import (
        fiscal_monitor_loop, get_fiscal_monitor_status,
        fiscal_alert_subscribers, fiscal_contract_subscribers,
        _detect_anomalies,
    )
    print("[BOOT] handlers + workers OK", flush=True)

    from storage.fiscal_storage import (
        get_contracts as fiscal_get_contracts,
        get_fiscal_alerts as fiscal_get_alerts_storage,
        get_fiscal_stats as fiscal_get_stats_storage,
        get_contractor_profile as fiscal_get_contractor,
        get_fiscal_reports as fiscal_get_reports_storage,
        get_report as fiscal_get_report,
    )
    from storage.strategy_storage import (
        get_latest_strategy, get_strategies as get_all_strategies,
        get_strategy_directives as get_strategy_directives_text,
    )
    from storage.content_storage import (
        get_drafts as content_get_drafts,
        get_content_calendar as content_get_calendar,
        approve_draft as content_approve_draft,
        reject_draft as content_reject_draft,
        mark_published as content_mark_published,
        get_content_stats as content_get_stats,
        create_draft as content_create_draft,
    )
    from storage.video_storage import (
        get_video_briefs as video_get_briefs,
        get_weekly_plan as video_get_weekly_plan,
    )
    from clients.calendar_client import (
        get_upcoming_events as calendar_get_events,
        get_daily_agenda as calendar_get_agenda,
        get_electoral_calendar as calendar_get_electoral,
    )
    from storage.analytics_storage import get_daily_metrics, get_metrics_summary
    from db import connect_db, close_db, ensure_indexes
    from features.alerts import (
        get_alerts as alerts_get_all, mark_alert_read, mark_all_read,
        delete_alert as alerts_delete, get_unread_count,
    )
    from features.calendar_events import (
        create_event as ce_create, update_event as ce_update,
        delete_event as ce_delete,
    )
    from features.daily_brief import (
        get_briefs, get_brief_by_id, DailyBriefGenerator,
        get_subscribers, add_subscriber, toggle_subscriber, remove_subscriber,
    )
    from features.compliance_engine import ComplianceEngine
    from features.compliance_audit import get_latest_audit
    from features.profiler import PoliticalProfiler
    from features.conversations import (
        save_conversation, get_conversation, list_conversations,
        delete_conversation,
    )
    from handlers.legal_handler import (
        legal_scan_loop, get_legal_monitor_status, legal_alert_subscribers,
        get_opponent_legal_actions_map, get_weekly_legal_report,
    )
    from storage.legal_storage import (
        get_alerts as legal_get_alerts, get_norms as legal_get_norms,
        get_risks as legal_get_risks, get_communications as legal_get_communications,
        update_communication_status as legal_update_comm_status,
        get_cases as legal_get_cases, get_legal_stats,
    )
    print("[BOOT] storage + features OK", flush=True)

except Exception as boot_err:
    print(f"[BOOT] FATAL - Import fallo: {boot_err}", flush=True)
    import traceback
    traceback.print_exc()
    sys.exit(1)

print("[BOOT] TODOS los imports OK", flush=True)


# ---- Application Lifespan ----

orchestrator: AgentOrchestrator | None = None
mcp_manager: MCPManager | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global orchestrator, mcp_manager
    import sys
    import traceback

    print("=" * 60, flush=True)
    print("[STARTUP] PalomaOS lifespan INICIANDO...", flush=True)
    print(f"[STARTUP] Python: {sys.version}", flush=True)
    print(f"[STARTUP] PORT={os.getenv('PORT', 'NO DEFINIDO')}", flush=True)
    print(f"[STARTUP] RENDER={os.getenv('RENDER', 'NO DEFINIDO')}", flush=True)
    print(f"[STARTUP] MONGODB_URI={'configurado' if os.getenv('MONGODB_URI') else 'NO DEFINIDO'}", flush=True)
    print(f"[STARTUP] OPENAI_API_KEY={'configurado' if os.getenv('OPENAI_API_KEY') else 'NO DEFINIDO'}", flush=True)
    print(f"[STARTUP] OPENAI_API_BASE={os.getenv('OPENAI_API_BASE', 'NO DEFINIDO')}", flush=True)
    print("=" * 60, flush=True)

    # Paso 1: Validar config
    try:
        print("[STARTUP] Paso 1/5: Validando configuracion...", flush=True)
        from config import validate_config
        validate_config()
        print("[STARTUP] Paso 1/5: OK - Configuracion validada", flush=True)
    except Exception as e:
        print(f"[STARTUP] FATAL Paso 1/5: validate_config FALLO: {e}", flush=True)
        traceback.print_exc()
        raise

    # Paso 2: Conectar MongoDB
    try:
        print("[STARTUP] Paso 2/5: Conectando a MongoDB...", flush=True)
        await connect_db()
        print("[STARTUP] Paso 2/5: OK - MongoDB conectado", flush=True)
    except Exception as e:
        print(f"[STARTUP] ERROR Paso 2/5: MongoDB FALLO: {e}", flush=True)
        traceback.print_exc()
        print("[STARTUP] Continuando sin MongoDB (fallback JSON local)...", flush=True)

    # Paso 3: Crear indices MongoDB
    try:
        print("[STARTUP] Paso 3/5: Creando indices MongoDB...", flush=True)
        await ensure_indexes()
        print("[STARTUP] Paso 3/5: OK - Indices creados", flush=True)
    except Exception as e:
        print(f"[STARTUP] ERROR Paso 3/5: ensure_indexes FALLO: {e}", flush=True)
        traceback.print_exc()
        print("[STARTUP] Continuando sin indices...", flush=True)

    # Paso 4: Cargar agentes
    try:
        print("[STARTUP] Paso 4/5: Cargando agentes AI...", flush=True)
        orchestrator = AgentOrchestrator()
        orchestrator.load_agents()
        print(f"[STARTUP] Paso 4/5: OK - Agentes cargados", flush=True)
    except Exception as e:
        print(f"[STARTUP] FATAL Paso 4/5: Carga de agentes FALLO: {e}", flush=True)
        traceback.print_exc()
        raise

    # Paso 5: MCP servers (solo local)
    is_cloud = os.getenv("RENDER", "") or os.getenv("RAILWAY_ENVIRONMENT", "")
    if not is_cloud:
        try:
            print("[STARTUP] Paso 5/5: Iniciando MCP servers (modo local)...", flush=True)
            import shutil
            mcp_manager = MCPManager()
            twitter_server = MCP_SERVERS_DIR / "twitter_server.py"
            python_cmd = shutil.which("python3") or shutil.which("python") or "python3"
            if twitter_server.exists():
                mcp_manager.register_server(MCPServerConfig(
                    name="twitter",
                    command=python_cmd,
                    args=[str(twitter_server)],
                ))

            firecrawl_server = MCP_SERVERS_DIR / "firecrawl_server.py"
            if firecrawl_server.exists():
                mcp_manager.register_server(MCPServerConfig(
                    name="firecrawl",
                    command=python_cmd,
                    args=[str(firecrawl_server)],
                ))

            if mcp_manager._server_configs:
                await mcp_manager.connect_all(timeout=30.0)
                print(f"[STARTUP] Paso 5/5: OK - MCP servers conectados ({len(mcp_manager._tools)} tools)", flush=True)
                set_mcp_manager(mcp_manager)
            else:
                print(f"[STARTUP] Paso 5/5: No hay MCP servers en {MCP_SERVERS_DIR}", flush=True)
        except Exception as e:
            print(f"[STARTUP] ERROR Paso 5/5: MCP servers FALLO (no critico): {e}", flush=True)
            traceback.print_exc()
    else:
        print("[STARTUP] Paso 5/5: SKIP - Entorno cloud detectado, MCP subprocesos deshabilitados", flush=True)

    # Iniciar tareas en background
    print("[STARTUP] Lanzando tareas background (social, scheduler, monitor, legal, fiscal)...", flush=True)
    social_task = asyncio.create_task(collection_loop())
    scheduler_task = asyncio.create_task(scheduler_loop(orchestrator))
    monitor_task = asyncio.create_task(monitor_loop(orchestrator))
    legal_task = asyncio.create_task(legal_scan_loop(orchestrator))
    fiscal_task = asyncio.create_task(fiscal_monitor_loop(orchestrator))

    port = os.getenv("PORT", "8000")
    print("=" * 60, flush=True)
    print(f"[STARTUP] LISTO - PalomaOS escuchando en puerto {port}", flush=True)
    print("=" * 60, flush=True)

    yield

    # Cleanup
    print("[SHUTDOWN] Cerrando PalomaOS...", flush=True)
    social_task.cancel()
    scheduler_task.cancel()
    monitor_task.cancel()
    legal_task.cancel()
    fiscal_task.cancel()
    if mcp_manager:
        await mcp_manager.shutdown()
    try:
        await evolution_client.close()
    except Exception:
        pass
    await close_db()
    print("[SHUTDOWN] PalomaOS cerrado.", flush=True)


# ---- API Key Auth ----

async def verify_api_key(request: Request):
    """Validates API key. Skipped for webhook and health endpoints."""
    # Public endpoints - no auth required
    public_paths = {"/api/whatsapp/webhook", "/api/health", "/", "/api/whatsapp/qr"}
    if request.url.path in public_paths:
        return
    expected = os.getenv("API_SECRET_KEY", "")
    if not expected:
        return  # Dev mode
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="API key requerida")
    if auth.split(" ", 1)[1] != expected:
        raise HTTPException(status_code=403, detail="API key invalida")


# ---- FastAPI App ----

app = FastAPI(
    title="PalomaOS",
    description="Plataforma multi-agente para la campana presidencial",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    dependencies=[Depends(verify_api_key)],
)

_allowed_origins = [
    o.strip() for o in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:3000,http://localhost:3001",
    ).split(",") if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))


# ---- Routes ----

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    response = templates.TemplateResponse(request, "index.html")
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    return response


@app.get("/health")
async def health():
    agents_loaded = len(orchestrator._agents) if orchestrator else 0
    return {"status": "ok", "agents_loaded": agents_loaded}


@app.get("/api/health")
async def health_check():
    """Health check for all system components."""
    agents_count = len(orchestrator.get_all_agents()) if orchestrator else 0
    checks = {
        "status": "ok" if agents_count > 0 else "degraded",
        "agents_loaded": agents_count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    status_code = 200 if agents_count > 0 else 503
    return JSONResponse(checks, status_code=status_code)


@app.get("/territorial", response_class=HTMLResponse)
async def territorial(request: Request):
    return templates.TemplateResponse(request, "territorial.html")


@app.get("/api/territorial/data")
async def territorial_data(force: bool = Query(False)):
    """Devuelve datos de puestos de votacion desde Google Sheets."""
    try:
        data = await fetch_territorial_data(force=force)
        return JSONResponse(content=data)
    except Exception as e:
        return JSONResponse(content={"error": str(e)}, status_code=502)


@app.get("/api/agents")
async def get_agents():
    grouped = orchestrator.get_agents_by_division()
    result = []
    for div_id, agents in grouped.items():
        div_meta = DIVISIONS.get(div_id, {})
        result.append({
            "id": div_id,
            "name": div_meta.get("name", div_id),
            "color": div_meta.get("color", "#6B7280"),
            "agents": [
                {
                    "id": a.id,
                    "name": a.name,
                    "description": a.description,
                    "color": a.color,
                    "has_tools": bool(a.tools),
                    "quick_actions": a.quick_actions,
                }
                for a in agents
            ],
        })
    return JSONResponse(content=result)


class ChatRequest(BaseModel):
    agent_id: str = Field(..., max_length=100)
    message: str = Field(..., max_length=10000)
    history: list[dict] = Field(default_factory=list, max_length=50)


@app.post("/api/chat")
async def chat(req: ChatRequest):
    response_text = await orchestrator.run_agent(
        agent_id=req.agent_id,
        user_message=req.message,
        history=req.history,
    )
    return JSONResponse(content={"response": response_text})


@app.get("/api/chat/stream")
async def chat_stream(
    agent_id: str = Query(...),
    message: str = Query(...),
    history: str = Query("[]"),
):
    parsed_history = json.loads(history)

    async def event_generator():
        async for evt in orchestrator.run_agent_stream(
            agent_id=agent_id,
            user_message=message,
            history=parsed_history,
        ):
            yield {"event": evt["event"], "data": evt["data"]}
        yield {"event": "done", "data": "[DONE]"}

    return EventSourceResponse(event_generator())


# ---- Memory API ----

class MemoryRequest(BaseModel):
    agent_id: str
    content: str
    category: str = "general"


@app.post("/api/memory")
async def save_memory(req: MemoryRequest):
    """Guarda un recuerdo para un agente."""
    await add_memory(req.agent_id, req.content, req.category)
    return JSONResponse(content={"status": "ok"})


@app.get("/api/memory/{agent_id}")
async def get_agent_memories(agent_id: str):
    """Obtiene las memorias de un agente."""
    memories = await get_memories(agent_id)
    return JSONResponse(content=memories)


@app.delete("/api/memory/{agent_id}")
async def delete_agent_memories(agent_id: str):
    """Limpia las memorias de un agente."""
    await clear_memories(agent_id)
    return JSONResponse(content={"status": "cleared"})


# ---- WhatsApp API ----

@app.post("/api/whatsapp/webhook")
async def whatsapp_webhook(request: Request):
    """Recibe eventos de Evolution API (mensajes, QR, conexion, grupos)."""
    body = await request.json()
    asyncio.create_task(handle_webhook_event(body))
    return JSONResponse(content={"status": "received"})


@app.get("/api/whatsapp/alerts")
async def whatsapp_alerts_stream():
    """SSE stream de alertas de crisis en tiempo real para War Room."""
    queue = asyncio.Queue(maxsize=100)
    alert_subscribers.append(queue)

    async def event_generator():
        try:
            # Send recent alerts on connect
            for alert in recent_alerts:
                yield {"event": "alert", "data": json.dumps(alert)}
            # Stream new alerts
            while True:
                alert = await queue.get()
                yield {"event": "alert", "data": json.dumps(alert)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in alert_subscribers:
                alert_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.get("/api/whatsapp/inbound")
async def whatsapp_inbound_stream():
    """SSE stream de mensajes entrantes (chatbot + grupos)."""
    queue = asyncio.Queue(maxsize=100)
    inbound_subscribers.append(queue)

    async def event_generator():
        try:
            while True:
                msg = await queue.get()
                yield {"event": "message", "data": json.dumps(msg)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in inbound_subscribers:
                inbound_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.get("/api/whatsapp/monitor/{group_jid:path}")
async def whatsapp_monitor_group(group_jid: str, days: int = Query(7)):
    """Obtiene mensajes de un grupo monitoreado."""
    messages = get_group_messages_range(group_jid, days)
    return JSONResponse(content=messages)


@app.get("/api/whatsapp/monitor")
async def whatsapp_monitor_list():
    """Lista todos los grupos monitoreados."""
    groups = get_monitored_groups()
    return JSONResponse(content=groups)


@app.get("/api/whatsapp/chatbot/conversations")
async def whatsapp_chatbot_conversations():
    """Lista todas las conversaciones del chatbot."""
    conversations = get_all_chatbot_conversations()
    return JSONResponse(content=conversations)


@app.get("/api/whatsapp/chatbot/conversation/{phone}")
async def whatsapp_chatbot_conversation_detail(phone: str):
    """Obtiene el historial de una conversacion del chatbot."""
    messages = get_chatbot_conversation(phone)
    return JSONResponse(content=messages)


class TakeoverRequest(BaseModel):
    phone: str
    active: bool = True


@app.post("/api/whatsapp/chatbot/takeover")
async def whatsapp_chatbot_takeover(req: TakeoverRequest):
    """Activa/desactiva el control humano sobre una conversacion del chatbot."""
    set_human_override(req.phone, req.active)
    return JSONResponse(content={
        "status": "ok",
        "phone": req.phone,
        "human_override": req.active,
    })


@app.get("/api/whatsapp/polls/results/{poll_id}")
async def whatsapp_poll_results(poll_id: str):
    """Obtiene los resultados de una encuesta."""
    results = get_poll_results(poll_id)
    return JSONResponse(content=results)


@app.get("/api/whatsapp/polls")
async def whatsapp_polls_list():
    """Lista todas las encuestas activas."""
    polls = get_active_polls()
    return JSONResponse(content=polls)


class ComplianceCheckRequest(BaseModel):
    message_text: str
    context: str = "general"


@app.post("/api/whatsapp/compliance-check")
async def whatsapp_compliance_check(req: ComplianceCheckRequest):
    """Verifica cumplimiento legal de un mensaje antes de enviarlo."""
    result = await compliance_gate(req.message_text, req.context)
    return JSONResponse(content=result)


@app.get("/api/whatsapp/alerts/history")
async def whatsapp_alerts_history(days: int = Query(3)):
    """Obtiene el historial de alertas de crisis."""
    alerts = get_alerts(days)
    return JSONResponse(content=alerts)


@app.get("/api/whatsapp/audit")
async def whatsapp_audit_log(days: int = Query(7)):
    """Obtiene el audit log de mensajes enviados."""
    log = get_audit_log(days)
    return JSONResponse(content=log)


@app.get("/api/whatsapp/qr/{instance_name}")
async def whatsapp_get_qr(instance_name: str):
    """Obtiene el QR code cacheado de una instancia."""
    qr = qr_cache.get(instance_name, "")
    state = connection_cache.get(instance_name, {}).get("state", "disconnected")
    return JSONResponse(content={"qr": qr, "state": state})


# ---- Social Media API ----

@app.get("/api/social/comments")
async def social_comments(
    days: int = Query(7),
    platform: str = Query("all"),
    sentiment: str = Query("all"),
    limit: int = Query(50),
):
    """Obtiene comentarios de redes sociales filtrados."""
    comments = sm_get_comments(days=days, platform=platform, sentiment=sentiment, limit=limit)
    return JSONResponse(content=comments)


@app.get("/api/social/comments/stream")
async def social_comments_stream():
    """SSE stream de nuevos comentarios en tiempo real."""
    queue = asyncio.Queue(maxsize=100)
    social_media_subscribers.append(queue)

    async def event_generator():
        try:
            # Enviar items recientes al conectar
            for item in recent_social_items:
                yield {"event": "comment", "data": json.dumps(item)}
            # Stream nuevos
            while True:
                item = await queue.get()
                yield {"event": "comment", "data": json.dumps(item)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in social_media_subscribers:
                social_media_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.get("/api/social/sentiment")
async def social_sentiment(days: int = Query(30)):
    """Obtiene historial de sentimiento para graficas."""
    history = get_sentiment_history(days=days)
    return JSONResponse(content=history)


@app.get("/api/social/sentiment/entities")
async def social_sentiment_entities(days: int = Query(7)):
    """Sentimiento desglosado por entidad politica (Paloma, Petro, etc.)."""
    from handlers.social_media_handler import POLITICAL_ENTITIES
    history = get_sentiment_history(days=days)
    # Agregar info de entidades disponibles
    entities_meta = {
        eid: einfo["label"] for eid, einfo in POLITICAL_ENTITIES.items()
    }
    return JSONResponse(content={
        "entities": entities_meta,
        "history": history,
    })


@app.get("/api/social/pending")
async def social_pending():
    """Lista respuestas pendientes de aprobacion."""
    pending = get_pending_responses()
    return JSONResponse(content=pending)


@app.get("/api/social/pending/stream")
async def social_pending_stream():
    """SSE stream de respuestas pendientes en tiempo real."""
    queue = asyncio.Queue(maxsize=100)
    pending_response_subscribers.append(queue)

    async def event_generator():
        try:
            # Enviar pendientes actuales al conectar
            for item in get_pending_responses():
                yield {"event": "pending", "data": json.dumps(item)}
            # Stream nuevas
            while True:
                item = await queue.get()
                yield {"event": "pending", "data": json.dumps(item)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in pending_response_subscribers:
                pending_response_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.post("/api/social/approve/{response_id}")
async def social_approve(response_id: str):
    """Aprueba una respuesta pendiente."""
    result = await handle_approve(response_id)
    if result is None:
        return JSONResponse(content={"error": "Respuesta no encontrada"}, status_code=404)
    return JSONResponse(content=result)


@app.post("/api/social/reject/{response_id}")
async def social_reject(response_id: str, reason: str = Query("")):
    """Rechaza una respuesta pendiente."""
    result = await handle_reject(response_id, reason)
    if result is None:
        return JSONResponse(content={"error": "Respuesta no encontrada"}, status_code=404)
    return JSONResponse(content=result)


@app.post("/api/social/collect")
async def social_collect(query: str = Query("")):
    """Trigger manual para recolectar menciones. Sin query usa todos los keywords configurados."""
    keywords = [query] if query else None  # None = usa los keywords de settings/config
    comments = await collect_social_mentions(keywords=keywords)
    return JSONResponse(content={
        "collected": len(comments),
        "comments": comments[:20],
    })


@app.get("/api/social/audit")
async def social_audit(days: int = Query(7)):
    """Audit log de respuestas aprobadas y rechazadas."""
    audit = get_response_audit(days=days)
    return JSONResponse(content=audit)


@app.get("/api/social/settings")
async def social_settings_get():
    """Obtiene la configuracion de redes sociales."""
    return JSONResponse(content=sm_get_settings())


# ---- MCP Tools API ----

@app.get("/api/mcp/tools")
async def mcp_tools_list():
    """Lista las herramientas disponibles via MCP servers."""
    if not mcp_manager:
        return JSONResponse(content={"tools": []})
    tools = [
        {"name": t.name, "server": t.server_name, "description": t.description}
        for t in mcp_manager._tools.values()
    ]
    return JSONResponse(content={"tools": tools})


class MCPToolCallRequest(BaseModel):
    tool_name: str
    arguments: dict = {}


@app.post("/api/mcp/call")
async def mcp_tool_call(req: MCPToolCallRequest):
    """Ejecuta una herramienta MCP."""
    if not mcp_manager:
        return JSONResponse(content={"error": "MCP Manager no inicializado"}, status_code=503)
    result = await mcp_manager.call_tool(req.tool_name, req.arguments)
    return JSONResponse(content={"result": result})


class SocialSettingsRequest(BaseModel):
    human_approval_enabled: bool | None = None
    keywords: list[str] | None = None
    poll_interval_seconds: int | None = None
    auto_respond_to_positive: bool | None = None


@app.post("/api/social/settings")
async def social_settings_update(req: SocialSettingsRequest):
    """Actualiza la configuracion de redes sociales."""
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    settings = sm_update_settings(updates)
    return JSONResponse(content=settings)


# ---- Orchestrator Telemetry API (Centro Neural) ----

@app.get("/api/orchestrator/stream")
async def orchestrator_stream():
    """SSE stream de telemetria del orquestador en tiempo real."""
    queue = asyncio.Queue(maxsize=200)
    telemetry_subscribers.append(queue)

    async def event_generator():
        try:
            # Enviar eventos recientes al conectar
            for evt in recent_telemetry:
                yield {"event": "telemetry", "data": json.dumps(evt)}
            # Stream nuevos
            while True:
                evt = await queue.get()
                yield {"event": "telemetry", "data": json.dumps(evt)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in telemetry_subscribers:
                telemetry_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.get("/api/orchestrator/stats")
async def orchestrator_stats():
    """Retorna stats del orquestador + divisiones para el Centro Neural."""
    return JSONResponse(content=get_stats_with_divisions(orchestrator))


# ---- Agents Health API ----

@app.get("/api/agents/health")
async def agents_health_endpoint(hours: int = Query(24)):
    """Salud de todos los agentes: definicion + metricas + estado activo."""
    if not orchestrator:
        return JSONResponse({"error": "Orchestrator no disponible"}, status_code=503)

    # Get all agent definitions
    all_agents = orchestrator.get_all_agents()

    # Get activity stats with division map
    agent_division_map = {a.id: a.division for a in all_agents}
    stats = get_activity_stats(hours=hours, agent_division_map=agent_division_map)
    by_agent = stats.get("by_agent", {})

    # Get active agents from telemetry
    telemetry_stats = get_stats_with_divisions(orchestrator)
    active_set = set(telemetry_stats.get("active_agents", []))

    # Build per-agent health response
    agents_health = []
    for agent in all_agents:
        agent_stats = by_agent.get(agent.id, {})
        agents_health.append({
            "id": agent.id,
            "name": agent.name,
            "emoji": agent.emoji,
            "division": agent.division,
            "division_name": agent.division_name,
            "color": agent.color,
            "is_active": agent.id in active_set,
            "last_activity_at": agent_stats.get("last_activity_at"),
            "last_status": agent_stats.get("last_status"),
            "last_24h": {
                "total": agent_stats.get("total", 0),
                "success": agent_stats.get("success", 0),
                "error": agent_stats.get("error", 0),
                "tokens": agent_stats.get("tokens", 0),
                "avg_duration": agent_stats.get("avg_duration_ms"),
                "success_rate": agent_stats.get("success_rate", 100.0),
            },
        })

    # Build per-division health
    by_division = stats.get("by_division", {})
    divisions_health = []
    grouped = orchestrator.get_agents_by_division()
    for div_id, div_agents in grouped.items():
        div_meta = DIVISIONS.get(div_id, {})
        dstats = by_division.get(div_id, {})
        error_count = dstats.get("error", 0)
        success_rate = dstats.get("success_rate", 100.0)
        status_label = "healthy"
        if error_count > 0 and success_rate < 70:
            status_label = "critical"
        elif error_count > 0 or success_rate < 90:
            status_label = "warning"
        divisions_health.append({
            "id": div_id,
            "name": div_meta.get("name", div_id),
            "color": div_meta.get("color", "#6B7280"),
            "agent_count": len(div_agents),
            "total": dstats.get("total", 0),
            "success": dstats.get("success", 0),
            "error": error_count,
            "success_rate": success_rate,
            "tokens": dstats.get("tokens", 0),
            "status": status_label,
        })

    return JSONResponse({
        "agents": agents_health,
        "divisions": divisions_health,
        "summary": {
            "total_agents": len(all_agents),
            "active_agents": len(active_set),
            "total_activities": stats.get("total_activities", 0),
            "total_tokens": stats.get("total_tokens", 0),
            "success_rate": stats.get("success_rate", 0),
            "avg_duration_ms": stats.get("avg_duration_ms", 0),
        },
    })


# ---- Activity Log API ----

@app.get("/api/activity")
async def activity_list(
    hours: int = Query(24),
    limit: int = Query(100),
    agent_id: str = Query(None),
    division: str = Query(None),
    status: str = Query(None),
):
    """Lista las actividades proactivas recientes con filtros opcionales."""
    # Si se filtra por division, resolver agent_ids de esa division
    filter_agent_ids = None
    if division and orchestrator:
        grouped = orchestrator.get_agents_by_division()
        division_agents = grouped.get(division, [])
        filter_agent_ids = [a.id for a in division_agents]

    activities = get_activities(
        hours=hours, limit=limit,
        agent_id=agent_id,
        agent_ids=filter_agent_ids,
        status=status,
    )
    return JSONResponse(content=activities)


@app.get("/api/activity/stats")
async def activity_stats_endpoint(hours: int = Query(24)):
    """Estadisticas agregadas de actividad proactiva con breakdown por division."""
    # Build agent→division map
    agent_division_map = {}
    if orchestrator:
        for agent in orchestrator.get_all_agents():
            agent_division_map[agent.id] = agent.division
    stats = get_activity_stats(hours=hours, agent_division_map=agent_division_map)
    return JSONResponse(content=stats)


@app.get("/api/activity/{activity_id}")
async def activity_detail(activity_id: str):
    """Detalle de una actividad especifica."""
    act = get_activity(activity_id)
    if act is None:
        return JSONResponse(content={"error": "Actividad no encontrada"}, status_code=404)
    return JSONResponse(content=act)


# ---- Scheduler API ----

@app.get("/api/scheduler/status")
async def scheduler_status():
    """Estado del scheduler: jobs y proximas ejecuciones."""
    return JSONResponse(content=get_scheduler_status())


@app.get("/api/scheduler/history")
async def scheduler_history(limit: int = Query(10)):
    """Historial de ejecuciones del scheduler."""
    return JSONResponse(content=get_scheduler_history(limit=limit))


# ---- Monitor Proactivo API ----

@app.get("/api/monitor/status")
async def monitor_status():
    """Estado del pipeline de monitoreo proactivo."""
    return JSONResponse(content=get_monitor_status())


@app.get("/api/monitor/items")
async def monitor_items(limit: int = Query(50)):
    """Items recolectados por el monitor."""
    return JSONResponse(content=get_monitor_items(limit=limit))


@app.get("/api/monitor/alerts/recent")
async def monitor_alerts_recent(limit: int = Query(10)):
    """Alertas recientes del monitor (REST, no SSE)."""
    return JSONResponse(content=get_monitor_alerts(limit=limit))


@app.get("/api/monitor/alerts")
async def monitor_alerts_stream():
    """SSE stream de alertas del monitor proactivo."""
    queue = asyncio.Queue(maxsize=50)
    monitor_alert_subscribers.append(queue)

    async def event_generator():
        try:
            # Enviar alertas recientes al conectar
            for alert in get_monitor_alerts(limit=10):
                yield {"event": "alert", "data": json.dumps(alert)}
            # Stream nuevas
            while True:
                alert = await queue.get()
                yield {"event": "alert", "data": json.dumps(alert)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in monitor_alert_subscribers:
                monitor_alert_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


# ---- Legal API ----

@app.get("/api/legal/stats")
async def legal_stats_endpoint():
    return JSONResponse(get_legal_stats())


@app.get("/api/legal/alerts")
async def legal_alerts_endpoint(
    limit: int = Query(50), severity: str | None = Query(None),
):
    return JSONResponse(legal_get_alerts(limit=limit, severity=severity))


@app.get("/api/legal/norms")
async def legal_norms_endpoint(
    limit: int = Query(50), status: str | None = Query(None),
):
    return JSONResponse(legal_get_norms(limit=limit, status=status))


@app.get("/api/legal/risks")
async def legal_risks_endpoint(
    limit: int = Query(50), status: str | None = Query(None),
):
    return JSONResponse(legal_get_risks(limit=limit, status=status))


@app.get("/api/legal/communications")
async def legal_communications_endpoint(
    limit: int = Query(50), status: str | None = Query(None),
):
    return JSONResponse(legal_get_communications(limit=limit, status=status))


class LegalCommAction(BaseModel):
    reviewer: str | None = None


@app.post("/api/legal/communications/{comm_id}/approve")
async def legal_approve_communication(comm_id: str, body: LegalCommAction | None = None):
    reviewer = body.reviewer if body else None
    result = legal_update_comm_status(comm_id, "aprobado", reviewer)
    if not result:
        return JSONResponse({"error": "Comunicacion no encontrada"}, status_code=404)
    return JSONResponse(result)


@app.post("/api/legal/communications/{comm_id}/reject")
async def legal_reject_communication(comm_id: str, body: LegalCommAction | None = None):
    reviewer = body.reviewer if body else None
    result = legal_update_comm_status(comm_id, "rechazado", reviewer)
    if not result:
        return JSONResponse({"error": "Comunicacion no encontrada"}, status_code=404)
    return JSONResponse(result)


@app.get("/api/legal/cases")
async def legal_cases_endpoint(
    limit: int = Query(50),
    tipo: str | None = Query(None),
    status: str | None = Query(None),
):
    return JSONResponse(legal_get_cases(limit=limit, tipo=tipo, status=status))


@app.get("/api/legal/monitor/status")
async def legal_monitor_status_endpoint():
    return JSONResponse(get_legal_monitor_status())


@app.get("/api/legal/opponent-actions")
async def legal_opponent_actions_endpoint():
    """Output 3: Mapa de acciones legales de opositores (semanal)."""
    return JSONResponse(get_opponent_legal_actions_map())


@app.get("/api/legal/weekly-report")
async def legal_weekly_report_endpoint():
    """Output 4: Reporte semanal consolidado del panorama juridico-politico."""
    return JSONResponse(get_weekly_legal_report())


@app.get("/api/legal/alerts/stream")
async def legal_alerts_stream():
    queue: asyncio.Queue = asyncio.Queue(maxsize=50)
    legal_alert_subscribers.append(queue)

    async def event_generator():
        try:
            while True:
                alert = await queue.get()
                yield {
                    "event": "legal_alert",
                    "data": json.dumps(alert, ensure_ascii=False),
                }
        except asyncio.CancelledError:
            pass
        finally:
            if queue in legal_alert_subscribers:
                legal_alert_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


# ---- Fiscal API ----

@app.get("/api/fiscal/stats")
async def fiscal_stats_endpoint(hours: int = Query(24)):
    return JSONResponse(fiscal_get_stats_storage(hours=hours))


@app.get("/api/fiscal/contracts")
async def fiscal_contracts_endpoint(
    days: int = Query(7),
    entity: str | None = Query(None),
    contractor_nit: str | None = Query(None),
    min_value: float | None = Query(None),
    limit: int = Query(50),
):
    return JSONResponse(fiscal_get_contracts(
        days=days, entity=entity, contractor_nit=contractor_nit,
        min_value=min_value, limit=limit,
    ))


@app.get("/api/fiscal/contracts/stream")
async def fiscal_contracts_stream():
    """SSE stream de nuevos contratos recolectados."""
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    fiscal_contract_subscribers.append(queue)

    async def event_generator():
        try:
            while True:
                contracts = await queue.get()
                yield {
                    "event": "contracts",
                    "data": json.dumps(contracts, ensure_ascii=False),
                }
        except asyncio.CancelledError:
            pass
        finally:
            if queue in fiscal_contract_subscribers:
                fiscal_contract_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.get("/api/fiscal/alerts")
async def fiscal_alerts_endpoint(
    days: int = Query(7),
    severity: str | None = Query(None),
    limit: int = Query(50),
):
    return JSONResponse(fiscal_get_alerts_storage(
        days=days, severity=severity, limit=limit,
    ))


@app.get("/api/fiscal/alerts/stream")
async def fiscal_alerts_stream():
    """SSE stream de alertas fiscales."""
    queue: asyncio.Queue = asyncio.Queue(maxsize=50)
    fiscal_alert_subscribers.append(queue)

    async def event_generator():
        try:
            while True:
                alert = await queue.get()
                yield {
                    "event": "fiscal_alert",
                    "data": json.dumps(alert, ensure_ascii=False),
                }
        except asyncio.CancelledError:
            pass
        finally:
            if queue in fiscal_alert_subscribers:
                fiscal_alert_subscribers.remove(queue)

    return EventSourceResponse(event_generator())


@app.get("/api/fiscal/contractor/{nit}")
async def fiscal_contractor_endpoint(nit: str):
    profile = fiscal_get_contractor(nit)
    if not profile:
        return JSONResponse({"error": "Contratista no encontrado"}, status_code=404)
    return JSONResponse(profile)


@app.get("/api/fiscal/reports")
async def fiscal_reports_endpoint(limit: int = Query(20)):
    return JSONResponse(fiscal_get_reports_storage(limit=limit))


@app.get("/api/fiscal/reports/{report_id}")
async def fiscal_report_detail_endpoint(report_id: str):
    report = fiscal_get_report(report_id)
    if not report:
        return JSONResponse({"error": "Reporte no encontrado"}, status_code=404)
    return JSONResponse(report)


@app.get("/api/fiscal/monitor/status")
async def fiscal_monitor_status_endpoint():
    return JSONResponse(get_fiscal_monitor_status())


@app.get("/api/fiscal/anomalies")
async def fiscal_anomalies_endpoint(days: int = Query(7), limit: int = Query(30)):
    """Ejecuta deteccion de anomalias sobre contratos almacenados y devuelve resultados agrupados por entidad."""
    contracts = fiscal_get_contracts(days=days, limit=2000)
    if not contracts:
        return JSONResponse({"entities": [], "summary": {"total_flagged": 0, "total_critical": 0, "total_medium": 0, "total_entities": 0, "total_value_flagged": 0}})

    flagged = _detect_anomalies(contracts, contracts)

    # Persist flags back to storage so the monitor page shows them
    if flagged:
        from storage.fiscal_storage import update_contract_flags_batch
        update_contract_flags_batch(flagged)

    # Agrupar por entidad
    from collections import defaultdict
    by_entity: dict[str, list] = defaultdict(list)
    for c in flagged:
        by_entity[c.get("nombre_entidad", "Desconocida")].append(c)

    entities = []
    for ent_name, ent_contracts in by_entity.items():
        max_score = max(c.get("anomaly_score", 0) for c in ent_contracts)
        total_val = sum(float(c.get("valor_del_contrato", 0) or 0) for c in ent_contracts)
        criticos = sum(1 for c in ent_contracts if c.get("anomaly_severity") == "critica")
        all_flags = set()
        for c in ent_contracts:
            all_flags.update(f.split(":")[0] for f in c.get("anomaly_flags", []))

        # Proveedores involucrados
        proveedores = {}
        for c in ent_contracts:
            nit = c.get("documento_proveedor", "")
            if nit and nit != "No Definido":
                proveedores[nit] = c.get("proveedor_adjudicado", nit)

        entities.append({
            "entity_name": ent_name,
            "max_score": max_score,
            "severity": "critica" if criticos > 0 else "media",
            "flagged_count": len(ent_contracts),
            "critical_count": criticos,
            "total_value": total_val,
            "flag_types": sorted(all_flags),
            "contractors": [{"nit": k, "name": v} for k, v in list(proveedores.items())[:5]],
            "contracts": [
                {
                    "proceso": c.get("proceso_de_compra", ""),
                    "proveedor": c.get("proveedor_adjudicado", "N/A"),
                    "documento_proveedor": c.get("documento_proveedor", ""),
                    "valor": float(c.get("valor_del_contrato", 0) or 0),
                    "modalidad": c.get("modalidad_de_contratacion", ""),
                    "objeto": (c.get("objeto_del_contrato", "") or "")[:200],
                    "fecha_firma": (c.get("fecha_de_firma", "") or "").split("T")[0],
                    "duracion": c.get("duraci_n_del_contrato", ""),
                    "score": c.get("anomaly_score", 0),
                    "severity": c.get("anomaly_severity", "media"),
                    "flags": c.get("anomaly_flags", []),
                }
                for c in sorted(ent_contracts, key=lambda x: x.get("anomaly_score", 0), reverse=True)[:10]
            ],
        })

    entities.sort(key=lambda x: x["max_score"], reverse=True)
    entities = entities[:limit]

    total_flagged = len(flagged)
    total_critical = sum(1 for c in flagged if c.get("anomaly_severity") == "critica")
    total_medium = total_flagged - total_critical
    total_value = sum(float(c.get("valor_del_contrato", 0) or 0) for c in flagged)

    return JSONResponse({
        "entities": entities,
        "summary": {
            "total_flagged": total_flagged,
            "total_critical": total_critical,
            "total_medium": total_medium,
            "total_entities": len(by_entity),
            "total_value_flagged": total_value,
            "analyzed_contracts": len(contracts),
        },
    })


# ---- Strategy Endpoints ----

@app.get("/api/strategy/latest")
async def strategy_latest_endpoint():
    strategy = get_latest_strategy()
    if not strategy:
        return JSONResponse({"message": "No hay estrategia definida"}, status_code=404)
    return JSONResponse(strategy)


@app.get("/api/strategy/history")
async def strategy_history_endpoint(limit: int = Query(10)):
    return JSONResponse(get_all_strategies(limit=limit))


@app.get("/api/strategy/directives")
async def strategy_directives_endpoint():
    return JSONResponse({"directives": get_strategy_directives_text()})


# ---- Content Endpoints ----

@app.get("/api/content/calendar")
async def content_calendar_endpoint(date: str = Query(None)):
    return JSONResponse(content_get_calendar(date=date))


@app.get("/api/content/drafts")
async def content_drafts_endpoint(
    platform: str = Query(None),
    date: str = Query(None),
    limit: int = Query(50),
):
    return JSONResponse(content_get_drafts(platform=platform, date=date, limit=limit))


@app.post("/api/content/approve/{draft_id}")
async def content_approve_endpoint(draft_id: str):
    result = content_approve_draft(draft_id)
    if not result:
        return JSONResponse({"error": "Borrador no encontrado"}, status_code=404)
    return JSONResponse(result)


@app.post("/api/content/reject/{draft_id}")
async def content_reject_endpoint(draft_id: str, reason: str = Query("")):
    result = content_reject_draft(draft_id, reason=reason)
    if not result:
        return JSONResponse({"error": "Borrador no encontrado"}, status_code=404)
    return JSONResponse(result)


@app.post("/api/content/publish/{draft_id}")
async def content_publish_endpoint(draft_id: str):
    result = content_mark_published(draft_id)
    if not result:
        return JSONResponse({"error": "Borrador no encontrado o no aprobado"}, status_code=404)
    return JSONResponse(result)


@app.get("/api/content/stats")
async def content_stats_endpoint(days: int = Query(7)):
    return JSONResponse(content_get_stats(days=days))


@app.post("/api/content/register")
async def content_register_endpoint(request: Request):
    """Registra contenido generado desde alertas para auditoria."""
    body = await request.json()
    draft = content_create_draft(
        platform=body.get("platform", "twitter"),
        content=body.get("content", ""),
        media_suggestions=body.get("source_url", ""),
        post_type=body.get("type", "post"),
        scheduled_time=body.get("scheduled_time", ""),
    )
    # Add extra audit fields
    if draft:
        from storage.content_storage import _load_json, _save_json, DRAFTS_FILE
        drafts = _load_json(DRAFTS_FILE)
        for d in drafts:
            if d.get("id") == draft.get("id"):
                d["source_alert"] = body.get("alert_title", "")
                d["source_url"] = body.get("source_url", "")
                d["source_type"] = body.get("source_type", "alert")
                d["generated_by"] = "ai_agent"
                break
        _save_json(DRAFTS_FILE, drafts)
    return JSONResponse(draft or {"error": "No se pudo crear"})


# ---- Video Endpoints ----

@app.get("/api/video/briefs")
async def video_briefs_endpoint(platform: str = Query(None), limit: int = Query(20)):
    return JSONResponse(video_get_briefs(platform=platform, limit=limit))


@app.get("/api/video/weekly-plan")
async def video_weekly_plan_endpoint(week_start: str = Query(None)):
    plan = video_get_weekly_plan(week_start=week_start)
    if not plan:
        return JSONResponse({"message": "No hay plan de video para esta semana"}, status_code=404)
    return JSONResponse(plan)


# ---- Calendar Endpoints ----

@app.get("/api/calendar")
async def calendar_overview_endpoint():
    """Campaign calendar overview: countdown, current phase, milestones."""
    election_date_str = os.getenv("ELECTION_DATE", "2026-05-31")
    try:
        election_date = datetime.strptime(election_date_str, "%Y-%m-%d").date()
    except ValueError:
        election_date = datetime(2026, 5, 31).date()

    today = datetime.now(timezone.utc).date()
    days_to = (election_date - today).days

    # Determine current phase
    if days_to <= 7:
        phase = {"name": "Ultima Semana", "monitor_weight_multiplier": 3, "alert_threshold": "critical"}
    elif days_to <= 14:
        phase = {"name": "Recta Final", "monitor_weight_multiplier": 2.5, "alert_threshold": "maximum"}
    elif days_to <= 45:
        phase = {"name": "Fase Intensiva", "monitor_weight_multiplier": 2, "alert_threshold": "elevated"}
    else:
        phase = {"name": "Fase Temprana", "monitor_weight_multiplier": 1, "alert_threshold": "normal"}

    # Key milestones
    milestones_raw = [
        ("Cierre alianzas y coaliciones", "2026-03-01", "warning"),
        ("Elecciones legislativas", "2026-03-13", "info"),
        ("Cierre reportes financieros", "2026-04-30", "warning"),
        ("Cierre inscripcion testigos", "2026-04-30", "warning"),
        ("Debate presidencial", "2026-05-15", "info"),
        ("Sorteo tarjeton electoral", "2026-05-15", "info"),
        ("Prohibicion encuestas", "2026-05-24", "warning"),
        ("Silencio electoral", "2026-05-29", "critical"),
        ("Dia de elecciones", "2026-05-31", "critical"),
        ("Segunda vuelta (si aplica)", "2026-06-21", "critical"),
    ]
    all_milestones = []
    upcoming = []
    for name, date_str, severity in milestones_raw:
        try:
            d = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            continue
        remaining = (d - today).days
        entry = {
            "name": name,
            "date": date_str,
            "days_remaining": remaining,
            "severity": severity,
            "description": "",
        }
        all_milestones.append(entry)
        if remaining > 0:
            upcoming.append(entry)

    return JSONResponse({
        "election_date": election_date_str,
        "days_to_election": max(0, days_to),
        "current_phase": phase,
        "all_milestones": all_milestones,
        "upcoming_milestones": upcoming,
    })


@app.get("/api/calendar/events")
async def calendar_events_endpoint(days: int = Query(7)):
    return JSONResponse(calendar_get_events(days=days))


@app.get("/api/calendar/agenda")
async def calendar_agenda_endpoint(date: str = Query(None)):
    return JSONResponse({"agenda": calendar_get_agenda(date=date)})


@app.get("/api/calendar/electoral")
async def calendar_electoral_endpoint():
    return JSONResponse({"calendar": calendar_get_electoral()})


# ---- Analytics Endpoints ----

@app.get("/api/analytics/daily")
async def analytics_daily_endpoint(days: int = Query(7)):
    return JSONResponse(get_daily_metrics(days=days))


@app.get("/api/analytics/summary")
async def analytics_summary_endpoint(days: int = Query(7)):
    return JSONResponse(get_metrics_summary(days=days))


# ---- Alerts Endpoints ----

@app.get("/api/alerts")
async def api_get_alerts(limit: int = Query(50)):
    """Obtiene alertas unificadas de todos los módulos: sistema, legal, fiscal, monitor."""

    def _normalize_severity(raw) -> int:
        """Convierte severity a número 1-5."""
        if isinstance(raw, (int, float)) and raw > 0:
            return min(int(raw), 5)
        s = str(raw).lower()
        return {"critical": 5, "critica": 5, "alta": 4, "high": 4,
                "media": 3, "warning": 3, "medium": 3,
                "info": 2, "low": 2, "baja": 1}.get(s, 2)

    all_alerts = []

    # 1. Alertas generales del sistema (MongoDB/JSON)
    try:
        system_alerts = await alerts_get_all(limit)
        for a in system_alerts:
            a["_source"] = "system"
            a["severity"] = _normalize_severity(a.get("severity"))
        all_alerts.extend(system_alerts)
    except Exception:
        pass

    # 2. Alertas legales
    try:
        legal = legal_get_alerts(limit=limit)
        for a in legal:
            all_alerts.append({
                "id": a.get("id", ""),
                "agent_id": "legal_agent",
                "agent_name": "Monitor Jurídico",
                "title": a.get("titulo", ""),
                "message": a.get("descripcion", ""),
                "severity": _normalize_severity(a.get("tipo", "info")),
                "category": "legal",
                "timestamp": a.get("fecha", ""),
                "read": a.get("leida", False),
                "source_name": a.get("fuente", ""),
                "source_url": a.get("enlace", ""),
                "_source": "legal",
            })
    except Exception:
        pass

    # 3. Alertas fiscales
    try:
        fiscal = fiscal_get_alerts_storage(days=7, limit=limit)
        for a in fiscal:
            all_alerts.append({
                "id": a.get("id", ""),
                "agent_id": "fiscal_control",
                "agent_name": "Control Fiscal",
                "title": a.get("title", a.get("titulo", "")),
                "message": a.get("description", a.get("descripcion", "")),
                "severity": _normalize_severity(a.get("severity", a.get("tipo", "info"))),
                "category": "fiscal",
                "timestamp": a.get("created_at", a.get("fecha", "")),
                "read": a.get("read", False),
                "source_name": a.get("entity", a.get("fuente", "")),
                "_source": "fiscal",
            })
    except Exception:
        pass

    # 4. Alertas del monitor proactivo
    try:
        monitor = get_monitor_alerts(limit=limit)
        for a in monitor:
            all_alerts.append({
                "id": a.get("id", ""),
                "agent_id": a.get("agent_id", "proactive_monitor"),
                "agent_name": a.get("agent_name", "Monitor Proactivo"),
                "title": a.get("title", ""),
                "message": a.get("message", ""),
                "severity": _normalize_severity(a.get("severity", "info")),
                "category": a.get("category", "monitor"),
                "timestamp": a.get("timestamp") or a.get("created_at", ""),
                "read": a.get("read", False),
                "source_type": a.get("source_type", ""),
                "source_name": a.get("source_name", ""),
                "source_url": a.get("source_url", ""),
                "sentiment": a.get("sentiment", ""),
                "sentiment_score": a.get("sentiment_score", 0),
                "entities": a.get("entities", []),
                "monitor_keywords": a.get("monitor_keywords", []),
                "monitor_score": a.get("monitor_score", 0),
                "_source": "monitor",
            })
    except Exception:
        pass

    # Ordenar por timestamp descendente y limitar
    all_alerts.sort(key=lambda a: a.get("timestamp", ""), reverse=True)
    return JSONResponse(content=all_alerts[:limit])


@app.patch("/api/alerts/{alert_id}/read")
async def api_mark_alert_read(alert_id: str):
    """Marca una alerta como leida."""
    ok = await mark_alert_read(alert_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


@app.post("/api/alerts/read-all")
async def api_mark_all_read():
    """Marca todas las alertas como leidas."""
    count = await mark_all_read()
    return JSONResponse(content={"status": "ok", "count": count})


@app.delete("/api/alerts/{alert_id}")
async def api_delete_alert(alert_id: str):
    """Elimina una alerta."""
    ok = await alerts_delete(alert_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


# ---- Calendar CRUD Endpoints ----

@app.post("/api/calendar/events")
async def api_create_calendar_event(request: Request):
    """Crea un evento de calendario."""
    data = await request.json()
    event = await ce_create(data)
    return JSONResponse(content=event)


@app.patch("/api/calendar/events/{event_id}")
async def api_update_calendar_event(event_id: str, request: Request):
    """Actualiza un evento de calendario."""
    data = await request.json()
    event = await ce_update(event_id, data)
    if not event:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=event)


@app.delete("/api/calendar/events/{event_id}")
async def api_delete_calendar_event(event_id: str):
    """Elimina un evento de calendario."""
    ok = await ce_delete(event_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


# ---- Crisis Prediction Endpoint ----

@app.get("/api/prediction/current")
async def api_prediction_current():
    """Retorna la prediccion cuantitativa actual del motor SOTA."""
    try:
        from core.crisis_prediction import CrisisPredictionEngine
        engine = CrisisPredictionEngine()
        result = await engine.generate_prediction()
        return JSONResponse(content=result)
    except Exception as e:
        return JSONResponse(
            content={"error": str(e), "risk_score": 0, "nivel_alerta": "verde"},
            status_code=500,
        )


# ---- Briefs Endpoints ----

@app.get("/api/briefs")
async def api_get_briefs(limit: int = Query(30)):
    """Obtiene la lista de briefs diarios."""
    briefs_list = await get_briefs(limit)
    return JSONResponse(content=briefs_list)


@app.get("/api/briefs/{brief_id}")
async def api_get_brief(brief_id: str):
    """Obtiene un brief por ID."""
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=brief)


@app.post("/api/briefs/generate")
async def api_generate_brief():
    """Genera un nuevo brief diario."""
    generator = DailyBriefGenerator(orchestrator)
    result = await generator.generate_only()
    return JSONResponse(content=result)


@app.post("/api/briefs/generate-and-send")
async def api_generate_and_send_brief():
    """Genera y distribuye un brief diario por email."""
    generator = DailyBriefGenerator(orchestrator)
    result = await generator.generate_and_distribute()
    return JSONResponse(content=result)


# ---- Brief Subscribers Endpoints ----

@app.get("/api/brief-subscribers")
async def api_get_subscribers():
    """Obtiene la lista de suscriptores del brief."""
    subs = await get_subscribers()
    return JSONResponse(content=subs)


@app.post("/api/brief-subscribers")
async def api_add_subscriber(request: Request):
    """Agrega un suscriptor al brief."""
    data = await request.json()
    sub = await add_subscriber(data.get("email", ""), data.get("name", ""))
    return JSONResponse(content=sub)


@app.patch("/api/brief-subscribers/{sub_id}")
async def api_toggle_subscriber(sub_id: str):
    """Activa/desactiva un suscriptor."""
    sub = await toggle_subscriber(sub_id)
    if not sub:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=sub)


@app.delete("/api/brief-subscribers/{sub_id}")
async def api_remove_subscriber(sub_id: str):
    """Elimina un suscriptor del brief."""
    ok = await remove_subscriber(sub_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


# ---- Compliance Endpoints ----

_compliance_engine = ComplianceEngine()
_profiler = PoliticalProfiler()


@app.get("/api/compliance/rules")
async def api_compliance_rules():
    """Obtiene las reglas de cumplimiento activas."""
    rules = _compliance_engine.get_active_rules()
    return JSONResponse(content=rules)


@app.get("/api/compliance/upcoming")
async def api_compliance_upcoming(days: int = Query(14)):
    """Obtiene cambios de reglas proximos."""
    changes = _compliance_engine.get_upcoming_rule_changes(days)
    return JSONResponse(content=changes)


@app.get("/api/compliance/audit")
async def api_compliance_audit():
    """Obtiene la ultima auditoria de cumplimiento."""
    audit = await get_latest_audit()
    return JSONResponse(content=audit or {})


# ---- Political Profiles Endpoints ----

@app.post("/api/profile/{record_id}")
async def api_create_profile(record_id: str, request: Request):
    """Crea o recupera un perfil politico."""
    data = await request.json()
    data["record_id"] = record_id
    profile = await _profiler.get_or_create_profile(record_id, data)
    return JSONResponse(content=profile)


@app.post("/api/profile/{record_id}/refresh")
async def api_refresh_profile(record_id: str, request: Request):
    """Refresca un perfil politico con datos actualizados."""
    data = await request.json()
    data["record_id"] = record_id
    profile = await _profiler.refresh_profile(record_id, data)
    return JSONResponse(content=profile)


@app.get("/api/profiles/batch")
async def api_batch_profiles(ids: str = Query("")):
    """Obtiene multiples perfiles por IDs (separados por coma)."""
    record_ids = [i.strip() for i in ids.split(",") if i.strip()]
    if not record_ids:
        return JSONResponse(content={})
    profiles = await _profiler.batch_get_profiles(record_ids)
    return JSONResponse(content=profiles)


# ---- Conversations Endpoints ----

@app.get("/api/conversations/{agent_id}")
async def api_list_conversations(agent_id: str, limit: int = Query(20)):
    """Lista conversaciones de un agente."""
    convs = await list_conversations(agent_id, limit)
    return JSONResponse(content=convs)


@app.get("/api/conversations/{agent_id}/{conv_id}")
async def api_get_conversation(agent_id: str, conv_id: str):
    """Obtiene una conversacion especifica."""
    conv = await get_conversation(agent_id, conv_id)
    if not conv:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=conv)


@app.post("/api/conversations/{agent_id}")
async def api_save_conversation(agent_id: str, request: Request):
    """Guarda una conversacion."""
    data = await request.json()
    conv_id = await save_conversation(
        agent_id, data.get("messages", []), data.get("title", "")
    )
    return JSONResponse(content={"id": conv_id})


@app.delete("/api/conversations/{agent_id}/{conv_id}")
async def api_delete_conversation(agent_id: str, conv_id: str):
    """Elimina una conversacion."""
    ok = await delete_conversation(agent_id, conv_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


# ---- Entry Point ----

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, workers=1)
