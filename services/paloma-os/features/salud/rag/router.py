"""
RAG - Router FastAPI para el subsistema de Retrieval-Augmented Generation.
Prefijo esperado: /rag  (montado desde el router padre de salud)
"""
from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import JSONResponse, Response
from typing import Optional

from .service import RAGService, CATEGORIAS, AGENTES_IA, _get_file_gridfs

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
    agentes: str = Form("todos"),
):
    """
    Sube un documento, extrae texto, lo divide en chunks y lo almacena
    para consultas RAG.

    - **file**: archivo (PDF, DOCX, TXT, MD, CSV, imagen)
    - **titulo**: titulo descriptivo del documento
    - **descripcion**: descripcion opcional
    - **categoria**: categoria (general, guias_clinicas, protocolos, etc.)
    - **tags**: etiquetas separadas por coma
    - **agentes**: agentes asignados separados por coma (default: todos)
    """
    try:
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="Archivo vacio")

        # Parse comma-separated tags
        tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []

        # Parse comma-separated agentes
        agentes_list = [a.strip() for a in agentes.split(",") if a.strip()] if agentes else ["todos"]

        result = await RAGService.upload_document(
            file_bytes=file_bytes,
            filename=file.filename or "unknown",
            content_type=file.content_type or "application/octet-stream",
            titulo=titulo,
            descripcion=descripcion,
            categoria=categoria,
            tags=tag_list,
            agentes=agentes_list,
        )
        return JSONResponse(content={"ok": True, "documento": result}, status_code=201)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al procesar documento: {str(exc)}")


# ---------------------------------------------------------------------------
# AI-powered analyze (auto-metadata)
# ---------------------------------------------------------------------------

@router.post("/documentos/analizar", summary="Analizar documento con IA para generar metadata")
async def analyze_document(
    file: UploadFile = File(...),
):
    """
    Sube un archivo, extrae texto y usa DeepSeek para generar
    metadata sugerida (titulo, descripcion, categoria, tags).
    El archivo se almacena temporalmente hasta confirmacion.
    """
    try:
        file_bytes = await file.read()
        if not file_bytes:
            raise HTTPException(status_code=400, detail="Archivo vacio")

        result = await RAGService.analyze_document(
            file_bytes=file_bytes,
            filename=file.filename or "unknown",
            content_type=file.content_type or "application/octet-stream",
        )
        return JSONResponse(content={"ok": True, **result}, status_code=200)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al analizar documento: {str(exc)}")


# ---------------------------------------------------------------------------
# Confirm pending document
# ---------------------------------------------------------------------------

@router.post("/documentos/confirmar", summary="Confirmar documento pendiente con metadata editada")
async def confirm_document(body: dict):
    """
    Confirma un documento previamente analizado.
    Toma el file_id del pendiente y la metadata confirmada/editada
    por el usuario, procesa el documento y lo almacena definitivamente.

    Body JSON:
    - **file_id** (str, requerido): ID del documento pendiente
    - **titulo** (str, requerido): Titulo del documento
    - **descripcion** (str, opcional): Descripcion
    - **categoria** (str, opcional): Categoria
    - **tags** (list[str], opcional): Lista de tags
    """
    file_id = body.get("file_id", "").strip()
    if not file_id:
        raise HTTPException(status_code=400, detail="file_id es requerido")

    titulo = body.get("titulo", "").strip()
    if not titulo:
        raise HTTPException(status_code=400, detail="titulo es requerido")

    descripcion = body.get("descripcion", "")
    categoria = body.get("categoria", "general")
    tags = body.get("tags", [])
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split(",") if t.strip()]
    agentes = body.get("agentes", ["todos"])
    if isinstance(agentes, str):
        agentes = [a.strip() for a in agentes.split(",") if a.strip()]

    try:
        result = await RAGService.confirm_document(
            file_id=file_id,
            titulo=titulo,
            descripcion=descripcion,
            categoria=categoria,
            tags=tags,
            agentes=agentes,
        )
        return JSONResponse(content={"ok": True, "documento": result}, status_code=201)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al confirmar documento: {str(exc)}")


# ---------------------------------------------------------------------------
# List documents
# ---------------------------------------------------------------------------

