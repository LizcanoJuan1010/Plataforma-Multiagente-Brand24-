"""
PalomaOS - Historial de conversaciones persistente.
Guarda conversaciones en archivos JSON para que los usuarios
puedan retomar analisis previos.
Optimizado: archivo indice por agente evita leer N archivos completos para listar.
"""
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

CONVERSATIONS_DIR = Path(__file__).resolve().parent / "conversations"
MAX_CONVERSATIONS_PER_AGENT = 50


def _ensure_dir() -> None:
    CONVERSATIONS_DIR.mkdir(exist_ok=True)


def _index_path(agent_id: str) -> Path:
    return CONVERSATIONS_DIR / f"_index_{agent_id}.json"


def _load_index(agent_id: str) -> list[dict]:
    path = _index_path(agent_id)
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_index(agent_id: str, index: list[dict]) -> None:
    path = _index_path(agent_id)
    path.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")


def _rebuild_index(agent_id: str) -> list[dict]:
    """Rebuild index from conversation files (migration/recovery)."""
    _ensure_dir()
    entries = []
    for filepath in CONVERSATIONS_DIR.glob(f"{agent_id}_*.json"):
        if filepath.name.startswith("_index_"):
            continue
        try:
            data = json.loads(filepath.read_text(encoding="utf-8"))
            entries.append({
                "id": data.get("id", ""),
                "agent_id": data.get("agent_id", ""),
                "title": data.get("title", ""),
                "created_at": data.get("created_at", ""),
                "updated_at": data.get("updated_at", ""),
                "message_count": data.get("message_count", 0),
            })
        except (json.JSONDecodeError, OSError):
            continue
    entries.sort(key=lambda c: c.get("updated_at", ""), reverse=True)
    _save_index(agent_id, entries)
    return entries


def save_conversation(
    agent_id: str,
    messages: list[dict],
    title: str = "",
) -> str:
    """
    Saves a conversation and returns its ID.
    Auto-generates title from first user message if not provided.
    """
    _ensure_dir()

    conv_id = str(uuid.uuid4())[:8]

    if not title:
        for msg in messages:
            if msg.get("role") == "user":
                title = msg.get("content", "")[:80]
                break
        title = title or "Conversacion sin titulo"

    now = datetime.now(timezone.utc).isoformat()
    conversation = {
        "id": conv_id,
        "agent_id": agent_id,
        "title": title,
        "messages": messages,
        "created_at": now,
        "updated_at": now,
        "message_count": len(messages),
    }

    filepath = CONVERSATIONS_DIR / f"{agent_id}_{conv_id}.json"
    filepath.write_text(
        json.dumps(conversation, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Update index (prepend — newest first)
    index = _load_index(agent_id)
    index.insert(0, {
        "id": conv_id,
        "agent_id": agent_id,
        "title": title,
        "created_at": now,
        "updated_at": now,
        "message_count": len(messages),
    })
    _save_index(agent_id, index)

    # Cleanup old conversations if over limit
    _cleanup_old(agent_id, index)

    return conv_id


def get_conversation(agent_id: str, conv_id: str) -> dict | None:
    """Retrieves a specific conversation."""
    filepath = CONVERSATIONS_DIR / f"{agent_id}_{conv_id}.json"
    if not filepath.exists():
        return None
    try:
        return json.loads(filepath.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


def list_conversations(agent_id: str, limit: int = 20) -> list[dict]:
    """Lists recent conversations for an agent (metadata only from index)."""
    _ensure_dir()
    index = _load_index(agent_id)
    if not index:
        # Migration: rebuild from files if index doesn't exist yet
        conv_files = list(CONVERSATIONS_DIR.glob(f"{agent_id}_*.json"))
        if conv_files:
            index = _rebuild_index(agent_id)
    return index[:limit]


def delete_conversation(agent_id: str, conv_id: str) -> bool:
    """Deletes a specific conversation and updates index."""
    filepath = CONVERSATIONS_DIR / f"{agent_id}_{conv_id}.json"
    if filepath.exists():
        filepath.unlink()
        # Update index
        index = _load_index(agent_id)
        index = [c for c in index if c.get("id") != conv_id]
        _save_index(agent_id, index)
        return True
    return False


def _cleanup_old(agent_id: str, index: list[dict] | None = None) -> None:
    """Remove oldest conversations if over the limit."""
    if index is None:
        index = _load_index(agent_id)
    if len(index) > MAX_CONVERSATIONS_PER_AGENT:
        for old in index[MAX_CONVERSATIONS_PER_AGENT:]:
            filepath = CONVERSATIONS_DIR / f"{agent_id}_{old['id']}.json"
            if filepath.exists():
                filepath.unlink()
        index = index[:MAX_CONVERSATIONS_PER_AGENT]
        _save_index(agent_id, index)
