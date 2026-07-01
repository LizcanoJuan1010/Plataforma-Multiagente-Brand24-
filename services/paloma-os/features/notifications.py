"""
PipeOs - Sistema Unificado de Notificaciones.
Desacopla la creacion de alertas/briefs de su entrega multicanal.
Canales: Telegram, Email. Extensible a WhatsApp, push, etc.
Fire-and-forget: nunca bloquea la operacion principal.
"""
import asyncio
import html
import os
import re
import traceback
from datetime import datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo  # py3.9+
    _BOGOTA_TZ = ZoneInfo("America/Bogota")
except Exception:  # pragma: no cover — fallback si no hay tzdata
    _BOGOTA_TZ = timezone(timedelta(hours=-5))

from clients.telegram_service import send_message, send_document, get_alert_chat_id, list_connected_accounts
from clients.email_service import send_email
from storage.telegram_storage import get_alert_subscribers, get_brief_subscribers, toggle_subscriber
from db import get_db


_BLOCKED_PATTERNS = (
    "bot was blocked by the user",
    "user is deactivated",
    "chat not found",
    "bot was kicked",
)


async def _maybe_deactivate_blocked(chat_id, reason: str) -> None:
    """Si Telegram nos dice que el chat ya no es alcanzable, marca el sub
    como inactivo para no seguir martillando. Idempotente: si chat_id no
    está en telegram_subscribers, toggle_subscriber retorna False y no rompe.
    """
    if not reason:
        return
    low = reason.lower()
    if not any(p in low for p in _BLOCKED_PATTERNS):
        return
    try:
        cid_int = int(chat_id)
    except (TypeError, ValueError):
        return
    try:
        toggled = await toggle_subscriber(cid_int, False)
        if toggled:
            print(f"[Notifications] Sub {cid_int} desactivado automáticamente: {reason[:80]}")
    except Exception as e:
        print(f"[Notifications] _maybe_deactivate_blocked warn: {e}")


async def _log_brief_delivery(
    brief_id: str | None,
    channel: str,
    recipient: str,
    status: str,
    bot_id: str | None = None,
    error: str | None = None,
    sub_kind: str | None = None,
) -> None:
    """Append a row to brief_delivery_log. status ∈ {sent, message_only, failed}."""
    db = get_db()
    if db is None:
        return
    try:
        await db["brief_delivery_log"].insert_one({
            "brief_id": brief_id,
            "channel": channel,
            "recipient": str(recipient),
            "status": status,
            "bot_id": bot_id,
            "error": (error or "")[:500] if error else None,
            "sub_kind": sub_kind,  # "message" | "document" para distinguir paso fallido
            "attempted_at": datetime.now(timezone.utc).isoformat(),
        })
    except Exception as e:
        print(f"[Notifications] log_brief_delivery warn: {e}")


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


# Categorias del calendario inteligente: son eventos creados/aprobados por el
# usuario (recordatorios de reuniones, hitos legales), no ruido del monitor.
# Siempre pasan el gate — su utilidad no depende de un score de relevancia.
_ALWAYS_SEND_CATEGORIES = {"agenda", "hito", "recordatorio"}


def _should_send_to_telegram(alert: dict) -> tuple[bool, float, str]:
    """Devuelve (enviar, relevance_score, razon)."""
    severity = (alert.get("severity") or "info").lower()
    category = (alert.get("category") or "").lower()

    # Override: crisis critica real, siempre enviar.
    if severity == "critical" and category == "crisis":
        return True, float("inf"), "override:crisis_critica"

    # Override: recordatorios de calendario/agenda, siempre enviar.
    if category in _ALWAYS_SEND_CATEGORIES:
        return True, float("inf"), f"override:{category}"

    relevance = _compute_relevance_score(alert)
    threshold = _get_relevance_threshold()

    if relevance >= threshold:
        return True, relevance, f"relevance>={threshold:.1f}"
    return False, relevance, f"relevance<{threshold:.1f}"


# ---- Alert Dispatch ----


