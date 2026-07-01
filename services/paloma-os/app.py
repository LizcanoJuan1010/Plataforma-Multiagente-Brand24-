"""
PipeOs - Aplicacion principal.
Servidor FastAPI con Jinja2, SSE streaming y memoria persistente.
Herramientas (web search, file reader) integradas directamente — sin MCP.
Optimizado para free-tier deployment (Railway, Render, Fly.io).
"""
import asyncio
import json
import logging
import os
import re
from pathlib import Path
from contextlib import asynccontextmanager

logger = logging.getLogger("paloma.app")

from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI, HTTPException, Request, Query, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field
from core.sse import StreamingSSE

from config import TEMPLATES_DIR, STATIC_DIR, MCP_SERVERS_DIR, AGENTS_ASTROLOGY_DIR, MAX_UPLOAD_FILES
from core.file_storage import (
    save_uploaded_file, get_file_metadata, get_file_thumbnail,
    build_file_context, format_file_context_for_prompt, cleanup_old_uploads,
)
from core.file_processing import ALLOWED_CONTENT_TYPES
from core.agents import AgentOrchestrator, DIVISIONS
from core.mcp_client import MCPManager, MCPServerConfig
from core.tools import set_mcp_manager
from core.memory import add_memory, get_memories, clear_memories
from handlers.whatsapp_handler import (
    handle_webhook_event, alert_subscribers, inbound_subscribers,
    recent_alerts, qr_cache, connection_cache, compliance_gate,
)
from clients.evolution_client import evolution_client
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
    extract_word_frequencies, extract_hashtag_frequencies,
)
from storage.social_media_storage import (
    get_comments as sm_get_comments, get_pending_responses,
    get_sentiment_history, get_response_audit,
    get_settings as sm_get_settings, update_settings as sm_update_settings,
    get_comments_async as sm_get_comments_async,
    get_comments_stats_async as sm_get_comments_stats_async,
    get_stats_by_candidate_async as sm_get_stats_by_candidate_async,
    get_sentiment_history_async as sm_get_sentiment_async,
    get_pending_responses_async,
    get_response_audit_async,
    approve_response_async, reject_response_async,
    get_metrics_history_async,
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
    get_monitor_alerts, get_monitor_alerts_async, monitor_alert_subscribers,
)
from workers.fiscal_monitor import (
    fiscal_monitor_loop, get_fiscal_monitor_status,
    fiscal_alert_subscribers, fiscal_contract_subscribers,
    _detect_anomalies,
)
from storage.fiscal_storage import (
    get_contracts as fiscal_get_contracts,
    get_fiscal_alerts as fiscal_get_alerts_storage,
    get_fiscal_stats as fiscal_get_stats_storage,
    get_contractor_profile as fiscal_get_contractor,
    get_fiscal_reports as fiscal_get_reports_storage,
    get_report as fiscal_get_report,
    get_contracts_async as fiscal_get_contracts_async,
    get_fiscal_alerts_async as fiscal_get_alerts_async,
    get_fiscal_stats_async as fiscal_get_stats_async,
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
    get_video_brief_by_id,
    get_video_brief_by_id_async,
    approve_video_brief,
    reject_video_brief,
    create_video_generation_task,
    update_video_generation_task,
    get_video_generation_task,
    get_video_generation_tasks_for_brief,
    create_video_brief as video_create_brief,
    get_all_video_generations,
    delete_video_brief as video_delete_brief,
    get_video_stats,
    update_video_brief,
    add_script_feedback,
    add_reference_image,
    remove_reference_image,
)
from core.higgsfield_client import (
    generate_video as higgsfield_generate_video,
    build_video_prompt,
    get_available_characters,
    get_character_images,
    get_camera_presets as hf_camera_presets,
    get_visual_styles as hf_visual_styles,
    get_voice_presets as hf_voice_presets,
    upload_file_to_higgsfield,
    create_character as hf_create_character,
    generate_speech as hf_generate_speech,
    generate_lipsync as hf_generate_lipsync,
)
from config import VIDEO_OUTPUT_DIR, REFERENCE_IMAGES_DIR
from clients.calendar_client import (
    get_upcoming_events as calendar_get_events,
    get_daily_agenda as calendar_get_agenda,
    get_electoral_calendar as calendar_get_electoral,
)
from storage.analytics_storage import get_daily_metrics, get_metrics_summary
from db import connect_db, close_db, ensure_indexes, get_db as _get_db
from features.salud.indexes import ensure_salud_indexes
from features.alerts import (
    get_alerts as alerts_get_all, mark_alert_read, mark_all_read,
    delete_alert as alerts_delete, get_unread_count,
)
from features.calendar_events import (
    create_event as ce_create, update_event as ce_update,
    delete_event as ce_delete, get_events as ce_get_all,
    get_event_by_id as ce_get_one, check_conflicts as ce_conflicts,
)
from features.daily_brief import (
    get_briefs, get_brief_by_id, get_brief_by_date, send_existing_brief, DailyBriefGenerator,
    get_subscribers, add_subscriber, toggle_subscriber, remove_subscriber,
)
from features.compliance_engine import ComplianceEngine
from features.compliance_audit import get_latest_audit
from features.profiler import PoliticalProfiler
from features.conversations import (
    save_conversation, get_conversation, list_conversations,
    delete_conversation,
)
from features import chat_jobs, chat_runner
from handlers.legal_handler import (
    legal_scan_loop, get_legal_monitor_status, legal_alert_subscribers,
    get_opponent_legal_actions_map, get_weekly_legal_report,
)
from handlers.telegram_handler import process_telegram_update, set_orchestrator as tg_set_orchestrator
from clients.telegram_service import (
    get_bot_info as tg_get_bot_info,
    set_webhook as tg_set_webhook,
    delete_webhook as tg_delete_webhook,
    get_webhook_info as tg_get_webhook_info,
    send_message as tg_send_message,
    list_connected_accounts as tg_list_connected_accounts,
)
from storage.telegram_storage import (
    get_all_subscribers as tg_get_all_subs,
    add_subscriber as tg_add_sub,
    remove_subscriber_by_id as tg_remove_sub,
    update_preferences_by_id as tg_update_prefs,
)
from storage.legal_storage import (
    get_alerts as legal_get_alerts, get_norms as legal_get_norms,
    get_risks as legal_get_risks, get_communications as legal_get_communications,
    update_communication_status as legal_update_comm_status,
    get_cases as legal_get_cases, get_legal_stats,
    get_alerts_async as legal_get_alerts_async,
    get_norms_async as legal_get_norms_async,
    get_risks_async as legal_get_risks_async,
    get_legal_stats_async,
)


# ---- Application Lifespan ----

orchestrator: AgentOrchestrator | None = None
astrology_orchestrator: AgentOrchestrator | None = None
mcp_manager: MCPManager | None = None
_warmup_complete: bool = False


def _fix_data_permissions():
    """Fix files created by Docker root with 0o600 so any user can read them."""
    from pathlib import Path
    import stat
    data_dirs = [
        "social_media_data", "fiscal_data", "legal_data", "proactive_data",
        "whatsapp_data", "memory", "briefs_data", "crisis_data", "calendar_data",
        "content_data", "strategy_data", "video_data", "conversations", "profiles",
        "compliance_audit_data", "alerts", "features/calendar_events_data",
    ]
    base = Path(__file__).resolve().parent
    fixed = 0
    for d in data_dirs:
        dpath = base / d
        if not dpath.exists():
            continue
        for f in dpath.rglob("*.json"):
            try:
                mode = f.stat().st_mode
                if not (mode & stat.S_IROTH):
                    f.chmod(0o644)
                    fixed += 1
            except OSError:
                pass
    if fixed:
        print(f"[Startup] Fixed permissions on {fixed} data files")


async def warmup_caches():
    """Pre-load persisted data into memory caches so the first API request is fast."""
    global _warmup_complete
    import time
    t0 = time.time()
    _fix_data_permissions()
    steps = [
        ("alerts", lambda: alerts_get_all(limit=100)),
        ("monitor_items", lambda: get_monitor_items(limit=50)),
        ("monitor_alerts", lambda: get_monitor_alerts_async(limit=20)),
        ("fiscal_stats", lambda: fiscal_get_stats_storage(hours=24)),
        ("fiscal_alerts", lambda: fiscal_get_alerts_storage(limit=20)),
        ("legal_stats", lambda: get_legal_stats()),
        ("social_comments", lambda: sm_get_comments(days=7, limit=50)),
        ("briefs", lambda: get_briefs(limit=5)),
        ("monitored_groups", lambda: get_monitored_groups()),
    ]
    for name, fn in steps:
        try:
            result = fn()
            if asyncio.iscoroutine(result):
                await result
        except Exception as e:
            logger.warning(f"[Warmup] {name} failed: {e}")
    _warmup_complete = True
    print(f"[Warmup] Caches pre-cargados en {time.time() - t0:.1f}s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    global orchestrator, astrology_orchestrator, mcp_manager

    from config import validate_config
    validate_config()

    await connect_db()
    await ensure_indexes()
    await ensure_salud_indexes(_get_db())
    # Indices del modulo Camera Vision / Video Wall
    try:
        from features.camera_vision.indexes import ensure_camera_indexes
        await ensure_camera_indexes(_get_db())
    except Exception as _e:
        print(f"[Startup] ensure_camera_indexes fallo (no critico): {_e}")

    # Registro dinámico de sujetos monitoreados: siembra/reconcilia Mongo ⇄ JSON.
    # Idempotente y no crítico (si falla, el loader usa los defaults de seed_data).
    try:
        from storage.monitoring_subjects_storage import seed_if_empty as _seed_subjects
        _res = await _seed_subjects()
        print(f"[Startup] monitoring_subjects: {_res}")
    except Exception as _e:
        print(f"[Startup] seed monitoring_subjects fallo (no critico): {_e}")

    # Rotar activity logs viejos y limpiar .tmp huerfanos
    try:
        from features.activity_log import rotate_activity_files
        rot = rotate_activity_files()
        if rot["removed_old"] or rot["removed_tmp"]:
            print(f"[Startup] Activity log rotation: {rot}")
    except Exception as e:
        print(f"[Startup] rotate_activity_files fallo: {e}")

    # Load persisted state from MongoDB
    from storage.whatsapp_storage import _load_human_overrides
    await _load_human_overrides()

    orchestrator = AgentOrchestrator()
    orchestrator.load_agents()

    # Resolver agent_id -> nombre legible para la autoría/portada de los
    # documentos generados (desacopla core/tools del registro de agentes).
    try:
        from core.tools import set_agent_name_resolver
        def _resolve_agent_name(aid: str) -> str:
            a = orchestrator.get_agent(aid)
            return a.name if a else ""
        set_agent_name_resolver(_resolve_agent_name)
    except Exception as _e:
        logger.warning(f"No se pudo inyectar el resolver de nombres de agente: {_e}")

    # Inject orchestrator into Telegram handler for bidirectional chat
    tg_set_orchestrator(orchestrator)

    # Astrology orchestrator (agentes astrologicos separados)
    astrology_orchestrator = AgentOrchestrator(fallback_agent="hermes_astro")
    if AGENTS_ASTROLOGY_DIR.exists():
        astrology_orchestrator.load_agents(agents_dir=AGENTS_ASTROLOGY_DIR)
        logger.info(f"[Astrology] {len(astrology_orchestrator.get_all_agents())} agentes cargados")

    # Initialize MCP Manager with Twitter server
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

    # Firecrawl MCP server (web scraping avanzado, self-hosted)
    firecrawl_server = MCP_SERVERS_DIR / "firecrawl_server.py"
    if firecrawl_server.exists():
        mcp_manager.register_server(MCPServerConfig(
            name="firecrawl",
            command=python_cmd,
            args=[str(firecrawl_server)],
        ))

    # Connect all registered MCP servers (con timeout agresivo)
    if mcp_manager._server_configs:
        try:
            await asyncio.wait_for(mcp_manager.connect_all(timeout=15.0), timeout=20.0)
            print(f"[MCP] Servers conectados ({len(mcp_manager._tools)} tools)")
            set_mcp_manager(mcp_manager)
        except (Exception, asyncio.TimeoutError) as e:
            print(f"[MCP] Servers no disponibles (no critico): {e}")
    else:
        print(f"[MCP] No hay MCP servers registrados en {MCP_SERVERS_DIR}")

    # Telegram Bot setup: load credentials from DB (platform_accounts)
    from clients.telegram_service import load_credentials_from_db as tg_load_creds
    await tg_load_creds()
    bot_info = await tg_get_bot_info()
    if bot_info.get("ok"):
        print(f"[Telegram] Bot configurado: @{bot_info.get('username', '?')}")
        # Auto-set bot profile photo from image.png
        from clients.telegram_service import set_bot_photo
        photo_result = await set_bot_photo()
        if photo_result.get("ok") and photo_result.get("reason") != "already_set":
            print("[Telegram] Foto de perfil configurada automaticamente")
    elif bot_info.get("status") == "skipped":
        print("[Telegram] Bot no configurado — configure desde Seguridad > Cuentas")
    else:
        print(f"[Telegram] Bot token invalido: {bot_info.get('reason', '?')}")

    # Pre-load persisted data into memory caches
    await warmup_caches()

    # Registrar main loop en event_bus (necesario para SSE thread-safe desde workers)
    from event_bus import set_main_loop as _set_main_loop
    _set_main_loop(asyncio.get_running_loop())

    # ---- Background Workers ----
    # Workers pesados corren en THREADS SEPARADOS para no bloquear el chat.
    # Solo dispatcher y telegram quedan en el event loop principal (son livianos y necesitan
    # acceso directo al loop para SSE/streaming).
    from workers.background import BackgroundWorkerManager
    bg_manager = BackgroundWorkerManager()

    # HEAVY workers → threads separados (nunca bloquean el chat)
    # Workers con needs_orchestrator=True reciben su propio AgentOrchestrator
    bg_manager.start_worker("social", collection_loop)
    bg_manager.start_worker("scheduler", scheduler_loop, needs_orchestrator=True)
    bg_manager.start_worker("monitor", monitor_loop, needs_orchestrator=True)
    bg_manager.start_worker("legal", legal_scan_loop, needs_orchestrator=True)
    bg_manager.start_worker("fiscal", fiscal_monitor_loop, needs_orchestrator=True)

    from workers.engagement_collector import engagement_collection_loop
    bg_manager.start_worker("engagement", engagement_collection_loop)

    from workers.interview_scanner import interview_scanner_loop
    bg_manager.start_worker("interviews", interview_scanner_loop)

    # Worker de mantenimiento: purga datos viejos de colecciones volátiles
    # para sostener ingesta continua durante semanas/meses sin bloat.
    from workers.maintenance import maintenance_loop
    bg_manager.start_worker("maintenance", maintenance_loop)

    # Outbox de email del brief: reintenta envíos pending/failed con backoff.
    from features.daily_brief import email_outbox_worker_loop
    bg_manager.start_worker("brief_email_outbox", email_outbox_worker_loop)

    # Recordatorios de calendario: avisa de reuniones/eventos (24h/2h/30min) e
    # hitos legales (alert_days_before) via Telegram + dashboard.
    from workers.calendar_reminder import calendar_reminder_loop
    bg_manager.start_worker("calendar_reminder", calendar_reminder_loop)

    # Camera Vision: supervisa cv-inference y estado de camaras. Sin GPU
    # configurada (CV_INFERENCE_URL vacio) el worker duerme y no hace nada.
    from features.camera_vision.worker import camera_supervisor_loop
    bg_manager.start_worker("camera", camera_supervisor_loop)

    # LIGHT workers → event loop principal (necesitan acceso a SSE/streaming)
    from features.alert_dispatcher import alert_dispatcher_loop
    dispatcher_task = asyncio.create_task(alert_dispatcher_loop())

    from workers.telegram_polling import telegram_polling_loop
    telegram_task = asyncio.create_task(telegram_polling_loop())

    port = os.getenv("PORT", "8000")
    print(f"\n[PipeOs] Sistema listo. Workers pesados en threads separados. http://localhost:{port}\n")

    yield

    # Cleanup
    from workers.telegram_polling import request_shutdown as tg_shutdown
    from clients.telegram_service import close_client as tg_close_client

    tg_shutdown()

    # Cancel main-loop tasks
    for t in [dispatcher_task, telegram_task]:
        t.cancel()
    await asyncio.gather(dispatcher_task, telegram_task, return_exceptions=True)

    # Shutdown background threads (daemon — die with process)
    await bg_manager.shutdown()

    await tg_close_client()
    if mcp_manager:
        await mcp_manager.shutdown()
    await evolution_client.close()
    await close_db()


# ---- API Key Auth ----

async def verify_api_key(request: Request):
    """Validates API key. Skipped for internal (proxied), webhook and health endpoints."""
    import secrets as _secrets
    # Public endpoints - no auth required
    public_paths = {"/api/whatsapp/webhook", "/api/telegram/webhook", "/api/health", "/api/health/ready", "/health", "/", "/api/whatsapp/qr", "/api/auth/login", "/api/auth/refresh", "/api/auth/me"}
    if request.url.path in public_paths:
        return
    # Trust requests from internal Docker network (via nginx/frontend proxy)
    client_ip = request.client.host if request.client else ""
    forwarded = request.headers.get("x-forwarded-for", "")
    is_internal = client_ip.startswith(("10.", "172.", "192.168.", "127."))
    if is_internal or forwarded:
        return
    expected = os.getenv("API_SECRET_KEY", "")
    if not expected:
        return  # No key configured — allow all
    auth = request.headers.get("authorization", "")
    if not auth.startswith("Bearer ") or len(auth) < 8:
        raise HTTPException(status_code=401, detail="API key requerida")
    token = auth.split(" ", 1)[1]
    if not _secrets.compare_digest(token, expected):
        raise HTTPException(status_code=403, detail="API key invalida")


# ---- FastAPI App ----

app = FastAPI(
    title="PipeOs",
    description="Plataforma multi-agente para la campana presidencial",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    dependencies=[Depends(verify_api_key)],
)

_origins = [
    o.strip()
    for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/uploads", StaticFiles(directory=str(STATIC_DIR.parent / "uploads")), name="uploads")
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))


# ---- Helper: parse JSON query params con 400 en lugar de 500 (fix C8 audit) ----
def _parse_json_query(name: str, raw: str, default):
    """Parse un query string JSON; si es invalido retorna 400 con mensaje claro."""
    if raw is None or raw == "" or raw == "[]" or raw == "{}":
        return default
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=400, detail=f"Parametro '{name}' no es JSON valido")


# ---- Global exception handlers (fix C7 audit) ----
# Antes multiples endpoints hacian `raise HTTPException(500, detail=str(e))`
# lo que exponia stacktraces, paths internos, queries Mongo al cliente.
# Ahora: Starlette HTTPException pasa tal cual (4xx intencionales); cualquier
# Exception no manejada se loguea internamente con request_id y el cliente
# recibe mensaje generico. Los endpoints pueden simplemente re-raise y
# este handler se encarga.
from uuid import uuid4 as _uuid4
from starlette.exceptions import HTTPException as _StarletteHTTPException

@app.exception_handler(_StarletteHTTPException)
async def _http_exception_handler(request, exc):
    # Respeta codigos 4xx con el detail intencional del endpoint
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)

@app.exception_handler(Exception)
async def _unhandled_exception_handler(request, exc):
    rid = _uuid4().hex[:12]
    logger.exception("Unhandled [%s] %s %s", rid, request.method, request.url.path)
    return JSONResponse(
        {"error": "Internal server error", "request_id": rid},
        status_code=500,
    )


# ---- Routes ----

from features.salud.router import router as salud_router
app.include_router(salud_router, prefix="/api/salud", tags=["Salud360"])

from features.tickets.router import router as tickets_router
app.include_router(tickets_router)

from features.financiero.router import router as financiero_router
app.include_router(financiero_router, prefix="/api/financiero", tags=["Financiero"])

# ---- Camera Vision / Video Wall (vigilancia) ----
from features.camera_vision.router import router as camera_router
app.include_router(camera_router, prefix="/api/camera", tags=["VideoWall"])

# ---- Registro dinámico de sujetos monitoreados (CRUD subjects/objective/rules) ----
from features.monitoring.router import router as monitoring_router
app.include_router(monitoring_router)

# ---- Inteligencia avanzada (Fases 1-3): facets, drill-down, watchlists,
# saved searches, fiscal-footprint, presupuesto nacional ----
from features.intelligence_endpoints import register_intelligence_routes
register_intelligence_routes(app)

# ---- JWT Auth Endpoints ----

from features.auth import (
    authenticate_user,
    create_access_token,
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    UserPayload,
)


class LoginRequest(BaseModel):
    email: str
    password: str


@app.post("/api/auth/login")
async def auth_login(body: LoginRequest):
    user = authenticate_user(body.email, body.password)
    if not user:
        raise HTTPException(status_code=401, detail="Credenciales invalidas")
    return {
        "access_token": create_access_token(user),
        "refresh_token": create_refresh_token(user),
        "user": user.model_dump(),
    }


class RefreshRequest(BaseModel):
    refresh_token: str


@app.post("/api/auth/refresh")
async def auth_refresh(body: RefreshRequest):
    data = decode_refresh_token(body.refresh_token)
    if not data:
        raise HTTPException(status_code=401, detail="Refresh token invalido o expirado")
    user = UserPayload(
        id=data["sub"],
        email=data["email"],
        name=data.get("name", data["sub"]),
        role=data.get("role", ""),
    )
    # Fetch current role from source of truth (in case it changed)
    try:
        from features.auth import _fetch_users
        for row in _fetch_users():
            if len(row) >= 4 and (row[1] or "").strip().lower() == user.email.strip().lower():
                user = UserPayload(id=row[0], email=row[1], name=row[0], role=row[3])
                break
    except Exception:
        pass  # Use role from token if Sheets unavailable
    return {
        "access_token": create_access_token(user),
        "user": user.model_dump(),
    }


@app.get("/api/auth/me")
async def auth_me(request: Request):
    auth_header = request.headers.get("authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Token requerido")
    token = auth_header.split(" ", 1)[1]
    data = decode_access_token(token)
    if not data:
        raise HTTPException(status_code=401, detail="Token invalido o expirado")
    return {
        "user": {
            "id": data["sub"],
            "email": data["email"],
            "name": data.get("name", data["sub"]),
            "role": data.get("role", ""),
        }
    }


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    response = templates.TemplateResponse(request, "index.html")
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    return response


@app.get("/health")
async def health():
    """Healthcheck que SI verifica dependencias criticas (fix A14 audit).
    Antes devolvia 200 aunque Mongo estuviera caido: docker healthcheck no
    detectaba el fallo. Ahora: status=degraded + 503 si Mongo no responde.
    """
    agents_loaded = len(orchestrator._agents) if orchestrator else 0
    checks: dict[str, str] = {}

    # Mongo ping con timeout corto
    try:
        from db import get_db as _gdb
        _db = _gdb()
        if _db is not None:
            await asyncio.wait_for(_db.command("ping"), timeout=2.0)
            checks["mongo"] = "ok"
        else:
            checks["mongo"] = "not_configured"
    except asyncio.TimeoutError:
        checks["mongo"] = "timeout"
    except Exception as e:
        checks["mongo"] = f"fail:{type(e).__name__}"

    checks["agents"] = "ok" if agents_loaded > 0 else "none"

    degraded = (
        checks["mongo"] in ("timeout",) or checks["mongo"].startswith("fail:") or
        agents_loaded == 0
    )
    status = "degraded" if degraded else "ok"
    payload = {"status": status, "agents_loaded": agents_loaded, "checks": checks}
    return JSONResponse(payload, status_code=503 if degraded else 200)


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


@app.get("/api/health/ready")
async def health_ready():
    """Returns whether startup warmup is complete and data caches are loaded."""
    return JSONResponse({"ready": _warmup_complete})


@app.get("/api/health/youtube-keys")
async def health_youtube_keys():
    """Estado del pool de YouTube API keys (rotation manager).
    Util para el equipo cuando se agote la cuota y quieran saber
    cuantas keys quedan activas y cuando se recupera la siguiente.
    """
    try:
        from core.youtube_keys import get_manager
        return get_manager().status()
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)


@app.get("/api/health/workers")
async def health_workers():
    """Returns status of background worker threads."""
    try:
        from workers.background import BackgroundWorkerManager
        # bg_manager is in lifespan scope — access via app.state if needed
        # For now, check threads directly
        import threading
        worker_threads = {
            t.name: t.is_alive()
            for t in threading.enumerate()
            if t.name.startswith("paloma-")
        }
        return {"workers": worker_threads, "count": len(worker_threads)}
    except Exception as e:
        return {"error": str(e)}


