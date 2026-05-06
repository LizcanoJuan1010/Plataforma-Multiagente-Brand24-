"""
PalomaOS - Telegram Multi-Bot Long Polling Worker.

Arquitectura multi-tenant: una asyncio.Task por bot registrado en
BOT_REGISTRY. Cada task corre su propio `getUpdates` con el token de su bot
y setea el ContextVar `_current_bot_token` antes de cada update — así el
handler responde automáticamente por el bot correcto sin cambios de firma.

Resiliencia:
- Offset persistido per-bot en MongoDB (colección telegram_polling_offsets)
- Backoff exponencial per-bot: si un bot falla no afecta los demás
- 401 (token revocado) detiene solo ese loop y marca last_error en registry
- 409 (webhook conflict) intenta deleteWebhook y reintenta
- CancelledError graceful shutdown per-task

Lifecycle:
- telegram_polling_loop(): compat con app.py startup — arranca TODOS los bots
- start_polling(bot_id): idempotente, arranca un solo bot
- stop_polling(bot_id): cancela la task, persiste offset final
- restart_polling(): re-sincroniza registry vs DB (agrega/quita bots)
- request_shutdown(): detiene todos los loops
"""
import asyncio
from datetime import datetime, timezone

from config import (
    TELEGRAM_POLL_TIMEOUT,
    TELEGRAM_RETRY_DELAY,
    TELEGRAM_MAX_RETRY_DELAY,
)
from clients.telegram_service import (
    BOT_REGISTRY,
    _api_call,
    _get_client,
    get_bot_by_id,
    list_active_bots,
    load_all_bots_from_db,
    register_bot,
    set_active_bot_token,
    reset_active_bot_token,
    unregister_bot,
)
from logger import get_logger

logger = get_logger("telegram_polling")

# Active polling tasks, indexed by bot_id
POLLING_TASKS: dict[str, asyncio.Task] = {}

# Shutdown signal — shared across all loops
_shutdown_event = asyncio.Event()

# Per-bot backoff and error state
_per_bot_state: dict[str, dict] = {}


def request_shutdown() -> None:
    """Señala shutdown a TODOS los polling loops. Llamar en app.py cleanup."""
    _shutdown_event.set()
    logger.info("Shutdown requested para todos los bots")


def get_polling_status() -> dict:
    """Estado consolidado para el endpoint /api/telegram/status."""
    bots = []
    for ctx in list_active_bots():
        task = POLLING_TASKS.get(ctx.bot_id)
        state = _per_bot_state.get(ctx.bot_id, {})
        bots.append({
            "bot_id": ctx.bot_id,
            "user_id": ctx.user_id,
            "username": ctx.username,
            "first_name": ctx.first_name,
            "alert_chat_id": ctx.alert_chat_id,
            "polling_active": bool(task and not task.done()),
            "task_name": task.get_name() if task else None,
            "last_ok_at": ctx.last_ok_at,
            "last_error": ctx.last_error,
            "last_offset": state.get("offset", 0),
            "retry_delay": state.get("retry_delay", 0),
            "registered_at": ctx.registered_at,
        })
    return {
        "shutdown_requested": _shutdown_event.is_set(),
        "total_bots": len(bots),
        "active_polling": sum(1 for b in bots if b["polling_active"]),
        "bots": bots,
    }


# ------------------------------------------------------------------ #
#  Offset persistence (MongoDB, per-bot)
# ------------------------------------------------------------------ #


async def _load_offset(bot_id: str) -> int:
    try:
        from db import get_db
        db = get_db()
        if db is None:
            return 0
        doc = await db["telegram_polling_offsets"].find_one({"bot_id": bot_id})
        return int(doc["offset"]) if doc and "offset" in doc else 0
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[poll {bot_id}] load_offset error: {e}")
        return 0


async def _save_offset(bot_id: str, offset: int) -> None:
    try:
        from db import get_db
        db = get_db()
        if db is None:
            return
        await db["telegram_polling_offsets"].update_one(
            {"bot_id": bot_id},
            {"$set": {
                "bot_id": bot_id,
                "offset": offset,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }},
            upsert=True,
        )
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[poll {bot_id}] save_offset error: {e}")


# ------------------------------------------------------------------ #
#  Per-bot polling loop
# ------------------------------------------------------------------ #


