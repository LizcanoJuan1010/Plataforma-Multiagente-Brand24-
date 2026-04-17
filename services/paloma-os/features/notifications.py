"""
PalomaOS - Sistema Unificado de Notificaciones.
Desacopla la creacion de alertas/briefs de su entrega multicanal.
Canales: Telegram, Email. Extensible a WhatsApp, push, etc.
Fire-and-forget: nunca bloquea la operacion principal.
"""
import asyncio
import os
import traceback

from clients.telegram_service import send_message, send_document, get_alert_chat_id, list_connected_accounts
from clients.email_service import send_email
from storage.telegram_storage import get_alert_subscribers, get_brief_subscribers


# ---- Telegram Relevance Gate ----
# Filtra alertas de bajo impacto antes del dispatch a Telegram.
# Formula: relevance = monitor_score*0.6 + |sentiment_score|*5 + crisis_bonus
# - monitor_score: 0-10 (peso keywords de la campana)
# - sentiment_score: -1..+1 (intensidad emocional, signo no importa)
# - crisis_bonus: +2 si category == "crisis"
# Overrides (siempre envia, ignora threshold):
# - severity=="critical" AND category=="crisis"  (crisis real confirmada)
# Override por env: PALOMA_TELEGRAM_RELEVANCE_THRESHOLD (default 7.0)
# Fail-open: ante error o datos faltantes graves, envia igual.

_DEFAULT_RELEVANCE_THRESHOLD = 7.0


def _get_relevance_threshold() -> float:
    raw = os.getenv("PALOMA_TELEGRAM_RELEVANCE_THRESHOLD")
    if not raw:
        return _DEFAULT_RELEVANCE_THRESHOLD
    try:
        return float(raw)
    except (TypeError, ValueError):
        return _DEFAULT_RELEVANCE_THRESHOLD


def _compute_relevance_score(alert: dict) -> float:
    try:
        monitor_score = float(alert.get("monitor_score") or 0.0)
        sentiment_score = float(alert.get("sentiment_score") or 0.0)
        category = (alert.get("category") or "").lower()
        crisis_bonus = 2.0 if category == "crisis" else 0.0
        return monitor_score * 0.6 + abs(sentiment_score) * 5.0 + crisis_bonus
    except (TypeError, ValueError):
        return float("inf")  # fail-open: ante basura, deja pasar


def _should_send_to_telegram(alert: dict) -> tuple[bool, float, str]:
    """Devuelve (enviar, relevance_score, razon)."""
    severity = (alert.get("severity") or "info").lower()
    category = (alert.get("category") or "").lower()

    # Override: crisis critica real, siempre enviar.
    if severity == "critical" and category == "crisis":
        return True, float("inf"), "override:crisis_critica"

    relevance = _compute_relevance_score(alert)
    threshold = _get_relevance_threshold()

    if relevance >= threshold:
        return True, relevance, f"relevance>={threshold:.1f}"
    return False, relevance, f"relevance<{threshold:.1f}"


# ---- Alert Dispatch ----


async def dispatch_alert(alert: dict) -> dict:
    """
    Envia una alerta a todos los canales configurados.
    Llamado via asyncio.create_task() desde create_alert().
    Nunca lanza excepciones.
    """
    result = {"telegram_sent": 0, "email_sent": 0}

    try:
        severity = alert.get("severity", "info")
        category = alert.get("category", "general")

        # 1. Telegram: enviar a suscriptores segun preferencias
        tg_sent = await _dispatch_alert_telegram(alert, severity, category)
        result["telegram_sent"] = tg_sent

        # 2. Email: solo para alertas critical o warning
        if severity in ("critical", "warning"):
            email_sent = await _dispatch_alert_email(alert)
            result["email_sent"] = email_sent

    except Exception as e:
        print(f"[Notifications] Error en dispatch_alert: {e}")
        traceback.print_exc()

    return result