# Email de ALERTAS on/off. False = las alertas van SOLO por Telegram (el brief
# diario por correo NO se ve afectado). Cambiar a True para reactivar el email
# de alertas critical/warning. (Desactivado 2026-06-30 a pedido del usuario.)
ALERT_EMAIL_ENABLED = False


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

        # 2. Email de alertas (gated): por ahora SOLO el brief diario va por
        # correo; las alertas se entregan únicamente por Telegram.
        if ALERT_EMAIL_ENABLED and severity in ("critical", "warning"):
            email_sent = await _dispatch_alert_email(alert)
            result["email_sent"] = email_sent

    except Exception as e:
        print(f"[Notifications] Error en dispatch_alert: {e}")
        traceback.print_exc()

    return result


async def _dispatch_alert_telegram(alert: dict, severity: str, category: str) -> int:
    """Envia alerta a suscriptores de Telegram en modo multi-tenant.

    Cada `platform_account` conectada tiene su propio `bot_token` y
    `alert_chat_id`. Para cada cuenta conectada enviamos con SU token a:
      - su `alert_chat_id` (notificación al "dueño" del bot)
      - los subscribers cuyo `bot_id` coincide con esta cuenta
      - subscribers legacy (sin `bot_id`): se asignan al primer bot como fallback
    Un bot no puede escribir a chats que pertenecen a otro bot; por eso
    enrutamos cada chat con el token correcto.
    """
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

    accounts = await list_connected_accounts()
    subscribers = await get_alert_subscribers(severity, category)

    text = _format_alert_telegram(alert)

    # Legacy compat: si no hay accounts conectadas, caer al bot global único.
    if not accounts:
        alert_chat_targets = set()
        _alert_chat_id = get_alert_chat_id()
        if _alert_chat_id:
            alert_chat_targets.add(int(_alert_chat_id))
        for sub in subscribers:
            alert_chat_targets.add(sub["chat_id"])
        if not alert_chat_targets:
            return 0
        results = await asyncio.gather(
            *(send_message(cid, text) for cid in alert_chat_targets),
            return_exceptions=True,
        )
        sent = sum(1 for r in results if isinstance(r, dict) and r.get("ok"))
        if sent:
            print(f"[Notifications] Alerta Telegram (legacy) enviada a {sent}/{len(alert_chat_targets)}")
        return sent

    # Multi-tenant: una pasada por cada cuenta con su token propio.
    # Subscribers legacy (sin bot_id) van al primer account como fallback,
    # excepto los que ya son dueños de otro bot (evita enviar con token
    # equivocado a un chat que pertenece a otro bot).
    sent = 0
    eligible = 0
    failed: list[tuple[int | str, str, str]] = []  # (chat_id, bot_id, reason)
    fallback_bot_id = accounts[0]["bot_id"] if accounts else ""
    owner_chat_ids = {str(a["alert_chat_id"]) for a in accounts}

    for account in accounts:
        token = account["token"]
        bot_id = account["bot_id"]
        account_chat_id = account["alert_chat_id"]

        # Destinatarios para este bot: su alert_chat_id + subs suyos + legacy si es fallback
        targets: set[int | str] = set()
        try:
            targets.add(int(account_chat_id))
        except (TypeError, ValueError):
            targets.add(account_chat_id)

        for sub in subscribers:
            sub_bot_id = sub.get("bot_id", "")
            sub_chat_id = sub.get("chat_id")
            if sub_chat_id is None:
                continue
            # Match directo por bot_id
            if sub_bot_id == bot_id:
                targets.add(sub_chat_id)
                continue
            # Legacy sin bot_id: solo al fallback y solo si no es dueño de otro bot
            if (
                not sub_bot_id
                and bot_id == fallback_bot_id
                and str(sub_chat_id) not in owner_chat_ids
            ):
                targets.add(sub_chat_id)

        eligible += len(targets)
        if not targets:
            continue

        results = await asyncio.gather(
            *(send_message(cid, text, token_override=token) for cid in targets),
            return_exceptions=True,
        )
        for cid, r in zip(targets, results):
            if isinstance(r, dict) and r.get("ok"):
                sent += 1
            else:
                reason = r.get("reason", "unknown") if isinstance(r, dict) else str(r)
                failed.append((cid, bot_id, reason))

    if sent > 0 or failed:
        print(
            f"[Notifications] Alerta Telegram enviada a {sent}/{eligible} "
            f"({len(accounts)} bots conectados)"
        )
    for cid, bid, reason in failed:
        print(f"[Notifications] Alerta falló a chat_id={cid} bot_id={bid}: {reason}")
        await _maybe_deactivate_blocked(cid, reason)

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
    title = alert.get("title", "Alerta PipeOs")
    message = alert.get("message", "")
    category = alert.get("category", "general")
    timestamp = alert.get("timestamp", "")[:19]

    severity_colors = {"critical": "#dc2626", "warning": "#f59e0b", "info": "#3b82f6"}
    severity_labels = {"critical": "CRITICA", "warning": "ADVERTENCIA", "info": "INFO"}

    html = f"""
    <div style="font-family: -apple-system, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: {severity_colors.get(severity, '#3b82f6')}; color: white; padding: 16px; border-radius: 8px 8px 0 0;">
            <h2 style="margin: 0;">⚡ Alerta {severity_labels.get(severity, 'INFO')} — PipeOs</h2>
        </div>
        <div style="padding: 20px; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 8px 8px;">
            <p style="color: #6b7280; margin: 0 0 8px;">Categoria: <b>{category.upper()}</b> | {timestamp}</p>
            <h3 style="margin: 0 0 12px; color: #111827;">{title}</h3>
            <p style="color: #374151; line-height: 1.6;">{message[:1000]}</p>
        </div>
    </div>
    """

    subject = f"[{severity_labels.get(severity, 'ALERTA')}] {title[:80]} — PipeOs"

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


