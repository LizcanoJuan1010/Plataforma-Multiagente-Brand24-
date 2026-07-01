"""
PipeOs - Email Service.
Metodo principal: SMTP (Gmail u otro proveedor).
Fallback: Resend SDK si SMTP no esta configurado.
"""
import asyncio
import smtplib
import time
import traceback
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders

# Texto plano por defecto cuando un caller solo manda HTML. Mantener corto.
_DEFAULT_TEXT_FALLBACK = (
    "Este correo contiene una version HTML. Si no la ves correctamente, "
    "abre el adjunto o revisa el panel de PipeOs."
)

from config import (
    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM_EMAIL,
    RESEND_API_KEY, RESEND_FROM_EMAIL,
)

# ---- Resend circuit breaker ----
# Si el dominio del FROM no está verificado en Resend, los envíos fallan en
# bloque y llenan los logs (374 errores/24h observados). Detectamos el primer
# fallo de "domain not verified" y entramos en modo circuit-open por 1h:
# durante ese tiempo, send via Resend devuelve {status:"skipped"} sin llamar
# al API. Igual con rate-limit: respetamos un cool-down corto.
_resend_circuit_open_until: float = 0.0
_resend_circuit_reason: str = ""
_resend_last_send_ts: float = 0.0
_RESEND_DOMAIN_COOLDOWN = 3600  # 1h
_RESEND_RATELIMIT_COOLDOWN = 30  # 30s
_RESEND_MIN_INTERVAL = 0.25      # ≤4 req/s para evitar 429 (límite 5/s)


def _resend_circuit_status() -> str | None:
    """Devuelve la razón si el circuit está abierto, o None si OK."""
    if time.time() < _resend_circuit_open_until:
        return _resend_circuit_reason
    return None


def _open_resend_circuit(reason: str, cooldown: int):
    global _resend_circuit_open_until, _resend_circuit_reason
    _resend_circuit_open_until = time.time() + cooldown
    _resend_circuit_reason = reason
    print(f"[Email] Resend circuit OPEN ({cooldown}s): {reason}")


async def send_email(
    to: str | list[str],
    subject: str,
    html: str,
    attachments: list[dict] | None = None,
    text: str | None = None,
) -> dict:
    """
    Send an email via SMTP (primary) or Resend (fallback).

    Args:
        to: Email address or list of addresses.
        subject: Email subject line.
        html: HTML body content.
        attachments: Optional list of dicts with keys:
            - filename: str
            - content: bytes (raw file content)
        text: Optional plain-text body. Si se provee, el correo se arma como
            multipart/alternative (text + html), mejor para entregabilidad y
            como fallback. Si se omite, se usa un texto generico minimo.

    Returns:
        {"status": "sent"} on success,
        {"status": "skipped", "reason": "..."} if not configured,
        {"status": "error", "reason": "..."} on failure.
    """
    # Primary: SMTP
    if SMTP_USER and SMTP_PASSWORD:
        return await _send_via_smtp(to, subject, html, attachments, text)

    # Fallback: Resend
    if RESEND_API_KEY:
        return await _send_via_resend(to, subject, html, attachments, text)

    print(f"[Email] Ningun metodo configurado — email a {to} no enviado. Configure SMTP_USER/SMTP_PASSWORD o RESEND_API_KEY.")
    return {"status": "skipped", "reason": "No email provider configured"}