async def _dispatch_alert_telegram(alert: dict, severity: str, category: str) -> int:
    """Envia alerta a suscriptores de Telegram."""
    # Relevance gate: filtrar ruido (alertas de bajo impacto / sentimiento neutro).
    send, relevance, reason = _should_send_to_telegram(alert)
    if not send:
        title = (alert.get("title") or "")[:80]
        print(
            f"[Notifications] Alerta filtrada (no Telegram) | "
            f"relevance={relevance:.2f} sev={severity} cat={category} "
            f"motivo={reason} | {title}"
        )
        return 0

    # Get matching subscribers
    subscribers = await get_alert_subscribers(severity, category)

    # Also send to the configured alert chat if set
    alert_chat_targets = set()
    _alert_chat_id = get_alert_chat_id()
    if _alert_chat_id:
        alert_chat_targets.add(int(_alert_chat_id))

    for sub in subscribers:
        alert_chat_targets.add(sub["chat_id"])

    if not alert_chat_targets:
        return 0

    text = _format_alert_telegram(alert)

    sent = 0
    tasks = [send_message(chat_id, text) for chat_id in alert_chat_targets]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    for r in results:
        if isinstance(r, dict) and r.get("ok"):
            sent += 1

    if sent > 0:
        print(f"[Notifications] Alerta Telegram enviada a {sent}/{len(alert_chat_targets)}")

    return sent


async def _dispatch_alert_email(alert: dict) -> int:
    """Envia alerta critica por email a suscriptores de briefs."""
    try:
        from features.daily_brief import _get_subscribers
    except ImportError:
        return 0

    subscribers = await _get_subscribers()
    if not subscribers:
        return 0

    severity = alert.get("severity", "info")
    title = alert.get("title", "Alerta PalomaOS")
    message = alert.get("message", "")
    category = alert.get("category", "general")
    timestamp = alert.get("timestamp", "")[:19]

    severity_colors = {"critical": "#dc2626", "warning": "#f59e0b", "info": "#3b82f6"}
    severity_labels = {"critical": "CRITICA", "warning": "ADVERTENCIA", "info": "INFO"}

    html = f"""
    <div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: {severity_colors.get(severity, '#3b82f6')}; color: white; padding: 16px; border-radius: 8px 8px 0 0;">
            <h2 style="margin: 0;">⚡ Alerta {severity_labels.get(severity, 'INFO')} — PalomaOS</h2>
        </div>
        <div style="padding: 20px; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 8px 8px;">
            <p style="color: #6b7280; margin: 0 0 8px;">Categoria: <b>{category.upper()}</b> | {timestamp}</p>
            <h3 style="margin: 0 0 12px; color: #111827;">{title}</h3>
            <p style="color: #374151; line-height: 1.6;">{message[:1000]}</p>
        </div>
    </div>
    """

    subject = f"[{severity_labels.get(severity, 'ALERTA')}] {title[:80]} — PalomaOS"

    sent = 0
    for sub in subscribers:
        email = sub.get("email", "")
        if not email:
            continue
        r = await send_email(to=email, subject=subject, html=html)
        if r.get("status") == "sent":
            sent += 1

    if sent > 0:
        print(f"[Notifications] Alerta email enviada a {sent}/{len(subscribers)}")

    return sent


# ---- Brief Dispatch ----


