"""
PalomaOS - Telegram Long Polling Worker (Production-Grade).

Patrón oficial de Telegram para servidores sin URL pública.
Long polling: conexión mantenida abierta por POLL_TIMEOUT segundos.

Auto-switch:
- Si hay webhook activo → polling desactivado (producción usa webhook)
- Si no hay webhook → polling activado (desarrollo local)

Resiliencia:
- Offset persistido en archivo → no re-procesa mensajes tras restart
- Backoff exponencial en errores de red
- Clasificación de errores: transitorios (retry) vs permanentes (stop)
- Shutdown graceful via asyncio.Event

Hot-reload:
- restart_polling() relanza el loop cuando las credenciales cambian en runtime
"""
import asyncio

from config import (
    BASE_DIR,
    TELEGRAM_POLL_TIMEOUT,
    TELEGRAM_RETRY_DELAY,
    TELEGRAM_MAX_RETRY_DELAY,
)
from clients.telegram_service import (
    get_webhook_info,
    delete_webhook,
    load_credentials_from_db,
    _is_configured,
    _base_url,
    _get_client,
)
from handlers.telegram_handler import process_telegram_update
from logger import get_logger

logger = get_logger("telegram_polling")

# Offset persistence
_OFFSET_FILE = BASE_DIR / "telegram_data" / "polling_offset.txt"

# Shutdown signal
_shutdown_event = asyncio.Event()

# Track current polling task for hot-reload
_polling_task: asyncio.Task | None = None


def request_shutdown() -> None:
    """Señal de shutdown para el polling loop. Llamar desde app.py cleanup."""
    _shutdown_event.set()


def _load_offset() -> int:
    """Carga el último offset procesado desde archivo."""
    try:
        if _OFFSET_FILE.exists():
            text = _OFFSET_FILE.read_text().strip()
            if text.isdigit():
                return int(text)
    except Exception:
        pass
    return 0


def _save_offset(offset: int) -> None:
    """Persiste el offset atómicamente."""
    try:
        _OFFSET_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = _OFFSET_FILE.with_suffix(".tmp")
        tmp.write_text(str(offset))
        tmp.replace(_OFFSET_FILE)
    except Exception as e:
        logger.warning(f"No se pudo persistir offset: {e}")


async def restart_polling() -> None:
    """
    Relanza el polling loop. Llamar cuando las credenciales de Telegram
    se configuran o cambian en runtime (e.g. desde _auto_setup_telegram).
    """
    global _polling_task

    # Cancel current task if running
    if _polling_task is not None and not _polling_task.done():
        _shutdown_event.set()
        _polling_task.cancel()
        try:
            await _polling_task
        except (asyncio.CancelledError, Exception):
            pass

    # Reset shutdown signal for new loop
    _shutdown_event.clear()

    _polling_task = asyncio.create_task(telegram_polling_loop())
    logger.info("Polling relanzado (credenciales actualizadas)")


async def telegram_polling_loop():
    """
    Background task: long polling loop para Telegram updates.
    Auto-detecta webhook (producción) vs polling (desarrollo).
    """
    global _polling_task
    _polling_task = asyncio.current_task()

    await asyncio.sleep(3)  # Esperar a que otros servicios arranquen

    await load_credentials_from_db()

    if not _is_configured():
        logger.info("Bot no configurado — polling en espera (se activará al configurar cuenta)")
        return

    # Verificar si hay webhook activo (modo producción)
    webhook_info = await get_webhook_info()
    if webhook_info.get("ok") and webhook_info.get("url"):
        logger.info(f"Webhook activo ({webhook_info['url']}) — polling desactivado")
        return

    # Modo polling: remover webhook stale (requerido para getUpdates)
    await delete_webhook()
    logger.info("Modo polling activado")

    offset = _load_offset()
    if offset:
        logger.info(f"Offset restaurado: {offset}")

    retry_delay = TELEGRAM_RETRY_DELAY
    http_timeout = TELEGRAM_POLL_TIMEOUT + 10

    while not _shutdown_event.is_set():
        try:
            client = _get_client()
            params: dict = {
                "timeout": TELEGRAM_POLL_TIMEOUT,
                "allowed_updates": ["message", "callback_query"],
            }
            if offset:
                params["offset"] = offset

            resp = await client.get(
                f"{_base_url()}/getUpdates",
                params=params,
                timeout=http_timeout,
            )

            data = resp.json()

            if not data.get("ok"):
                description = data.get("description", "")
                error_code = data.get("error_code", 0)

                # Error permanente: token inválido → parar
                if error_code == 401:
                    logger.error(f"Token inválido (401) — polling detenido. Reconfigure en Seguridad > Cuentas")
                    return

                # Error permanente: conflicto con webhook
                if error_code == 409:
                    logger.warning("Conflicto: webhook activo. Intentando eliminar...")
                    await delete_webhook()
                    await asyncio.sleep(2)
                    continue

                # Error transitorio
                logger.warning(f"API error ({error_code}): {description}")
                await asyncio.sleep(retry_delay)
                retry_delay = min(retry_delay * 2, TELEGRAM_MAX_RETRY_DELAY)
                continue

            updates = data.get("result", [])
            retry_delay = TELEGRAM_RETRY_DELAY  # Reset backoff

            for update in updates:
                new_offset = update["update_id"] + 1
                try:
                    await process_telegram_update(update)
                except Exception as e:
                    # Aun tras error, avanzamos offset para no bucle sobre updates malos.
                    logger.error(f"Error procesando update {update['update_id']}: {e}")
                offset = new_offset
                # Persistir tras CADA update (fix C5):
                # si el proceso muere entre updates, no reprocesamos los ya handled.
                _save_offset(offset)

        except asyncio.CancelledError:
            logger.info("Polling cancelado (shutdown)")
            break

        except Exception as e:
            if _shutdown_event.is_set():
                break
            logger.warning(f"Error de conexión: {e}")
            await asyncio.sleep(retry_delay)
            retry_delay = min(retry_delay * 2, TELEGRAM_MAX_RETRY_DELAY)

    # Persistir offset final al cerrar
    if offset:
        _save_offset(offset)
    logger.info("Polling loop terminado")
