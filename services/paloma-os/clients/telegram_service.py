"""
PalomaOS - Telegram Bot Service.
Cliente HTTP async para la API de Telegram Bot.
Usa httpx (incluido con FastAPI) — sin dependencias adicionales.
Credenciales se leen desde platform_accounts (DB) con cache en memoria.
Env vars TELEGRAM_BOT_TOKEN / TELEGRAM_ALERT_CHAT_ID sirven como fallback.
"""
import os
import traceback

import httpx

# In-memory credential cache (refreshed from DB on set_credentials or _load_from_db)
_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
_alert_chat_id: str = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
_credentials_loaded: bool = False

_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=30.0)
    return _client


def _base_url() -> str:
    return f"https://api.telegram.org/bot{_bot_token}"


def set_credentials(bot_token: str, alert_chat_id: str = "") -> None:
    """Actualiza las credenciales en memoria. Llamado cuando se guardan desde la UI."""
    global _bot_token, _alert_chat_id, _credentials_loaded
    if bot_token:
        _bot_token = bot_token
    if alert_chat_id:
        _alert_chat_id = alert_chat_id
    _credentials_loaded = True
    print(f"[Telegram] Credenciales actualizadas (token={'set' if _bot_token else 'empty'}, chat_id={_alert_chat_id or 'empty'})")


def get_alert_chat_id() -> str:
    """Retorna el chat_id configurado para alertas."""
    return _alert_chat_id


async def load_credentials_from_db() -> None:
    """Carga credenciales desde platform_accounts en DB. Llamado al startup."""
    global _bot_token, _alert_chat_id, _credentials_loaded
    if _credentials_loaded and _bot_token:
        return  # Ya cargadas
    try:
        from db import get_db
        # Buscar cualquier cuenta de Telegram conectada (cualquier user_id)
        account = None
        db = get_db()
        if db is not None:
            account = await db["platform_accounts"].find_one(
                {"platform": "telegram", "status": "connected"}, {"_id": 0}
            )
        if not account:
            from storage.account_storage import get_account
            account = await get_account("default", "telegram")
        if account:
            config = account.get("config", {})
            token = config.get("bot_token", "")
            chat_id = config.get("alert_chat_id", "")
            if token:
                _bot_token = token
                print("[Telegram] Bot token cargado desde DB")
            if chat_id:
                _alert_chat_id = chat_id
                print(f"[Telegram] Alert chat ID cargado desde DB: {chat_id}")
            _credentials_loaded = True
    except Exception as e:
        print(f"[Telegram] No se pudieron cargar credenciales de DB: {e}")


def _is_configured() -> bool:
    return bool(_bot_token)


async def send_message(
    chat_id: int | str,
    text: str,
    parse_mode: str = "HTML",
    disable_web_page_preview: bool = True,
    reply_markup: dict | None = None,
) -> dict:
    """
    Envia un mensaje de texto a un chat de Telegram.

    Returns:
        {"ok": True, "message_id": ...} on success,
        {"status": "skipped", "reason": "..."} if not configured,
        {"status": "error", "reason": "..."} on failure.
    """
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    try:
        client = _get_client()
        payload: dict = {
            "chat_id": chat_id,
            "text": text[:4096],  # Telegram limit
            "parse_mode": parse_mode,
            "disable_web_page_preview": disable_web_page_preview,
        }
        if reply_markup:
            payload["reply_markup"] = reply_markup

        resp = await client.post(f"{_base_url()}/sendMessage", json=payload)
        data = resp.json()

        if data.get("ok"):
            print(f"[Telegram] Mensaje enviado a {chat_id}")
            return {"ok": True, "message_id": data["result"]["message_id"]}

        print(f"[Telegram] Error API: {data.get('description', 'unknown')}")
        return {"status": "error", "reason": data.get("description", "unknown")}

    except Exception as e:
        print(f"[Telegram] Error enviando a {chat_id}: {e}")
        traceback.print_exc()
        return {"status": "error", "reason": str(e)}


async def send_document(
    chat_id: int | str,
    document_bytes: bytes,
    filename: str,
    caption: str = "",
) -> dict:
    """Envia un documento (PDF, etc) a un chat de Telegram."""
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    try:
        client = _get_client()
        files = {"document": (filename, document_bytes)}
        data = {"chat_id": str(chat_id), "caption": caption[:1024], "parse_mode": "HTML"}

        resp = await client.post(f"{_base_url()}/sendDocument", data=data, files=files)
        result = resp.json()

        if result.get("ok"):
            print(f"[Telegram] Documento '{filename}' enviado a {chat_id}")
            return {"ok": True, "message_id": result["result"]["message_id"]}

        print(f"[Telegram] Error enviando documento: {result.get('description')}")
        return {"status": "error", "reason": result.get("description", "unknown")}

    except Exception as e:
        print(f"[Telegram] Error enviando documento a {chat_id}: {e}")
        traceback.print_exc()
        return {"status": "error", "reason": str(e)}