async def dispatch_brief(brief_data: dict, html: str, pdf_bytes: bytes) -> dict:
    """
    Distribuye un brief via Telegram en modo multi-tenant.

    Cada `platform_account` con `status=connected` tiene su propio `bot_token`
    y `alert_chat_id`. Enviamos con el token de cada cuenta a su propio chat
    (un bot no puede escribir a un chat que pertenece a otro bot distinto — por
    eso antes solo 1 de 3 llegaba).

    Adicionalmente procesa `telegram_subscribers` legacy (receive_briefs=true)
    que no estén cubiertos por una platform_account: estos reciben con el token
    del primer account conectado (mejor esfuerzo, puede fallar si el bot no
    conoce ese chat).

    Email se maneja por daily_brief._send_to_subscribers().
    """
    result = {"telegram_sent": 0, "telegram_eligible": 0}

    try:
        accounts = await list_connected_accounts()
        legacy_subscribers = await get_brief_subscribers()

        # chat_ids ya cubiertos por las cuentas conectadas (evitar duplicados)
        covered_chat_ids = {str(a["alert_chat_id"]) for a in accounts}

        # Legacy subscribers = los que NO tienen account con su propio token
        legacy_pending = [
            s for s in legacy_subscribers
            if str(s.get("chat_id")) not in covered_chat_ids
        ]

        eligible = len(accounts) + len(legacy_pending)
        result["telegram_eligible"] = eligible

        if eligible == 0:
            return result

        text = _format_brief_telegram(brief_data)
        date_str = brief_data.get("fecha_generacion", "hoy")[:10]
        pdf_filename = f"briefing_{date_str}.pdf"
        pdf_caption = f"Briefing completo — {date_str}"

        sent = 0
        failed = []  # (chat_id, reason)

        # 1) Enviar a cada cuenta conectada con SU propio token → SU propio chat
        for account in accounts:
            chat_id = account["alert_chat_id"]
            token = account["token"]
            r = await send_message(chat_id, text, token_override=token)
            if not (isinstance(r, dict) and r.get("ok")):
                failed.append((chat_id, r.get("reason", "unknown")))
                continue
            if pdf_bytes:
                await send_document(
                    chat_id, pdf_bytes, pdf_filename, caption=pdf_caption,
                    token_override=token,
                )
            sent += 1

        # 2) Legacy subscribers: usar el token del primer account disponible
        #    (no ideal, puede fallar si el bot no conoce ese chat, pero mantiene
        #    compatibilidad con suscripciones manuales que no usaron el flujo OAuth).
        fallback_token = accounts[0]["token"] if accounts else None
        for sub in legacy_pending:
            chat_id = sub.get("chat_id")
            if not chat_id:
                continue
            r = await send_message(chat_id, text, token_override=fallback_token)
            if not (isinstance(r, dict) and r.get("ok")):
                failed.append((chat_id, r.get("reason", "unknown")))
                continue
            if pdf_bytes:
                await send_document(
                    chat_id, pdf_bytes, pdf_filename, caption=pdf_caption,
                    token_override=fallback_token,
                )
            sent += 1

        result["telegram_sent"] = sent
        print(f"[Notifications] Brief Telegram enviado a {sent}/{eligible} elegibles"
              f" ({len(accounts)} cuentas + {len(legacy_pending)} legacy)")
        for chat_id, reason in failed:
            print(f"[Notifications] Brief falló a chat_id={chat_id}: {reason}")

    except Exception as e:
        print(f"[Notifications] Error en dispatch_brief: {e}")
        traceback.print_exc()

    return result


# ---- Formatters ----


def _format_alert_telegram(alert: dict) -> str:
    """Formatea alerta como HTML para Telegram."""
    severity = alert.get("severity", "info")
    severity_emoji = {"info": "ℹ️", "warning": "⚠️", "critical": "🚨"}
    emoji = severity_emoji.get(severity, "📋")

    category = alert.get("category", "general").upper()
    title = alert.get("title", "Sin titulo")
    message = alert.get("message", "")[:500]
    timestamp = alert.get("timestamp", "")[:19]

    source = ""
    if alert.get("source_name"):
        source = f"\n📰 Fuente: {alert['source_name']}"
    if alert.get("source_url"):
        source += f"\n🔗 <a href=\"{alert['source_url']}\">Ver mas</a>"

    return (
        f"{emoji} <b>ALERTA — {category}</b>\n\n"
        f"<b>{title}</b>\n\n"
        f"{message}\n"
        f"{source}\n"
        f"\n<i>{timestamp}</i>"
    )


