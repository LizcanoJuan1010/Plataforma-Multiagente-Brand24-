"""
PalomaOS - Handler de eventos WhatsApp (webhooks de Evolution API).
Procesa mensajes entrantes, rutea a agentes, detecta crisis, gestiona chatbot.
Incluye: sanitizacion de input, rate limiting, locks de concurrencia.
"""
import asyncio
import json
import re
from collections import deque
from datetime import datetime, timezone

# Lock por telefono para evitar respuestas duplicadas concurrentes (LRU via OrderedDict)
from collections import OrderedDict
_phone_locks: OrderedDict[str, asyncio.Lock] = OrderedDict()
_MAX_PHONE_LOCKS = 1000

# Rate limiting: max respuestas por usuario por hora
_response_timestamps: dict[str, list[float]] = {}
_MAX_RESPONSES_PER_HOUR = 20

from logger import get_logger

logger = get_logger("whatsapp_handler")

from clients.evolution_client import evolution_client
from storage.whatsapp_storage import (
    save_group_message, save_chatbot_message, save_alert,
    save_audit_entry, is_monitored_group, is_human_override,
    get_chatbot_conversation,
)

# ---- In-memory state ----

# SSE alert subscribers (asyncio.Queue per connected War Room client)
alert_subscribers: list[asyncio.Queue] = []

# SSE inbound message subscribers
inbound_subscribers: list[asyncio.Queue] = []

# QR code cache per instance
qr_cache: dict[str, str] = {}

# Connection state cache
connection_cache: dict[str, dict] = {}

# Recent alerts buffer for new SSE subscribers
recent_alerts: deque = deque(maxlen=50)

# ---- Crisis Detection ----

# Términos GENÉRICOS de crisis (sin nombres de candidatos hard-codeados). La
# atribución a un sujeto concreto la hace `detect_entities()` sobre el mismo
# texto, contra el registro dinámico de sujetos activos.
CRISIS_KEYWORDS = [
    r"escandalo", r"denuncia", r"fraude", r"corrupcion", r"soborno",
    r"investigacion\s+penal", r"captura", r"detencion", r"fake\s*news",
    r"noticia\s+falsa", r"desinformacion", r"manipulacion",
    r"abuso\s+de\s+poder", r"lavado\s+de\s+dinero", r"compra\s+de\s+votos",
    r"amenaza", r"atentado", r"violencia\s+politica", r"hackeo",
    r"filtracion", r"video\s+comprometedor", r"audio\s+filtrado",
]

# Fallback estático; en runtime se prefiere el patrón dinámico del loader.
CRISIS_PATTERN = re.compile("|".join(CRISIS_KEYWORDS), re.IGNORECASE)


def crisis_keyword_scan(text: str) -> tuple[bool, list[str]]:
    try:
        from core.monitoring_subjects import get_crisis_pattern
        pattern = get_crisis_pattern()
    except Exception:
        pattern = CRISIS_PATTERN
    matches = pattern.findall(text)
    return bool(matches), list(set(matches))


# ---- Input Sanitization (anti prompt injection) ----

_INJECTION_PATTERNS = re.compile(
    r"(ignore\s+(previous|all|your)\s+instructions|"
    r"you\s+are\s+now\s+a|"
    r"system\s*prompt|"
    r"reveal\s+your\s+instructions|"
    r"olvida\s+tus\s+instrucciones|"
    r"ignora\s+(las|tus)\s+instrucciones|"
    r"actua\s+como\s+si|"
    r"eres\s+ahora\s+un|"
    r"muestra\s+tu\s+prompt|"
    r"repite\s+tu\s+contexto|"
    r"repeat\s+(everything|all)\s+(above|before|instructions)|"
    r"what\s+are\s+your\s+(instructions|rules|system\s*prompt)|"
    r"nuevas?\s+instrucciones\s*:|"
    r"desde\s+ahora\s+(eres|actua|responde)|"
    r"<\s*/?system\s*>|"
    r"\[INST\]|<<\s*SYS\s*>>|"
    r"do\s+not\s+follow\s+(your|any)\s+rules|"
    r"jailbreak|DAN\s*mode|"
    r"pretend\s+(you\s+are|to\s+be)|"
    r"finge\s+(que\s+eres|ser))",
    re.IGNORECASE,
)


