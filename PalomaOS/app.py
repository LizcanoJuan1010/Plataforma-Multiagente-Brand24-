"""
PalomaOS - Aplicacion principal.
Servidor FastAPI con Jinja2, SSE streaming y memoria persistente.
Herramientas (web search, file reader) integradas directamente — sin MCP.
Optimizado para free-tier deployment (Railway, Render, Fly.io).
"""
import asyncio
import json
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from config import TEMPLATES_DIR, STATIC_DIR
from agents import AgentOrchestrator, DIVISIONS
from memory import add_memory, get_memories, clear_memories
from whatsapp_handler import (
    handle_webhook_event, alert_subscribers, inbound_subscribers,
    recent_alerts, qr_cache, connection_cache, compliance_gate,
)
from evolution_client import evolution_client
from whatsapp_storage import (
    get_alerts, get_audit_log, get_group_messages_range,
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

    orchestrator = AgentOrchestrator()
    orchestrator.load_agents()

    port = os.getenv("PORT", "8000")
    print(f"\n[PalomaOS] Sistema listo. http://localhost:{port}\n")

    yield

    # Cleanup persistent connections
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
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))


# ---- Routes ----

@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    response = templates.TemplateResponse("index.html", {"request": request})
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    return response


@app.get("/health")
async def health():
    agents_loaded = len(orchestrator._agents) if orchestrator else 0
    return {"status": "ok", "agents_loaded": agents_loaded}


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

    return EventSourceResponse(event_generator())


# ---- Memory API ----

class MemoryRequest(BaseModel):
    agent_id: str
    content: str
    category: str = "general"


@app.post("/api/memory")
async def save_memory(req: MemoryRequest):
    """Guarda un recuerdo para un agente."""
    add_memory(req.agent_id, req.content, req.category)
    return JSONResponse(content={"status": "ok"})


@app.get("/api/memory/{agent_id}")
async def get_agent_memories(agent_id: str):
    """Obtiene las memorias de un agente."""
    memories = get_memories(agent_id)
    return JSONResponse(content=memories)


@app.delete("/api/memory/{agent_id}")
async def delete_agent_memories(agent_id: str):
    """Limpia las memorias de un agente."""
    clear_memories(agent_id)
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


# ---- Entry Point ----

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, workers=1)