async def dispatch_brief(
    brief_data: dict,
    html: str,
    pdf_bytes: bytes,
    brief_id: str | None = None,
) -> dict:
    """
    Distribuye un brief via Telegram en modo multi-tenant.

    Cada `platform_account` con `status=connected` tiene su propio `bot_token`
    y `alert_chat_id`. Enviamos con el token de cada cuenta a:
      - su propio `alert_chat_id` (chat del dueño del bot)
      - suscriptores (`receive_briefs=true`) cuyo `bot_id` coincide con esta
        cuenta (se suscribieron por este bot)
      - suscriptores legacy (sin `bot_id`) ruteados al primer bot como fallback

    Un bot no puede escribir a chats que pertenecen a otro bot distinto — por
    eso antes solo 1 de N llegaba.

    Email se maneja por daily_brief._send_to_subscribers().

    Returns: {telegram_sent, telegram_eligible, telegram_pdf_failures}
    Un destinatario cuenta como "sent" sólo si el mensaje principal Y el PDF
    (cuando hay) llegaron correctamente.
    """
    result = {"telegram_sent": 0, "telegram_eligible": 0, "telegram_pdf_failures": 0}

    async def _try_chat(chat_id, token, bot_id):
        """Intenta enviar mensaje + PDF a un chat. Devuelve True si todo OK."""
        kwargs = {"token_override": token} if token else {}
        r = await send_message(chat_id, text, **kwargs)
        if not (isinstance(r, dict) and r.get("ok")):
            reason = r.get("reason", "unknown") if isinstance(r, dict) else str(r)
            await _log_brief_delivery(
                brief_id, "telegram", chat_id, "failed",
                bot_id=bot_id, error=reason, sub_kind="message",
            )
            await _maybe_deactivate_blocked(chat_id, reason)
            return False, reason, "message"
        if pdf_bytes:
            rd = await send_document(chat_id, pdf_bytes, pdf_filename, caption=pdf_caption, **kwargs)
            if not (isinstance(rd, dict) and rd.get("ok")):
                rd_reason = rd.get("reason", "unknown") if isinstance(rd, dict) else str(rd)
                await _log_brief_delivery(
                    brief_id, "telegram", chat_id, "message_only",
                    bot_id=bot_id, error=rd_reason, sub_kind="document",
                )
                return False, rd_reason, "document"
        await _log_brief_delivery(brief_id, "telegram", chat_id, "sent", bot_id=bot_id)
        return True, None, None

    try:
        accounts = await list_connected_accounts()
        subscribers = await get_brief_subscribers()

        text = _format_brief_telegram(brief_data)
        date_str = brief_data.get("fecha_generacion", "hoy")[:10]
        pdf_filename = f"briefing_{date_str}.pdf"
        pdf_caption = f"Briefing completo — {date_str}"

        # Legacy compat: sin accounts conectadas, usar bot global único.
        if not accounts:
            if not subscribers:
                return result
            sent = 0
            pdf_fail = 0
            for sub in subscribers:
                chat_id = sub.get("chat_id")
                if not chat_id:
                    continue
                ok, _err, kind = await _try_chat(chat_id, None, None)
                if ok:
                    sent += 1
                elif kind == "document":
                    pdf_fail += 1
            result["telegram_sent"] = sent
            result["telegram_eligible"] = len([s for s in subscribers if s.get("chat_id")])
            result["telegram_pdf_failures"] = pdf_fail
            return result

        sent = 0
        eligible = 0
        pdf_fail = 0
        failed: list[tuple[int | str, str, str]] = []  # (chat_id, bot_id, reason)
        fallback_bot_id = accounts[0]["bot_id"]
        owner_chat_ids = {str(a["alert_chat_id"]) for a in accounts}

        for account in accounts:
            token = account["token"]
            bot_id = account["bot_id"]
            account_chat_id = account["alert_chat_id"]

            targets: set[str] = set()
            targets.add(str(account_chat_id))
            for sub in subscribers:
                sub_chat_id = sub.get("chat_id")
                if not sub_chat_id:
                    continue
                sub_bot_id = sub.get("bot_id", "")
                if sub_bot_id == bot_id:
                    targets.add(str(sub_chat_id))
                elif (
                    not sub_bot_id
                    and bot_id == fallback_bot_id
                    and str(sub_chat_id) not in owner_chat_ids
                ):
                    targets.add(str(sub_chat_id))

            eligible += len(targets)

            for chat_id in targets:
                ok, reason, kind = await _try_chat(chat_id, token, bot_id)
                if ok:
                    sent += 1
                else:
                    if kind == "document":
                        pdf_fail += 1
                    failed.append((chat_id, bot_id, reason or "unknown"))

        result["telegram_sent"] = sent
        result["telegram_eligible"] = eligible
        result["telegram_pdf_failures"] = pdf_fail
        print(
            f"[Notifications] Brief Telegram: {sent}/{eligible} ok, pdf_fail={pdf_fail} "
            f"({len(accounts)} bots, {len(subscribers)} subs)"
        )
        for chat_id, bid, reason in failed:
            print(f"[Notifications] Brief falló a chat_id={chat_id} bot_id={bid}: {reason}")

    except Exception as e:
        print(f"[Notifications] Error en dispatch_brief: {e}")
        traceback.print_exc()

    return result