async def _send_via_smtp(
    to: str | list[str],
    subject: str,
    html: str,
    attachments: list[dict] | None = None,
    text: str | None = None,
) -> dict:
    """Send email via SMTP (Gmail, Outlook, etc.)."""
    recipients = to if isinstance(to, list) else [to]
    from_email = SMTP_FROM_EMAIL or SMTP_USER

    try:
        msg = MIMEMultipart("mixed")
        msg["From"] = f"PipeOs <{from_email}>"
        msg["To"] = ", ".join(recipients)
        msg["Subject"] = subject

        # Cuerpo como multipart/alternative: el cliente elige text o html.
        # El orden importa: text primero, html despues (mas rico = preferido).
        body = MIMEMultipart("alternative")
        body.attach(MIMEText(text or _DEFAULT_TEXT_FALLBACK, "plain", "utf-8"))
        body.attach(MIMEText(html, "html", "utf-8"))
        msg.attach(body)

        # Attachments
        if attachments:
            for att in attachments:
                part = MIMEBase("application", "octet-stream")
                part.set_payload(att["content"])
                encoders.encode_base64(part)
                part.add_header(
                    "Content-Disposition",
                    f'attachment; filename="{att["filename"]}"',
                )
                msg.attach(part)

        # Run SMTP in executor to avoid blocking the event loop
        loop = asyncio.get_running_loop()
        await loop.run_in_executor(
            None,
            _smtp_send_sync,
            from_email, recipients, msg.as_string(),
        )

        print(f"[Email] SMTP enviado a {recipients}")
        return {"status": "sent"}

    except Exception as e:
        print(f"[Email] SMTP error enviando a {recipients}: {e}")
        traceback.print_exc()
        return {"status": "error", "reason": str(e)}


def _smtp_send_sync(from_email: str, recipients: list[str], msg_string: str):
    """Synchronous SMTP send (runs in thread executor)."""
    if SMTP_PORT == 465:
        # SSL-only port
        with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=30) as server:
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.sendmail(from_email, recipients, msg_string)
    else:
        # STARTTLS (port 587 or similar)
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.sendmail(from_email, recipients, msg_string)


async def _send_via_resend(
    to: str | list[str],
    subject: str,
    html: str,
    attachments: list[dict] | None = None,
    text: str | None = None,
) -> dict:
    """Fallback: send via Resend SDK con circuit breaker y throttle."""
    global _resend_last_send_ts

    # Circuit breaker: si está abierto, devolver skipped sin llamar al API.
    if (reason := _resend_circuit_status()):
        return {"status": "skipped", "reason": f"resend_circuit_open: {reason}"}

    # Throttle local para no superar 5 req/s de Resend.
    delta = time.time() - _resend_last_send_ts
    if delta < _RESEND_MIN_INTERVAL:
        await asyncio.sleep(_RESEND_MIN_INTERVAL - delta)

    try:
        import base64
        import resend
        resend.api_key = RESEND_API_KEY

        recipients = to if isinstance(to, list) else [to]

        resend_attachments = []
        if attachments:
            for att in attachments:
                resend_attachments.append({
                    "filename": att["filename"],
                    "content": base64.b64encode(att["content"]).decode("utf-8"),
                })

        params = {
            "from": RESEND_FROM_EMAIL or "PipeOs <onboarding@resend.dev>",
            "to": recipients,
            "subject": subject,
            "html": html,
        }
        if text:
            params["text"] = text
        if resend_attachments:
            params["attachments"] = resend_attachments

        result = resend.Emails.send(params)
        _resend_last_send_ts = time.time()
        print(f"[Email] Resend enviado a {recipients}: {result.get('id', 'ok')}")
        return {"id": result.get("id", ""), "status": "sent"}

    except Exception as e:
        msg = str(e)
        # Dominio no verificado: error permanente — abrir circuit por 1h.
        if "not verified" in msg or "domain is not verified" in msg.lower():
            _open_resend_circuit(f"domain not verified ({msg[:120]})", _RESEND_DOMAIN_COOLDOWN)
            return {"status": "skipped", "reason": "domain_not_verified"}
        # Rate limit: cool-down corto.
        if "Too many requests" in msg or "rate limit" in msg.lower() or "429" in msg:
            _open_resend_circuit(f"rate limit hit", _RESEND_RATELIMIT_COOLDOWN)
            return {"status": "skipped", "reason": "rate_limited"}
        # Resto: log normal.
        print(f"[Email] Resend error enviando a {to}: {e}")
        return {"status": "error", "reason": msg}
