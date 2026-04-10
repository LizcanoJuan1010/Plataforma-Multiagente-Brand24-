"""
Wearables service layer for Salud360.

Persistence + business logic for:
  - Wearable connections (Terra-managed, one per provider per user)
  - Samples (HR, HRV, SpO2, sleep, recovery, steps, calories)
  - Groups with invite-based membership and per-member sharing controls
  - Alerts (rules-engine + AI-enriched)
"""
from __future__ import annotations

import secrets
from datetime import datetime, timezone, timedelta
from typing import Any, Optional

from bson import ObjectId

try:
    from db import get_db
except ImportError:
    def get_db():
        return None


# ---------------------------------------------------------------------------
# Collection names
# ---------------------------------------------------------------------------

COL_CONNECTIONS = "salud_wearable_connections"
COL_SAMPLES = "salud_wearable_samples"
COL_GROUPS = "salud_wearable_groups"
COL_INVITES = "salud_wearable_group_invites"
COL_ALERTS = "salud_wearable_alerts"


# Default metrics a user shares with a group when joining
DEFAULT_SHARED_METRICS = ["heart_rate", "steps", "sleep_score", "recovery_score"]

# All known metric keys (used for validation + UI)
KNOWN_METRICS = {
    "heart_rate",        # bpm
    "heart_rate_resting",
    "hrv",               # ms
    "spo2",              # %
    "respiratory_rate",
    "temperature",       # °C
    "blood_pressure_systolic",
    "blood_pressure_diastolic",
    "steps",
    "calories",
    "distance_m",
    "sleep_duration_min",
    "sleep_score",
    "recovery_score",    # Whoop
    "strain",            # Whoop
    "vo2max",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _serialize(doc: dict | None) -> dict:
    if not doc:
        return {}
    doc = dict(doc)
    if "_id" in doc:
        doc["id"] = str(doc["_id"])
        del doc["_id"]
    # Mongo datetimes → ISO
    for k, v in list(doc.items()):
        if isinstance(v, datetime):
            doc[k] = v.isoformat()
    return doc


# ===========================================================================
# Connections
# ===========================================================================


class ConnectionService:

    @staticmethod
    async def upsert_connection(
        user_id: str,
        provider: str,
        terra_user_id: str,
        scopes: list[str] | None = None,
        status: str = "connected",
    ) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("No DB connection")
        now = _now()
        await db[COL_CONNECTIONS].update_one(
            {"user_id": user_id, "provider": provider},
            {
                "$set": {
                    "terra_user_id": terra_user_id,
                    "scopes": scopes or [],
                    "status": status,
                    "updated_at": now,
                },
                "$setOnInsert": {
                    "user_id": user_id,
                    "provider": provider,
                    "connected_at": now,
                    "shared_metrics": DEFAULT_SHARED_METRICS,
                },
            },
            upsert=True,
        )
        doc = await db[COL_CONNECTIONS].find_one(
            {"user_id": user_id, "provider": provider}
        )
        return _serialize(doc)

    @staticmethod
    async def find_by_terra_user_id(terra_user_id: str) -> Optional[dict]:
        db = get_db()
        if db is None:
            return None
        doc = await db[COL_CONNECTIONS].find_one({"terra_user_id": terra_user_id})
        return _serialize(doc) if doc else None

    @staticmethod
    async def list_for_user(user_id: str) -> list[dict]:
        db = get_db()
        if db is None:
            return []
        cur = db[COL_CONNECTIONS].find({"user_id": user_id})
        return [_serialize(d) async for d in cur]

    @staticmethod
    async def disconnect(user_id: str, provider: str) -> bool:
        db = get_db()
        if db is None:
            return False
        res = await db[COL_CONNECTIONS].update_one(
            {"user_id": user_id, "provider": provider},
            {"$set": {"status": "disconnected", "updated_at": _now()}},
        )
        return res.modified_count > 0

    @staticmethod
    async def update_sharing(user_id: str, provider: str, metrics: list[str]) -> bool:
        db = get_db()
        if db is None:
            return False
        clean = [m for m in metrics if m in KNOWN_METRICS]
        res = await db[COL_CONNECTIONS].update_one(
            {"user_id": user_id, "provider": provider},
            {"$set": {"shared_metrics": clean, "updated_at": _now()}},
        )
        return res.modified_count > 0


# ===========================================================================
# Samples
# ===========================================================================


class SampleService:

    @staticmethod
    async def insert_samples(samples: list[dict]) -> int:
        """
        samples: each item must have user_id, provider, metric, value, ts (datetime).
        """
        db = get_db()
        if db is None or not samples:
            return 0
        # normalize ts to datetime
        for s in samples:
            ts = s.get("ts")
            if isinstance(ts, str):
                try:
                    s["ts"] = datetime.fromisoformat(ts.replace("Z", "+00:00"))
                except Exception:
                    s["ts"] = _now()
            elif not isinstance(ts, datetime):
                s["ts"] = _now()
            s.setdefault("inserted_at", _now())
        res = await db[COL_SAMPLES].insert_many(samples)
        return len(res.inserted_ids)

    @staticmethod
    async def latest(user_id: str, metrics: list[str] | None = None) -> dict[str, dict]:
        """Returns the most recent sample per metric for a user."""
        db = get_db()
        if db is None:
            return {}
        match: dict[str, Any] = {"user_id": user_id}
        if metrics:
            match["metric"] = {"$in": metrics}
        pipeline = [
            {"$match": match},
            {"$sort": {"ts": -1}},
            {
                "$group": {
                    "_id": "$metric",
                    "value": {"$first": "$value"},
                    "unit": {"$first": "$unit"},
                    "ts": {"$first": "$ts"},
                    "provider": {"$first": "$provider"},
                }
            },
        ]
        out: dict[str, dict] = {}
        async for d in db[COL_SAMPLES].aggregate(pipeline):
            metric = d["_id"]
            out[metric] = {
                "metric": metric,
                "value": d.get("value"),
                "unit": d.get("unit"),
                "ts": d["ts"].isoformat() if isinstance(d.get("ts"), datetime) else d.get("ts"),
                "provider": d.get("provider"),
            }
        return out

    @staticmethod
    async def history(
        user_id: str,
        metric: str,
        from_dt: datetime | None = None,
        to_dt: datetime | None = None,
        limit: int = 1000,
    ) -> list[dict]:
        db = get_db()
        if db is None:
            return []
        match: dict[str, Any] = {"user_id": user_id, "metric": metric}
        ts_filter: dict[str, Any] = {}
        if from_dt:
            ts_filter["$gte"] = from_dt
        if to_dt:
            ts_filter["$lte"] = to_dt
        if ts_filter:
            match["ts"] = ts_filter
        cur = db[COL_SAMPLES].find(match).sort("ts", 1).limit(limit)
        return [
            {
                "ts": d["ts"].isoformat() if isinstance(d.get("ts"), datetime) else d.get("ts"),
                "value": d.get("value"),
                "unit": d.get("unit"),
            }
            async for d in cur
        ]

    @staticmethod
    async def baseline(user_id: str, metric: str, days: int = 7) -> Optional[float]:
        """Mean value of `metric` for the last `days` days. Used by rules engine."""
        db = get_db()
        if db is None:
            return None
        since = _now() - timedelta(days=days)
        pipeline = [
            {"$match": {"user_id": user_id, "metric": metric, "ts": {"$gte": since}}},
            {"$group": {"_id": None, "avg": {"$avg": "$value"}}},
        ]
        async for d in db[COL_SAMPLES].aggregate(pipeline):
            return float(d.get("avg") or 0) or None
        return None


# ===========================================================================
# Groups
# ===========================================================================


class GroupService:

    @staticmethod
    async def create_group(owner_id: str, name: str) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("No DB connection")
        doc = {
            "owner_id": owner_id,
            "name": name,
            "members": [
                {
                    "user_id": owner_id,
                    "email": None,
                    "status": "active",
                    "joined_at": _now(),
                    "shared_metrics": DEFAULT_SHARED_METRICS,
                }
            ],
            "created_at": _now(),
        }
        res = await db[COL_GROUPS].insert_one(doc)
        doc["_id"] = res.inserted_id
        return _serialize(doc)

    @staticmethod
    async def list_for_user(user_id: str) -> list[dict]:
        db = get_db()
        if db is None:
            return []
        cur = db[COL_GROUPS].find({"members.user_id": user_id})
        return [_serialize(d) async for d in cur]

    @staticmethod
    async def get(group_id: str) -> Optional[dict]:
        db = get_db()
        if db is None:
            return None
        try:
            oid = ObjectId(group_id)
        except Exception:
            return None
        doc = await db[COL_GROUPS].find_one({"_id": oid})
        return _serialize(doc) if doc else None

    @staticmethod
    async def create_invite(group_id: str, email: str, expires_in_days: int = 7) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("No DB connection")
        token = secrets.token_urlsafe(24)
        doc = {
            "token": token,
            "group_id": group_id,
            "email": email.lower().strip(),
            "expires_at": _now() + timedelta(days=expires_in_days),
            "used": False,
            "created_at": _now(),
        }
        await db[COL_INVITES].insert_one(doc)
        return {"token": token, "email": doc["email"], "group_id": group_id}

    @staticmethod
    async def accept_invite(token: str, user_id: str, email: str) -> Optional[dict]:
        db = get_db()
        if db is None:
            return None
        invite = await db[COL_INVITES].find_one({"token": token, "used": False})
        if not invite:
            return None
        if invite.get("expires_at") and invite["expires_at"] < _now():
            return None
        if invite.get("email") and invite["email"] != email.lower().strip():
            return None
        try:
            gid = ObjectId(invite["group_id"])
        except Exception:
            return None
        await db[COL_GROUPS].update_one(
            {"_id": gid, "members.user_id": {"$ne": user_id}},
            {
                "$push": {
                    "members": {
                        "user_id": user_id,
                        "email": email.lower().strip(),
                        "status": "active",
                        "joined_at": _now(),
                        "shared_metrics": DEFAULT_SHARED_METRICS,
                    }
                }
            },
        )
        await db[COL_INVITES].update_one(
            {"_id": invite["_id"]},
            {"$set": {"used": True, "used_at": _now(), "used_by": user_id}},
        )
        doc = await db[COL_GROUPS].find_one({"_id": gid})
        return _serialize(doc)

    @staticmethod
    async def update_member_sharing(
        group_id: str, user_id: str, metrics: list[str]
    ) -> bool:
        db = get_db()
        if db is None:
            return False
        try:
            gid = ObjectId(group_id)
        except Exception:
            return False
        clean = [m for m in metrics if m in KNOWN_METRICS]
        res = await db[COL_GROUPS].update_one(
            {"_id": gid, "members.user_id": user_id},
            {"$set": {"members.$.shared_metrics": clean}},
        )
        return res.modified_count > 0

    @staticmethod
    async def aggregate_dashboard(group_id: str) -> dict:
        """Returns latest metrics per member, filtered by their shared_metrics."""
        group = await GroupService.get(group_id)
        if not group:
            return {}
        members_out = []
        for m in group.get("members", []):
            uid = m.get("user_id")
            if not uid:
                continue
            shared = m.get("shared_metrics") or []
            latest = await SampleService.latest(uid, shared) if shared else {}
            members_out.append(
                {
                    "user_id": uid,
                    "email": m.get("email"),
                    "shared_metrics": shared,
                    "latest": latest,
                }
            )
        return {"group": group, "members": members_out}


# ===========================================================================
# Alerts
# ===========================================================================


class AlertService:

    @staticmethod
    async def create(
        user_id: str,
        metric: str,
        value: Any,
        severity: str,
        rule_type: str,
        ai_summary: str | None = None,
        ai_recommendation: str | None = None,
    ) -> dict:
        db = get_db()
        if db is None:
            raise RuntimeError("No DB connection")
        doc = {
            "user_id": user_id,
            "metric": metric,
            "value": value,
            "severity": severity,  # info | warning | critical
            "rule_type": rule_type,
            "ai_summary": ai_summary,
            "ai_recommendation": ai_recommendation,
            "ts": _now(),
            "acknowledged": False,
        }
        res = await db[COL_ALERTS].insert_one(doc)
        doc["_id"] = res.inserted_id
        return _serialize(doc)

    @staticmethod
    async def list_for_user(user_id: str, limit: int = 50) -> list[dict]:
        db = get_db()
        if db is None:
            return []
        cur = db[COL_ALERTS].find({"user_id": user_id}).sort("ts", -1).limit(limit)
        return [_serialize(d) async for d in cur]

    @staticmethod
    async def acknowledge(alert_id: str, user_id: str) -> bool:
        db = get_db()
        if db is None:
            return False
        try:
            oid = ObjectId(alert_id)
        except Exception:
            return False
        res = await db[COL_ALERTS].update_one(
            {"_id": oid, "user_id": user_id},
            {"$set": {"acknowledged": True, "acknowledged_at": _now()}},
        )
        return res.modified_count > 0
