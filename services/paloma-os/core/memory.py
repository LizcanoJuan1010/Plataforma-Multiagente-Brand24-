"""
PalomaOS - Sistema de memoria persistente — particionado por USER + agente.

ANTES (versión sin user_id): TODOS los usuarios compartían las memorias del
agente. Si Juan le decía a Urania "mi pareja es Escorpio", María al consultar
a Urania veía esa memoria. FUGA DE PRIVACIDAD ENTRE USUARIOS.

AHORA (2026-05-18 fix): cada `(agent_id, user_id)` es una partición aislada.
La memoria de Urania para Juan NUNCA aparece en el contexto de Urania para
María.

Capa de compatibilidad: si un caller no pasa `user_id` (legacy code), se
usa `"__legacy_shared__"` y se loggea warning para que sea fácil de detectar
y migrar.

Persistencia: MongoDB primary (índice compuesto agent_id+user_id), JSON
fallback con archivos por (agent_id, user_id).
"""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from db import get_db
from logger import get_logger

logger = get_logger("memory")

MEMORY_DIR = Path(__file__).resolve().parent.parent / "memory"
MAX_MEMORIES_PER_AGENT_USER = 50

# User ID que se usa cuando el caller no pasa uno. Antes del fix, TODAS las
# memorias se guardaban sin user_id; este sentinel nos permite identificar
# memorias legacy o de admin sin user (e.g. memorias del sistema "global").
# Tratamos esta partición como cualquier otra — no se mezcla con la de
# usuarios reales.
LEGACY_USER_ID = "__legacy_shared__"

# Write-through caches por (agent_id, user_id).
_cache: dict[tuple[str, str], list[dict]] = {}
_hash_sets: dict[tuple[str, str], set[str]] = {}


def _safe_user(user_id: str | None) -> str:
    """Normaliza user_id: None → LEGACY_USER_ID con warning."""
    if not user_id:
        logger.warning(
            "[memory] add/get_memory llamado sin user_id — usando LEGACY_USER_ID. "
            "Esto es un fallback para código legacy. El caller DEBE pasar user_id."
        )
        return LEGACY_USER_ID
    return user_id


# ---- JSON fallback helpers ----

def _safe_id(s: str) -> str:
    """Sanitiza un string para nombre de archivo."""
    import re
    return re.sub(r"[^A-Za-z0-9_-]", "_", s)[:64] or "_"


def _agent_file(agent_id: str, user_id: str) -> Path:
    """Filename por (agent, user)."""
    return MEMORY_DIR / f"{_safe_id(agent_id)}__{_safe_id(user_id)}.json"


def _load_json(agent_id: str, user_id: str) -> list[dict]:
    key = (agent_id, user_id)
    if key in _cache:
        return _cache[key]
    path = _agent_file(agent_id, user_id)
    if not path.exists():
        _cache[key] = []
        _hash_sets[key] = set()
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        data = []
    _cache[key] = data
    _hash_sets[key] = {m.get("hash", "") for m in data if m.get("hash")}
    return data


def _save_json(agent_id: str, user_id: str, memories: list[dict]) -> None:
    MEMORY_DIR.mkdir(exist_ok=True)
    path = _agent_file(agent_id, user_id)
    trimmed = memories[-MAX_MEMORIES_PER_AGENT_USER:]
    path.write_text(json.dumps(trimmed, ensure_ascii=False, indent=2), encoding="utf-8")
    key = (agent_id, user_id)
    _cache[key] = trimmed
    _hash_sets[key] = {m.get("hash", "") for m in trimmed if m.get("hash")}


def _content_hash(content: str) -> str:
    """Hash corto del contenido para deduplicación."""
    normalized = content.strip().lower()
    return hashlib.md5(normalized.encode("utf-8")).hexdigest()[:12]


# ---- Public API ----

