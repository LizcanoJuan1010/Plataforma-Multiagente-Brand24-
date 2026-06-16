"""
PalomaOS - Conexion a MongoDB Atlas.
Usa motor (async driver). Si MONGODB_URI no esta configurado, get_db() retorna None
y los modulos de storage usan fallback a JSON local.

IMPORTANTE (multi-loop): Motor ata el cliente al event loop donde se crea.
Workers corren en hilos con sus propios loops (workers/background.py), por eso
mantenemos un cliente por loop, creado lazy via connect_db() dentro de ese loop.
"""
import asyncio
import threading
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING

from config import MONGODB_URI, MONGODB_DB_NAME

# Cache de (loop_id -> (weakref_loop, client)). Weakref permite GC del loop
# y detectar loops cerrados sin aferrar memoria.
import weakref
_clients: dict[int, tuple] = {}  # {id(loop): (loop_ref, client)}
_lock = threading.Lock()


def _loop_key() -> tuple[int | None, object | None]:
    """Devuelve (id(loop), loop). (None, None) si no hay loop corriendo."""
    try:
        loop = asyncio.get_running_loop()
        return id(loop), loop
    except RuntimeError:
        return None, None


def _purge_stale() -> int:
    """Limpia entradas de loops cerrados o GC'd. Devuelve cuantas purgó."""
    purged = 0
    with _lock:
        for k in list(_clients.keys()):
            loop_ref, client = _clients[k]
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                try:
                    client.close()
                except Exception:
                    pass
                del _clients[k]
                purged += 1
    return purged


async def connect_db() -> None:
    """Inicializa el cliente Motor atado al event loop que invoca esta función.
    Idempotente: si ya hay cliente vivo para este loop, no hace nada.
    Purga entradas de loops cerrados antes de crear.
    """
    if not MONGODB_URI:
        print("[MongoDB] MONGODB_URI no configurado — usando storage JSON local")
        return
    key, loop = _loop_key()
    if key is None:
        print("[MongoDB] connect_db llamado fuera de un event loop — ignorado")
        return

    _purge_stale()

    with _lock:
        existing = _clients.get(key)
        if existing:
            existing_loop = existing[0]() if existing[0] else None
            if existing_loop is loop and not loop.is_closed():
                return  # ya conectado en este loop
            # Stale (id reusado o loop cerrado) — purgar
            try: existing[1].close()
            except Exception: pass
            _clients.pop(key, None)
        try:
            client = AsyncIOMotorClient(
                MONGODB_URI,
                maxPoolSize=25,
                minPoolSize=2,
                serverSelectionTimeoutMS=5000,
                # Resiliencia anti-saturación del pool (causa de los cuelgues del
                # dashboard): si un request HTTP hace timeout y aborta, su query
                # seguía corriendo en el server acaparando una conexión hasta
                # agotar el pool. socketTimeoutMS mata la operación colgada y
                # libera la conexión; waitQueueTimeoutMS hace que un request falle
                # rápido (y muestre error) en vez de colgarse si el pool está lleno.
                socketTimeoutMS=20000,
                connectTimeoutMS=8000,
                waitQueueTimeoutMS=8000,
                retryReads=True,
                io_loop=loop,
            )
            _clients[key] = (weakref.ref(loop), client)
        except Exception as e:
            print(f"[MongoDB] No se pudo crear cliente (loop={key}): {e}")
            return
    try:
        await client.admin.command("ping")
        print(f"[MongoDB] Conectado (loop={key}, db={MONGODB_DB_NAME})")
    except Exception as e:
        print(f"[MongoDB] Ping fallo (loop={key}): {e} — usando storage JSON local")
        with _lock:
            _clients.pop(key, None)


async def close_db() -> None:
    """Cierra el cliente asociado al loop actual."""
    key, _ = _loop_key()
    if key is None:
        return
    with _lock:
        entry = _clients.pop(key, None)
    if entry:
        try: entry[1].close()
        except Exception: pass
        print(f"[MongoDB] Conexion cerrada (loop={key})")


