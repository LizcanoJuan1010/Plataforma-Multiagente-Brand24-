"""
PalomaOS - Cliente MongoDB Atlas externo para corpus juridico "derecho_rag".

Plan v1.1 - Fase 0.5: integracion solo-lectura con base de datos externa que
contiene chunks de un RAG juridico ya construido por otro equipo.

Patron multi-loop identico al de db.py:
- Motor ata el cliente al event loop donde se crea.
- Cache por id(event_loop) con weakref para no aferrar memoria.

Variables de entorno requeridas (en .env.production):
    DERECHO_RAG_URI    Connection string Atlas
    DERECHO_RAG_DB     Nombre de la database (default: derecho_rag)

Si DERECHO_RAG_URI no esta seteada, las tools de derecho_rag devuelven un mensaje
informativo y NO rompen el flujo (graceful degradation).
"""
from __future__ import annotations

import asyncio
import logging
import os
import threading
import weakref
from typing import Any

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

logger = logging.getLogger("paloma.derecho_rag")

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

DERECHO_RAG_URI: str = os.getenv("DERECHO_RAG_URI", "") or os.getenv("MONGO_URI", "")
DERECHO_RAG_DB: str = os.getenv("DERECHO_RAG_DB", "") or os.getenv("MONGO_DB", "derecho_rag")

# Heuristicas de auto-deteccion de schema (probadas en orden):
CHUNK_COLLECTION_CANDIDATES = [
    "chunks", "chunk", "rag_chunks", "documents_chunks",
    "doc_chunks", "fragments", "corpus_chunks",
]
DOCUMENT_COLLECTION_CANDIDATES = [
    "documents", "docs", "rag_documents", "corpus", "libros", "books",
]
TEXT_FIELD_CANDIDATES = [
    "text", "texto", "content", "contenido", "chunk", "body", "page_content",
    "passage", "fragment",
]
TITLE_FIELD_CANDIDATES = [
    "title", "titulo", "document_title", "document_titulo", "doc_title",
    "source", "fuente", "book_title", "libro",
]
EMBEDDING_FIELD_CANDIDATES = [
    "embedding", "embeddings", "vector", "dense", "dense_vector",
    "vec", "text_embedding",
]
CATEGORY_FIELD_CANDIDATES = [
    "category", "categoria", "rama", "topic", "tema", "tipo", "type",
    "subject", "materia",
]


# ---------------------------------------------------------------------------
# Client cache multi-loop (mismo patron que db.py)
# ---------------------------------------------------------------------------

_clients: dict[int, tuple] = {}  # {id(loop): (loop_ref, client)}
_lock = threading.Lock()
# Cache del schema detectado, key = id(loop)
_schema_cache: dict[int, dict] = {}


def _loop_key() -> tuple[int | None, Any]:
    try:
        loop = asyncio.get_running_loop()
        return id(loop), loop
    except RuntimeError:
        return None, None


def _purge_stale() -> int:
    purged = 0
    with _lock:
        for k in list(_clients.keys()):
            loop_ref, client = _clients[k]
            loop = loop_ref() if loop_ref else None
            if loop is None or loop.is_closed():
                try:
                    client.close()
                except Exception:
                    pass
                del _clients[k]
                _schema_cache.pop(k, None)
                purged += 1
    return purged


def is_configured() -> bool:
    """True si DERECHO_RAG_URI esta seteada."""
    return bool(DERECHO_RAG_URI)


async def _get_client() -> AsyncIOMotorClient | None:
    """Cliente Motor cacheado por loop. Lazy-init, sin ping (lo hace search)."""
    if not is_configured():
        return None
    key, loop = _loop_key()
    if key is None:
        return None
    _purge_stale()
    with _lock:
        existing = _clients.get(key)
        if existing:
            existing_loop = existing[0]() if existing[0] else None
            if existing_loop is loop and not loop.is_closed():
                return existing[1]
            try:
                existing[1].close()
            except Exception:
                pass
            _clients.pop(key, None)
            _schema_cache.pop(key, None)
        try:
            client = AsyncIOMotorClient(
                DERECHO_RAG_URI,
                maxPoolSize=8,
                minPoolSize=1,
                serverSelectionTimeoutMS=8000,
                connectTimeoutMS=8000,
                socketTimeoutMS=20000,
                io_loop=loop,
            )
            _clients[key] = (weakref.ref(loop), client)
            return client
        except Exception as e:
            logger.error(f"[derecho_rag] No se pudo crear cliente Atlas: {e}")
            return None


async def get_db() -> AsyncIOMotorDatabase | None:
    cli = await _get_client()
    if cli is None:
        return None
    return cli[DERECHO_RAG_DB]


# ---------------------------------------------------------------------------
# Schema introspection (auto-detect fields/collections/indexes)
# ---------------------------------------------------------------------------