async def get_bot_info() -> dict:
    """Obtiene informacion del bot (getMe). Util para verificar token."""
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    try:
        client = _get_client()
        resp = await client.get(f"{_base_url()}/getMe")
        data = resp.json()

        if data.get("ok"):
            bot = data["result"]
            return {
                "ok": True,
                "id": bot["id"],
                "username": bot.get("username", ""),
                "first_name": bot.get("first_name", ""),
            }

        return {"status": "error", "reason": data.get("description", "unknown")}

    except Exception as e:
        return {"status": "error", "reason": str(e)}


async def set_webhook(url: str) -> dict:
    """Configura el webhook URL para recibir updates."""
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    try:
        client = _get_client()
        resp = await client.post(
            f"{_base_url()}/setWebhook",
            json={"url": url, "allowed_updates": ["message", "callback_query"]},
        )
        data = resp.json()
        if data.get("ok"):
            print(f"[Telegram] Webhook configurado: {url}")
            return {"ok": True}
        return {"status": "error", "reason": data.get("description", "unknown")}

    except Exception as e:
        return {"status": "error", "reason": str(e)}


async def delete_webhook() -> dict:
    """Elimina el webhook actual."""
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    try:
        client = _get_client()
        resp = await client.post(f"{_base_url()}/deleteWebhook")
        data = resp.json()
        if data.get("ok"):
            print("[Telegram] Webhook eliminado")
            return {"ok": True}
        return {"status": "error", "reason": data.get("description", "unknown")}

    except Exception as e:
        return {"status": "error", "reason": str(e)}


async def get_webhook_info() -> dict:
    """Obtiene info del webhook actual."""
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    try:
        client = _get_client()
        resp = await client.get(f"{_base_url()}/getWebhookInfo")
        data = resp.json()
        if data.get("ok"):
            return {"ok": True, **data["result"]}
        return {"status": "error", "reason": data.get("description", "unknown")}

    except Exception as e:
        return {"status": "error", "reason": str(e)}


async def send_chat_action(chat_id: int | str, action: str = "typing") -> None:
    """Envia indicador de accion (typing, upload_document, etc). Fire-and-forget."""
    if not _is_configured():
        return
    try:
        client = _get_client()
        await client.post(
            f"{_base_url()}/sendChatAction",
            json={"chat_id": chat_id, "action": action},
        )
    except Exception:
        pass


async def send_long_message(
    chat_id: int | str,
    text: str,
    parse_mode: str = "HTML",
) -> list[dict]:
    """
    Envia un mensaje largo dividiendolo en chunks <= 4000 chars.
    Divide en parrafos, luego oraciones, luego hard-cut.
    Retorna lista de resultados de envio.
    """
    if len(text) <= 4096:
        result = await send_message(chat_id, text, parse_mode=parse_mode)
        return [result]

    chunks = _split_text(text, max_len=4000)
    total = len(chunks)
    results = []
    for i, chunk in enumerate(chunks):
        if total > 1:
            chunk = f"{chunk}\n\n<i>({i + 1}/{total})</i>"
        result = await send_message(chat_id, chunk, parse_mode=parse_mode)
        results.append(result)
    return results


def _split_text(text: str, max_len: int = 4000) -> list[str]:
    """Divide texto en chunks respetando limites de parrafo y oracion."""
    if len(text) <= max_len:
        return [text]

    chunks: list[str] = []
    current = ""

    paragraphs = text.split("\n\n")
    for para in paragraphs:
        candidate = f"{current}\n\n{para}".strip() if current else para
        if len(candidate) <= max_len:
            current = candidate
        else:
            if current:
                chunks.append(current)
            # Si el parrafo solo excede max_len, dividir por oraciones
            if len(para) > max_len:
                sentences = para.replace(". ", ".\n").split("\n")
                current = ""
                for sent in sentences:
                    candidate = f"{current} {sent}".strip() if current else sent
                    if len(candidate) <= max_len:
                        current = candidate
                    else:
                        if current:
                            chunks.append(current)
                        # Hard-cut si una oracion sola excede
                        while len(sent) > max_len:
                            chunks.append(sent[:max_len])
                            sent = sent[max_len:]
                        current = sent
            else:
                current = para

    if current:
        chunks.append(current)

    return chunks
