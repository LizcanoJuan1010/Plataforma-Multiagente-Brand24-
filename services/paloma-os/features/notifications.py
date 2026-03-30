"""
PalomaOS - Sistema Unificado de Notificaciones.
Desacopla la creacion de alertas/briefs de su entrega multicanal.
Canales: Telegram, Email. Extensible a WhatsApp, push, etc.
Fire-and-forget: nunca bloquea la operacion principal.
"""
import asyncio
import traceback

from clients.telegram_service import send_message, send_document, get_alert_chat_id
from clients.email_service import send_email
from storage.telegram_storage import get_alert_subscribers, get_brief_subscribers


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
    Distribuye un brief via Telegram a suscriptores con receive_briefs=True.
    Email ya es manejado por daily_brief._send_to_subscribers().
    """
    result = {"telegram_sent": 0}

    try:
        subscribers = await get_brief_subscribers()

        # Also send to alert chat if configured
        chat_ids = set()
        _alert_chat_id = get_alert_chat_id()
        if _alert_chat_id:
            chat_ids.add(int(_alert_chat_id))
        for sub in subscribers:
            chat_ids.add(sub["chat_id"])

        if not chat_ids:
            return result

        text = _format_brief_telegram(brief_data)
        date_str = brief_data.get("fecha_generacion", "hoy")[:10]

        sent = 0
        for chat_id in chat_ids:
            # Send summary text
            r = await send_message(chat_id, text)
            if not (isinstance(r, dict) and r.get("ok")):
                continue

            # Send PDF if available
            if pdf_bytes:
                await send_document(
                    chat_id,
                    pdf_bytes,
                    f"briefing_{date_str}.pdf",
                    caption=f"Briefing completo — {date_str}",
                )
            sent += 1

        result["telegram_sent"] = sent
        if sent > 0:
            print(f"[Notifications] Brief Telegram enviado a {sent}/{len(chat_ids)}")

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
    """Formatea resumen del brief para Telegram."""
    semaforo = brief_data.get("semaforo", "?")
    semaforo_emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")
    fecha = brief_data.get("fecha_generacion", "?")

    resumen = brief_data.get("resumen_ejecutivo", "Sin resumen.")[:600]

    top_noticias = brief_data.get("top_noticias", [])[:3]
    noticias_text = ""
    if top_noticias:
        noticias_text = "\n<b>Top Noticias:</b>\n"
        for i, n in enumerate(top_noticias, 1):
            titulo = n.get("titulo", "?") if isinstance(n, dict) else str(n)
            noticias_text += f"  {i}. {titulo[:100]}\n"

    acciones = brief_data.get("acciones_recomendadas", [])[:3]
    acciones_text = ""
    if acciones:
        acciones_text = "\n<b>Acciones:</b>\n"
        for i, a in enumerate(acciones, 1):
            accion_str = a if isinstance(a, str) else str(a)
            acciones_text += f"  {i}. {accion_str[:100]}\n"

    return (
        f"{semaforo_emoji} <b>BRIEFING DIARIO — {fecha}</b>\n\n"
        f"{resumen}\n"
        f"{noticias_text}"
        f"{acciones_text}\n"
        f"<i>PDF adjunto a continuacion</i>"
    )
