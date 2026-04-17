"""
PalomaOS - Worker de mantenimiento periódico.
Corre cada 24h y purga datos viejos de colecciones volátiles para evitar
crecimiento ilimitado a lo largo de meses.

Política por colección:
  - agent_activity_log    > 90 días → borrar (ruido para observabilidad)
  - monitor_items          > 60 días → borrar (news feeds)
  - monitor_alerts         > 90 días → borrar
  - monitor_digests        > 90 días → borrar
  - social_comments        > 180 días → borrar (valor histórico limitado)
  - alerts                 > 90 días → borrar
  - fiscal_alerts          > 180 días → borrar
  - fiscal_contracts           (NO purgar — valor histórico)
  - legal_norms                (NO purgar — valor histórico)
  - influencer_scores      > 180 días → borrar (aggregates con fecha)
  - presence_scores        > 180 días → borrar (aggregates con fecha)

Ejecuta tambien cleanup de JSON locales (activity_log.rotate_activity_files).
"""
import asyncio
from datetime import datetime, timezone, timedelta
from logger import get_logger

logger = get_logger("maintenance")

_INTERVAL_SECONDS = 24 * 3600  # 24 horas


async def _delete_older_than(col_name: str, field: str, days: int, field_is_date: bool = False) -> int:
    """Borra docs cuya columna `field` es < today - days. Devuelve borrados."""
    from db import get_db
    db = get_db()
    if db is None:
        return 0
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    if field_is_date:
        query = {field: {"$lt": cutoff}}
    else:
        # ISO string comparable lexicograficamente (formato YYYY-MM-DD...)
        query = {field: {"$lt": cutoff.isoformat()}}
    try:
        r = await db[col_name].delete_many(query)
        return r.deleted_count
    except Exception as e:
        logger.warning(f"[Maintenance] {col_name} purge fallo: {e}")
        return 0


async def run_maintenance_cycle() -> dict:
    """Corre una iteración completa. Puede invocarse desde test/manual."""
    stats: dict[str, int] = {}

    # Purga Mongo
    purges = [
        ("agent_activity_log", "started_at", 90),
        ("monitor_items",       "collected_at", 60),
        ("monitor_alerts",      "created_at", 90),
        ("monitor_digests",     "created_at", 90),
        ("social_comments",     "collected_at", 180),
        ("alerts",              "timestamp", 90),
        ("fiscal_alerts",       "created_at", 180),
        ("legal_alerts",        "fecha", 90),  # legal mete ~500/día → agresivo 90d
        ("influencer_scores",   "date", 180),
        ("presence_scores",     "date", 180),
        ("social_metrics_history", "timestamp", 180),
    ]
    for col, field, days in purges:
        n = await _delete_older_than(col, field, days)
        stats[col] = n
        if n > 0:
            logger.info(f"[Maintenance] {col}: purgados {n} docs > {days}d")

    # Auto-mark-read: alertas legales/fiscales/monitor > 7 días como leídas
    # para que el badge "sin leer" del dashboard sea util (antes siempre en miles).
    try:
        from db import get_db
        from datetime import datetime, timezone, timedelta
        db = get_db()
        if db is not None:
            cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
            marked = 0
            for col, field in [
                ("monitor_alerts", "created_at"),
                ("legal_alerts",   "fecha"),
                ("fiscal_alerts",  "created_at"),
                ("alerts",         "timestamp"),
            ]:
                r = await db[col].update_many(
                    {field: {"$lt": cutoff}, "read": {"$ne": True}},
                    {"$set": {"read": True, "leida": True}},
                )
                marked += r.modified_count
            stats["_alerts_auto_read"] = marked
            if marked > 0:
                logger.info(f"[Maintenance] Auto-read alertas > 7d: {marked}")
    except Exception as e:
        logger.warning(f"[Maintenance] auto-read alertas fallo: {e}")

    # Rotar JSONs locales
    try:
        from features.activity_log import rotate_activity_files
        rot = rotate_activity_files()
        stats["_activity_logs_rotated"] = rot["removed_old"]
        stats["_tmp_files_removed"] = rot["removed_tmp"]
    except Exception as e:
        logger.warning(f"[Maintenance] rotate_activity_files fallo: {e}")

    total_purged = sum(v for k, v in stats.items() if not k.startswith("_"))
    logger.info(f"[Maintenance] Ciclo completado: {total_purged} docs purgados, {stats.get('_activity_logs_rotated',0)} archivos borrados")
    return stats


async def maintenance_loop():
    """Background loop ejecutado en su propio thread."""
    logger.info(f"[Maintenance] Loop iniciado (cada {_INTERVAL_SECONDS}s)")
    # Esperar un poco al arranque para no competir con warmup
    await asyncio.sleep(120)
    while True:
        try:
            await run_maintenance_cycle()
        except asyncio.CancelledError:
            logger.info("[Maintenance] Cancelado")
            break
        except Exception as e:
            logger.error(f"[Maintenance] Ciclo fallo: {e}", exc_info=True)
        await asyncio.sleep(_INTERVAL_SECONDS)
