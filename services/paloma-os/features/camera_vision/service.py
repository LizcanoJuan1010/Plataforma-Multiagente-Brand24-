"""
Camera Vision - Capa de servicios / acceso a datos (MongoDB).

Sigue el patron de features/salud/service.py: get_db() async (motor), serializa
_id -> id, y nunca devuelve las credenciales cifradas al frontend.
"""
import logging
from datetime import datetime, timezone, timedelta
from typing import Any, Optional

from bson import ObjectId
from bson.errors import InvalidId

try:
    from db import get_db
except ImportError:  # pragma: no cover
    def get_db():
        return None

from . import crypto

logger = logging.getLogger("paloma.camera.service")

COL_CAMERAS = "camera_sources"
COL_ZONES = "camera_zones"
COL_EVENTS = "camera_events"
COL_WATCHLIST = "camera_watchlist"
COL_AUDIT = "camera_audit"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _oid(value: str) -> Optional[ObjectId]:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        return None


def _serialize(doc: Optional[dict], *, strip_secrets: bool = True) -> dict:
    if not doc:
        return {}
    doc = dict(doc)
    if "_id" in doc:
        doc["id"] = str(doc["_id"])
        del doc["_id"]
    if strip_secrets:
        doc.pop("credentials_enc", None)
        # exponer solo si hay credenciales, no su valor
        doc["has_credentials"] = bool(doc.pop("_has_credentials", doc.get("has_credentials", False)))
    # ts_dt es solo para el indice TTL — no se expone
    doc.pop("ts_dt", None)
    return doc


# ===========================================================================
# Camaras
# ===========================================================================

class CameraService:

    @staticmethod
    async def list() -> list[dict]:
        db = get_db()
        if db is None:
            return []
        docs = await db[COL_CAMERAS].find({"eliminado": {"$ne": True}}).sort("created_at", -1).to_list(200)
        out = []
        for d in docs:
            d["_has_credentials"] = bool(d.get("credentials_enc"))
            out.append(_serialize(d))
        return out

    @staticmethod
    async def get(camera_id: str) -> Optional[dict]:
        db = get_db()
        oid = _oid(camera_id)
        if db is None or oid is None:
            return None
        d = await db[COL_CAMERAS].find_one({"_id": oid})
        if not d:
            return None
        d["_has_credentials"] = bool(d.get("credentials_enc"))
        return _serialize(d)

    @staticmethod
    async def create(data: dict, created_by: str = "sistema") -> Optional[dict]:
        db = get_db()
        if db is None:
            return None
        username = (data.pop("username", "") or "").strip()
        password = data.pop("password", "") or ""
        creds_enc = ""
        if username or password:
            creds_enc = crypto.encrypt(f"{username}:{password}")
        doc = {
            **data,
            "credentials_enc": creds_enc,
            "status": "pending",       # pending|online|offline|error
            "last_seen": None,
            "created_by": created_by,
            "created_at": _now_iso(),
            "updated_at": _now_iso(),
            "eliminado": False,
        }
        result = await db[COL_CAMERAS].insert_one(doc)
        doc["_id"] = result.inserted_id
        doc["_has_credentials"] = bool(creds_enc)
        return _serialize(doc)

    @staticmethod
    async def update(camera_id: str, data: dict) -> Optional[dict]:
        db = get_db()
        oid = _oid(camera_id)
        if db is None or oid is None:
            return None
        patch = {k: v for k, v in data.items() if v is not None}
        username = patch.pop("username", None)
        password = patch.pop("password", None)
        if username is not None or password is not None:
            u = (username or "").strip()
            p = password or ""
            patch["credentials_enc"] = crypto.encrypt(f"{u}:{p}") if (u or p) else ""
        patch["updated_at"] = _now_iso()
        await db[COL_CAMERAS].update_one({"_id": oid}, {"$set": patch})
        return await CameraService.get(camera_id)

    @staticmethod
    async def delete(camera_id: str) -> bool:
        db = get_db()
        oid = _oid(camera_id)
        if db is None or oid is None:
            return False
        res = await db[COL_CAMERAS].update_one(
            {"_id": oid}, {"$set": {"eliminado": True, "updated_at": _now_iso()}}
        )
        return res.modified_count > 0

    @staticmethod
    async def set_status(camera_id: str, status: str) -> None:
        db = get_db()
        oid = _oid(camera_id)
        if db is None or oid is None:
            return
        await db[COL_CAMERAS].update_one(
            {"_id": oid}, {"$set": {"status": status, "last_seen": _now_iso()}}
        )

    @staticmethod
    async def get_credentials(camera_id: str) -> tuple[str, str]:
        """Devuelve (usuario, clave) descifrados. Uso server-side / tunel."""
        db = get_db()
        oid = _oid(camera_id)
        if db is None or oid is None:
            return "", ""
        d = await db[COL_CAMERAS].find_one({"_id": oid}, {"credentials_enc": 1})
        if not d or not d.get("credentials_enc"):
            return "", ""
        plain = crypto.decrypt(d["credentials_enc"])
        if ":" in plain:
            u, p = plain.split(":", 1)
            return u, p
        return plain, ""