def _format_brief_telegram(brief_data: dict) -> str:
    """Formatea el informe de inteligencia estrategica para Telegram."""
    semaforo = brief_data.get("semaforo", "?")
    semaforo_emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")
    fecha = brief_data.get("fecha_generacion", "?")
    dias = brief_data.get("dias_para_eleccion", "?")

    # Frase del dia
    frase = brief_data.get("frase_del_dia", "")
    frase_text = f"\n💡 <i>\"{frase}\"</i>\n" if frase else ""

    # Pulso del dia (strategic analysis, not just summary)
    pulso = brief_data.get("pulso_del_dia", brief_data.get("resumen_ejecutivo", "Sin analisis."))
    # Truncate for Telegram but keep enough to be useful
    pulso_truncated = pulso[:800] if pulso else ""

    # Paloma analysis highlights
    analisis = brief_data.get("analisis_paloma", {})
    paloma_text = ""
    if analisis:
        fortalezas = analisis.get("fortalezas_detectadas", [])[:2]
        debilidades = analisis.get("debilidades_detectadas", [])[:2]
        oportunidades = analisis.get("oportunidades_inmediatas", [])[:2]

        if fortalezas or debilidades or oportunidades:
            paloma_text = "\n🕊️ <b>PALOMA HOY:</b>\n"
            for f in fortalezas:
                paloma_text += f"  ✅ {f[:100]}\n"
            for d in debilidades:
                paloma_text += f"  ⚠️ {d[:100]}\n"
            for o in oportunidades:
                paloma_text += f"  💡 {o[:100]}\n"

    # Battle of narratives
    narrativa = brief_data.get("batalla_de_narrativas", {})
    narrativa_text = ""
    if narrativa and narrativa.get("narrativa_dominante_hoy"):
        narrativa_text = (
            f"\n📢 <b>NARRATIVA:</b> {narrativa['narrativa_dominante_hoy'][:120]}\n"
            f"   Controla: {narrativa.get('quien_la_controla', 'N/A')[:60]}\n"
        )
        if narrativa.get("recomendacion_narrativa"):
            narrativa_text += f"   → {narrativa['recomendacion_narrativa'][:120]}\n"

    # Top strategic actions (urgent ones first)
    acciones = brief_data.get("acciones_estrategicas", brief_data.get("acciones_recomendadas", []))[:4]
    acciones_text = ""
    if acciones:
        acciones_text = "\n⚡ <b>ACCIONES ESTRATEGICAS:</b>\n"
        for i, a in enumerate(acciones, 1):
            if isinstance(a, dict):
                urg = a.get("urgencia", "")
                urg_emoji = {"inmediata": "🔴", "hoy": "🟠", "esta_semana": "🔵"}.get(urg, "")
                acciones_text += f"  {i}. {urg_emoji} [{a.get('responsable', 'equipo').upper()}] {a.get('accion', '')[:120]}\n"
            else:
                acciones_text += f"  {i}. {str(a)[:120]}\n"

    # Crisis level
    crisis = brief_data.get("prediccion_crisis", {})
    crisis_text = ""
    if crisis:
        nivel = crisis.get("nivel_alerta", "verde")
        nivel_emoji = {"verde": "🟢", "amarillo": "🟡", "naranja": "🟠", "rojo": "🔴"}.get(nivel, "⚪")
        crisis_text = f"\n🔮 <b>CRISIS:</b> {nivel_emoji} {nivel.upper()} — {crisis.get('resumen_nivel', '')[:150]}\n"

    return (
        f"{semaforo_emoji} <b>INTELIGENCIA ESTRATEGICA — {fecha}</b>\n"
        f"📅 {dias} dias para la eleccion\n"
        f"{frase_text}\n"
        f"<b>PULSO DEL DIA:</b>\n{pulso_truncated}\n"
        f"{paloma_text}"
        f"{narrativa_text}"
        f"{acciones_text}"
        f"{crisis_text}\n"
        f"📄 <i>Informe completo en PDF adjunto</i>"
    )
