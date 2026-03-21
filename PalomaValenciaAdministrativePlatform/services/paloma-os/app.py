"""
PalomaOS - Aplicacion principal.
Servidor FastAPI con Jinja2, SSE streaming y memoria persistente.
Herramientas (web search, file reader) integradas directamente — sin MCP.
Optimizado para free-tier deployment (Railway, Render, Fly.io).
"""
import asyncio
import json
import os
import time
from contextlib import asynccontextmanager

from pathlib import Path

from fastapi import FastAPI, Request, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from config import TEMPLATES_DIR, STATIC_DIR, REPORTS_DIR, ALLOWED_ORIGINS
from db import connect_db, close_db, ensure_indexes
from agents import AgentOrchestrator, DIVISIONS
from memory import add_memory, get_memories, clear_memories
from conversations import (
    save_conversation, get_conversation,
    list_conversations, delete_conversation,
)
from alerts import (
    create_alert, get_alerts, mark_alert_read,
    mark_all_read, delete_alert, get_unread_count,
)
from whatsapp_handler import (
    handle_webhook_event, alert_subscribers, inbound_subscribers,
    recent_alerts, qr_cache, connection_cache, compliance_gate,
    set_compliance_engine,
)
from evolution_client import evolution_client
from monitor import MonitorLoop, monitor_subscribers, recent_monitor_alerts
from event_bus import orchestrator_subscribers, recent_events, get_daily_stats
from monitor_store import get_recent_items, get_monitor_stats
from whatsapp_storage import (
    get_alerts as get_wa_alerts, get_audit_log, get_group_messages_range,
    get_all_chatbot_conversations, get_chatbot_conversation,
    get_poll_results, get_active_polls, get_monitored_groups,
    set_human_override,
)
from territorial import fetch_territorial_data
from profiler import PoliticalProfiler
from scheduler import CampaignScheduler, get_calendar_info
from compliance_engine import ComplianceEngine
from activity_log import get_recent_activities, get_activity_by_id, get_activity_stats
from compliance_audit import get_latest_audit, get_audit_history
from daily_brief import (
    DailyBriefGenerator, get_briefs, get_brief_by_id, get_latest_brief,
    get_subscribers, add_subscriber, remove_subscriber, toggle_subscriber,
)
from calendar_events import (
    get_events as get_calendar_events,
    get_event_by_id as get_calendar_event_by_id,
    create_event as create_calendar_event,
    update_event as update_calendar_event,
    delete_event as delete_calendar_event,
)


# ---- Application Lifespan ----

orchestrator: AgentOrchestrator | None = None
monitor: MonitorLoop | None = None
profiler_service: PoliticalProfiler | None = None
campaign_scheduler: CampaignScheduler | None = None
compliance_engine: ComplianceEngine | None = None
brief_generator: DailyBriefGenerator | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global orchestrator, monitor, profiler_service
    global campaign_scheduler, compliance_engine, brief_generator

    # MongoDB Atlas (persistencia real) — no-op si MONGODB_URI no esta configurado
    await connect_db()
    await ensure_indexes()

    # Ensure required data directories exist (fallback JSON en local / sin MongoDB)
    for dirname in ("memory", "conversations", "alerts", "reports", "whatsapp_data",
                     "monitor_data", "profiles", "briefs_data", "compliance_audit_data",
                     "calendar_events_data", "activity_log_data"):
        (Path(__file__).resolve().parent / dirname).mkdir(exist_ok=True)

    orchestrator = AgentOrchestrator()
    orchestrator.load_agents()

    profiler_service = PoliticalProfiler()

    # Start proactive monitor
    monitor = MonitorLoop()
    await monitor.start()

    # Initialize compliance engine and inject into whatsapp_handler
    compliance_engine = ComplianceEngine()
    set_compliance_engine(compliance_engine)

    # Initialize daily brief generator
    brief_generator = DailyBriefGenerator()

    # Start campaign scheduler (daily brief, calendar checks, compliance audit)
    campaign_scheduler = CampaignScheduler()
    campaign_scheduler.set_brief_generator(brief_generator)
    campaign_scheduler.set_compliance_engine(compliance_engine)
    await campaign_scheduler.start()

    port = os.getenv("PORT", "8000")
    print(f"\n[PalomaOS] Sistema listo. http://localhost:{port}\n")

    yield

    # Stop scheduler gracefully
    if campaign_scheduler:
        await campaign_scheduler.stop()

    # Stop monitor gracefully
    if monitor:
        await monitor.stop()

    # Cleanup persistent connections
    await close_db()
    await evolution_client.close()


