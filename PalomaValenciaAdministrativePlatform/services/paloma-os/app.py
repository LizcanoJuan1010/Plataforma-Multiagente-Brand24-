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
)
from evolution_client import evolution_client
from whatsapp_storage import (
    get_alerts as get_wa_alerts, get_audit_log, get_group_messages_range,
    get_all_chatbot_conversations, get_chatbot_conversation,
    get_poll_results, get_active_polls, get_monitored_groups,
    set_human_override,
)
from territorial import fetch_territorial_data


# ---- Application Lifespan ----

orchestrator: AgentOrchestrator | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global orchestrator

    # MongoDB Atlas (persistencia real) — no-op si MONGODB_URI no esta configurado
    await connect_db()
    await ensure_indexes()

    # Ensure required data directories exist (fallback JSON en local / sin MongoDB)
    for dirname in ("memory", "conversations", "alerts", "reports", "whatsapp_data"):
        (Path(__file__).resolve().parent / dirname).mkdir(exist_ok=True)

    orchestrator = AgentOrchestrator()
    orchestrator.load_agents()

    port = os.getenv("PORT", "8000")
    print(f"\n[PalomaOS] Sistema listo. http://localhost:{port}\n")

    yield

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


# ---- Health Check ----

@app.get("/health")
async def health():
    """Health check endpoint."""
    return JSONResponse(content={
        "status": "ok",
        "agents_loaded": len(orchestrator._agents) if orchestrator else 0,
    })


# ---- Entry Point ----

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, workers=1)
