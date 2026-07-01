"""
PipeOs - Scheduler Proactivo.
Ejecuta agentes autonomamente en horarios definidos.
Jobs: daily_brief, compliance_audit, calendar_check, weight_adjustment.
Cada job invoca un agente via AgentOrchestrator y registra la actividad.
"""
import asyncio
import json
from datetime import datetime, timezone, timedelta

from features.activity_log import create_activity, complete_activity, get_activities
from core.orchestrator_telemetry import emit_event
from logger import get_logger

logger = get_logger("scheduler")

# ---- Fecha objetivo / evento configurable ----
# Fuente primaria: monitoring_objective (editable desde la UI; target_date +
# is_active). Fallback: config.ELECTION_DATE (env var, YYYY-MM-DD o ISO-8601).
def _parse_date_str(raw: str) -> datetime | None:
    raw = (raw or "").strip()
    if not raw:
        return None
    try:
        if "T" in raw:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        else:
            dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _config_election_date() -> datetime:
    from config import ELECTION_DATE as _RAW
    dt = _parse_date_str(_RAW or "2026-05-31")
    if dt is None:
        logger.error(
            f"ELECTION_DATE invalido '{_RAW}' — usando fallback 2026-05-31."
        )
        return datetime(2026, 5, 31, tzinfo=timezone.utc)
    return dt


def _get_objective_sync() -> dict | None:
    """Lee el objetivo configurable (monitoring_objective) del JSON-caché, sync."""
    try:
        from core.monitoring_subjects import OBJECTIVE_PATH
        if OBJECTIVE_PATH.exists():
            with open(OBJECTIVE_PATH, "r", encoding="utf-8") as f:
                obj = json.load(f)
            if isinstance(obj, dict):
                return obj
    except Exception:
        pass
    return None


def _active_target_date() -> datetime:
    obj = _get_objective_sync()
    if obj:
        dt = _parse_date_str(obj.get("target_date", ""))
        if dt is not None:
            return dt
    return _config_election_date()


# Fallback module-global (compat con imports existentes de ELECTION_DATE).
ELECTION_DATE = _config_election_date()


def days_to_election() -> int:
    return max(0, (_active_target_date() - datetime.now(timezone.utc)).days)


def get_calendar_info() -> dict:
    """Retorna info del calendario/evento para briefs, reportes y dashboard.
    `objective_active=False` => el contador debe ocultarse en la UI."""
    obj = _get_objective_sync()
    target = _active_target_date()
    now = datetime.now(timezone.utc)
    days_left = max(0, (target - now).days)
    if days_left > 180:
        phase = "Pre-campana"
    elif days_left > 90:
        phase = "Campana temprana"
    elif days_left > 30:
        phase = "Campana intensa"
    elif days_left > 0:
        phase = "Recta final"
    else:
        phase = "Post-eleccion"
    return {
        "election_date": target.isoformat(),
        "target_date": target.isoformat(),
        "days_to_election": days_left,
        "current_phase": phase,
        "today": now.strftime("%Y-%m-%d"),
        "objective_active": True if obj is None else bool(obj.get("is_active", True)),
        "objective_name": (obj.get("name") if obj else None) or "Elección",
    }


# ---- Custom Job Handlers ----
# Jobs con "handler" en JOBS bypasean el orchestrator/agente LLM y ejecutan
# directamente una funcion async. Util para pipelines compuestos (daily_brief
# genera datos + LLM + HTML + PDF + email + Telegram en un solo flujo) que no
# encajan en el modelo 1-agente-1-prompt.

async def _run_daily_brief_handler() -> dict:
    """Dispara el pipeline completo: datos -> LLM estrategico -> HTML+PDF ->
    email subscribers + Telegram multi-tenant con PDF adjunto."""
    from features.daily_brief import DailyBriefGenerator  # lazy: circular import
    return await DailyBriefGenerator().generate_and_distribute()


async def _run_budget_scan_handler() -> dict:
    """Snapshot diario PGN (datos.gov.co xjxk-qhsc) + detección de anomalías
    presupuestales. Fase 3 — desfase 5min vs tick fiscal de 6:30 para no
    coincidir."""
    from workers.budget_monitor import run_budget_scan
    return await run_budget_scan()