@app.get("/api/health/ingest")
async def health_ingest():
    """Observabilidad de la ingesta: stats de escritura a Mongo, subscribers SSE
    activos, per-loop clients Mongo, estado de workers."""
    from storage._mongo_helpers import get_stats as _mff_stats
    from db import get_clients_stats as _db_stats

    # Subscribers SSE activos
    from event_bus import orchestrator_subscribers, monitor_item_subscribers
    subs = {
        "orchestrator_telemetry": len(orchestrator_subscribers),
        "monitor_items": len(monitor_item_subscribers),
    }
    # Otros subscribers locales
    try:
        from app import monitor_alert_subscribers as _mas
        subs["monitor_alerts"] = len(_mas)
    except Exception:
        pass

    # Workers status
    workers_status = {}
    try:
        import threading
        for t in threading.enumerate():
            if t.name.startswith("paloma-"):
                workers_status[t.name] = t.is_alive()
    except Exception:
        pass

    return JSONResponse({
        "mongo_fire_and_forget": _mff_stats(),
        "mongo_clients_per_loop": _db_stats(),
        "sse_subscribers": subs,
        "workers": workers_status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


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
    file_ids: list[str] = Field(default_factory=list, max_length=10)
    # AISLAMIENTO POR USUARIO (fix 2026-05): el frontend nuevo manda user_id.
    # Si no viene, las memorias caen a LEGACY_USER_ID con warning.
    user_id: str | None = Field(default=None, max_length=200)


@app.post("/api/chat")
async def chat(req: ChatRequest):
    enriched_message = req.message
    if req.file_ids:
        file_context = build_file_context(req.file_ids)
        file_preamble = format_file_context_for_prompt(file_context)
        if file_preamble:
            enriched_message = f"{file_preamble}\n\nMENSAJE DEL USUARIO: {req.message}"
        if len(file_context) < len(req.file_ids):
            missing = len(req.file_ids) - len(file_context)
            logger.warning(f"[Upload] {missing} archivo(s) no encontrado(s) de {len(req.file_ids)} solicitados")

    response_text = await orchestrator.run_agent(
        agent_id=req.agent_id,
        user_message=enriched_message,
        history=req.history,
        user_id=req.user_id,
    )
    return JSONResponse(content={"response": response_text})


@app.get("/api/chat/stream")
async def chat_stream(
    agent_id: str = Query(...),
    message: str = Query(...),
    history: str = Query("[]"),
    file_ids: str = Query("[]"),
):
    parsed_history = _parse_json_query("history", history, [])
    parsed_file_ids = _parse_json_query("file_ids", file_ids, [])

    # Enriquecer mensaje con archivos adjuntos
    enriched_message = message
    if parsed_file_ids:
        file_context = build_file_context(parsed_file_ids)
        file_preamble = format_file_context_for_prompt(file_context)
        if file_preamble:
            enriched_message = f"{file_preamble}\n\nMENSAJE DEL USUARIO: {message}"

    async def event_generator():
        async for evt in orchestrator.run_agent_stream(
            agent_id=agent_id,
            user_message=enriched_message,
            history=parsed_history,
            # AISLAMIENTO POR USUARIO (fix 2026-05).
            user_id=user_id,
        ):
            yield {"event": evt["event"], "data": evt["data"]}
        yield {"event": "done", "data": "[DONE]"}

    return StreamingSSE(event_generator())


@app.get("/api/chat/orchestrator/stream")
async def orchestrator_stream(
    message: str = Query(...),
    history: str = Query("[]"),
    file_ids: str = Query("[]"),
    user_id: str = Query("default"),
    agent_divisions: str = Query("[]"),
    kb_filter: str = Query("[]"),
    roles_context: str = Query("[]"),
    rag_categories: str = Query("[]"),
    generation_caps: str = Query("[]"),
    thinking: bool = Query(False),
):
    """Chat unificado: clasifica el intent y rutea al agente correcto."""
    parsed_history = _parse_json_query("history", history, [])
    parsed_file_ids = _parse_json_query("file_ids", file_ids, [])
    parsed_agent_divisions = _parse_json_query("agent_divisions", agent_divisions, None)
    parsed_kb_filter = _parse_json_query("kb_filter", kb_filter, None)
    parsed_roles = _parse_json_query("roles_context", roles_context, None)
    parsed_rag_cats = _parse_json_query("rag_categories", rag_categories, None)
    parsed_gen_caps = _parse_json_query("generation_caps", generation_caps, None)

    # Cargar contexto de archivos adjuntos
    file_context = build_file_context(parsed_file_ids) if parsed_file_ids else []

    # Advertir si algunos archivos no se encontraron
    if parsed_file_ids and len(file_context) < len(parsed_file_ids):
        missing = len(parsed_file_ids) - len(file_context)
        logger.warning(f"[Upload] {missing} archivo(s) no encontrado(s) de {len(parsed_file_ids)} solicitados")

    async def event_generator():
        async for evt in orchestrator.run_orchestrator_stream(
            user_message=message,
            history=parsed_history,
            file_context=file_context,
            agent_divisions=parsed_agent_divisions,
            kb_filter=parsed_kb_filter,
            roles_context=parsed_roles,
            rag_categories=parsed_rag_cats,
            generation_caps=parsed_gen_caps,
            thinking=thinking,
            # AISLAMIENTO POR USUARIO (fix 2026-05): propagamos hasta tools
            # y system_prompt para que cada user vea solo SU memoria.
            user_id=user_id,
        ):
            yield {"event": evt["event"], "data": evt["data"]}
        yield {"event": "done", "data": "[DONE]"}

    return StreamingSSE(event_generator())


# ========================================================================== #
# Resumable chat (jobs) — sobrevive a desconexión del cliente (tab switch,    #
# navegación, móvil en background). Requiere REDIS_URL configurado.           #
#                                                                             #
# Flujo:                                                                      #
#   1. POST /api/chat/orchestrator/jobs        → {job_id}                     #
#   2. GET  /api/chat/orchestrator/jobs/{id}/stream?last_event_id=...         #
#   3. GET  /api/chat/orchestrator/jobs/{id}   → estado + final_text si done  #
# ========================================================================== #

class ChatJobRequest(BaseModel):
    message: str = Field(..., max_length=10000)
    history: list[dict] = Field(default_factory=list)
    file_ids: list[str] = Field(default_factory=list)
    user_id: str = "default"
    agent_divisions: list[str] | None = None
    kb_filter: list[str] | None = None
    roles_context: list[str] | None = None
    rag_categories: list[str] | None = None
    generation_caps: list[str] | None = None
    thinking: bool = False


# Set global para mantener referencias fuertes a los tasks en vuelo. Sin esto,
# asyncio.create_task puede GC el task si nadie más lo referencia.
_active_chat_jobs: set[asyncio.Task] = set()


@app.post("/api/chat/orchestrator/jobs")
async def create_orchestrator_job(req: ChatJobRequest):
    """Crea un job de chat resumable. Devuelve {job_id} al instante y corre
    la generación en background. El cliente abre el stream con
    GET /api/chat/orchestrator/jobs/{job_id}/stream para ver los eventos.
    """
    from config import REDIS_URL
    if not REDIS_URL:
        raise HTTPException(status_code=503, detail="Resumable chat no disponible: Redis no configurado")

    filters = {
        "agent_divisions": req.agent_divisions,
        "kb_filter": req.kb_filter,
        "roles_context": req.roles_context,
        "rag_categories": req.rag_categories,
        "generation_caps": req.generation_caps,
    }
    filters = {k: v for k, v in filters.items() if v}

    job_id = await chat_jobs.create_job(
        user_id=req.user_id,
        prompt=req.message,
        history=req.history,
        file_ids=req.file_ids,
        filters=filters,
    )

    file_context = build_file_context(req.file_ids) if req.file_ids else []
    if req.file_ids and len(file_context) < len(req.file_ids):
        missing = len(req.file_ids) - len(file_context)
        logger.warning(f"[ChatJob] {missing} archivo(s) no encontrado(s) de {len(req.file_ids)} solicitados")

    # Lanzar el runner en background. El task sobrevive al request porque no
    # depende del request context — vive en el event loop del proceso uvicorn.
    task = asyncio.create_task(
        chat_runner.run_job(
            orchestrator,
            job_id=job_id,
            prompt=req.message,
            history=req.history,
            file_context=file_context,
            filters=filters,
            thinking=req.thinking,
            user_id=req.user_id,
        ),
        name=f"chat_job:{job_id}",
    )
    _active_chat_jobs.add(task)
    task.add_done_callback(_active_chat_jobs.discard)

    return JSONResponse(content={"job_id": job_id})


@app.get("/api/chat/orchestrator/jobs/{job_id}/stream")
async def stream_orchestrator_job(
    job_id: str,
    request: Request,
    last_event_id: str = Query("0", alias="last_event_id"),
):
    """SSE que lee de Redis Stream chat:{job_id}. Soporta resume via
    last_event_id (query param) o Last-Event-ID header (auto por EventSource).
    Puede abrirse y cerrarse múltiples veces sin afectar la generación."""
    from config import REDIS_URL
    if not REDIS_URL:
        raise HTTPException(status_code=503, detail="Resumable chat no disponible: Redis no configurado")

    # El header Last-Event-ID lo manda EventSource automáticamente al reconectar.
    # Si el query param es "0" (default) y el header existe, preferir el header.
    effective_last_id = last_event_id
    header_id = request.headers.get("last-event-id") or request.headers.get("Last-Event-ID")
    if effective_last_id == "0" and header_id:
        effective_last_id = header_id

    async def event_generator():
        async for evt in chat_runner.read_stream(job_id, last_event_id=effective_last_id):
            yield {"id": evt["id"], "event": evt["event"], "data": evt["data"]}

    return StreamingSSE(event_generator())


@app.get("/api/chat/orchestrator/jobs/{job_id}")
async def get_orchestrator_job(job_id: str):
    """Estado del job + final_text si ya terminó. El cliente llama este endpoint
    al montar el hook para decidir si reabrir el stream o solo renderizar el texto."""
    doc = await chat_jobs.get_job(job_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="job no encontrado")
    return JSONResponse(content={
        "job_id": doc["job_id"],
        "status": doc["status"],
        "final_text": doc.get("final_text"),
        "error": doc.get("error"),
        "created_at": doc["created_at"].isoformat() if doc.get("created_at") else None,
        "finished_at": doc["finished_at"].isoformat() if doc.get("finished_at") else None,
    })


# ---- Chat feedback (§4.1) ----


class ChatFeedbackRequest(BaseModel):
    job_id: str
    user_id: str = "default"
    rating: str  # "up" | "down"
    comment: str | None = None


@app.post("/api/chat/feedback")
async def post_chat_feedback(req: ChatFeedbackRequest):
    """Registra rating 👍/👎 sobre un chat job. Idempotente por (job_id, user_id):
    el usuario puede cambiar de 👎 a 👍 o actualizar el comentario.

    Persistido en colección `chat_feedback`. Sin Mongo, devuelve 503 (no JSON
    fallback — feedback sin telemetría agregable no aporta).
    """
    if req.rating not in {"up", "down"}:
        raise HTTPException(400, "rating debe ser 'up' o 'down'")

    db = _get_db()
    if db is None:
        raise HTTPException(503, "Feedback no disponible: Mongo offline")

    # Validar que el job existe (evita basura). No requerimos status=done por
    # si el usuario quiere reportar que algo se está atascando.
    job = await chat_jobs.get_job(req.job_id)
    if not job:
        raise HTTPException(404, "job no encontrado")

    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    composite_id = f"{req.user_id}__{req.job_id}"
    await db["chat_feedback"].update_one(
        {"_id": composite_id},
        {
            "$set": {
                "job_id": req.job_id,
                "user_id": req.user_id,
                "rating": req.rating,
                "comment": (req.comment or "")[:1000],
                "updated_at": now,
                # Snapshot mínimo del job para queries agregadas sin join.
                "job_status": job.get("status"),
                "job_latency_ms": (job.get("stats") or {}).get("latency_ms"),
                "job_loop_prevention_count": (job.get("stats") or {}).get("loop_prevention_count"),
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    return JSONResponse(content={"ok": True})


# ---- File Upload API ----


@app.post("/api/chat/upload")
async def upload_chat_files(files: list[UploadFile] = File(...)):
    """Sube archivos para adjuntar al chat del orquestador."""
    if len(files) > MAX_UPLOAD_FILES:
        raise HTTPException(400, f"Maximo {MAX_UPLOAD_FILES} archivos por mensaje")

    results = []
    errors = []

    for file in files:
        content_type = file.content_type or "application/octet-stream"
        if content_type not in ALLOWED_CONTENT_TYPES:
            errors.append({
                "name": file.filename,
                "error": f"Tipo no permitido: {content_type}",
            })
            continue

        try:
            metadata = await save_uploaded_file(file)
            results.append({
                "id": metadata["id"],
                "name": metadata["original_name"],
                "size": metadata["size"],
                "content_type": metadata["content_type"],
                "char_count": metadata["char_count"],
                "page_count": metadata.get("page_count"),
                "thumbnail_url": metadata.get("thumbnail_url"),
            })
        except ValueError as e:
            errors.append({"name": file.filename, "error": str(e)})
        except Exception as e:
            logger.error(f"Error subiendo {file.filename}: {e}", exc_info=True)
            errors.append({"name": file.filename, "error": "Error interno"})

    return JSONResponse(content={"files": results, "errors": errors})


@app.get("/api/chat/uploads/{file_id}/thumbnail")
async def get_upload_thumbnail(file_id: str):
    """Sirve el thumbnail de un archivo subido."""
    thumb_path = get_file_thumbnail(file_id)
    if not thumb_path:
        raise HTTPException(404, "Thumbnail no encontrado")
    return FileResponse(thumb_path, media_type="image/webp")


# ---- Astrology API ----

ASTROLOGY_DIVISIONS: dict[str, dict] = {
    "astrologia_core": {
        "name": "Orquestacion Astrologica",
        "color": "#C084FC",
        "order": 1,
    },
    "astrologia_especialistas": {
        "name": "Especialistas Astrologicos",
        "color": "#818CF8",
        "order": 2,
    },
}


@app.get("/api/astrology/agents")
async def get_astrology_agents():
    """Lista agentes astrologicos agrupados por division."""
    grouped = astrology_orchestrator.get_agents_by_division()
    result = []
    for div_id, agents in grouped.items():
        div_meta = ASTROLOGY_DIVISIONS.get(div_id, {})
        result.append({
            "id": div_id,
            "name": div_meta.get("name", div_id),
            "color": div_meta.get("color", "#6B7280"),
            "agents": [
                {
                    "id": a.id,
                    "name": a.name,
                    "emoji": a.emoji,
                    "description": a.description,
                    "color": a.color,
                    "has_tools": bool(a.tools),
                }
                for a in agents
            ],
        })
    return JSONResponse(content=result)


@app.get("/api/chat/astrology/stream")
async def astrology_stream(
    message: str = Query(...),
    history: str = Query("[]"),
    file_ids: str = Query("[]"),
    lat: float | None = Query(None),
    lng: float | None = Query(None),
    tz: str = Query("America/Bogota"),
    user_id: str = Query("default"),
    subject_id: str | None = Query(None),
    subject_ids: str | None = Query(None),  # NUEVO: CSV o JSON array para multi-subject
    relationship_type: str | None = Query(None),  # general|amoroso|familiar|amistad|negocios|karmico
    pin_agent: str | None = Query(None),
):
    """Chat astrologico: clasifica el intent y rutea al agente astrologico correcto.

    Multi-tenant + multi-sujeto:
      - `subject_id`: modo CLÁSICO — un solo sujeto activo, contexto inyectado
        como [PERFIL_NATAL_DEL_SUJETO_EN_ANALISIS].
      - `subject_ids`: modo MULTI-COMPARACIÓN (N≥2) — CSV de subject_ids;
        inyecta [PERFILES_EN_COMPARACION: N personas, ids=[...]] para que Eros
        invoque `ephemeris_compare_subjects(user_id, subject_ids)` sin pedir
        datos manualmente.

    `pin_agent` (opcional) fuerza un agente específico.
    """
    parsed_history = _parse_json_query("history", history, [])
    parsed_file_ids = _parse_json_query("file_ids", file_ids, [])

    # Parsear subject_ids (multi-comparación). Acepta JSON array o CSV.
    parsed_subject_ids: list[str] = []
    if subject_ids:
        sids_raw = subject_ids.strip()
        if sids_raw.startswith("["):
            parsed_subject_ids = _parse_json_query("subject_ids", sids_raw, [])
        else:
            parsed_subject_ids = [s.strip() for s in sids_raw.split(",") if s.strip()]

    # Cargar perfil natal del SUJETO seleccionado (no necesariamente el del user).
    natal_context = ""
    try:
        from core.astrology_storage import get_birth_profile
        profile = await get_birth_profile(user_id, subject_id)
        if profile:
            interests = profile.get("interests") or []
            relationship = profile.get("relationship") or ("self" if (subject_id in (None, "self")) else "other")
            relation_label = {
                "self": "el propio consultante",
                "partner": "la pareja del consultante",
                "child": "hijo/a del consultante",
                "parent": "padre/madre del consultante",
                "friend": "una amistad del consultante",
                "other": "alguien cercano al consultante",
            }.get(relationship, "alguien cercano al consultante")
            natal_context = (
                f"[PERFIL_NATAL_DEL_SUJETO_EN_ANALISIS ({relation_label}): "
                f"nombre={profile.get('name','?')}, "
                f"fecha={profile.get('birth_date','?')}, "
                f"hora={profile.get('birth_time','?')}{' (aprox)' if profile.get('time_unknown') else ''}, "
                f"lugar={profile.get('birth_place','?')}, "
                f"lat={profile.get('lat')}, lng={profile.get('lng')}, "
                f"timezone={profile.get('tz_str')}"
            )
            if profile.get("gender"):
                natal_context += f", género={profile['gender']}"
            if interests:
                natal_context += f", áreas_interés={','.join(interests)}"
            natal_context += (
                ". Usa estos datos en cualquier herramienta de efemérides en lugar "
                "de pedirlos al usuario.]\n\n"
            )
    except Exception as e:
        logger.warning(f"[Astro] No se pudo cargar birth_profile: {e}")

    # Modo MULTI-COMPARACIÓN: si vienen subject_ids[], cargamos perfiles de
    # cada uno y emitimos un bloque [PERFILES_EN_COMPARACION:...] para que
    # Eros invoque ephemeris_compare_subjects(user_id, subject_ids) en lugar
    # de pedir datos al usuario.
    multi_context = ""
    if len(parsed_subject_ids) >= 2:
        from core.astrology_storage import get_birth_profile as _gbp
        loaded_profiles: list[dict] = []
        for sid in parsed_subject_ids[:6]:  # cap defensivo a 6
            try:
                p = await _gbp(user_id, sid)
                if p:
                    loaded_profiles.append(p)
            except Exception as e:
                logger.warning(f"[Astro/multi] No se pudo cargar {sid}: {e}")
        if len(loaded_profiles) >= 2:
            descriptions = []
            for p in loaded_profiles:
                rel = p.get("relationship") or "other"
                descriptions.append(
                    f"  - {p.get('name','?')} ({rel}) — "
                    f"{p.get('birth_date','?')} {p.get('birth_time','?')} "
                    f"en {p.get('birth_place','?')}, subject_id={p.get('subject_id','?')}"
                )
            # Tipo de análisis — afecta cómo Eros prioriza los aspectos.
            # Si el frontend manda `relationship_type=amoroso`, le pasamos
            # un hint específico al agente para que enfoque la lectura en
            # Venus-Marte, Casa 5/7/8, etc.
            analysis_hints = {
                "amoroso": (
                    "ENFOQUE AMOROSO/PAREJA: prioriza Venus-Marte cruzados, "
                    "Sol-Luna cruzados, Luna-Luna (resonancia emocional), "
                    "aspectos a Casa 5 (romance), Casa 7 (compromiso), "
                    "Casa 8 (intimidad y recursos compartidos). Score "
                    "Discepolo en dimensiones emocional, sexual y kármica."
                ),
                "familiar": (
                    "ENFOQUE FAMILIAR: prioriza Luna-Saturno cruzados (vínculo "
                    "padre-madre), Casa 4 (raíces, hogar), Casa 10 (autoridad, "
                    "madre), Saturno cruzado a personales, Nodos lunares "
                    "(linaje kármico)."
                ),
                "amistad": (
                    "ENFOQUE AMISTAD: prioriza Júpiter-Mercurio cruzados, "
                    "Casa 11 (amigos, grupos), elementos compatibles, "
                    "Venus en aire (afinidad social), Sol-Sol en sextil/trígono."
                ),
                "negocios": (
                    "ENFOQUE NEGOCIOS/SOCIOS: prioriza Saturno-Júpiter cruzados "
                    "(estructura + visión), MC-MC (alineación de metas), "
                    "Casa 2 (recursos propios), Casa 8 (recursos compartidos), "
                    "Casa 10 (carrera), Mercurio cruzado (comunicación de "
                    "trabajo)."
                ),
                "karmico": (
                    "ENFOQUE KÁRMICO: prioriza Nodos lunares cruzados, "
                    "Saturno-Plutón cruzados, retrógrados en sinastría, "
                    "aspectos a Quirón, recepciones mutuas, recurrencias "
                    "tradicionales que sugieran relación de vidas previas."
                ),
            }
            type_hint = ""
            if relationship_type and relationship_type in analysis_hints:
                type_hint = (
                    f"[TIPO_DE_ANALISIS: {relationship_type}]\n"
                    f"{analysis_hints[relationship_type]}\n\n"
                )
            multi_context = (
                f"[PERFILES_EN_COMPARACION: {len(loaded_profiles)} personas]\n"
                + "\n".join(descriptions) + "\n"
                f"[INSTRUCCION_OBLIGATORIA: Para análisis comparativo usa la "
                f"herramienta ephemeris_compare_subjects con "
                f"user_id='{user_id}' y subject_ids="
                f"{[p.get('subject_id') for p in loaded_profiles]}. "
                f"NO pidas datos de nacimiento — ya están cargados.]\n\n"
                + type_hint
            )

    # Enrich message with device geolocation as fallback (si el user no tiene perfil).
    geo_context = ""
    if not natal_context and not multi_context and lat is not None and lng is not None:
        geo_context = (
            f"[UBICACION_DISPOSITIVO: lat={lat}, lng={lng}, timezone={tz}. "
            f"Usa estas coordenadas directamente en las herramientas de efemerides "
            f"en lugar de depender del geocoding por ciudad.]\n\n"
        )

    pin_prefix = ""
    if pin_agent:
        pin_prefix = (
            f"[INSTRUCCION_RUTEO: dirige esta consulta al agente '{pin_agent}'. "
            f"Otros agentes solo deben intervenir si {pin_agent} los necesita.]\n\n"
        )
    elif multi_context:
        # En modo multi, Hermes debería rutear a Eros automáticamente; lo
        # reforzamos en el contexto para que el classifier no improvise.
        pin_prefix = (
            f"[INSTRUCCION_RUTEO: la consulta involucra varios sujetos. "
            f"Prioriza el agente 'eros' (sinastría/dinámica grupal). "
            f"Si los sujetos son figuras políticas/públicas, incluye también 'gaia'.]\n\n"
        )

    enriched_message = f"{pin_prefix}{multi_context}{natal_context}{geo_context}{message}"

    file_context = build_file_context(parsed_file_ids) if parsed_file_ids else []

    if not astrology_orchestrator or not astrology_orchestrator.get_all_agents():
        async def error_gen():
            yield {"event": "error", "data": "El sistema astrologico no esta disponible. Reinicie el servidor."}
            yield {"event": "done", "data": "[DONE]"}
        return StreamingSSE(error_gen())

    async def event_generator():
        try:
            async for evt in astrology_orchestrator.run_orchestrator_stream(
                user_message=enriched_message,
                history=parsed_history,
                file_context=file_context,
                # AISLAMIENTO POR USUARIO (fix 2026-05): user_id se propaga
                # hasta call_tool y _build_system_prompt para que las
                # memorias inyectadas y save_memory persistan particionadas.
                user_id=user_id,
            ):
                yield {"event": evt["event"], "data": evt["data"]}
        except Exception as e:
            logger.error(f"[Astrology] Error en stream: {e}", exc_info=True)
            yield {"event": "error", "data": f"Error en consulta astrologica: {str(e)}"}
        yield {"event": "done", "data": "[DONE]"}

    return StreamingSSE(event_generator())


# ---- Astrology: birth profile, natal chart SVG, day at a glance ----


class AstroBirthProfileRequest(BaseModel):
    user_id: str
    name: str
    birth_date: str           # YYYY-MM-DD
    birth_time: str           # HH:MM (o "12:00" si no la sabe)
    time_unknown: bool = False
    birth_place: str          # texto legible: "Bogotá, Colombia"
    lat: float
    lng: float
    tz_str: str               # IANA, ej "America/Bogota"
    # Datos opcionales que enriquecen las interpretaciones del oráculo.
    gender: str | None = None              # "femenino" | "masculino" | "no_binario"
    interests: list[str] | None = None     # ["amor","carrera","espiritualidad",...]
    # Multi-sujeto: cuando el usuario agrega varias personas (yo, pareja, hija…).
    subject_id: str | None = None          # None → "self" (perfil principal)
    relationship: str | None = None        # "self" | "partner" | "child" | "parent" | "friend" | "other"


# Compat: endpoints "birth-profile" (singular) — primer sujeto del usuario ("self").

@app.post("/api/astrology/birth-profile")
async def api_save_birth_profile_default(req: AstroBirthProfileRequest):
    """Upsert del perfil PRINCIPAL ("self"). Compat hacia atrás con clientes
    que aún no manejan multi-sujeto. Nuevos clientes deben usar
    `/api/astrology/birth-profiles` (plural)."""
    from core.astrology_storage import save_birth_profile
    profile = req.model_dump(exclude_none=True)
    sid = profile.pop("subject_id", None) or "self"
    profile.setdefault("relationship", "self")
    saved = await save_birth_profile(req.user_id, profile, subject_id=sid)
    return JSONResponse(content={
        "user_id": req.user_id,
        "subject_id": saved.get("subject_id"),
        "created_at": saved.get("created_at"),
        "updated_at": saved.get("updated_at"),
    })


@app.get("/api/astrology/birth-profile")
async def api_get_birth_profile_default(
    user_id: str = Query(...),
    subject_id: str | None = Query(None),
):
    """Retorna un perfil específico (o el principal si subject_id se omite)."""
    from core.astrology_storage import get_birth_profile
    profile = await get_birth_profile(user_id, subject_id)
    if not profile:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=profile)


@app.delete("/api/astrology/birth-profile")
async def api_delete_birth_profile_default(
    user_id: str = Query(...),
    subject_id: str | None = Query(None),
):
    from core.astrology_storage import delete_birth_profile
    res = await delete_birth_profile(user_id, subject_id or "self")
    return JSONResponse(content={
        "status": "ok" if res["deleted"] else "not_found",
        "rebound_self_to": res.get("rebound_self_to"),
    })


# ─────── Multi-subject endpoints ───────


@app.post("/api/astrology/compare")
async def api_compare_subjects(req: dict):
    """Comparación N-way (multi-subject) — sin LLM, datos crudos para la vista
    de comparación lado a lado.

    Body: { user_id: str, subject_ids: [str, str, ...] }
    Response: shape de `core.astrology.synastry.compare_n_subjects`:
      {
        n_subjects, subjects[], pairwise[], group_dynamics
      }

    Para N=2: sinastría clásica (score Discepolo + overlays + composite).
    Para N≥3: además group_dynamics (harmony_index, tension_index, elementos).
    """
    user_id = (req or {}).get("user_id")
    subject_ids = (req or {}).get("subject_ids") or []
    if not user_id:
        return JSONResponse({"error": "user_id requerido"}, status_code=400)
    if not isinstance(subject_ids, list) or len(subject_ids) < 2:
        return JSONResponse({"error": "subject_ids debe ser lista de ≥2 ids"}, status_code=400)
    if len(subject_ids) > 6:
        return JSONResponse({"error": "máximo 6 sujetos por comparación"}, status_code=400)

    from core.astrology.synastry import compare_n_from_storage
    try:
        result = await compare_n_from_storage(user_id, subject_ids)
    except Exception as e:
        logger.error(f"[Astro/compare] Falló: {e}", exc_info=True)
        return JSONResponse({"error": f"comparación falló: {e}"}, status_code=500)
    return JSONResponse(content=result)


# ─── Affinity por área (AI-driven, no parametrizado) ───

# Definición canónica de las 7 áreas del breakdown — comparte semántica con
# AffinityBreakdownPanel.tsx (frontend). Cualquier cambio aquí debe
# reflejarse allí. Cada entrada tiene:
#   - label_es: nombre humano del área en español
#   - planets: lista de planet keys lowercase que mapean al área
#   - description: contexto de qué mide el área (se inyecta al LLM)
_AFFINITY_AREAS: dict[str, dict] = {
    "identidad": {
        "label_es": "Identidad",
        "planets": ["sun", "ascendant", "medium_coeli"],
        "description": "Esencia personal, cómo se proyectan al mundo, alineación de proyectos de vida. Mide qué tan reconocidos se sienten el uno por el otro en su forma de ser.",
    },
    "emocional": {
        "label_es": "Emocional",
        "planets": ["moon", "imum_coeli"],
        "description": "Hogar interno, sintonía afectiva diaria, capacidad de construir un refugio íntimo juntos.",
    },
    "comunicacion": {
        "label_es": "Comunicación",
        "planets": ["mercury"],
        "description": "Facilidad para hablarse, debatir, intercambiar ideas, resolver malentendidos.",
    },
    "romance": {
        "label_es": "Romance / Atracción",
        "planets": ["venus", "mars"],
        "description": "Química física y afectiva: atracción, deseo, formas de querer y ser querido.",
    },
    "crecimiento": {
        "label_es": "Crecimiento",
        "planets": ["jupiter"],
        "description": "Capacidad de impulsarse a crecer, aprender, salir de zonas de confort y celebrar la vida juntos.",
    },
    "compromiso": {
        "label_es": "Compromiso",
        "planets": ["saturn"],
        "description": "Durabilidad, estructura, capacidad de sostener el vínculo en el tiempo y asumir responsabilidades.",
    },
    "karma": {
        "label_es": "Transformación",
        "planets": ["pluto", "chiron", "mean_north_lunar_node", "true_north_lunar_node"],
        "description": "Profundidad transformadora, lecciones karmicas, capacidad de cambiar mutuamente. Aspectos suelen ser exigentes pero muy significativos.",
    },
}


def _filter_aspects_for_area(aspects: list[dict], area_planets: list[str]) -> list[dict]:
    """Filtra los aspectos cruzados que involucran al menos un planeta del área.

    Devuelve solo el subconjunto relevante para que el prompt al LLM sea
    corto y enfocado. Para áreas con varios planetas (identidad = sol + asc + mc)
    captura aspectos donde alguno de esos esté presente.
    """
    out = []
    area_set = set(area_planets)
    for asp in aspects or []:
        p1 = str(asp.get("p1_name") or asp.get("p1") or "").lower().replace(" ", "_")
        p2 = str(asp.get("p2_name") or asp.get("p2") or "").lower().replace(" ", "_")
        if p1 in area_set or p2 in area_set:
            out.append(asp)
    return out


@app.post("/api/astrology/affinity-area")
async def api_affinity_area(req: dict):
    """Rating por área AI-driven (no parametrizado en el frontend).

    Recibe un par de sujetos + un área de las 7 (identidad, emocional,
    comunicacion, romance, crecimiento, compromiso, karma). Filtra los
    aspectos cruzados relevantes para esa área, los pasa al LLM (Eros) y
    pide una calificación 1-5 estrellas + breve explicación de POR QUÉ.

    Esto reemplaza la fórmula client-side anterior (denominador adaptativo
    + asignación dual) para garantizar que el rating coincida con lo que el
    chat diría — la IA es la única fuente de verdad.

    Body: { user_id, subject_id_a, subject_id_b, area }
    Response: { rating (1-5), summary (str), key_aspects ([str]) }
    """
    user_id = (req or {}).get("user_id")
    sid_a = (req or {}).get("subject_id_a")
    sid_b = (req or {}).get("subject_id_b")
    area = (req or {}).get("area")
    if not user_id or not sid_a or not sid_b or not area:
        return JSONResponse(
            {"error": "se requieren user_id, subject_id_a, subject_id_b, area"},
            status_code=400,
        )
    if area not in _AFFINITY_AREAS:
        return JSONResponse(
            {"error": f"área inválida — usa una de: {list(_AFFINITY_AREAS.keys())}"},
            status_code=400,
        )
    area_meta = _AFFINITY_AREAS[area]

    # 1) Reusamos compare_n_from_storage para obtener aspectos cruzados +
    #    score Discepolo del par. Es N=2 así que es barato (~1s).
    from core.astrology.synastry import compare_n_from_storage
    try:
        compare = await compare_n_from_storage(user_id, [sid_a, sid_b])
    except Exception as e:
        logger.error(f"[Astro/affinity-area] compare falló: {e}", exc_info=True)
        return JSONResponse({"error": f"compare falló: {e}"}, status_code=500)
    if not compare.get("pairwise"):
        return JSONResponse({"error": "no se pudo armar el par"}, status_code=500)
    pair = compare["pairwise"][0]

    # 2) Filtramos los aspectos relevantes al área (típicamente 2-8 aspectos)
    relevant_aspects = _filter_aspects_for_area(pair.get("aspects", []), area_meta["planets"])

    # 3) Armamos el prompt para el LLM. Estructurado y CORTO para minimizar
    #    latencia. Pedimos JSON estricto.
    a_name = pair.get("a_name", "Persona A")
    b_name = pair.get("b_name", "Persona B")
    discepolo_score = pair.get("score", {}).get("score_value", 0)
    discepolo_desc = pair.get("score", {}).get("score_description", "")
    aspects_text = "\n".join(
        f"- {a.get('p1_name') or a.get('p1')} {a.get('aspect')} {a.get('p2_name') or a.get('p2')} "
        f"(orbe {a.get('orbit', 0):.1f}°)"
        for a in relevant_aspects[:12]  # cap a 12 para no inflar prompt
    ) or "(no hay aspectos cruzados directos en esta área)"

    prompt = f"""Eres EROS, agente especializado en sinastria. Te paso datos REALES de un par de cartas
natales (calculadas con Swiss Ephemeris) y necesito que califiques UN área específica de su afinidad.

Par: {a_name} ↔ {b_name}
Score Discepolo global (0-30): {discepolo_score} ({discepolo_desc})

Área evaluada: **{area_meta['label_es']}**
Significa: {area_meta['description']}
Planetas involucrados: {", ".join(area_meta['planets'])}

Aspectos cruzados relevantes (entre planetas del área de uno y planetas del otro):
{aspects_text}

Tarea: Devuelve JSON ESTRICTO con esta forma EXACTA (sin texto extra, sin markdown, sin code fences):
{{
  "rating": <int 1-5>,
  "summary": "<2-3 frases en español describiendo POR QUÉ ese rating, citando 1-2 aspectos concretos del listado>",
  "key_aspects": ["<aspecto 1 ej. 'Sol de {a_name} trígono Ascendente de {b_name}'>", "<aspecto 2>"]
}}

REGLAS:
- 1 estrella = afinidad mínima en esta área (pocos aspectos o muy tensos sin armónicos).
- 3 estrellas = afinidad media.
- 5 estrellas = afinidad muy fuerte (varios armónicos exactos o conjunciones brillantes).
- Si no hay aspectos cruzados directos, da 2-3 estrellas y explica que la influencia es indirecta.
- Sé honesto: no infles ratings. Una tensión bien manejada puede merecer 3-4 estrellas.
- Cita los aspectos POR NOMBRE como aparecen en el listado, no inventes nuevos.
"""

    # 4) Llamada al LLM con RETRY (Eros a veces devuelve vacío bajo carga).
    #    Usamos response_format=json_object (DeepSeek-compatible) para
    #    forzar JSON válido. Si el primer intento falla, retry con prompt
    #    más estricto + sistema reforzando JSON. Máximo 2 intentos para no
    #    explotar latencia.
    from core.llm_router import get_client_for_agent
    import asyncio as _asyncio
    client, model = get_client_for_agent("eros")

    async def _attempt(extra_system: str | None = None) -> str:
        """Una llamada al LLM. Devuelve raw content (puede ser ''). No raise."""
        msgs = []
        if extra_system:
            msgs.append({"role": "system", "content": extra_system})
        msgs.append({"role": "user", "content": prompt})
        try:
            r = await client.chat.completions.create(
                model=model,
                messages=msgs,
                temperature=0.3,
                max_tokens=800,
                response_format={"type": "json_object"},
            )
        except Exception as fmt_err:
            logger.info(
                f"[Astro/affinity-area] response_format=json_object falló: {fmt_err}. Retry sin format."
            )
            r = await client.chat.completions.create(
                model=model,
                messages=msgs,
                temperature=0.3,
                max_tokens=800,
            )
        return (r.choices[0].message.content or "").strip()

    try:
        raw = ""
        last_err: str | None = None
        for attempt_idx in range(2):
            extra_sys = None
            if attempt_idx == 1:
                # Segundo intento — recordatorio fuerte de que la salida debe
                # ser SOLO JSON válido, nada más. Ayuda cuando el primer intento
                # devolvió texto en prosa.
                extra_sys = (
                    "Eres un servicio que devuelve ÚNICAMENTE JSON. No agregas "
                    "preámbulo, no usas markdown, no usas code fences. Tu salida "
                    'arranca con "{" y termina con "}". Sin excepciones.'
                )
            try:
                raw = await _attempt(extra_system=extra_sys)
            except Exception as call_err:  # noqa: BLE001
                last_err = str(call_err)
                logger.warning(f"[Astro/affinity-area] intento {attempt_idx+1} crash: {call_err}")
                raw = ""
            if raw:
                break
            logger.info(f"[Astro/affinity-area] intento {attempt_idx+1} devolvió vacío. Retry…")
            await _asyncio.sleep(0.6)

        logger.info(f"[Astro/affinity-area] area={area} model={model} raw_len={len(raw)} preview={raw[:120]!r}")

        if not raw:
            # Respuesta vacía — devolvemos error informativo en vez de crashear
            # con "Expecting value char 0" del json parser.
            return JSONResponse(
                {"error": "Eros no devolvió contenido (respuesta vacía). Reintenta."},
                status_code=502,
            )

        # Defensivo: quitar code fences si los hay
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
            raw = raw.strip()

        # Si aun así no es JSON limpio, intentamos extraer el primer { ... }
        # — algunos modelos prefijan con "Aquí está el JSON: { ... }".
        import json as _json
        try:
            data = _json.loads(raw)
        except _json.JSONDecodeError:
            start = raw.find("{")
            end = raw.rfind("}")
            if start >= 0 and end > start:
                try:
                    data = _json.loads(raw[start:end + 1])
                except _json.JSONDecodeError as je2:
                    logger.warning(f"[Astro/affinity-area] JSON parse fail incluso después de extracción: {je2}. Raw: {raw[:300]!r}")
                    return JSONResponse(
                        {"error": "Eros devolvió texto no estructurado. Reintenta."},
                        status_code=502,
                    )
            else:
                logger.warning(f"[Astro/affinity-area] Sin braces en respuesta: {raw[:300]!r}")
                return JSONResponse(
                    {"error": "Eros devolvió texto no estructurado. Reintenta."},
                    status_code=502,
                )

        rating = int(data.get("rating", 0))
        rating = max(1, min(5, rating))  # clamp 1-5
        summary = str(data.get("summary", "")).strip()
        key_aspects = data.get("key_aspects", [])
        if not isinstance(key_aspects, list):
            key_aspects = []
        return JSONResponse(content={
            "area": area,
            "label": area_meta["label_es"],
            "rating": rating,
            "summary": summary,
            "key_aspects": [str(k) for k in key_aspects[:4]],
            "discepolo_global": discepolo_score,
            "n_relevant_aspects": len(relevant_aspects),
            "model": model,
        })
    except Exception as e:
        logger.error(f"[Astro/affinity-area] LLM falló: {e}", exc_info=True)
        return JSONResponse(
            {"error": f"LLM no respondió en formato esperado: {e}"},
            status_code=500,
        )


@app.get("/api/astrology/countries")
async def api_list_countries():
    """Lista de países disponibles para análisis mundano (Gaia)."""
    from core.astrology.mundane import list_countries
    return JSONResponse(content={"countries": list_countries()})


@app.get("/api/astrology/country/{country_key}")
async def api_country_chart(country_key: str):
    """Carta natal de un país (independencia/fundación) + chart_data v5."""
    from core.astrology.mundane import country_natal_chart
    result = country_natal_chart(country_key)
    if "error" in result:
        return JSONResponse(content=result, status_code=404)
    return JSONResponse(content=result)


@app.get("/api/astrology/mundane/climate")
async def api_mundane_climate():
    """Clima mundano actual (planetas exteriores + ciclos + próxima J-S)."""
    from core.astrology.mundane import current_mundane_climate
    return JSONResponse(content=current_mundane_climate())


# ─────── Endpoints BUNDLE para dashboards (sin LLM) ───────

@app.post("/api/astrology/insights")
async def api_natal_insights(req: dict):
    """Bundle de INSIGHTS NATALES para el dashboard.

    Devuelve en una sola llamada todo lo que el frontend necesita para
    poblar widgets sin pasar por el chat:
      - patterns (stelliums, gran trígono, T-cuadrada, yod, gran cruz, kite,
        mystic rectangle)
      - traditional (dignidades + almuten + dispositores + chart ruler)
      - arabic_parts (12 partes)
      - fixed_stars (conjunciones con orbe configurable)

    Body: { user_id: str, subject_id?: str }
    """
    user_id = (req or {}).get("user_id")
    subject_id = (req or {}).get("subject_id")
    if not user_id:
        return JSONResponse({"error": "user_id requerido"}, status_code=400)

    from core.astrology_storage import get_birth_profile
    from core.astrology.engine import build_subject, subject_to_dict
    from core.astrology.patterns import detect_patterns
    from core.astrology.traditional import analyze_traditional
    from core.astrology.parts import calculate_parts
    from core.astrology.fixed_stars import fixed_star_conjunctions

    profile = await get_birth_profile(user_id, subject_id)
    if not profile:
        return JSONResponse({"error": "birth_profile_required"}, status_code=404)

    try:
        subject = build_subject(profile)
    except Exception as e:
        logger.error(f"[Astro/insights] build_subject falló: {e}")
        return JSONResponse({"error": f"build_subject: {e}"}, status_code=500)

    # Las secciones son independientes; aislamos errores para que un fallo
    # parcial no rompa todo el bundle.
    def _safe(label, fn):
        try:
            return fn()
        except Exception as e:
            logger.warning(f"[Astro/insights] {label} falló: {e}")
            return {"error": str(e)}

    # Snapshot de la carta natal (planets + houses) — el frontend lo usa
    # para construir tarjetas de "Big Three", "Balance elemental", etc.
    # sin tener que hacer una segunda llamada.
    chart = _safe("chart", lambda: subject_to_dict(subject, include_minor_points=False))

    # Distribución oficial Kerykeion (elementos + modalidades ponderados).
    # El SVG de la carta natal usa esta misma data — exponerla acá hace
    # que las cards del frontend muestren EXACTAMENTE los mismos % que el
    # gráfico. Sin esto, el frontend hacía cuenta simple (1 planeta = 1)
    # y los % no coincidían con los del SVG ponderado.
    def _distribution():
        from core.astrology.engine import natal_chart_data
        cd = natal_chart_data(subject)
        return {
            "element_distribution": cd.get("element_distribution") or {},
            "quality_distribution": cd.get("quality_distribution") or {},
        }
    distribution = _safe("distribution", _distribution)

    return JSONResponse(content={
        "user_id": user_id,
        "subject_id": profile.get("subject_id"),
        "subject_name": profile.get("name"),
        "chart": chart,
        "distribution": distribution,
        "patterns": _safe("patterns", lambda: detect_patterns(subject)),
        "traditional": _safe("traditional", lambda: analyze_traditional(subject)),
        "arabic_parts": _safe("arabic_parts", lambda: calculate_parts(subject)),
        "fixed_stars": _safe("fixed_stars", lambda: fixed_star_conjunctions(subject, orb=1.5)),
    })


@app.post("/api/astrology/cosmic-weather")
async def api_cosmic_weather(req: dict | None = None):
    """Bundle de CLIMA CÓSMICO del día (no requiere subject_id).

    Devuelve:
      - mundane_climate: planetas exteriores + ciclos generacionales activos
      - eclipses: próximos 4 eclipses solares + lunares
      - void_of_course: ventana VOC actual de la Luna
      - planetary_hour_now: hora planetaria actual (orden Caldeo)
      - moon_phase: posición + fase + iluminación

    Body opcional: { lat?: float, lng?: float, tz_str?: str }
    Default: Bogotá / America/Bogota.
    """
    body = req or {}
    lat = float(body.get("lat", 4.711))
    lng = float(body.get("lng", -74.072))
    tz_str = body.get("tz_str", "America/Bogota")

    from core.astrology.mundane import current_mundane_climate
    from core.astrology.transits import upcoming_eclipses
    from core.astrology.moon import void_of_course, moon_phase_now
    from core.astrology.planetary_hours import planetary_hour_now

    def _safe(label, fn):
        try:
            return fn()
        except Exception as e:
            logger.warning(f"[Astro/cosmic-weather] {label} falló: {e}")
            return {"error": str(e)}

    return JSONResponse(content={
        "timestamp_utc": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
        "location": {"lat": lat, "lng": lng, "tz_str": tz_str},
        "mundane_climate": _safe("mundane_climate", current_mundane_climate),
        "eclipses": _safe("eclipses", lambda: upcoming_eclipses(lat, lng, 3)),
        "void_of_course": _safe("void_of_course", void_of_course),
        "planetary_hour_now": _safe("planetary_hour_now", lambda: planetary_hour_now(lat, lng)),
        "moon_phase": _safe("moon_phase", moon_phase_now),
    })


@app.post("/api/astrology/timeline")
async def api_personal_timeline(req: dict):
    """Bundle de TIMELINE PERSONAL (90 días + retornos próximos).

    Devuelve:
      - transits_now: snapshot de tránsitos actuales con aspectos a la
        carta natal del sujeto
      - upcoming_eclipses: próximos eclipses con eje
      - next_solar_return / lunar_return / saturn_return / jupiter_return
        (cada uno como objeto separado para fácil consumo del frontend)

    Nota: para timeline 90d completo usar el chat (Kronos con
    `ephemeris_progressions`) — es más costoso (1 subject por día).
    Acá damos lo más útil sin saturar.

    Body: { user_id: str, subject_id?: str }
    """
    user_id = (req or {}).get("user_id")
    subject_id = (req or {}).get("subject_id")
    if not user_id:
        return JSONResponse({"error": "user_id requerido"}, status_code=400)

    from core.astrology_storage import get_birth_profile

    profile = await get_birth_profile(user_id, subject_id)
    if not profile:
        return JSONResponse({"error": "birth_profile_required"}, status_code=404)

    from core.astrology.transits import (
        transits_now,
        upcoming_eclipses,
        next_solar_return,
        next_lunar_return,
        next_saturn_return,
        next_jupiter_return,
    )

    def _safe(label, fn):
        try:
            return fn()
        except Exception as e:
            logger.warning(f"[Astro/timeline] {label} falló: {e}")
            return {"error": str(e)}

    lat = float(profile.get("lat") or 4.711)
    lng = float(profile.get("lng") or -74.072)

    return JSONResponse(content={
        "subject_id": profile.get("subject_id"),
        "subject_name": profile.get("name"),
        "transits_now": _safe("transits_now", lambda: transits_now(profile)),
        "upcoming_eclipses": _safe("eclipses", lambda: upcoming_eclipses(lat, lng, 3)),
        "solar_return": _safe("solar_return", lambda: next_solar_return(profile)),
        "lunar_return": _safe("lunar_return", lambda: next_lunar_return(profile)),
        "saturn_return": _safe("saturn_return", lambda: next_saturn_return(profile)),
        "jupiter_return": _safe("jupiter_return", lambda: next_jupiter_return(profile)),
    })


@app.get("/api/astrology/birth-profiles")
async def api_list_birth_profiles(user_id: str = Query(...)):
    """Lista todos los sujetos (personas) del usuario."""
    from core.astrology_storage import list_birth_profiles
    profiles = await list_birth_profiles(user_id)
    return JSONResponse(content={"profiles": profiles, "count": len(profiles)})


@app.post("/api/astrology/birth-profiles")
async def api_create_birth_profile(req: AstroBirthProfileRequest):
    """Crea un sujeto NUEVO (genera subject_id si no viene). Para upsert sobre
    uno existente, pasar `subject_id` en el body."""
    from core.astrology_storage import save_birth_profile, new_subject_id, get_birth_profile
    profile = req.model_dump(exclude_none=True)
    sid = profile.pop("subject_id", None)
    if not sid:
        # primer sujeto del usuario es "self" por convención.
        # get_birth_profile auto-migra docs legacy con _id==user_id al schema nuevo,
        # así el chequeo cubre tanto perfiles viejos como nuevos sin colisionar.
        existing_self = await get_birth_profile(req.user_id, "self")
        sid = "self" if not existing_self else new_subject_id()
    profile.setdefault("relationship", "self" if sid == "self" else "other")
    saved = await save_birth_profile(req.user_id, profile, subject_id=sid)
    return JSONResponse(content={
        "user_id": req.user_id,
        "subject_id": saved.get("subject_id"),
        "created_at": saved.get("created_at"),
        "updated_at": saved.get("updated_at"),
    })


@app.put("/api/astrology/birth-profiles/{subject_id}")
async def api_update_birth_profile(subject_id: str, req: AstroBirthProfileRequest):
    """Upsert sobre un sujeto específico (mismo subject_id)."""
    from core.astrology_storage import save_birth_profile
    profile = req.model_dump(exclude_none=True)
    profile.pop("subject_id", None)
    saved = await save_birth_profile(req.user_id, profile, subject_id=subject_id)
    return JSONResponse(content={
        "user_id": req.user_id,
        "subject_id": saved.get("subject_id"),
        "updated_at": saved.get("updated_at"),
    })


@app.delete("/api/astrology/birth-profiles/{subject_id}")
async def api_delete_birth_profile_by_id(
    subject_id: str,
    user_id: str = Query(...),
    cascade_conversations: bool = Query(False),
):
    """Elimina un sujeto. Si era `self` y hay otros perfiles, el más antiguo se
    promueve a self automáticamente (ver `delete_birth_profile`).

    Cuando `cascade_conversations=true`, también borra las conversaciones del
    Oráculo astrológico que tengan este `subject_id` en su metadata.
    """
    from core.astrology_storage import delete_birth_profile
    res = await delete_birth_profile(user_id, subject_id)

    cascade_deleted = 0
    if cascade_conversations and res["deleted"]:
        db = _get_db()
        if db is not None:
            try:
                r = await db["conversations"].delete_many({
                    "agent_id": "astrology_orchestrator",
                    "user_id": user_id,
                    "metadata.subject_id": subject_id,
                })
                cascade_deleted = r.deleted_count
            except Exception as e:
                logger.warning(f"[Astro] cascade_conversations falló: {e}")

    return JSONResponse(content={
        "status": "ok" if res["deleted"] else "not_found",
        "rebound_self_to": res.get("rebound_self_to"),
        "cascaded_conversations": cascade_deleted,
    })


@app.get("/api/astrology/charts/natal/svg")
async def api_natal_chart_svg(
    user_id: str = Query(...),
    subject_id: str | None = Query(None),
):
    """Genera el SVG de la carta natal del sujeto seleccionado usando Kerykeion.

    El SVG es determinista: mismo perfil → mismo SVG. Lo regeneramos en cada
    request porque pesa pocos KB y evita inconsistencias si el usuario edita.
    Si subject_id se omite, se usa el perfil principal ("self").
    """
    from core.astrology_storage import get_birth_profile
    profile = await get_birth_profile(user_id, subject_id)
    if not profile:
        return JSONResponse(content={"error": "birth_profile_required"}, status_code=404)
    try:
        from kerykeion import AstrologicalSubject, KerykeionChartSVG
        parts = profile["birth_date"].split("-")
        year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
        time_parts = profile["birth_time"].split(":")
        hour, minute = int(time_parts[0]), int(time_parts[1])
        subject = AstrologicalSubject(
            profile.get("name") or "Consultante",
            year, month, day, hour, minute,
            lat=profile["lat"], lng=profile["lng"],
            tz_str=profile["tz_str"],
            city=profile.get("birth_place") or "Location",
            online=False,
        )
        chart = KerykeionChartSVG(subject, chart_type="Natal")
        svg = chart.makeTemplate()
        return Response(content=svg, media_type="image/svg+xml")
    except Exception as e:
        logger.error(f"[Astro] Error generando SVG natal: {e}", exc_info=True)
        return JSONResponse(
            content={"error": f"chart_generation_failed: {str(e)}"},
            status_code=500,
        )


@app.get("/api/astrology/today")
async def api_astro_today(
    user_id: str = Query(...),
    subject_id: str | None = Query(None),
):
    """Day at a Glance del sujeto seleccionado: tránsitos vigentes + frase
    corta + Do/Don't. Cacheado por (user_id, subject_id, fecha)."""
    from datetime import date
    from core.astrology_storage import get_birth_profile, get_daily_horoscope, save_daily_horoscope
    from core.astrology_tools import calculate_transits

    today_str = date.today().isoformat()
    profile = await get_birth_profile(user_id, subject_id)
    if not profile:
        return JSONResponse(content={"error": "birth_profile_required"}, status_code=404)

    sid_effective = profile.get("subject_id") or subject_id or "self"
    cached = await get_daily_horoscope(user_id, today_str, subject_id=sid_effective)
    if cached:
        return JSONResponse(content=cached)

    # Calcular tránsitos del día (motor astronómico determinista).
    transit_summary = ""
    transit_aspects_top: list[dict] = []
    try:
        transits_json_str = await calculate_transits(
            natal_date=profile["birth_date"],
            natal_time=profile["birth_time"],
            natal_city=profile.get("birth_place", ""),
            transit_date=today_str,
            lat=profile["lat"],
            lng=profile["lng"],
            tz_str=profile["tz_str"],
        )
        transits_data = json.loads(transits_json_str)
        # Top 5 aspectos por orbe ajustada (más exactos primero).
        aspects = transits_data.get("transit_aspects", []) or []
        aspects_sorted = sorted(aspects, key=lambda a: a.get("orbit", 99))[:5]
        transit_aspects_top = aspects_sorted
        if aspects_sorted:
            transit_summary = "; ".join(
                f"{a['transit_planet']} {a['aspect']} {a['natal_planet']}" for a in aspects_sorted
            )
    except Exception as e:
        logger.warning(f"[Astro] Cálculo tránsitos falló: {e}")

    # Construir frase IA con Helios (agente diario). Si el LLM falla,
    # devolvemos el horóscopo con tránsitos calculados pero frase neutra.
    text_short = ""
    do_list: list[str] = []
    dont_list: list[str] = []
    try:
        if astrology_orchestrator and astrology_orchestrator.get_agent("helios"):
            prompt = (
                f"Eres Helios. Genera el 'Día de un vistazo' del {today_str} "
                f"para una persona con este perfil natal:\n"
                f"- Fecha nacimiento: {profile['birth_date']} {profile['birth_time']}\n"
                f"- Lugar: {profile.get('birth_place', '')}\n"
                f"- Tránsitos vigentes hoy: {transit_summary or 'sin aspectos exactos'}\n\n"
                f"Devuelve SOLO un JSON estricto con esta forma exacta:\n"
                '{"text_short": "frase punzante de máx 90 chars",'
                ' "do": ["3 acciones concretas"],'
                ' "dont": ["3 acciones a evitar"]}\n'
                "Sin emojis. Tono directo, calmo, basado en los tránsitos."
            )
            response = await astrology_orchestrator.run_agent(
                agent_id="helios",
                user_message=prompt,
                history=[],
                user_id=user_id,
            )
            # Parse defensivo: extraer el JSON del texto.
            import re
            match = re.search(r"\{.*\}", response, re.DOTALL)
            if match:
                parsed = json.loads(match.group(0))
                text_short = parsed.get("text_short", "")[:200]
                do_list = (parsed.get("do") or [])[:5]
                dont_list = (parsed.get("dont") or [])[:5]
    except Exception as e:
        logger.warning(f"[Astro] No se pudo generar text_short: {e}")

    horoscope = {
        "user_id": user_id,
        "subject_id": sid_effective,
        "day": today_str,
        "text_short": text_short or "Hoy es un buen día para escuchar lo que la luna te susurra.",
        "do": do_list or ["Pausa antes de responder", "Cuida tu energía", "Una conversación honesta"],
        "dont": dont_list or ["Decisiones impulsivas", "Comparaciones inútiles", "Hablar por hablar"],
        "transits": transit_aspects_top,
    }
    await save_daily_horoscope(user_id, today_str, horoscope, subject_id=sid_effective)
    return JSONResponse(content=horoscope)


@app.get("/api/astrology/today/stream")
async def api_astro_today_stream(
    user_id: str = Query(...),
    subject_id: str | None = Query(None),
    force: bool = Query(False),
):
    """Variante SSE de `today`: emite la frase token-por-token + bullets como
    se van generando, en lugar de devolver el JSON completo de un solo golpe.

    Eventos:
        - `transits`  → array de tránsitos vigentes (rápido, determinista)
        - `phrase_token` → fragmento de la frase principal (streaming live)
        - `phrase_done`  → marca el fin de la frase
        - `do_item`   → un bullet de la lista "Hoy sí" (texto plano)
        - `dont_item` → un bullet de la lista "Hoy no"
        - `final`     → JSON canónico completo (= mismo shape que /today JSON)
        - `done`      → fin del stream
        - `error`     → si algo falló (con mensaje legible)

    Cache hit: si ya hay horóscopo cacheado del día y `force=false`, emite
    directamente `final` + `done` (sin llamar al LLM). Pasar `force=true` desde
    el botón refresh invalida el cache y regenera.
    """
    from datetime import date
    from core.astrology_storage import get_birth_profile, get_daily_horoscope, save_daily_horoscope
    from core.astrology_tools import calculate_transits

    today_str = date.today().isoformat()
    profile = await get_birth_profile(user_id, subject_id)
    if not profile:
        async def err_gen():
            yield {"event": "error", "data": "birth_profile_required"}
            yield {"event": "done", "data": "[DONE]"}
        return StreamingSSE(err_gen())

    sid_effective = profile.get("subject_id") or subject_id or "self"

    async def event_generator():
        # 1) Cache hit: emitir el final ya cacheado y salir.
        if not force:
            cached = await get_daily_horoscope(user_id, today_str, subject_id=sid_effective)
            if cached:
                yield {"event": "transits", "data": json.dumps(cached.get("transits") or [])}
                yield {"event": "phrase_token", "data": cached.get("text_short", "")}
                yield {"event": "phrase_done", "data": ""}
                for item in cached.get("do") or []:
                    yield {"event": "do_item", "data": item}
                for item in cached.get("dont") or []:
                    yield {"event": "dont_item", "data": item}
                yield {"event": "final", "data": json.dumps(cached)}
                yield {"event": "done", "data": "[DONE]"}
                return

        # 2) Tránsitos (rápido, antes del LLM)
        transit_aspects_top: list[dict] = []
        transit_summary = ""
        try:
            transits_json_str = await calculate_transits(
                natal_date=profile["birth_date"],
                natal_time=profile["birth_time"],
                natal_city=profile.get("birth_place", ""),
                transit_date=today_str,
                lat=profile["lat"],
                lng=profile["lng"],
                tz_str=profile["tz_str"],
            )
            transits_data = json.loads(transits_json_str)
            aspects = transits_data.get("transit_aspects", []) or []
            transit_aspects_top = sorted(aspects, key=lambda a: a.get("orbit", 99))[:5]
            if transit_aspects_top:
                transit_summary = "; ".join(
                    f"{a['transit_planet']} {a['aspect']} {a['natal_planet']}"
                    for a in transit_aspects_top
                )
        except Exception as e:
            logger.warning(f"[Astro stream] Cálculo tránsitos falló: {e}")

        yield {"event": "transits", "data": json.dumps(transit_aspects_top)}

        # 3) Pedirle a Helios la frase + bullets en formato delimitado por
        # líneas — más fácil de parsear progresivamente que un JSON estricto.
        # Al final reconstruimos el JSON canónico para guardar en cache.
        if not (astrology_orchestrator and astrology_orchestrator.get_agent("helios")):
            # Fallback sin LLM: emitir defaults para que la UI no se quede vacía.
            phrase_default = "Hoy es un buen día para escuchar lo que la luna te susurra."
            do_default = ["Pausa antes de responder", "Cuida tu energía", "Una conversación honesta"]
            dont_default = ["Decisiones impulsivas", "Comparaciones inútiles", "Hablar por hablar"]
            yield {"event": "phrase_token", "data": phrase_default}
            yield {"event": "phrase_done", "data": ""}
            for item in do_default:
                yield {"event": "do_item", "data": item}
            for item in dont_default:
                yield {"event": "dont_item", "data": item}
            horoscope = {
                "user_id": user_id, "subject_id": sid_effective, "day": today_str,
                "text_short": phrase_default, "do": do_default, "dont": dont_default,
                "transits": transit_aspects_top,
            }
            await save_daily_horoscope(user_id, today_str, horoscope, subject_id=sid_effective)
            yield {"event": "final", "data": json.dumps(horoscope)}
            yield {"event": "done", "data": "[DONE]"}
            return

        prompt = (
            f"Eres Helios. Genera el 'Día de un vistazo' del {today_str} "
            f"para una persona con este perfil natal:\n"
            f"- Fecha nacimiento: {profile['birth_date']} {profile['birth_time']}\n"
            f"- Lugar: {profile.get('birth_place', '')}\n"
            f"- Tránsitos vigentes hoy: {transit_summary or 'sin aspectos exactos'}\n\n"
            "FORMATO DE SALIDA (estricto, líneas delimitadas — sin JSON, sin "
            "explicaciones extra, sin encabezados markdown):\n"
            "FRASE: <frase punzante de máx 90 chars>\n"
            "---\n"
            "SI:\n"
            "- <acción concreta 1>\n"
            "- <acción concreta 2>\n"
            "- <acción concreta 3>\n"
            "---\n"
            "NO:\n"
            "- <acción a evitar 1>\n"
            "- <acción a evitar 2>\n"
            "- <acción a evitar 3>\n"
            "Sin emojis. Tono directo, calmo, basado en los tránsitos."
        )

        # Parser de estado por línea sobre el stream de tokens del agente.
        phase = "preamble"   # preamble | frase | si | no | done
        line_buf = ""
        full_buf = ""
        do_items: list[str] = []
        dont_items: list[str] = []
        phrase_buf = ""
        phrase_done_emitted = False

        def _strip_prefix(line: str) -> str:
            l = line.strip()
            if l.startswith("FRASE:"):
                return l[6:].strip()
            return l

        def _is_separator(line: str) -> bool:
            return line.strip() == "---"

        def _is_section_header(line: str) -> tuple[bool, str | None]:
            l = line.strip().lower().rstrip(":")
            if l in ("si", "sí", "hoy si", "hoy sí"):
                return True, "si"
            if l in ("no", "hoy no"):
                return True, "no"
            return False, None

        async def _process_line(line: str):
            """Procesa una línea ya completa (sin el \\n final). Yields events."""
            nonlocal phase, phrase_done_emitted
            if _is_separator(line):
                if phase == "frase" and not phrase_done_emitted:
                    yield {"event": "phrase_done", "data": ""}
                    phrase_done_emitted = True
                # Tras un separador no sabemos qué viene aún; mantenemos fase
                # transitoria hasta ver el header SI/NO.
                phase = "between"
                return
            is_header, header_kind = _is_section_header(line)
            if is_header:
                if phase == "frase" and not phrase_done_emitted:
                    yield {"event": "phrase_done", "data": ""}
                    phrase_done_emitted = True
                phase = header_kind
                return
            if line.strip().upper().startswith("FRASE:"):
                if phase == "preamble":
                    phase = "frase"
                # El contenido tras "FRASE:" se trata como tokens iniciales.
                content = _strip_prefix(line)
                if content:
                    yield {"event": "phrase_token", "data": content}
                return
            stripped = line.strip()
            if phase in ("si", "no") and stripped.startswith(("-", "*", "•")):
                item = stripped.lstrip("-*• \t").strip()
                if item:
                    if phase == "si":
                        do_items.append(item)
                        yield {"event": "do_item", "data": item}
                    else:
                        dont_items.append(item)
                        yield {"event": "dont_item", "data": item}
                return
            # Línea libre en fase "frase" → contenido más de la frase
            if phase == "frase" and stripped:
                yield {"event": "phrase_token", "data": stripped + " "}

        try:
            async for evt in astrology_orchestrator.run_agent_stream(
                agent_id="helios",
                user_message=prompt,
                history=[],
                user_id=user_id,
            ):
                if evt.get("event") != "token":
                    continue
                token = evt.get("data") or ""
                full_buf += token
                # Detectar si la primera fase activa la frase: cuando aparezca
                # "FRASE:" en el buffer y aún no hayamos arrancado, marcamos fase.
                if phase == "preamble":
                    upper_buf = full_buf.upper()
                    if "FRASE:" in upper_buf:
                        # Skip everything before FRASE (puede haber comillas o markdown del LLM)
                        idx = upper_buf.index("FRASE:")
                        # Tirar todo lo previo a FRASE
                        full_buf = full_buf[idx:]
                        line_buf = ""
                        phase = "frase"
                        # Lo siguiente al "FRASE:" lo procesamos
                        token = full_buf[6:]
                        full_buf = "FRASE:" + token
                        # Procesar el contenido del prefijo como token de frase
                        if token:
                            yield {"event": "phrase_token", "data": token}
                            phrase_buf += token
                        line_buf = token
                        continue

                line_buf += token
                # Si estamos en frase y no hay nueva línea aún, emitir live.
                if phase == "frase" and "\n" not in token:
                    yield {"event": "phrase_token", "data": token}
                    phrase_buf += token
                # Cuando aparece newline, dividir y procesar líneas completas.
                if "\n" in line_buf:
                    parts = line_buf.split("\n")
                    line_buf = parts[-1]
                    for completed in parts[:-1]:
                        # En fase frase, el contenido ya se emitió como tokens —
                        # solo verificamos transiciones (separator / header).
                        if phase == "frase":
                            if _is_separator(completed):
                                if not phrase_done_emitted:
                                    yield {"event": "phrase_done", "data": ""}
                                    phrase_done_emitted = True
                                phase = "between"
                                continue
                            is_h, h_kind = _is_section_header(completed)
                            if is_h:
                                if not phrase_done_emitted:
                                    yield {"event": "phrase_done", "data": ""}
                                    phrase_done_emitted = True
                                phase = h_kind
                                continue
                            # frase multilínea — ya emitido como token, nada más
                            continue
                        async for ev in _process_line(completed):
                            yield ev
            # Después del stream procesar lo que quedó en line_buf
            if line_buf.strip():
                async for ev in _process_line(line_buf):
                    yield ev
        except Exception as e:
            logger.error(f"[Astro stream] Error en Helios stream: {e}", exc_info=True)
            yield {"event": "error", "data": f"Error generando horóscopo: {str(e)[:200]}"}
            return

        # Fallback: si el parser no extrajo todo (LLM no respetó formato),
        # intentar regex sobre el buffer completo. Mejor un horóscopo
        # imperfecto que pantalla en blanco.
        if not phrase_buf:
            import re as _re
            m = _re.search(r"FRASE:\s*(.+)", full_buf)
            if m:
                phrase_buf = m.group(1).strip()[:200]
        # Reconstruir la frase a partir del full_buf si el parser no la guardó
        # (siempre la guardamos de los tokens, pero defensivo).
        if not phrase_buf and full_buf:
            for line in full_buf.split("\n"):
                if line.strip().upper().startswith("FRASE:"):
                    phrase_buf = line.strip()[6:].strip()[:200]
                    break

        if not phrase_done_emitted:
            yield {"event": "phrase_done", "data": ""}

        if not phrase_buf:
            phrase_buf = "Hoy es un buen día para escuchar lo que la luna te susurra."
        if not do_items:
            do_items = ["Pausa antes de responder", "Cuida tu energía", "Una conversación honesta"]
        if not dont_items:
            dont_items = ["Decisiones impulsivas", "Comparaciones inútiles", "Hablar por hablar"]

        horoscope = {
            "user_id": user_id,
            "subject_id": sid_effective,
            "day": today_str,
            "text_short": phrase_buf[:200],
            "do": do_items[:5],
            "dont": dont_items[:5],
            "transits": transit_aspects_top,
        }
        try:
            await save_daily_horoscope(user_id, today_str, horoscope, subject_id=sid_effective)
        except Exception as e:
            logger.warning(f"[Astro stream] save_daily_horoscope falló: {e}")

        yield {"event": "final", "data": json.dumps(horoscope)}
        yield {"event": "done", "data": "[DONE]"}

    return StreamingSSE(event_generator())


@app.get("/api/health/search")
async def api_health_search():
    """Estado de los providers de búsqueda web (circuit breakers + cache)."""
    from clients.web_search_client import get_circuit_state
    return JSONResponse(content=get_circuit_state())


@app.get("/api/astrology/geocode")
async def api_astro_geocode(q: str = Query(..., min_length=2, max_length=100)):
    """Proxy a Open-Meteo Geocoding API (gratuita, sin key).

    Devuelve lugares candidatos con lat/lng/timezone IANA. Open-Meteo es
    100% open-source y no requiere autenticación. Si falla, devolvemos
    una lista vacía sin romper la UI.
    """
    import httpx
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": q, "count": 8, "language": "es", "format": "json"},
            )
            data = r.json() if r.status_code == 200 else {}
    except Exception as e:
        logger.warning(f"[Astro] Geocoding falló: {e}")
        data = {}
    results = []
    for item in (data.get("results") or [])[:8]:
        results.append({
            "name": item.get("name"),
            "country": item.get("country"),
            "admin1": item.get("admin1"),  # depto/estado
            "lat": item.get("latitude"),
            "lng": item.get("longitude"),
            "timezone": item.get("timezone"),
            "display": ", ".join(filter(None, [
                item.get("name"),
                item.get("admin1"),
                item.get("country"),
            ])),
        })
    return JSONResponse(content={"results": results})


# ---- Memory API ----

class MemoryRequest(BaseModel):
    agent_id: str
    content: str
    category: str = "general"
    # `user_id` ahora REQUERIDO para particionar memoria por usuario (fix
    # 2026-05). Si el frontend legacy no lo manda, cae a LEGACY_USER_ID
    # con warning del core.memory para que sea fácil detectar el origen.
    user_id: str | None = None


@app.post("/api/memory")
async def save_memory(req: MemoryRequest):
    """Guarda un recuerdo para un (agente, usuario) — particionado para
    evitar fuga de contexto entre usuarios."""
    await add_memory(
        req.agent_id, req.content, req.category, user_id=req.user_id
    )
    return JSONResponse(content={"status": "ok"})


@app.get("/api/memory/{agent_id}")
async def get_agent_memories(
    agent_id: str, user_id: str | None = Query(None)
):
    """Obtiene las memorias de un (agente, usuario). Filtrado estricto:
    NUNCA devuelve memorias de otros usuarios para el mismo agente.

    Si user_id no se pasa, devuelve las memorias huérfanas (LEGACY_USER_ID)
    — útil solo para debugging/admin. El frontend nuevo SIEMPRE manda
    user_id del user autenticado.
    """
    memories = await get_memories(agent_id, user_id=user_id)
    return JSONResponse(content=memories)


@app.delete("/api/memory/{agent_id}")
async def delete_agent_memories(
    agent_id: str, user_id: str | None = Query(None)
):
    """Limpia las memorias de un (agente, usuario). Particionado: NO borra
    memorias de otros usuarios."""
    await clear_memories(agent_id, user_id=user_id)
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

    return StreamingSSE(event_generator())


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

    return StreamingSSE(event_generator())


@app.get("/api/whatsapp/monitor/{group_jid:path}")
async def whatsapp_monitor_group(group_jid: str, days: int = Query(7, ge=1, le=365)):
    """Obtiene mensajes de un grupo monitoreado."""
    import re as _re
    if not _re.match(r'^[\w@.\-]+$', group_jid):
        raise HTTPException(status_code=400, detail="group_jid invalido")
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
async def whatsapp_alerts_history(days: int = Query(3, ge=1, le=365)):
    """Obtiene el historial de alertas de crisis."""
    alerts = get_alerts(days)
    return JSONResponse(content=alerts)


@app.get("/api/whatsapp/audit")
async def whatsapp_audit_log(days: int = Query(7, ge=1, le=365)):
    """Obtiene el audit log de mensajes enviados."""
    log = get_audit_log(days)
    return JSONResponse(content=log)


@app.get("/api/whatsapp/qr/{instance_name}")
async def whatsapp_get_qr(instance_name: str):
    """Obtiene el QR code cacheado de una instancia."""
    qr = qr_cache.get(instance_name, "")
    state = connection_cache.get(instance_name, {}).get("state", "disconnected")
    return JSONResponse(content={"qr": qr, "state": state})


# ---- WhatsApp Instance / Messaging Proxy ---------------------------------
# These endpoints expose the operations that previously lived in the Next.js
# server-only routes (frontend/src/app/api/whatsapp/**). They are required so
# the Capacitor iOS / Android build can hit them directly — the static SPA has
# no Node server to proxy through.
#
# Auth note: instance_name is currently passed in by the client. Once the
# auth migration lands (JWT / Clerk replacing NextAuth), this should be
# derived from the validated session token instead of trusting the client.

@app.post("/api/whatsapp/instance/{instance_name}/create")
async def whatsapp_instance_create(instance_name: str):
    """Crea una instancia de WhatsApp (o reconecta si ya existe)."""
    try:
        result = await evolution_client.create_instance(instance_name)
        return JSONResponse(content=result)
    except Exception:
        try:
            result = await evolution_client.connect_instance(instance_name)
            return JSONResponse(content=result)
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/whatsapp/instance/{instance_name}/state")
async def whatsapp_instance_state(instance_name: str):
    """Devuelve el estado de conexion de una instancia."""
    try:
        return JSONResponse(content=await evolution_client.get_connection_state(instance_name))
    except Exception:
        return JSONResponse(content={"state": "disconnected"})


@app.delete("/api/whatsapp/instance/{instance_name}")
async def whatsapp_instance_logout(instance_name: str):
    """Cierra sesion de una instancia."""
    try:
        return JSONResponse(content=await evolution_client.logout_instance(instance_name))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/whatsapp/instance/{instance_name}/qr-live")
async def whatsapp_instance_qr_live(instance_name: str):
    """Pide a Evolution un QR fresco (no usa cache)."""
    try:
        result = await evolution_client.connect_instance(instance_name)
        return JSONResponse(content={
            "qr": result.get("base64") or (result.get("qrcode") or {}).get("base64") or "",
            "state": result.get("state") or "qr_pending",
        })
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"error": str(e), "qr": "", "state": "error"},
        )


class WhatsAppCheckNumberRequest(BaseModel):
    instance_name: str
    phone: str


@app.post("/api/whatsapp/contacts/check")
async def whatsapp_check_number(req: WhatsAppCheckNumberRequest):
    """Verifica si un numero esta registrado en WhatsApp."""
    if not req.phone:
        raise HTTPException(status_code=400, detail="Se requiere phone")
    try:
        return JSONResponse(content=await evolution_client.check_number(req.instance_name, req.phone))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/whatsapp/groups/{instance_name}")
async def whatsapp_get_groups(instance_name: str):
    """Lista los grupos de la instancia."""
    try:
        groups = await evolution_client.get_groups(instance_name)
        return JSONResponse(content=groups or [])
    except Exception:
        return JSONResponse(content=[])


class WhatsAppJoinGroupRequest(BaseModel):
    instance_name: str
    invite_code: str


@app.post("/api/whatsapp/groups/join")
async def whatsapp_join_group(req: WhatsAppJoinGroupRequest):
    """Une la instancia a un grupo via invite code."""
    if not req.invite_code:
        raise HTTPException(status_code=400, detail="Se requiere invite_code")
    code = req.invite_code.split("/")[-1] if "/" in req.invite_code else req.invite_code
    try:
        result = await evolution_client.join_group(req.instance_name, code)
        return JSONResponse(content={"success": True, "result": result})
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class WhatsAppSendRequest(BaseModel):
    instance_name: str
    phone: str
    message: str | None = None
    media_url: str | None = None
    caption: str | None = None
    media_type: str | None = "image"


@app.post("/api/whatsapp/send")
async def whatsapp_send(req: WhatsAppSendRequest):
    """Envia mensaje de texto o media a un numero."""
    if not req.phone:
        raise HTTPException(status_code=400, detail="Se requiere phone")
    try:
        if req.media_url:
            result = await evolution_client.send_media(
                req.instance_name, req.phone, req.media_url,
                req.caption or "", req.media_type or "image",
            )
            return JSONResponse(content={"success": True, "result": result})
        elif req.message:
            result = await evolution_client.send_text(req.instance_name, req.phone, req.message)
            return JSONResponse(content={"success": True, "result": result})
        else:
            raise HTTPException(status_code=400, detail="Se requiere message o media_url")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class WhatsAppSendPollRequest(BaseModel):
    instance_name: str
    question: str
    options: list[str]
    recipients: list[str]


@app.post("/api/whatsapp/polls/send")
async def whatsapp_polls_send(req: WhatsAppSendPollRequest):
    """Envia una encuesta a multiples destinatarios con rate limit."""
    if not req.question or len(req.options) < 2 or not req.recipients:
        raise HTTPException(status_code=400, detail="Se requiere question, options (min 2) y recipients")

    results = []
    for i, recipient in enumerate(req.recipients):
        try:
            r = await evolution_client.send_poll(req.instance_name, recipient, req.question, req.options)
            results.append({"recipient": recipient, "success": True, "messageId": (r.get("key") or {}).get("id")})
        except Exception as e:
            results.append({"recipient": recipient, "success": False, "error": str(e)})
        if len(req.recipients) > 1 and i < len(req.recipients) - 1:
            await asyncio.sleep(3)

    return JSONResponse(content={"success": True, "results": results})


# ---- Social Media API ----

@app.get("/api/social/comments")
async def social_comments(
    days: int = Query(1, ge=1, le=365),
    platform: str = Query("all"),
    sentiment: str = Query("all"),
    source_type: str = Query("all"),
    news_source: str = Query("all"),
    candidate: str = Query("all"),
    subject: str | None = Query(None, description="alias de 'candidate'"),
    limit: int = Query(500, ge=1, le=5000),
    offset: int = Query(0, ge=0, le=100000),
    sort_by: str = Query("relevance"),
    date: str | None = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
):
    """Obtiene comentarios de redes sociales filtrados.
    sort_by: 'relevance' (engagement + recencia) o 'recent' (solo por tiempo).
    limit=0 devuelve todos los documentos que matchean (cap seguridad 100k).
    Header X-Total-Count incluye el total del universo para paginación.
    `date` (YYYY-MM-DD) restringe a un día específico (drilldown desde charts);
    se aplica como filtro post-fetch sobre el campo `timestamp` o `created_at`.
    """
    candidate = subject or candidate
    comments = await sm_get_comments_async(
        days=days, platform=platform, sentiment=sentiment,
        source_type=source_type, news_source=news_source,
        candidate=candidate, limit=limit, offset=offset, sort_by=sort_by,
    )
    # Drilldown a un día específico (click en barra de chart por día).
    if date:
        comments = [
            c for c in comments
            if (c.get("timestamp") or c.get("created_at") or "")[:10] == date
        ]
        total = len(comments)
    else:
        # Total universo para paginación
        total = 0
        try:
            stats = await sm_get_comments_stats_async(
                days=days, platform=platform, source_type=source_type,
                news_source=news_source, candidate=candidate,
            )
            total = stats.get("total", 0)
        except Exception:
            total = len(comments)
    return JSONResponse(
        content=comments,
        headers={
            "X-Total-Count": str(total),
            "X-Returned-Count": str(len(comments)),
            "X-Offset": str(offset),
            "Access-Control-Expose-Headers": "X-Total-Count, X-Returned-Count, X-Offset",
        },
    )


@app.get("/api/social/stats")
async def social_stats(
    days: int = Query(1, ge=1, le=365),
    platform: str = Query("all"),
    source_type: str = Query("all"),
    news_source: str = Query("all"),
    candidate: str = Query("all"),
    subject: str | None = Query(None, description="alias de 'candidate'"),
):
    """Estadisticas agregadas del universo de comments en la ventana dada.
    Usa count_documents + aggregate — sin cargar documentos. Este endpoint
    alimenta las stat cards del dashboard con los totales REALES (no el
    conteo del array truncado)."""
    candidate = subject or candidate
    stats = await sm_get_comments_stats_async(
        days=days, platform=platform, source_type=source_type,
        news_source=news_source, candidate=candidate,
    )
    return JSONResponse(content=stats)


@app.get("/api/social/stats/by-candidate")
async def social_stats_by_candidate(days: int = Query(7, ge=1, le=365)):
    """Stats por candidato para la tabla comparativa del dashboard.
    Una query con $unwind + $group sobre entities → devuelve un row por candidato
    con total, sentimientos, reach acumulado, engagement acumulado y top platform."""
    rows = await sm_get_stats_by_candidate_async(days=days)
    # Labels dinámicos desde el registro de sujetos (incluye inactivos para que
    # los datos históricos sigan mostrando un nombre legible).
    from core.monitoring_subjects import get_subjects
    labels = {s["slug"]: s.get("label", s["slug"]) for s in get_subjects(active_only=False)}
    for r in rows:
        r["label"] = labels.get(r["candidate_id"], r["candidate_id"].replace("_", " ").title())
    return JSONResponse({
        "window_days": days,
        "candidates": rows,
        "total_candidates": len(rows),
    })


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

    return StreamingSSE(event_generator())


@app.get("/api/social/sentiment")
async def social_sentiment(
    days: int = Query(1, ge=1, le=365),
    platform: str = Query("all"),
    source_type: str = Query("all"),
):
    """Obtiene historial de sentimiento para graficas, con filtro opcional por plataforma/fuente.
    Si los agregados pre-calculados no tienen desglose, recalcula desde comentarios crudos."""
    from handlers.social_media_handler import _calc_sentiment_stats
    from collections import defaultdict

    # Sin filtro: devolver agregados directamente
    if platform == "all" and source_type == "all":
        history = await sm_get_sentiment_async(days=days)
        return JSONResponse(content=history)

    # Con filtro: intentar extraer de agregados pre-calculados primero
    history = await sm_get_sentiment_async(days=days)
    filtered = []

    if platform != "all":
        for day_data in history:
            bp = day_data.get("by_platform", {})
            if platform in bp:
                entry = dict(bp[platform])
                entry["date"] = day_data["date"]
                entry["updated_at"] = day_data.get("updated_at", "")
                filtered.append(entry)
    elif source_type != "all":
        for day_data in history:
            bst = day_data.get("by_source_type", {})
            if source_type in bst:
                entry = dict(bst[source_type])
                entry["date"] = day_data["date"]
                entry["updated_at"] = day_data.get("updated_at", "")
                filtered.append(entry)

    # Fallback: si no hay datos pre-calculados, recalcular desde comentarios crudos
    if not filtered:
        raw = await sm_get_comments_async(
            days=days,
            platform=platform if platform != "all" else "all",
            limit=10000,
        )
        if source_type != "all":
            raw = [c for c in raw if c.get("source_type", "social") == source_type]

        by_date: dict[str, list] = defaultdict(list)
        for c in raw:
            ts = c.get("timestamp", c.get("collected_at", ""))
            date_str = ts[:10] if ts else ""
            if date_str:
                by_date[date_str].append(c)

        for date_str in sorted(by_date.keys()):
            stats = _calc_sentiment_stats(by_date[date_str])
            stats["date"] = date_str
            stats["updated_at"] = ""
            filtered.append(stats)

    return JSONResponse(content=filtered)


@app.get("/api/social/sentiment/entities")
async def social_sentiment_entities(days: int = Query(1, ge=1, le=365)):
    """Sentimiento desglosado por entidad politica (Paloma, Petro, etc.)."""
    from handlers.social_media_handler import POLITICAL_ENTITIES
    history = await sm_get_sentiment_async(days=days)
    # Agregar info de entidades disponibles
    entities_meta = {
        eid: einfo["label"] for eid, einfo in POLITICAL_ENTITIES.items()
    }
    return JSONResponse(content={
        "entities": entities_meta,
        "history": history,
    })


@app.get("/api/social/sentiment/candidates")
async def social_sentiment_candidates(
    days: int = Query(1, ge=1, le=365),
    source_type: str = Query("all"),
    platform: str = Query("all"),
    candidates: str = Query(""),
):
    """Lineas de tiempo de sentimiento por candidato presidencial.
    Cuando se filtra por plataforma o fuente, recalcula desde comentarios crudos."""
    from handlers.social_media_handler import (
        POLITICAL_ENTITIES, CANDIDATE_IDS, detect_entities, _calc_sentiment_stats
    )

    requested = [c.strip() for c in candidates.split(",") if c.strip()] if candidates else CANDIDATE_IDS

    # Si hay filtro de plataforma o fuente, recalcular desde comentarios crudos
    if platform != "all" or source_type != "all":
        from collections import defaultdict

        raw = await sm_get_comments_async(days=days, platform=platform if platform != "all" else "all", limit=10000)
        if source_type != "all":
            raw = [c for c in raw if c.get("source_type", "social") == source_type]

        # Agrupar por fecha y entidad
        day_entity: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
        for c in raw:
            ts = c.get("timestamp", c.get("collected_at", ""))
            date_str = ts[:10] if ts else ""
            if not date_str:
                continue
            entities = c.get("entities") or detect_entities(c.get("text", ""))
            for eid in requested:
                if eid in entities:
                    day_entity[date_str][eid].append(c)

        timeline = []
        for date_str in sorted(day_entity.keys()):
            for eid in requested:
                clist = day_entity[date_str].get(eid, [])
                if clist:
                    stats = _calc_sentiment_stats(clist)
                    timeline.append({
                        "date": date_str,
                        "entity_id": eid,
                        "label": POLITICAL_ENTITIES.get(eid, {}).get("label", eid),
                        "positive_pct": stats["positive_pct"],
                        "negative_pct": stats["negative_pct"],
                        "neutral_pct": stats["neutral_pct"],
                        "total": stats["total"],
                    })
    else:
        # Sin filtro: usar agregados pre-calculados
        history = get_sentiment_history(days=days)
        timeline = []
        for day_data in history:
            by_entity = day_data.get("by_entity", {})
            for eid in requested:
                if eid in by_entity:
                    entry = by_entity[eid]
                    timeline.append({
                        "date": day_data["date"],
                        "entity_id": eid,
                        "label": entry.get("label", POLITICAL_ENTITIES.get(eid, {}).get("label", eid)),
                        "positive_pct": entry.get("positive_pct", 0),
                        "negative_pct": entry.get("negative_pct", 0),
                        "neutral_pct": entry.get("neutral_pct", 0),
                        "total": entry.get("total", 0),
                    })

    candidates_meta = {
        eid: POLITICAL_ENTITIES[eid]["label"]
        for eid in requested if eid in POLITICAL_ENTITIES
    }

    return JSONResponse(content={
        "candidates": candidates_meta,
        "timeline": timeline,
    })


@app.get("/api/social/news-sources")
async def social_news_sources(days: int = Query(1, ge=1, le=365)):
    """Lista fuentes de noticias con conteo de articulos para filtros."""
    comments = await sm_get_comments_async(days=days, platform="news", limit=10000)
    sources: dict[str, int] = {}
    for c in comments:
        ns = c.get("news_source", "unknown")
        sources[ns] = sources.get(ns, 0) + 1
    return JSONResponse(content=sources)


@app.get("/api/social/metrics-history")
async def social_metrics_history(days: int = Query(365, ge=1, le=365)):
    """Historial de metricas a largo plazo (hasta 365 dias).
    Retorna snapshot diario con: sentimiento, engagement, alcance,
    desglose por candidato, plataforma y medio.
    Ideal para graficas de evolucion temporal."""
    history = await get_metrics_history_async(days=days)
    return JSONResponse(content=history)


@app.get("/api/social/trends/candidates")
async def social_trends_candidates():
    """Interes de busqueda en Google Trends para los candidatos presidenciales.
    Consulta en batches de 5 (limite de Google Trends) y devuelve ranking."""
    import asyncio as _asyncio

    candidate_names = [
        "Paloma Valencia", "Claudia Lopez", "Ivan Cepeda",
        "Sergio Fajardo", "Miguel Uribe", "Roy Barreras",
        "Clara Lopez", "Oscar Lizcano", "Abelardo Espriella",
        "Sondra Macollins", "Pipe Cordoba",
    ]
    candidate_ids = [
        "paloma_valencia", "claudia_lopez", "ivan_cepeda",
        "sergio_fajardo", "miguel_uribe", "roy_barreras",
        "clara_lopez", "oscar_lizcano", "abelardo_espriella",
        "sondra_macollins", "pipe_cordoba",
    ]

    results: dict[str, int] = {}
    try:
        from core.tools import _build_pytrends
        loop = _asyncio.get_running_loop()
        # Batch 1: top 5
        batch1 = candidate_names[:5]
        pytrends = _build_pytrends()
        await loop.run_in_executor(None, lambda: pytrends.build_payload(batch1, timeframe="now 7-d", geo="CO"))
        df1 = await loop.run_in_executor(None, pytrends.interest_over_time)
        if not df1.empty:
            for name in batch1:
                if name in df1.columns:
                    results[name] = int(df1[name].mean())

        await _asyncio.sleep(2)  # Rate limit

        # Batch 2: remaining
        batch2 = candidate_names[5:]
        if batch2:
            pytrends2 = _build_pytrends()
            await loop.run_in_executor(None, lambda: pytrends2.build_payload(batch2, timeframe="now 7-d", geo="CO"))
            df2 = await loop.run_in_executor(None, pytrends2.interest_over_time)
            if not df2.empty:
                for name in batch2:
                    if name in df2.columns:
                        results[name] = int(df2[name].mean())
    except Exception as e:
        # Fallback: SerpApi
        from config import SERPAPI_KEY
        if SERPAPI_KEY:
            try:
                import httpx
                async with httpx.AsyncClient(timeout=15) as client:
                    for name in candidate_names:
                        resp = await client.get(
                            "https://serpapi.com/search.json",
                            params={"engine": "google_trends", "q": name, "geo": "CO", "api_key": SERPAPI_KEY, "data_type": "TIMESERIES"},
                        )
                        if resp.status_code == 200:
                            data = resp.json()
                            tl = data.get("interest_over_time", {}).get("timeline_data", [])
                            if tl:
                                vals = [int(p.get("values", [{}])[0].get("extracted_value", 0)) for p in tl[-7:]]
                                results[name] = int(sum(vals) / max(len(vals), 1))
            except Exception:
                pass
        if not results:
            return JSONResponse(content={"error": str(e), "candidates": [], "updated_at": ""})

    # Map names to IDs and sort by interest
    ranking = []
    for i, name in enumerate(candidate_names):
        cid = candidate_ids[i] if i < len(candidate_ids) else name.lower().replace(" ", "_")
        score = results.get(name, 0)
        ranking.append({"id": cid, "name": name, "interest": score})
    ranking.sort(key=lambda x: x["interest"], reverse=True)

    from datetime import datetime, timezone
    return JSONResponse(content={
        "candidates": ranking,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    })


@app.get("/api/social/trends/timeline")
async def social_trends_timeline():
    """Timeline diaria de Google Trends con volumenes estimados."""
    import asyncio as _asyncio

    batches = [
        {
            "names": ["Paloma Valencia", "Ivan Cepeda", "Abelardo Espriella", "Claudia Lopez", "Sergio Fajardo"],
            "ids": ["paloma_valencia", "ivan_cepeda", "abelardo_espriella", "claudia_lopez", "sergio_fajardo"],
        },
        {
            "names": ["Miguel Uribe", "Pipe Cordoba", "Roy Barreras", "Clara Lopez", "Oscar Lizcano"],
            "ids": ["miguel_uribe", "pipe_cordoba", "roy_barreras", "clara_lopez", "oscar_lizcano"],
        },
    ]

    VOLUME_FACTOR = 1500
    timeline: list[dict] = []
    name_to_id: dict[str, str] = {}

    try:
        from core.tools import _build_pytrends
        loop = _asyncio.get_running_loop()

        for batch in batches:
            for n, cid in zip(batch["names"], batch["ids"]):
                name_to_id[n] = cid
            pt = _build_pytrends()
            bnames = batch["names"]
            await loop.run_in_executor(None, lambda: pt.build_payload(bnames, timeframe="now 7-d", geo="CO"))
            df = await loop.run_in_executor(None, pt.interest_over_time)
            if not df.empty:
                daily = df.drop(columns=["isPartial"], errors="ignore").resample("D").mean()
                for date_idx, row in daily.iterrows():
                    date_str = date_idx.strftime("%Y-%m-%d")
                    day_entry = next((t for t in timeline if t["date"] == date_str), None)
                    if not day_entry:
                        day_entry = {"date": date_str}
                        timeline.append(day_entry)
                    for name in bnames:
                        if name in row.index:
                            day_entry[name_to_id[name]] = {
                                "interest": int(round(row[name])),
                                "volume": int(round(row[name])) * VOLUME_FACTOR,
                            }
            await _asyncio.sleep(2)
        timeline.sort(key=lambda t: t["date"])
    except Exception as e:
        return JSONResponse(content={"error": str(e), "timeline": [], "updated_at": ""})

    from datetime import datetime as _dt, timezone as _tz
    return JSONResponse(content={
        "timeline": timeline,
        "volume_factor": VOLUME_FACTOR,
        "note": "Volumenes estimados. 1 punto indice ~ 1,500 busquedas/dia en Colombia.",
        "updated_at": _dt.now(_tz.utc).isoformat(),
    })


# ---- Brand24-style analytics endpoints ----

@app.get("/api/social/mentions-reach")
async def social_mentions_reach(
    days: int = Query(7, ge=1, le=365),
    candidate: str = Query("all"),
    platform: str = Query("all"),
    granularity: str = Query("day"),
):
    """Time series of mentions count + reach estimate, grouped by day/week."""
    from datetime import timedelta
    from collections import defaultdict

    comments = await sm_get_comments_async(
        days=days, candidate=candidate, platform=platform, limit=50000,
    )

    buckets: dict[str, dict] = defaultdict(lambda: {"mentions": 0, "reach": 0, "engagement": 0})

    for c in comments:
        ts = c.get("timestamp") or c.get("collected_at", "")
        try:
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except (ValueError, TypeError, AttributeError):
            continue

        if granularity == "week":
            # ISO week start (Monday)
            key = (dt - timedelta(days=dt.weekday())).strftime("%Y-%m-%d")
        else:
            key = dt.strftime("%Y-%m-%d")

        buckets[key]["mentions"] += 1
        buckets[key]["reach"] += c.get("reach_estimate", 0)
        buckets[key]["engagement"] += c.get("engagement_score", 0)

    result = [
        {"date": k, **v}
        for k, v in sorted(buckets.items())
    ]
    return JSONResponse(content=result)


@app.get("/api/social/overview")
async def social_overview(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
):
    """Brand24-style overview metrics with % change vs previous period.
    Cálculos 100% en MongoDB via $facet — no carga documentos a memoria."""
    from datetime import timedelta
    from db import get_db

    db = get_db()
    cutoff_current = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    cutoff_previous = (datetime.now(timezone.utc) - timedelta(days=days * 2)).isoformat()

    empty_metrics = {
        "total_mentions": 0, "positive_count": 0, "negative_count": 0,
        "total_reach": 0, "total_engagement": 0,
        "reactions_count": 0, "social_mentions": 0, "news_mentions": 0,
        "social_reach": 0, "nonsocial_reach": 0,
    }

    def _pct_change(cur, prev):
        if prev == 0:
            return 100 if cur > 0 else 0
        return round((cur - prev) / prev * 100, 1)

    # Fallback a Python si Mongo no está disponible (mantiene compatibilidad JSON)
    if db is None:
        current = await sm_get_comments_async(days=days, candidate=candidate, limit=50000)
        previous = await sm_get_comments_async(days=days * 2, candidate=candidate, limit=50000)
        prev_only = [c for c in previous if (c.get("collected_at") or "") < cutoff_current]

        def _metrics(comments):
            return {
                "total_mentions": len(comments),
                "positive_count": sum(1 for c in comments if c.get("sentiment") == "positive"),
                "negative_count": sum(1 for c in comments if c.get("sentiment") == "negative"),
                "total_reach": sum(c.get("reach_estimate", 0) or 0 for c in comments),
                "total_engagement": sum(c.get("engagement_score", 0) or 0 for c in comments),
                "reactions_count": sum((c.get("likes", 0) or 0) + (c.get("shares", 0) or 0) for c in comments),
                "social_mentions": sum(1 for c in comments if c.get("source_type", "social") == "social"),
                "news_mentions": sum(1 for c in comments if c.get("source_type") == "news"),
                "social_reach": sum((c.get("reach_estimate", 0) or 0) for c in comments if c.get("source_type", "social") == "social"),
                "nonsocial_reach": sum((c.get("reach_estimate", 0) or 0) for c in comments if c.get("source_type") == "news"),
            }
        cur = _metrics(current)
        prev = _metrics(prev_only)
    else:
        # Un solo $facet calcula métricas del período actual y del previo en MongoDB.
        # Match extra por entities cuando candidate != "all" (entities es array;
        # {entities: <id>} matchea si el array contiene ese id).
        base_match_current = {"collected_at": {"$gte": cutoff_current}}
        base_match_previous = {"collected_at": {"$gte": cutoff_previous, "$lt": cutoff_current}}
        if candidate and candidate != "all":
            base_match_current["entities"] = candidate
            base_match_previous["entities"] = candidate

        group_metrics = {
            "_id": None,
            "total_mentions": {"$sum": 1},
            "positive_count": {"$sum": {"$cond": [{"$eq": ["$sentiment", "positive"]}, 1, 0]}},
            "negative_count": {"$sum": {"$cond": [{"$eq": ["$sentiment", "negative"]}, 1, 0]}},
            "total_reach": {"$sum": {"$ifNull": ["$reach_estimate", 0]}},
            "total_engagement": {"$sum": {"$ifNull": ["$engagement_score", 0]}},
            "reactions_count": {"$sum": {"$add": [
                {"$ifNull": ["$likes", 0]},
                {"$ifNull": ["$shares", 0]},
            ]}},
            "social_mentions": {"$sum": {"$cond": [{"$eq": ["$source_type", "news"]}, 0, 1]}},
            "news_mentions": {"$sum": {"$cond": [{"$eq": ["$source_type", "news"]}, 1, 0]}},
            "social_reach": {"$sum": {"$cond": [
                {"$eq": ["$source_type", "news"]}, 0, {"$ifNull": ["$reach_estimate", 0]},
            ]}},
            "nonsocial_reach": {"$sum": {"$cond": [
                {"$eq": ["$source_type", "news"]}, {"$ifNull": ["$reach_estimate", 0]}, 0,
            ]}},
        }

        pipeline = [
            {"$facet": {
                "current": [{"$match": base_match_current}, {"$group": group_metrics}],
                "previous": [{"$match": base_match_previous}, {"$group": group_metrics}],
            }}
        ]
        try:
            rows = await db["social_comments"].aggregate(pipeline).to_list(length=1)
            facet = rows[0] if rows else {"current": [], "previous": []}
            cur_rows = facet.get("current") or []
            prev_rows = facet.get("previous") or []
            cur = {**empty_metrics, **(cur_rows[0] if cur_rows else {})}
            prev = {**empty_metrics, **(prev_rows[0] if prev_rows else {})}
            # _id del $group viene en el dict — lo quitamos para no contaminar JSON
            cur.pop("_id", None); prev.pop("_id", None)
        except Exception:
            cur = dict(empty_metrics)
            prev = dict(empty_metrics)

    # Presence score (latest) — query separada, barata
    presence_score = 0
    try:
        if db is not None:
            if candidate != "all":
                doc = await db["presence_scores"].find_one(
                    {"candidate_id": candidate}, sort=[("date", -1)]
                )
                if doc:
                    presence_score = doc.get("score", 0)
            else:
                cursor = db["presence_scores"].aggregate([
                    {"$sort": {"date": -1}},
                    {"$group": {"_id": "$candidate_id", "score": {"$first": "$score"}}},
                    {"$group": {"_id": None, "avg": {"$avg": "$score"}}},
                ])
                result = await cursor.to_list(length=1)
                if result:
                    presence_score = round(result[0].get("avg", 0))
    except Exception:
        pass

    result = {
        **cur,
        "mentions_change_pct": _pct_change(cur["total_mentions"], prev["total_mentions"]),
        "reach_change_pct": _pct_change(cur["total_reach"], prev["total_reach"]),
        "positive_change_pct": _pct_change(cur["positive_count"], prev["positive_count"]),
        "negative_change_pct": _pct_change(cur["negative_count"], prev["negative_count"]),
        "presence_score": presence_score,
    }
    return JSONResponse(content=result)


@app.get("/api/social/presence-score")
async def social_presence_score(
    candidate: str = Query("all"),
    days: int = Query(30, ge=1, le=365),
):
    """Presence score history per candidate."""
    from db import get_db
    db = get_db()
    results = []

    if db is not None:
        try:
            query = {}
            if candidate != "all":
                query["candidate_id"] = candidate
            cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
            query["date"] = {"$gte": cutoff}

            cursor = db["presence_scores"].find(
                query, {"_id": 0}
            ).sort("date", -1).limit(500)
            results = await cursor.to_list(length=500)
        except Exception as e:
            logger.error(f"[API] presence-score error: {e}")

    return JSONResponse(content=results)


@app.get("/api/social/top-influencers")
async def social_top_influencers(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
    limit: int = Query(20, ge=1, le=1000),
    page: int = Query(1, ge=1, le=10000),
):
    """Top accounts mentioning candidates, ordered by follower count."""
    comments = await sm_get_comments_async(
        days=days, candidate=candidate, limit=50000,
    )

    author_stats: dict[str, dict] = {}
    for c in comments:
        author = (c.get("author") or "?").strip()
        if author.lower() in ("?", "desconocido", "unknown", ""):
            continue
        if author not in author_stats:
            author_stats[author] = {
                "author": author,
                "platform": c.get("platform", "unknown"),
                "mention_count": 0,
                "reach": 0,
                "follower_count": c.get("follower_count", 0) or 0,
            }
        author_stats[author]["mention_count"] += 1
        author_stats[author]["reach"] += c.get("reach_estimate", 0)
        fc = c.get("follower_count", 0) or 0
        if fc > author_stats[author]["follower_count"]:
            author_stats[author]["follower_count"] = fc

    sorted_influencers = sorted(
        author_stats.values(),
        key=lambda a: a["follower_count"],
        reverse=True,
    )

    start = (page - 1) * limit
    end = start + limit
    page_results = sorted_influencers[start:end]

    return JSONResponse(content={
        "influencers": page_results,
        "total": len(sorted_influencers),
        "page": page,
        "pages": (len(sorted_influencers) + limit - 1) // limit,
    })


@app.get("/api/social/influencer-scores")
async def social_influencer_scores(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
    limit: int = Query(20, ge=1, le=1000),
    page: int = Query(1, ge=1, le=10000),
    sort_by: str = Query("score"),
):
    """Top influencers ranked by composite Influencer Score (0-100)."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"influencers": [], "total": 0, "page": 1, "pages": 1})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    match_filter: dict = {"date": {"$gte": cutoff}}
    if candidate != "all":
        match_filter["candidate_id"] = candidate

    pipeline = [
        {"$match": match_filter},
        {"$sort": {"date": -1}},
        {"$group": {
            "_id": {"author": "$author", "candidate_id": "$candidate_id"},
            "score": {"$first": "$score"},
            "components": {"$first": "$components"},
            "mention_count": {"$sum": "$mention_count"},
            "total_engagement": {"$sum": "$total_engagement"},
            "total_reach": {"$sum": "$total_reach"},
            "follower_count": {"$max": "$follower_count"},
            "platforms": {"$first": "$platforms"},
            "primary_platform": {"$first": "$primary_platform"},
            "avg_sentiment": {"$avg": "$avg_sentiment"},
            "latest_date": {"$first": "$date"},
        }},
        {"$project": {
            "_id": 0,
            "author": "$_id.author",
            "candidate_id": "$_id.candidate_id",
            "score": 1, "components": 1, "mention_count": 1,
            "total_engagement": 1, "total_reach": 1, "follower_count": 1,
            "platforms": 1, "primary_platform": 1, "avg_sentiment": 1, "latest_date": 1,
        }},
    ]

    sort_field_map = {
        "score": "score", "engagement": "total_engagement",
        "reach": "total_reach", "mentions": "mention_count",
    }
    sort_key = sort_field_map.get(sort_by, "score")
    pipeline.append({"$sort": {sort_key: -1}})

    try:
        all_results = await db["influencer_scores"].aggregate(pipeline).to_list(length=5000)
    except Exception:
        all_results = []

    total = len(all_results)
    start = (page - 1) * limit
    page_results = all_results[start:start + limit]

    return JSONResponse(content={
        "influencers": page_results,
        "total": total,
        "page": page,
        "pages": max(1, (total + limit - 1) // limit),
    })


@app.get("/api/social/influencer-scores/{author}/history")
async def social_influencer_score_history(
    author: str,
    candidate: str = Query("all"),
    days: int = Query(30, ge=1, le=365),
):
    """Historical influencer score for a specific author."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"history": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    query: dict = {"author": author, "date": {"$gte": cutoff}}
    if candidate != "all":
        query["candidate_id"] = candidate

    try:
        cursor = db["influencer_scores"].find(query, {"_id": 0}).sort("date", 1)
        history = await cursor.to_list(length=days * 12)
    except Exception:
        history = []

    return JSONResponse(content={"history": history})


@app.get("/api/social/media-coverage")
async def social_media_coverage(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
):
    """Daily media coverage analysis per candidate (share of voice, sentiment, sources)."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"data": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        cursor = db["media_analysis"].find(
            {"date": {"$gte": cutoff}}, {"_id": 0}
        ).sort("date", -1)
        data = await cursor.to_list(length=days)
    except Exception:
        data = []

    # If filtering by candidate, trim each doc
    if candidate != "all" and data:
        for doc in data:
            cands = doc.get("candidates", {})
            if candidate in cands:
                doc["candidates"] = {candidate: cands[candidate]}
            else:
                doc["candidates"] = {}
            corrs = doc.get("agenda_correlations", [])
            doc["agenda_correlations"] = [c for c in corrs if c.get("candidate_id") == candidate]

    return JSONResponse(content={"data": data})


@app.get("/api/social/agenda-setting")
async def social_agenda_setting(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
):
    """Agenda-setting analysis: who drives the conversation — media or social?"""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"correlations": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        cursor = db["media_analysis"].find(
            {"date": {"$gte": cutoff}}, {"_id": 0, "agenda_correlations": 1, "date": 1}
        ).sort("date", -1)
        docs = await cursor.to_list(length=days)
    except Exception:
        docs = []

    correlations = []
    for doc in docs:
        for corr in doc.get("agenda_correlations", []):
            if candidate == "all" or corr.get("candidate_id") == candidate:
                corr["date"] = doc.get("date")
                correlations.append(corr)

    return JSONResponse(content={"correlations": correlations})


# ---- Candidate Engagement (official account content) ----


@app.get("/api/social/candidate-engagement")
async def social_candidate_engagement(
    candidate: str = Query("all"),
    platform: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
):
    """Daily engagement aggregates for candidate official accounts."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"data": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    query: dict = {"date": {"$gte": cutoff}}
    if candidate != "all":
        query["candidate_id"] = candidate
    if platform != "all":
        query["platform"] = platform

    try:
        cursor = db["candidate_engagement_daily"].find(query, {"_id": 0}).sort("date", -1)
        data = await cursor.to_list(length=days * 12 * 7)
    except Exception:
        data = []

    return JSONResponse(content={"data": data})


@app.get("/api/social/candidate-engagement/comparison")
async def social_candidate_engagement_comparison(
    days: int = Query(7, ge=1, le=365),
    metric: str = Query("total_likes"),
):
    """Cross-candidate engagement comparison aggregated over date range."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"candidates": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    valid_metric = metric if metric in (
        "total_likes", "total_shares", "total_views", "avg_engagement_rate", "total_comments"
    ) else "total_likes"

    pipeline = [
        {"$match": {"date": {"$gte": cutoff}}},
        {"$group": {
            "_id": "$candidate_id",
            "total_likes": {"$sum": "$total_likes"},
            "total_shares": {"$sum": "$total_shares"},
            "total_comments": {"$sum": "$total_comments"},
            "total_views": {"$sum": "$total_views"},
            "avg_engagement_rate": {"$avg": "$avg_engagement_rate"},
            "total_posts": {"$sum": "$post_count"},
        }},
        {"$sort": {valid_metric: -1}},
    ]
    try:
        results = await db["candidate_engagement_daily"].aggregate(pipeline).to_list(length=20)
    except Exception:
        results = []

    candidates = []
    for r in results:
        r["candidate_id"] = r.pop("_id")
        r["avg_engagement_rate"] = round(r.get("avg_engagement_rate", 0), 2)
        candidates.append(r)

    return JSONResponse(content={"candidates": candidates})


@app.get("/api/social/candidate-engagement/posts")
async def social_candidate_engagement_posts(
    candidate: str = Query(...),
    platform: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
    limit: int = Query(20, ge=1, le=1000),
    sort_by: str = Query("engagement"),
):
    """Individual posts from a candidate's official accounts."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"posts": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    query: dict = {"candidate_id": candidate, "date": {"$gte": cutoff}}
    if platform != "all":
        query["platform"] = platform

    sort_map = {
        "engagement": [("metrics.likes", -1)],
        "likes": [("metrics.likes", -1)],
        "views": [("metrics.views", -1)],
        "recent": [("published_at", -1)],
    }
    sort_spec = sort_map.get(sort_by, [("metrics.likes", -1)])

    try:
        cursor = db["candidate_engagement"].find(query, {"_id": 0}).sort(sort_spec).limit(limit)
        posts = await cursor.to_list(length=limit)
    except Exception:
        posts = []

    return JSONResponse(content={"posts": posts})


@app.get("/api/social/candidate-engagement/status")
async def social_engagement_status():
    """Status of the engagement collection worker."""
    from workers.engagement_collector import get_engagement_status
    return JSONResponse(content=get_engagement_status())


# ---- YouTube Interview Analysis ----


@app.get("/api/social/interviews")
async def social_interviews(
    candidate: str = Query("all"),
    days: int = Query(180, ge=1, le=365),
    limit: int = Query(50, ge=1, le=1000),
    sort: str = Query("recent"),
    search: str = Query(""),
    tone: str = Query(""),
    min_views: int = Query(0),
):
    """List analyzed interviews with filtering, search, and sorting.

    Params:
        candidate: candidate_id or "all"
        days: lookback window (default 180 = 6 months)
        limit: max results
        sort: "recent" (by analyzed_at), "views" (by views), "relevance" (by positions count)
        search: text search in video_title, channel
        tone: filter by tone (agresivo, conciliador, técnico, populista, defensivo)
        min_views: minimum view count filter
    """
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"interviews": [], "total": 0})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    query: dict = {"analyzed_at": {"$gte": cutoff}}
    if candidate != "all":
        # Support comma-separated candidate list
        cids = [c.strip() for c in candidate.split(",") if c.strip()]
        if len(cids) == 1:
            query["candidate_id"] = cids[0]
        elif len(cids) > 1:
            query["candidate_id"] = {"$in": cids}
    if search:
        query["$or"] = [
            {"video_title": {"$regex": search, "$options": "i"}},
            {"channel": {"$regex": search, "$options": "i"}},
        ]
    if tone:
        query["tone"] = tone
    if min_views > 0:
        query["views"] = {"$gte": min_views}

    # Sorting
    sort_field = {
        "recent": [("analyzed_at", -1)],
        "views": [("views", -1)],
        "published": [("published_at", -1)],
        "relevance": [("views", -1)],  # fallback, re-sort in Python below
    }.get(sort, [("analyzed_at", -1)])

    try:
        # Get total count for pagination info
        total = await db["interview_analyses"].count_documents(query)
        cursor = db["interview_analyses"].find(query, {"_id": 0}).sort(sort_field).limit(limit)
        interviews = await cursor.to_list(length=limit)

        # Re-sort by "relevance" = positions + promises + attacks count
        if sort == "relevance":
            interviews.sort(
                key=lambda iv: (
                    len(iv.get("positions", []))
                    + len(iv.get("promises", []))
                    + len(iv.get("opponent_attacks", []))
                ),
                reverse=True,
            )
    except Exception:
        interviews = []
        total = 0

    return JSONResponse(content={"interviews": interviews, "total": total})