@router.get("/documentos", summary="Listar documentos de la base de conocimiento")
async def list_documents(
    categoria: Optional[str] = Query(None, description="Filtrar por categoria"),
    search: Optional[str] = Query(None, description="Busqueda por texto en titulo/descripcion"),
    agente: Optional[str] = Query(None, description="Filtrar por agente asignado"),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    try:
        result = await RAGService.list_documents(
            categoria=categoria, search=search, agente=agente, page=page, limit=limit
        )
        return JSONResponse(content={"ok": True, **result})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


# ---------------------------------------------------------------------------
# Get document (enhanced with chunks preview)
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
# Download original file from GridFS
# ---------------------------------------------------------------------------

@router.get("/documentos/{doc_id}/chunks", summary="Listar chunks de un documento")
async def list_document_chunks(
    doc_id: str,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
):
    """Lista los chunks (fragmentos de texto) de un documento."""
    try:
        from db import get_db
        db = get_db()
        if db is None:
            raise HTTPException(status_code=503, detail="No database connection")

        total = await db["salud_rag_chunks"].count_documents({"document_id": doc_id})
        skip = (page - 1) * limit
        cursor = db["salud_rag_chunks"].find({"document_id": doc_id}).sort("indice", 1).skip(skip).limit(limit)
        chunks = []
        async for c in cursor:
            c["id"] = str(c.pop("_id"))
            chunks.append(c)

        return JSONResponse(content={
            "ok": True,
            "chunks": chunks,
            "total": total,
            "page": page,
            "total_pages": max(1, (total + limit - 1) // limit),
        })
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/documentos/{doc_id}/archivo", summary="Descargar archivo original del documento")
async def download_document_file(doc_id: str):
    """Descarga el archivo original (PDF, imagen, etc.) almacenado en GridFS."""
    try:
        doc = await RAGService.get_document(doc_id)
        if not doc:
            raise HTTPException(status_code=404, detail="Documento no encontrado")

        gridfs_id = doc.get("gridfs_file_id")
        if not gridfs_id:
            raise HTTPException(status_code=404, detail="Este documento no tiene archivo original almacenado")

        file_bytes, filename, content_type = await _get_file_gridfs(gridfs_id)
        if file_bytes is None:
            raise HTTPException(status_code=404, detail="Archivo no encontrado en almacenamiento")

        return Response(
            content=file_bytes,
            media_type=content_type,
            headers={
                "Content-Disposition": f'inline; filename="{filename}"',
                "Content-Length": str(len(file_bytes)),
            },
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al descargar archivo: {str(exc)}")


# ---------------------------------------------------------------------------
# Update document metadata
# ---------------------------------------------------------------------------

@router.put("/documentos/{doc_id}", summary="Actualizar metadata de documento")
async def update_document(doc_id: str, body: dict):
    """
    Actualiza titulo, descripcion, categoria y/o tags de un documento.

    Body JSON (todos opcionales):
    - **titulo** (str)
    - **descripcion** (str)
    - **categoria** (str)
    - **tags** (list[str])
    """
    titulo = body.get("titulo")
    descripcion = body.get("descripcion")
    categoria = body.get("categoria")
    tags = body.get("tags")
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split(",") if t.strip()]
    agentes = body.get("agentes")
    if isinstance(agentes, str):
        agentes = [a.strip() for a in agentes.split(",") if a.strip()]

    try:
        result = await RAGService.update_document(
            doc_id=doc_id,
            titulo=titulo,
            descripcion=descripcion,
            categoria=categoria,
            tags=tags,
            agentes=agentes,
        )
        if not result:
            raise HTTPException(status_code=404, detail="Documento no encontrado")
        return JSONResponse(content={"ok": True, "documento": result})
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
# Reprocess document
# ---------------------------------------------------------------------------

@router.post("/documentos/{doc_id}/reprocesar", summary="Reprocesar chunks de un documento")
async def reprocess_document(doc_id: str, body: Optional[dict] = None):
    """
    Re-divide un documento en chunks con parametros opcionales nuevos.

    Body JSON (opcional):
    - **chunk_size** (int, default 1000)
    - **overlap** (int, default 200)
    """
    body = body or {}
    chunk_size = body.get("chunk_size", 1000)
    overlap = body.get("overlap", 200)

    try:
        result = await RAGService.reprocess_document(
            doc_id=doc_id,
            chunk_size=chunk_size,
            overlap=overlap,
        )
        if not result:
            raise HTTPException(status_code=404, detail="Documento no encontrado")
        return JSONResponse(content={"ok": True, "documento": result})
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al reprocesar: {str(exc)}")


# ---------------------------------------------------------------------------
# Search chunks
# ---------------------------------------------------------------------------

@router.get("/buscar", summary="Buscar fragmentos relevantes")
async def search_chunks(
    q: str = Query(..., description="Texto de busqueda"),
    categoria: Optional[str] = Query(None, description="Filtrar por categoria"),
    agente: Optional[str] = Query(None, description="Filtrar por agente"),
    limit: int = Query(10, ge=1, le=50),
):
    try:
        results = await RAGService.search_chunks(
            query=q, categoria=categoria, agente=agente, limit=limit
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
    agente = body.get("agente")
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
# Context for chat integration
# ---------------------------------------------------------------------------

@router.post("/contexto-para-chat", summary="Obtener contexto RAG para el asistente de chat")
async def get_context_for_chat(body: dict):
    """
    Busca fragmentos relevantes y devuelve contexto formateado
    listo para inyectar en un prompt de chat.

    Body JSON:
    - **mensaje** (str, requerido): Mensaje del usuario
    - **paciente_id** (str, opcional): ID del paciente para buscar datos adicionales
    - **max_chunks** (int, opcional): Maximo de fragmentos (default 10)
    """
    mensaje = body.get("mensaje", "").strip()
    if not mensaje:
        raise HTTPException(status_code=400, detail="El mensaje es requerido")

    paciente_id = body.get("paciente_id")
    agente = body.get("agente")
    max_chunks = body.get("max_chunks", 10)

    try:
        result = await RAGService.get_context_for_chat(
            mensaje=mensaje,
            paciente_id=paciente_id,
            max_chunks=max_chunks,
            agente=agente,
        )
        return JSONResponse(content={"ok": True, **result})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al obtener contexto: {str(exc)}")


# ---------------------------------------------------------------------------
# Web scraping
# ---------------------------------------------------------------------------

@router.post("/fuentes/scrape", summary="Scrape una URL y agregarla a la base de conocimiento")
async def scrape_url(body: dict):
    """
    Extrae contenido de una URL, lo limpia con IA y lo almacena como
    documento RAG.

    Body JSON:
    - **url** (str, requerido): URL a scrape
    - **titulo_override** (str, opcional): Titulo personalizado
    - **categoria** (str, opcional): Categoria (default general)
    """
    url = body.get("url", "").strip()
    if not url:
        raise HTTPException(status_code=400, detail="La URL es requerida")

    titulo_override = body.get("titulo_override")
    categoria = body.get("categoria", "general")
    agentes = body.get("agentes", ["todos"])
    if isinstance(agentes, str):
        agentes = [a.strip() for a in agentes.split(",") if a.strip()]

    try:
        result = await RAGService.scrape_url(
            url=url,
            titulo_override=titulo_override,
            categoria=categoria,
            agentes=agentes,
        )
        return JSONResponse(content={"ok": True, "documento": result}, status_code=201)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al scrape: {str(exc)}")


# ---------------------------------------------------------------------------
# External sources CRUD
# ---------------------------------------------------------------------------

@router.get("/fuentes", summary="Listar fuentes externas configuradas")
async def list_sources():
    try:
        sources = await RAGService.list_sources()
        return JSONResponse(content={"ok": True, "fuentes": sources, "total": len(sources)})
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/fuentes", summary="Agregar nueva fuente externa")
async def create_source(body: dict):
    """
    Registra una nueva fuente externa de informacion.

    Body JSON:
    - **nombre** (str, requerido): Nombre descriptivo
    - **url** (str, requerido): URL de la fuente
    - **tipo** (str, opcional): web_page | api | rss (default web_page)
    - **categoria** (str, opcional): Categoria (default general)
    - **frecuencia_sync** (str, opcional): manual | diaria | semanal | mensual
    - **notas** (str, opcional): Notas adicionales
    """
    nombre = body.get("nombre", "").strip()
    url = body.get("url", "").strip()
    if not nombre or not url:
        raise HTTPException(status_code=400, detail="nombre y url son requeridos")

    try:
        result = await RAGService.create_source(
            nombre=nombre,
            url=url,
            tipo=body.get("tipo", "web_page"),
            categoria=body.get("categoria", "general"),
            frecuencia_sync=body.get("frecuencia_sync", "manual"),
            notas=body.get("notas", ""),
        )
        return JSONResponse(content={"ok": True, "fuente": result}, status_code=201)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.delete("/fuentes/{source_id}", summary="Eliminar fuente externa")
async def delete_source(source_id: str):
    try:
        deleted = await RAGService.delete_source(source_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Fuente no encontrada")
        return JSONResponse(content={"ok": True, "mensaje": "Fuente eliminada correctamente"})
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/fuentes/{source_id}/sync", summary="Re-sincronizar fuente externa")
async def sync_source(source_id: str):
    """Vuelve a scrape la URL de la fuente y genera un nuevo documento."""
    try:
        result = await RAGService.sync_source(source_id)
        return JSONResponse(content={"ok": True, "documento": result})
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error al sincronizar: {str(exc)}")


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


@router.get("/stats", summary="Alias para estadisticas")
async def get_stats_alias():
    """Alias endpoint: the frontend calls /stats instead of /estadisticas."""
    return await get_stats()


# ---------------------------------------------------------------------------
# Agentes IA
# ---------------------------------------------------------------------------

@router.get("/agentes", summary="Listar agentes IA disponibles para asignacion de documentos")
async def list_agentes():
    """Devuelve la lista de agentes IA a los que se pueden asignar documentos."""
    return JSONResponse(content={"ok": True, "agentes": AGENTES_IA})


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------

@router.get("/categorias", summary="Listar categorias disponibles")
async def list_categories():
    return JSONResponse(content={"ok": True, "categorias": CATEGORIAS})
