"""
MongoDB indexes for the Salud wearables submodule.
"""
from pymongo import ASCENDING, DESCENDING

from .service import (
    COL_CONNECTIONS,
    COL_SAMPLES,
    COL_GROUPS,
    COL_INVITES,
    COL_ALERTS,
)


async def ensure_wearable_indexes(db) -> None:
    if db is None:
        return

    col = db[COL_CONNECTIONS]
    await col.create_index(
        [("user_id", ASCENDING), ("provider", ASCENDING)],
        unique=True,
        name="wearable_conn_user_provider_unique",
    )
    await col.create_index(
        [("terra_user_id", ASCENDING)],
        name="wearable_conn_terra_user",
    )

    col = db[COL_SAMPLES]
    await col.create_index(
        [("user_id", ASCENDING), ("metric", ASCENDING), ("ts", DESCENDING)],
        name="wearable_samples_user_metric_ts",
    )
    await col.create_index(
        [("user_id", ASCENDING), ("ts", DESCENDING)],
        name="wearable_samples_user_ts",
    )
    # TTL index — drop samples older than 90 days to keep collection lean.
    try:
        await col.create_index(
            [("inserted_at", ASCENDING)],
            name="wearable_samples_ttl",
            expireAfterSeconds=90 * 86400,
        )
    except Exception:
        pass

    col = db[COL_GROUPS]
    await col.create_index(
        [("members.user_id", ASCENDING)],
        name="wearable_group_member_user",
    )
    await col.create_index([("owner_id", ASCENDING)], name="wearable_group_owner")

    col = db[COL_INVITES]
    await col.create_index(
        [("token", ASCENDING)], unique=True, name="wearable_invite_token_unique"
    )
    await col.create_index(
        [("email", ASCENDING)], name="wearable_invite_email"
    )

    col = db[COL_ALERTS]
    await col.create_index(
        [("user_id", ASCENDING), ("ts", DESCENDING)],
        name="wearable_alert_user_ts",
    )
    await col.create_index(
        [("user_id", ASCENDING), ("acknowledged", ASCENDING), ("ts", DESCENDING)],
        name="wearable_alert_user_ack_ts",
    )

    print("[MongoDB] Indices del submodulo Wearables verificados")