@app.get("/api/social/candidate-positions")
async def social_candidate_positions(
    candidate: str = Query(...),
):
    """Consolidated positions for a candidate (or all) across all analyzed interviews."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"positions": []})

    query: dict = {}
    if candidate != "all":
        cids = [c.strip() for c in candidate.split(",") if c.strip()]
        if len(cids) == 1:
            query["candidate_id"] = cids[0]
        elif len(cids) > 1:
            query["candidate_id"] = {"$in": cids}

    try:
        cursor = db["candidate_positions"].find(
            query, {"_id": 0}
        ).sort("updated_at", -1)
        positions = await cursor.to_list(length=200)
    except Exception:
        positions = []

    return JSONResponse(content={"positions": positions})


@app.get("/api/social/candidate-positions/compare")
async def social_candidate_positions_compare(
    topic: str = Query(...),
    candidates: str = Query(""),
):
    """Compare positions of multiple candidates on a specific topic."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"topic": topic, "candidates": {}})

    query: dict = {"topic": {"$regex": topic, "$options": "i"}}
    if candidates:
        cid_list = [c.strip() for c in candidates.split(",") if c.strip()]
        if cid_list:
            query["candidate_id"] = {"$in": cid_list}

    try:
        cursor = db["candidate_positions"].find(query, {"_id": 0})
        docs = await cursor.to_list(length=50)
    except Exception:
        docs = []

    result: dict = {}
    for doc in docs:
        result[doc["candidate_id"]] = {
            "current_stance": doc.get("current_stance", ""),
            "history_count": len(doc.get("history", [])),
            "updated_at": doc.get("updated_at", ""),
        }

    return JSONResponse(content={"topic": topic, "candidates": result})


