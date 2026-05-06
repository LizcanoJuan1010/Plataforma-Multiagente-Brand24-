"""
PalomaOS - Telegram Bot Handler (Production-Grade).
Procesa updates (webhook/polling) del bot de Telegram.
Comandos: /start, /stop, /status, /brief, /alertas, /config, /reset, /help
Texto libre: rutea al orquestador multi-agente con timeout y concurrency control.
Soporta: reply context, archivos adjuntos (fotos, PDFs, documentos).
"""
import asyncio
import json
import re
from pathlib import Path

from clients.telegram_service import (
    send_message,
    send_document,
    send_chat_action,
    send_long_message,
    download_telegram_file,
    get_active_bot_token,
    _bot_id_from_token,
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
from config import (
    REPORTS_DIR,
    UPLOADS_DIR,
    TELEGRAM_ORCHESTRATOR_TIMEOUT,
    TELEGRAM_MAX_CONCURRENT,
    MAX_UPLOAD_SIZE,
)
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
    """Router principal para updates de Telegram.
    Soporta: texto, comandos, reply context, fotos y documentos adjuntos.
    """
    try:
        message = update.get("message")
        if not message:
            return

        chat = message.get("chat", {})
        chat_id = chat.get("id")
        if not chat_id:
            return

        from_user = message.get("from", {})

        # Extraer texto (text para mensajes normales, caption para media)
        text = (message.get("text") or message.get("caption") or "").strip()

        # Extraer contexto de reply (si el usuario respondio a un mensaje)
        reply_context = _extract_reply_context(message)

        # Detectar archivos adjuntos (fotos, documentos)
        media_info = _extract_media_info(message)

        # Si no hay texto ni media, ignorar
        if not text and not media_info:
            return

        # Comandos (solo si es texto puro sin media)
        if text.startswith("/") and not media_info:
            parts = text.split(maxsplit=1)
            command = parts[0].lower().split("@")[0]
            args = parts[1] if len(parts) > 1 else ""
            await _handle_command(chat_id, command, args, from_user, chat)
        else:
            # Texto libre (con posible reply context y/o media)
            asyncio.create_task(
                _handle_free_text(
                    chat_id, text, from_user,
                    reply_context=reply_context,
                    media_info=media_info,
                )
            )

    except Exception as e:
        logger.error(f"Error procesando update: {e}", exc_info=True)


def _extract_reply_context(message: dict) -> str:
    """Extrae el texto del mensaje al que se esta respondiendo (reply).
    Retorna string vacio si no hay reply.
    """
    reply = message.get("reply_to_message")
    if not reply:
        return ""

    # Priorizar texto, luego caption (para media con caption)
    reply_text = (reply.get("text") or reply.get("caption") or "").strip()
    if not reply_text:
        return ""

    # Truncar a 500 chars para no saturar el contexto
    if len(reply_text) > 500:
        reply_text = reply_text[:500] + "..."

    return reply_text


# Content types de Telegram -> content_type MIME para file_processing
_TELEGRAM_MIME_MAP = {
    "image/jpeg": "image/jpeg",
    "image/png": "image/png",
    "image/webp": "image/webp",
    "image/gif": "image/gif",
    "application/pdf": "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ),
    "application/msword": "application/msword",
    "text/plain": "text/plain",
    "text/csv": "text/csv",
}

# Extensiones permitidas cuando Telegram no reporta MIME
_EXT_TO_MIME = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".md": "text/markdown",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


def _extract_media_info(message: dict) -> dict | None:
    """Extrae info de media adjunta (foto o documento).
    Retorna dict con file_id, file_name, mime_type o None si no hay media.
    """
    # Fotos: Telegram envia un array de tamanios, tomar el mas grande
    photo_list = message.get("photo")
    if photo_list and isinstance(photo_list, list):
        largest = photo_list[-1]  # Ultimo = mayor resolucion
        return {
            "type": "photo",
            "file_id": largest.get("file_id", ""),
            "file_size": largest.get("file_size", 0),
            "file_name": "photo.jpg",
            "mime_type": "image/jpeg",
        }

    # Documentos (PDFs, DOCX, etc.)
    doc = message.get("document")
    if doc:
        mime = doc.get("mime_type", "")
        fname = doc.get("file_name", "document")
        # Intentar resolver MIME desde extension si Telegram no lo reporta
        if not mime or mime not in _TELEGRAM_MIME_MAP:
            ext = Path(fname).suffix.lower()
            mime = _EXT_TO_MIME.get(ext, mime)
        if mime in _TELEGRAM_MIME_MAP or Path(fname).suffix.lower() in _EXT_TO_MIME:
            return {
                "type": "document",
                "file_id": doc.get("file_id", ""),
                "file_size": doc.get("file_size", 0),
                "file_name": fname,
                "mime_type": _TELEGRAM_MIME_MAP.get(mime, mime),
            }
        # Tipo no soportado
        return {
            "type": "unsupported",
            "file_name": fname,
            "mime_type": mime,
        }

    return None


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


async def _handle_free_text(
    chat_id: int,
    text: str,
    from_user: dict,
    reply_context: str = "",
    media_info: dict | None = None,
) -> None:
    """Rutea mensajes de texto libre a traves del orquestador multi-agente.
    Usa streaming progresivo: envia resultados parciales por agente para
    evitar timeouts en consultas complejas multi-agente.
    Soporta: reply context y archivos adjuntos.
    """
    if _orchestrator is None:
        await send_message(
            chat_id,
            "El sistema de chat no esta disponible en este momento. Usa /help para ver los comandos.",
        )
        return

    # Archivo no soportado: notificar y salir
    if media_info and media_info.get("type") == "unsupported":
        fname = media_info.get("file_name", "archivo")
        mime = media_info.get("mime_type", "desconocido")
        await send_message(
            chat_id,
            f"El tipo de archivo <b>{fname}</b> ({mime}) no esta soportado.\n\n"
            "Formatos aceptados: PDF, DOCX, DOC, TXT, CSV, MD, PNG, JPG, WebP, GIF.",
        )
        return

    # Concurrency control
    sem = _get_semaphore()
    if sem.locked():
        await send_message(chat_id, "Estoy procesando otras consultas. Tu mensaje esta en cola...")

    async with sem:
        # 1. Typing indicator
        await send_chat_action(chat_id, "typing")

        # 2. Descargar y procesar archivo adjunto (si existe)
        file_context = None
        if media_info and media_info.get("file_id"):
            file_context = await _download_and_process_media(chat_id, media_info)

        # 3. Construir mensaje enriquecido con reply context
        enriched_text = _build_enriched_message(text, reply_context, media_info)

        # Si no hay texto util (ni texto, ni archivo procesado), ignorar
        if not enriched_text.strip() and not file_context:
            return

        # 4. Load conversation history
        history = await get_chat_history(chat_id)
        orch_history = [{"role": m["role"], "content": m["content"]} for m in history]

        # 5. Save user message (con contexto de reply si aplica)
        await append_message(chat_id, "user", enriched_text or "[Archivo adjunto]")

        # 6. Typing indicator loop (thread-safe via Event)
        stop_typing = asyncio.Event()

        async def keep_typing():
            while not stop_typing.is_set():
                try:
                    await asyncio.wait_for(stop_typing.wait(), timeout=4)
                    break
                except asyncio.TimeoutError:
                    await send_chat_action(chat_id, "typing")

        typing_task = asyncio.create_task(keep_typing())

        # Variables para streaming progresivo
        full_response = ""
        current_agent_tokens: list[str] = []
        current_agent_name = ""
        current_agent_emoji = ""
        total_steps = 0
        current_step = 0
        plan_sent = False

        try:
            # 7. Streaming progresivo del orquestador
            async with asyncio.timeout(TELEGRAM_ORCHESTRATOR_TIMEOUT):
                async for evt in _orchestrator.run_orchestrator_stream(
                    user_message=enriched_text or "[Archivo adjunto sin texto]",
                    history=orch_history,
                    file_context=file_context,
                ):
                    event_type = evt.get("event")

                    if event_type == "plan":
                        try:
                            plan_data = json.loads(evt["data"])
                            total_steps = len(plan_data)
                            if total_steps > 1:
                                agents_list = " \u2192 ".join(
                                    f"{a.get('agent_emoji', '')} {a.get('agent_name', '')}"
                                    for a in plan_data
                                )
                                await send_message(
                                    chat_id,
                                    f"<b>Investigacion en curso</b> ({total_steps} agentes)\n{agents_list}\n\n"
                                    "<i>Enviare los resultados a medida que cada agente termine...</i>",
                                )
                                plan_sent = True
                        except Exception:
                            pass

                    elif event_type == "agent_activated":
                        if current_agent_tokens and plan_sent:
                            partial = "".join(current_agent_tokens)
                            if partial.strip():
                                header = f"{current_agent_emoji} <b>{current_agent_name}</b> ({current_step}/{total_steps}):\n\n"
                                html = header + _md_to_telegram_html(partial)
                                await send_long_message(chat_id, html)
                                full_response += partial
                        current_agent_tokens = []
                        try:
                            data = json.loads(evt["data"])
                            current_agent_name = data.get("agent_name", "")
                            current_agent_emoji = data.get("agent_emoji", "")
                            current_step = data.get("step", 0)
                            total_steps = data.get("total_steps", total_steps)
                        except Exception:
                            pass

                    elif event_type == "token":
                        current_agent_tokens.append(evt["data"])

                    elif event_type == "error":
                        logger.error(f"Error del orquestador para {chat_id}: {evt['data']}")

            # Enviar tokens del ultimo agente (o unico agente)
            final_text = "".join(current_agent_tokens)
            if final_text.strip():
                if plan_sent and current_agent_name:
                    header = f"{current_agent_emoji} <b>{current_agent_name}</b> ({current_step}/{total_steps}):\n\n"
                    html = header + _md_to_telegram_html(final_text)
                else:
                    html = _md_to_telegram_html(final_text)
                await send_long_message(chat_id, html)
                full_response += final_text

            if not full_response.strip():
                await send_message(
                    chat_id,
                    "No pude generar una respuesta. Intenta reformular tu pregunta.",
                )

            # 8. Save full assistant response to history
            if full_response.strip():
                await append_message(chat_id, "assistant", full_response)

        except (asyncio.TimeoutError, TimeoutError):
            logger.warning(f"Timeout ({TELEGRAM_ORCHESTRATOR_TIMEOUT}s) procesando mensaje de {chat_id}")
            partial = "".join(current_agent_tokens)
            if partial.strip() or full_response.strip():
                if partial.strip():
                    html = _md_to_telegram_html(partial)
                    await send_long_message(chat_id, html)
                await send_message(
                    chat_id,
                    "<i>La consulta fue interrumpida por tiempo, pero arriba tienes los resultados parciales.</i>",
                )
                full_text = full_response + partial
                if full_text.strip():
                    await append_message(chat_id, "assistant", full_text)
            else:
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


def _build_enriched_message(text: str, reply_context: str, media_info: dict | None) -> str:
    """Construye el mensaje enriquecido con reply context y descripcion de media."""
    parts: list[str] = []

    # Contexto de reply
    if reply_context:
        parts.append(f'[En respuesta al mensaje: "{reply_context}"]')

    # Descripcion de media adjunta
    if media_info and media_info.get("type") in ("photo", "document"):
        fname = media_info.get("file_name", "archivo")
        parts.append(f"[Archivo adjunto: {fname}]")

    # Texto del usuario
    if text:
        parts.append(text)

    return "\n\n".join(parts)


async def _download_and_process_media(chat_id: int, media_info: dict) -> list[dict] | None:
    """Descarga un archivo de Telegram, lo procesa y retorna file_context
    compatible con el orquestador.
    """
    file_id = media_info.get("file_id", "")
    file_name = media_info.get("file_name", "archivo")
    mime_type = media_info.get("mime_type", "")
    file_size = media_info.get("file_size", 0)

    # Validar tamano (Telegram Bot API limite: 20MB, nuestro limite configurable)
    if file_size > MAX_UPLOAD_SIZE:
        size_mb = file_size / (1024 * 1024)
        limit_mb = MAX_UPLOAD_SIZE / (1024 * 1024)
        await send_message(
            chat_id,
            f"El archivo es muy grande ({size_mb:.1f} MB). Limite: {limit_mb:.0f} MB.",
        )
        return None

    try:
        # Descargar desde Telegram
        file_bytes, file_path = await download_telegram_file(file_id)
        if not file_bytes:
            logger.warning(f"No se pudo descargar archivo {file_id} de Telegram")
            await send_message(chat_id, "No pude descargar el archivo. Intenta enviarlo de nuevo.")
            return None

        # Guardar en disco temporalmente y procesar
        from core.file_processing import process_uploaded_file

        UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
        import uuid
        upload_id = str(uuid.uuid4())
        upload_dir = UPLOADS_DIR / upload_id
        upload_dir.mkdir(parents=True, exist_ok=True)

        # Determinar extension
        ext = Path(file_name).suffix or Path(file_path).suffix or ".bin"
        original_path = upload_dir / f"original{ext}"
        original_path.write_bytes(file_bytes)

        # Procesar (extraer texto, metadata)
        result = await asyncio.to_thread(process_uploaded_file, original_path, mime_type)

        file_context = [{
            "id": upload_id,
            "original_name": file_name,
            "content_type": mime_type,
            "size": len(file_bytes),
            "extracted_text": result.get("extracted_text", ""),
            "page_count": result.get("page_count"),
            "char_count": result.get("char_count", 0),
            "width": result.get("width"),
            "height": result.get("height"),
        }]

        logger.info(
            f"Archivo de Telegram procesado: {file_name} ({mime_type}, "
            f"{len(file_bytes)} bytes, {result.get('char_count', 0)} chars extraidos)"
        )
        return file_context

    except Exception as e:
        logger.error(f"Error procesando archivo de Telegram: {e}", exc_info=True)
        await send_message(chat_id, "Hubo un error procesando el archivo. Intenta de nuevo.")
        return None


def _md_to_telegram_html(text: str) -> str:
    """
    Convierte Markdown a HTML soportado por Telegram Bot API.
    Tags soportados: <b>, <i>, <u>, <s>, <code>, <pre>, <a href="">,
                      <blockquote>, <tg-spoiler>.
    Maneja: headers, bold, italic, strikethrough, code blocks, inline code,
            links, listas, tablas (como pre), blockquotes, separadores.
    """
    # 0. Proteger bloques de codigo (extraer antes de cualquier transformacion)
    code_blocks: list[str] = []

    def _save_code_block(m: re.Match) -> str:
        lang = m.group(1) or ""
        code = m.group(2)
        # Escapar HTML dentro del bloque de codigo
        code = code.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        if lang:
            block = f'<pre><code class="language-{lang}">{code}</code></pre>'
        else:
            block = f"<pre>{code}</pre>"
        code_blocks.append(block)
        return f"\x00CODEBLOCK{len(code_blocks) - 1}\x00"

    text = re.sub(r"```(\w*)\n?(.*?)```", _save_code_block, text, flags=re.DOTALL)

    # Proteger inline code
    inline_codes: list[str] = []

    def _save_inline_code(m: re.Match) -> str:
        code = m.group(1)
        code = code.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        inline_codes.append(f"<code>{code}</code>")
        return f"\x00INLINECODE{len(inline_codes) - 1}\x00"

    text = re.sub(r"`([^`\n]+)`", _save_inline_code, text)

    # 1. Escapar caracteres HTML en el texto restante
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    # 2. Tablas markdown -> pre formateado
    text = _convert_tables(text)

    # 3. Blockquotes (> texto) -> <blockquote>
    text = _convert_blockquotes(text)

    # 4. Headers (## Title -> bold con linea)
    text = re.sub(
        r"^#{1,6}\s+(.+)$",
        r"\n<b>\1</b>",
        text,
        flags=re.MULTILINE,
    )

    # 5. Separadores (--- o ***) -> linea visual
    text = re.sub(r"^[-*_]{3,}\s*$", "\u2500" * 20, text, flags=re.MULTILINE)

    # 6. Links [text](url) — antes de bold/italic para no interferir
    text = re.sub(
        r"\[([^\]]+)\]\(([^)]+)\)",
        r'<a href="\2">\1</a>',
        text,
    )

    # 7. Bold + Italic (***text*** o ___text___)
    text = re.sub(r"\*\*\*(.+?)\*\*\*", r"<b><i>\1</i></b>", text)

    # 8. Bold (**text** o __text__)
    text = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", text)
    text = re.sub(r"__(.+?)__", r"<b>\1</b>", text)

    # 9. Italic (*text* o _text_) - con cuidado de no confundir con listas
    text = re.sub(r"(?<!\*)\*([^*\n]+?)\*(?!\*)", r"<i>\1</i>", text)
    text = re.sub(r"(?<![_\w])_([^_\n]+?)_(?![_\w])", r"<i>\1</i>", text)

    # 10. Strikethrough (~~text~~)
    text = re.sub(r"~~(.+?)~~", r"<s>\1</s>", text)

    # 11. Listas con vinetas y numeradas
    text = _convert_lists(text)

    # 12. Restaurar code blocks e inline code
    for i, block in enumerate(code_blocks):
        text = text.replace(f"\x00CODEBLOCK{i}\x00", block)
    for i, code in enumerate(inline_codes):
        text = text.replace(f"\x00INLINECODE{i}\x00", code)

    # 13. Limpiar lineas vacias excesivas (max 2 seguidas)
    text = re.sub(r"\n{4,}", "\n\n\n", text)

    return text.strip()


def _convert_tables(text: str) -> str:
    """Convierte tablas markdown a bloques <pre> alineados para Telegram."""
    lines = text.split("\n")
    result: list[str] = []
    table_lines: list[str] = []
    in_table = False

    for line in lines:
        stripped = line.strip()
        # Detectar fila de tabla: empieza y termina con | o tiene multiples |
        is_table_row = (
            "|" in stripped
            and (stripped.startswith("|") or stripped.count("|") >= 2)
        )
        # Fila separadora (|---|---|)
        is_separator = bool(re.match(r"^\|?[\s\-:|\u2500]+\|?$", stripped))

        if is_table_row or (in_table and is_separator):
            if not in_table:
                in_table = True
            if not is_separator:
                table_lines.append(stripped)
        else:
            if in_table:
                result.append(_render_table(table_lines))
                table_lines = []
                in_table = False
            result.append(line)

    # Tabla al final del texto
    if in_table and table_lines:
        result.append(_render_table(table_lines))

    return "\n".join(result)


def _render_table(rows: list[str]) -> str:
    """Renderiza filas de tabla como <pre> con columnas alineadas."""
    if not rows:
        return ""

    # Parsear celdas
    parsed: list[list[str]] = []
    for row in rows:
        cells = [c.strip() for c in row.strip("|").split("|")]
        parsed.append(cells)

    if not parsed:
        return ""

    # Calcular ancho maximo por columna
    num_cols = max(len(r) for r in parsed)
    col_widths = [0] * num_cols
    for row in parsed:
        for i, cell in enumerate(row):
            if i < num_cols:
                col_widths[i] = max(col_widths[i], len(cell))

    # Formatear filas alineadas
    formatted: list[str] = []
    for row_idx, row in enumerate(parsed):
        parts = []
        for i in range(num_cols):
            cell = row[i] if i < len(row) else ""
            parts.append(cell.ljust(col_widths[i]))
        formatted.append("  ".join(parts))
        # Separador despues del header
        if row_idx == 0 and len(parsed) > 1:
            sep_parts = ["\u2500" * w for w in col_widths]
            formatted.append("  ".join(sep_parts))

    return "<pre>" + "\n".join(formatted) + "</pre>"


def _convert_blockquotes(text: str) -> str:
    """Convierte lineas que empiezan con > a <blockquote>."""
    lines = text.split("\n")
    result: list[str] = []
    quote_lines: list[str] = []
    in_quote = False

    for line in lines:
        # Detectar linea de blockquote (> texto o >texto)
        m = re.match(r"^&gt;\s?(.*)", line)  # Ya esta HTML-escaped
        if m:
            if not in_quote:
                in_quote = True
            quote_lines.append(m.group(1))
        else:
            if in_quote:
                content = "\n".join(quote_lines)
                result.append(f"<blockquote>{content}</blockquote>")
                quote_lines = []
                in_quote = False
            result.append(line)

    if in_quote and quote_lines:
        content = "\n".join(quote_lines)
        result.append(f"<blockquote>{content}</blockquote>")

    return "\n".join(result)


def _convert_lists(text: str) -> str:
    """Convierte listas markdown a texto con vinetas/numeros formateados."""
    lines = text.split("\n")
    result: list[str] = []

    for line in lines:
        stripped = line.strip()

        # Sub-item con vineta (indentado): 2+ espacios + - item
        # DEBE evaluarse ANTES que bullet normal para detectar indentacion
        m = re.match(r"^(\s{2,})[-*+]\s+(.+)$", line)
        if m:
            result.append(f"    \u25E6 {m.group(2)}")
            continue

        # Lista con vineta: - item, * item, + item
        m = re.match(r"^[-*+]\s+(.+)$", stripped)
        if m:
            result.append(f"  \u2022 {m.group(1)}")
            continue

        # Lista numerada: 1. item, 2) item
        m = re.match(r"^(\d+)[.)]\s+(.+)$", stripped)
        if m:
            result.append(f"  {m.group(1)}. {m.group(2)}")
            continue

        result.append(line)

    return "\n".join(result)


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
        bot_id=_bot_id_from_token(get_active_bot_token()),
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
