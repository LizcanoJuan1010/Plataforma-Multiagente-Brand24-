"""
PalomaOS - Email Service.
Wrapper sobre Resend SDK para envio de emails.
Free tier: 100 emails/dia.
Si RESEND_API_KEY no esta configurado, los envios se loguean sin enviar.
"""
import base64
import traceback

from config import RESEND_API_KEY, RESEND_FROM_EMAIL


async def send_email(
    to: str | list[str],
    subject: str,
    html: str,
    attachments: list[dict] | None = None,
) -> dict:
    """
    Send an email via Resend.

    Args:
        to: Email address or list of addresses.
        subject: Email subject line.
        html: HTML body content.
        attachments: Optional list of dicts with keys:
            - filename: str
            - content: bytes (raw file content)

    Returns:
        {"id": "...", "status": "sent"} on success,
        {"status": "skipped", "reason": "..."} if not configured,
        {"status": "error", "reason": "..."} on failure.
    """
    if not RESEND_API_KEY:
        print(f"[Email] RESEND_API_KEY no configurado — email a {to} no enviado")
        return {"status": "skipped", "reason": "RESEND_API_KEY not configured"}

    try:
        import resend
        resend.api_key = RESEND_API_KEY

        # Prepare recipients
        recipients = to if isinstance(to, list) else [to]

        # Prepare attachments for Resend
        resend_attachments = []
        if attachments:
            for att in attachments:
                resend_attachments.append({
                    "filename": att["filename"],
                    "content": base64.b64encode(att["content"]).decode("utf-8"),
                })

        params = {
            "from": RESEND_FROM_EMAIL,
            "to": recipients,
            "subject": subject,
            "html": html,
        }
        if resend_attachments:
            params["attachments"] = resend_attachments

        result = resend.Emails.send(params)

        print(f"[Email] Enviado a {recipients}: {result.get('id', 'ok')}")
        return {"id": result.get("id", ""), "status": "sent"}

    except Exception as e:
        print(f"[Email] Error enviando a {to}: {e}")
        traceback.print_exc()
        return {"status": "error", "reason": str(e)}