async def _run_correlator_handler() -> dict:
    """Correlación candidato↔fiscal cada 6h (Fase 2). Conservador: score≥0.5,
    min 2 evidencias, disclaimer obligatorio en consumidor."""
    from workers.candidate_fiscal_correlator import run_correlator
    return await run_correlator()


async def _run_dian_sync_handler() -> dict:
    """Sync diario de fuentes oficiales DIAN/Procuraduría/Contraloría."""
    from workers.dian_sync_daily import run_dian_sync
    return await run_dian_sync()


async def _run_norm_radar_handler() -> dict:
    """Descubre normas OFICIALES nuevas (SUIN-Juriscol), las clasifica por
    especialidad jurídica y las ingiere al RAG. Idempotente (dedup)."""
    from datetime import datetime, timezone
    from handlers.legal_norm_radar import sync_official_norms
    year = datetime.now(timezone.utc).year
    return await sync_official_norms(year_from=year - 1, limit=120, ingest_rag=True)


# ---- Job Definitions ----

JOBS = [
    {
        "id": "daily_brief",
        "name": "Briefing Diario",
        "agent_id": "executive_summary_generator",
        "handler": _run_daily_brief_handler,
        "prompt": (
            "Genera el briefing matutino del dia de hoy para la organizacion configurada. "
            f"Faltan {days_to_election()} dias para las elecciones. "
            "Incluye: resumen de actividad en redes sociales (sentimiento, menciones clave, crisis detectadas), "
            "agenda del dia, temas trending relevantes, y recomendaciones estrategicas. "
            "Se conciso y accionable."
        ),
        "schedule_hour": 6,  # 6 AM Colombia (UTC-5 = 11 UTC)
        "schedule_minute": 0,
        "interval_hours": 24,
    },
    {
        "id": "compliance_audit",
        "name": "Auditoria de Compliance",
        "agent_id": "legal_compliance_checker",
        "prompt": (
            "Realiza una auditoria rapida de compliance de las comunicaciones recientes de la campana. "
            "Verifica que los mensajes enviados en las ultimas 24 horas cumplen con la normativa electoral colombiana. "
            "Reporta cualquier riesgo o violacion potencial."
        ),
        "schedule_hour": 8,
        "schedule_minute": 0,
        "interval_hours": 24,
    },
    {
        "id": "calendar_check",
        "name": "Revision de Calendario y Agenda",
        "agent_id": "calendar_manager",
        "prompt": (
            "Genera el BRIEFING DE AGENDA del dia de hoy. "
            "1. Usa get_daily_agenda() para ver los eventos programados. "
            "2. Usa get_upcoming_events(3) para ver los proximos 3 dias. "
            "3. Usa web_search para identificar eventos politicos externos relevantes hoy "
            "(debates, sesiones del congreso, ruedas de prensa, fechas limite electorales). "
            "4. Si detectas eventos externos importantes, crealos con create_event(). "
            "5. Verifica conflictos y genera alertas tempranas sobre oportunidades o riesgos. "
            f"Faltan {days_to_election()} dias para las elecciones."
        ),
        "schedule_hour": 7,
        "schedule_minute": 0,
        "interval_hours": 24,
    },
    {
        "id": "weight_adjustment",
        "name": "Ajuste de Pesos Estrategicos",
        "agent_id": "feedback_synthesizer",
        "prompt": (
            "Analiza los resultados de las ultimas 24 horas de la campana digital. "
            "Basandote en los datos de sentimiento, engagement y menciones, "
            "sugiere ajustes en la estrategia de comunicacion: "
            "que temas reforzar, cuales bajar, que tono usar, y recomendaciones de horarios de publicacion."
        ),
        "schedule_hour": 22,  # 10 PM revision nocturna
        "schedule_minute": 0,
        "interval_hours": 24,
    },
    {
        "id": "legal_scan",
        "name": "Escaneo Juridico",
        "agent_id": "legal_agent",
        "prompt": (
            "Realiza un escaneo del panorama juridico actual que afecta a la organizacion configurada. "
            "Usa legal_get_alerts para ver alertas recientes y legal_risk_summary para el panorama de riesgo. "
            "Genera un reporte conciso con: alertas criticas, normas nuevas relevantes, "
            "estado de casos activos y recomendaciones para el equipo legal."
        ),
        "schedule_hour": 7,
        "schedule_minute": 30,
        "interval_hours": 12,  # Cada 12 horas
    },
    {
        "id": "fiscal_daily_scan",
        "name": "Escaneo Fiscal Diario",
        "agent_id": "fiscal_control",
        "prompt": (
            "Realiza el escaneo fiscal diario de contratacion publica colombiana. "
            "Usa secop_recent_contracts para obtener los contratos de las ultimas 24 horas. "
            "Identifica los contratos mas relevantes por valor, modalidad o entidad. "
            "Busca patrones de fraccionamiento, contratistas recurrentes y contratacion directa excesiva. "
            "Para los hallazgos relevantes, crea alertas fiscales con la severidad apropiada. "
            "Genera un resumen ejecutivo del panorama de contratacion del dia."
        ),
        "schedule_hour": 7,
        "schedule_minute": 30,
        "interval_hours": 24,
    },
    {
        "id": "budget_daily_scan",
        "name": "Snapshot Presupuesto Nacional",
        "agent_id": "budget_monitor",
        "handler": _run_budget_scan_handler,
        "prompt": "(handler) snapshot PGN xjxk-qhsc + anomalias",
        "schedule_hour": 6,
        "schedule_minute": 35,  # +5min vs tick fiscal 6:30
        "interval_hours": 24,
    },
    {
        "id": "candidate_fiscal_correlator",
        "name": "Correlator Candidato↔Fiscal",
        "agent_id": "candidate_fiscal_correlator",
        "handler": _run_correlator_handler,
        "prompt": "(handler) co-mencion entidades/NITs por candidato",
        "schedule_hour": 5,
        "schedule_minute": 15,
        "interval_hours": 6,
    },
    {
        "id": "dian_sync_daily",
        "name": "Sync DIAN/Procuraduría/Contraloría",
        "agent_id": "dian_sync_daily",
        "handler": _run_dian_sync_handler,
        "prompt": "(handler) sync catálogo PSE + sanciones",
        "schedule_hour": 4,
        "schedule_minute": 0,
        "interval_hours": 24,
    },
    {
        "id": "legal_norm_radar",
        "name": "Radar de Normas Oficiales (SUIN)",
        "agent_id": "legal_norm_radar",
        "handler": _run_norm_radar_handler,
        "prompt": "(handler) descubre normas oficiales SUIN-Juriscol + ingesta RAG por especialidad",
        "schedule_hour": 5,
        "schedule_minute": 30,
        "interval_hours": 24,
    },
    {
        "id": "fiscal_weekly_cross_ref",
        "name": "Cruce Semanal de Contratistas",
        "agent_id": "fiscal_control",
        "prompt": (
            "Realiza el analisis semanal de cruce de contratistas. "
            "Usa fiscal_get_stats para ver las estadisticas de la semana. "
            "Identifica los top 5 contratistas mas activos por numero de contratos. "
            "Para cada uno, usa fiscal_cross_reference para detectar anomalias. "
            "Reporta hallazgos de fraccionamiento, puerta giratoria o concentracion de contratos."
        ),
        "schedule_hour": 9,
        "schedule_minute": 0,
        "interval_hours": 168,  # Semanal
    },
    {
        "id": "daily_strategy",
        "name": "Estrategia Diaria (Cerebro Central)",
        "agent_id": "cerebro_central",
        "prompt": (
            f"Genera la ESTRATEGIA DE COMUNICACION PARA HOY {datetime.now().strftime('%d/%m/%Y')}. "
            f"Faltan {days_to_election()} dias para las elecciones. "
            "Usa get_daily_inputs() PRIMERO para obtener el contexto completo del dia. "
            "Luego genera el DOCUMENTO DE ESTRATEGIA DIARIA completo con las 6 secciones: "
            "1) Semaforo del dia, 2) Top 3 temas, 3) Lineas rojas, "
            "4) Agenda de publicacion por bloques horarios, "
            "5) Directivas por agente (Escritor, Video, Radar, Crisis, Analista), "
            "6) Tono general del dia. "
            "Al finalizar, usa publish_strategy() para guardar la estrategia."
        ),
        "schedule_hour": 5,
        "schedule_minute": 30,
        "interval_hours": 24,
        "timeout": 900,  # cerebro_central produce 6 secciones + tools — 5min era poco
    },
    {
        "id": "weekly_video_strategy",
        "name": "Estrategia de Video Semanal",
        "agent_id": "video_director",
        "prompt": (
            "Genera el PLAN DE VIDEO SEMANAL para la organizacion configurada. "
            "1. Usa get_strategy_directives() para alinear con la estrategia general. "
            "2. Usa web_search para identificar tendencias y formatos virales actuales. "
            "3. Usa get_trending_hooks() para revisar ganchos disponibles. "
            "4. Planifica los videos de la semana: "
            "   - YouTube: 3-4 videos (1 largo + 2-3 shorts). "
            "   - TikTok: 7-10 videos (1-2 por dia). "
            "   - Instagram Reels: 5-7 videos. "
            "5. Para cada video crea un brief con create_video_brief(). "
            "Incluye guiones completos, ganchos, shot lists y sugerencias de musica."
        ),
        "schedule_hour": 8,
        "schedule_minute": 0,
        "interval_hours": 168,  # Semanal (lunes)
        "timeout": 900,  # video_director planifica 15+ piezas con shot lists y guiones
    },
    {
        "id": "daily_content_generation",
        "name": "Generacion de Contenido Diario",
        "agent_id": "content_writer",
        "prompt": (
            f"Genera el contenido del dia {datetime.now().strftime('%d/%m/%Y')} para todas las plataformas. "
            f"Faltan {days_to_election()} dias para las elecciones. "
            "1. PRIMERO usa get_strategy_directives() para leer la estrategia del dia. "
            "2. Usa get_content_calendar() para ver que ya esta programado. "
            "3. Usa web_search para contexto de noticias actuales. "
            "4. Genera borradores para CADA plataforma segun las cuotas diarias: "
            "   X: 4-6 posts, Instagram: 1-2 posts + stories, TikTok: 1-2 guiones de video, "
            "   LinkedIn: 1 post profundo, Facebook: 2-3 posts. "
            "5. Usa create_draft_post() para cada pieza de contenido. "
            "Adapta el tono y formato a cada plataforma. Incluye sugerencias de media y hashtags."
        ),
        "schedule_hour": 6,
        "schedule_minute": 30,
        "interval_hours": 24,
        "timeout": 900,  # content_writer crea ~15 piezas para 5 plataformas
    },
    {
        "id": "weekly_strategic_report",
        "name": "Reporte Estrategico Semanal",
        "agent_id": "analyst_reporter",
        "prompt": (
            "Genera el REPORTE ESTRATEGICO SEMANAL de la organizacion configurada. "
            "1. Usa social_get_stats para obtener metricas de sentimiento y engagement. "
            "2. Usa social_get_comments para revisar las menciones mas relevantes de la semana. "
            "3. Usa google_trends para analizar tendencias de busqueda sobre los temas de campana. "
            "4. Usa get_strategy_directives() para revisar la estrategia vigente. "
            "5. Genera un reporte completo con: resumen ejecutivo, tendencias de sentimiento (7 dias), "
            "contenido de mejor rendimiento, analisis de temas, recomendaciones estrategicas "
            "para la proxima semana, y metricas clave. "
            f"Faltan {days_to_election()} dias para las elecciones."
        ),
        "schedule_hour": 18,  # Viernes 6 PM
        "schedule_minute": 0,
        "interval_hours": 168,  # Semanal
        "timeout": 900,  # analyst_reporter genera reporte profundo con varias tools
    },
]

