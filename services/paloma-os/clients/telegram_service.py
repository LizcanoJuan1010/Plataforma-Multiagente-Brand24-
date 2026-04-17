"""
PalomaOS - Telegram Bot Service (Production-Grade).
Cliente HTTP async para la API de Telegram Bot.

Credenciales: platform_accounts DB > env vars > vacío.
Thread-safe: asyncio.Lock protege credenciales y estado.
Lifecycle: close_client() para shutdown limpio.
Retry: 1 retry automático en errores transitorios (network, 5xx).
"""
import asyncio
import os
from pathlib import Path

import httpx

from logger import get_logger

logger = get_logger("telegram")

# ---- Thread-safe credential store ----

_lock = asyncio.Lock()
_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
_alert_chat_id: str = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
_credentials_loaded: bool = False

_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=30.0)
    return _client


async def close_client() -> None:
    """Cierra el cliente HTTP. Llamar en shutdown."""
    global _client
    if _client is not None and not _client.is_closed:
        await _client.aclose()
        _client = None
        logger.info("HTTP client cerrado")


def _base_url() -> str:
    return f"https://api.telegram.org/bot{_bot_token}"


def _is_configured() -> bool:
    return bool(_bot_token)


def get_alert_chat_id() -> str:
    """Retorna el chat_id configurado para alertas."""
    return _alert_chat_id


def set_credentials(bot_token: str, alert_chat_id: str = "") -> None:
    """Actualiza las credenciales en memoria (sync, llamado desde contextos no-async)."""
    global _bot_token, _alert_chat_id, _credentials_loaded
    if bot_token:
        _bot_token = bot_token
    if alert_chat_id:
        _alert_chat_id = alert_chat_id
    _credentials_loaded = True
    logger.info(f"Credenciales actualizadas (token={'set' if _bot_token else 'empty'}, chat_id={_alert_chat_id or 'empty'})")


async def load_credentials_from_db() -> None:
    """Carga credenciales desde platform_accounts en DB. Llamado al startup."""
    global _bot_token, _alert_chat_id, _credentials_loaded

    async with _lock:
        if _credentials_loaded and _bot_token:
            return

        try:
            from db import get_db
            db = get_db()
            account = None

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
                    logger.info("Bot token cargado desde DB")
                if chat_id:
                    _alert_chat_id = chat_id
                    logger.info(f"Alert chat ID cargado desde DB: {chat_id}")
                _credentials_loaded = True
            else:
                _credentials_loaded = True  # Mark loaded even if empty, to avoid re-querying
                if not _bot_token:
                    logger.info("No hay cuenta Telegram configurada")

        except Exception as e:
            logger.warning(f"No se pudieron cargar credenciales de DB: {e}")


# ---- API methods with retry ----

_TRANSIENT_CODES = {408, 429, 500, 502, 503, 504}


async def _api_call(method: str, *, json: dict | None = None, data: dict | None = None,
                    files: dict | None = None, timeout: float = 30.0,
                    token_override: str | None = None) -> dict:
    """
    Llamada a la API de Telegram con 1 retry en errores transitorios.
    Retorna el JSON de respuesta o un dict de error.

    token_override: usar este token en vez del global (para multi-tenant, permite
    enviar desde bots diferentes sin mutar el estado global). Si se provee pero
    está vacío, devuelve 'skipped'.
    """
    token = token_override if token_override is not None else _bot_token
    if not token:
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    url = f"https://api.telegram.org/bot{token}/{method}"
    client = _get_client()

    for attempt in range(2):  # max 1 retry
        try:
            if files:
                resp = await client.post(url, data=data or {}, files=files, timeout=timeout)
            elif json is not None:
                resp = await client.post(url, json=json, timeout=timeout)
            else:
                resp = await client.get(url, timeout=timeout)

            result = resp.json()

            if result.get("ok"):
                return result

            # Telegram API error — retry only on transient HTTP codes
            status_code = resp.status_code
            if attempt == 0 and status_code in _TRANSIENT_CODES:
                wait = 2 if status_code != 429 else 5  # Rate limit gets longer wait
                logger.warning(f"API {method} error {status_code}, retry en {wait}s")
                await asyncio.sleep(wait)
                continue

            return {"status": "error", "reason": result.get("description", f"HTTP {status_code}"), "code": status_code}

        except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError) as e:
            if attempt == 0:
                logger.warning(f"API {method} network error, retry en 2s: {e}")
                await asyncio.sleep(2)
                continue
            return {"status": "error", "reason": str(e)}

        except Exception as e:
            logger.error(f"API {method} error inesperado: {e}")
            return {"status": "error", "reason": str(e)}

    return {"status": "error", "reason": "max retries exceeded"}