@app.post("/api/social/interviews/analyze")
async def social_interviews_analyze(request: Request):
    """Trigger manual interview analysis for a candidate."""
    from features.youtube_interviews import InterviewAnalyzer
    from handlers.social_media_handler import CANDIDATE_IDS

    body = await request.json()
    candidate_id = body.get("candidate_id", "")

    if not candidate_id or candidate_id not in CANDIDATE_IDS:
        return JSONResponse(
            status_code=400,
            content={"error": f"Invalid candidate_id. Valid: {CANDIDATE_IDS}"},
        )

    # Get candidate name from POLITICAL_ENTITIES
    from handlers.social_media_handler import POLITICAL_ENTITIES
    entity = POLITICAL_ENTITIES.get(candidate_id, {})
    candidate_name = entity.get("label", candidate_id)

    analyzer = InterviewAnalyzer()

    async def _run():
        try:
            results = await analyzer.run_full_pipeline(
                candidate_id, candidate_name, max_interviews=10, days=180
            )
            return len(results)
        except Exception as e:
            logger.error(f"[Interviews] Pipeline error: {e}")
            return 0

    # Run in background
    asyncio.create_task(_run())

    return JSONResponse(content={"status": "queued", "candidate_id": candidate_id})


@app.get("/api/social/interviews/scanner-status")
async def social_interviews_scanner_status():
    """Status of the automatic interview scanner worker + raw collection counts."""
    from workers.interview_scanner import get_interview_scanner_status
    from features.raw_interview_backfill import get_raw_counts

    status = get_interview_scanner_status()
    try:
        status["raw"] = await get_raw_counts()
    except Exception as e:
        logger.warning(f"[Interviews] raw counts unavailable: {e}")
        status["raw"] = {}
    return JSONResponse(content=status)