async def _polling_loop(bot_id: str) -> None:
    """Long-polling para UN bot. Usa el token de BOT_REGISTRY[bot_id] y lo
    setea en el ContextVar para que el handler responda por el bot correcto.
    """
    ctx = get_bot_by_id(bot_id)
    if not ctx or not ctx.token:
        logger.error(f"[poll {bot_id}] bot no registrado o token vacío — loop no arranca")
        return

    token = ctx.token
    state = _per_bot_state.setdefault(bot_id, {})
    offset = await _load_offset(bot_id)
    state["offset"] = offset

    logger.info(f"[poll {bot_id}] start user={ctx.user_id} offset={offset}")

    # Set ContextVar para que el loop completo (incluidos handlers) use este token
    tk_reset = set_active_bot_token(token)
    try:
        # Limpiar webhook stale del bot (requerido para getUpdates)
        try:
            await _api_call("deleteWebhook", json={}, token_override=token)
        except Exception:  # noqa: BLE001
            pass

        retry_delay = TELEGRAM_RETRY_DELAY
        http_timeout = TELEGRAM_POLL_TIMEOUT + 10
        state["retry_delay"] = retry_delay

        while not _shutdown_event.is_set():
            try:
                client = _get_client()
                params: dict = {
                    "timeout": TELEGRAM_POLL_TIMEOUT,
                    "allowed_updates": ["message", "callback_query"],
                }
                if offset:
                    params["offset"] = offset

                resp = await client.get(
                    f"https://api.telegram.org/bot{token}/getUpdates",
                    params=params,
                    timeout=http_timeout,
                )
                data = resp.json()

                if not data.get("ok"):
                    desc = data.get("description", "")
                    code = data.get("error_code", 0)

                    if code == 401:
                        ctx.last_error = "401 unauthorized (token revocado)"
                        logger.error(
                            f"[poll {bot_id}] token inválido (401): {desc} — "
                            f"loop detenido, reconfigure en UI"
                        )
                        return

                    if code == 409:
                        logger.warning(
                            f"[poll {bot_id}] 409 conflict: {desc} — deleteWebhook + retry"
                        )
                        await _api_call("deleteWebhook", json={}, token_override=token)
                        await asyncio.sleep(2)
                        continue

                    logger.warning(f"[poll {bot_id}] API {code}: {desc}")
                    ctx.last_error = f"{code}: {desc}"[:200]
                    await asyncio.sleep(retry_delay)
                    retry_delay = min(retry_delay * 2, TELEGRAM_MAX_RETRY_DELAY)
                    state["retry_delay"] = retry_delay
                    continue

                updates = data.get("result", []) or []
                retry_delay = TELEGRAM_RETRY_DELAY
                state["retry_delay"] = retry_delay
                # Heartbeat: marcar polling sano aunque updates esté vacío.
                # Antes solo se actualizaba dentro del for, dando la falsa
                # impresión de que el bot llevaba días sin responder cuando
                # simplemente no había mensajes nuevos.
                ctx.last_ok_at = datetime.now(timezone.utc).isoformat()
                ctx.last_error = ""

                for update in updates:
                    new_offset = update["update_id"] + 1
                    try:
                        # Import diferido para evitar ciclo en startup
                        from handlers.telegram_handler import process_telegram_update
                        await process_telegram_update(update)
                    except Exception as e:  # noqa: BLE001
                        logger.error(
                            f"[poll {bot_id}] error procesando update "
                            f"{update.get('update_id')}: {e}",
                            exc_info=True,
                        )
                    offset = new_offset
                    state["offset"] = offset
                    await _save_offset(bot_id, offset)

            except asyncio.CancelledError:
                logger.info(f"[poll {bot_id}] cancelled")
                break

            except Exception as e:  # noqa: BLE001
                if _shutdown_event.is_set():
                    break
                logger.warning(f"[poll {bot_id}] connection error: {e}")
                ctx.last_error = f"conn: {e}"[:200]
                await asyncio.sleep(retry_delay)
                retry_delay = min(retry_delay * 2, TELEGRAM_MAX_RETRY_DELAY)
                state["retry_delay"] = retry_delay

        # Persistir offset final
        if offset:
            await _save_offset(bot_id, offset)
        logger.info(f"[poll {bot_id}] stopped (offset={offset})")

    finally:
        reset_active_bot_token(tk_reset)


# ------------------------------------------------------------------ #
#  Lifecycle API
# ------------------------------------------------------------------ #


async def start_polling(bot_id: str) -> bool:
    """Arranca (o reinicia) el polling para un bot específico. Idempotente."""
    existing = POLLING_TASKS.get(bot_id)
    if existing and not existing.done():
        return True

    ctx = get_bot_by_id(bot_id)
    if ctx is None:
        logger.warning(f"start_polling: bot_id={bot_id} no está en registry")
        return False

    task = asyncio.create_task(_polling_loop(bot_id), name=f"tg-poll-{bot_id}")
    POLLING_TASKS[bot_id] = task
    logger.info(f"Polling task lanzada para bot_id={bot_id} user={ctx.user_id}")
    return True