# ---- Formatters ----


# ---- Alert text cleaners ----
# El LLM monitor a veces antepone meta-comentarios como "Tengo información
# suficiente...", "Procedo con la respuesta final", etc., y emite el análisis
# en Markdown (###, ---, **). En Telegram eso se ve como ruido, así que
# limpiamos antes de formatear.

_PREAMBLE_PATTERNS = [
    # "Tengo información suficiente..." / "Tengo suficiente información..."
    re.compile(r"^\s*tengo\s+(?:suficiente\s+)?informaci[oó]n(?:\s+suficiente)?[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*(?:ya\s+)?cuento\s+con\s+(?:suficiente\s+)?informaci[oó]n[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*procedo\s+con\s+(?:la\s+)?respuesta[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*procedo\s+a\s+(?:generar|elaborar|responder|entregar)[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*voy\s+a\s+(?:proceder|generar|responder|entregar|elaborar|presentar)[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*he\s+consultado[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*tras\s+consultar[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*bas[aá]ndome\s+en\s+(?:las\s+herramientas|la\s+informaci[oó]n|los\s+datos)[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*de\s+acuerdo\s+(?:a|con)\s+(?:las\s+herramientas|los\s+resultados|la\s+informaci[oó]n)[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*con\s+la\s+informaci[oó]n\s+(?:obtenida|disponible|recolectada)[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*(?:a\s+continuaci[oó]n[, ]?\s*)?(?:presento|entrego|comparto|elaboro)\s+(?:el|la|mi)\s+(?:an[aá]lisis|respuesta|informe)[^\n]*\n?", re.IGNORECASE),
    re.compile(r"^\s*an[aá]lisis\s+completo\s*[:\.]?[^\n]*\n?", re.IGNORECASE),
]