# ---- Public API ----


async def send_message(
    chat_id: int | str,
    text: str,
    parse_mode: str = "HTML",
    disable_web_page_preview: bool = True,
    reply_markup: dict | None = None,
    token_override: str | None = None,
) -> dict:
    """Envia un mensaje de texto a un chat de Telegram."""
    payload: dict = {
        "chat_id": chat_id,
        "text": text[:4096],
        "parse_mode": parse_mode,
        "disable_web_page_preview": disable_web_page_preview,
    }
    if reply_markup:
        payload["reply_markup"] = reply_markup

    result = await _api_call("sendMessage", json=payload, token_override=token_override)
    if result.get("ok"):
        logger.debug(f"Mensaje enviado a {chat_id}")
        return {"ok": True, "message_id": result["result"]["message_id"]}
    return result


async def send_document(
    chat_id: int | str,
    document_bytes: bytes,
    filename: str,
    caption: str = "",
    token_override: str | None = None,
) -> dict:
    """Envia un documento (PDF, etc) a un chat de Telegram."""
    files = {"document": (filename, document_bytes)}
    form_data = {"chat_id": str(chat_id), "caption": caption[:1024], "parse_mode": "HTML"}

    result = await _api_call("sendDocument", data=form_data, files=files, token_override=token_override)
    if result.get("ok"):
        logger.debug(f"Documento '{filename}' enviado a {chat_id}")
        return {"ok": True, "message_id": result["result"]["message_id"]}
    return result


async def list_connected_accounts() -> list[dict]:
    """Lista todas las cuentas de Telegram 'connected' en platform_accounts.
    Cada cuenta es {user_id, token, alert_chat_id}. Se usa para enviar briefs/
    alertas en modo multi-tenant (cada bot manda a su propio alert_chat_id)."""
    try:
        from db import get_db
        db = get_db()
        if db is None:
            return []
        cursor = db["platform_accounts"].find(
            {"platform": "telegram", "status": "connected"},
            {"_id": 0, "user_id": 1, "config": 1},
        )
        out = []
        async for doc in cursor:
            cfg = doc.get("config", {}) or {}
            token = cfg.get("bot_token", "")
            chat_id = cfg.get("alert_chat_id", "")
            if token and chat_id:
                out.append({
                    "user_id": doc.get("user_id", ""),
                    "token": token,
                    "alert_chat_id": chat_id,
                })
        return out
    except Exception as e:
        logger.warning(f"list_connected_accounts error: {e}")
        return []


async def get_bot_info() -> dict:
    """Obtiene informacion del bot (getMe)."""
    result = await _api_call("getMe")
    if result.get("ok"):
        bot = result["result"]
        return {"ok": True, "id": bot["id"], "username": bot.get("username", ""), "first_name": bot.get("first_name", "")}
    return result


async def set_webhook(url: str) -> dict:
    """Configura el webhook URL para recibir updates."""
    result = await _api_call("setWebhook", json={"url": url, "allowed_updates": ["message", "callback_query"]})
    if result.get("ok"):
        logger.info(f"Webhook configurado: {url}")
    return {"ok": True} if result.get("ok") else result