async def stop_polling(bot_id: str) -> bool:
    """Cancela el polling de un bot y persiste offset final."""
    task = POLLING_TASKS.pop(bot_id, None)
    if task is None or task.done():
        return False

    task.cancel()
    try:
        await asyncio.wait_for(task, timeout=5.0)
    except (asyncio.CancelledError, asyncio.TimeoutError):
        pass
    except Exception as e:  # noqa: BLE001
        logger.warning(f"stop_polling bot_id={bot_id}: {e}")
    return True


async def start_all_polling() -> int:
    """Arranca polling para todos los bots en BOT_REGISTRY. Retorna cuántos."""
    started = 0
    for ctx in list_active_bots():
        if await start_polling(ctx.bot_id):
            started += 1
    return started


async def stop_all_polling() -> int:
    """Detiene todos los polling loops. Retorna cuántos se detuvieron."""
    count = 0
    for bot_id in list(POLLING_TASKS.keys()):
        if await stop_polling(bot_id):
            count += 1
    return count


async def telegram_polling_loop() -> None:
    """Compat con app.py:377 — arranca multi-bot en startup y mantiene vivo.

    Historial: antes este nombre era un único loop. Ahora orquesta N loops
    (uno por bot). La task que ejecuta esta función se mantiene viva
    supervisando hasta shutdown; cada bot corre en su propia sub-task.
    """
    global _shutdown_event
    _shutdown_event = asyncio.Event()  # reset por si es reinicio

    # Esperar a que Mongo/DB esté listo
    await asyncio.sleep(3)

    # Cargar registry si está vacío
    if not BOT_REGISTRY:
        await load_all_bots_from_db()

    if not BOT_REGISTRY:
        logger.info("Ningún bot registrado — polling en espera (agregue cuentas)")

    started = await start_all_polling()
    logger.info(f"Multi-bot polling arrancado: {started} bot(s) activo(s)")

    # Supervisor: re-sync periódico con DB (cada 60s) para detectar bots nuevos/removidos
    try:
        while not _shutdown_event.is_set():
            await asyncio.sleep(60)
            if _shutdown_event.is_set():
                break
            try:
                await _sync_with_db()
            except Exception as e:  # noqa: BLE001
                logger.warning(f"Supervisor sync error: {e}")

    except asyncio.CancelledError:
        logger.info("Supervisor cancelled")

    # Shutdown: detener todos los loops
    await stop_all_polling()
    logger.info("Multi-bot polling detenido (shutdown completo)")


async def _sync_with_db() -> None:
    """Compara BOT_REGISTRY contra platform_accounts y ajusta:
    - Bots nuevos en DB → register + start_polling
    - Bots removidos de DB → stop_polling + unregister
    - Token cambiado → restart_polling con nuevo token
    """
    from clients.telegram_service import list_connected_accounts, _bot_id_from_token

    accounts = await list_connected_accounts()
    db_by_id: dict[str, dict] = {}
    for acc in accounts:
        bid = _bot_id_from_token(acc.get("token", ""))
        if bid:
            db_by_id[bid] = acc

    registry_ids = set(BOT_REGISTRY.keys())
    db_ids = set(db_by_id.keys())

    # Bots añadidos o con token cambiado
    for bid, acc in db_by_id.items():
        existing = BOT_REGISTRY.get(bid)
        token_changed = existing and existing.token != acc.get("token", "")
        chat_changed = existing and existing.alert_chat_id != acc.get("alert_chat_id", "")
        if bid not in registry_ids:
            await register_bot(
                user_id=acc.get("user_id", ""),
                token=acc.get("token", ""),
                alert_chat_id=acc.get("alert_chat_id", ""),
            )
            await start_polling(bid)
            logger.info(f"[sync] bot agregado: {bid}")
        elif token_changed or chat_changed:
            await stop_polling(bid)
            await register_bot(
                user_id=acc.get("user_id", ""),
                token=acc.get("token", ""),
                alert_chat_id=acc.get("alert_chat_id", ""),
            )
            await start_polling(bid)
            logger.info(f"[sync] bot actualizado: {bid} (token_changed={token_changed})")

    # Bots removidos de DB
    for bid in registry_ids - db_ids:
        await stop_polling(bid)
        await unregister_bot(bid)
        logger.info(f"[sync] bot removido: {bid}")


async def restart_polling() -> None:
    """Compat con app.py:4941 — hot-reload al agregar/editar/eliminar cuenta.

    Lo que antes cancelaba el loop único ahora re-sincroniza el registry con
    DB y arranca/detiene tasks según corresponda.
    """
    try:
        await _sync_with_db()
    except Exception as e:  # noqa: BLE001
        logger.warning(f"restart_polling sync error: {e}")
