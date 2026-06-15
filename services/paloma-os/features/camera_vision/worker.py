"""
Camera Vision - Worker de supervision.

Responsabilidades (cuando exista la GPU):
- Health-check del servicio cv-inference.
- Marcar camaras offline si no hay heartbeat reciente.
- Reconciliar la lista de camaras con el cv-inference.

Mientras no exista la GPU (CV_INFERENCE_URL vacio), el worker NO hace nada:
duerme en ciclos largos y nunca crashea (para no disparar el backoff del
supervisor de workers/background.py).
"""
import asyncio
import logging

logger = logging.getLogger("paloma.camera.worker")

_IDLE_SLEEP = 300     # 5 min cuando no hay GPU
_ACTIVE_SLEEP = 60    # 1 min cuando hay GPU
_OFFLINE_AFTER = 180  # s sin heartbeat => offline


async def camera_supervisor_loop() -> None:
    logger.info("[camera] supervisor iniciado")
    while True:
        try:
            from config import CV_INFERENCE_URL
            if not CV_INFERENCE_URL:
                # Sin GPU todavia: nada que supervisar.
                await asyncio.sleep(_IDLE_SLEEP)
                continue

            await _health_check(CV_INFERENCE_URL)
            await _mark_stale_offline()
            await asyncio.sleep(_ACTIVE_SLEEP)
        except asyncio.CancelledError:
            raise
        except Exception as e:  # nunca propagar: evita crash-restart innecesario
            logger.warning(f"[camera] supervisor ciclo fallo: {e}")
            await asyncio.sleep(_ACTIVE_SLEEP)


async def _health_check(cv_url: str) -> None:
    try:
        import httpx
        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(f"{cv_url.rstrip('/')}/health")
            if r.status_code != 200:
                logger.warning(f"[camera] cv-inference health {r.status_code}")
    except Exception as e:
        logger.warning(f"[camera] cv-inference inaccesible: {e}")


async def _mark_stale_offline() -> None:
    """Marca offline las camaras sin heartbeat reciente."""
    from datetime import datetime, timezone, timedelta
    try:
        from db import get_db
        db = get_db()
        if db is None:
            return
        cutoff = (datetime.now(timezone.utc) - timedelta(seconds=_OFFLINE_AFTER)).isoformat()
        await db["camera_sources"].update_many(
            {"status": "online", "last_seen": {"$lt": cutoff}},
            {"$set": {"status": "offline"}},
        )
    except Exception as e:
        logger.debug(f"[camera] _mark_stale_offline: {e}")