@app.post("/api/social/interviews/backfill-raw")
async def social_interviews_backfill_raw(request: Request):
    """
    Trigger backfill from `interviews_youtube_raw` into `interview_analyses`.

    Body (all optional):
        candidate_id: limit to a single candidate (default: all)
        limit: cap number of videos processed this run (default: no limit)
    """
    from features.raw_interview_backfill import backfill_from_raw, get_backfill_status

    state = get_backfill_status()
    if state.get("running"):
        return JSONResponse(
            status_code=409,
            content={"status": "already_running", "state": state},
        )

    try:
        body = await request.json()
    except Exception:
        body = {}

    candidate_id = body.get("candidate_id") or None
    raw_limit = body.get("limit")
    try:
        limit = int(raw_limit) if raw_limit is not None else None
    except (TypeError, ValueError):
        limit = None

    if candidate_id:
        from handlers.social_media_handler import CANDIDATE_IDS

        if candidate_id not in CANDIDATE_IDS:
            return JSONResponse(
                status_code=400,
                content={"error": f"Invalid candidate_id. Valid: {CANDIDATE_IDS}"},
            )

    asyncio.create_task(backfill_from_raw(candidate_id=candidate_id, limit=limit))

    return JSONResponse(
        content={
            "status": "queued",
            "candidate_id": candidate_id or "all",
            "limit": limit,
        }
    )


