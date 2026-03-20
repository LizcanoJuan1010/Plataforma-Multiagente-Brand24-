"""
PalomaOS - Conexion a MongoDB Atlas.
Usa motor (async driver). Si MONGODB_URI no esta configurado, get_db() retorna None
y los modulos de storage usan fallback a JSON local.
"""
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING

from config import MONGODB_URI, MONGODB_DB_NAME

_client: AsyncIOMotorClient | None = None
_db: AsyncIOMotorDatabase | None = None


async def connect_db() -> None:
    """Conecta a MongoDB Atlas. No-op si MONGODB_URI no esta configurado."""
    global _client, _db
    if not MONGODB_URI:
        print("[MongoDB] MONGODB_URI no configurado — usando storage JSON local")
        return
    _client = AsyncIOMotorClient(
        MONGODB_URI,
        maxPoolSize=5,
        serverSelectionTimeoutMS=5000,
    )
    _db = _client[MONGODB_DB_NAME]
    # Verificar conexion
    await _client.admin.command("ping")
    print(f"[MongoDB] Conectado a '{MONGODB_DB_NAME}'")


async def close_db() -> None:
    """Cierra la conexion a MongoDB."""
    global _client, _db
    if _client:
        _client.close()
        _client = None
        _db = None
        print("[MongoDB] Conexion cerrada")


def get_db() -> AsyncIOMotorDatabase | None:
    """Retorna la base de datos o None si no hay conexion."""
    return _db


async def ensure_indexes() -> None:
    """Crea indices para todas las colecciones (idempotente)."""
    if _db is None:
        return

    # memories
    col = _db["memories"]
    await col.create_index(
        [("agent_id", ASCENDING), ("hash", ASCENDING)],
        unique=True, name="agent_hash_unique",
    )
    await col.create_index(
        [("agent_id", ASCENDING), ("score", DESCENDING), ("timestamp", DESCENDING)],
        name="agent_score_ts",
    )

    # conversations
    col = _db["conversations"]
    await col.create_index(
        [("agent_id", ASCENDING), ("id", ASCENDING)],
        unique=True, name="agent_conv_unique",
    )
    await col.create_index(
        [("agent_id", ASCENDING), ("updated_at", DESCENDING)],
        name="agent_updated",
    )

    # alerts
    col = _db["alerts"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")
    await col.create_index(
        [("read", ASCENDING), ("timestamp", DESCENDING)],
        name="read_ts",
    )

    # wa_group_messages
    col = _db["wa_group_messages"]
    await col.create_index(
        [("group_jid", ASCENDING), ("date", ASCENDING), ("timestamp", ASCENDING)],
        name="group_date_ts",
    )

    # wa_chatbot_messages
    col = _db["wa_chatbot_messages"]
    await col.create_index(
        [("phone", ASCENDING), ("timestamp", ASCENDING)],
        name="phone_ts",
    )

    # wa_polls
    col = _db["wa_polls"]
    await col.create_index([("poll_id", ASCENDING)], unique=True, name="poll_unique")

    # wa_poll_votes
    col = _db["wa_poll_votes"]
    await col.create_index(
        [("poll_id", ASCENDING), ("voter", ASCENDING)],
        unique=True, name="poll_voter_unique",
    )

    # wa_audit
    col = _db["wa_audit"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")

    # wa_crisis_alerts
    col = _db["wa_crisis_alerts"]
    await col.create_index([("timestamp", DESCENDING)], name="ts_desc")

    # wa_monitored_groups
    col = _db["wa_monitored_groups"]
    await col.create_index([("jid", ASCENDING)], unique=True, name="jid_unique")

    print("[MongoDB] Indices verificados (10 colecciones)")