async def detect_schema(force: bool = False) -> dict:
    """Detecta automaticamente:
      - chunks_collection (nombre)
      - documents_collection (nombre, opcional)
      - text_field
      - title_field
      - category_field
      - embedding_field, embedding_dim (None si no hay vector)
      - vector_search_index (nombre del indice $vectorSearch si existe)
      - text_search_index (True si hay $text index)
      - sample_keys (lista de keys vistas en sample)

    Cachea por loop. force=True invalida cache.
    """
    key, _ = _loop_key()
    if key is None:
        return {}
    if not force and key in _schema_cache:
        return _schema_cache[key]

    db = await get_db()
    if db is None:
        return {}

    schema: dict = {
        "chunks_collection": None,
        "documents_collection": None,
        "text_field": None,
        "title_field": None,
        "category_field": None,
        "embedding_field": None,
        "embedding_dim": None,
        "vector_search_index": None,
        "text_search_index": False,
        "sample_keys": [],
        "all_collections": [],
        "error": None,
    }

    try:
        cols = await db.list_collection_names()
        schema["all_collections"] = sorted(cols)
        # 1. Pick chunks collection
        for cand in CHUNK_COLLECTION_CANDIDATES:
            if cand in cols:
                schema["chunks_collection"] = cand
                break
        if not schema["chunks_collection"] and cols:
            # Fallback: heuristic - mayor coleccion suele ser la de chunks
            counts = []
            for c in cols:
                try:
                    counts.append((c, await db[c].estimated_document_count()))
                except Exception:
                    counts.append((c, 0))
            counts.sort(key=lambda x: -x[1])
            if counts and counts[0][1] > 0:
                schema["chunks_collection"] = counts[0][0]
        # 2. Pick documents collection
        for cand in DOCUMENT_COLLECTION_CANDIDATES:
            if cand in cols and cand != schema["chunks_collection"]:
                schema["documents_collection"] = cand
                break

        if not schema["chunks_collection"]:
            schema["error"] = "no_chunks_collection_found"
            _schema_cache[key] = schema
            return schema

        # 3. Sample chunk para detectar campos
        sample = await db[schema["chunks_collection"]].find_one()
        if not sample:
            schema["error"] = "empty_chunks_collection"
            _schema_cache[key] = schema
            return schema

        schema["sample_keys"] = list(sample.keys())
        for c in TEXT_FIELD_CANDIDATES:
            if c in sample and isinstance(sample[c], str):
                schema["text_field"] = c
                break
        for c in TITLE_FIELD_CANDIDATES:
            if c in sample:
                schema["title_field"] = c
                break
        for c in CATEGORY_FIELD_CANDIDATES:
            if c in sample:
                schema["category_field"] = c
                break
        for c in EMBEDDING_FIELD_CANDIDATES:
            if c in sample and isinstance(sample[c], list):
                schema["embedding_field"] = c
                try:
                    schema["embedding_dim"] = len(sample[c])
                except Exception:
                    pass
                break

        # 4. Indexes - detectar text index y vector search index
        try:
            idx_info = await db[schema["chunks_collection"]].index_information()
            for name, info in idx_info.items():
                key_def = info.get("key", [])
                # text index: clave [(field, 'text')]
                if any(t == "text" for _, t in key_def if isinstance(t, str)):
                    schema["text_search_index"] = True
        except Exception:
            pass

        # 5. Atlas vector search index (api separada)
        try:
            search_indexes = []
            async for idx in db[schema["chunks_collection"]].list_search_indexes():
                search_indexes.append(idx)
                if idx.get("type") == "vectorSearch" or "vectorSearch" in str(idx.get("latestDefinition", {})):
                    schema["vector_search_index"] = idx.get("name")
            schema["all_search_indexes"] = [i.get("name") for i in search_indexes]
        except Exception as e:
            schema["all_search_indexes"] = []
            logger.debug(f"[derecho_rag] list_search_indexes no disponible: {e}")

    except Exception as e:
        schema["error"] = f"detect_failed: {e}"

    _schema_cache[key] = schema
    return schema


# ---------------------------------------------------------------------------
# Search functions (3 modos: text/regex/vector + hybrid)
# ---------------------------------------------------------------------------

