"""
RAG - Router FastAPI para el subsistema de Retrieval-Augmented Generation.
Prefijo esperado: /rag  (montado desde el router padre de salud)
"""
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse
from typing import Optional

from .service import RAGService, CATEGORIAS

router = APIRouter(prefix="/rag", tags=["Salud RAG"])


# ---------------------------------------------------------------------------
# Upload
# ---------------------------------------------------------------------------

@router.post("/documentos/upload", summary="Subir documento a la base de conocimiento")
async def upload_document(
    file: UploadFile = File(...),
    titulo: str = Form(...),
    descripcion: str = Form(""),
    categoria: str = Form("general"),
    tags: str = Form(""),
):
    """
    Sube un documento, extrae texto, lo divide en chunks y lo almacena
    para consultas RAG.

    - **file**: archivo (PDF, DOCX, TXT, MD, CSV, imagen)
    - **titulo**: titulo descriptivo del documento
    - **descripcion**: descripcion opcional
    - **categoria**: categoria (general, guias_clinicas, protocolos, etc.)
    - **tags**: etiquetas separadas por coma
    """
    try:
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="Archivo vacio")

        # Parse comma-separated tags
        tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []

        result = await RAGService.upload_document(
            file_bytes=file_bytes,
            filename=file.filename or "unknown",
            content_type=file.content_type or "application/octet-stream",
            titulo=titulo,
            descripcion=descripcion,
            categoria=categoria,
            tags=tag_list,
        )
        return JSONResponse(content={"ok": True, "documento": result}, status_code=201)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al procesar documento: {str(exc)}")


# ---------------------------------------------------------------------------
# List documents
# ---------------------------------------------------------------------------

@router.get("/documentos", summary="Listar documentos de la base de conocimiento")
async def list_documents(
    categoria: Optional[str] = Query(None, description="Filtrar por categoria"),
    search: Optional[str] = Query(None, description="Busqueda por texto en titulo/descripcion"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    try:
        result = await RAGService.list_documents(
            categoria=categoria, search=search, page=page, limit=limit
        )
        return JSONResponse(content={"ok": True, **result})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Get document
# ---------------------------------------------------------------------------

@router.get("/documentos/{doc_id}", summary="Obtener detalle de documento")
async def get_document(doc_id: str):
    try:
        doc = await RAGService.get_document(doc_id)
        if not doc:
            raise HTTPException(status_code=404, detail="Documento no encontrado")
        return JSONResponse(content={"ok": True, "documento": doc})
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Delete document
# ---------------------------------------------------------------------------

@router.delete("/documentos/{doc_id}", summary="Eliminar documento")
async def delete_document(doc_id: str):
    try:
        deleted = await RAGService.delete_document(doc_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Documento no encontrado")
        return JSONResponse(content={"ok": True, "mensaje": "Documento eliminado correctamente"})
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Search chunks
# ---------------------------------------------------------------------------

@router.get("/buscar", summary="Buscar fragmentos relevantes")
async def search_chunks(
    q: str = Query(..., description="Texto de busqueda"),
    categoria: Optional[str] = Query(None, description="Filtrar por categoria"),
    limit: int = Query(10, ge=1, le=50),
):
    try:
        results = await RAGService.search_chunks(
            query=q, categoria=categoria, limit=limit
        )
        return JSONResponse(content={"ok": True, "resultados": results, "total": len(results)})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# RAG query
# ---------------------------------------------------------------------------

@router.post("/consultar", summary="Consulta RAG con respuesta generada por IA")
async def query_rag(body: dict):
    """
    Realiza una consulta RAG: busca fragmentos relevantes y genera una
    respuesta usando DeepSeek.

    Body JSON:
    - **pregunta** (str, requerido): La pregunta del usuario
    - **categoria** (str, opcional): Filtrar por categoria
    - **max_chunks** (int, opcional): Maximo de fragmentos de contexto (default 8)
    """
    pregunta = body.get("pregunta", "").strip()
    if not pregunta:
        raise HTTPException(status_code=400, detail="La pregunta es requerida")

    categoria = body.get("categoria")
    max_chunks = body.get("max_chunks", 8)

    try:
        result = await RAGService.query_with_context(
            pregunta=pregunta,
            categoria=categoria,
            max_chunks=max_chunks,
        )
        return JSONResponse(content={"ok": True, **result})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error en consulta RAG: {str(exc)}")


# ---------------------------------------------------------------------------
# Stats
# ---------------------------------------------------------------------------

@router.get("/estadisticas", summary="Estadisticas de la base de conocimiento")
async def get_stats():
    try:
        stats = await RAGService.get_stats()
        return JSONResponse(content={"ok": True, **stats})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------

@router.get("/categorias", summary="Listar categorias disponibles")
async def list_categories():
    return JSONResponse(content={"ok": True, "categorias": CATEGORIAS})
