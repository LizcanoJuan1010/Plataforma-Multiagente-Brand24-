"""
RAG - Capa de servicio / logica de negocio.
Upload, chunking, busqueda por texto y consulta con contexto via DeepSeek.
"""
import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .text_extractor import extract_text
from .chunker import chunk_text


# ---------------------------------------------------------------------------
# Helpers (mismos patrones que el modulo padre)
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _serialize_doc(doc: dict) -> dict:
    if doc is None:
        return {}
    doc = dict(doc)
    if "_id" in doc:
        doc["id"] = str(doc["_id"])
        del doc["_id"]
    return doc


# ---------------------------------------------------------------------------
# Categorias disponibles
# ---------------------------------------------------------------------------

CATEGORIAS = [
    {"valor": "general", "etiqueta": "General"},
    {"valor": "guias_clinicas", "etiqueta": "Guias Clinicas"},
    {"valor": "protocolos", "etiqueta": "Protocolos"},
    {"valor": "medicamentos", "etiqueta": "Medicamentos"},
    {"valor": "nutricion", "etiqueta": "Nutricion"},
    {"valor": "legislacion", "etiqueta": "Legislacion"},
    {"valor": "investigacion", "etiqueta": "Investigacion"},
    {"valor": "formatos", "etiqueta": "Formatos / Plantillas"},
]

CATEGORIAS_VALORES = [c["valor"] for c in CATEGORIAS]


# ---------------------------------------------------------------------------
# RAGService
# ---------------------------------------------------------------------------

