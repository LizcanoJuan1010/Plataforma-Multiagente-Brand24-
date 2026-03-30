"""
PalomaOS - Telegram Bot Handler (Production-Grade).
Procesa updates (webhook/polling) del bot de Telegram.
Comandos: /start, /stop, /status, /brief, /alertas, /config, /reset, /help
Texto libre: rutea al orquestador multi-agente con timeout y concurrency control.
"""
import asyncio
import re

from clients.telegram_service import (
    send_message,
    send_document,
    send_chat_action,
    send_long_message,
)
from storage.telegram_storage import (
    add_subscriber,
    get_subscriber,
    toggle_subscriber,
    update_preferences,
)
from storage.telegram_chat_storage import (
    get_chat_history,
    append_message,
    clear_chat_history,
)
from features.alerts import get_alerts
from features.daily_brief import get_latest_brief
from workers.scheduler import get_calendar_info
from config import REPORTS_DIR, TELEGRAM_ORCHESTRATOR_TIMEOUT, TELEGRAM_MAX_CONCURRENT
from logger import get_logger

logger = get_logger("telegram_handler")

# Orchestrator injection (set from app.py after load_agents)
_orchestrator = None

# Concurrency control: limit simultaneous orchestrator calls from Telegram
_semaphore: asyncio.Semaphore | None = None


def _get_semaphore() -> asyncio.Semaphore:
    global _semaphore
    if _semaphore is None:
        _semaphore = asyncio.Semaphore(TELEGRAM_MAX_CONCURRENT)
    return _semaphore


def set_orchestrator(orch) -> None:
    """Inyecta la referencia al orquestador. Llamado desde app.py."""
    global _orchestrator
    _orchestrator = orch


async def process_telegram_update(update: dict) -> None:
    """Router principal para updates de Telegram."""
    try:
        message = update.get("message")
        if not message:
            return

        chat = message.get("chat", {})
        chat_id = chat.get("id")
        if not chat_id:
            return

        text = (message.get("text") or "").strip()
        if not text:
            return

        from_user = message.get("from", {})

        if text.startswith("/"):
            parts = text.split(maxsplit=1)
            command = parts[0].lower().split("@")[0]
            args = parts[1] if len(parts) > 1 else ""
            await _handle_command(chat_id, command, args, from_user, chat)
        else:
            asyncio.create_task(_handle_free_text(chat_id, text, from_user))

    except Exception as e:
        logger.error(f"Error procesando update: {e}", exc_info=True)


async def _handle_command(
    chat_id: int,
    command: str,
    args: str,
    from_user: dict,
    chat: dict,
) -> None:
    """Dispatcher de comandos del bot."""
    handlers = {
        "/start": _cmd_start,
        "/stop": _cmd_stop,
        "/status": _cmd_status,
        "/brief": _cmd_brief,
        "/alertas": _cmd_alertas,
        "/config": _cmd_config,
        "/reset": _cmd_reset,
        "/help": _cmd_help,
    }

    handler = handlers.get(command)
    if handler:
        await handler(chat_id, args, from_user, chat)
    else:
        await send_message(
            chat_id,
            "Comando no reconocido. Usa /help para ver los comandos disponibles.",
        )


# ---- Free-text orchestrator routing ----


