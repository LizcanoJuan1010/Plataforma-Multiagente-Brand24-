"""
PalomaOS - Historial de conversaciones persistente.
Guarda conversaciones para que los usuarios puedan retomar analisis previos.
Optimizado: archivo indice por agente evita leer N archivos completos para listar.
MongoDB primary, JSON fallback si no hay conexion.
Multi-tenant: cada conversacion pertenece a un user_id.
"""
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from db import get_db

CONVERSATIONS_DIR = Path(__file__).resolve().parent / "conversations"
MAX_CONVERSATIONS_PER_AGENT = 50


def _user_key(user_id: str, agent_id: str) -> str:
    """Composite key for user+agent scoping."""
    return f"{user_id}__{agent_id}"


# ---- JSON fallback helpers ----

def _ensure_dir() -> None:
    CONVERSATIONS_DIR.mkdir(exist_ok=True)


def _index_path(user_id: str, agent_id: str) -> Path:
    return CONVERSATIONS_DIR / f"_index_{_user_key(user_id, agent_id)}.json"


def _load_index(user_id: str, agent_id: str) -> list[dict]:
    path = _index_path(user_id, agent_id)
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_index(user_id: str, agent_id: str, index: list[dict]) -> None:
    path = _index_path(user_id, agent_id)
    path.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")


def _rebuild_index(user_id: str, agent_id: str) -> list[dict]:
    """Rebuild index from conversation files (migration/recovery)."""
    _ensure_dir()
    ukey = _user_key(user_id, agent_id)
    entries = []
    for filepath in CONVERSATIONS_DIR.glob(f"{ukey}_*.json"):
        if filepath.name.startswith("_index_"):
            continue
        try:
            data = json.loads(filepath.read_text(encoding="utf-8"))
            entries.append({
                "id": data.get("id", ""),
                "agent_id": data.get("agent_id", ""),
                "user_id": data.get("user_id", user_id),
                "title": data.get("title", ""),
                "created_at": data.get("created_at", ""),
                "updated_at": data.get("updated_at", ""),
                "message_count": data.get("message_count", 0),
            })
        except (json.JSONDecodeError, OSError):
            continue
    entries.sort(key=lambda c: c.get("updated_at", ""), reverse=True)
    _save_index(user_id, agent_id, entries)
    return entries


def _cleanup_old_json(user_id: str, agent_id: str, index: list[dict] | None = None) -> None:
    """Remove oldest conversations if over the limit (JSON mode)."""
    if index is None:
        index = _load_index(user_id, agent_id)
    ukey = _user_key(user_id, agent_id)
    if len(index) > MAX_CONVERSATIONS_PER_AGENT:
        for old in index[MAX_CONVERSATIONS_PER_AGENT:]:
            filepath = CONVERSATIONS_DIR / f"{ukey}_{old['id']}.json"
            if filepath.exists():
                filepath.unlink()
        index = index[:MAX_CONVERSATIONS_PER_AGENT]
        _save_index(user_id, agent_id, index)


# ---- Public API (async, MongoDB primary, JSON fallback) ----