# ---- FastAPI App ----

app = FastAPI(
    title="PalomaOS",
    description="Plataforma multi-agente para la campana presidencial",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))

# Cache-bust token: changes every server restart so browsers fetch fresh static files
_BUILD_TS = str(int(time.time()))


# ---- Routes ----

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request, "v": _BUILD_TS})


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
    agent_id: str
    message: str
    history: list[dict] = []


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

    return EventSourceResponse(
        event_generator(),
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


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


# ---- Conversations API ----

class ConversationSaveRequest(BaseModel):
    agent_id: str
    messages: list[dict]
    title: str = ""


@app.post("/api/conversations")
async def save_conv(req: ConversationSaveRequest):
    """Guarda una conversacion."""
    conv_id = await save_conversation(req.agent_id, req.messages, req.title)
    return JSONResponse(content={"id": conv_id, "status": "saved"})


@app.get("/api/conversations/{agent_id}")
async def list_convs(agent_id: str):
    """Lista conversaciones de un agente."""
    convs = await list_conversations(agent_id)
    return JSONResponse(content=convs)


@app.get("/api/conversations/{agent_id}/{conv_id}")
async def get_conv(agent_id: str, conv_id: str):
    """Obtiene una conversacion especifica."""
    conv = await get_conversation(agent_id, conv_id)
    if not conv:
        return JSONResponse(content={"error": "Conversacion no encontrada"}, status_code=404)
    return JSONResponse(content=conv)


@app.delete("/api/conversations/{agent_id}/{conv_id}")
async def delete_conv(agent_id: str, conv_id: str):
    """Elimina una conversacion."""
    deleted = await delete_conversation(agent_id, conv_id)
    return JSONResponse(content={"status": "deleted" if deleted else "not_found"})


# ---- Reports API ----

@app.get("/api/reports")
async def list_reports():
    """Lista todos los reportes generados."""
    REPORTS_DIR.mkdir(exist_ok=True)
    reports = []
    for f in sorted(REPORTS_DIR.glob("*.md"), key=lambda p: p.stat().st_mtime, reverse=True):
        st = f.stat()
        reports.append({
            "filename": f.name,
            "size": st.st_size,
            "modified": st.st_mtime,
        })
    return JSONResponse(content=reports)


@app.get("/api/reports/{filename}")
async def download_report(filename: str):
    """Descarga un reporte generado."""
    filepath = REPORTS_DIR / filename
    # Path traversal protection
    if not filepath.resolve().is_relative_to(REPORTS_DIR.resolve()):
        return JSONResponse(content={"error": "Ruta no permitida"}, status_code=403)
    if not filepath.exists():
        return JSONResponse(content={"error": "Reporte no encontrado"}, status_code=404)
    return FileResponse(
        path=str(filepath),
        filename=filename,
        media_type="text/markdown",
    )


# ---- Alerts API ----

class AlertCreateRequest(BaseModel):
    agent_id: str
    agent_name: str = ""
    title: str
    message: str
    severity: str = "info"
    category: str = "general"


@app.post("/api/alerts")
async def create_new_alert(req: AlertCreateRequest):
    """Crea una nueva alerta desde un agente."""
    alert = await create_alert(
        agent_id=req.agent_id,
        agent_name=req.agent_name,
        title=req.title,
        message=req.message,
        severity=req.severity,
        category=req.category,
    )
    return JSONResponse(content=alert)


@app.get("/api/alerts")
async def list_alerts(limit: int = 20, unread_only: bool = False):
    """Lista alertas, mas recientes primero."""
    alerts = await get_alerts(limit=limit, unread_only=unread_only)
    return JSONResponse(content={"alerts": alerts, "unread_count": await get_unread_count()})


@app.patch("/api/alerts/{alert_id}/read")
async def read_alert(alert_id: str):
    """Marca una alerta como leida."""
    ok = await mark_alert_read(alert_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


@app.post("/api/alerts/read-all")
async def read_all_alerts():
    """Marca todas las alertas como leidas."""
    count = await mark_all_read()
    return JSONResponse(content={"marked": count})


@app.delete("/api/alerts/{alert_id}")
async def remove_alert(alert_id: str):
    """Elimina una alerta."""
    ok = await delete_alert(alert_id)
    return JSONResponse(content={"status": "deleted" if ok else "not_found"})


# ---- Monitor API ----

@app.get("/api/monitor/status")
async def monitor_status():
    """Estado del monitor proactivo."""
    stats = await get_monitor_stats()
    return JSONResponse(content={
        **stats,
        **(monitor.stats if monitor else {"running": False}),
    })


@app.get("/api/monitor/items")
async def monitor_items(limit: int = Query(50)):
    """Items recientes recolectados con NLP data."""
    items = await get_recent_items(limit=limit)
    return JSONResponse(content=items)


@app.get("/api/monitor/alerts")
async def monitor_alerts_stream():
    """SSE stream de alertas del monitor proactivo."""
    queue = asyncio.Queue(maxsize=100)
    monitor_subscribers.append(queue)

    async def event_generator():
        try:
            # Send recent alerts to new subscribers
            for alert in recent_monitor_alerts:
                yield {"event": "monitor_alert", "data": json.dumps(alert, ensure_ascii=False)}
            while True:
                alert = await queue.get()
                yield {"event": "monitor_alert", "data": json.dumps(alert, ensure_ascii=False)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in monitor_subscribers:
                monitor_subscribers.remove(queue)

    return EventSourceResponse(
        event_generator(),
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---- Territorial API ----

@app.get("/territorial", response_class=HTMLResponse)
async def territorial(request: Request):
    return templates.TemplateResponse("territorial.html", {"request": request})


@app.get("/api/territorial/data")
async def territorial_data(force: bool = Query(False)):
    """Devuelve datos de puestos de votacion desde Google Sheets."""
    try:
        data = await fetch_territorial_data(force=force)
        return JSONResponse(content=data)
    except Exception as e:
        return JSONResponse(content={"error": str(e)}, status_code=502)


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
            for alert in recent_alerts:
                yield {"event": "alert", "data": json.dumps(alert)}
            while True:
                alert = await queue.get()
                yield {"event": "alert", "data": json.dumps(alert)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in alert_subscribers:
                alert_subscribers.remove(queue)

    return EventSourceResponse(
        event_generator(),
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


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

    return EventSourceResponse(
        event_generator(),
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/whatsapp/monitor/{group_jid:path}")
async def whatsapp_monitor_group(group_jid: str, days: int = Query(7)):
    """Obtiene mensajes de un grupo monitoreado."""
    messages = await get_group_messages_range(group_jid, days)
    return JSONResponse(content=messages)


@app.get("/api/whatsapp/monitor")
async def whatsapp_monitor_list():
    """Lista todos los grupos monitoreados."""
    groups = await get_monitored_groups()
    return JSONResponse(content=groups)


@app.get("/api/whatsapp/chatbot/conversations")
async def whatsapp_chatbot_conversations():
    """Lista todas las conversaciones del chatbot."""
    conversations = await get_all_chatbot_conversations()
    return JSONResponse(content=conversations)


@app.get("/api/whatsapp/chatbot/conversation/{phone}")
async def whatsapp_chatbot_conversation_detail(phone: str):
    """Obtiene el historial de una conversacion del chatbot."""
    messages = await get_chatbot_conversation(phone)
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
    results = await get_poll_results(poll_id)
    return JSONResponse(content=results)


@app.get("/api/whatsapp/polls")
async def whatsapp_polls_list():
    """Lista todas las encuestas activas."""
    polls = await get_active_polls()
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
    alerts = await get_wa_alerts(days)
    return JSONResponse(content=alerts)


@app.get("/api/whatsapp/audit")
async def whatsapp_audit_log(days: int = Query(7)):
    """Obtiene el audit log de mensajes enviados."""
    log = await get_audit_log(days)
    return JSONResponse(content=log)


@app.get("/api/whatsapp/qr/{instance_name}")
async def whatsapp_get_qr(instance_name: str):
    """Obtiene el QR code cacheado de una instancia."""
    qr = qr_cache.get(instance_name, "")
    state = connection_cache.get(instance_name, {}).get("state", "disconnected")
    return JSONResponse(content={"qr": qr, "state": state})


# ---- Political Profiling API ----


class ProfileRequest(BaseModel):
    name: str
    module: str = ""
    department: str = ""
    party: str = ""
    votes: str = ""
    status: str = ""
    review: str = ""


@app.post("/api/profile/{record_id}")
async def get_or_create_profile(record_id: str, req: ProfileRequest):
    """Obtener o generar perfil IA de un politico."""
    if not profiler_service:
        return JSONResponse(
            content={"error": "Servicio de perfilamiento no disponible"},
            status_code=503,
        )
    politician_data = req.model_dump()
    politician_data["record_id"] = record_id
    result = await profiler_service.get_or_create_profile(record_id, politician_data)
    try:
        return JSONResponse(content=result)
    except (TypeError, ValueError):
        safe = json.loads(json.dumps(result, default=str))
        return JSONResponse(content=safe)


@app.post("/api/profile/{record_id}/refresh")
async def refresh_profile(record_id: str, req: ProfileRequest):
    """Forzar regeneracion del perfil IA."""
    if not profiler_service:
        return JSONResponse(
            content={"error": "Servicio de perfilamiento no disponible"},
            status_code=503,
        )
    politician_data = req.model_dump()
    politician_data["record_id"] = record_id
    result = await profiler_service.refresh_profile(record_id, politician_data)
    try:
        return JSONResponse(content=result)
    except (TypeError, ValueError):
        safe = json.loads(json.dumps(result, default=str))
        return JSONResponse(content=safe)


@app.get("/api/profiles/batch")
async def batch_profiles(ids: str = Query("")):
    """Obtener perfiles en lote (solo cache, sin generacion)."""
    if not profiler_service:
        return JSONResponse(content={})
    record_ids = [x.strip() for x in ids.split(",") if x.strip()]
    if not record_ids:
        return JSONResponse(content={})
    result = await profiler_service.batch_get_profiles(record_ids)
    return JSONResponse(content=result)


# ---- Campaign Calendar API ----

@app.get("/api/calendar")
async def calendar_info():
    """Estado del calendario de campana: fase actual, hitos, dias restantes."""
    info = get_calendar_info()
    return JSONResponse(content=info)


@app.get("/api/calendar/phase")
async def calendar_phase():
    """Fase actual de campana con multiplicador y umbral."""
    info = get_calendar_info()
    return JSONResponse(content={
        "days_to_election": info["days_to_election"],
        "election_date": info["election_date"],
        "current_phase": info.get("current_phase"),
    })


# ---- Compliance API ----

@app.get("/api/compliance/rules")
async def compliance_rules():
    """Reglas de compliance activas hoy."""
    if not compliance_engine:
        return JSONResponse(content={"active_rules": [], "total_active": 0})
    summary = compliance_engine.get_rules_summary()
    return JSONResponse(content=summary)


@app.get("/api/compliance/upcoming")
async def compliance_upcoming(days: int = Query(14)):
    """Proximos cambios de reglas de compliance."""
    if not compliance_engine:
        return JSONResponse(content=[])
    changes = compliance_engine.get_upcoming_rule_changes(days_ahead=days)
    return JSONResponse(content=changes)


@app.get("/api/compliance/audit")
async def compliance_audit_result():
    """Resultado de la ultima auditoria nocturna de compliance."""
    result = await get_latest_audit()
    if not result:
        return JSONResponse(content={"message": "No hay auditoria disponible aun."})
    return JSONResponse(content=result)


@app.post("/api/compliance/check")
async def compliance_check_message(req: ComplianceCheckRequest):
    """Verificar un mensaje contra reglas activas (sin LLM)."""
    if not compliance_engine:
        return JSONResponse(content={"violations": [], "compliant": True})
    violations = compliance_engine.check_message(req.message_text, req.context)
    return JSONResponse(content={
        "violations": violations,
        "compliant": len(violations) == 0,
    })


# ---- Daily Brief API ----

@app.get("/api/briefs")
async def list_briefs(limit: int = Query(30)):
    """Lista briefings generados (mas recientes primero)."""
    briefs = await get_briefs(limit=limit)
    return JSONResponse(content=briefs)


@app.get("/api/briefs/latest")
async def latest_brief():
    """Obtiene el ultimo briefing generado."""
    brief = await get_latest_brief()
    if not brief:
        return JSONResponse(content={"message": "No hay briefings generados aun."}, status_code=404)
    return JSONResponse(content=brief)


@app.get("/api/briefs/{brief_id}")
async def get_brief(brief_id: str):
    """Obtiene un briefing especifico (incluye HTML)."""
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return JSONResponse(content={"error": "Briefing no encontrado"}, status_code=404)
    return JSONResponse(content=brief)


@app.get("/api/briefs/{brief_id}/pdf")
async def download_brief_pdf(brief_id: str):
    """Descarga el PDF de un briefing."""
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return JSONResponse(content={"error": "Briefing no encontrado"}, status_code=404)
    date_str = brief.get("date", "unknown")
    pdf_path = REPORTS_DIR / f"briefing_diario_{date_str}.pdf"
    if not pdf_path.exists():
        return JSONResponse(content={"error": "PDF no disponible"}, status_code=404)
    return FileResponse(
        path=str(pdf_path),
        filename=f"briefing_diario_{date_str}.pdf",
        media_type="application/pdf",
    )


@app.post("/api/briefs/generate")
async def generate_brief_now():
    """Genera un briefing manualmente (para testing)."""
    if not brief_generator:
        return JSONResponse(content={"error": "Brief generator no disponible"}, status_code=503)
    result = await brief_generator.generate_only()
    return JSONResponse(content={
        "id": result["id"],
        "date": result["date"],
        "pdf_generated": result["pdf_generated"],
        "data": result.get("data"),
    })


@app.post("/api/briefs/generate-and-send")
async def generate_and_send_brief():
    """Genera y distribuye un briefing (incluye envio por email)."""
    if not brief_generator:
        return JSONResponse(content={"error": "Brief generator no disponible"}, status_code=503)
    result = await brief_generator.generate_and_distribute()
    return JSONResponse(content=result)


# ---- Brief Subscribers API ----

class SubscriberRequest(BaseModel):
    email: str
    name: str = ""


@app.get("/api/brief-subscribers")
async def list_subscribers():
    """Lista suscriptores del briefing diario."""
    subs = await get_subscribers()
    return JSONResponse(content=subs)


@app.post("/api/brief-subscribers")
async def create_subscriber(req: SubscriberRequest):
    """Agrega un suscriptor al briefing diario."""
    sub = await add_subscriber(req.email, req.name)
    return JSONResponse(content=sub)


@app.delete("/api/brief-subscribers/{sub_id}")
async def delete_subscriber(sub_id: str):
    """Elimina un suscriptor."""
    deleted = await remove_subscriber(sub_id)
    return JSONResponse(content={"status": "deleted" if deleted else "not_found"})


@app.patch("/api/brief-subscribers/{sub_id}")
async def toggle_subscriber_status(sub_id: str):
    """Activa/desactiva un suscriptor."""
    result = await toggle_subscriber(sub_id)
    if not result:
        return JSONResponse(content={"error": "Suscriptor no encontrado"}, status_code=404)
    return JSONResponse(content=result)


# ---- Calendar Events API ----

class CalendarEventRequest(BaseModel):
    title: str
    description: str = ""
    date: str  # YYYY-MM-DD
    time: str = ""  # HH:MM
    link: str = ""
    category: str = "reunion"  # reunion, tarea, hito, otro


class CalendarEventUpdateRequest(BaseModel):
    title: str | None = None
    description: str | None = None
    date: str | None = None
    time: str | None = None
    link: str | None = None
    category: str | None = None
    status: str | None = None  # pendiente, en_proceso, finalizado


@app.get("/api/calendar/events")
async def list_calendar_events(limit: int = Query(100)):
    """Lista eventos personalizados del calendario."""
    events = await get_calendar_events(limit=limit)
    return JSONResponse(content=events)


@app.post("/api/calendar/events")
async def create_new_calendar_event(req: CalendarEventRequest):
    """Crea un nuevo evento en el calendario."""
    event = await create_calendar_event(req.model_dump())
    return JSONResponse(content=event)


@app.get("/api/calendar/events/{event_id}")
async def get_single_calendar_event(event_id: str):
    """Obtiene un evento especifico."""
    event = await get_calendar_event_by_id(event_id)
    if not event:
        return JSONResponse(content={"error": "Evento no encontrado"}, status_code=404)
    return JSONResponse(content=event)


@app.patch("/api/calendar/events/{event_id}")
async def update_single_calendar_event(event_id: str, req: CalendarEventUpdateRequest):
    """Actualiza un evento (titulo, descripcion, estado, etc)."""
    result = await update_calendar_event(event_id, req.model_dump(exclude_none=True))
    if not result:
        return JSONResponse(content={"error": "Evento no encontrado"}, status_code=404)
    return JSONResponse(content=result)


@app.delete("/api/calendar/events/{event_id}")
async def delete_single_calendar_event(event_id: str):
    """Elimina un evento del calendario."""
    deleted = await delete_calendar_event(event_id)
    return JSONResponse(content={"status": "deleted" if deleted else "not_found"})


# ---- Orchestrator Telemetry API (Centro Neural) ----

@app.get("/api/orchestrator/stream")
async def orchestrator_telemetry_stream():
    """SSE stream de telemetria del orquestador para el Centro Neural."""
    queue = asyncio.Queue(maxsize=200)
    orchestrator_subscribers.append(queue)

    async def event_generator():
        try:
            for evt in recent_events:
                yield {"event": "telemetry", "data": json.dumps(evt, ensure_ascii=False, default=str)}
            while True:
                payload = await queue.get()
                yield {"event": "telemetry", "data": payload}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in orchestrator_subscribers:
                orchestrator_subscribers.remove(queue)

    return EventSourceResponse(
        event_generator(),
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/orchestrator/stats")
async def orchestrator_stats():
    """Stats diarios + datos de divisiones/agentes para el Centro Neural."""
    stats = get_daily_stats()

    # Enrich with real persisted counts so stats survive restarts
    try:
        from datetime import datetime as _dt, timezone as _tz
        today_start = _dt.now(_tz.utc).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()

        # Alerts: count today's alerts from storage
        all_alerts = await get_alerts(limit=200)
        db_alerts = sum(1 for a in all_alerts if a.get("timestamp", "") >= today_start)
        if db_alerts > stats["alerts_generated"]:
            stats["alerts_generated"] = db_alerts

        # Compliance: count today's compliance activities
        compliance_activities = await get_recent_activities(
            limit=200, action="compliance_audit"
        )
        db_compliance = sum(1 for a in compliance_activities if a.get("started_at", "") >= today_start)
        if db_compliance > stats["compliance_checks"]:
            stats["compliance_checks"] = db_compliance
    except Exception:
        pass

    grouped = orchestrator.get_agents_by_division() if orchestrator else {}
    divisions = []
    for div_id, agents in grouped.items():
        div_meta = DIVISIONS.get(div_id, {})
        divisions.append({
            "id": div_id,
            "name": div_meta.get("name", div_id),
            "color": div_meta.get("color", "#6B7280"),
            "agent_count": len(agents),
            "agents": [
                {"id": a.id, "name": a.name, "emoji": a.emoji, "color": a.color}
                for a in agents
            ],
        })
    return JSONResponse(content={"stats": stats, "divisions": divisions})


# ---- Activity Log API ----

@app.get("/api/activity")
async def list_activities(
    limit: int = Query(50, ge=1, le=200),
    agent_id: str | None = Query(None),
    action: str | None = Query(None),
    status: str | None = Query(None),
):
    """Timeline paginada de actividades de agentes proactivos."""
    items = await get_recent_activities(limit, agent_id, action, status)
    return JSONResponse(content=items)


@app.get("/api/activity/stats")
async def activity_stats_endpoint(hours: int = Query(24, ge=1, le=168)):
    """Estadisticas agregadas de actividades."""
    stats = await get_activity_stats(hours)
    return JSONResponse(content=stats)


@app.get("/api/activity/{activity_id}")
async def activity_detail(activity_id: str):
    """Detalle completo de una actividad."""
    item = await get_activity_by_id(activity_id)
    if not item:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=item)


# ---- Scheduler Status API ----

@app.get("/api/scheduler/status")
async def scheduler_status():
    """Estado del scheduler: jobs registrados y proximas ejecuciones."""
    jobs = []
    if campaign_scheduler and campaign_scheduler._scheduler.running:
        for job in campaign_scheduler._scheduler.get_jobs():
            jobs.append({
                "id": job.id,
                "name": job.name or job.id,
                "next_run": job.next_run_time.isoformat() if job.next_run_time else None,
            })
    return JSONResponse(content={
        "running": campaign_scheduler is not None,
        "days_to_election": campaign_scheduler.days_to_election if campaign_scheduler else None,
        "jobs": jobs,
    })


@app.get("/api/scheduler/history")
async def scheduler_history(limit: int = Query(20, ge=1, le=100)):
    """Historial de ejecuciones del scheduler."""
    items = await get_recent_activities(limit, agent_id="scheduler")
    return JSONResponse(content=items)


# ---- Compliance Audit History ----

@app.get("/api/compliance/audit/history")
async def compliance_audit_history(limit: int = Query(10, ge=1, le=50)):
    """Historial de auditorias de compliance."""
    items = await get_audit_history(limit)
    return JSONResponse(content=items)


# ---- Health Check ----

@app.get("/health")
async def health():
    """Health check endpoint."""
    return JSONResponse(content={
        "status": "ok",
        "agents_loaded": len(orchestrator._agents) if orchestrator else 0,
        "scheduler_active": campaign_scheduler is not None,
        "compliance_engine_active": compliance_engine is not None,
        "days_to_election": campaign_scheduler.days_to_election if campaign_scheduler else None,
    })


# ---- Entry Point ----

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, workers=1)