# Track last run time per job and next run.
# Estado persistido en Mongo (scheduler_state) para sobrevivir restarts:
# si el contenedor reinicia después de la hora programada del día sin haber
# corrido todavía, el catch-up dispara el job inmediatamente en vez de
# saltarlo a mañana (perdiendo el día).
_job_state: dict[str, dict] = {}
_state_loaded_from_db = False


async def _load_state_from_db() -> None:
    """Hidrata _job_state desde Mongo. Llamar una vez al boot.

    Bootstrap: si no hay state para `daily_brief` pero ya existe un brief
    de hoy en `daily_briefs`, asumimos que ya corrió hoy y registramos
    last_run apropiado. Evita catch-up espurio en el primer despliegue.
    """
    global _state_loaded_from_db
    try:
        from db import get_db
        db = get_db()
        if db is None:
            return
        cursor = db["scheduler_state"].find({})
        async for doc in cursor:
            jid = doc.get("job_id")
            if not jid:
                continue
            _job_state[jid] = {
                "last_run": doc.get("last_run"),
                "next_run": doc.get("next_run"),
                "last_status": doc.get("last_status"),
            }
        _state_loaded_from_db = True

        # Bootstrap daily_brief desde daily_briefs si no había state.
        if "daily_brief" not in _job_state:
            today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            today_brief = await db["daily_briefs"].find_one(
                {"date": today_iso}, {"created_at": 1}
            )
            if today_brief and today_brief.get("created_at"):
                last_run = today_brief["created_at"]
                _job_state["daily_brief"] = {"last_run": last_run, "next_run": None}
                await _save_job_state_to_db("daily_brief", _job_state["daily_brief"])
                logger.info(f"Bootstrap daily_brief: last_run={last_run} (desde daily_briefs)")

        logger.info(f"Scheduler state hidratado desde Mongo: {list(_job_state.keys())}")
    except Exception as e:
        logger.warning(f"No se pudo cargar scheduler_state desde Mongo: {e}")