async def delete_webhook() -> dict:
    """Elimina el webhook actual."""
    result = await _api_call("deleteWebhook", json={})
    if result.get("ok"):
        logger.info("Webhook eliminado")
    return {"ok": True} if result.get("ok") else result


async def get_webhook_info() -> dict:
    """Obtiene info del webhook actual."""
    result = await _api_call("getWebhookInfo")
    if result.get("ok"):
        return {"ok": True, **result["result"]}
    return result


async def get_file_info(file_id: str) -> dict:
    """Obtiene info de un archivo en los servidores de Telegram (getFile).
    Retorna {'ok': True, 'file_path': '...'} o error.
    """
    result = await _api_call("getFile", json={"file_id": file_id})
    if result.get("ok"):
        f = result["result"]
        return {
            "ok": True,
            "file_id": f.get("file_id", ""),
            "file_path": f.get("file_path", ""),
            "file_size": f.get("file_size", 0),
        }
    return result


async def download_file(file_path: str) -> bytes | None:
    """Descarga un archivo de Telegram dado su file_path (obtenido de getFile).
    Retorna los bytes del archivo o None si falla.
    Limite de Telegram Bot API: 20 MB.
    """
    if not _is_configured() or not file_path:
        return None
    url = f"https://api.telegram.org/file/bot{_bot_token}/{file_path}"
    client = _get_client()
    try:
        resp = await client.get(url, timeout=60.0)
        if resp.status_code == 200:
            return resp.content
        logger.error(f"Error descargando archivo: HTTP {resp.status_code}")
        return None
    except Exception as e:
        logger.error(f"Error descargando archivo de Telegram: {e}")
        return None


async def download_telegram_file(file_id: str) -> tuple[bytes | None, str]:
    """Descarga un archivo de Telegram dado su file_id.
    Retorna (bytes, file_path) o (None, '') si falla.
    Combina getFile + download en una sola llamada.
    """
    info = await get_file_info(file_id)
    if not info.get("ok"):
        return None, ""
    fp = info.get("file_path", "")
    if not fp:
        return None, ""
    data = await download_file(fp)
    return data, fp


async def send_chat_action(chat_id: int | str, action: str = "typing") -> None:
    """Envia indicador de accion. Fire-and-forget, nunca falla."""
    try:
        await _api_call("sendChatAction", json={"chat_id": chat_id, "action": action})
    except Exception:
        pass


async def send_long_message(
    chat_id: int | str,
    text: str,
    parse_mode: str = "HTML",
) -> list[dict]:
    """Envia un mensaje largo dividiendolo en chunks <= 4000 chars."""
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


async def set_bot_photo(image_path: str | Path | None = None) -> dict:
    """Establece la foto de perfil del bot."""
    if not _is_configured():
        return {"status": "skipped", "reason": "Telegram bot no configurado"}

    if image_path is None:
        image_path = Path(__file__).resolve().parent.parent.parent.parent / "image.png"
    else:
        image_path = Path(image_path)

    if not image_path.exists():
        return {"status": "skipped", "reason": f"Imagen no encontrada: {image_path}"}

    try:
        info = await get_bot_info()
        if info.get("ok"):
            # Check if already has photo via getMe — result doesn't include photo flag directly
            pass  # Always try to set, Telegram ignores if unchanged

        photo_bytes = image_path.read_bytes()
        files = {"photo": ("profile.png", photo_bytes, "image/png")}
        result = await _api_call("setMyPhoto", files=files)
        if result.get("ok"):
            logger.info("Foto de perfil del bot actualizada")
        return result

    except Exception as e:
        logger.error(f"Error seteando foto de perfil: {e}")
        return {"status": "error", "reason": str(e)}


# ---- Text splitting ----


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
                        while len(sent) > max_len:
                            chunks.append(sent[:max_len])
                            sent = sent[max_len:]
                        current = sent
            else:
                current = para

    if current:
        chunks.append(current)

    return chunks
