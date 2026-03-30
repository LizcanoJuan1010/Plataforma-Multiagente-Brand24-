"""
PalomaOS - Alert Dispatcher (Cola centralizada).

Problema: funciones sync (monitor._save_alert, legal_storage.save_alert, etc.)
no pueden llamar asyncio.create_task(dispatch_alert()) porque no tienen contexto async.

Solución: una asyncio.Queue como puente sync→async.
- enqueue_alert() es sync-safe, llamable desde cualquier contexto
- alert_dispatcher_loop() es un background task que consume la cola y despacha

Toda alerta del sistema (monitor, legal, fiscal, whatsapp) pasa por aqui.
"""
import asyncio

from logger import get_logger

logger = get_logger("alert_dispatcher")

_alert_queue: asyncio.Queue | None = None


def _get_queue() -> asyncio.Queue:
    """Lazy init de la cola (debe crearse dentro del event loop)."""
    global _alert_queue
    if _alert_queue is None:
        _alert_queue = asyncio.Queue(maxsize=500)
    return _alert_queue


def enqueue_alert(alert: dict) -> None:
    """
    Encola una alerta para despacho a Telegram. SYNC-SAFE.
    Llamable desde funciones sync y async por igual.
    Si la cola está llena (500), descarta silenciosamente.
    """
    try:
        q = _get_queue()
        q.put_nowait(alert)
    except asyncio.QueueFull:
        logger.warning("Cola de alertas llena — alerta descartada")
    except Exception:
        pass  # Never block the caller


async def alert_dispatcher_loop() -> None:
    """
    Background task: consume alertas de la cola y las despacha via Telegram/Email.
    Corre indefinidamente hasta que se cancela.
    """
    from features.notifications import dispatch_alert

    logger.info("Alert dispatcher iniciado")

    while True:
        try:
            alert = await _get_queue().get()

            try:
                result = await dispatch_alert(alert)
                tg = result.get("telegram_sent", 0)
                email = result.get("email_sent", 0)
                if tg or email:
                    logger.info(
                        f"Alerta despachada: [{alert.get('severity')}] "
                        f"{alert.get('title', '')[:60]} → TG:{tg} Email:{email}"
                    )
            except Exception as e:
                logger.error(f"Error despachando alerta: {e}")

        except asyncio.CancelledError:
            # Drain remaining alerts before shutdown
            q = _get_queue()
            remaining = q.qsize()
            if remaining:
                logger.info(f"Shutdown: despachando {remaining} alertas pendientes...")
                while not q.empty():
                    try:
                        alert = q.get_nowait()
                        await dispatch_alert(alert)
                    except Exception:
                        break
            logger.info("Alert dispatcher terminado")
            break

        except Exception as e:
            logger.error(f"Error inesperado en dispatcher: {e}")
            await asyncio.sleep(1)