# ===========================================================================
# Zonas / reglas
# ===========================================================================

class ZoneService:

    @staticmethod
    async def list_by_camera(camera_id: str) -> list[dict]:
        db = get_db()
        if db is None:
            return []
        docs = await db[COL_ZONES].find({"camera_id": camera_id}).to_list(100)
        return [_serialize(d) for d in docs]

    @staticmethod
    async def create(camera_id: str, data: dict) -> Optional[dict]:
        db = get_db()
        if db is None:
            return None
        doc = {**data, "camera_id": camera_id, "created_at": _now_iso()}
        res = await db[COL_ZONES].insert_one(doc)
        doc["_id"] = res.inserted_id
        return _serialize(doc)

    @staticmethod
    async def delete(zone_id: str) -> bool:
        db = get_db()
        oid = _oid(zone_id)
        if db is None or oid is None:
            return False
        res = await db[COL_ZONES].delete_one({"_id": oid})
        return res.deleted_count > 0


# ===========================================================================
# Eventos
# ===========================================================================

class EventService:

    @staticmethod
    async def list(camera_id: Optional[str] = None, since: Optional[str] = None,
                   limit: int = 100) -> list[dict]:
        db = get_db()
        if db is None:
            return []
        q: dict[str, Any] = {}
        if camera_id:
            q["camera_id"] = camera_id
        if since:
            q["ts"] = {"$gte": since}
        docs = await db[COL_EVENTS].find(q).sort("ts", -1).limit(min(limit, 500)).to_list(min(limit, 500))
        return [_serialize(d) for d in docs]

    @staticmethod
    async def record(event: dict) -> dict:
        """Persiste un evento. Agrega ts/ts_dt si faltan (ts_dt para TTL)."""
        db = get_db()
        now = datetime.now(timezone.utc)
        if not event.get("ts"):
            event["ts"] = now.isoformat()
        event["ts_dt"] = now
        if db is not None:
            try:
                res = await db[COL_EVENTS].insert_one(dict(event))
                event["_id"] = res.inserted_id
            except Exception as e:  # pragma: no cover - defensivo
                logger.error(f"[camera] no se pudo persistir evento: {e}")
        return _serialize(event)

    @staticmethod
    async def stats() -> dict:
        db = get_db()
        if db is None:
            return {"cameras": 0, "online": 0, "events_24h": 0}
        cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        cameras = await db[COL_CAMERAS].count_documents({"eliminado": {"$ne": True}})
        online = await db[COL_CAMERAS].count_documents({"status": "online"})
        events_24h = await db[COL_EVENTS].count_documents({"ts": {"$gte": cutoff}})
        return {"cameras": cameras, "online": online, "events_24h": events_24h}


# ===========================================================================
# Watchlist (Fase 2)
# ===========================================================================

class WatchlistService:

    @staticmethod
    async def list() -> list[dict]:
        db = get_db()
        if db is None:
            return []
        docs = await db[COL_WATCHLIST].find({"active": True}).sort("created_at", -1).to_list(200)
        return [_serialize(d, strip_secrets=False) for d in docs]

    @staticmethod
    async def create(data: dict, created_by: str = "sistema") -> Optional[dict]:
        db = get_db()
        if db is None:
            return None
        doc = {**data, "created_by": created_by, "created_at": _now_iso()}
        res = await db[COL_WATCHLIST].insert_one(doc)
        doc["_id"] = res.inserted_id
        return _serialize(doc, strip_secrets=False)

    @staticmethod
    async def delete(item_id: str) -> bool:
        db = get_db()
        oid = _oid(item_id)
        if db is None or oid is None:
            return False
        res = await db[COL_WATCHLIST].update_one({"_id": oid}, {"$set": {"active": False}})
        return res.modified_count > 0


# ===========================================================================
# Auditoria (cumplimiento)
# ===========================================================================

async def audit(actor: str, action: str, meta: Optional[dict] = None) -> None:
    db = get_db()
    if db is None:
        return
    try:
        await db[COL_AUDIT].insert_one({
            "actor": actor, "action": action, "meta": meta or {}, "ts": _now_iso(),
        })
    except Exception:
        pass