async def save_conversation(
    agent_id: str,
    messages: list[dict],
    title: str = "",
    user_id: str = "default",
    conv_id: str | None = None,
    metadata: dict | None = None,
) -> str:
    """Persiste una conversación. Upsert por (user, agent, conv_id).

    Si `conv_id` viene, hace upsert sobre el doc existente (continuación de chat).
    Si no, genera un UUID nuevo (chat nuevo). Antes este método siempre creaba
    un doc nuevo, generando duplicados en cada turno; ahora una conversación
    "activa" se mantiene en un solo documento que crece con cada turno.

    `metadata` (opcional) permite asociar contexto del agente que dependa del
    dominio: ej. astrología guarda `{subject_id, subject_name}` para que el
    historial muestre qué persona se analizó. Se guarda como campo top-level
    `metadata` en el doc — no se merge con metadata previo, se reemplaza.
    """
    is_new = conv_id is None
    if conv_id is None:
        conv_id = str(uuid.uuid4())[:8]

    if not title:
        for msg in messages:
            if msg.get("role") == "user":
                title = msg.get("content", "")[:80]
                break
        title = title or "Conversacion sin titulo"

    now = datetime.now(timezone.utc).isoformat()

    db = get_db()
    if db is not None:
        composite_id = f"{user_id}__{agent_id}_{conv_id}"
        set_doc = {
            "id": conv_id,
            "agent_id": agent_id,
            "user_id": user_id,
            "title": title,
            "messages": messages,
            "updated_at": now,
            "message_count": len(messages),
        }
        if metadata is not None:
            set_doc["metadata"] = metadata
        await db["conversations"].update_one(
            {"_id": composite_id},
            {
                "$set": set_doc,
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        # Trim solo cuando se inserta nueva conversación (los upserts no aumentan count).
        if is_new:
            filt = {"agent_id": agent_id, "user_id": user_id}
            count = await db["conversations"].count_documents(filt)
            if count > MAX_CONVERSATIONS_PER_AGENT:
                oldest = await db["conversations"].find(
                    filt, {"_id": 1}
                ).sort("updated_at", 1).limit(count - MAX_CONVERSATIONS_PER_AGENT).to_list(None)
                if oldest:
                    await db["conversations"].delete_many({"_id": {"$in": [d["_id"] for d in oldest]}})
    else:
        _ensure_dir()
        ukey = _user_key(user_id, agent_id)
        filepath = CONVERSATIONS_DIR / f"{ukey}_{conv_id}.json"
        # Preservar created_at si el archivo ya existe (upsert).
        created_at = now
        if filepath.exists():
            try:
                existing = json.loads(filepath.read_text(encoding="utf-8"))
                created_at = existing.get("created_at", now)
            except (json.JSONDecodeError, OSError):
                pass
        conversation = {
            "id": conv_id,
            "agent_id": agent_id,
            "user_id": user_id,
            "title": title,
            "messages": messages,
            "created_at": created_at,
            "updated_at": now,
            "message_count": len(messages),
        }
        if metadata is not None:
            conversation["metadata"] = metadata
        filepath.write_text(
            json.dumps(conversation, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        index = _load_index(user_id, agent_id)
        # Quitar entry vieja del índice si existe, luego prepend con datos frescos.
        index = [e for e in index if e.get("id") != conv_id]
        index_entry = {
            "id": conv_id,
            "agent_id": agent_id,
            "user_id": user_id,
            "title": title,
            "created_at": created_at,
            "updated_at": now,
            "message_count": len(messages),
        }
        if metadata is not None:
            index_entry["metadata"] = metadata
        index.insert(0, index_entry)
        _save_index(user_id, agent_id, index)
        if is_new:
            _cleanup_old_json(user_id, agent_id, index)

    return conv_id


async def get_conversation(agent_id: str, conv_id: str, user_id: str = "default") -> dict | None:
    """Retrieves a specific conversation, scoped to the user."""
    db = get_db()
    if db is not None:
        doc = await db["conversations"].find_one(
            {"agent_id": agent_id, "id": conv_id, "user_id": user_id},
            {"_id": 0},
        )
        return doc

    ukey = _user_key(user_id, agent_id)
    filepath = CONVERSATIONS_DIR / f"{ukey}_{conv_id}.json"
    if not filepath.exists():
        return None
    try:
        return json.loads(filepath.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


async def list_conversations(agent_id: str, limit: int = 20, user_id: str = "default") -> list[dict]:
    """Lists recent conversations for an agent, scoped to the user (metadata only)."""
    db = get_db()
    if db is not None:
        cursor = db["conversations"].find(
            {"agent_id": agent_id, "user_id": user_id},
            {"_id": 0, "messages": 0},
        ).sort("updated_at", -1).limit(limit)
        return await cursor.to_list(length=limit)

    _ensure_dir()
    index = _load_index(user_id, agent_id)
    if not index:
        ukey = _user_key(user_id, agent_id)
        conv_files = list(CONVERSATIONS_DIR.glob(f"{ukey}_*.json"))
        if conv_files:
            index = _rebuild_index(user_id, agent_id)
    return index[:limit]


async def delete_conversation(agent_id: str, conv_id: str, user_id: str = "default") -> bool:
    """Deletes a specific conversation, scoped to the user."""
    db = get_db()
    if db is not None:
        result = await db["conversations"].delete_one(
            {"agent_id": agent_id, "id": conv_id, "user_id": user_id}
        )
        return result.deleted_count > 0

    ukey = _user_key(user_id, agent_id)
    filepath = CONVERSATIONS_DIR / f"{ukey}_{conv_id}.json"
    if filepath.exists():
        filepath.unlink()
        index = _load_index(user_id, agent_id)
        index = [c for c in index if c.get("id") != conv_id]
        _save_index(user_id, agent_id, index)
        return True
    return False