async def add_memory(
    agent_id: str,
    content: str,
    category: str = "general",
    user_id: str | None = None,
) -> bool:
    """Agrega un recuerdo para un agente y USUARIO específico.

    Retorna False si duplicado detectado (mismo content_hash para mismo
    par agent+user), True si guardado nuevo. La dedup es POR PARTICIÓN
    (agent_id, user_id): si Juan y María tienen contenido idéntico, ambos
    son recuerdos independientes con su propio score.
    """
    uid = _safe_user(user_id)
    new_hash = _content_hash(content)
    now = datetime.now(timezone.utc).isoformat()

    db = get_db()
    if db is not None:
        col = db["memories"]
        # Dedup por (agent_id, user_id, hash) — tres componentes, NO solo hash.
        existing = await col.find_one({
            "agent_id": agent_id, "user_id": uid, "hash": new_hash,
        })
        if existing:
            await col.update_one(
                {"_id": existing["_id"]},
                {"$set": {"timestamp": now}, "$inc": {"score": 1}},
            )
            return False
        await col.insert_one({
            "agent_id": agent_id,
            "user_id": uid,
            "content": content,
            "category": category,
            "timestamp": now,
            "hash": new_hash,
            "score": 1,
        })
        # Trim: mantener solo MAX por (agent_id, user_id) partition.
        count = await col.count_documents({"agent_id": agent_id, "user_id": uid})
        if count > MAX_MEMORIES_PER_AGENT_USER:
            oldest = await col.find(
                {"agent_id": agent_id, "user_id": uid}, {"_id": 1}
            ).sort([("score", 1), ("timestamp", 1)]).limit(
                count - MAX_MEMORIES_PER_AGENT_USER
            ).to_list(None)
            if oldest:
                await col.delete_many({"_id": {"$in": [d["_id"] for d in oldest]}})
        return True

    # JSON fallback
    memories = _load_json(agent_id, uid)
    existing_hashes = _hash_sets.get((agent_id, uid), set())
    if new_hash in existing_hashes:
        for m in memories:
            if m.get("hash") == new_hash:
                m["timestamp"] = now
                m["score"] = m.get("score", 1) + 1
                _save_json(agent_id, uid, memories)
                return False
    memories = memories.copy()
    memories.append({
        "content": content,
        "category": category,
        "timestamp": now,
        "hash": new_hash,
        "score": 1,
    })
    _save_json(agent_id, uid, memories)
    return True


async def get_memories(
    agent_id: str,
    limit: int = 20,
    category: str | None = None,
    user_id: str | None = None,
) -> list[dict]:
    """Obtiene recuerdos de un (agent, user), ordenados por score+timestamp.

    NUNCA cruza particiones: las memorias de María no aparecen al consultar
    para Juan. Si user_id no se pasa, busca en LEGACY_USER_ID (memorias
    huérfanas del sistema viejo — no mezcla con usuarios reales).
    """
    uid = _safe_user(user_id)
    db = get_db()
    if db is not None:
        query: dict = {"agent_id": agent_id, "user_id": uid}
        if category:
            query["category"] = category
        cursor = db["memories"].find(
            query, {"_id": 0, "agent_id": 0}
        ).sort([("score", -1), ("timestamp", -1)]).limit(limit)
        return await cursor.to_list(length=limit)

    memories = _load_json(agent_id, uid)
    if category:
        memories = [m for m in memories if m.get("category") == category]
    memories.sort(
        key=lambda m: (m.get("score", 1), m.get("timestamp", "")),
        reverse=True,
    )
    return memories[:limit]


