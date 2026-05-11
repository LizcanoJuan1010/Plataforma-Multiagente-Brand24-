"""
PalomaOS - Sistema de memoria persistente.
Cada agente tiene su propio archivo de memoria.
Incluye: deduplicacion por hash, filtrado por categoria, scores de uso.
Cache write-through: evita lectura de disco en hot paths.
MongoDB primary, JSON fallback si no hay conexion.
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from db import get_db

MEMORY_DIR = Path(__file__).resolve().parent / "memory"
MAX_MEMORIES_PER_AGENT = 50

# Write-through cache: {agent_id: list[dict]}
_cache: dict[str, list[dict]] = {}
# Hash set cache for O(1) dedup: {agent_id: set[str]}
_hash_sets: dict[str, set[str]] = {}


# ---- JSON fallback helpers ----

def _agent_file(agent_id: str) -> Path:
    return MEMORY_DIR / f"{agent_id}.json"


def _load_json(agent_id: str) -> list[dict]:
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


def _save_json(agent_id: str, memories: list[dict]) -> None:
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


# ---- Public API (async, MongoDB primary, JSON fallback) ----

async def add_memory(agent_id: str, content: str, category: str = "general") -> bool:
    """
    Agrega un recuerdo para un agente.
    Returns False if duplicate detected, True if saved.
    """
    new_hash = _content_hash(content)
    now = datetime.now(timezone.utc).isoformat()

    db = get_db()
    if db is not None:
        col = db["memories"]
        # Check dedup
        existing = await col.find_one({"agent_id": agent_id, "hash": new_hash})
        if existing:
            await col.update_one(
                {"_id": existing["_id"]},
                {"$set": {"timestamp": now}, "$inc": {"score": 1}},
            )
            return False
        await col.insert_one({
            "agent_id": agent_id,
            "content": content,
            "category": category,
            "timestamp": now,
            "hash": new_hash,
            "score": 1,
        })
        # Trim: mantener solo las MAX mas recientes por agente
        count = await col.count_documents({"agent_id": agent_id})
        if count > MAX_MEMORIES_PER_AGENT:
            oldest = await col.find(
                {"agent_id": agent_id}, {"_id": 1}
            ).sort([("score", 1), ("timestamp", 1)]).limit(count - MAX_MEMORIES_PER_AGENT).to_list(None)
            if oldest:
                await col.delete_many({"_id": {"$in": [d["_id"] for d in oldest]}})
        return True

    # JSON fallback
    memories = _load_json(agent_id)
    existing_hashes = _hash_sets.get(agent_id, set())
    if new_hash in existing_hashes:
        for m in memories:
            if m.get("hash") == new_hash:
                m["timestamp"] = now
                m["score"] = m.get("score", 1) + 1
                _save_json(agent_id, memories)
                return False

    memories = memories.copy()
    memories.append({
        "content": content,
        "category": category,
        "timestamp": now,
        "hash": new_hash,
        "score": 1,
    })
    _save_json(agent_id, memories)
    return True


async def get_memories(
    agent_id: str,
    limit: int = 20,
    category: str | None = None,
) -> list[dict]:
    """
    Obtiene recuerdos de un agente, opcionalmente filtrados por categoria.
    Ordenados por score (descendente) y luego por fecha (mas reciente primero).
    """
    db = get_db()
    if db is not None:
        query: dict = {"agent_id": agent_id}
        if category:
            query["category"] = category
        cursor = db["memories"].find(
            query, {"_id": 0, "agent_id": 0}
        ).sort([("score", -1), ("timestamp", -1)]).limit(limit)
        return await cursor.to_list(length=limit)

    # JSON fallback
    memories = _load_json(agent_id)
    if category:
        memories = [m for m in memories if m.get("category") == category]
    memories.sort(
        key=lambda m: (m.get("score", 1), m.get("timestamp", "")),
        reverse=True,
    )
    return memories[:limit]


_STOPWORDS = {
    # Spanish high-frequency / chat-noise words. Filtramos antes de buscar para
    # que keywords de 1 token no sean "el", "que", "como", etc.
    "a","al","ante","bajo","con","contra","de","del","desde","durante","en","entre",
    "hacia","hasta","mediante","para","por","según","sin","sobre","tras","y","o","u",
    "pero","sino","aunque","si","cuando","como","donde","que","quien","el","la","los",
    "las","un","una","unos","unas","lo","le","les","se","me","te","nos","yo","tu","él",
    "ella","ellos","ellas","mi","mí","ti","tú","su","sus","mío","tuyo","esto","eso",
    "aquello","este","esta","estos","estas","ese","esa","esos","esas","muy","más","menos",
    "ya","no","sí","es","son","está","están","ha","han","he","fue","ser","hay","tiene",
    "tener","hacer","hace","hizo","puedo","puede","pueden","quiero","queremos","dame","dime",
    "qué","cómo","cuál","cuáles","quién","quiénes","cuándo","dónde",
}


def _extract_keywords(query: str, max_terms: int = 6) -> list[str]:
    """Extrae keywords ≥4 chars de una query, removiendo stopwords y puntuación.

    No es tokenización lingüística completa — es un filtro pragmático que
    funciona razonablemente bien para una colección de ~137 docs en español.
    """
    import re as _re
    if not query:
        return []
    # Normalizar: lower, partir por no-alfanuméricos, dropear vacíos.
    tokens = [t for t in _re.split(r"[^\wáéíóúñÁÉÍÓÚÑ]+", query.lower()) if t]
    seen: set[str] = set()
    keywords: list[str] = []
    for t in tokens:
        if len(t) < 4:
            continue
        if t in _STOPWORDS:
            continue
        if t in seen:
            continue
        seen.add(t)
        keywords.append(t)
        if len(keywords) >= max_terms:
            break
    return keywords


async def search_memories_by_query(query: str, limit: int = 3) -> list[dict]:
    """Busca memorias relevantes a una query del usuario (cross-agent).

    Estrategia: extrae keywords ≥4 chars, busca con $regex case-insensitive
    sobre `content`, ordena por número de hits (proxy barato de relevancia)
    + score original, y devuelve las top N.

    Para una colección pequeña (≤500 docs) este approach es eficiente y no
    requiere índice $text. Si crece, migrar a embeddings.
    """
    keywords = _extract_keywords(query)
    if not keywords:
        return []

    db = get_db()
    if db is None:
        # JSON fallback: scan todos los archivos por agente y filtrar.
        all_mem: list[dict] = []
        if MEMORY_DIR.exists():
            for path in MEMORY_DIR.glob("*.json"):
                try:
                    items = json.loads(path.read_text(encoding="utf-8"))
                    for it in items:
                        it["agent_id"] = path.stem
                        all_mem.append(it)
                except Exception:
                    continue
        scored = []
        for m in all_mem:
            content = (m.get("content") or "").lower()
            hits = sum(1 for kw in keywords if kw in content)
            if hits > 0:
                scored.append((hits, m.get("score", 1), m))
        scored.sort(key=lambda t: (t[0], t[1]), reverse=True)
        return [m for _, _, m in scored[:limit]]

    # Mongo: $or de regex por keyword. Limit alto para luego rerank por hits.
    or_clauses = [
        {"content": {"$regex": kw, "$options": "i"}} for kw in keywords
    ]
    cursor = db["memories"].find(
        {"$or": or_clauses}, {"_id": 0}
    ).limit(50)
    candidates = await cursor.to_list(length=50)
    # Rerank: contar hits literales en el content + score original.
    scored = []
    for m in candidates:
        content = (m.get("content") or "").lower()
        hits = sum(1 for kw in keywords if kw in content)
        scored.append((hits, m.get("score", 1), m))
    scored.sort(key=lambda t: (t[0], t[1]), reverse=True)
    return [m for _, _, m in scored[:limit]]


async def get_relevant_memory_context(query: str, limit: int = 3) -> str:
    """Devuelve un bloque [MEMORIA HISTÓRICA] con las memorias más relevantes
    a la query del usuario. Si no hay matches, devuelve "" (no se inyecta nada).

    Diferente a `get_memory_context(agent_id)` (que devuelve top-30 del propio
    agente sin importar la pregunta): este busca por keywords cross-agent.
    """
    memories = await search_memories_by_query(query, limit=limit)
    if not memories:
        return ""
    lines = ["[MEMORIA HISTÓRICA — sesiones previas relevantes]"]
    for m in memories:
        agent = m.get("agent_id", "unknown")
        cat = m.get("category", "general")
        content = m.get("content", "").strip()
        if len(content) > 600:
            content = content[:600] + "…"
        lines.append(f"- [{agent}/{cat}] {content}")
    lines.append("[FIN MEMORIA HISTÓRICA]")
    return "\n".join(lines)


async def get_memory_context(agent_id: str) -> str:
    """Genera un bloque de texto con las memorias para inyectar en el prompt."""
    memories = await get_memories(agent_id, limit=30)
    if not memories:
        return ""
    lines = ["MEMORIA DE SESIONES ANTERIORES:"]
    for m in memories:
        score_indicator = " (importante)" if m.get("score", 1) >= 3 else ""
        lines.append(f"- [{m.get('category', 'general')}] {m['content']}{score_indicator}")
    return "\n".join(lines)


async def clear_memories(agent_id: str) -> None:
    """Limpia todas las memorias de un agente."""
    db = get_db()
    if db is not None:
        await db["memories"].delete_many({"agent_id": agent_id})
        return

    # JSON fallback
    path = _agent_file(agent_id)
    if path.exists():
        path.unlink()
    _cache.pop(agent_id, None)
    _hash_sets.pop(agent_id, None)
