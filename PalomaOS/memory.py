"""
PalomaOS - Sistema de memoria persistente (JSON file-based).
Cada agente tiene su propio archivo de memoria en memory/.
Ligero: sin dependencias externas, solo JSON en disco.
Cache write-through: evita lectura de disco en hot paths.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

MEMORY_DIR = Path(__file__).resolve().parent / "memory"
MAX_MEMORIES_PER_AGENT = 50

# Write-through cache: {agent_id: list[dict]}
_cache: dict[str, list[dict]] = {}


def _agent_file(agent_id: str) -> Path:
    return MEMORY_DIR / f"{agent_id}.json"


def _load(agent_id: str) -> list[dict]:
    if agent_id in _cache:
        return _cache[agent_id]
    path = _agent_file(agent_id)
    if not path.exists():
        _cache[agent_id] = []
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        data = []
    _cache[agent_id] = data
    return data


def _save(agent_id: str, memories: list[dict]) -> None:
    MEMORY_DIR.mkdir(exist_ok=True)
    path = _agent_file(agent_id)
    trimmed = memories[-MAX_MEMORIES_PER_AGENT:]
    path.write_text(json.dumps(trimmed, ensure_ascii=False, indent=2), encoding="utf-8")
    _cache[agent_id] = trimmed


def add_memory(agent_id: str, content: str, category: str = "general") -> None:
    """Agrega un recuerdo para un agente."""
    memories = _load(agent_id).copy()
    memories.append({
        "content": content,
        "category": category,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    _save(agent_id, memories)


def get_memories(agent_id: str, limit: int = 20) -> list[dict]:
    """Obtiene los recuerdos mas recientes de un agente."""
    return _load(agent_id)[-limit:]


def get_memory_context(agent_id: str) -> str:
    """Genera un bloque de texto con las memorias para inyectar en el prompt."""
    memories = get_memories(agent_id)
    if not memories:
        return ""
    lines = ["MEMORIA DE SESIONES ANTERIORES:"]
    for m in memories:
        lines.append(f"- [{m.get('category', 'general')}] {m['content']}")
    return "\n".join(lines)


def clear_memories(agent_id: str) -> None:
    """Limpia todas las memorias de un agente."""
    path = _agent_file(agent_id)
    if path.exists():
        path.unlink()
    _cache.pop(agent_id, None)