_TITLE_TAG_RX = re.compile(r"^\s*\[(crisis|oportunidad|tendencia|menci[oó]n)\]\s*", re.IGNORECASE)


def _strip_preamble(text: str) -> str:
    if not text:
        return ""
    out = text
    # Aplicar patrones de forma iterativa: a veces el LLM repite la frase 2x.
    for _ in range(4):
        before = out
        for pat in _PREAMBLE_PATTERNS:
            out = pat.sub("", out, count=1)
        out = out.lstrip()
        if out == before:
            break
    return out


def _strip_markdown(text: str) -> str:
    """Convierte un fragmento Markdown a texto plano amigable para Telegram.
    Conserva listas numeradas/viñetas y saltos de línea significativos.
    """
    if not text:
        return ""
    lines = []
    for raw in text.split("\n"):
        line = raw.rstrip()
        # Separadores --- / *** / === : descartar.
        if re.fullmatch(r"\s*[-*=_]{3,}\s*", line):
            continue
        # Headers Markdown ### → texto plano (la línea queda como heading visual).
        line = re.sub(r"^\s*#{1,6}\s*", "", line)
        # Bold/italic Markdown → quitar marcadores (sin convertir a HTML para
        # evitar choques con la sanitización HTML posterior).
        line = re.sub(r"\*\*(.+?)\*\*", r"\1", line)
        line = re.sub(r"(?<!\*)\*(?!\s)(.+?)(?<!\s)\*(?!\*)", r"\1", line)
        line = re.sub(r"__([^_]+)__", r"\1", line)
        lines.append(line)
    # Colapsar bloques de >2 líneas vacías.
    out = "\n".join(lines)
    out = re.sub(r"\n{3,}", "\n\n", out).strip()
    return out


# Encabezados Markdown del análisis del monitor: "## 2. Impacto por candidato".
# Detectamos sólo headings que empiecen con "#" (cualquier nivel) para distinguir
# secciones reales de listas numeradas "1. Texto" dentro de un Resumen Ejecutivo.
_MD_HEADING_RX = re.compile(r"^(#{1,6})\s+(.*?)\s*$", re.MULTILINE)


def _md_sections(message: str) -> list[tuple[str, str]]:
    """Devuelve [(heading_clean, body), ...] particionando por headings Markdown.
    Si no hay headings Markdown, devuelve [("", message_completo)].
    """
    if not message:
        return []
    body = _strip_preamble(message)
    matches = list(_MD_HEADING_RX.finditer(body))
    if not matches:
        return [("", body.strip())]

    sections: list[tuple[str, str]] = []
    # Texto antes del primer heading (puede ser banner "RADAR POLÍTICO" o vacío).
    pre = body[: matches[0].start()].strip()
    if pre:
        sections.append(("", pre))
    for i, m in enumerate(matches):
        heading = m.group(2).strip().strip("*")
        # Quitar prefijo "N." si lo hay para comparación semántica.
        heading_norm = re.sub(r"^\s*\d+\s*[\.\)]\s*", "", heading)
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(body)
        sections.append((heading_norm, body[start:end].strip()))
    return sections


def _find_section(sections: list[tuple[str, str]], keywords: tuple[str, ...]) -> str:
    """Encuentra el body de la primera sección cuyo heading contenga alguno
    de los keywords (case-insensitive, sin tildes simplificado)."""
    for heading, content in sections:
        low = heading.lower()
        if any(k in low for k in keywords):
            return content
    return ""