@app.get("/api/social/interviews/backfill-raw/status")
async def social_interviews_backfill_raw_status():
    """Progress of the raw-interviews backfill job."""
    from features.raw_interview_backfill import get_backfill_status, get_raw_counts

    state = get_backfill_status()
    try:
        state["raw"] = await get_raw_counts()
    except Exception:
        state["raw"] = {}
    return JSONResponse(content=state)


# ---- Candidate Profile Analyzer (cross-interviews per candidate) ----

# Tasks en vuelo, mismo patrón que `_active_chat_jobs`. El cliente puede
# polleear el endpoint de status mientras corre.
_active_candidate_profile_tasks: set[asyncio.Task] = set()


class CandidateProfileRequest(BaseModel):
    candidate_id: str
    candidate_label: str | None = None


@app.post("/api/social/interviews/candidate-analysis")
async def social_interviews_candidate_analysis(req: CandidateProfileRequest):
    """Lanza la generación del perfil agregado de un candidato.

    El job corre en background; el cliente debe poll-ear
    GET /api/social/interviews/candidate-analysis/{candidate_id} para ver el
    resultado (200 con perfil cuando done; 202 con `running` mientras corre).
    """
    from features.candidate_profile_analyzer import analyze_candidate, get_in_flight

    cur = get_in_flight(req.candidate_id)
    if cur and cur.get("running"):
        return JSONResponse(content={"status": "already_running", **cur}, status_code=202)

    async def runner():
        try:
            await analyze_candidate(req.candidate_id, req.candidate_label)
        except Exception as e:  # pragma: no cover — logged inside
            logger.error(f"[CandidateProfile] background task falló: {e}")

    task = asyncio.create_task(runner(), name=f"candidate_profile:{req.candidate_id}")
    _active_candidate_profile_tasks.add(task)
    task.add_done_callback(_active_candidate_profile_tasks.discard)

    return JSONResponse(
        content={"status": "queued", "candidate_id": req.candidate_id},
        status_code=202,
    )


@app.get("/api/social/interviews/candidate-analysis/{candidate_id}")
async def social_interviews_candidate_analysis_get(candidate_id: str):
    """Devuelve el perfil cacheado del candidato + estado del job in-flight."""
    from features.candidate_profile_analyzer import get_candidate_profile, get_in_flight

    profile = await get_candidate_profile(candidate_id)
    in_flight = get_in_flight(candidate_id)
    payload = {"profile": profile, "in_flight": in_flight}
    return JSONResponse(content=payload)


# ---- Electoral Nowcasting (Daily Prediction) ----


