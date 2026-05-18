"""
RAG - Capa de servicio / logica de negocio.
Upload, chunking, busqueda por texto y consulta con contexto via DeepSeek.
"""
import base64
import json
import math
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorGridFSBucket

try:
    from db import get_db
except ImportError:
    def get_db():
        return None

from .text_extractor import extract_text
from .chunker import chunk_text


# ---------------------------------------------------------------------------
# GridFS helper — stores files without 16MB BSON limit
# ---------------------------------------------------------------------------

async def _get_gridfs() -> AsyncIOMotorGridFSBucket:
    """Get GridFS bucket for RAG file storage."""
    db = get_db()
    if db is None:
        raise RuntimeError("No database connection")
    return AsyncIOMotorGridFSBucket(db, bucket_name="rag_files")


async def _store_file_gridfs(file_bytes: bytes, filename: str, content_type: str, metadata: dict = None) -> str:
    """Store a file in GridFS. Returns the GridFS file_id as string."""
    bucket = await _get_gridfs()
    grid_in = bucket.open_upload_stream(
        filename,
        metadata={
            "content_type": content_type,
            "tamano_bytes": len(file_bytes),
            **(metadata or {}),
        },
    )
    await grid_in.write(file_bytes)
    await grid_in.close()
    return str(grid_in._id)


async def _get_file_gridfs(file_id: str) -> tuple:
    """Retrieve file from GridFS. Returns (bytes, filename, content_type)."""
    bucket = await _get_gridfs()
    try:
        oid = ObjectId(file_id)
    except Exception:
        return None, None, None

    grid_out = await bucket.open_download_stream(oid)
    data = await grid_out.read()
    filename = grid_out.filename
    content_type = (grid_out.metadata or {}).get("content_type", "application/octet-stream")
    return data, filename, content_type


async def _delete_file_gridfs(file_id: str):
    """Delete file from GridFS."""
    bucket = await _get_gridfs()
    try:
        await bucket.delete(ObjectId(file_id))
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Agentes IA disponibles (universal)
# ---------------------------------------------------------------------------

AGENTES_IA = [
    {"codigo": "todos", "nombre": "Todos los Agentes", "icono": "globe", "color": "#6366F1"},
    {"codigo": "salud_360", "nombre": "Salud 360", "icono": "heart-pulse", "color": "#EF4444"},
    {"codigo": "cerebro_central", "nombre": "Cerebro Central", "icono": "brain", "color": "#8B5CF6"},
    {"codigo": "fiscal_control", "nombre": "Control Fiscal", "icono": "landmark", "color": "#F59E0B"},
    {"codigo": "legal_agent", "nombre": "Agente Legal", "icono": "scale", "color": "#3B82F6"},
    {"codigo": "political_profiler", "nombre": "Perfil Politico", "icono": "users", "color": "#10B981"},
    {"codigo": "crisis_predictor", "nombre": "Predictor de Crisis", "icono": "radar", "color": "#EC4899"},
    {"codigo": "deep_researcher", "nombre": "Investigador", "icono": "search", "color": "#06B6D4"},
    {"codigo": "content_writer", "nombre": "Redactor de Contenido", "icono": "pen-tool", "color": "#F97316"},
    {"codigo": "social_media_radar", "nombre": "Radar Social", "icono": "radio", "color": "#14B8A6"},
    {"codigo": "whatsapp_chatbot", "nombre": "WhatsApp Bot", "icono": "message-circle", "color": "#22C55E"},
    # ---- Especialistas Juridicos (Plan v1.1 — Fase 0) ----
    {"codigo": "legal_dispatcher",             "nombre": "Mesa de Reparto Juridica",   "icono": "split",            "color": "#7C3AED"},
    {"codigo": "legal_constitucional",         "nombre": "Constitucionalista",          "icono": "landmark",         "color": "#7C3AED"},
    {"codigo": "legal_electoral",              "nombre": "Especialista Electoral",      "icono": "vote",             "color": "#7C3AED"},
    {"codigo": "legal_contratacion_estatal",   "nombre": "Contratacion Estatal",        "icono": "file-signature",   "color": "#7C3AED"},
    {"codigo": "legal_disciplinario",          "nombre": "Disciplinario",               "icono": "shield-alert",     "color": "#7C3AED"},
    {"codigo": "legal_penal",                  "nombre": "Penalista",                   "icono": "gavel",            "color": "#7C3AED"},
    {"codigo": "legal_administrativo",         "nombre": "Administrativista",           "icono": "building-2",       "color": "#7C3AED"},
    {"codigo": "legal_fiscal_control",         "nombre": "Control Fiscal Juridico",     "icono": "wallet",           "color": "#7C3AED"},
    {"codigo": "legal_jep_transicional",       "nombre": "Justicia Transicional",       "icono": "scale",            "color": "#7C3AED"},
    {"codigo": "legal_dd_humanos",             "nombre": "Derechos Humanos",            "icono": "users-round",      "color": "#7C3AED"},
    {"codigo": "legal_tributario",             "nombre": "Tributarista",                "icono": "percent",          "color": "#7C3AED"},
    {"codigo": "legal_laboral",                "nombre": "Laboralista",                 "icono": "briefcase",        "color": "#7C3AED"},
    {"codigo": "legal_ambiental",              "nombre": "Ambientalista",               "icono": "leaf",             "color": "#7C3AED"},
    {"codigo": "legal_indigena_etnico",        "nombre": "Etnico / Consulta Previa",    "icono": "globe-2",          "color": "#7C3AED"},
    {"codigo": "legal_internacional",          "nombre": "Internacionalista",           "icono": "globe",            "color": "#7C3AED"},
    {"codigo": "legal_familia",                "nombre": "Familia y Menores",           "icono": "heart-handshake",  "color": "#7C3AED"},
    {"codigo": "legal_civil",                  "nombre": "Civilista",                   "icono": "book",             "color": "#7C3AED"},
    {"codigo": "legal_comercial_societario",   "nombre": "Comercial y Sociedades",      "icono": "building",         "color": "#7C3AED"},
    {"codigo": "legal_competencia_consumidor", "nombre": "Competencia y Consumidor",    "icono": "shopping-cart",    "color": "#7C3AED"},
    {"codigo": "legal_financiero_seguros",     "nombre": "Financiero y Seguros",        "icono": "shield-check",     "color": "#7C3AED"},
    {"codigo": "legal_propiedad_intelectual",  "nombre": "PI y Datos Personales",       "icono": "key",              "color": "#7C3AED"},
    {"codigo": "legal_agrario_tierras",        "nombre": "Agrario y Tierras",           "icono": "tractor",          "color": "#7C3AED"},
    {"codigo": "legal_urbanistico",            "nombre": "Urbanistico",                 "icono": "building-2",       "color": "#7C3AED"},
    {"codigo": "legal_militar_policia",        "nombre": "Militar y Policia",           "icono": "shield",           "color": "#7C3AED"},
    {"codigo": "legal_notarial_registral",     "nombre": "Notarial y Registral",        "icono": "stamp",            "color": "#7C3AED"},
]