def _clean_alert_title(title: str, message: str) -> str:
    """Devuelve un título corto e informativo. Prefiere el primer titular real
    dentro del Resumen Ejecutivo (p. ej. "Petro blinda a Cepeda") sobre el
    banner del análisis ("RADAR POLÍTICO — 11 de mayo …") o preámbulos.
    """
    raw_title = (title or "").strip()
    raw_title = _TITLE_TAG_RX.sub("", raw_title).strip().strip("[]").strip()
    cleaned = _strip_markdown(_strip_preamble(raw_title))

    def _looks_like_noise(s: str) -> bool:
        if not s or len(s) < 8:
            return True
        low = s.lower()
        # Preámbulos del LLM (varias variantes que ha emitido en producción).
        noise_starts = (
            "radar pol", "tengo informaci", "tengo suficiente",
            "ya cuento con", "cuento con", "procedo con", "procedo a",
            "voy a ", "he consultado", "tras consultar",
            "basándome", "basandome", "de acuerdo a", "de acuerdo con",
            "con la información", "con la informacion",
            "a continuación", "a continuacion",
            "presento", "entrego el ", "comparto el ", "elaboro el ",
            "análisis completo", "analisis completo",
            "análisis de inteligencia", "analisis de inteligencia",
        )
        if any(low.startswith(p) for p in noise_starts):
            return True
        # Heading puramente "fecha + días para elección" sin sustancia.
        if re.fullmatch(r"[A-ZÁÉÍÓÚÑ \-—|0-9]{8,}", s):
            return True
        return False

    # Si título original es ruidoso, buscar dentro del Resumen Ejecutivo el
    # primer ítem numerado en negrita: "1. **Petro blinda a Cepeda**: ..."
    if _looks_like_noise(cleaned):
        sections = _md_sections(message or "")
        resumen = _find_section(sections, ("resumen ejecutivo", "executive summary"))
        haystack = resumen or (sections[0][1] if sections else "")
        # Primero buscar primer ítem numerado con negrita.
        m = re.search(
            r"(?:^|\n)\s*\d+\.\s*\*\*([^*\n]{8,160})\*\*",
            haystack,
        )
        if m:
            cleaned = m.group(1).strip().rstrip(":").strip()
        else:
            # Fallback: primera línea con sustancia (post-strip).
            for line in _strip_markdown(haystack).split("\n"):
                candidate = line.strip().lstrip("-•*0123456789. )").strip()
                if 10 <= len(candidate) <= 160 and not _looks_like_noise(candidate):
                    cleaned = candidate
                    break

    cleaned = cleaned.rstrip(" .:-—")
    return cleaned[:140] if cleaned else "Alerta PipeOs"


def _extract_executive_summary(message: str, max_chars: int = 1400) -> str:
    """Extrae el contenido del 'Resumen Ejecutivo' completo si existe, o el
    primer bloque de prosa relevante si no hay secciones marcadas.
    """
    if not message:
        return ""
    sections = _md_sections(message)
    if not sections:
        return ""

    chunk = _find_section(sections, ("resumen ejecutivo", "executive summary",
                                      "panorama", "contexto", "qu[eé] pas[oó]"))
    if not chunk:
        # Sin sección marcada: usar el primer bloque no-banner.
        for heading, content in sections:
            if heading and re.search(r"radar|pulso del d", heading, re.IGNORECASE):
                continue
            if content and len(content) > 60:
                chunk = content
                break
        if not chunk:
            chunk = sections[0][1]

    clean = _strip_markdown(chunk).strip()
    if len(clean) > max_chars:
        cut = clean[:max_chars]
        last_dot = max(cut.rfind(". "), cut.rfind("\n\n"))
        if last_dot > max_chars * 0.55:
            clean = cut[: last_dot + 1].rstrip()
        else:
            clean = cut.rstrip() + "…"
    return clean


# Encabezados con prioridad: primero las secciones más accionables (qué hacer,
# recomendaciones concretas), luego implicaciones/oportunidades como fallback.
_ACTION_HEADING_PRIORITY: tuple[tuple[str, ...], ...] = (
    ("cómo actuar", "como actuar", "qué hacer", "que hacer",
     "acciones para el sujeto", "acciones recomendadas", "acciones estrat",
     "recomendaciones", "recomendación", "recomendacion",
     "el sujeto debe", "el sujeto debería", "el sujeto deberia", "el sujeto puede"),
    ("implicaciones para el sujeto", "oportunidades para el sujeto", "el sujeto hoy"),
)