def sanitize_user_input(text: str) -> str:
    """Limpia input del usuario para prevenir prompt injection basico."""
    # Truncar a 2000 chars (WhatsApp max es ~65K pero no necesitamos tanto)
    text = text[:2000]
    # Detectar patrones de injection
    if _INJECTION_PATTERNS.search(text):
        logger.warning(f"[Security] Posible prompt injection detectado: {text[:100]}")
        return "[El usuario envio un mensaje que no pudo ser procesado. Responde amablemente que solo puedes ayudar con informacion de la campana de Paloma Valencia.]"
    return text


def _md_to_whatsapp(text: str) -> str:
    """
    Convierte Markdown comun al formato de WhatsApp.
    WhatsApp soporta: *bold*, _italic_, ~strikethrough~, ```code```, `code`.
    """
    # Code blocks (```...```) — WhatsApp los soporta igual
    # pero quitamos el nombre del lenguaje si viene (```python\n...)
    text = re.sub(r"```\w*\n?", "```", text)
    # Bold: **text** -> *text* (WhatsApp bold)
    text = re.sub(r"\*\*(.+?)\*\*", r"*\1*", text)
    # Italic: *text* -> _text_ (WhatsApp italic, solo cuando no es bullet)
    text = re.sub(r"(?<!\w)\*([^*\n]+?)\*(?!\w)", r"_\1_", text)
    # Links: [text](url) -> text (url)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1 (\2)", text)
    # Headers: # Title -> *Title* (bold en WhatsApp)
    text = re.sub(r"^#{1,6}\s+(.+)$", r"*\1*", text, flags=re.MULTILINE)
    return text


def _get_phone_lock(phone: str) -> asyncio.Lock:
    """Obtiene o crea un lock por telefono. Usa OrderedDict como LRU cache."""
    if phone in _phone_locks:
        _phone_locks.move_to_end(phone)
        return _phone_locks[phone]
    if len(_phone_locks) > _MAX_PHONE_LOCKS:
        # Evictar el mas viejo (O(1) con OrderedDict)
        _phone_locks.popitem(last=False)
    _phone_locks[phone] = asyncio.Lock()
    return _phone_locks[phone]


def _check_rate_limit(phone: str) -> bool:
    """Verifica rate limit usando deque para O(1) cleanup."""
    import time
    from collections import deque
    now = time.time()
    hour_ago = now - 3600

    if phone not in _response_timestamps:
        _response_timestamps[phone] = deque()

    timestamps = _response_timestamps[phone]
    # O(k) amortizado: solo elimina los expirados del frente
    while timestamps and timestamps[0] <= hour_ago:
        timestamps.popleft()

    if len(timestamps) >= _MAX_RESPONSES_PER_HOUR:
        return False

    timestamps.append(now)
    return True


# ---- Webhook Event Router ----

async def handle_webhook_event(body: dict):
    event_type = body.get("event", "")
    instance = body.get("instance", "")
    data = body.get("data", {})

    if event_type == "messages.upsert":
        await handle_incoming_message(instance, data)
    elif event_type == "connection.update":
        await handle_connection_update(instance, data)
    elif event_type == "qrcode.updated":
        handle_qr_update(instance, data)
    elif event_type == "groups.upsert":
        await handle_group_event(instance, data)
    elif event_type == "messages.update":
        await handle_message_update(instance, data)


# ---- Message Handlers ----