AGENTES_CODIGOS = [a["codigo"] for a in AGENTES_IA]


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
    {"valor": "examenes_clinicos", "etiqueta": "Examenes Clinicos"},
    {"valor": "farmacologia", "etiqueta": "Farmacologia"},
    {"valor": "epidemiologia", "etiqueta": "Epidemiologia"},
    {"valor": "salud_publica", "etiqueta": "Salud Publica"},
    # ---- Ramas del Derecho Colombiano (Plan v1.1 — Fase 0) ----
    {"valor": "constitucional",          "etiqueta": "Derecho Constitucional"},
    {"valor": "penal",                   "etiqueta": "Derecho Penal"},
    {"valor": "civil",                   "etiqueta": "Derecho Civil"},
    {"valor": "comercial",               "etiqueta": "Derecho Comercial y Societario"},
    {"valor": "administrativo",          "etiqueta": "Derecho Administrativo"},
    {"valor": "tributario",              "etiqueta": "Derecho Tributario"},
    {"valor": "laboral",                 "etiqueta": "Derecho Laboral"},
    {"valor": "electoral",               "etiqueta": "Derecho Electoral"},
    {"valor": "contratacion_estatal",    "etiqueta": "Contratacion Estatal"},
    {"valor": "disciplinario",           "etiqueta": "Derecho Disciplinario"},
    {"valor": "ambiental",               "etiqueta": "Derecho Ambiental"},
    {"valor": "indigena_etnico",         "etiqueta": "Etnico / Consulta Previa"},
    {"valor": "internacional",           "etiqueta": "Derecho Internacional"},
    {"valor": "familia_menores",         "etiqueta": "Familia y Menores"},
    {"valor": "ddhh",                    "etiqueta": "Derechos Humanos"},
    {"valor": "jep_transicional",        "etiqueta": "Justicia Transicional"},
    {"valor": "competencia_consumidor",  "etiqueta": "Competencia y Consumidor"},
    {"valor": "financiero_seguros",      "etiqueta": "Financiero y Seguros"},
    {"valor": "propiedad_intelectual",   "etiqueta": "PI y Datos Personales"},
    {"valor": "agrario_tierras",         "etiqueta": "Agrario y Tierras"},
    {"valor": "urbanistico",             "etiqueta": "Urbanistico"},
    {"valor": "militar_policia",         "etiqueta": "Militar y Policia"},
    {"valor": "notarial_registral",      "etiqueta": "Notarial y Registral"},
    {"valor": "fiscal_control_juridico", "etiqueta": "Control Fiscal Juridico"},
    {"valor": "jurisprudencia",          "etiqueta": "Jurisprudencia (sentencias)"},
    {"valor": "doctrina_juridica",       "etiqueta": "Doctrina (libros, comentarios)"},
    {"valor": "codigo_norma",            "etiqueta": "Codigo / Norma"},
]

