"""
PalomaOS - Email Service.
Metodo principal: SMTP (Gmail u otro proveedor).
Fallback: Resend SDK si SMTP no esta configurado.
"""
import asyncio
import smtplib
import traceback
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders

from config import (
    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM_EMAIL,
    RESEND_API_KEY, RESEND_FROM_EMAIL,
)


async def send_email(
    to: str | list[str],
    subject: str,
    html: str,
    attachments: list[dict] | None = None,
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

    Returns:
        {"status": "sent"} on success,
        {"status": "skipped", "reason": "..."} if not configured,
        {"status": "error", "reason": "..."} on failure.
    """
    # Primary: SMTP
    if SMTP_USER and SMTP_PASSWORD:
        return await _send_via_smtp(to, subject, html, attachments)

    # Fallback: Resend
    if RESEND_API_KEY:
        return await _send_via_resend(to, subject, html, attachments)

    print(f"[Email] Ningun metodo configurado — email a {to} no enviado. Configure SMTP_USER/SMTP_PASSWORD o RESEND_API_KEY.")
    return {"status": "skipped", "reason": "No email provider configured"}


async def _send_via_smtp(
    to: str | list[str],
    subject: str,
    html: str,
    attachments: list[dict] | None = None,
) -> dict:
    """Send email via SMTP (Gmail, Outlook, etc.)."""
    recipients = to if isinstance(to, list) else [to]
    from_email = SMTP_FROM_EMAIL or SMTP_USER

    try:
        msg = MIMEMultipart()
        msg["From"] = f"PalomaOS <{from_email}>"
        msg["To"] = ", ".join(recipients)
        msg["Subject"] = subject

        msg.attach(MIMEText(html, "html", "utf-8"))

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
) -> dict:
    """Fallback: send via Resend SDK."""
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
            "from": RESEND_FROM_EMAIL or "PalomaOS <onboarding@resend.dev>",
            "to": recipients,
            "subject": subject,
            "html": html,
        }
        if resend_attachments:
            params["attachments"] = resend_attachments

        result = resend.Emails.send(params)
        print(f"[Email] Resend enviado a {recipients}: {result.get('id', 'ok')}")
        return {"id": result.get("id", ""), "status": "sent"}

    except Exception as e:
        print(f"[Email] Resend error enviando a {to}: {e}")
        traceback.print_exc()
        return {"status": "error", "reason": str(e)}
