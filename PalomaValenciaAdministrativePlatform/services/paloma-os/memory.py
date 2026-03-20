"""
PalomaOS - Sistema de memoria persistente (JSON file-based).
Cada agente tiene su propio archivo de memoria en memory/.
Ligero: sin dependencias externas, solo JSON en disco.
Incluye: deduplicacion por hash, filtrado por categoria, scores de uso.
Cache write-through: evita lectura de disco en hot paths.
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

MEMORY_DIR = Path(__file__).resolve().parent / "memory"
MAX_MEMORIES_PER_AGENT = 50

# Write-through cache: {agent_id: list[dict]}
_cache: dict[str, list[dict]] = {}
# Hash set cache for O(1) dedup: {agent_id: set[str]}
_hash_sets: dict[str, set[str]] = {}


def _agent_file(agent_id: str) -> Path:
    return MEMORY_DIR / f"{agent_id}.json"


def _load(agent_id: str) -> list[dict]:
    if agent_id in _cache:
        return _cache[agent_id]
    path = _agent_file(agent_id)
    if not path.exists():
        _cache[agent_id] = []
        _hash_sets[agent_id] = set()
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        data = []
    _cache[agent_id] = data
    _hash_sets[agent_id] = {m.get("hash", "") for m in data if m.get("hash")}
    return data


def _save(agent_id: str, memories: list[dict]) -> None:
    MEMORY_DIR.mkdir(exist_ok=True)
    path = _agent_file(agent_id)
    trimmed = memories[-MAX_MEMORIES_PER_AGENT:]
    path.write_text(json.dumps(trimmed, ensure_ascii=False, indent=2), encoding="utf-8")
    _cache[agent_id] = trimmed
    _hash_sets[agent_id] = {m.get("hash", "") for m in trimmed if m.get("hash")}


def _content_hash(content: str) -> str:
    """Generate a short hash for deduplication."""
    normalized = content.strip().lower()
    return hashlib.md5(normalized.encode("utf-8")).hexdigest()[:12]


def add_memory(agent_id: str, content: str, category: str = "general") -> bool:
    """
    Agrega un recuerdo para un agente.
    Returns False if duplicate detected, True if saved.
    """
    memories = _load(agent_id)
    new_hash = _content_hash(content)

    # O(1) dedup via hash set instead of O(n) loop
    existing_hashes = _hash_sets.get(agent_id, set())
    if new_hash in existing_hashes:
        # Find and bump the existing entry
        for m in memories:
            if m.get("hash") == new_hash:
                m["timestamp"] = datetime.now(timezone.utc).isoformat()
                m["score"] = m.get("score", 1) + 1
                _save(agent_id, memories)
                return False

    memories = memories.copy()
    memories.append({
        "content": content,
        "category": category,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "hash": new_hash,
        "score": 1,
    })
    _save(agent_id, memories)
    return True


def get_memories(
    agent_id: str,
    limit: int = 20,
    category: str | None = None,
) -> list[dict]:
    """
    Obtiene recuerdos de un agente, opcionalmente filtrados por categoria.
    Ordenados por score (descendente) y luego por fecha (mas reciente primero).
    """
    memories = _load(agent_id)

    if category:
        memories = [m for m in memories if m.get("category") == category]

    # Sort by score (higher first), then by timestamp (newer first)
    memories.sort(
        key=lambda m: (m.get("score", 1), m.get("timestamp", "")),
        reverse=True,
    )

    return memories[:limit]


def get_memory_context(agent_id: str) -> str:
    """Genera un bloque de texto con las memorias para inyectar en el prompt."""
    memories = get_memories(agent_id, limit=30)
    if not memories:
        return ""
    lines = ["MEMORIA DE SESIONES ANTERIORES:"]
    for m in memories:
        score_indicator = " (importante)" if m.get("score", 1) >= 3 else ""
        lines.append(f"- [{m.get('category', 'general')}] {m['content']}{score_indicator}")
    return "\n".join(lines)


def clear_memories(agent_id: str) -> None:
    """Limpia todas las memorias de un agente."""
    path = _agent_file(agent_id)
    if path.exists():
        path.unlink()
    _cache.pop(agent_id, None)
    _hash_sets.pop(agent_id, None)