async def _handle_free_text(chat_id: int, text: str, from_user: dict) -> None:
    """Rutea mensajes de texto libre a traves del orquestador multi-agente."""
    if _orchestrator is None:
        await send_message(
            chat_id,
            "El sistema de chat no esta disponible en este momento. Usa /help para ver los comandos.",
        )
        return

    # Concurrency control
    sem = _get_semaphore()
    if sem.locked():
        await send_message(chat_id, "Estoy procesando otras consultas. Tu mensaje esta en cola...")

    async with sem:
        # 1. Typing indicator
        await send_chat_action(chat_id, "typing")

        # 2. Load conversation history
        history = await get_chat_history(chat_id)
        orch_history = [{"role": m["role"], "content": m["content"]} for m in history]

        # 3. Save user message
        await append_message(chat_id, "user", text)

        # 4. Typing indicator loop (thread-safe via Event)
        stop_typing = asyncio.Event()

        async def keep_typing():
            while not stop_typing.is_set():
                try:
                    await asyncio.wait_for(stop_typing.wait(), timeout=4)
                    break  # Event was set
                except asyncio.TimeoutError:
                    await send_chat_action(chat_id, "typing")

        typing_task = asyncio.create_task(keep_typing())

        try:
            # 5. Run orchestrator with timeout
            response = await asyncio.wait_for(
                _orchestrator.run_orchestrator_collect(
                    user_message=text,
                    history=orch_history,
                ),
                timeout=TELEGRAM_ORCHESTRATOR_TIMEOUT,
            )

            if not response or not response.strip():
                response = "No pude generar una respuesta. Intenta reformular tu pregunta."

            # 6. Convert markdown to Telegram HTML
            html_response = _md_to_telegram_html(response)

            # 7. Send response
            await send_long_message(chat_id, html_response)

            # 8. Save assistant response to history
            await append_message(chat_id, "assistant", response)

        except asyncio.TimeoutError:
            logger.warning(f"Timeout ({TELEGRAM_ORCHESTRATOR_TIMEOUT}s) procesando mensaje de {chat_id}")
            await send_message(
                chat_id,
                f"La consulta tardo mas de {TELEGRAM_ORCHESTRATOR_TIMEOUT} segundos. "
                "Intenta con una pregunta mas especifica.",
            )

        except Exception as e:
            logger.error(f"Error en free text de {chat_id}: {e}", exc_info=True)
            await send_message(
                chat_id,
                "Lo siento, ocurrio un error procesando tu mensaje. Intenta de nuevo.",
            )

        finally:
            stop_typing.set()
            typing_task.cancel()
            try:
                await typing_task
            except asyncio.CancelledError:
                pass


def _md_to_telegram_html(text: str) -> str:
    """
    Convierte Markdown comun a HTML soportado por Telegram.
    Telegram soporta: <b>, <i>, <code>, <pre>, <a href="">.
    """
    # Code blocks first (```...```)
    text = re.sub(
        r"```(?:\w*)\n?(.*?)```",
        r"<pre>\1</pre>",
        text,
        flags=re.DOTALL,
    )
    # Inline code (`...`)
    text = re.sub(r"`([^`]+)`", r"<code>\1</code>", text)
    # Bold (**...**)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    # Italic (*...*)
    text = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<i>\1</i>", text)
    # Links [text](url)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', text)
    # Headers (## Title -> bold)
    text = re.sub(r"^#{1,6}\s+(.+)$", r"<b>\1</b>", text, flags=re.MULTILINE)
    return text


# ---- Command implementations ----