def get_db() -> AsyncIOMotorDatabase | None:
    """Retorna la DB atada al event loop actual, o None si no hay conexión/loop.
    Si la entrada cached corresponde a un loop distinto (id reusado), devuelve None
    para forzar reconnect."""
    key, loop = _loop_key()
    if key is None:
        return None
    entry = _clients.get(key)
    if entry is None:
        return None
    cached_loop = entry[0]() if entry[0] else None
    if cached_loop is not loop or (loop is not None and loop.is_closed()):
        return None  # stale — caller debe reconectar
    return entry[1][MONGODB_DB_NAME]


def get_clients_stats() -> dict:
    """Para observabilidad: cuántos clientes Mongo hay cacheados."""
    with _lock:
        alive = 0
        stale = 0
        for k, (loop_ref, _) in _clients.items():
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                stale += 1
            else:
                alive += 1
        return {"total_cached": len(_clients), "alive": alive, "stale": stale}


async def ensure_indexes() -> None:
    """Crea indices para todas las colecciones (idempotente)."""
    _db = get_db()
    if _db is None:
        return

    # memories
    col = _db["memories"]
    await col.create_index(
        [("agent_id", ASCENDING), ("hash", ASCENDING)],
        unique=True, name="agent_hash_unique",
    )
    await col.create_index(
        [("agent_id", ASCENDING), ("score", DESCENDING), ("timestamp", DESCENDING)],
        name="agent_score_ts",
    )

    # conversations (multi-tenant: scoped by user_id)
    col = _db["conversations"]
    await col.create_index(
        [("user_id", ASCENDING), ("agent_id", ASCENDING), ("id", ASCENDING)],
        unique=True, name="user_agent_conv_unique",
    )
    await col.create_index(
        [("user_id", ASCENDING), ("agent_id", ASCENDING), ("updated_at", DESCENDING)],
        name="user_agent_updated",
    )

    # alerts
    col = _db["alerts"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")
    await col.create_index(
        [("read", ASCENDING), ("timestamp", DESCENDING)],
        name="read_ts",
    )

    # wa_group_messages
    col = _db["wa_group_messages"]
    await col.create_index(
        [("group_jid", ASCENDING), ("date", ASCENDING), ("timestamp", ASCENDING)],
        name="group_date_ts",
    )

    # wa_chatbot_messages
    col = _db["wa_chatbot_messages"]
    await col.create_index(
        [("phone", ASCENDING), ("timestamp", ASCENDING)],
        name="phone_ts",
    )

    # wa_polls
    col = _db["wa_polls"]
    await col.create_index([("poll_id", ASCENDING)], unique=True, name="poll_unique")

    # wa_poll_votes
    col = _db["wa_poll_votes"]
    await col.create_index(
        [("poll_id", ASCENDING), ("voter", ASCENDING)],
        unique=True, name="poll_voter_unique",
    )

    # wa_audit
    col = _db["wa_audit"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")

    # wa_crisis_alerts
    col = _db["wa_crisis_alerts"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")

    # wa_monitored_groups
    col = _db["wa_monitored_groups"]
    await col.create_index([("jid", ASCENDING)], unique=True, name="jid_unique")

    # monitor_items
    col = _db["monitor_items"]
    await col.create_index(
        [("content_hash", ASCENDING)],
        unique=True, name="content_hash_unique",
    )
    await col.create_index(
        [("score", DESCENDING), ("collected_at", DESCENDING)],
        name="score_collected",
    )
    await col.create_index(
        [("tier3_analyzed", ASCENDING), ("score", DESCENDING)],
        name="pending_analysis",
    )

    # monitor_digests
    col = _db["monitor_digests"]
    await col.create_index(
        [("created_at", DESCENDING)],
        name="created_desc",
    )

    # monitor_alerts (alerts generated by proactive monitor)
    col = _db["monitor_alerts"]
    await col.create_index([("created_at", DESCENDING)], name="created_desc")
    await col.create_index(
        [("severity", ASCENDING), ("created_at", DESCENDING)],
        name="severity_created",
    )
    try:
        await col.create_index(
            [("title", "text"), ("message", "text")],
            name="monitor_alerts_text",
            default_language="spanish",
        )
    except Exception:
        pass

    # profiles (AI political profiling cache)
    col = _db["profiles"]
    await col.create_index(
        [("record_id", ASCENDING)],
        unique=True, name="record_id_unique",
    )
    await col.create_index(
        [("updated_at", DESCENDING)],
        name="updated_desc",
    )
    await col.create_index(
        [("score_influencia", DESCENDING)],
        name="influence_desc",
    )

    # daily_briefs
    col = _db["daily_briefs"]
    await col.create_index([("date", DESCENDING)], name="date_desc")
    await col.create_index([("id", ASCENDING)], unique=True, name="brief_id_unique")

    # daily_brief_subscribers
    col = _db["daily_brief_subscribers"]
    await col.create_index([("email", ASCENDING)], unique=True, name="email_unique")
    await col.create_index([("id", ASCENDING)], unique=True, name="sub_id_unique")

    # brief_email_outbox: queue persistente de envíos de email del brief.
    # Garantiza idempotencia (un sólo envío por brief+email) y permite reintento.
    col = _db["brief_email_outbox"]
    await col.create_index(
        [("brief_id", ASCENDING), ("email", ASCENDING)],
        unique=True,
        name="brief_email_unique",
    )
    await col.create_index([("status", ASCENDING), ("next_attempt_at", ASCENDING)], name="status_next")
    await col.create_index([("created_at", DESCENDING)], name="outbox_created")

    # brief_delivery_log: log append-only de cada intento de entrega del brief
    # (Telegram). Email se trackea en brief_email_outbox.
    col = _db["brief_delivery_log"]
    await col.create_index([("brief_id", ASCENDING), ("attempted_at", DESCENDING)], name="brief_attempts")
    await col.create_index([("attempted_at", DESCENDING)], name="attempts_desc")

    # scheduler_state: persistencia del estado del scheduler (last_run, next_run)
    # para catch-up tras restart sin perder días.
    col = _db["scheduler_state"]
    await col.create_index([("job_id", ASCENDING)], unique=True, name="job_id_unique")

    # compliance_audit_log
    col = _db["compliance_audit_log"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")
    await col.create_index([("date", DESCENDING)], name="date_desc")

    # calendar_events (custom user events)
    col = _db["calendar_events"]
    await col.create_index([("id", ASCENDING)], unique=True, name="event_id_unique")
    await col.create_index([("date", ASCENDING)], name="event_date_asc")
    await col.create_index([("status", ASCENDING)], name="event_status")

    # agent_activity_log
    col = _db["agent_activity_log"]
    await col.create_index([("started_at", DESCENDING)], name="started_desc")
    await col.create_index(
        [("agent_id", ASCENDING), ("started_at", DESCENDING)],
        name="agent_started",
    )
    await col.create_index([("status", ASCENDING)], name="status_idx")

    # telegram_subscribers
    col = _db["telegram_subscribers"]
    await col.create_index([("chat_id", ASCENDING)], unique=True, name="chat_id_unique")
    await col.create_index([("id", ASCENDING)], unique=True, name="tg_sub_id_unique")
    await col.create_index([("active", ASCENDING)], name="tg_active")

    # telegram_conversations (chat history for orchestrator)
    col = _db["telegram_conversations"]
    await col.create_index(
        [("chat_id", ASCENDING)],
        unique=True, name="tg_conv_chat_unique",
    )

    # chat_jobs (resumable chat orchestrator jobs)
    col = _db["chat_jobs"]
    await col.create_index([("job_id", ASCENDING)], unique=True, name="chat_job_id_unique")
    await col.create_index(
        [("user_id", ASCENDING), ("created_at", DESCENDING)],
        name="chat_user_created",
    )
    await col.create_index([("status", ASCENDING)], name="chat_status")
    # TTL: auto-borrar jobs después de 7 días (cleanup hard).
    try:
        await col.create_index(
            [("created_at", ASCENDING)],
            name="chat_jobs_ttl",
            expireAfterSeconds=7 * 24 * 3600,
        )
    except Exception:
        pass

    # --- Text indexes for RAG (Spanish stemming) ---

    col = _db["monitor_items"]
    try:
        await col.create_index(
            [("title", "text"), ("summary", "text")],
            name="monitor_items_text",
            default_language="spanish",
        )
    except Exception:
        pass  # Text index may already exist

    col = _db["profiles"]
    try:
        await col.create_index(
            [("nombre", "text"), ("partido", "text"), ("cargo", "text")],
            name="profiles_text",
            default_language="spanish",
        )
    except Exception:
        pass

    col = _db["alerts"]
    try:
        await col.create_index(
            [("title", "text"), ("message", "text")],
            name="alerts_text",
            default_language="spanish",
        )
    except Exception:
        pass

    # --- Indexes for social media comments (when migrated to MongoDB) ---
    col = _db["social_comments"]
    await col.create_index(
        [("timestamp", DESCENDING)],
        name="ts_desc",
    )
    await col.create_index(
        [("platform", ASCENDING), ("timestamp", DESCENDING)],
        name="platform_ts",
    )
    await col.create_index(
        [("sentiment", ASCENDING), ("timestamp", DESCENDING)],
        name="sentiment_ts",
    )
    await col.create_index(
        [("source_type", ASCENDING), ("timestamp", DESCENDING)],
        name="source_type_ts",
    )
    await col.create_index(
        [("relevance_score", DESCENDING)],
        name="relevance_desc",
    )
    await col.create_index(
        [("engagement_score", DESCENDING)],
        name="engagement_desc",
    )
    await col.create_index(
        [("reach_estimate", DESCENDING)],
        name="reach_desc",
    )
    await col.create_index(
        [("entities", ASCENDING), ("timestamp", DESCENDING)],
        name="entities_ts",
    )
    await col.create_index(
        [("entities", ASCENDING), ("relevance_score", DESCENDING)],
        name="entities_relevance",
    )
    await col.create_index(
        [("collected_at", DESCENDING)],
        name="collected_desc_social",
    )
    # Compound: el dashboard de redes filtra collected_at + platform/source_type/
    # entities/sentiment. Sin estos, Mongo caía a collected_desc_social y
    # filtraba el resto en memoria.
    await col.create_index(
        [("collected_at", DESCENDING), ("platform", ASCENDING)],
        name="collected_platform",
    )
    await col.create_index(
        [("collected_at", DESCENDING), ("source_type", ASCENDING)],
        name="collected_sourcetype",
    )
    await col.create_index(
        [("collected_at", DESCENDING), ("entities", ASCENDING)],
        name="collected_entities",
    )
    await col.create_index(
        [("collected_at", DESCENDING), ("sentiment", ASCENDING)],
        name="collected_sentiment",
    )

    # --- Presence scores ---
    col = _db["presence_scores"]
    await col.create_index(
        [("candidate_id", ASCENDING), ("date", DESCENDING)],
        unique=True, name="candidate_date_unique",
    )

    # --- Influencer scores ---
    col = _db["influencer_scores"]
    await col.create_index(
        [("candidate_id", ASCENDING), ("date", DESCENDING), ("score", DESCENDING)],
        name="candidate_date_score",
    )
    await col.create_index(
        [("author", ASCENDING), ("candidate_id", ASCENDING), ("date", DESCENDING)],
        unique=True, name="author_candidate_date_unique",
    )
    await col.create_index(
        [("date", DESCENDING), ("score", DESCENDING)],
        name="date_score",
    )

    # --- Media analysis (agenda setting) ---
    col = _db["media_analysis"]
    await col.create_index([("date", DESCENDING)], unique=True, name="date_unique_media")

    # --- Candidate engagement (official account posts) ---
    col = _db["candidate_engagement"]
    await col.create_index(
        [("candidate_id", ASCENDING), ("platform", ASCENDING), ("post_id", ASCENDING)],
        unique=True, name="candidate_platform_post_unique",
    )
    await col.create_index(
        [("candidate_id", ASCENDING), ("date", DESCENDING)],
        name="candidate_date_eng",
    )
    col = _db["candidate_engagement_daily"]
    await col.create_index(
        [("candidate_id", ASCENDING), ("platform", ASCENDING), ("date", DESCENDING)],
        unique=True, name="candidate_platform_date_unique",
    )
    await col.create_index([("date", DESCENDING)], name="date_desc_eng")

    # --- Interview analyses ---
    col = _db["interview_analyses"]
    await col.create_index(
        [("candidate_id", ASCENDING), ("video_id", ASCENDING)],
        unique=True, name="candidate_video_unique",
    )
    await col.create_index(
        [("candidate_id", ASCENDING), ("analyzed_at", DESCENDING)],
        name="candidate_analyzed",
    )
    # --- Candidate positions ---
    col = _db["candidate_positions"]
    await col.create_index(
        [("candidate_id", ASCENDING), ("topic", ASCENDING)],
        unique=True, name="candidate_topic_unique",
    )
    # --- Electoral nowcasting ---
    col = _db["nowcast_predictions"]
    await col.create_index([("date", DESCENDING)], unique=True, name="date_unique_nowcast")
    col = _db["polling_data"]
    await col.create_index([("date", DESCENDING)], name="date_desc_polls")
    await col.create_index([("source", ASCENDING), ("date", DESCENDING)], name="source_date_polls")

    # --- Indexes for fiscal contracts (when migrated to MongoDB) ---
    col = _db["fiscal_contracts"]
    await col.create_index(
        [("fecha_de_firma", DESCENDING)],
        name="fecha_firma_desc",
    )
    await col.create_index(
        [("nombre_entidad", ASCENDING), ("fecha_de_firma", DESCENDING)],
        name="entidad_fecha",
    )
    await col.create_index(
        [("documento_proveedor", ASCENDING), ("fecha_de_firma", DESCENDING)],
        name="proveedor_fecha",
    )
    await col.create_index(
        [("collected_at", DESCENDING)],
        name="collected_desc",
    )
    await col.create_index(
        [("anomaly_score", DESCENDING)],
        name="anomaly_score_desc",
    )

    # --- Indexes for fiscal alerts ---
    col = _db["fiscal_alerts"]
    await col.create_index(
        [("created_at", DESCENDING)],
        name="created_desc",
    )
    await col.create_index(
        [("severity", ASCENDING), ("created_at", DESCENDING)],
        name="severity_created",
    )

    # --- TTL index for old alerts (auto-expire after 90 days) ---
    col = _db["alerts"]
    try:
        await col.create_index(
            [("created_at_date", ASCENDING)],
            name="alerts_ttl",
            expireAfterSeconds=90 * 86400,
        )
    except Exception:
        pass  # TTL index may already exist or field may not be Date type

    # --- Legal collections ---
    col = _db["legal_alerts"]
    await col.create_index([("fecha", DESCENDING)], name="fecha_desc")
    await col.create_index([("tipo", ASCENDING), ("fecha", DESCENDING)], name="tipo_fecha")

    col = _db["legal_norms"]
    await col.create_index([("fecha_registro", DESCENDING)], name="fecha_reg_desc")

    col = _db["legal_risks"]
    await col.create_index([("fecha_identificacion", DESCENDING)], name="fecha_id_desc")
    await col.create_index([("estado", ASCENDING)], name="estado_idx")

    col = _db["legal_communications"]
    await col.create_index([("fecha_creacion", DESCENDING)], name="fecha_crea_desc")
    await col.create_index([("estado", ASCENDING)], name="estado_idx")

    col = _db["legal_cases"]
    await col.create_index([("fecha_apertura", DESCENDING)], name="fecha_apert_desc")
    await col.create_index([("estado", ASCENDING), ("tipo", ASCENDING)], name="estado_tipo")

    # --- Social sentiment ---
    col = _db["social_sentiment"]
    await col.create_index([("date", DESCENDING)], name="date_desc")

    # --- Social responses ---
    col = _db["social_responses"]
    await col.create_index([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created")

    # --- WhatsApp group messages (migrated from JSON-only) ---
    col = _db["wa_group_messages"]
    await col.create_index(
        [("group_jid", ASCENDING), ("date", ASCENDING)],
        name="group_date",
    )

    # --- WhatsApp chatbot messages ---
    col = _db["wa_chatbot_messages"]
    await col.create_index(
        [("phone", ASCENDING), ("timestamp", ASCENDING)],
        name="phone_ts",
    )

    # --- WhatsApp human overrides ---
    col = _db["wa_human_overrides"]
    await col.create_index([("phone", ASCENDING)], unique=True, name="phone_unique")

    # --- Content drafts ---
    col = _db["content_drafts"]
    await col.create_index([("id", ASCENDING)], unique=True, name="draft_id_unique")
    await col.create_index([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created")
    await col.create_index([("platform", ASCENDING), ("created_at", DESCENDING)], name="platform_created")

    # --- Video briefs ---
    col = _db["video_briefs"]
    await col.create_index([("id", ASCENDING)], unique=True, name="brief_id_unique")
    await col.create_index([("platform", ASCENDING), ("created_at", DESCENDING)], name="platform_created")
    await col.create_index([("status", ASCENDING)], name="status_idx")

    # --- Video generations ---
    col = _db["video_generations"]
    await col.create_index([("id", ASCENDING)], unique=True, name="gen_id_unique")
    await col.create_index([("brief_id", ASCENDING), ("created_at", DESCENDING)], name="brief_created")
    await col.create_index([("status", ASCENDING)], name="gen_status_idx")

    # --- Video weekly plans ---
    col = _db["video_weekly_plans"]
    await col.create_index([("id", ASCENDING)], unique=True, name="plan_id_unique")
    await col.create_index([("week_start", DESCENDING)], name="week_start_desc")

    # --- File uploads metadata ---
    col = _db["file_uploads"]
    await col.create_index([("id", ASCENDING)], unique=True, name="file_id_unique")
    await col.create_index([("uploaded_at", DESCENDING)], name="uploaded_desc")

    # --- Fiscal contractor profiles ---
    col = _db["fiscal_contractor_profiles"]
    await col.create_index([("nit", ASCENDING)], unique=True, name="nit_unique")

    # --- DIAN / sanciones (Procuraduría, Contraloría) ---
    col = _db["dian_pse"]
    await col.create_index([("nit", ASCENDING)], unique=True, name="dian_pse_nit_unique")
    await col.create_index([("synced_at", DESCENDING)], name="dian_pse_synced")

    col = _db["dian_sanctions"]
    await col.create_index([("identifier", ASCENDING)], name="dian_sanc_id")
    await col.create_index(
        [("identifier", ASCENDING), ("source", ASCENDING), ("fecha", DESCENDING)],
        name="dian_sanc_id_src_fecha",
    )

    col = _db["dian_cufe_cache"]
    await col.create_index([("key", ASCENDING)], unique=True, name="dian_cufe_key")
    await col.create_index([("updated_at", DESCENDING)], name="dian_cufe_updated")

    col = _db["dian_rut_cache"]
    await col.create_index([("key", ASCENDING)], unique=True, name="dian_rut_key")
    await col.create_index([("updated_at", DESCENDING)], name="dian_rut_updated")

    col = _db["dian_sync_state"]
    await col.create_index([("started_at", DESCENDING)], name="dian_sync_started")

    # --- Fiscal reports ---
    col = _db["fiscal_reports"]
    await col.create_index([("id", ASCENDING)], unique=True, name="report_id_unique")
    await col.create_index([("created_at", DESCENDING)], name="created_desc")
    await col.create_index([("status", ASCENDING)], name="status_idx")

    # --- Social media settings ---
    col = _db["social_media_settings"]
    await col.create_index([("_id", ASCENDING)], name="settings_id")

    # --- Health Module (Salud360) ---
    col = _db["health_patients"]
    await col.create_index([("user_id", ASCENDING)], unique=True, name="health_patient_user_unique")

    col = _db["health_appointments"]
    await col.create_index([("patient_id", ASCENDING), ("date", ASCENDING)], name="health_appt_idx")

    col = _db["health_exams"]
    await col.create_index([("patient_id", ASCENDING), ("date", DESCENDING)], name="health_exam_idx")

    col = _db["health_prescriptions"]
    await col.create_index([("patient_id", ASCENDING), ("active", ASCENDING)], name="health_meds_idx")

    # --- Support Tickets ---
    col = _db["support_tickets"]
    await col.create_index([("id", ASCENDING)], unique=True, name="ticket_id_unique")
    await col.create_index([("created_at", DESCENDING)], name="ticket_created_desc")
    await col.create_index([("status", ASCENDING), ("created_at", DESCENDING)], name="ticket_status_created")
    await col.create_index([("severity", ASCENDING), ("created_at", DESCENDING)], name="ticket_severity_created")
    await col.create_index([("created_by", ASCENDING)], name="ticket_created_by")

    # --- Financiero ---
    col = _db["financiero_registros"]
    await col.create_index([("fecha", DESCENDING)], name="fin_fecha_desc")
    await col.create_index([("tipo", ASCENDING), ("fecha", DESCENDING)], name="fin_tipo_fecha")
    await col.create_index([("estado", ASCENDING), ("fecha", DESCENDING)], name="fin_estado_fecha")
    await col.create_index([("categoria", ASCENDING), ("fecha", DESCENDING)], name="fin_categoria_fecha")
    await col.create_index([("created_by", ASCENDING)], name="fin_created_by")

    # --- Inteligencia avanzada (Fases 1-3) ---
    col = _db["user_watchlists"]
    await col.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created")
    await col.create_index([("kind", ASCENDING), ("value", ASCENDING)], name="kind_value")

    col = _db["user_saved_searches"]
    await col.create_index([("user_id", ASCENDING), ("scope", ASCENDING)], name="user_scope")
    await col.create_index([("last_used_at", DESCENDING)], name="last_used_desc")

    col = _db["candidate_fiscal_links"]
    await col.create_index([("candidate_id", ASCENDING)], unique=True, name="candidate_unique")
    await col.create_index([("updated_at_dt", DESCENDING)], name="updated_desc")

    col = _db["presupuesto_ejecucion"]
    await col.create_index([("observed_date", DESCENDING)], name="obs_date_desc")
    await col.create_index([("nombre_sector", ASCENDING), ("observed_date", DESCENDING)], name="sector_obs")
    await col.create_index([("codigo_entidad", ASCENDING), ("observed_date", DESCENDING)], name="entidad_obs")
    # TTL: snapshots expiran tras 24 meses (PGN se planea por vigencia bianual)
    try:
        await col.create_index(
            [("observed_at_dt", ASCENDING)],
            name="presup_ttl",
            expireAfterSeconds=730 * 86400,
        )
    except Exception:
        pass

    # --- Registro dinámico de sujetos monitoreados ---
    col = _db["monitoring_subjects"]
    await col.create_index([("slug", ASCENDING)], unique=True, name="subject_slug_unique")
    await col.create_index(
        [("is_active", ASCENDING), ("type", ASCENDING)],
        name="subject_active_type",
    )
    await col.create_index([("is_primary", ASCENDING)], name="subject_primary")

    col = _db["monitoring_objective"]
    await col.create_index([("_id", ASCENDING)], name="objective_id")

    col = _db["monitoring_alert_rules"]
    await col.create_index([("id", ASCENDING)], name="alert_rule_id")
    await col.create_index([("is_active", ASCENDING)], name="alert_rule_active")

    print("[MongoDB] Indices verificados (50+ colecciones + text indexes RAG + intelligence)")