def _extract_subject_actions(message: str, max_chars: int = 600) -> str:
    """Si el análisis incluye sección de recomendaciones / acciones para
    el sujeto, la devuelve como viñetas limpias. Si no, retorna "".
    """
    if not message:
        return ""
    sections = _md_sections(message)
    if not sections:
        return ""
    chunk = ""
    for tier in _ACTION_HEADING_PRIORITY:
        chunk = _find_section(sections, tier)
        if chunk:
            break
    if not chunk:
        return ""
    clean = _strip_markdown(chunk).strip()

    items: list[str] = []
    for raw in clean.split("\n"):
        line = raw.strip()
        if not line:
            continue
        # Quitar viñetas / numeración existentes para reformatear uniforme.
        line = re.sub(r"^[-•*]\s+", "", line)
        line = re.sub(r"^\d+[\.\)]\s+", "", line)
        if len(line) < 8:
            continue
        items.append(line)
        if len(items) >= 4:
            break

    if not items:
        return ""
    joined = "\n".join(f"• {it}" for it in items)
    if len(joined) > max_chars:
        joined = joined[: max_chars - 1].rstrip() + "…"
    return joined


def _format_bogota_time(iso_ts: str) -> str:
    """ISO UTC → 'DD mmm YYYY · HH:MM (Colombia)'. Vacío si no se puede parsear."""
    if not iso_ts:
        return ""
    try:
        s = iso_ts.replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        local = dt.astimezone(_BOGOTA_TZ)
    except Exception:
        return ""
    meses = ["ene", "feb", "mar", "abr", "may", "jun",
             "jul", "ago", "sep", "oct", "nov", "dic"]
    return f"{local.day:02d} {meses[local.month - 1]} {local.year} · {local.hour:02d}:{local.minute:02d} (Colombia)"


_CATEGORY_LABEL = {
    "crisis": "Crisis",
    "oportunidad": "Oportunidad",
    "tendencia": "Tendencia",
    "mencion": "Mención",
    "general": "General",
}


def _format_alert_telegram(alert: dict) -> str:
    """Formatea alerta como HTML para Telegram, sin ruido de Markdown ni
    meta-comentarios del LLM, con hora en zona Colombia y resumen completo.
    """
    severity = (alert.get("severity") or "info").lower()
    severity_emoji = {"info": "ℹ️", "warning": "⚠️", "critical": "🚨"}
    emoji = severity_emoji.get(severity, "📋")

    category_raw = (alert.get("category") or "general").lower()
    category_label = _CATEGORY_LABEL.get(category_raw, category_raw.capitalize())

    title = _clean_alert_title(alert.get("title", ""), alert.get("message", ""))
    summary = _extract_executive_summary(alert.get("message", ""))
    actions = _extract_subject_actions(alert.get("message", ""))
    bogota_ts = _format_bogota_time(alert.get("timestamp", ""))

    source_bits: list[str] = [category_label]
    if alert.get("source_name"):
        source_bits.append(str(alert["source_name"]))
    if bogota_ts:
        source_bits.append(bogota_ts)
    meta_line = " · ".join(source_bits)

    parts = [
        f"{emoji} <b>{html.escape(title)}</b>",
        f"<i>{html.escape(meta_line)}</i>",
    ]
    if summary:
        parts.append(html.escape(summary))
    if actions:
        parts.append(f"🕊 <b>Cómo actuar:</b>\n{html.escape(actions)}")
    if alert.get("source_url"):
        url = str(alert["source_url"])
        parts.append(f"🔗 <a href=\"{html.escape(url, quote=True)}\">Ver fuente</a>")

    text = "\n\n".join(parts)
    # Telegram tope mensaje 4096 chars; recortar conservando estructura.
    if len(text) > 4000:
        text = text[:3990].rstrip() + "…"
    return text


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

    # Subject analysis highlights
    # Compat: briefs nuevos usan "analisis_sujeto"; los historicos, "analisis_paloma".
    analisis = brief_data.get("analisis_sujeto", brief_data.get("analisis_paloma", {}))
    paloma_text = ""
    if analisis:
        fortalezas = analisis.get("fortalezas_detectadas", [])[:2]
        debilidades = analisis.get("debilidades_detectadas", [])[:2]
        oportunidades = analisis.get("oportunidades_inmediatas", [])[:2]

        if fortalezas or debilidades or oportunidades:
            paloma_text = "\n🕊️ <b>EL SUJETO HOY:</b>\n"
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