async def _cmd_start(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Registra suscriptor y envia bienvenida."""
    username = from_user.get("username", "")
    first_name = from_user.get("first_name", "Usuario")
    chat_type = chat.get("type", "private")

    sub = await add_subscriber(
        chat_id=chat_id,
        chat_type=chat_type,
        username=username,
        first_name=first_name,
    )

    await send_message(
        chat_id,
        f"<b>Bienvenido a PalomaOS</b> {first_name}\n\n"
        "Plataforma de inteligencia estrategica para la campana presidencial.\n\n"
        "<b>Recibiras:</b>\n"
        "- Alertas criticas en tiempo real\n"
        "- Briefing diario de inteligencia\n"
        "- Notificaciones de crisis\n\n"
        "<b>Chat inteligente:</b>\n"
        "Escribe cualquier mensaje y el orquestador de IA analizara tu consulta "
        "con acceso a toda la informacion del sistema.\n\n"
        "<b>Comandos disponibles:</b>\n"
        "/status - Estado actual del sistema\n"
        "/brief - Ultimo briefing diario\n"
        "/alertas - Alertas activas recientes\n"
        "/config - Configurar preferencias\n"
        "/reset - Limpiar historial de chat\n"
        "/stop - Desactivar notificaciones\n"
        "/help - Ayuda\n\n"
        f"<i>Umbral de severidad: {sub.get('severity_threshold', 3)}/5</i>",
    )


async def _cmd_stop(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Desactiva suscripcion."""
    await toggle_subscriber(chat_id, active=False)
    await send_message(
        chat_id,
        "Notificaciones desactivadas.\n"
        "Usa /start para reactivar en cualquier momento.",
    )


async def _cmd_status(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Muestra estado actual del sistema."""
    calendar = get_calendar_info()
    days_left = calendar.get("days_to_election", "?")
    phase = calendar.get("current_phase", {})
    phase_name = phase.get("name", "?") if isinstance(phase, dict) else str(phase)

    alerts = await get_alerts(limit=10, unread_only=True)
    critical_count = sum(1 for a in alerts if a.get("severity") == "critical")
    warning_count = sum(1 for a in alerts if a.get("severity") == "warning")

    # Get latest brief semaforo
    brief = await get_latest_brief()
    semaforo = "?"
    if brief and brief.get("data"):
        semaforo = brief["data"].get("semaforo", "?")
    elif brief:
        semaforo = brief.get("semaforo", "?")

    semaforo_emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")

    await send_message(
        chat_id,
        f"<b>Estado PalomaOS</b>\n\n"
        f"{semaforo_emoji} <b>Semaforo:</b> {semaforo.upper()}\n"
        f"📅 <b>Dias para eleccion:</b> {days_left}\n"
        f"📊 <b>Fase:</b> {phase_name}\n\n"
        f"<b>Alertas activas:</b>\n"
        f"🚨 Criticas: {critical_count}\n"
        f"⚠️ Advertencias: {warning_count}\n"
        f"📋 Total sin leer: {len(alerts)}",
    )


async def _cmd_brief(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Envia el ultimo brief disponible."""
    brief = await get_latest_brief()
    if not brief:
        await send_message(chat_id, "No hay briefings disponibles aun.")
        return

    data = brief.get("data", brief)
    semaforo = data.get("semaforo", "?")
    semaforo_emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")
    date_str = brief.get("date", "?")

    # Build summary
    resumen = data.get("resumen_ejecutivo", "Sin resumen disponible.")
    top_noticias = data.get("top_noticias", [])[:3]
    acciones = data.get("acciones_recomendadas", [])[:3]

    text = (
        f"{semaforo_emoji} <b>Briefing Diario — {date_str}</b>\n\n"
        f"<b>Resumen Ejecutivo:</b>\n{resumen[:800]}\n"
    )

    if top_noticias:
        text += "\n<b>Top Noticias:</b>\n"
        for i, n in enumerate(top_noticias, 1):
            titulo = n.get("titulo", "?") if isinstance(n, dict) else str(n)
            text += f"  {i}. {titulo[:100]}\n"

    if acciones:
        text += "\n<b>Acciones Recomendadas:</b>\n"
        for i, a in enumerate(acciones, 1):
            accion = a if isinstance(a, str) else str(a)
            text += f"  {i}. {accion[:100]}\n"

    await send_message(chat_id, text)

    # Try to send PDF if available
    try:
        pdf_path = REPORTS_DIR / f"briefing_diario_{date_str}.pdf"
        if pdf_path.exists():
            pdf_bytes = pdf_path.read_bytes()
            await send_document(
                chat_id,
                pdf_bytes,
                f"briefing_{date_str}.pdf",
                caption=f"Briefing completo — {date_str}",
            )
    except Exception as e:
        logger.warning(f"Error enviando PDF: {e}")


async def _cmd_alertas(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Muestra las ultimas alertas activas."""
    alerts = await get_alerts(limit=5, unread_only=True)
    if not alerts:
        alerts = await get_alerts(limit=5)

    if not alerts:
        await send_message(chat_id, "No hay alertas recientes.")
        return

    severity_emoji = {"info": "ℹ️", "warning": "⚠️", "critical": "🚨"}
    text = "<b>Alertas Recientes</b>\n\n"

    for a in alerts:
        emoji = severity_emoji.get(a.get("severity", "info"), "📋")
        title = a.get("title", "Sin titulo")[:80]
        category = a.get("category", "general")
        ts = a.get("timestamp", "")[:16]
        text += f"{emoji} <b>[{category.upper()}]</b> {title}\n   <i>{ts}</i>\n\n"

    await send_message(chat_id, text)


async def _cmd_config(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Muestra/cambia configuracion de preferencias."""
    sub = await get_subscriber(chat_id)
    if not sub:
        await send_message(chat_id, "No estas suscrito. Usa /start primero.")
        return

    # If args provided, try to parse config change
    if args:
        parts = args.split()
        if len(parts) >= 2 and parts[0] == "severidad":
            try:
                new_threshold = int(parts[1])
                await update_preferences(chat_id, severity_threshold=new_threshold)
                await send_message(
                    chat_id,
                    f"Umbral de severidad actualizado a <b>{max(1, min(5, new_threshold))}/5</b>",
                )
                return
            except ValueError:
                pass
        if len(parts) >= 2 and parts[0] == "briefs":
            val = parts[1].lower() in ("si", "on", "true", "1")
            await update_preferences(chat_id, receive_briefs=val)
            await send_message(
                chat_id,
                f"Recibir briefs: <b>{'Si' if val else 'No'}</b>",
            )
            return

    # Show current config
    threshold = sub.get("severity_threshold", 3)
    cats = sub.get("categories", [])
    briefs = sub.get("receive_briefs", True)
    cats_str = ", ".join(cats) if cats else "Todas"

    severity_labels = {1: "Todo", 2: "Bajo+", 3: "Medio+", 4: "Alto+", 5: "Solo critico"}

    await send_message(
        chat_id,
        f"<b>Tu Configuracion</b>\n\n"
        f"📊 <b>Severidad:</b> {threshold}/5 ({severity_labels.get(threshold, '?')})\n"
        f"📁 <b>Categorias:</b> {cats_str}\n"
        f"📰 <b>Briefs diarios:</b> {'Si' if briefs else 'No'}\n\n"
        f"<b>Para cambiar:</b>\n"
        f"<code>/config severidad 3</code> — Nivel 1-5\n"
        f"<code>/config briefs si</code> — Activar/desactivar briefs",
    )


async def _cmd_reset(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Limpia el historial de conversacion del chat."""
    await clear_chat_history(chat_id)
    await send_message(
        chat_id,
        "Historial de conversacion limpiado.\n"
        "Puedes empezar una nueva conversacion escribiendo cualquier mensaje.",
    )


async def _cmd_help(chat_id: int, args: str, from_user: dict, chat: dict) -> None:
    """Muestra ayuda."""
    await send_message(
        chat_id,
        "<b>PalomaOS Bot — Comandos</b>\n\n"
        "/start — Activar notificaciones\n"
        "/stop — Desactivar notificaciones\n"
        "/status — Estado del sistema y semaforo\n"
        "/brief — Ultimo briefing diario\n"
        "/alertas — Alertas activas recientes\n"
        "/config — Ver/cambiar preferencias\n"
        "/reset — Limpiar historial de chat\n"
        "/help — Esta ayuda\n\n"
        "<b>Chat inteligente:</b>\n"
        "Escribe cualquier mensaje de texto y el orquestador "
        "de IA respondera con acceso a toda la inteligencia del sistema.\n\n"
        "<b>Tipos de alerta:</b>\n"
        "🚨 Crisis | ⚠️ Legal/Fiscal | ℹ️ Monitor\n\n"
        "<i>PalomaOS — Inteligencia Estrategica 2026</i>",
    )
