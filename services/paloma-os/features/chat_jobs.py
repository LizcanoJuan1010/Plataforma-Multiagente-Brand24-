"""
PalomaOS - CRUD para chat_jobs (resumable chat del orquestador).

Cada job representa una ejecución del orquestador multi-agente que corre
independiente de la conexión del cliente. El cliente arranca el job vía
POST /api/chat/orchestrator/send → recibe job_id → abre SSE GET /stream?job_id=X.
Si pierde conexión, vuelve a abrir con Last-Event-ID o consulta /status.

La colección tiene un TTL de 7 días (ver db.py::ensure_indexes) para cleanup
automático. El stream en Redis tiene TTL más corto (RESUMABLE_STREAM_TTL, 30min
por default) porque los tokens crudos ya no importan una vez final_text se guarda.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from db import get_db

JobStatus = Literal["pending", "running", "done", "error", "timeout", "cancelled"]

COLLECTION = "chat_jobs"


def new_job_id() -> str:
    """UUID4 hex para job_id (32 chars, sin guiones)."""
    return uuid.uuid4().hex


async def create_job(
    *,
    user_id: str,
    prompt: str,
    history: list[dict[str, Any]] | None = None,
    file_ids: list[str] | None = None,
    filters: dict[str, Any] | None = None,
) -> str:
    """Crea un job en estado 'pending' y devuelve su job_id.
    Los filtros se guardan completos (kb_filter, roles_context, rag_categories,
    agent_divisions, generation_caps) para que el runner los use sin depender
    del state global del orquestador.
    """
    db = get_db()
    if db is None:
        # Sin Mongo, no hay persistencia. Devolvemos id igual para que el runner
        # opere en memoria (solo Redis), pero no habrá /status histórico.
        return new_job_id()

    job_id = new_job_id()
    now = datetime.now(timezone.utc)
    doc = {
        "job_id": job_id,
        "user_id": user_id,
        "status": "pending",
        "prompt": prompt,
        "history": history or [],
        "file_ids": file_ids or [],
        "filters": filters or {},
        "final_text": None,
        "error": None,
        "created_at": now,
        "updated_at": now,
        "started_at": None,
        "finished_at": None,
    }
    await db[COLLECTION].insert_one(doc)
    return job_id


async def get_job(job_id: str) -> dict | None:
    """Retorna el doc del job o None. Strip de campos pesados (history) si el
    caller no los pide — por ahora devolvemos todo; el caller decide qué exponer."""
    db = get_db()
    if db is None:
        return None
    doc = await db[COLLECTION].find_one({"job_id": job_id})
    if doc and "_id" in doc:
        doc["_id"] = str(doc["_id"])  # serializable
    return doc


async def mark_running(job_id: str) -> None:
    db = get_db()
    if db is None:
        return
    now = datetime.now(timezone.utc)
    await db[COLLECTION].update_one(
        {"job_id": job_id},
        {"$set": {"status": "running", "started_at": now, "updated_at": now}},
    )


async def mark_done(
    job_id: str,
    final_text: str,
    stats: dict[str, Any] | None = None,
) -> None:
    """Marca el job como done con final_text + stats opcionales (telemetría §4.2).

    `stats` puede incluir: latency_ms, agents_used, tools_used, tools_error_count,
    rounds, thinking, profile, final_chars. Se guardan como subdocumento `stats`
    para no contaminar el schema raíz y permitir queries agregadas posteriores.
    """
    db = get_db()
    if db is None:
        return
    now = datetime.now(timezone.utc)
    update_fields: dict[str, Any] = {
        "status": "done",
        "final_text": final_text,
        "finished_at": now,
        "updated_at": now,
    }
    if stats:
        update_fields["stats"] = stats
    await db[COLLECTION].update_one(
        {"job_id": job_id},
        {"$set": update_fields},
    )


async def mark_error(job_id: str, error: str, status: JobStatus = "error") -> None:
    db = get_db()
    if db is None:
        return
    now = datetime.now(timezone.utc)
    await db[COLLECTION].update_one(
        {"job_id": job_id},
        {
            "$set": {
                "status": status,
                "error": error[:2000],  # cap error message size
                "finished_at": now,
                "updated_at": now,
            }
        },
    )


async def list_active_jobs(user_id: str, limit: int = 10) -> list[dict]:
    """Lista jobs del usuario que aún están corriendo o recientemente terminados.
    Útil para que el frontend, al montar, pregunte si hay algo pendiente."""
    db = get_db()
    if db is None:
        return []
    cursor = db[COLLECTION].find(
        {"user_id": user_id, "status": {"$in": ["pending", "running"]}},
        {"history": 0, "filters": 0},  # excluir campos pesados
    ).sort("created_at", -1).limit(limit)
    jobs = []
    async for doc in cursor:
        doc["_id"] = str(doc["_id"])
        jobs.append(doc)
    return jobs