@app.get("/api/prediction/electoral")
async def prediction_electoral(
    days: int = Query(30, ge=1, le=365),
):
    """Latest electoral nowcast prediction + history."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"latest": None, "history": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        cursor = db["nowcast_predictions"].find(
            {"date": {"$gte": cutoff}}, {"_id": 0}
        ).sort("date", -1)
        history = await cursor.to_list(length=days)
    except Exception:
        history = []

    latest = history[0] if history else None
    return JSONResponse(content={"latest": latest, "history": history})


@app.post("/api/prediction/polls")
async def prediction_polls_input(request: Request):
    """Input polling data manually."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(status_code=503, content={"error": "No database connection"})

    body = await request.json()
    source = body.get("source", "manual")
    date = body.get("date", datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    candidates = body.get("candidates", [])

    if not candidates:
        return JSONResponse(status_code=400, content={"error": "Missing candidates data"})

    doc = {
        "source": source,
        "date": date,
        "candidates": candidates,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    try:
        await db["polling_data"].insert_one(doc)
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

    return JSONResponse(content={"status": "ok", "date": date, "source": source})


@app.get("/api/prediction/polls")
async def prediction_polls_history(
    days: int = Query(90, ge=1, le=365),
):
    """Historical polling data."""
    from db import get_db as _get_db
    db = _get_db()
    if db is None:
        return JSONResponse(content={"polls": []})

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    try:
        cursor = db["polling_data"].find(
            {"date": {"$gte": cutoff}}, {"_id": 0}
        ).sort("date", -1)
        polls = await cursor.to_list(length=100)
    except Exception:
        polls = []

    return JSONResponse(content={"polls": polls})


@app.get("/api/prediction/model-info")
async def prediction_model_info():
    """Information about the current nowcasting model."""
    from db import get_db as _get_db
    db = _get_db()

    info = {
        "model_version": "heuristic_v1",
        "training_samples": 0,
        "feature_importance": {},
        "last_retrain": None,
    }

    if db is not None:
        try:
            count = await db["polling_data"].count_documents({})
            info["training_samples"] = count
            if count >= 30:
                info["model_version"] = "gbm_v1"
            elif count >= 10:
                info["model_version"] = "ridge_v1"
        except Exception:
            pass

    return JSONResponse(content=info)


@app.get("/api/social/top-mentions")
async def social_top_mentions(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
    limit: int = Query(20, ge=1, le=1000),
    sort_by: str = Query("engagement_score"),
):
    """Top mentions sorted by engagement or reach."""
    comments = await sm_get_comments_async(
        days=days, candidate=candidate, limit=50000,
    )

    valid_sort = sort_by if sort_by in ("engagement_score", "reach_estimate", "views", "likes") else "engagement_score"
    sorted_comments = sorted(
        comments,
        key=lambda c: c.get(valid_sort, 0),
        reverse=True,
    )

    return JSONResponse(content=sorted_comments[:limit])


@app.get("/api/social/wordcloud")
async def social_wordcloud(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
    limit: int = Query(100, ge=1, le=1000),
):
    """Word frequencies for word cloud visualization."""
    comments = await sm_get_comments_async(
        days=days, candidate=candidate, limit=50000,
    )
    words = extract_word_frequencies(comments, limit=limit)
    return JSONResponse(content=words)


@app.get("/api/social/hashtags")
async def social_hashtags(
    candidate: str = Query("all"),
    days: int = Query(7, ge=1, le=365),
    limit: int = Query(30, ge=1, le=1000),
):
    """Trending hashtags extracted from mentions."""
    comments = await sm_get_comments_async(
        days=days, candidate=candidate, limit=50000,
    )
    hashtags = extract_hashtag_frequencies(comments, limit=limit)
    return JSONResponse(content=hashtags)


@app.get("/api/social/status")
async def social_status():
    """Data collection status: last run and next scheduled."""
    from config import SOCIAL_MEDIA_POLL_INTERVAL
    from storage.social_media_storage import get_settings as _sm_settings
    settings = _sm_settings()
    interval = settings.get("poll_interval_seconds", SOCIAL_MEDIA_POLL_INTERVAL)
    # Get last collection timestamp from recent items
    last_at = None
    if recent_social_items:
        last_item = recent_social_items[-1] if recent_social_items else None
        if last_item:
            last_at = last_item.get("collected_at") or last_item.get("timestamp")
    return JSONResponse(content={
        "last_collection_at": last_at,
        "poll_interval_seconds": interval,
    })


@app.get("/api/social/pending")
async def social_pending():
    """Lista respuestas pendientes de aprobacion."""
    pending = await get_pending_responses_async()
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

    return StreamingSSE(event_generator())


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
async def social_audit(days: int = Query(7, ge=1, le=365)):
    """Audit log de respuestas aprobadas y rechazadas."""
    audit = await get_response_audit_async(days=days)
    return JSONResponse(content=audit)


@app.get("/api/social/settings")
async def social_settings_get():
    """Obtiene la configuracion de redes sociales."""
    return JSONResponse(content=sm_get_settings())


# ---- Intelligence API (Advanced Analytics) ----

@app.get("/api/intelligence/narratives")
async def intelligence_narratives(
    hours: int = Query(24),
    n_topics: int = Query(10),
    candidate: str = Query(""),
):
    """Extrae narrativas/temas de los comentarios recientes usando NLP clustering."""
    from core.narratives import extract_narratives
    comments = await sm_get_comments_async(hours=hours, candidate=candidate, limit=10000)
    texts = [c.get("text", "") for c in comments if c.get("text")]
    timestamps = [c.get("timestamp", "") for c in comments if c.get("text")]
    result = extract_narratives(texts, timestamps, n_topics=n_topics)
    return JSONResponse(content=result)


@app.get("/api/intelligence/stance")
async def intelligence_stance(
    hours: int = Query(24),
    candidate: str = Query(""),
    limit: int = Query(50, ge=1, le=1000),
):
    """Analiza postura sobre temas politicos de los comentarios recientes."""
    from core.stance import detect_stance_batch, aggregate_stances, get_narrative_distribution
    comments = await sm_get_comments_async(hours=hours, candidate=candidate)
    texts = [c.get("text", "") for c in comments if c.get("text")][:limit]
    stances = await detect_stance_batch(texts, max_concurrent=3)
    aggregated = aggregate_stances(stances)
    narrative_dist = get_narrative_distribution(stances)
    return JSONResponse(content={
        "topic_stances": aggregated,
        "narrative_distribution": narrative_dist,
        "total_analyzed": len(texts),
    })


@app.get("/api/intelligence/sov")
async def intelligence_share_of_voice(hours: int = Query(24)):
    """Calcula Share of Voice (participacion de voz) por candidato."""
    from handlers.social_media_handler import CANDIDATE_IDS, POLITICAL_ENTITIES
    comments = await sm_get_comments_async(hours=hours)
    total = len(comments)
    candidate_counts: dict[str, dict] = {}
    for cid in CANDIDATE_IDS:
        entity = POLITICAL_ENTITIES.get(cid, {})
        label = entity.get("label", cid)
        matching = [c for c in comments if cid in c.get("entities", [])]
        count = len(matching)
        if count == 0:
            continue
        sentiments = [c.get("sentiment", "neutral") for c in matching]
        pos = sentiments.count("positive")
        neg = sentiments.count("negative")
        engagement = sum(c.get("engagement_score", 0) or 0 for c in matching)
        candidate_counts[cid] = {
            "candidate_id": cid,
            "candidate_name": label,
            "mention_count": count,
            "share_of_voice_pct": round(count / max(total, 1) * 100, 1),
            "positive_pct": round(pos / max(count, 1) * 100, 1),
            "negative_pct": round(neg / max(count, 1) * 100, 1),
            "engagement_total": engagement,
            "avg_engagement": round(engagement / max(count, 1), 1),
        }
    sorted_candidates = sorted(candidate_counts.values(), key=lambda x: x["mention_count"], reverse=True)
    return JSONResponse(content={
        "period_hours": hours,
        "total_mentions": total,
        "candidates": sorted_candidates,
    })


@app.get("/api/intelligence/manipulation")
async def intelligence_manipulation(hours: int = Query(24)):
    """Detecta comportamiento coordinado inautentico, bots, y astroturfing."""
    from core.manipulation_detector import run_full_analysis
    comments = await sm_get_comments_async(hours=hours)
    result = run_full_analysis(comments)
    return JSONResponse(content=result)


@app.get("/api/intelligence/influence")
async def intelligence_influence_network(hours: int = Query(24), top_n: int = Query(30)):
    """Construye grafo de influencia y retorna nodos, edges, y comunidades."""
    from core.influence_network import build_interaction_graph, get_top_influencers, detect_echo_chambers, get_bridge_accounts
    comments = await sm_get_comments_async(hours=hours)
    graph = build_interaction_graph(comments)
    influencers = get_top_influencers(graph, top_n=top_n)
    echo_chambers = detect_echo_chambers(graph)
    bridges = get_bridge_accounts(graph)
    return JSONResponse(content={
        "graph": {"nodes": graph["nodes"][:200], "edges": graph["edges"][:500]},
        "stats": graph["stats"],
        "top_influencers": influencers,
        "echo_chambers": echo_chambers,
        "bridge_accounts": bridges,
    })


@app.get("/api/intelligence/credibility")
async def intelligence_credibility(hours: int = Query(24)):
    """Evalua credibilidad de fuentes en los comentarios recientes."""
    from core.credibility import score_source_credibility, compute_content_credibility
    comments = await sm_get_comments_async(hours=hours)
    source_scores: dict[str, dict] = {}
    low_credibility = []
    for c in comments:
        url = c.get("url", "")
        if not url:
            continue
        from core.credibility import _extract_domain
        domain = _extract_domain(url)
        if domain not in source_scores:
            source_scores[domain] = score_source_credibility(url)
            source_scores[domain]["mention_count"] = 0
        source_scores[domain]["mention_count"] += 1
        if source_scores[domain]["score"] < 0.4:
            low_credibility.append({
                "text": c.get("text", "")[:200],
                "url": url,
                "source": domain,
                "credibility_score": source_scores[domain]["score"],
            })
    sorted_sources = sorted(source_scores.values(), key=lambda x: x.get("mention_count", 0), reverse=True)
    return JSONResponse(content={
        "sources": sorted_sources[:50],
        "low_credibility_content": low_credibility[:20],
        "total_sources": len(source_scores),
    })


@app.post("/api/intelligence/report")
async def intelligence_generate_report(hours: int = Query(24)):
    """Genera un reporte de inteligencia politica (HTML + PDF si disponible)."""
    from features.report_generator import generate_daily_report
    result = await generate_daily_report(hours=hours)
    return JSONResponse(content={
        "html_path": result.get("html_path"),
        "pdf_path": result.get("pdf_path"),
        "data": {
            "executive_summary": result.get("data", {}).get("executive_summary", ""),
            "metrics": result.get("data", {}).get("metrics", []),
            "period": result.get("data", {}).get("period", ""),
        },
    })


@app.get("/api/intelligence/report/download/{filename}")
async def intelligence_download_report(filename: str):
    """Descarga un reporte generado (PDF o HTML)."""
    from fastapi.responses import FileResponse
    from features.report_generator import REPORTS_DIR
    filepath = REPORTS_DIR / filename
    if not filepath.exists():
        return JSONResponse(content={"error": "Reporte no encontrado"}, status_code=404)
    media_type = "application/pdf" if filename.endswith(".pdf") else "text/html"
    return FileResponse(str(filepath), media_type=media_type, filename=filename)


@app.get("/api/intelligence/emotions")
async def intelligence_emotions(hours: int = Query(24), candidate: str = Query("")):
    """Distribucion de emociones, hate speech, ironia, y perfiles VAD."""
    comments = await sm_get_comments_async(hours=hours, candidate=candidate)
    from collections import Counter
    emotion_dist = Counter()
    hate_count = 0
    ironic_count = 0
    voter_profiles = Counter()
    vad_sums = {"valence": 0.0, "arousal": 0.0, "dominance": 0.0}
    total = 0
    for c in comments:
        emo = c.get("emotion", "others")
        emotion_dist[emo] += 1
        if c.get("is_hate_speech"):
            hate_count += 1
        if c.get("is_ironic"):
            ironic_count += 1
        vp = c.get("voter_profile", "mixto")
        voter_profiles[vp] += 1
        vad = c.get("vad", {})
        for k in vad_sums:
            vad_sums[k] += vad.get(k, 0)
        total += 1
    avg_vad = {k: round(v / max(total, 1), 3) for k, v in vad_sums.items()}
    return JSONResponse(content={
        "total_analyzed": total,
        "emotion_distribution": dict(emotion_dist),
        "hate_speech_count": hate_count,
        "hate_speech_pct": round(hate_count / max(total, 1) * 100, 1),
        "ironic_count": ironic_count,
        "ironic_pct": round(ironic_count / max(total, 1) * 100, 1),
        "voter_profiles": dict(voter_profiles),
        "avg_vad": avg_vad,
    })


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

    return StreamingSSE(event_generator())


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
    limit: int = Query(100, ge=1, le=1000),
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
async def scheduler_history(limit: int = Query(10, ge=1, le=1000)):
    """Historial de ejecuciones del scheduler."""
    return JSONResponse(content=get_scheduler_history(limit=limit))


# ---- Monitor Proactivo API ----

@app.get("/api/monitor/status")
async def monitor_status():
    """Estado del pipeline de monitoreo proactivo."""
    return JSONResponse(content=get_monitor_status())


@app.get("/api/monitor/items")
async def monitor_items(limit: int = Query(50, ge=1, le=1000)):
    """Items recolectados por el monitor. Lee de Mongo si hay conexion, JSON fallback."""
    from storage.monitor_store import get_recent_items as _mongo_get_items
    from db import get_db as _gdb
    if _gdb() is not None:
        try:
            return JSONResponse(content=await _mongo_get_items(limit=limit))
        except Exception as e:
            logger.warning(f"[Monitor] Mongo read fallo, fallback JSON: {e}")
    return JSONResponse(content=get_monitor_items(limit=limit))


@app.get("/api/monitor/alerts/recent")
async def monitor_alerts_recent(limit: int = Query(10, ge=1, le=1000)):
    """Alertas recientes del monitor (REST, no SSE)."""
    return JSONResponse(content=await get_monitor_alerts_async(limit=limit))


@app.post("/api/monitor/_debug_inject_item")
async def _debug_inject_item():
    """TEST ONLY: inyecta un item sintetico via workers.monitor._save_item_async
    y verifica que el push SSE llegue a los subscribers. No es thread-safe; usarlo
    solo para testing local."""
    import hashlib, time, uuid, threading
    from workers.monitor import _save_item_async
    from event_bus import monitor_item_subscribers

    result = {"main_loop": {}, "thread_loop": {}}

    # --- Test 1: inyeccion desde main loop ---
    h1 = hashlib.md5(f"main-{time.time()}".encode()).hexdigest()[:16]
    item1 = {
        "id": uuid.uuid4().hex[:12], "title": f"DEBUG_MAIN_{int(time.time())}",
        "url": f"http://debug/{h1}", "source": "debug", "text": "main loop inject",
        "content_hash": h1, "collected_at": "2026-04-16T19:00:00+00:00",
        "analyzed": False,
    }
    ok1 = await _save_item_async(item1)
    result["main_loop"] = {"saved": ok1, "hash": h1, "subs_count": len(monitor_item_subscribers)}

    # --- Test 2: inyeccion desde un thread con su propio loop ---
    h2 = hashlib.md5(f"thread-{time.time()}".encode()).hexdigest()[:16]
    item2 = {
        "id": uuid.uuid4().hex[:12], "title": f"DEBUG_THREAD_{int(time.time())}",
        "url": f"http://debug/{h2}", "source": "debug", "text": "thread loop inject",
        "content_hash": h2, "collected_at": "2026-04-16T19:00:00+00:00",
        "analyzed": False,
    }

    def _thread_inject():
        import asyncio as _a
        loop = _a.new_event_loop()
        _a.set_event_loop(loop)
        async def _run():
            from db import connect_db as _cdb
            await _cdb()
            return await _save_item_async(item2)
        try:
            ok = loop.run_until_complete(_run())
            result["thread_loop"] = {"saved": ok, "hash": h2, "subs_count": len(monitor_item_subscribers)}
        finally:
            loop.close()

    t = threading.Thread(target=_thread_inject)
    t.start()
    t.join(timeout=10)

    from event_bus import get_main_loop
    result["main_loop_registered"] = get_main_loop() is not None
    return JSONResponse(content=result)


@app.get("/api/monitor/items/stream")
async def monitor_items_stream():
    """SSE stream de items del monitor proactivo (live feed)."""
    from event_bus import monitor_item_subscribers
    from storage.monitor_store import get_recent_items as _mongo_get_items
    from db import get_db as _gdb

    queue = asyncio.Queue(maxsize=200)
    monitor_item_subscribers.append(queue)

    async def event_generator():
        try:
            # Snapshot inicial (ultimos 30 items)
            try:
                if _gdb() is not None:
                    initial = await _mongo_get_items(limit=30)
                else:
                    initial = get_monitor_items(limit=30)
                for it in reversed(initial):
                    yield {"event": "item", "data": json.dumps(it, default=str, ensure_ascii=False)}
            except Exception as e:
                logger.warning(f"[MonitorStream] snapshot inicial fallo: {e}")

            # Stream live
            while True:
                item = await queue.get()
                yield {"event": "item", "data": json.dumps(item, default=str, ensure_ascii=False)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in monitor_item_subscribers:
                monitor_item_subscribers.remove(queue)

    return StreamingSSE(event_generator())


@app.get("/api/monitor/alerts")
async def monitor_alerts_stream():
    """SSE stream de alertas del monitor proactivo."""
    queue = asyncio.Queue(maxsize=50)
    monitor_alert_subscribers.append(queue)

    async def event_generator():
        try:
            # Backfill reciente desde Mongo (antes leía un JSON inexistente)
            try:
                recent = await get_monitor_alerts_async(limit=20)
            except Exception:
                recent = get_monitor_alerts(limit=10)
            for alert in reversed(recent):
                yield {"event": "alert", "data": json.dumps(alert, default=str, ensure_ascii=False)}
            # Stream nuevas
            while True:
                alert = await queue.get()
                yield {"event": "alert", "data": json.dumps(alert, default=str, ensure_ascii=False)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in monitor_alert_subscribers:
                monitor_alert_subscribers.remove(queue)

    return StreamingSSE(event_generator())


# ---- Legal API ----

@app.get("/api/legal/stats")
async def legal_stats_endpoint():
    return JSONResponse(await get_legal_stats_async())


@app.get("/api/legal/alerts")
async def legal_alerts_endpoint(
    limit: int = Query(50, ge=1, le=1000), severity: str | None = Query(None),
):
    return JSONResponse(await legal_get_alerts_async(limit=limit, severity=severity))


@app.get("/api/legal/norms")
async def legal_norms_endpoint(
    limit: int = Query(50, ge=1, le=1000), status: str | None = Query(None),
):
    return JSONResponse(await legal_get_norms_async(limit=limit, status=status))


@app.post("/api/legal/norms/sync-official")
async def legal_sync_official_norms_endpoint(
    year_from: int = Query(2024, ge=1900, le=2100),
    limit: int = Query(50, ge=1, le=500),
    ingest_rag: bool = Query(True),
):
    """Descubre normas OFICIALES nuevas desde SUIN-Juriscol (MinJusticia), las
    clasifica por especialidad jurídica, las guarda VERIFICADAS y las ingiere al
    RAG local para que los agentes jurídicos las consulten."""
    from handlers.legal_norm_radar import sync_official_norms
    result = await sync_official_norms(year_from=year_from, limit=limit, ingest_rag=ingest_rag)
    return JSONResponse(result)


@app.get("/api/legal/risks")
async def legal_risks_endpoint(
    limit: int = Query(50, ge=1, le=1000), status: str | None = Query(None),
):
    return JSONResponse(await legal_get_risks_async(limit=limit, status=status))


@app.get("/api/legal/communications")
async def legal_communications_endpoint(
    limit: int = Query(50, ge=1, le=1000), status: str | None = Query(None),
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
    limit: int = Query(50, ge=1, le=1000),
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

    return StreamingSSE(event_generator())


# ---- Fiscal API ----

@app.get("/api/fiscal/stats")
async def fiscal_stats_endpoint(hours: int = Query(24)):
    return JSONResponse(await fiscal_get_stats_async(hours=hours))


@app.get("/api/fiscal/contracts")
async def fiscal_contracts_endpoint(
    days: int = Query(7, ge=1, le=365),
    entity: str | None = Query(None),
    contractor_nit: str | None = Query(None),
    min_value: float | None = Query(None),
    limit: int = Query(50, ge=1, le=1000),
):
    return JSONResponse(await fiscal_get_contracts_async(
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

    return StreamingSSE(event_generator())


@app.get("/api/fiscal/alerts")
async def fiscal_alerts_endpoint(
    days: int = Query(7, ge=1, le=365),
    severity: str | None = Query(None),
    limit: int = Query(50, ge=1, le=1000),
):
    return JSONResponse(await fiscal_get_alerts_async(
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

    return StreamingSSE(event_generator())


@app.get("/api/fiscal/contractor/{nit}")
async def fiscal_contractor_endpoint(nit: str):
    profile = fiscal_get_contractor(nit)
    if not profile:
        return JSONResponse({"error": "Contratista no encontrado"}, status_code=404)
    return JSONResponse(profile)


@app.get("/api/fiscal/entities")
async def fiscal_entities_endpoint(
    q: str | None = Query(None, description="Búsqueda case-insensitive parcial"),
    days: int = Query(90, ge=1, le=730),
    limit: int = Query(100, ge=1, le=1000),
):
    """
    Lista de entidades únicas en los últimos `days` con # de contratos y valor
    total. Útil para buscador exhaustivo en frontend (no solo top 10).
    Dedup por id de contrato antes de agrupar.
    """
    from db import get_db
    db = get_db()
    if db is None:
        return JSONResponse({"entities": []})

    try:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        match: dict = {"collected_at": {"$gte": cutoff}}
        if q:
            # Prefijo case-insensitive (anchor a inicio para usar índice).
            import re as _re
            match["nombre_entidad"] = {"$regex": f"^{_re.escape(q)}", "$options": "i"}

        pipeline = [
            {"$match": match},
            {"$sort": {"collected_at": -1}},
            {"$group": {
                "_id": "$id",
                "nombre_entidad": {"$first": "$nombre_entidad"},
                "valor": {"$first": {"$toDouble": {"$ifNull": ["$valor_del_contrato", 0]}}},
            }},
            {"$match": {"nombre_entidad": {"$nin": [None, ""]}}},
            {"$group": {
                "_id": "$nombre_entidad",
                "count": {"$sum": 1},
                "total_value": {"$sum": "$valor"},
            }},
            {"$sort": {"count": -1}},
            {"$limit": limit},
            {"$project": {"_id": 0, "name": "$_id", "count": 1, "total_value": 1}},
        ]
        results = await db["fiscal_contracts"].aggregate(
            pipeline, allowDiskUse=True
        ).to_list(length=limit)
        return JSONResponse({"entities": results, "count": len(results)})
    except Exception as e:
        return JSONResponse({"error": str(e), "entities": []}, status_code=500)


@app.get("/api/fiscal/alerts/{alert_id}/contracts")
async def fiscal_alert_contracts_endpoint(alert_id: str):
    """
    Devuelve la alerta + los contratos asociados (resueltos por id).
    """
    from db import get_db
    db = get_db()
    if db is None:
        return JSONResponse({"error": "no_db"}, status_code=503)

    try:
        alert = await db["fiscal_alerts"].find_one({"id": alert_id}, {"_id": 0})
        if not alert:
            return JSONResponse({"error": "Alerta no encontrada"}, status_code=404)

        contract_ids = alert.get("contracts") or []
        contracts: list[dict] = []
        if contract_ids:
            cursor = db["fiscal_contracts"].find(
                {"id": {"$in": contract_ids}}, {"_id": 0}
            ).limit(50)
            seen_ids: set[str] = set()
            async for c in cursor:
                cid = c.get("id")
                if cid in seen_ids:
                    continue
                seen_ids.add(cid)
                contracts.append(c)

        return JSONResponse({"alert": alert, "contracts": contracts})
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)


@app.get("/api/fiscal/contract/{contract_id}/full")
async def fiscal_contract_full_endpoint(contract_id: str):
    """
    Devuelve el documento crudo COMPLETO de un contrato (todos los campos
    SECOP II/I/PACO/SIIF/SPI/CHIP que estén persistidos en Mongo).
    Busca por `id`, luego por `proceso_de_compra`, luego por `id_del_portafolio`.
    """
    from db import get_db
    db = get_db()
    if db is None:
        return JSONResponse({"error": "no_db"}, status_code=503)

    doc = None
    try:
        for field in ("id", "proceso_de_compra", "id_del_portafolio", "numero_de_contrato"):
            doc = await db["fiscal_contracts"].find_one(
                {field: contract_id}, {"_id": 0}
            )
            if doc:
                break
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)

    if not doc:
        return JSONResponse({"error": "Contrato no encontrado"}, status_code=404)

    # Derivar la URL oficial SOLO si es reconstruible de forma fiable.
    if not doc.get("urlproceso"):
        # SECOP I: la URL oficial se arma con el número de constancia.
        constancia = str(doc.get("numero_de_constancia") or "").strip()
        if constancia and re.match(r"^\d+-\d+-\d+", constancia):
            doc["urlproceso_derived"] = (
                "https://www.contratos.gov.co/consultas/detalleProceso.do"
                f"?numConstancia={constancia}"
            )
        # NO se fabrica el URL de community.secop desde proceso_de_compra:
        # en SECOP II el noticeUID real (CO1.NTC.*) ≠ proceso_de_compra (CO1.BDOS.*),
        # y los 108k SECOP II ya traen su urlproceso real. Fabricarlo daba 502/404
        # (p.ej. registros SIIF/SPI/PACO con id numérico como 202400000000221).

    return JSONResponse(doc)


# ─── Endpoints REST puente para tools DIAN ─────────────────────────────────

@app.get("/api/dian/nit/{nit}/validate")
async def dian_nit_validate_endpoint(nit: str):
    """Valida estructura + dígito de verificación de un NIT colombiano."""
    try:
        from clients.dian_client import validate_nit
    except ImportError:
        return JSONResponse({"error": "dian_client no disponible"}, status_code=503)
    return JSONResponse(validate_nit(nit))


@app.get("/api/dian/sanctions/{identifier}")
async def dian_sanctions_endpoint(identifier: str):
    """Cruza un NIT o cédula contra la base unificada de sanciones."""
    try:
        from clients.dian_client import check_sanctions
    except ImportError:
        return JSONResponse({"error": "dian_client no disponible"}, status_code=503)
    return JSONResponse(await check_sanctions(identifier))


@app.get("/api/dian/cufe/{cufe}")
async def dian_cufe_endpoint(cufe: str, force_refresh: bool = Query(False)):
    """Consulta estado de un documento electrónico DIAN por CUFE."""
    try:
        from clients.dian_client import consult_cufe
    except ImportError:
        return JSONResponse({"error": "dian_client no disponible"}, status_code=503)
    return JSONResponse(await consult_cufe(cufe, force_refresh=force_refresh))


@app.get("/api/dian/rut/{nit}")
async def dian_rut_endpoint(nit: str, force_refresh: bool = Query(False)):
    """Consulta estado RUT de un NIT (cache + DV)."""
    try:
        from clients.dian_client import consult_rut
    except ImportError:
        return JSONResponse({"error": "dian_client no disponible"}, status_code=503)
    return JSONResponse(await consult_rut(nit, force_refresh=force_refresh))


@app.get("/api/fiscal/reports")
async def fiscal_reports_endpoint(limit: int = Query(20, ge=1, le=1000)):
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
async def fiscal_anomalies_endpoint(days: int = Query(7, ge=1, le=365), limit: int = Query(30, ge=1, le=1000)):
    """Ejecuta deteccion de anomalias sobre contratos almacenados y devuelve resultados agrupados por entidad."""
    contracts = await fiscal_get_contracts_async(days=days, limit=2000)
    if not contracts:
        return JSONResponse({"entities": [], "summary": {"total_flagged": 0, "total_critical": 0, "total_medium": 0, "total_entities": 0, "total_value_flagged": 0}})

    flagged = _detect_anomalies(contracts, contracts)

    # Persist flags back to storage so the monitor page shows them
    if flagged:
        from storage.fiscal_storage import update_contract_flags_batch
        update_contract_flags_batch(flagged)

    # Agrupar por entidad - single-pass: acumula stats mientras agrupa
    from collections import defaultdict

    # Estructuras de acumulacion para evitar multiples pasadas
    by_entity: dict[str, list] = defaultdict(list)
    entity_stats: dict[str, dict] = defaultdict(lambda: {
        "max_score": 0, "total_val": 0.0, "criticos": 0,
        "all_flags": set(), "proveedores": {},
    })

    for c in flagged:
        ent_name = c.get("nombre_entidad", "Desconocida")
        by_entity[ent_name].append(c)
        st = entity_stats[ent_name]
        score = c.get("anomaly_score", 0)
        if score > st["max_score"]:
            st["max_score"] = score
        st["total_val"] += float(c.get("valor_del_contrato", 0) or 0)
        if c.get("anomaly_severity") == "critica":
            st["criticos"] += 1
        st["all_flags"].update(f.split(":")[0] for f in c.get("anomaly_flags", []))
        nit = c.get("documento_proveedor", "")
        if nit and nit != "No Definido":
            st["proveedores"][nit] = c.get("proveedor_adjudicado", nit)

    entities = []
    for ent_name, ent_contracts in by_entity.items():
        st = entity_stats[ent_name]
        max_score = st["max_score"]
        total_val = st["total_val"]
        criticos = st["criticos"]
        all_flags = st["all_flags"]
        proveedores = st["proveedores"]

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
async def strategy_history_endpoint(limit: int = Query(10, ge=1, le=1000)):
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
    limit: int = Query(50, ge=1, le=1000),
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
async def content_stats_endpoint(days: int = Query(7, ge=1, le=365)):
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
async def video_briefs_endpoint(platform: str = Query(None), limit: int = Query(20, ge=1, le=1000)):
    return JSONResponse(video_get_briefs(platform=platform, limit=limit))


class CreateVideoBriefRequest(BaseModel):
    platform: str
    topic: str
    format: str = "short"
    duration: str = "30s"
    hook: str = ""
    script: str = ""
    shot_list: str = ""
    music_suggestions: str = ""
    visual_description: str = ""
    tone: str = ""
    cta: str = ""
    character_id: str = ""
    character_slug: str = ""
    camera_preset: str = "static"
    motion_strength: float = 0.7
    style_id: str = "realistic"
    voice_id: str = ""
    reference_images: list[str] = []


@app.post("/api/video/briefs")
async def video_create_brief_endpoint(req: CreateVideoBriefRequest):
    brief = video_create_brief(
        platform=req.platform,
        topic=req.topic,
        format=req.format,
        duration=req.duration,
        hook=req.hook,
        script=req.script,
        shot_list=req.shot_list,
        music_suggestions=req.music_suggestions,
        visual_description=req.visual_description,
        tone=req.tone,
        cta=req.cta,
        character_id=req.character_id,
        character_slug=req.character_slug,
        camera_preset=req.camera_preset,
        motion_strength=req.motion_strength,
        style_id=req.style_id,
        voice_id=req.voice_id,
        reference_images=req.reference_images,
    )
    return JSONResponse(brief, status_code=201)


@app.delete("/api/video/briefs/{brief_id}")
async def video_delete_brief_endpoint(brief_id: str):
    if video_delete_brief(brief_id):
        return JSONResponse({"status": "deleted"})
    raise HTTPException(status_code=404, detail="Brief no encontrado")


@app.get("/api/video/generations")
async def video_all_generations(limit: int = Query(50, ge=1, le=1000)):
    return JSONResponse(get_all_video_generations(limit=limit))


@app.get("/api/video/stats")
async def video_stats_endpoint():
    return JSONResponse(get_video_stats())


@app.get("/api/video/weekly-plan")
async def video_weekly_plan_endpoint(week_start: str = Query(None)):
    plan = video_get_weekly_plan(week_start=week_start)
    if not plan:
        return JSONResponse({"message": "No hay plan de video para esta semana"}, status_code=404)
    return JSONResponse(plan)


@app.post("/api/video/briefs/{brief_id}/approve")
async def video_approve_brief(brief_id: str):
    brief = approve_video_brief(brief_id)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")
    return JSONResponse({"status": "approved", "brief": brief})


@app.post("/api/video/briefs/{brief_id}/reject")
async def video_reject_brief(brief_id: str):
    brief = reject_video_brief(brief_id)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")
    return JSONResponse({"status": "rejected", "brief": brief})


# SSE subscribers para progreso de generación de video
video_gen_subscribers: list[asyncio.Queue] = []


class VideoGenerateRequest(BaseModel):
    brief_id: str


@app.post("/api/video/generate")
async def video_generate_endpoint(req: VideoGenerateRequest):
    # Usar versión async — la sync tiene un bug (line ~174 video_storage.py)
    # que cae al JSON file desactualizado cuando el event loop está corriendo.
    brief = await get_video_brief_by_id_async(req.brief_id)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")
    if brief.get("status") != "approved":
        raise HTTPException(status_code=400, detail="El guión debe estar aprobado antes de generar el video")

    prompt = build_video_prompt(brief)
    task = create_video_generation_task(req.brief_id, prompt)
    task_id = task["id"]

    async def run_generation():
        update_video_generation_task(task_id, "processing")
        _broadcast_video_event({"type": "progress", "task_id": task_id, "brief_id": req.brief_id, "stage": "processing", "message": "Iniciando generación..."})
        try:
            async def on_progress(info):
                _broadcast_video_event({"type": "progress", "task_id": task_id, "brief_id": req.brief_id, **info})

            result = await higgsfield_generate_video(brief, on_progress=on_progress)
            update_video_generation_task(
                task_id, "completed",
                video_path=result["video_path"],
                video_filename=result["video_filename"],
                aspect_ratio=result["aspect_ratio"],
            )
            _broadcast_video_event({"type": "completed", "task_id": task_id, "brief_id": req.brief_id, "video_filename": result["video_filename"]})
        except Exception as e:
            logger.error(f"Error generando video para brief {req.brief_id}: {e}")
            update_video_generation_task(task_id, "error", error_message=str(e))
            _broadcast_video_event({"type": "error", "task_id": task_id, "brief_id": req.brief_id, "message": str(e)})

    asyncio.create_task(run_generation())
    return JSONResponse({"task_id": task_id, "status": "pending", "message": "Generación de video iniciada"})


def _broadcast_video_event(event: dict):
    for q in list(video_gen_subscribers):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            pass


@app.get("/api/video/generation/stream")
async def video_generation_stream():
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    video_gen_subscribers.append(queue)

    async def event_generator():
        try:
            while True:
                event = await queue.get()
                yield {"event": event.get("type", "message"), "data": json.dumps(event, ensure_ascii=False)}
        except asyncio.CancelledError:
            pass
        finally:
            if queue in video_gen_subscribers:
                video_gen_subscribers.remove(queue)

    return StreamingSSE(event_generator())


@app.get("/api/video/generation/{task_id}/status")
async def video_generation_status(task_id: str):
    task = get_video_generation_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Tarea no encontrada")
    return JSONResponse(task)


@app.get("/api/video/briefs/{brief_id}/generations")
async def video_brief_generations(brief_id: str):
    tasks = get_video_generation_tasks_for_brief(brief_id)
    return JSONResponse(tasks)


@app.get("/api/documents/download/{file_id}")
async def documents_download(file_id: str, user_id: str = Query("default")):
    """Descarga un .docx generado por un agente. Valida propiedad: el archivo
    solo se sirve si su metadata.user_id coincide con el user_id de la sesión.
    Devuelve 404 (no 403) cuando no existe o no pertenece al usuario."""
    from features.documents.storage import get_generated_path, get_generated_metadata
    path = get_generated_path(file_id, user_id=user_id)
    if path is None:
        raise HTTPException(status_code=404, detail="Documento no encontrado")
    meta = get_generated_metadata(file_id) or {}
    return FileResponse(
        str(path),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        filename=meta.get("filename", path.name),
    )


@app.get("/api/video/generated/{task_id}/download")
async def video_download(task_id: str):
    task = get_video_generation_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Tarea no encontrada")
    if task.get("status") != "completed" or not task.get("video_path"):
        raise HTTPException(status_code=400, detail="Video no disponible")
    from pathlib import Path
    video_path = Path(task["video_path"])
    if not video_path.exists():
        raise HTTPException(status_code=404, detail="Archivo de video no encontrado")
    return FileResponse(
        str(video_path),
        media_type="video/mp4",
        filename=task.get("video_filename", f"{task_id}.mp4"),
    )


# ---- Higgsfield Video Endpoints (characters, presets, feedback, upload) ----


@app.get("/api/video/characters")
async def video_characters_endpoint():
    """Lista personajes pre-cargados con imagenes de referencia."""
    characters = get_available_characters()
    # Sanitizar paths para frontend
    for c in characters:
        c["images"] = [f"/api/video/reference-image/{c['slug']}/{Path(img).name}" for img in c.get("images", [])]
    return JSONResponse(characters)


_REFIMG_SLUG_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_REFIMG_FILE_RE = re.compile(r"^[A-Za-z0-9_.-]{1,128}\.(png|jpe?g|webp|gif)$", re.IGNORECASE)


@app.get("/api/video/reference-image/{slug}/{filename}")
async def video_reference_image(slug: str, filename: str):
    """Sirve una imagen de referencia de un personaje.

    Hardened contra path traversal (fix C1 audit):
    - slug/filename pasan por regex whitelist antes de usarse en filesystem.
    - Path final se resuelve y se valida que este dentro de REFERENCE_IMAGES_DIR
      (evita bypass con ..%2F, %00, symlinks, etc).
    """
    if not _REFIMG_SLUG_RE.match(slug) or not _REFIMG_FILE_RE.match(filename):
        raise HTTPException(status_code=400, detail="Nombre invalido")

    base = REFERENCE_IMAGES_DIR.resolve()
    img_path = (base / slug / filename).resolve()

    try:
        img_path.relative_to(base)
    except ValueError:
        raise HTTPException(status_code=404, detail="Imagen no encontrada")

    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="Imagen no encontrada")

    suffix = img_path.suffix.lower()
    media_types = {".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}
    return FileResponse(str(img_path), media_type=media_types.get(suffix, "image/jpeg"))


# ---- Character management (CRUD) ----

class CreateCharacterRequest(BaseModel):
    slug: str
    name: str = ""
    description: str = ""
    party: str = ""


@app.post("/api/video/characters")
async def video_create_character(req: CreateCharacterRequest):
    """Crea un nuevo personaje (folder + metadata.json).
    El slug debe ser [A-Za-z0-9_-], unico. Despues se suben imagenes via
    POST /api/video/characters/{slug}/images."""
    if not _REFIMG_SLUG_RE.match(req.slug):
        raise HTTPException(status_code=400, detail="Slug inválido. Usar [A-Za-z0-9_-] hasta 64 chars")
    base = REFERENCE_IMAGES_DIR.resolve()
    char_dir = (base / req.slug).resolve()
    try:
        char_dir.relative_to(base)
    except ValueError:
        raise HTTPException(status_code=400, detail="Slug inválido")
    if char_dir.exists():
        raise HTTPException(status_code=409, detail=f"Personaje '{req.slug}' ya existe")
    char_dir.mkdir(parents=True, exist_ok=False)
    meta = {
        "display_name": req.name.strip() or req.slug.replace("_", " ").title(),
        "description": req.description.strip(),
        "party": req.party.strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    (char_dir / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    return JSONResponse({
        "slug": req.slug,
        "name": meta["display_name"],
        "image_count": 0,
        "images": [],
        "description": meta["description"],
        "party": meta["party"],
    }, status_code=201)


@app.post("/api/video/characters/{slug}/images")
async def video_upload_character_image(slug: str, file: UploadFile = File(...)):
    """Sube una imagen al personaje. Acepta png/jpg/jpeg/webp/gif hasta 10MB."""
    if not _REFIMG_SLUG_RE.match(slug):
        raise HTTPException(status_code=400, detail="Slug inválido")
    base = REFERENCE_IMAGES_DIR.resolve()
    char_dir = (base / slug).resolve()
    try:
        char_dir.relative_to(base)
    except ValueError:
        raise HTTPException(status_code=400, detail="Slug inválido")
    if not char_dir.exists():
        raise HTTPException(status_code=404, detail=f"Personaje '{slug}' no existe")

    # Validación de extensión
    orig_name = file.filename or "upload"
    ext = Path(orig_name).suffix.lower()
    if ext not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
        raise HTTPException(status_code=400, detail="Formato no soportado (png/jpg/webp/gif)")

    # Leer con cap de tamaño (10MB)
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Imagen > 10MB")
    if len(content) < 100:
        raise HTTPException(status_code=400, detail="Archivo vacío")

    # Nombrar secuencialmente (01, 02, ...) o agregar sufijo si ya existe
    existing = sorted([p for p in char_dir.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".gif")])
    next_num = len(existing) + 1
    out_name = f"{next_num:02d}{ext}"
    out_path = char_dir / out_name
    while out_path.exists():
        next_num += 1
        out_name = f"{next_num:02d}{ext}"
        out_path = char_dir / out_name

    out_path.write_bytes(content)
    return JSONResponse({
        "filename": out_name,
        "url": f"/api/video/reference-image/{slug}/{out_name}",
        "size_bytes": len(content),
    }, status_code=201)


@app.delete("/api/video/characters/{slug}/images/{filename}")
async def video_delete_character_image(slug: str, filename: str):
    """Borra una imagen del personaje."""
    if not _REFIMG_SLUG_RE.match(slug) or not _REFIMG_FILE_RE.match(filename):
        raise HTTPException(status_code=400, detail="Nombre inválido")
    base = REFERENCE_IMAGES_DIR.resolve()
    img_path = (base / slug / filename).resolve()
    try:
        img_path.relative_to(base)
    except ValueError:
        raise HTTPException(status_code=400, detail="Path inválido")
    if not img_path.is_file():
        raise HTTPException(status_code=404, detail="Imagen no encontrada")
    img_path.unlink()
    return JSONResponse({"deleted": filename})


@app.delete("/api/video/characters/{slug}")
async def video_delete_character(slug: str):
    """Borra un personaje y todas sus imágenes."""
    if not _REFIMG_SLUG_RE.match(slug):
        raise HTTPException(status_code=400, detail="Slug inválido")
    base = REFERENCE_IMAGES_DIR.resolve()
    char_dir = (base / slug).resolve()
    try:
        char_dir.relative_to(base)
    except ValueError:
        raise HTTPException(status_code=400, detail="Slug inválido")
    if not char_dir.exists():
        raise HTTPException(status_code=404, detail="Personaje no existe")
    import shutil
    shutil.rmtree(char_dir)
    return JSONResponse({"deleted": slug})


@app.get("/api/video/camera-presets")
async def video_camera_presets():
    return JSONResponse(hf_camera_presets())


@app.get("/api/video/visual-styles")
async def video_visual_styles():
    return JSONResponse(hf_visual_styles())


@app.get("/api/video/voice-presets")
async def video_voice_presets():
    return JSONResponse(hf_voice_presets())


class UpdateBriefRequest(BaseModel):
    script: str = None
    hook: str = None
    shot_list: str = None
    music_suggestions: str = None
    visual_description: str = None
    tone: str = None
    cta: str = None
    character_id: str = None
    character_slug: str = None
    camera_preset: str = None
    motion_strength: float = None
    style_id: str = None
    voice_id: str = None


@app.put("/api/video/briefs/{brief_id}")
async def video_update_brief_endpoint(brief_id: str, req: UpdateBriefRequest):
    updates = {k: v for k, v in req.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No hay campos para actualizar")
    brief = update_video_brief(brief_id, updates)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")
    return JSONResponse(brief)


class ScriptFeedbackRequest(BaseModel):
    feedback: str
    author: str = "usuario"


@app.post("/api/video/briefs/{brief_id}/feedback")
async def video_add_feedback(brief_id: str, req: ScriptFeedbackRequest):
    brief = add_script_feedback(brief_id, req.feedback, req.author)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")
    return JSONResponse({"status": "feedback_added", "brief": brief})


@app.post("/api/video/briefs/{brief_id}/upload-reference")
async def video_upload_reference(brief_id: str, file: UploadFile = File(...)):
    """Sube una imagen de referencia para un brief."""
    brief = await get_video_brief_by_id_async(brief_id)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")

    upload_dir = VIDEO_OUTPUT_DIR / "reference_uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)

    import uuid as _uuid
    ext = Path(file.filename).suffix or ".jpg"
    saved_name = f"{brief_id}_{_uuid.uuid4().hex[:6]}{ext}"
    saved_path = upload_dir / saved_name
    content = await file.read()
    saved_path.write_bytes(content)

    updated = add_reference_image(brief_id, str(saved_path))
    if not updated:
        raise HTTPException(status_code=500, detail="Error guardando referencia")
    return JSONResponse({"status": "uploaded", "path": str(saved_path), "brief": updated})


@app.delete("/api/video/briefs/{brief_id}/reference-image")
async def video_remove_reference(brief_id: str, image_path: str = Query(...)):
    brief = remove_reference_image(brief_id, image_path)
    if not brief:
        raise HTTPException(status_code=404, detail="Brief no encontrado")
    return JSONResponse({"status": "removed", "brief": brief})


@app.get("/api/video/thumbnail/{task_id}")
async def video_thumbnail(task_id: str):
    """Sirve el thumbnail generado de un video."""
    thumb_path = VIDEO_OUTPUT_DIR / f"{task_id}_thumb.jpg"
    # Intentar con brief_id del task
    task = get_video_generation_task(task_id)
    if task:
        alt_path = VIDEO_OUTPUT_DIR / f"{task.get('brief_id', task_id)}_thumb.jpg"
        if alt_path.exists():
            thumb_path = alt_path
    if not thumb_path.exists():
        raise HTTPException(status_code=404, detail="Thumbnail no disponible")
    return FileResponse(str(thumb_path), media_type="image/jpeg")


# ---- Calendar Endpoints ----

@app.get("/api/calendar")
async def calendar_overview_endpoint():
    """Overview de hitos legales + fases para el dashboard del calendario.
    Lee campaign_calendar.yaml (antes era config muerta) y calcula dias
    restantes y fase actual. Reemplaza los datos hardcodeados de fallback
    del frontend."""
    from features.campaign_calendar import get_overview
    return JSONResponse(get_overview())


@app.get("/api/calendar/events")
async def calendar_events_endpoint(limit: int = Query(500, ge=1, le=2000)):
    """Lista los eventos personalizados del calendario (store Mongo).
    Fix: antes leia del cliente JSON del agente (otro store con otra forma),
    por lo que los eventos creados via POST desaparecian al recargar."""
    return JSONResponse(await ce_get_all(limit=limit))


@app.get("/api/calendar/agenda")
async def calendar_agenda_endpoint(date: str = Query(None)):
    return JSONResponse({"agenda": calendar_get_agenda(date=date)})


@app.get("/api/calendar/electoral")
async def calendar_electoral_endpoint():
    return JSONResponse({"calendar": calendar_get_electoral()})


# ---- Analytics Endpoints ----

@app.get("/api/analytics/daily")
async def analytics_daily_endpoint(days: int = Query(7, ge=1, le=365)):
    return JSONResponse(get_daily_metrics(days=days))


@app.get("/api/analytics/summary")
async def analytics_summary_endpoint(days: int = Query(7, ge=1, le=365)):
    return JSONResponse(get_metrics_summary(days=days))


# ---- Alerts Endpoints ----

async def _collect_alerts(
    limit: int,
    offset: int,
    candidate: str,
    category: str,
    severity_min: int,
    days: int,
    unread_only: bool,
) -> dict:
    """Lógica pura reusable por endpoint y stats (sin Query wrappers)."""
    from datetime import datetime, timezone, timedelta
    from features.entity_extractor import extract_candidates

    def _normalize_severity(raw) -> int:
        if isinstance(raw, (int, float)) and raw > 0:
            return min(int(raw), 5)
        s = str(raw).lower()
        return {"critical": 5, "critica": 5, "critico": 5, "alta": 4, "high": 4,
                "alto": 4, "media": 3, "medio": 3, "warning": 3, "medium": 3,
                "info": 2, "low": 2, "baja": 1, "bajo": 1}.get(s, 2)

    def _enrich_entities(alert: dict) -> dict:
        """Fallback: si viene sin entities en origen, las infiere."""
        if alert.get("entities"):
            return alert
        text = f"{alert.get('title', '')} {alert.get('message', '')}"
        alert["entities"] = extract_candidates(text)
        return alert

    cutoff_ts = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    # Pedimos por fuente un múltiplo del limit para que el top-k mezcle bien.
    # Si el usuario filtra por categoría, una sola fuente carga todo.
    if category == "all":
        per_source_limit = max((limit + offset) * 3, 300)
    else:
        per_source_limit = limit + offset

    want = {"system", "legal", "fiscal", "monitor"} if category == "all" else {category}
    all_alerts: list[dict] = []

    # 1. Sistema
    if "system" in want:
        try:
            system_alerts = await alerts_get_all(per_source_limit)
            for a in system_alerts:
                a["_source"] = "system"
                a["severity"] = _normalize_severity(a.get("severity"))
            all_alerts.extend(system_alerts)
        except Exception as e:
            logger.warning(f"[api_get_alerts] system fuente fallo: {e}")

    # 2. Legales
    if "legal" in want:
        try:
            legal = await legal_get_alerts_async(limit=per_source_limit)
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
                    "entities": a.get("entities", []),
                    "_source": "legal",
                })
        except Exception as e:
            logger.warning(f"[api_get_alerts] legal fuente fallo: {e}")

    # 3. Fiscales (ventana por días = la solicitada)
    if "fiscal" in want:
        try:
            fiscal = await fiscal_get_alerts_async(days=days, limit=per_source_limit)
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
                    "entities": a.get("entities", []),
                    "_source": "fiscal",
                })
        except Exception as e:
            logger.warning(f"[api_get_alerts] fiscal fuente fallo: {e}")

    # 4. Monitor proactivo (Mongo primario via helper async)
    if "monitor" in want:
        try:
            monitor = await get_monitor_alerts_async(limit=per_source_limit)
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
        except Exception as e:
            logger.warning(f"[api_get_alerts] monitor fuente fallo: {e}")

    # 5. Enriquecer entities faltantes (fallback — el origen ya debe poblarlas)
    for a in all_alerts:
        _enrich_entities(a)

    # 6. Filtros post-fetch
    filtered = all_alerts
    if severity_min > 1:
        filtered = [a for a in filtered if (a.get("severity") or 0) >= severity_min]
    if days < 365:
        filtered = [a for a in filtered if (a.get("timestamp") or "") >= cutoff_ts]
    if candidate != "all":
        filtered = [a for a in filtered if candidate in (a.get("entities") or [])]
    if unread_only:
        filtered = [a for a in filtered if not a.get("read")]

    filtered.sort(key=lambda a: a.get("timestamp", ""), reverse=True)
    total = len(filtered)
    page = filtered[offset: offset + limit]
    return {
        "items": page,
        "total": total,
        "offset": offset,
        "limit": limit,
        "has_more": (offset + len(page)) < total,
    }


@app.get("/api/alerts")
async def api_get_alerts(
    limit: int = Query(200, ge=1, le=50000),
    offset: int = Query(0, ge=0, le=100000),
    candidate: str = Query("all", description="slug de sujeto o 'all' (alias: subject)"),
    subject: str | None = Query(None, description="alias de 'candidate' (nomenclatura nueva)"),
    category: str = Query("all", description="system|legal|fiscal|monitor|all"),
    severity_min: int = Query(1, ge=1, le=5),
    days: int = Query(30, ge=1, le=365, description="ventana de tiempo"),
    unread_only: bool = Query(False),
):
    """Alertas unificadas (system+legal+fiscal+monitor). Ver _collect_alerts."""
    candidate = subject or candidate  # `subject` tiene prioridad si se envía
    payload = await _collect_alerts(
        limit=limit, offset=offset, candidate=candidate, category=category,
        severity_min=severity_min, days=days, unread_only=unread_only,
    )
    # jsonable_encoder convierte datetime, ObjectId, etc. a JSON-safe
    from fastapi.encoders import jsonable_encoder
    return JSONResponse(content=jsonable_encoder(payload))


@app.get("/api/alerts/stats")
async def api_get_alerts_stats(
    days: int = Query(30, ge=1, le=365),
    candidate: str = Query("all"),
):
    """Stats de alertas: total, unread, por categoría, por severidad, por candidato.
    Solo contadores — nunca retorna los docs completos, por lo que es seguro
    incluso si las alertas traen campos no serializables (datetime raw)."""
    payload = await _collect_alerts(
        limit=5000, offset=0, candidate="all", category="all",
        severity_min=1, days=days, unread_only=False,
    )
    alerts = payload["items"] if isinstance(payload, dict) else payload

    by_category: dict[str, int] = {}
    by_severity: dict[int, int] = {}
    by_candidate: dict[str, int] = {}
    unread = 0
    for a in alerts:
        src = a.get("_source", "unknown")
        by_category[src] = by_category.get(src, 0) + 1
        sev = int(a.get("severity") or 0)
        by_severity[sev] = by_severity.get(sev, 0) + 1
        if not a.get("read"):
            unread += 1
        for ent in (a.get("entities") or []):
            by_candidate[ent] = by_candidate.get(ent, 0) + 1

    filtered_for_candidate = alerts
    if candidate != "all":
        filtered_for_candidate = [a for a in alerts if candidate in (a.get("entities") or [])]

    return JSONResponse({
        "window_days": days,
        "total": len(alerts),
        "total_filtered": len(filtered_for_candidate),
        "unread": unread,
        "by_category": by_category,
        "by_severity": by_severity,
        "by_candidate": by_candidate,
    })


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
    """Crea un evento de calendario. Devuelve `conflicts` (no bloqueante) si el
    horario solapa con otro evento del mismo dia."""
    data = await request.json()
    event = await ce_create(data)
    conflicts = []
    if event.get("time"):
        conflicts = await ce_conflicts(
            event["date"], event["time"], event.get("end_time", ""),
            exclude_id=event["id"],
        )
    return JSONResponse(content={**event, "conflicts": conflicts})


@app.patch("/api/calendar/events/{event_id}")
async def api_update_calendar_event(event_id: str, request: Request):
    """Actualiza un evento de calendario."""
    data = await request.json()
    event = await ce_update(event_id, data)
    if not event:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    conflicts = []
    if event.get("time"):
        conflicts = await ce_conflicts(
            event["date"], event["time"], event.get("end_time", ""),
            exclude_id=event["id"],
        )
    return JSONResponse(content={**event, "conflicts": conflicts})


@app.delete("/api/calendar/events/{event_id}")
async def api_delete_calendar_event(event_id: str):
    """Elimina un evento de calendario."""
    ok = await ce_delete(event_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


@app.post("/api/calendar/parse")
async def api_calendar_parse(request: Request):
    """Quick-add en lenguaje natural. Convierte texto libre
    ('reunion con donantes el martes 3pm en la sede, importante') en un
    borrador de evento estructurado para que el usuario confirme.
    NO crea nada: solo devuelve el borrador (regla: confirmacion humana)."""
    data = await request.json()
    text = (data.get("text") or "").strip()
    if not text:
        return JSONResponse(content={"error": "empty_text"}, status_code=400)
    try:
        from features.calendar_nlp import parse_event_text
        draft = await parse_event_text(text)
        return JSONResponse(content=draft)
    except Exception as e:  # noqa: BLE001
        logger.error(f"[CalendarParse] fallo: {e}")
        return JSONResponse(content={"error": "parse_failed"}, status_code=502)


@app.post("/api/calendar/events/{event_id}/brief")
async def api_calendar_event_brief(event_id: str, request: Request):
    """Genera (o regenera) un briefing de preparacion con IA para el evento y lo
    cachea en event.brief."""
    event = await ce_get_one(event_id)
    if not event:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    try:
        body = await request.json()
    except Exception:
        body = {}
    force = bool(body.get("force"))
    if event.get("brief") and not force:
        return JSONResponse(content={"brief": event["brief"], "cached": True})
    try:
        from features.calendar_nlp import generate_event_brief
        brief = await generate_event_brief(event)
        await ce_update(event_id, {"brief": brief})
        return JSONResponse(content={"brief": brief, "cached": False})
    except Exception as e:  # noqa: BLE001
        logger.error(f"[CalendarBrief] fallo: {e}")
        return JSONResponse(content={"error": "brief_failed"}, status_code=502)


@app.get("/api/calendar/events.ics")
async def api_calendar_ics():
    """Exporta los eventos como feed iCalendar (.ics) para suscribir/importar en
    Google Calendar, Apple Calendar, etc. Generado a mano (sin dependencias)."""
    from features.calendar_ics import events_to_ics
    events = await ce_get_all(limit=1000)
    ics = events_to_ics(events)
    return Response(
        content=ics,
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="paloma-calendario.ics"'},
    )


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
async def api_get_briefs(limit: int = Query(30, ge=1, le=1000)):
    """Obtiene la lista de briefs diarios."""
    briefs_list = await get_briefs(limit)
    return JSONResponse(content=briefs_list)


@app.get("/api/briefs/by-date/{date_str}")
async def api_get_brief_by_date(date_str: str):
    """Obtiene el brief de una fecha ISO (YYYY-MM-DD)."""
    if len(date_str) != 10 or date_str[4] != "-" or date_str[7] != "-":
        return JSONResponse(content={"error": "invalid_date_format"}, status_code=400)
    brief = await get_brief_by_date(date_str)
    if not brief:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=brief)


@app.get("/api/briefs/{brief_id}/pdf")
async def api_get_brief_pdf(brief_id: str):
    """Sirve el PDF del briefing diario.

    Acepta brief_id estable o fecha ISO. Busca el archivo en REPORTS_DIR
    con el nombre `briefing_diario_{date}.pdf`.
    """
    from config import REPORTS_DIR as _BRIEF_REPORTS_DIR
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    date_str = brief.get("date")
    if not date_str:
        return JSONResponse(content={"error": "no_date"}, status_code=404)
    pdf_path = _BRIEF_REPORTS_DIR / f"briefing_diario_{date_str}.pdf"
    if not pdf_path.exists():
        return JSONResponse(
            content={"error": "pdf_not_found", "date": date_str},
            status_code=404,
        )
    return FileResponse(
        str(pdf_path),
        media_type="application/pdf",
        filename=f"briefing_{date_str}.pdf",
    )


@app.get("/api/briefs/{brief_id}/delivery")
async def api_get_brief_delivery(brief_id: str):
    """Estado de entrega del brief: email outbox + telegram delivery log."""
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return JSONResponse(content={"error": "not_found"}, status_code=404)

    db = _get_db()
    if db is None:
        return JSONResponse(content={"error": "db_unavailable"}, status_code=503)

    real_id = brief.get("id")

    # Email outbox
    email_jobs = await db["brief_email_outbox"].find(
        {"brief_id": real_id}, {"_id": 0}
    ).to_list(length=200)

    # Telegram delivery log (último estado por recipient)
    tg_cursor = db["brief_delivery_log"].find(
        {"brief_id": real_id, "channel": "telegram"}, {"_id": 0}
    ).sort("attempted_at", -1)
    tg_logs_raw = await tg_cursor.to_list(length=500)
    seen = set()
    tg_latest = []
    for entry in tg_logs_raw:
        rcpt = entry.get("recipient")
        if rcpt in seen:
            continue
        seen.add(rcpt)
        tg_latest.append(entry)

    return JSONResponse(content={
        "brief_id": real_id,
        "date": brief.get("date"),
        "email": {
            "total": len(email_jobs),
            "sent": sum(1 for j in email_jobs if j.get("status") == "sent"),
            "pending": sum(1 for j in email_jobs if j.get("status") == "pending"),
            "failed": sum(1 for j in email_jobs if j.get("status") == "failed"),
            "jobs": email_jobs,
        },
        "telegram": {
            "total": len(tg_latest),
            "sent": sum(1 for e in tg_latest if e.get("status") == "sent"),
            "message_only": sum(1 for e in tg_latest if e.get("status") == "message_only"),
            "failed": sum(1 for e in tg_latest if e.get("status") == "failed"),
            "recipients": tg_latest,
        },
    })


@app.get("/api/briefs/{brief_id}")
async def api_get_brief(brief_id: str):
    """Obtiene un brief por ID (acepta también fecha ISO YYYY-MM-DD)."""
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=brief)


@app.post("/api/briefs/generate")
async def api_generate_brief():
    """Genera un nuevo brief diario."""
    generator = DailyBriefGenerator()
    result = await generator.generate_only()
    return JSONResponse(content=result)


@app.post("/api/briefs/generate-and-send")
async def api_generate_and_send_brief():
    """Genera y distribuye un brief diario por email."""
    generator = DailyBriefGenerator()
    result = await generator.generate_and_distribute()
    return JSONResponse(content=result)


@app.post("/api/briefs/{brief_id}/send")
async def api_send_existing_brief(brief_id: str):
    """Envia un brief existente a todos los suscriptores activos."""
    result = await send_existing_brief(brief_id)
    if result.get("status") == "error":
        return JSONResponse(content=result, status_code=404)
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
async def api_compliance_upcoming(days: int = Query(14, ge=1, le=365)):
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
async def api_list_conversations(agent_id: str, limit: int = Query(20, ge=1, le=1000), user_id: str = Query("default")):
    """Lista conversaciones de un agente, aisladas por usuario."""
    convs = await list_conversations(agent_id, limit, user_id=user_id)
    return JSONResponse(content=convs)


@app.get("/api/conversations/{agent_id}/{conv_id}")
async def api_get_conversation(agent_id: str, conv_id: str, user_id: str = Query("default")):
    """Obtiene una conversacion especifica, verificando que pertenezca al usuario."""
    conv = await get_conversation(agent_id, conv_id, user_id=user_id)
    if not conv:
        return JSONResponse(content={"error": "not_found"}, status_code=404)
    return JSONResponse(content=conv)


@app.post("/api/conversations/{agent_id}")
async def api_save_conversation(agent_id: str, request: Request):
    """Upsert de conversación. Si el body trae conv_id existente, actualiza
    ese doc; si no, crea uno nuevo. Eso evita duplicados en cada turno del chat.
    """
    data = await request.json()
    # Defensivo: el frontend a veces serializa undefined/null como string en query strings.
    raw_user = data.get("user_id") or "default"
    if raw_user in ("undefined", "null", ""):
        raw_user = "default"
    metadata = data.get("metadata")
    if metadata is not None and not isinstance(metadata, dict):
        metadata = None
    conv_id = await save_conversation(
        agent_id,
        data.get("messages", []),
        data.get("title", ""),
        user_id=raw_user,
        conv_id=data.get("conv_id"),
        metadata=metadata,
    )
    return JSONResponse(content={"id": conv_id})


@app.delete("/api/conversations/{agent_id}/{conv_id}")
async def api_delete_conversation(agent_id: str, conv_id: str, user_id: str = Query("default")):
    """Elimina una conversacion, verificando que pertenezca al usuario."""
    ok = await delete_conversation(agent_id, conv_id, user_id=user_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


# ---- Telegram Bot ----


@app.post("/api/telegram/webhook")
async def telegram_webhook(request: Request):
    """Recibe updates del bot de Telegram (webhook)."""
    try:
        update = await request.json()
        await process_telegram_update(update)
        return JSONResponse(content={"ok": True})
    except Exception as e:
        print(f"[Telegram] Error en webhook: {e}")
        return JSONResponse(content={"ok": True})  # Always 200 for Telegram


@app.get("/api/telegram/bot-info")
async def telegram_bot_info():
    """Info del bot (nombre, username, estado)."""
    bot = await tg_get_bot_info()
    webhook = await tg_get_webhook_info()
    return JSONResponse(content={"bot": bot, "webhook": webhook})


@app.post("/api/telegram/setup-webhook")
async def setup_telegram_webhook(request: Request):
    """Configura el webhook URL del bot."""
    body = await request.json()
    url = body.get("url", "")
    if not url:
        raise HTTPException(status_code=400, detail="url requerida")
    result = await tg_set_webhook(url)
    return JSONResponse(content=result)


@app.delete("/api/telegram/webhook")
async def remove_telegram_webhook():
    """Elimina el webhook del bot."""
    result = await tg_delete_webhook()
    return JSONResponse(content=result)


@app.get("/api/telegram/subscribers")
async def list_telegram_subscribers():
    """Lista todos los suscriptores de Telegram."""
    subs = await tg_get_all_subs()
    return JSONResponse(content=subs)


@app.post("/api/telegram/subscribers")
async def add_telegram_subscriber(request: Request):
    """Agrega un suscriptor manualmente (desde UI)."""
    body = await request.json()
    chat_id = body.get("chat_id")
    if not chat_id:
        raise HTTPException(status_code=400, detail="chat_id requerido")
    sub = await tg_add_sub(
        chat_id=int(chat_id),
        chat_type=body.get("chat_type", "private"),
        username=body.get("username", ""),
        first_name=body.get("first_name", ""),
    )
    return JSONResponse(content=sub)


@app.patch("/api/telegram/subscribers/{subscriber_id}")
async def update_telegram_subscriber(subscriber_id: str, request: Request):
    """Actualiza preferencias de un suscriptor."""
    body = await request.json()
    ok = await tg_update_prefs(
        subscriber_id,
        severity_threshold=body.get("severity_threshold"),
        categories=body.get("categories"),
        receive_briefs=body.get("receive_briefs"),
        active=body.get("active"),
    )
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


@app.delete("/api/telegram/subscribers/{subscriber_id}")
async def delete_telegram_subscriber(subscriber_id: str):
    """Elimina un suscriptor."""
    ok = await tg_remove_sub(subscriber_id)
    return JSONResponse(content={"status": "ok" if ok else "not_found"})


@app.post("/api/telegram/test")
async def test_telegram(request: Request):
    """Envia un mensaje de prueba a un chat_id en modo multi-tenant.

    Resolución de token:
      1. body.bot_id → si matchea una account conectada, usa su token.
      2. body.user_id → busca la account conectada de ese user.
      3. fallback: primer account conectada cuyo alert_chat_id == chat_id
         (el "dueño" del chat), o primera account disponible.
    """
    body = await request.json()
    chat_id = body.get("chat_id")
    message = body.get("message", "Mensaje de prueba desde PipeOs")
    bot_id = body.get("bot_id", "")
    user_id = body.get("user_id", "")
    if not chat_id:
        raise HTTPException(status_code=400, detail="chat_id requerido")

    accounts = await tg_list_connected_accounts()
    token = None
    if bot_id:
        for a in accounts:
            if a.get("bot_id") == bot_id:
                token = a["token"]
                break
    if token is None and user_id:
        for a in accounts:
            if a.get("user_id") == user_id:
                token = a["token"]
                break
    if token is None:
        for a in accounts:
            if str(a.get("alert_chat_id")) == str(chat_id):
                token = a["token"]
                break
    if token is None and accounts:
        token = accounts[0]["token"]

    result = await tg_send_message(int(chat_id), message, token_override=token)
    return JSONResponse(content=result)


@app.get("/api/telegram/status")
async def telegram_multibot_status():
    """Salud de cada bot Telegram registrado (multi-tenant).
    Incluye: polling_active, offset, last_ok_at, last_error por bot."""
    from workers.telegram_polling import get_polling_status
    return JSONResponse(content=get_polling_status())


@app.post("/api/telegram/bots/{bot_id}/restart")
async def telegram_restart_bot(bot_id: str):
    """Reinicia el polling de un bot específico (cancelar + arrancar).
    Útil si last_error != null o el bot quedó congelado."""
    from workers.telegram_polling import stop_polling, start_polling
    from clients.telegram_service import get_bot_by_id
    if get_bot_by_id(bot_id) is None:
        raise HTTPException(status_code=404, detail="bot_id no registrado")
    await stop_polling(bot_id)
    ok = await start_polling(bot_id)
    return JSONResponse(content={"ok": ok, "bot_id": bot_id})


@app.post("/api/telegram/sync")
async def telegram_sync_from_db():
    """Fuerza resync del registry contra Mongo (agrega/quita/actualiza bots)."""
    from workers.telegram_polling import restart_polling, get_polling_status
    await restart_polling()
    return JSONResponse(content={"ok": True, "status": get_polling_status()})


# ---- Platform Accounts (Admin) ----

from storage.account_storage import (
    get_all_accounts, upsert_account, delete_account, test_connection,
    PLATFORM_FIELDS, VALID_PLATFORMS,
)


@app.get("/api/accounts")
async def api_get_accounts(request: Request):
    """List all platform accounts for the authenticated user."""
    user_id = request.query_params.get("user_id", "default")
    accounts = await get_all_accounts(user_id)
    return JSONResponse(content={"accounts": accounts, "fields": PLATFORM_FIELDS})


@app.post("/api/accounts")
async def api_upsert_account(request: Request):
    """Create or update a platform account."""
    body = await request.json()
    user_id = body.get("user_id", "default")
    platform = body.get("platform", "")
    config = body.get("config", {})
    if platform not in VALID_PLATFORMS:
        raise HTTPException(status_code=400, detail=f"Plataforma invalida: {platform}")
    account = await upsert_account(user_id, platform, config)

    # Telegram: auto-configure when credentials are saved
    if platform == "telegram" and account.get("status") == "connected":
        await _auto_setup_telegram(user_id)

    return JSONResponse(content=account)


async def _auto_setup_telegram(user_id: str):
    """Hook post-vinculación: registra el bot en el registry multi-tenant y
    arranca/actualiza su polling task. Idempotente: si el bot ya corre, el
    sync detecta cambios (token/chat_id) y reinicia solo lo necesario.
    """
    try:
        from storage.account_storage import get_account
        from clients.telegram_service import (
            _bot_id_from_token, register_bot, unregister_bot,
        )
        from workers.telegram_polling import (
            stop_polling, start_polling, restart_polling,
        )

        account = await get_account(user_id, "telegram")
        if not account:
            return
        config = account.get("config", {}) or {}
        bot_token = config.get("bot_token", "")
        alert_chat_id = config.get("alert_chat_id", "")

        if not bot_token:
            return

        new_bot_id = _bot_id_from_token(bot_token)
        if not new_bot_id:
            print(f"[Telegram] Token malformado para user={user_id}")
            return

        # Si este user tenía un bot con otro token, parar su polling viejo antes
        # de registrar el nuevo (evita leak de task huérfana).
        from clients.telegram_service import BOT_REGISTRY
        for old_id, ctx in list(BOT_REGISTRY.items()):
            if ctx.user_id == user_id and old_id != new_bot_id:
                await stop_polling(old_id)
                await unregister_bot(old_id)
                print(f"[Telegram] Bot viejo de user={user_id} removido: {old_id}")

        # Registrar (idempotente) + validar con getMe
        ctx = await register_bot(
            user_id=user_id, token=bot_token,
            alert_chat_id=alert_chat_id, fetch_username=True,
        )
        if ctx is None:
            print(f"[Telegram] register_bot falló para user={user_id}")
            return
        if ctx.last_error:
            print(f"[Telegram] Bot registrado pero getMe tuvo error: {ctx.last_error}")
        else:
            print(f"[Telegram] Bot verificado: @{ctx.username} (user={user_id})")

        # Arrancar su polling task (idempotente)
        await start_polling(new_bot_id)
        # Sincronización defensiva por si hay otras divergencias
        await restart_polling()
        print(f"[Telegram] Polling activo para bot_id={new_bot_id}")

    except Exception as e:
        print(f"[Telegram Auto-Setup] Error: {e}")


@app.delete("/api/accounts/{platform}")
async def api_delete_account(platform: str, request: Request):
    """Delete a platform account. Para Telegram: detiene polling del bot,
    lo saca del registry y limpia su offset persistido."""
    user_id = request.query_params.get("user_id", "default")

    # Snapshot del account ANTES de borrar (para obtener bot_token)
    old_bot_id = ""
    if platform == "telegram":
        try:
            from storage.account_storage import get_account
            from clients.telegram_service import _bot_id_from_token
            snap = await get_account(user_id, "telegram")
            if snap:
                old_bot_id = _bot_id_from_token(
                    (snap.get("config") or {}).get("bot_token", "")
                )
        except Exception as e:
            print(f"[Telegram Delete] snapshot error: {e}")

    deleted = await delete_account(user_id, platform)
    if not deleted:
        raise HTTPException(status_code=404, detail="Cuenta no encontrada")

    # Cleanup Telegram: parar polling + unregister + borrar offset
    if platform == "telegram" and old_bot_id:
        try:
            from workers.telegram_polling import stop_polling
            from clients.telegram_service import unregister_bot
            from db import get_db
            await stop_polling(old_bot_id)
            await unregister_bot(old_bot_id)
            db = get_db()
            if db is not None:
                await db["telegram_polling_offsets"].delete_one({"bot_id": old_bot_id})
            print(f"[Telegram Delete] Limpieza completa: bot_id={old_bot_id} user={user_id}")
        except Exception as e:
            print(f"[Telegram Delete] cleanup error: {e}")

    return JSONResponse(content={"ok": True})


@app.post("/api/accounts/{platform}/test")
async def api_test_account(platform: str, request: Request):
    """Test connection for a platform account."""
    body = await request.json()
    user_id = body.get("user_id", "default")
    result = await test_connection(user_id, platform)
    return JSONResponse(content=result)


# ---- Entry Point ----

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("app:app", host="0.0.0.0", port=port, workers=1)