class RAGService:
    DOCUMENTS_COL = "salud_rag_documents"
    CHUNKS_COL = "salud_rag_chunks"

    # ------------------------------------------------------------------
    # Upload
    # ------------------------------------------------------------------

    @staticmethod
    async def upload_document(
        file_bytes: bytes,
        filename: str,
        content_type: str,
        titulo: str,
        descripcion: str = "",
        categoria: str = "general",
        tags: Optional[List[str]] = None,
        subido_por: str = "sistema",
    ) -> dict:
        """
        1. Extrae texto del documento
        2. Divide en chunks
        3. Almacena metadatos del documento + chunks en MongoDB
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        now = _now_iso()

        # Validate category
        if categoria not in CATEGORIAS_VALORES:
            categoria = "general"

        # Extract text
        texto_completo, metadata_extraccion = await extract_text(
            file_bytes, filename, content_type
        )

        # Store document metadata
        doc: Dict[str, Any] = {
            "titulo": titulo,
            "descripcion": descripcion,
            "nombre_archivo": filename,
            "mime_type": content_type,
            "tamano_bytes": len(file_bytes),
            "categoria": categoria,
            "tags": tags or [],
            "texto_completo": texto_completo,
            "metadata_extraccion": metadata_extraccion,
            "total_chunks": 0,
            "total_caracteres": len(texto_completo),
            "estado": "procesado" if texto_completo.strip() else "pendiente_ocr",
            "subido_por": subido_por,
            "creado_en": now,
            "actualizado_en": now,
            "eliminado": False,
        }

        result = await db[RAGService.DOCUMENTS_COL].insert_one(doc)
        doc_id = str(result.inserted_id)

        # Chunk and store
        if texto_completo.strip():
            chunks = chunk_text(
                texto_completo,
                chunk_size=1000,
                overlap=200,
                document_id=doc_id,
                document_title=titulo,
            )

            if chunks:
                chunk_docs = []
                for chunk in chunks:
                    chunk_docs.append({
                        "document_id": doc_id,
                        "document_titulo": titulo,
                        "categoria": categoria,
                        "tags": tags or [],
                        "texto": chunk["text"],
                        "indice": chunk["index"],
                        "start_char": chunk["start_char"],
                        "creado_en": now,
                    })

                await db[RAGService.CHUNKS_COL].insert_many(chunk_docs)

                # Update document with chunk count
                await db[RAGService.DOCUMENTS_COL].update_one(
                    {"_id": result.inserted_id},
                    {"$set": {"total_chunks": len(chunks)}},
                )
                doc["total_chunks"] = len(chunks)

        doc["_id"] = result.inserted_id
        # Do not return texto_completo in response (too large)
        serialized = _serialize_doc(doc)
        serialized.pop("texto_completo", None)
        return serialized

    # ------------------------------------------------------------------
    # List documents
    # ------------------------------------------------------------------

    @staticmethod
    async def list_documents(
        categoria: Optional[str] = None,
        search: Optional[str] = None,
        page: int = 1,
        limit: int = 20,
    ) -> dict:
        """Lista documentos con paginacion y filtros."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        query: Dict[str, Any] = {"eliminado": False}
        if categoria:
            query["categoria"] = categoria
        if search:
            query["$text"] = {"$search": search}

        col = db[RAGService.DOCUMENTS_COL]

        total = await col.count_documents(query)
        skip = (max(page, 1) - 1) * limit

        projection = {
            "texto_completo": 0,  # Exclude large field from listing
        }

        cursor = col.find(query, projection).sort("creado_en", -1).skip(skip).limit(limit)
        items = [_serialize_doc(d) async for d in cursor]

        return {
            "items": items,
            "total": total,
            "page": page,
            "limit": limit,
            "pages": math.ceil(total / limit) if limit else 1,
        }

    # ------------------------------------------------------------------
    # Get document
    # ------------------------------------------------------------------

    @staticmethod
    async def get_document(doc_id: str) -> Optional[dict]:
        """Obtiene detalle de un documento (sin texto_completo por defecto)."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(doc_id)
        except Exception:
            return None

        doc = await db[RAGService.DOCUMENTS_COL].find_one(
            {"_id": oid, "eliminado": False}
        )
        if not doc:
            return None

        serialized = _serialize_doc(doc)
        serialized.pop("texto_completo", None)
        return serialized

    # ------------------------------------------------------------------
    # Delete document (soft)
    # ------------------------------------------------------------------

    @staticmethod
    async def delete_document(doc_id: str) -> bool:
        """Soft delete del documento y sus chunks."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(doc_id)
        except Exception:
            return False

        result = await db[RAGService.DOCUMENTS_COL].update_one(
            {"_id": oid, "eliminado": False},
            {"$set": {"eliminado": True, "actualizado_en": _now_iso()}},
        )

        if result.modified_count == 0:
            return False

        # Remove chunks from search (hard delete since they are derived data)
        await db[RAGService.CHUNKS_COL].delete_many({"document_id": doc_id})
        return True

    # ------------------------------------------------------------------
    # Search chunks
    # ------------------------------------------------------------------

    @staticmethod
    async def search_chunks(
        query: str,
        categoria: Optional[str] = None,
        limit: int = 10,
    ) -> list:
        """
        Busca chunks relevantes usando MongoDB text search.
        Retorna chunks ordenados por relevancia.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        search_filter: Dict[str, Any] = {"$text": {"$search": query}}
        if categoria:
            search_filter["categoria"] = categoria

        cursor = (
            db[RAGService.CHUNKS_COL]
            .find(search_filter, {"score": {"$meta": "textScore"}})
            .sort([("score", {"$meta": "textScore"})])
            .limit(limit)
        )

        results = []
        async for doc in cursor:
            d = _serialize_doc(doc)
            d["relevance_score"] = doc.get("score", 0)
            results.append(d)

        return results

    # ------------------------------------------------------------------
    # RAG query (search + generate)
    # ------------------------------------------------------------------

    @staticmethod
    async def query_with_context(
        pregunta: str,
        categoria: Optional[str] = None,
        max_chunks: int = 8,
        system_prompt_extra: str = "",
    ) -> dict:
        """
        Consulta RAG: busca chunks relevantes, construye contexto y
        genera respuesta con DeepSeek.
        """
        from openai import AsyncOpenAI
        from config import OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME

        # 1. Search relevant chunks
        try:
            chunks = await RAGService.search_chunks(
                query=pregunta, categoria=categoria, limit=max_chunks
            )
        except Exception:
            chunks = []

        # 2. Build context from chunks
        context_parts: list[str] = []
        sources: list[dict] = []
        seen_sources: set = set()

        for i, chunk in enumerate(chunks):
            context_parts.append(
                f"[Fragmento {i + 1} - {chunk.get('document_titulo', 'Doc')}]\n"
                f"{chunk['texto']}"
            )
            source_key = (
                chunk.get("document_id", ""),
                chunk.get("indice", 0),
            )
            if source_key not in seen_sources:
                seen_sources.add(source_key)
                texto = chunk.get("texto", "")
                sources.append({
                    "document_id": chunk.get("document_id"),
                    "document_titulo": chunk.get("document_titulo"),
                    "chunk_index": chunk.get("indice"),
                    "relevance": round(chunk.get("relevance_score", 0), 3),
                    "preview": texto[:150] + "..." if len(texto) > 150 else texto,
                })

        context_text = (
            "\n\n---\n\n".join(context_parts)
            if context_parts
            else "No se encontraron documentos relevantes en la base de conocimiento."
        )

        # 3. Build prompt
        system_prompt = (
            "Eres un asistente medico especializado del sistema Salud 360.\n"
            "Responde preguntas basandote UNICAMENTE en la informacion proporcionada "
            "en los documentos de contexto.\n"
            "Si la informacion no esta en los documentos, di claramente que no tienes "
            "esa informacion en la base de conocimiento.\n"
            "Siempre cita la fuente del documento del que extraes la informacion.\n"
            "Responde en espanol colombiano profesional.\n"
            f"{system_prompt_extra}\n\n"
            f"CONTEXTO DE DOCUMENTOS:\n{context_text}"
        )

        # 4. Query DeepSeek
        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_API_BASE)

        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": pregunta},
                ],
                temperature=0.3,
                max_tokens=2000,
            )
            answer = response.choices[0].message.content
        except Exception as e:
            answer = f"Error al consultar la IA: {str(e)}"

        return {
            "pregunta": pregunta,
            "respuesta": answer,
            "fuentes": sources,
            "total_chunks_encontrados": len(chunks),
            "categoria_filtro": categoria,
        }

    # ------------------------------------------------------------------
    # Stats
    # ------------------------------------------------------------------

    @staticmethod
    async def get_stats() -> dict:
        """Estadisticas de la base de conocimiento RAG."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        docs_col = db[RAGService.DOCUMENTS_COL]
        chunks_col = db[RAGService.CHUNKS_COL]

        total_docs = await docs_col.count_documents({"eliminado": False})
        total_chunks = await chunks_col.count_documents({})
        docs_procesados = await docs_col.count_documents(
            {"eliminado": False, "estado": "procesado"}
        )
        docs_pendientes = await docs_col.count_documents(
            {"eliminado": False, "estado": "pendiente_ocr"}
        )

        # Count by category
        pipeline = [
            {"$match": {"eliminado": False}},
            {"$group": {"_id": "$categoria", "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]
        por_categoria = {}
        async for item in docs_col.aggregate(pipeline):
            por_categoria[item["_id"] or "general"] = item["count"]

        return {
            "total_documentos": total_docs,
            "total_chunks": total_chunks,
            "documentos_procesados": docs_procesados,
            "documentos_pendientes_ocr": docs_pendientes,
            "por_categoria": por_categoria,
        }