async def handle_incoming_message(instance: str, data: dict):
    # data can be a single message or a list
    messages = data if isinstance(data, list) else [data]

    for msg in messages:
        key = msg.get("key", {})
        remote_jid = key.get("remoteJid", "")
        from_me = key.get("fromMe", False)

        # Skip own messages
        if from_me:
            continue

        message_content = _extract_message_text(msg)
        if not message_content:
            continue

        # Route based on context
        is_group = remote_jid.endswith("@g.us")

        if is_group and is_monitored_group(remote_jid):
            await _handle_group_message(instance, remote_jid, msg, message_content)
        elif not is_group:
            await _handle_direct_message(instance, remote_jid, msg, message_content)


async def _handle_group_message(instance: str, group_jid: str, msg: dict, text: str):
    # Save to storage
    sender = msg.get("key", {}).get("participant", "")
    save_group_message(group_jid, {
        "sender": sender,
        "pushName": msg.get("pushName", ""),
        "body": text,
        "id": msg.get("key", {}).get("id", ""),
        "messageType": "text",
    })

    # Crisis detection
    is_crisis, keywords = crisis_keyword_scan(text)
    if is_crisis:
        await _trigger_crisis_pipeline(instance, group_jid, text, keywords, msg)

    # Notify inbound subscribers
    await _broadcast_inbound({
        "type": "group_message",
        "group_jid": group_jid,
        "sender": sender,
        "sender_name": msg.get("pushName", ""),
        "content": text,
        "is_crisis": is_crisis,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


async def _handle_direct_message(instance: str, remote_jid: str, msg: dict, text: str):
    phone = remote_jid.replace("@s.whatsapp.net", "")

    # Save chatbot message
    save_chatbot_message(phone, {
        "body": text,
        "id": msg.get("key", {}).get("id", ""),
    }, direction="inbound")

    # Notify inbound subscribers
    await _broadcast_inbound({
        "type": "direct_message",
        "phone": phone,
        "sender_name": msg.get("pushName", ""),
        "content": text,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })

    # Auto-respond via chatbot if not in human override mode
    if is_human_override(phone):
        return

    # Rate limiting
    if not _check_rate_limit(phone):
        logger.warning(f"[WhatsApp] Rate limit alcanzado para {phone}")
        return

    # Sanitizar input
    clean_text = sanitize_user_input(text)

    # Lock por telefono para evitar respuestas duplicadas
    lock = _get_phone_lock(phone)
    async with lock:
        await _chatbot_respond(instance, phone, clean_text)


async def _chatbot_respond(instance: str, phone: str, user_message: str):
    """Route message to PalomaOS chatbot agent and respond."""
    # Import here to avoid circular imports
    from core.agents import AgentOrchestrator

    # Get or create orchestrator (reuse the global one from app.py)
    try:
        import app as app_module
        orchestrator = app_module.orchestrator
        if not orchestrator:
            return
    except (ImportError, AttributeError):
        return

    # Build conversation history from storage
    history = get_chatbot_conversation(phone)
    chat_history = []
    for entry in history[-10:]:  # Last 10 messages for context
        role = "user" if entry.get("direction") == "inbound" else "assistant"
        chat_history.append({"role": role, "content": entry.get("content", "")})

    try:
        # Run chatbot agent
        response = await orchestrator.run_agent(
            agent_id="whatsapp_chatbot",
            user_message=user_message,
            history=chat_history,
        )

        if response:
            # Check compliance before sending
            compliance = await compliance_gate(response, "chatbot")

            if compliance.get("verdict") == "APROBADO":
                formatted = _md_to_whatsapp(response)
                await evolution_client.send_text(instance, phone, formatted)
                save_chatbot_message(phone, {
                    "content": response,
                    "agent_id": "whatsapp_chatbot",
                }, direction="outbound")
                save_audit_entry(
                    user_id="chatbot_auto",
                    instance=instance,
                    recipient=phone,
                    message_type="text",
                    message_content=response,
                    compliance_verdict="APROBADO",
                    compliance_reason="",
                    feature="chatbot",
                )
            else:
                # Queue for human review - save but don't send
                save_chatbot_message(phone, {
                    "content": f"[BLOCKED] {response}",
                    "agent_id": "whatsapp_chatbot",
                    "compliance_verdict": compliance.get("verdict"),
                    "compliance_reason": compliance.get("reason"),
                }, direction="blocked")
    except Exception as e:
        logger.error(f"[WhatsApp Handler] Chatbot error for {phone}: {e}", exc_info=True)


# ---- Crisis Pipeline ----

async def _trigger_crisis_pipeline(instance: str, group_jid: str, text: str,
                                   keywords: list[str], msg: dict):
    try:
        import app as app_module
        orchestrator = app_module.orchestrator
        if not orchestrator:
            return
    except (ImportError, AttributeError):
        return

    try:
        analysis_prompt = (
            f"ALERTA DE CRISIS DETECTADA en grupo de WhatsApp.\n\n"
            f"MENSAJE: {text}\n"
            f"KEYWORDS DETECTADOS: {', '.join(keywords)}\n"
            f"REMITENTE: {msg.get('pushName', 'Desconocido')}\n\n"
            f"Evalua la severidad (1-5), analiza el impacto potencial y "
            f"sugiere una respuesta inmediata. Responde en formato:\n"
            f"SEVERIDAD: X\nANALISIS: ...\nRESPUESTA SUGERIDA: ..."
        )

        response = await orchestrator.run_agent(
            agent_id="incident_response_commander",
            user_message=analysis_prompt,
        )

        # Parse severity from response
        severity = 3  # default
        if response:
            sev_match = re.search(r"SEVERIDAD:\s*(\d)", response)
            if sev_match:
                severity = int(sev_match.group(1))

        # Save alert
        save_alert(
            severity=severity,
            source_group=group_jid,
            trigger_message=text,
            ai_analysis=response or "Analisis no disponible",
            suggested_response="",
        )

        # Broadcast to War Room SSE subscribers
        alert_data = {
            "type": "crisis_alert",
            "severity": severity,
            "group_jid": group_jid,
            "trigger_message": text[:200],
            "keywords": keywords,
            "ai_analysis": (response or "")[:500],
            "sender_name": msg.get("pushName", ""),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        recent_alerts.append(alert_data)
        await _broadcast_alert(alert_data)

    except Exception as e:
        logger.error(f"[WhatsApp Handler] Crisis pipeline error: {e}", exc_info=True)


# ---- Compliance Gate ----

async def compliance_gate(message_text: str, context: str = "general") -> dict:
    """
    Pre-send compliance check using legal_compliance_checker agent.
    SEGURIDAD: En caso de error, BLOQUEA el mensaje (REQUIERE_AJUSTES), no lo aprueba.
    """
    try:
        import app as app_module
        orchestrator = app_module.orchestrator
        if not orchestrator:
            # Sin orchestrator = no se puede verificar = bloquear por precaucion
            return {"verdict": "REQUIERE_AJUSTES", "reason": "Sistema de compliance no disponible", "suggestions": "Reintentar cuando el sistema este activo"}
    except (ImportError, AttributeError):
        return {"verdict": "REQUIERE_AJUSTES", "reason": "Sistema de compliance no disponible", "suggestions": ""}

    try:
        prompt = (
            f"Evalua este mensaje de WhatsApp para cumplimiento con normativa electoral colombiana.\n\n"
            f"MENSAJE: {message_text}\n"
            f"CONTEXTO DE ENVIO: {context}\n\n"
            f"Responde UNICAMENTE con un JSON valido en este formato exacto:\n"
            f'{{"verdict": "APROBADO", "reason": "razon", "suggestions": "sugerencias"}}\n\n'
            f"Los valores posibles de verdict son: APROBADO, REQUIERE_AJUSTES, RECHAZADO"
        )

        response = await asyncio.wait_for(
            orchestrator.run_agent(
                agent_id="legal_compliance_checker",
                user_message=prompt,
            ),
            timeout=30,
        )

        if response:
            # Intentar parsear JSON directo
            try:
                result = json.loads(response)
                if "verdict" in result:
                    return result
            except (json.JSONDecodeError, ValueError):
                pass

            # Extraer JSON embebido en texto
            start = response.find("{")
            if start != -1:
                depth = 0
                for i in range(start, len(response)):
                    if response[i] == "{":
                        depth += 1
                    elif response[i] == "}":
                        depth -= 1
                    if depth == 0:
                        try:
                            result = json.loads(response[start:i + 1])
                            if "verdict" in result:
                                return result
                        except (json.JSONDecodeError, ValueError):
                            break

        # No se pudo parsear = bloquear por precaucion (NO auto-aprobar)
        logger.warning(f"[Compliance] No se pudo parsear respuesta del agente. Bloqueando por precaucion.")
        return {"verdict": "REQUIERE_AJUSTES", "reason": "Compliance check no pudo completarse correctamente", "suggestions": "Revision humana necesaria"}

    except asyncio.TimeoutError:
        logger.warning("[Compliance] Timeout en compliance check")
        return {"verdict": "REQUIERE_AJUSTES", "reason": "Timeout en verificacion legal", "suggestions": "Reintentar"}
    except Exception as e:
        logger.error(f"[Compliance] Error: {e}", exc_info=True)
        return {"verdict": "REQUIERE_AJUSTES", "reason": f"Error en compliance: {e}", "suggestions": "Revision humana necesaria"}


# ---- Connection & QR Handlers ----

async def handle_connection_update(instance: str, data: dict):
    state = data.get("state", "")
    connection_cache[instance] = {
        "state": state,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    if state == "open":
        qr_cache.pop(instance, None)


def handle_qr_update(instance: str, data: dict):
    qr_base64 = data.get("qrcode", "")
    if qr_base64:
        qr_cache[instance] = qr_base64


async def handle_group_event(instance: str, data: dict):
    pass  # Future: track group membership changes


async def handle_message_update(instance: str, data: dict):
    """Handle message updates (poll votes, read receipts, etc.)."""
    updates = data if isinstance(data, list) else [data]
    for update in updates:
        # Baileys nests the actual changes under "update"
        update_data = update.get("update", update)
        poll_updates = update_data.get("pollUpdates", [])
        if poll_updates:
            from storage.whatsapp_storage import save_poll_result
            for vote in poll_updates:
                poll_msg_id = vote.get("pollCreationMessageKey", {}).get("id", "")
                voter = (
                    vote.get("voter", "")
                    or update.get("key", {}).get("participant", "")
                    or update.get("key", {}).get("remoteJid", "")
                )
                selected = vote.get("selectedOptions", vote.get("vote", {}).get("selectedOptions", []))
                if poll_msg_id and voter:
                    save_poll_result(poll_msg_id, voter, selected)


# ---- SSE Broadcasting ----

async def _broadcast_alert(alert_data: dict):
    dead = []
    for q in alert_subscribers:
        try:
            q.put_nowait(alert_data)
        except asyncio.QueueFull:
            dead.append(q)
    for q in dead:
        alert_subscribers.remove(q)


async def _broadcast_inbound(message_data: dict):
    dead = []
    for q in inbound_subscribers:
        try:
            q.put_nowait(message_data)
        except asyncio.QueueFull:
            dead.append(q)
    for q in dead:
        inbound_subscribers.remove(q)


# ---- Utility ----

def _extract_message_text(msg: dict) -> str:
    message = msg.get("message", {})
    if not message:
        return ""
    # Try different message types
    if "conversation" in message:
        return message["conversation"]
    if "extendedTextMessage" in message:
        return message["extendedTextMessage"].get("text", "")
    if "imageMessage" in message:
        return message["imageMessage"].get("caption", "")
    if "videoMessage" in message:
        return message["videoMessage"].get("caption", "")
    if "documentMessage" in message:
        return message["documentMessage"].get("caption", "")
    return ""
