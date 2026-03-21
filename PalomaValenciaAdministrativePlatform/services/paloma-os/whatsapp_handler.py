"""
PalomaOS - Handler de eventos WhatsApp (webhooks de Evolution API).
Procesa mensajes entrantes, rutea a agentes, detecta crisis, gestiona chatbot.
"""
import asyncio
import json
import re
from collections import deque
from datetime import datetime, timezone

from evolution_client import evolution_client
from whatsapp_storage import (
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

CRISIS_KEYWORDS = [
    r"escandalo", r"denuncia", r"fraude", r"corrupcion", r"soborno",
    r"investigacion\s+penal", r"captura", r"detencion", r"fake\s*news",
    r"noticia\s+falsa", r"desinformacion", r"manipulacion",
    r"abuso\s+de\s+poder", r"lavado\s+de\s+dinero", r"compra\s+de\s+votos",
    r"amenaza", r"atentado", r"violencia\s+politica", r"hackeo",
    r"filtracion", r"video\s+comprometedor", r"audio\s+filtrado",
    r"paloma\s+valencia.*escandalo", r"paloma\s+valencia.*denuncia",
]

CRISIS_PATTERN = re.compile("|".join(CRISIS_KEYWORDS), re.IGNORECASE)


def crisis_keyword_scan(text: str) -> tuple[bool, list[str]]:
    matches = CRISIS_PATTERN.findall(text)
    return bool(matches), list(set(matches))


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

        if is_group and await is_monitored_group(remote_jid):
            await _handle_group_message(instance, remote_jid, msg, message_content)
        elif not is_group:
            await _handle_direct_message(instance, remote_jid, msg, message_content)


async def _handle_group_message(instance: str, group_jid: str, msg: dict, text: str):
    # Save to storage
    sender = msg.get("key", {}).get("participant", "")
    await save_group_message(group_jid, {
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
    await save_chatbot_message(phone, {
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
    if not is_human_override(phone):
        await _chatbot_respond(instance, phone, text)


async def _chatbot_respond(instance: str, phone: str, user_message: str):
    """Route message to PalomaOS chatbot agent and respond."""
    # Import here to avoid circular imports
    from agents import AgentOrchestrator

    # Get or create orchestrator (reuse the global one from app.py)
    try:
        import app as app_module
        orchestrator = app_module.orchestrator
        if not orchestrator:
            return
    except (ImportError, AttributeError):
        return

    # Build conversation history from storage
    history = await get_chatbot_conversation(phone)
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
                await evolution_client.send_text(instance, phone, response)
                await save_chatbot_message(phone, {
                    "content": response,
                    "agent_id": "whatsapp_chatbot",
                }, direction="outbound")
                await save_audit_entry(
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
                await save_chatbot_message(phone, {
                    "content": f"[BLOCKED] {response}",
                    "agent_id": "whatsapp_chatbot",
                    "compliance_verdict": compliance.get("verdict"),
                    "compliance_reason": compliance.get("reason"),
                }, direction="blocked")
    except Exception as e:
        print(f"[WhatsApp Handler] Chatbot error for {phone}: {e}")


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
        await save_alert(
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
        print(f"[WhatsApp Handler] Crisis pipeline error: {e}")


# ---- Compliance Gate ----

# Lazy-loaded compliance engine (set by app.py lifespan)
_compliance_engine = None


def set_compliance_engine(engine) -> None:
    """Called by app.py to inject the ComplianceEngine instance."""
    global _compliance_engine
    _compliance_engine = engine


async def compliance_gate(message_text: str, context: str = "general") -> dict:
    """Pre-send compliance check: rule engine (0 tokens) + LLM fallback."""

    # STEP 1: Fast rule-based check (instantaneous, 0 tokens)
    rule_violations = []
    if _compliance_engine is not None:
        rule_violations = _compliance_engine.check_message(message_text, context)

        # If any critical violation from rules, reject immediately (no LLM needed)
        critical = [v for v in rule_violations if v["severity"] == "critical"]
        if critical:
            return {
                "verdict": "RECHAZADO",
                "reason": f"Viola regla: {critical[0]['rule_name']} — {critical[0]['description']}",
                "suggestions": f"Eliminar referencias a: {', '.join(critical[0].get('matched_keywords', []))}",
                "rule_violations": critical,
            }

    # STEP 2: LLM-based check (for nuanced cases not covered by rules)
    try:
        import app as app_module
        orchestrator = app_module.orchestrator
        if not orchestrator:
            result = {"verdict": "APROBADO", "reason": "Orchestrator not available", "suggestions": ""}
            if rule_violations:
                result["warnings"] = rule_violations
            return result
    except (ImportError, AttributeError):
        result = {"verdict": "APROBADO", "reason": "Orchestrator not available", "suggestions": ""}
        if rule_violations:
            result["warnings"] = rule_violations
        return result

    try:
        prompt = (
            f"Evalua este mensaje de WhatsApp para cumplimiento con normativa electoral colombiana.\n\n"
            f"MENSAJE: {message_text}\n"
            f"CONTEXTO DE ENVIO: {context}\n\n"
            f"Responde UNICAMENTE con un JSON valido en este formato exacto:\n"
            f'{{"verdict": "APROBADO", "reason": "razon", "suggestions": "sugerencias"}}\n\n'
            f"Los valores posibles de verdict son: APROBADO, REQUIERE_AJUSTES, RECHAZADO"
        )

        response = await orchestrator.run_agent(
            agent_id="legal_compliance_checker",
            user_message=prompt,
        )

        result = {"verdict": "APROBADO", "reason": "Auto-approved (no analysis available)", "suggestions": ""}

        if response:
            # Try to extract JSON from response (handle nested braces)
            try:
                result = json.loads(response)
            except (json.JSONDecodeError, ValueError):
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
                            except (json.JSONDecodeError, ValueError):
                                pass
                            break

        # STEP 3: Attach rule warnings to LLM result
        if rule_violations:
            result["warnings"] = rule_violations

        return result

    except Exception as e:
        print(f"[WhatsApp Handler] Compliance check error: {e}")
        result = {"verdict": "APROBADO", "reason": f"Error: {e}", "suggestions": ""}
        if rule_violations:
            result["warnings"] = rule_violations
        return result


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
            from whatsapp_storage import save_poll_result
            for vote in poll_updates:
                poll_msg_id = vote.get("pollCreationMessageKey", {}).get("id", "")
                voter = (
                    vote.get("voter", "")
                    or update.get("key", {}).get("participant", "")
                    or update.get("key", {}).get("remoteJid", "")
                )
                selected = vote.get("selectedOptions", vote.get("vote", {}).get("selectedOptions", []))
                if poll_msg_id and voter:
                    await save_poll_result(poll_msg_id, voter, selected)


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
