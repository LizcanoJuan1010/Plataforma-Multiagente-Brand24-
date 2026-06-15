"""
Camera Vision - Indices MongoDB (idempotentes, patron de salud/indexes.py).
"""
import logging

from pymongo import ASCENDING, DESCENDING

from config import CAMERA_EVENTS_TTL_DAYS

logger = logging.getLogger("paloma.camera.indexes")


async def ensure_camera_indexes(db) -> None:
    if db is None:
        return

    # ---- camera_sources ----
    col = db["camera_sources"]
    await col.create_index([("host", ASCENDING), ("channel", ASCENDING)], name="cam_host_channel")
    await col.create_index([("status", ASCENDING)], name="cam_status")
    await col.create_index([("eliminado", ASCENDING), ("created_at", DESCENDING)], name="cam_eliminado_created")

    # ---- camera_zones ----
    col = db["camera_zones"]
    await col.create_index([("camera_id", ASCENDING), ("enabled", ASCENDING)], name="zone_cam_enabled")

    # ---- camera_events ----
    col = db["camera_events"]
    await col.create_index([("camera_id", ASCENDING), ("ts", DESCENDING)], name="evt_cam_ts")
    await col.create_index([("severity", ASCENDING), ("ts", DESCENDING)], name="evt_severity_ts")
    # TTL: auto-borrar eventos viejos. Requiere campo BSON Date (ts_dt).
    try:
        await col.create_index(
            [("ts_dt", ASCENDING)],
            name="evt_ttl",
            expireAfterSeconds=CAMERA_EVENTS_TTL_DAYS * 86400,
        )
    except Exception:
        pass

    # ---- camera_watchlist ----
    col = db["camera_watchlist"]
    await col.create_index([("kind", ASCENDING), ("active", ASCENDING)], name="wl_kind_active")
    await col.create_index([("plate_text", ASCENDING)], name="wl_plate")

    # ---- camera_audit ----
    col = db["camera_audit"]
    await col.create_index([("ts", DESCENDING)], name="cam_audit_ts")

    logger.info("[MongoDB] Indices del modulo Camera Vision verificados (5 colecciones)")