async def search_text(
    query: str,
    rama: str | None = None,
    limit: int = 8,
) -> list[dict]:
    """Busqueda usando MongoDB $text index si existe, fallback a regex case-insensitive."""
    db = await get_db()
    schema = await detect_schema()
    if not schema.get("chunks_collection") or not schema.get("text_field"):
        return []

    col = db[schema["chunks_collection"]]
    text_field = schema["text_field"]
    cat_field = schema.get("category_field")
    title_field = schema.get("title_field")

    base_filter: dict = {}
    if rama and cat_field:
        # Match flexible: igual a la rama O substring (case-insensitive)
        base_filter[cat_field] = {"$regex": f"^{rama}$", "$options": "i"}

    results: list[dict] = []

    # 1. Intentar $text si existe
    if schema.get("text_search_index"):
        try:
            text_filter = dict(base_filter)
            text_filter["$text"] = {"$search": query}
            cursor = (
                col.find(text_filter, {"score": {"$meta": "textScore"}})
                .sort([("score", {"$meta": "textScore"})])
                .limit(limit)
            )
            async for doc in cursor:
                results.append(doc)
        except Exception as e:
            logger.debug(f"[derecho_rag] $text fallo: {e}")

    # 2. Fallback regex si no hubo resultados
    if not results:
        # Tokenizar query en palabras significativas, hacer OR de regex
        tokens = [t for t in query.split() if len(t) > 3][:6]
        if not tokens:
            tokens = [query]
        regex_clauses = [{text_field: {"$regex": t, "$options": "i"}} for t in tokens]
        regex_filter = dict(base_filter)
        if regex_clauses:
            regex_filter["$or"] = regex_clauses
        try:
            cursor = col.find(regex_filter).limit(limit)
            async for doc in cursor:
                results.append(doc)
        except Exception as e:
            logger.warning(f"[derecho_rag] regex fallback fallo: {e}")

    return results


async def search_vector(
    query_embedding: list[float],
    rama: str | None = None,
    limit: int = 8,
) -> list[dict]:
    """Vector search via $vectorSearch (Atlas Search). Solo si hay indice configurado."""
    db = await get_db()
    schema = await detect_schema()
    idx_name = schema.get("vector_search_index")
    emb_field = schema.get("embedding_field")
    if not idx_name or not emb_field:
        return []

    col = db[schema["chunks_collection"]]
    pipeline = [
        {
            "$vectorSearch": {
                "index": idx_name,
                "path": emb_field,
                "queryVector": query_embedding,
                "numCandidates": max(50, limit * 10),
                "limit": limit,
            }
        }
    ]
    if rama and schema.get("category_field"):
        pipeline[0]["$vectorSearch"]["filter"] = {
            schema["category_field"]: {"$regex": f"^{rama}$", "$options": "i"}
        }
    pipeline.append({
        "$addFields": {"score": {"$meta": "vectorSearchScore"}}
    })
    results: list[dict] = []
    try:
        async for doc in col.aggregate(pipeline):
            results.append(doc)
    except Exception as e:
        logger.warning(f"[derecho_rag] vector search fallo: {e}")
    return results


def format_chunks_md(chunks: list[dict], schema: dict, query: str) -> str:
    """Renderiza chunks como Markdown citable."""
    if not chunks:
        return f"Sin resultados en derecho_rag para: {query!r}"

    text_field = schema.get("text_field") or "text"
    title_field = schema.get("title_field")
    cat_field = schema.get("category_field")

    lines = [f"### Resultados de derecho_rag (corpus juridico curado) — {len(chunks)} fragmentos\n"]
    for i, ch in enumerate(chunks, 1):
        title = ch.get(title_field) if title_field else None
        title = title or ch.get("_id") or "Documento"
        cat = ch.get(cat_field) if cat_field else None
        texto = ch.get(text_field) or ""
        if isinstance(texto, list):
            texto = " ".join(str(x) for x in texto)
        texto = str(texto).strip()
        if len(texto) > 1800:
            texto = texto[:1800] + "..."
        score = ch.get("score")
        score_str = f" — score {round(score, 3)}" if isinstance(score, (int, float)) else ""
        cat_str = f" — categoria: `{cat}`" if cat else ""
        lines.append(
            f"**[{i}] {title}**{cat_str}{score_str}\n"
            f"`fuente_id: {ch.get('_id', '')}`\n\n"
            f"{texto}\n"
        )
    return "\n---\n".join(lines)


async def health_check() -> dict:
    """Diagnostico de la conexion: ping, count, schema detectado."""
    info: dict = {
        "configured": is_configured(),
        "uri_present": bool(DERECHO_RAG_URI),
        "db_name": DERECHO_RAG_DB,
    }
    if not is_configured():
        info["status"] = "not_configured"
        return info
    try:
        cli = await _get_client()
        if cli is None:
            info["status"] = "no_client"
            return info
        await cli.admin.command("ping")
        info["status"] = "ok"
        info["schema"] = await detect_schema(force=True)
        db = await get_db()
        if info["schema"].get("chunks_collection"):
            info["chunks_count"] = await db[info["schema"]["chunks_collection"]].estimated_document_count()
    except Exception as e:
        info["status"] = "error"
        info["error"] = str(e)[:200]
    return info
