"""
RAG - Creacion de indices de MongoDB para las colecciones RAG.
Todos los indices son idempotentes (create_index no falla si ya existe).
"""
from pymongo import ASCENDING, DESCENDING


async def ensure_rag_indexes(db) -> None:
    """Crea todos los indices necesarios para las colecciones RAG."""
    if db is None:
        return

    # ---- salud_rag_documents ----
    col = db["salud_rag_documents"]

    await col.create_index(
        [("categoria", ASCENDING), ("eliminado", ASCENDING)],
        name="rag_doc_categoria",
    )
    await col.create_index(
        [("estado", ASCENDING)],
        name="rag_doc_estado",
    )
    await col.create_index(
        [("eliminado", ASCENDING), ("creado_en", DESCENDING)],
        name="rag_doc_eliminado_creado",
    )

    # Text index for searching documents by title/description/content
    try:
        await col.create_index(
            [
                ("titulo", "text"),
                ("descripcion", "text"),
                ("texto_completo", "text"),
            ],
            name="rag_doc_text_search",
            default_language="spanish",
            weights={"titulo": 10, "descripcion": 5, "texto_completo": 1},
        )
    except Exception:
        pass  # Text index may already exist

    # ---- salud_rag_chunks ----
    col = db["salud_rag_chunks"]

    await col.create_index(
        [("document_id", ASCENDING)],
        name="rag_chunk_document_id",
    )
    await col.create_index(
        [("categoria", ASCENDING)],
        name="rag_chunk_categoria",
    )
    await col.create_index(
        [("document_id", ASCENDING), ("indice", ASCENDING)],
        name="rag_chunk_doc_indice",
    )

    # CRITICAL: Text index on chunk text for RAG retrieval search
    try:
        await col.create_index(
            [("texto", "text")],
            name="rag_chunk_text_search",
            default_language="spanish",
        )
    except Exception:
        pass  # Text index may already exist

    print("[MongoDB] Indices del subsistema RAG verificados (2 colecciones)")