async def _save_job_state_to_db(jid: str, state: dict) -> None:
    """Persiste el estado de un job tras una ejecución."""
    try:
        from db import get_db
        db = get_db()
        if db is None:
            return
        await db["scheduler_state"].update_one(
            {"job_id": jid},
            {"$set": {"job_id": jid, **state, "updated_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True,
        )
    except Exception as e:
        logger.warning(f"No se pudo persistir scheduler_state[{jid}]: {e}")


def _init_job_state():
    """Inicializa next_run de cada job. Llamar después de _load_state_from_db.

    Lógica catch-up:
    - Si hay last_run en estado: next_run = last_run + interval (puede caer en
      el pasado → el loop principal lo dispara inmediatamente).
    - Si no hay last_run: usa la hora programada de hoy. Si ya pasó, dispara
      ahora (catch-up del día) en vez de saltar a mañana.
    """
    now = datetime.now(timezone.utc)
    colombia_offset = timedelta(hours=-5)

    for job in JOBS:
        jid = job["id"]
        existing = _job_state.get(jid)
        if existing and existing.get("next_run"):
            continue

        last_run_str = (existing or {}).get("last_run")
        if last_run_str:
            try:
                last_run = datetime.fromisoformat(last_run_str)
                next_run_utc = last_run + timedelta(hours=job["interval_hours"])
                _job_state[jid] = {
                    "last_run": last_run_str,
                    "next_run": next_run_utc.isoformat(),
                    "last_status": (existing or {}).get("last_status"),
                }
                continue
            except ValueError:
                pass  # cae al cálculo por hora programada

        colombia_now = now + colombia_offset
        target = colombia_now.replace(
            hour=job["schedule_hour"],
            minute=job["schedule_minute"],
            second=0,
            microsecond=0,
        )
        if target <= colombia_now:
            # Ya pasó la hora hoy: si el job es daily (interval >= 24h) y no ha
            # corrido hoy, dispara ahora (catch-up). Si es sub-diario, igual
            # vamos al próximo slot natural.
            if job["interval_hours"] >= 24:
                next_run_utc = now  # dispara en el primer tick del loop
            else:
                target += timedelta(hours=job["interval_hours"])
                next_run_utc = target - colombia_offset
        else:
            next_run_utc = target - colombia_offset

        _job_state[jid] = {
            "last_run": (existing or {}).get("last_run"),
            "next_run": next_run_utc.isoformat() if isinstance(next_run_utc, datetime) else next_run_utc,
        }


def get_scheduler_status() -> dict:
    """Retorna el estado de todos los jobs para el frontend (enriquecido)."""
    _init_job_state()
    jobs = []
    for job in JOBS:
        state = _job_state.get(job["id"], {})
        jobs.append({
            "id": job["id"],
            "name": job["name"],
            "agent_id": job["agent_id"],
            "interval_hours": job["interval_hours"],
            "schedule_hour": job["schedule_hour"],
            "schedule_minute": job["schedule_minute"],
            "next_run": state.get("next_run"),
            "last_run": state.get("last_run"),
            "last_status": state.get("last_status"),
        })
    return {
        "jobs": jobs,
        "total_jobs": len(jobs),
        "days_to_election": days_to_election(),
    }


def get_scheduler_history(limit: int = 10) -> list[dict]:
    """Retorna las ejecuciones recientes del scheduler."""
    scheduler_agent_ids = {j["agent_id"] for j in JOBS}
    activities = get_activities(hours=72, limit=200)
    scheduler_activities = [
        a for a in activities
        if a.get("agent_id") in scheduler_agent_ids
        or any(a.get("action", "").startswith(j["id"]) for j in JOBS)
    ]
    return scheduler_activities[:limit]


async def _execute_handler_job(job: dict) -> dict:
    """Ejecuta un job con handler custom (sin orchestrator/agente LLM).
    Replica la telemetria + activity log del path agente para consistencia en la UI."""
    job_id = job["id"]
    job_name = job["name"]
    handler = job["handler"]

    activity = create_activity(
        agent_id=job_id,
        agent_name=job_name,
        action=f"{job_id}_trigger",
        metadata={"job_id": job_id, "job_name": job_name, "handler": True},
    )

    emit_event({
        "type": "activity_update",
        "agent_id": job_id,
        "agent_name": job_name,
        "activity_id": activity["id"],
        "action": job_name,
        "status": "running",
    })

    emit_event({
        "type": "scheduler_task",
        "agent_id": job_id,
        "agent_name": job_name,
        "task_name": job_name,
    })

    job_timeout = int(job.get("timeout", 600))
    try:
        result = await asyncio.wait_for(handler(), timeout=job_timeout)

        result_dict = result if isinstance(result, dict) else {"result": str(result)}
        completed = complete_activity(
            activity["id"],
            status="success",
            result=result_dict,
        )

        emit_event({
            "type": "activity_update",
            "agent_id": job_id,
            "agent_name": job_name,
            "activity_id": activity["id"],
            "action": job_name,
            "status": "success",
            "duration_ms": completed["duration_ms"] if completed else None,
        })

        return {"status": "success", **result_dict}

    except asyncio.TimeoutError:
        error_msg = f"Job timeout after {job_timeout}s"
        complete_activity(activity["id"], status="error", error=error_msg)

        emit_event({
            "type": "activity_update",
            "agent_id": job_id,
            "agent_name": job_name,
            "activity_id": activity["id"],
            "action": job_name,
            "status": "error",
            "error": error_msg,
        })

        emit_event({
            "type": "alert_created",
            "agent_id": job_id,
            "agent_name": job_name,
            "context": f"Job programado '{job_name}' fallo: {error_msg[:200]}",
        })

        return {"status": "error", "error": error_msg}

    except Exception as e:
        error_msg = str(e)
        complete_activity(activity["id"], status="error", error=error_msg)

        emit_event({
            "type": "activity_update",
            "agent_id": job_id,
            "agent_name": job_name,
            "activity_id": activity["id"],
            "action": job_name,
            "status": "error",
            "error": error_msg,
        })

        emit_event({
            "type": "alert_created",
            "agent_id": job_id,
            "agent_name": job_name,
            "context": f"Job programado '{job_name}' fallo: {error_msg[:200]}",
        })

        return {"status": "error", "error": error_msg}


async def _execute_job(job: dict, orchestrator) -> dict:
    """Ejecuta un job del scheduler via el orquestador (o handler custom si aplica)."""
    if job.get("handler"):
        return await _execute_handler_job(job)

    agent_id = job["agent_id"]
    agent = orchestrator.get_agent(agent_id)
    if not agent:
        return {"error": f"Agente {agent_id} no encontrado"}

    # Refresh prompt with current days_to_election
    prompt = job["prompt"]
    if "daily_brief" == job["id"]:
        prompt = (
            f"Genera el briefing matutino del dia {datetime.now().strftime('%d/%m/%Y')} "
            f"para la organizacion configurada. "
            f"Faltan {days_to_election()} dias para las elecciones. "
            "Incluye: resumen de actividad en redes sociales (sentimiento, menciones clave, crisis detectadas), "
            "agenda del dia, temas trending relevantes, y recomendaciones estrategicas. "
            "Se conciso y accionable."
        )

    # Create activity record
    activity = create_activity(
        agent_id=agent_id,
        agent_name=agent.name,
        action=f"{job['id']}_trigger",
        metadata={"job_id": job["id"], "job_name": job["name"]},
    )

    # Emit telemetry: activity started
    emit_event({
        "type": "activity_update",
        "agent_id": agent_id,
        "agent_name": agent.name,
        "activity_id": activity["id"],
        "action": job["name"],
        "status": "running",
    })

    # Also emit scheduler_task event
    emit_event({
        "type": "scheduler_task",
        "agent_id": agent_id,
        "agent_name": agent.name,
        "task_name": job["name"],
    })

    # Timeout configurable por job (default 600s). Algunos jobs pesados (cerebro_central,
    # content_writer, video_director, weekly_strategic_report) producen documentos largos
    # con varias rondas de tools y se quedaban cortos en 300s.
    job_timeout = int(job.get("timeout", 600))
    try:
        response = await asyncio.wait_for(
            orchestrator.run_agent(
                agent_id=agent_id,
                user_message=prompt,
                # Worker scheduler — partición "system" para que las memorias
                # del cron no se mezclen con las de usuarios reales ni con
                # LEGACY_USER_ID (fix 2026-05).
                user_id="__system_scheduler__",
            ),
            timeout=job_timeout,
        )

        # Estimate tokens (rough: 1 token per 4 chars)
        tokens_est = len(prompt) // 4 + len(response) // 4

        completed = complete_activity(
            activity["id"],
            status="success",
            result={"response_length": len(response), "preview": response[:500]},
            tokens_used=tokens_est,
        )

        emit_event({
            "type": "activity_update",
            "agent_id": agent_id,
            "agent_name": agent.name,
            "activity_id": activity["id"],
            "action": job["name"],
            "status": "success",
            "duration_ms": completed["duration_ms"] if completed else None,
            "tokens_used": tokens_est,
        })

        return {"status": "success", "response_length": len(response)}

    except asyncio.TimeoutError:
        error_msg = f"Job timeout after {job_timeout}s"
        complete_activity(activity["id"], status="error", error=error_msg)

        emit_event({
            "type": "activity_update",
            "agent_id": agent_id,
            "agent_name": agent.name,
            "activity_id": activity["id"],
            "action": job["name"],
            "status": "error",
            "error": error_msg,
        })

        emit_event({
            "type": "alert_created",
            "agent_id": agent_id,
            "agent_name": agent.name if agent else agent_id,
            "context": f"Job programado '{job['name']}' fallo: {error_msg[:200]}",
        })

        return {"status": "error", "error": error_msg}

    except Exception as e:
        error_msg = str(e)
        complete_activity(activity["id"], status="error", error=error_msg)

        emit_event({
            "type": "activity_update",
            "agent_id": agent_id,
            "agent_name": agent.name,
            "activity_id": activity["id"],
            "action": job["name"],
            "status": "error",
            "error": error_msg,
        })

        emit_event({
            "type": "alert_created",
            "agent_id": agent_id,
            "agent_name": agent.name if agent else agent_id,
            "context": f"Job programado '{job['name']}' fallo: {error_msg[:200]}",
        })

        return {"status": "error", "error": error_msg}


async def scheduler_loop(orchestrator):
    """
    Background loop: revisa cada minuto si algun job debe ejecutarse.
    Usa el patron de collection_loop pero con schedule-based triggers.
    Estado persistido en Mongo (`scheduler_state`) → catch-up tras restart.
    """
    logger.info("Loop iniciado. Cargando estado persistido…")
    await _load_state_from_db()
    _init_job_state()
    for job in JOBS:
        state = _job_state[job["id"]]
        logger.info(
            f"  - {job['name']} (agente: {job['agent_id']}, "
            f"last: {state.get('last_run')}, next: {state.get('next_run')})"
        )

    await asyncio.sleep(30)  # Espera inicial para que todo arranque

    while True:
        try:
            now = datetime.now(timezone.utc)

            for job in JOBS:
                jid = job["id"]
                state = _job_state.get(jid, {})
                next_run_str = state.get("next_run")

                if not next_run_str:
                    continue

                next_run = datetime.fromisoformat(next_run_str)
                if now >= next_run:
                    logger.info(f"Ejecutando: {job['name']}")
                    result = await _execute_job(job, orchestrator)
                    logger.info(f"{job['name']} -> {result.get('status', 'unknown')}")

                    # Schedule next run
                    interval = timedelta(hours=job["interval_hours"])
                    new_next = next_run + interval
                    # If we're very behind, jump to the next future occurrence
                    while new_next <= now:
                        new_next += interval

                    new_state = {
                        "last_run": now.isoformat(),
                        "next_run": new_next.isoformat(),
                        "last_status": result.get("status", "unknown"),
                    }
                    _job_state[jid] = new_state
                    await _save_job_state_to_db(jid, new_state)

        except Exception as e:
            logger.error(f"Error en loop: {e}", exc_info=True)

        await asyncio.sleep(60)  # Check every minute