_STOPWORDS = {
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
    """Keywords ≥4 chars sin stopwords."""
    import re as _re
    if not query:
        return []
    tokens = [t for t in _re.split(r"[^\wáéíóúñÁÉÍÓÚÑ]+", query.lower()) if t]
    seen: set[str] = set()
    keywords: list[str] = []
    for t in tokens:
        if len(t) < 4 or t in _STOPWORDS or t in seen:
            continue
        seen.add(t)
        keywords.append(t)
        if len(keywords) >= max_terms:
            break
    return keywords


async def search_memories_by_query(
    query: str,
    limit: int = 3,
    user_id: str | None = None,
) -> list[dict]:
    """Busca memorias relevantes a una query — SIEMPRE filtrado por user_id.

    Antes del fix: cross-agent search devolvía memorias de OTROS USERS si
    sus contenidos matcheaban keywords. Ahora la búsqueda está estrictamente
    dentro de la partición del user actual.
    """
    uid = _safe_user(user_id)
    keywords = _extract_keywords(query)
    if not keywords:
        return []

    db = get_db()
    if db is None:
        # JSON fallback: scan SOLO los archivos del user actual.
        all_mem: list[dict] = []
        if MEMORY_DIR.exists():
            # Buscar archivos *__{user_id}.json (todos los agentes para
            # este user).
            suffix = f"__{_safe_id(uid)}.json"
            for path in MEMORY_DIR.glob(f"*{suffix}"):
                try:
                    items = json.loads(path.read_text(encoding="utf-8"))
                    # Derivar agent_id del nombre del archivo
                    agent = path.stem.replace(f"__{_safe_id(uid)}", "")
                    for it in items:
                        it["agent_id"] = agent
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

    or_clauses = [
        {"content": {"$regex": kw, "$options": "i"}} for kw in keywords
    ]
    # Filtro DURO por user_id — NO cross-user.
    cursor = db["memories"].find(
        {"user_id": uid, "$or": or_clauses}, {"_id": 0}
    ).limit(50)
    candidates = await cursor.to_list(length=50)
    scored = []
    for m in candidates:
        content = (m.get("content") or "").lower()
        hits = sum(1 for kw in keywords if kw in content)
        scored.append((hits, m.get("score", 1), m))
    scored.sort(key=lambda t: (t[0], t[1]), reverse=True)
    return [m for _, _, m in scored[:limit]]


async def get_relevant_memory_context(
    query: str,
    limit: int = 3,
    user_id: str | None = None,
) -> str:
    """Bloque [MEMORIA HISTÓRICA] del user actual, filtrado por keywords.

    Diferente a get_memory_context(agent_id, user_id) — esta busca cross-agent
    DENTRO de la partición del user. Sigue siendo aislada por user_id.
    """
    memories = await search_memories_by_query(query, limit=limit, user_id=user_id)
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


async def get_memory_context(
    agent_id: str,
    user_id: str | None = None,
) -> str:
    """Bloque de memorias del agente para inyectar en su system_prompt.

    SIEMPRE filtrado por user_id. Esta es la fuente del bug de privacidad
    que reportó el usuario — antes de este fix, Urania inyectaba memorias
    de TODOS los usuarios al system_prompt cuando atendía a uno.
    """
    memories = await get_memories(agent_id, limit=30, user_id=user_id)
    if not memories:
        return ""
    lines = ["MEMORIA DE SESIONES ANTERIORES:"]
    for m in memories:
        score_indicator = " (importante)" if m.get("score", 1) >= 3 else ""
        lines.append(f"- [{m.get('category', 'general')}] {m['content']}{score_indicator}")
    return "\n".join(lines)


async def clear_memories(
    agent_id: str,
    user_id: str | None = None,
) -> None:
    """Limpia las memorias de un (agent, user) — SOLO de ese par.

    NO borra memorias de otros usuarios para el mismo agente. Si querés
    nuke total del agente, hay que llamarlo iterando sobre los user_ids.
    """
    uid = _safe_user(user_id)
    db = get_db()
    if db is not None:
        await db["memories"].delete_many({"agent_id": agent_id, "user_id": uid})
        return

    path = _agent_file(agent_id, uid)
    if path.exists():
        path.unlink()
    _cache.pop((agent_id, uid), None)
    _hash_sets.pop((agent_id, uid), None)