CATEGORIAS_VALORES = [c["valor"] for c in CATEGORIAS]


# ---------------------------------------------------------------------------
# RAGService
# ---------------------------------------------------------------------------

class RAGService:
    DOCUMENTS_COL = "salud_rag_documents"
    CHUNKS_COL = "salud_rag_chunks"
    PENDING_COL = "salud_rag_pending"
    SOURCES_COL = "salud_rag_sources"

    # ------------------------------------------------------------------
    # Ensure indexes
    # ------------------------------------------------------------------

    @staticmethod
    async def ensure_indexes():
        """Create necessary indexes for all RAG collections."""
        db = get_db()
        if db is None:
            return

        # Documents collection
        docs_col = db[RAGService.DOCUMENTS_COL]
        await docs_col.create_index([("titulo", "text"), ("descripcion", "text")])
        await docs_col.create_index("categoria")
        await docs_col.create_index("creado_en")
        await docs_col.create_index("eliminado")
        await docs_col.create_index("agentes")

        # Chunks collection
        chunks_col = db[RAGService.CHUNKS_COL]
        await chunks_col.create_index([("texto", "text")])
        await chunks_col.create_index("document_id")
        await chunks_col.create_index("categoria")
        await chunks_col.create_index("agentes")

        # Pending collection
        pending_col = db[RAGService.PENDING_COL]
        await pending_col.create_index("creado_en")

        # Sources collection
        sources_col = db[RAGService.SOURCES_COL]
        await sources_col.create_index("estado")
        await sources_col.create_index("url", unique=True)
        await sources_col.create_index("categoria")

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
        agentes: Optional[List[str]] = None,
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

        # Store original file in GridFS (no 16MB limit)
        gridfs_file_id = await _store_file_gridfs(
            file_bytes, filename, content_type,
            metadata={"origen": "rag_upload"},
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
            "agentes": agentes or ["todos"],
            "gridfs_file_id": gridfs_file_id,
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
                        "agentes": agentes or ["todos"],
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
        agente: Optional[str] = None,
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
        if agente:
            query["$or"] = [
                {"agentes": agente},
                {"agentes": "todos"},
            ]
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
    # Get document (enhanced with chunks preview)
    # ------------------------------------------------------------------

    @staticmethod
    async def get_document(doc_id: str) -> Optional[dict]:
        """Obtiene detalle de un documento con preview de primeros 3 chunks."""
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

        # Fetch first 3 chunks as preview
        chunks_cursor = (
            db[RAGService.CHUNKS_COL]
            .find({"document_id": doc_id})
            .sort("indice", 1)
            .limit(3)
        )
        chunks_preview = []
        async for chunk in chunks_cursor:
            chunks_preview.append({
                "indice": chunk.get("indice", 0),
                "texto": chunk.get("texto", "")[:500],
            })

        serialized["chunks_preview"] = chunks_preview

        # Add processing metadata
        serialized["procesamiento"] = {
            "metadata_extraccion": serialized.pop("metadata_extraccion", {}),
            "total_caracteres": serialized.get("total_caracteres", 0),
            "total_chunks": serialized.get("total_chunks", 0),
            "estado": serialized.get("estado", "desconocido"),
        }

        return serialized

    # ------------------------------------------------------------------
    # Update document metadata
    # ------------------------------------------------------------------

    @staticmethod
    async def update_document(
        doc_id: str,
        titulo: Optional[str] = None,
        descripcion: Optional[str] = None,
        categoria: Optional[str] = None,
        tags: Optional[List[str]] = None,
        agentes: Optional[List[str]] = None,
    ) -> Optional[dict]:
        """Actualiza metadata de un documento existente."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(doc_id)
        except Exception:
            return None

        update_fields: Dict[str, Any] = {"actualizado_en": _now_iso()}
        if titulo is not None:
            update_fields["titulo"] = titulo
        if descripcion is not None:
            update_fields["descripcion"] = descripcion
        if categoria is not None:
            if categoria not in CATEGORIAS_VALORES:
                categoria = "general"
            update_fields["categoria"] = categoria
        if tags is not None:
            update_fields["tags"] = tags
        if agentes is not None:
            update_fields["agentes"] = agentes

        result = await db[RAGService.DOCUMENTS_COL].update_one(
            {"_id": oid, "eliminado": False},
            {"$set": update_fields},
        )

        if result.modified_count == 0:
            # Check if document exists at all
            existing = await db[RAGService.DOCUMENTS_COL].find_one({"_id": oid, "eliminado": False})
            if not existing:
                return None

        # Also update chunks if titulo, categoria or agentes changed
        chunk_updates: Dict[str, Any] = {}
        if titulo is not None:
            chunk_updates["document_titulo"] = titulo
        if categoria is not None:
            chunk_updates["categoria"] = categoria
        if tags is not None:
            chunk_updates["tags"] = tags
        if agentes is not None:
            chunk_updates["agentes"] = agentes

        if chunk_updates:
            await db[RAGService.CHUNKS_COL].update_many(
                {"document_id": doc_id},
                {"$set": chunk_updates},
            )

        return await RAGService.get_document(doc_id)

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
    # Reprocess document
    # ------------------------------------------------------------------

    @staticmethod
    async def reprocess_document(
        doc_id: str,
        chunk_size: int = 1000,
        overlap: int = 200,
    ) -> Optional[dict]:
        """Re-chunk a document with new chunking parameters."""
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

        texto_completo = doc.get("texto_completo", "")
        if not texto_completo.strip():
            return _serialize_doc(doc)

        # Delete old chunks
        await db[RAGService.CHUNKS_COL].delete_many({"document_id": doc_id})

        # Re-chunk
        titulo = doc.get("titulo", "")
        categoria = doc.get("categoria", "general")
        tags = doc.get("tags", [])
        agentes = doc.get("agentes", ["todos"])
        now = _now_iso()

        chunks = chunk_text(
            texto_completo,
            chunk_size=chunk_size,
            overlap=overlap,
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
                    "tags": tags,
                    "agentes": agentes,
                    "texto": chunk["text"],
                    "indice": chunk["index"],
                    "start_char": chunk["start_char"],
                    "creado_en": now,
                })
            await db[RAGService.CHUNKS_COL].insert_many(chunk_docs)

        # Update document
        await db[RAGService.DOCUMENTS_COL].update_one(
            {"_id": oid},
            {"$set": {
                "total_chunks": len(chunks),
                "estado": "procesado",
                "actualizado_en": now,
            }},
        )

        result = await RAGService.get_document(doc_id)
        return result

    # ------------------------------------------------------------------
    # Search chunks
    # ------------------------------------------------------------------

    @staticmethod
    async def search_chunks(
        query: str,
        categoria: Optional[str] = None,
        agente: Optional[str] = None,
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
        if agente:
            search_filter["$or"] = [
                {"agentes": agente},
                {"agentes": "todos"},
            ]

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
    # AI-powered auto-metadata analysis
    # ------------------------------------------------------------------

    @staticmethod
    async def analyze_document(
        file_bytes: bytes,
        filename: str,
        content_type: str,
        agentes: Optional[List[str]] = None,
    ) -> dict:
        """
        Analiza un documento subido y genera metadata sugerida via DeepSeek.
        Almacena el archivo temporalmente en salud_rag_pending.
        """
        from openai import AsyncOpenAI
        from config import OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME

        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Extract text
        texto_completo, metadata_extraccion = await extract_text(
            file_bytes, filename, content_type
        )

        if not texto_completo.strip():
            raise ValueError("No se pudo extraer texto del documento")

        # Send first 3000 chars to DeepSeek for metadata generation
        text_preview = texto_completo[:3000]

        prompt = (
            "Analiza este documento medico/de salud y genera metadata estructurada:\n"
            "- titulo: titulo descriptivo del contenido\n"
            "- descripcion: resumen de 2-3 frases\n"
            "- categoria: una de [general, guias_clinicas, protocolos, medicamentos, "
            "nutricion, legislacion, investigacion, formatos, examenes_clinicos, "
            "farmacologia, epidemiologia, salud_publica]\n"
            "- tags: lista de 5-10 palabras clave relevantes\n"
            "Responde SOLO en JSON.\n\n"
            f"TEXTO DEL DOCUMENTO:\n{text_preview}"
        )

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_API_BASE)

        suggested = {
            "titulo": filename,
            "descripcion": "",
            "categoria": "general",
            "tags": [],
        }

        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": "Eres un asistente que analiza documentos medicos y genera metadata estructurada. Responde UNICAMENTE con JSON valido, sin texto adicional."},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.2,
                max_tokens=1000,
            )
            raw = response.choices[0].message.content.strip()
            # Try to extract JSON from response (handle markdown code blocks)
            json_match = re.search(r'\{[\s\S]*\}', raw)
            if json_match:
                parsed = json.loads(json_match.group())
                suggested["titulo"] = parsed.get("titulo", filename)
                suggested["descripcion"] = parsed.get("descripcion", "")
                cat = parsed.get("categoria", "general")
                suggested["categoria"] = cat if cat in CATEGORIAS_VALORES else "general"
                raw_tags = parsed.get("tags", [])
                if isinstance(raw_tags, str):
                    suggested["tags"] = [t.strip() for t in raw_tags.split(",") if t.strip()]
                elif isinstance(raw_tags, list):
                    suggested["tags"] = [str(t).strip() for t in raw_tags if str(t).strip()]
                else:
                    suggested["tags"] = []
        except Exception:
            # If AI fails, use defaults - user can still edit
            pass

        # Store file in GridFS (no 16MB limit) and text in pending
        gridfs_id = await _store_file_gridfs(
            file_bytes, filename, content_type,
            metadata={"origen": "rag_upload"},
        )

        now = _now_iso()
        pending_doc = {
            "nombre_archivo": filename,
            "mime_type": content_type,
            "tamano_bytes": len(file_bytes),
            "gridfs_file_id": gridfs_id,
            "texto_extraido": texto_completo,
            "metadata_extraccion": metadata_extraccion,
            "suggested_titulo": suggested["titulo"],
            "suggested_descripcion": suggested["descripcion"],
            "suggested_categoria": suggested["categoria"],
            "suggested_tags": suggested["tags"],
            "creado_en": now,
        }

        result = await db[RAGService.PENDING_COL].insert_one(pending_doc)
        file_id = str(result.inserted_id)

        return {
            "file_id": file_id,
            "texto_preview": text_preview[:500],
            "total_chars": len(texto_completo),
            "suggested_titulo": suggested["titulo"],
            "suggested_descripcion": suggested["descripcion"],
            "suggested_categoria": suggested["categoria"],
            "suggested_tags": suggested["tags"],
        }

    # ------------------------------------------------------------------
    # Confirm pending document
    # ------------------------------------------------------------------

    @staticmethod
    async def confirm_document(
        file_id: str,
        titulo: str,
        descripcion: str = "",
        categoria: str = "general",
        tags: Optional[List[str]] = None,
        agentes: Optional[List[str]] = None,
    ) -> dict:
        """
        Confirma un documento pendiente: lo procesa (chunk) y almacena
        definitivamente. Elimina el registro pendiente.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(file_id)
        except Exception:
            raise ValueError("file_id invalido")

        pending = await db[RAGService.PENDING_COL].find_one({"_id": oid})
        if not pending:
            raise ValueError("Documento pendiente no encontrado. Puede haber expirado.")

        # Use the pre-extracted text (no need to re-process the file)
        texto_completo = pending.get("texto_extraido", "")
        if not texto_completo.strip():
            raise ValueError("No hay texto extraido en el documento pendiente")

        filename = pending.get("nombre_archivo", "unknown")
        agentes_final = agentes or ["todos"]
        gridfs_file_id = pending.get("gridfs_file_id")  # original file in GridFS

        now = _now_iso()

        # Create the document record
        doc = {
            "titulo": titulo,
            "descripcion": descripcion,
            "nombre_archivo": filename,
            "mime_type": pending.get("mime_type", "application/octet-stream"),
            "tamano_bytes": pending.get("tamano_bytes", 0),
            "categoria": categoria if categoria in CATEGORIAS_VALORES else "general",
            "tags": tags or [],
            "agentes": agentes_final,
            "gridfs_file_id": gridfs_file_id,  # reference to original file in GridFS
            "texto_completo": texto_completo,
            "metadata_extraccion": pending.get("metadata_extraccion", {}),
            "total_chunks": 0,
            "total_caracteres": len(texto_completo),
            "estado": "procesado",
            "subido_por": "sistema",
            "creado_en": now,
            "actualizado_en": now,
            "eliminado": False,
        }

        insert_result = await db[RAGService.DOCUMENTS_COL].insert_one(doc)
        doc_id = str(insert_result.inserted_id)

        # Chunk the text
        chunks = chunk_text(
            texto_completo,
            chunk_size=800,
            overlap=150,
            document_id=doc_id,
            document_title=titulo,
        )

        if chunks:
            chunk_docs = []
            for ch in chunks:
                chunk_docs.append({
                    "document_id": doc_id,
                    "document_titulo": titulo,
                    "categoria": doc["categoria"],
                    "tags": doc["tags"],
                    "agentes": agentes_final,
                    "texto": ch["text"],
                    "indice": ch["index"],
                    "start_char": ch["start_char"],
                    "creado_en": now,
                })
            await db[RAGService.CHUNKS_COL].insert_many(chunk_docs)
            await db[RAGService.DOCUMENTS_COL].update_one(
                {"_id": insert_result.inserted_id},
                {"$set": {"total_chunks": len(chunks)}},
            )
            doc["total_chunks"] = len(chunks)

        # Delete from pending
        await db[RAGService.PENDING_COL].delete_one({"_id": oid})

        # Serialize for JSON response
        doc.pop("_id", None)
        doc.pop("texto_completo", None)  # Don't send full text in response
        doc["id"] = doc_id
        # Ensure all ObjectId fields are strings
        if doc.get("gridfs_file_id") and not isinstance(doc["gridfs_file_id"], str):
            doc["gridfs_file_id"] = str(doc["gridfs_file_id"])
        return doc

    # ------------------------------------------------------------------
    # Web scraping
    # ------------------------------------------------------------------

    @staticmethod
    async def scrape_url(
        url: str,
        titulo_override: Optional[str] = None,
        categoria: str = "general",
        agentes: Optional[List[str]] = None,
    ) -> dict:
        """
        Scrape a URL, extract and clean text, summarize with DeepSeek,
        and store as a RAG document.
        """
        import httpx
        from openai import AsyncOpenAI
        from config import OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME

        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Fetch URL
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            try:
                resp = await client.get(url, headers={
                    "User-Agent": "PalomaOS-RAG/1.0 (Salud360 Knowledge Base)"
                })
                resp.raise_for_status()
            except httpx.HTTPStatusError as e:
                raise ValueError(f"Error al acceder a la URL: HTTP {e.response.status_code}")
            except Exception as e:
                raise ValueError(f"Error al acceder a la URL: {str(e)}")

        html = resp.text

        # Strip HTML tags with regex (no BeautifulSoup dependency)
        # Remove script and style blocks first
        clean = re.sub(r'<script[^>]*>[\s\S]*?</script>', '', html, flags=re.IGNORECASE)
        clean = re.sub(r'<style[^>]*>[\s\S]*?</style>', '', clean, flags=re.IGNORECASE)
        clean = re.sub(r'<nav[^>]*>[\s\S]*?</nav>', '', clean, flags=re.IGNORECASE)
        clean = re.sub(r'<footer[^>]*>[\s\S]*?</footer>', '', clean, flags=re.IGNORECASE)
        clean = re.sub(r'<header[^>]*>[\s\S]*?</header>', '', clean, flags=re.IGNORECASE)
        # Replace block elements with newlines
        clean = re.sub(r'<(?:br|p|div|h[1-6]|li|tr)[^>]*/?>', '\n', clean, flags=re.IGNORECASE)
        # Strip remaining tags
        clean = re.sub(r'<[^>]+>', '', clean)
        # Decode HTML entities
        clean = re.sub(r'&nbsp;', ' ', clean)
        clean = re.sub(r'&amp;', '&', clean)
        clean = re.sub(r'&lt;', '<', clean)
        clean = re.sub(r'&gt;', '>', clean)
        clean = re.sub(r'&quot;', '"', clean)
        clean = re.sub(r'&#\d+;', '', clean)
        # Collapse whitespace
        clean = re.sub(r'\n\s*\n', '\n\n', clean)
        clean = re.sub(r'[ \t]+', ' ', clean)
        clean = clean.strip()

        if not clean or len(clean) < 50:
            raise ValueError("No se pudo extraer contenido util de la URL")

        # Use DeepSeek to clean up and get metadata
        text_for_ai = clean[:4000]
        ai_client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_API_BASE)

        titulo = titulo_override or url
        descripcion = ""
        tags: List[str] = []

        try:
            prompt = (
                "Analiza este contenido web medico/de salud y genera:\n"
                "1. Un titulo descriptivo\n"
                "2. Un resumen de 2-3 frases\n"
                "3. 5-10 tags relevantes\n"
                "4. El texto principal limpio (sin menus, publicidad, etc.)\n"
                "Responde en JSON con campos: titulo, descripcion, tags, texto_limpio\n\n"
                f"URL: {url}\n\nCONTENIDO:\n{text_for_ai}"
            )

            response = await ai_client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": "Eres un asistente que procesa contenido web medico. Responde UNICAMENTE con JSON valido."},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.2,
                max_tokens=2000,
            )
            raw = response.choices[0].message.content.strip()
            json_match = re.search(r'\{[\s\S]*\}', raw)
            if json_match:
                parsed = json.loads(json_match.group())
                if not titulo_override:
                    titulo = parsed.get("titulo", url)
                descripcion = parsed.get("descripcion", "")
                tags = parsed.get("tags", [])
                cleaned_text = parsed.get("texto_limpio", clean)
                if cleaned_text and len(cleaned_text) > 100:
                    clean = cleaned_text
        except Exception:
            pass

        if categoria not in CATEGORIAS_VALORES:
            categoria = "general"

        # Store as a RAG document
        file_bytes = clean.encode("utf-8")
        result = await RAGService.upload_document(
            file_bytes=file_bytes,
            filename=f"web_{url[:80].replace('/', '_').replace(':', '')}.txt",
            content_type="text/plain",
            titulo=titulo,
            descripcion=descripcion,
            categoria=categoria,
            tags=tags,
            agentes=agentes,
            subido_por="scraper",
        )

        # Add source URL to the document
        doc_id = result.get("id")
        if doc_id:
            await db[RAGService.DOCUMENTS_COL].update_one(
                {"_id": ObjectId(doc_id)},
                {"$set": {"fuente_url": url, "tipo_fuente": "web_scrape"}},
            )
            result["fuente_url"] = url

        return result

    # ------------------------------------------------------------------
    # External sources CRUD
    # ------------------------------------------------------------------

    @staticmethod
    async def list_sources() -> list:
        """List all configured external sources."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        cursor = db[RAGService.SOURCES_COL].find().sort("creado_en", -1)
        return [_serialize_doc(d) async for d in cursor]

    @staticmethod
    async def create_source(
        nombre: str,
        url: str,
        tipo: str = "web_page",
        categoria: str = "general",
        frecuencia_sync: str = "manual",
        notas: str = "",
    ) -> dict:
        """Add a new external source URL."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        if categoria not in CATEGORIAS_VALORES:
            categoria = "general"

        if tipo not in ("web_page", "api", "rss"):
            tipo = "web_page"

        if frecuencia_sync not in ("manual", "diaria", "semanal", "mensual"):
            frecuencia_sync = "manual"

        now = _now_iso()
        source_doc = {
            "nombre": nombre,
            "url": url,
            "tipo": tipo,
            "categoria": categoria,
            "frecuencia_sync": frecuencia_sync,
            "ultima_sincronizacion": None,
            "estado": "activa",
            "documentos_generados": 0,
            "notas": notas,
            "creado_en": now,
        }

        try:
            result = await db[RAGService.SOURCES_COL].insert_one(source_doc)
        except Exception as e:
            if "duplicate key" in str(e).lower() or "E11000" in str(e):
                raise ValueError("Ya existe una fuente con esa URL")
            raise

        source_doc["_id"] = result.inserted_id
        return _serialize_doc(source_doc)

    @staticmethod
    async def delete_source(source_id: str) -> bool:
        """Remove an external source."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(source_id)
        except Exception:
            return False

        result = await db[RAGService.SOURCES_COL].delete_one({"_id": oid})
        return result.deleted_count > 0

    @staticmethod
    async def sync_source(source_id: str) -> dict:
        """Re-sync an external source by scraping it again."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        try:
            oid = ObjectId(source_id)
        except Exception:
            raise ValueError("source_id invalido")

        source = await db[RAGService.SOURCES_COL].find_one({"_id": oid})
        if not source:
            raise ValueError("Fuente no encontrada")

        url = source["url"]
        categoria = source.get("categoria", "general")
        nombre = source.get("nombre", url)

        # Scrape
        result = await RAGService.scrape_url(
            url=url,
            titulo_override=nombre,
            categoria=categoria,
        )

        # Update source metadata
        now = _now_iso()
        await db[RAGService.SOURCES_COL].update_one(
            {"_id": oid},
            {"$set": {
                "ultima_sincronizacion": now,
                "estado": "activa",
            }, "$inc": {
                "documentos_generados": 1,
            }},
        )

        return result

    # ------------------------------------------------------------------
    # Context for chat integration
    # ------------------------------------------------------------------

    @staticmethod
    async def get_context_for_chat(
        mensaje: str,
        paciente_id: Optional[str] = None,
        max_chunks: int = 10,
        agente: Optional[str] = None,
    ) -> dict:
        """
        Get relevant RAG context for a chat message.
        Returns formatted context string ready to inject into a prompt.
        """
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        # Search RAG chunks
        try:
            chunks = await RAGService.search_chunks(
                query=mensaje, agente=agente, limit=max_chunks
            )
        except Exception:
            chunks = []

        context_parts: list[str] = []
        sources: list[dict] = []

        for i, chunk in enumerate(chunks):
            context_parts.append(
                f"[{i + 1}. {chunk.get('document_titulo', 'Documento')}]\n"
                f"{chunk['texto']}"
            )
            sources.append({
                "document_id": chunk.get("document_id"),
                "document_titulo": chunk.get("document_titulo"),
                "chunk_index": chunk.get("indice"),
                "relevance": round(chunk.get("relevance_score", 0), 3),
            })

        # If paciente_id provided, also search patient-related data
        patient_context = ""
        if paciente_id:
            try:
                # Search for patient exam results
                exams_col = db.get_collection("salud_examenes")
                exam_cursor = exams_col.find(
                    {"paciente_id": paciente_id}
                ).sort("fecha", -1).limit(5)

                exam_parts: list[str] = []
                async for exam in exam_cursor:
                    exam_parts.append(
                        f"- Examen: {exam.get('tipo', 'N/A')} | "
                        f"Fecha: {exam.get('fecha', 'N/A')} | "
                        f"Resultado: {exam.get('resultado', 'N/A')}"
                    )

                if exam_parts:
                    patient_context = (
                        "\n\n[DATOS DEL PACIENTE - Examenes recientes]\n"
                        + "\n".join(exam_parts)
                    )
            except Exception:
                # Collection may not exist; ignore
                pass

        # Build final context string
        if context_parts:
            contexto = (
                "INFORMACION DE LA BASE DE CONOCIMIENTO:\n\n"
                + "\n\n---\n\n".join(context_parts)
            )
        else:
            contexto = ""

        if patient_context:
            contexto += patient_context

        return {
            "contexto": contexto,
            "fuentes": sources,
            "total_fragmentos": len(chunks),
            "tiene_datos_paciente": bool(patient_context),
        }

    # ------------------------------------------------------------------
    # Stats (enhanced)
    # ------------------------------------------------------------------

    @staticmethod
    async def get_stats() -> dict:
        """Estadisticas mejoradas de la base de conocimiento RAG."""
        db = get_db()
        if db is None:
            raise RuntimeError("No database connection")

        docs_col = db[RAGService.DOCUMENTS_COL]
        chunks_col = db[RAGService.CHUNKS_COL]
        sources_col = db[RAGService.SOURCES_COL]

        total_docs = await docs_col.count_documents({"eliminado": False})
        total_chunks = await chunks_col.count_documents({})
        docs_procesados = await docs_col.count_documents(
            {"eliminado": False, "estado": "procesado"}
        )
        docs_pendientes = await docs_col.count_documents(
            {"eliminado": False, "estado": {"$ne": "procesado"}}
        )

        # Total characters
        pipeline_chars = [
            {"$match": {"eliminado": False}},
            {"$group": {"_id": None, "total": {"$sum": "$total_caracteres"}}},
        ]
        total_caracteres = 0
        async for item in docs_col.aggregate(pipeline_chars):
            total_caracteres = item.get("total", 0)

        # Count by category
        pipeline = [
            {"$match": {"eliminado": False}},
            {"$group": {"_id": "$categoria", "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]
        por_categoria = {}
        async for item in docs_col.aggregate(pipeline):
            por_categoria[item["_id"] or "general"] = item["count"]

        # By status
        por_estado = {
            "procesado": docs_procesados,
            "pendiente": docs_pendientes,
        }

        # Count by agent
        pipeline_agentes = [
            {"$match": {"eliminado": False}},
            {"$unwind": "$agentes"},
            {"$group": {"_id": "$agentes", "count": {"$sum": 1}}},
            {"$sort": {"count": -1}},
        ]
        por_agente = {}
        async for item in docs_col.aggregate(pipeline_agentes):
            por_agente[item["_id"] or "todos"] = item["count"]

        # Recent documents (last 5)
        recent_cursor = (
            docs_col.find(
                {"eliminado": False},
                {"texto_completo": 0},
            )
            .sort("creado_en", -1)
            .limit(5)
        )
        documentos_recientes = [_serialize_doc(d) async for d in recent_cursor]

        # External sources count
        fuentes_externas = await sources_col.count_documents({})

        return {
            "total_documentos": total_docs,
            "total_chunks": total_chunks,
            "total_caracteres": total_caracteres,
            "por_categoria": por_categoria,
            "por_estado": por_estado,
            "por_agente": por_agente,
            "documentos_recientes": documentos_recientes,
            "fuentes_externas": fuentes_externas,
            "ultima_actualizacion": _now_iso(),
        }
