"""
PalomaOS - Runner async de chat jobs (resumable streaming).

run_job(job_id) consume orchestrator.run_orchestrator_stream y hace XADD de
cada evento al stream Redis `chat:{job_id}`. Al finalizar:
  - XADD con event="done" (o "error"/"timeout"/"cancelled")
  - Mongo.chat_jobs.update con status + final_text
  - EXPIRE al stream Redis para cleanup (RESUMABLE_STREAM_TTL seg)

El runner vive como asyncio.Task lanzado por el endpoint /send; sobrevive al
desconexión del cliente porque no depende del request context.

Lee /catchup/resume desde Redis via XREAD BLOCK (consumer pattern), pero eso
lo hace el endpoint /stream, no este módulo.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any

from config import RESUMABLE_JOB_TIMEOUT, RESUMABLE_STREAM_TTL
from core.redis_client import get_redis
from features import chat_jobs

logger = logging.getLogger("paloma_os.chat_runner")

# Prefijo del stream Redis: chat:{job_id}
STREAM_PREFIX = "chat:"


def stream_key(job_id: str) -> str:
    return f"{STREAM_PREFIX}{job_id}"


async def _xadd(redis, job_id: str, event: str, data: str) -> None:
    """XADD seguro: si Redis no está disponible, log + skip (no fail el runner).
    El runner sigue generando; el cliente simplemente no verá los tokens en vivo
    pero final_text queda en Mongo."""
    if redis is None:
        return
    try:
        await redis.xadd(
            stream_key(job_id),
            {"event": event, "data": data},
            maxlen=10000,  # hard cap defensivo (≈10k eventos ~ varias respuestas)
            approximate=True,
        )
    except Exception as e:
        logger.warning(f"[chat_runner] XADD fallido (job={job_id}): {e}")


async def _expire(redis, job_id: str, ttl: int) -> None:
    if redis is None:
        return
    try:
        await redis.expire(stream_key(job_id), ttl)
    except Exception as e:
        logger.warning(f"[chat_runner] EXPIRE fallido (job={job_id}): {e}")


async def _run_with_stream(
    orchestrator,
    job_id: str,
    prompt: str,
    history: list[dict[str, Any]],
    file_context: list[dict[str, Any]],
    filters: dict[str, Any],
    thinking: bool = False,
    user_id: str = "default",
):
    """Consume el generator del orquestador y emite cada evento a Redis.
    Devuelve el final_text concatenado (tokens emitidos).

    Telemetría §4.2: agrega stats (agents_used, tools_used, latency_ms, etc.)
    sobre los eventos consumidos. Auto-persistencia §1.2: al terminar, guarda
    la conversación en `conversations` con conv_id derivado del job_id como
    red de seguridad si el frontend no logra completar su POST manual.
    """
    redis = await get_redis()
    tokens: list[str] = []

    # Telemetría server-side — recolectada de los eventos del stream.
    started_ts = time.monotonic()
    agents_used: list[str] = []          # orden de activación (puede repetir si vuelve)
    tools_used: list[dict[str, Any]] = []  # {name, ok, error?}
    tools_error_count = 0
    rounds_observed = 0
    loop_prevention_count = 0

    # Marcar running (best-effort)
    await chat_jobs.mark_running(job_id)
    await _xadd(redis, job_id, "job_started", json.dumps({"job_id": job_id}))

    try:
        async for evt in orchestrator.run_orchestrator_stream(
            user_message=prompt,
            history=history,
            file_context=file_context,
            agent_divisions=filters.get("agent_divisions"),
            kb_filter=filters.get("kb_filter"),
            roles_context=filters.get("roles_context"),
            rag_categories=filters.get("rag_categories"),
            generation_caps=filters.get("generation_caps"),
            thinking=thinking,
            # AISLAMIENTO POR USUARIO (fix 2026-05): el runner ya recibe
            # user_id como parámetro de la fila — propagarlo al orquestador
            # cierra la cadena de aislamiento para chat resumable.
            user_id=user_id,
        ):
            ev_name = evt.get("event")
            if ev_name == "token":
                tokens.append(evt["data"])
            elif ev_name == "agent_activated":
                # data trae JSON con agent_id; ignoramos parse-fail (best-effort).
                try:
                    payload = json.loads(evt["data"]) if isinstance(evt["data"], str) else {}
                    aid = payload.get("agent_id")
                    if aid and (not agents_used or agents_used[-1] != aid):
                        agents_used.append(aid)
                except Exception:
                    pass
            elif ev_name == "tool_start":
                rounds_observed += 1
            elif ev_name == "tool_result":
                try:
                    payload = json.loads(evt["data"]) if isinstance(evt["data"], str) else {}
                    tools_used.append({
                        "name": payload.get("name", "unknown"),
                        "ok": not payload.get("is_error", False),
                    })
                except Exception:
                    pass
            elif ev_name == "tool_error":
                tools_error_count += 1
            elif ev_name == "loop_prevention":
                loop_prevention_count += 1
            await _xadd(redis, job_id, ev_name, evt["data"])
    except asyncio.CancelledError:
        # El task fue cancelado (shutdown o timeout). Propagar.
        await _xadd(redis, job_id, "cancelled", "job cancelled")
        raise
    except Exception as e:
        logger.error(f"[chat_runner] Error en job {job_id}: {e}", exc_info=True)
        await _xadd(redis, job_id, "error", str(e)[:500])
        await chat_jobs.mark_error(job_id, str(e))
        await _expire(redis, job_id, RESUMABLE_STREAM_TTL)
        raise

    final_text = "".join(tokens)
    latency_ms = int((time.monotonic() - started_ts) * 1000)

    stats = {
        "latency_ms": latency_ms,
        "agents_used": agents_used,
        "tools_used": tools_used,
        "tools_count": len(tools_used),
        "tools_error_count": tools_error_count,
        "loop_prevention_count": loop_prevention_count,
        "rounds_observed": rounds_observed,
        "thinking": thinking,
        "final_chars": len(final_text),
        "kb_filter": filters.get("kb_filter") or [],
    }

    await _xadd(redis, job_id, "done", "[DONE]")
    await chat_jobs.mark_done(job_id, final_text, stats=stats)
    await _expire(redis, job_id, RESUMABLE_STREAM_TTL)

    # §1.2 Auto-persistencia: guardar conversación server-side como red de
    # seguridad. Si el frontend completa su POST manual primero (con su propio
    # conv_id), tendremos dos entradas hasta que migremos al conv_id derivado;
    # la pérdida de datos por tab cerrado / red caída queda eliminada.
    try:
        from features.conversations import save_conversation
        conv_id = f"job_{job_id[:8]}"
        await save_conversation(
            agent_id="orchestrator",
            messages=[
                {"role": "user", "content": prompt},
                {
                    "role": "assistant",
                    "content": final_text,
                    "stats": stats,
                },
            ],
            user_id=user_id,
            conv_id=conv_id,
        )
    except Exception as e:
        # No-fail: persistencia es best-effort, el job ya está done.
        logger.warning(f"[chat_runner] Auto-persist conversación falló (job={job_id}): {e}")

    return final_text


async def run_job(
    orchestrator,
    *,
    job_id: str,
    prompt: str,
    history: list[dict[str, Any]] | None = None,
    file_context: list[dict[str, Any]] | None = None,
    filters: dict[str, Any] | None = None,
    thinking: bool = False,
    user_id: str = "default",
) -> None:
    """Entry point del task async. Envuelve _run_with_stream con timeout hard.
    Nunca lanza — errores se capturan y persisten en Mongo/Redis."""
    try:
        await asyncio.wait_for(
            _run_with_stream(
                orchestrator,
                job_id=job_id,
                prompt=prompt,
                history=history or [],
                file_context=file_context or [],
                filters=filters or {},
                thinking=thinking,
                user_id=user_id,
            ),
            timeout=RESUMABLE_JOB_TIMEOUT,
        )
    except asyncio.TimeoutError:
        logger.warning(f"[chat_runner] Job {job_id} excedió timeout de {RESUMABLE_JOB_TIMEOUT}s")
        redis = await get_redis()
        await _xadd(redis, job_id, "timeout", f"job excedió {RESUMABLE_JOB_TIMEOUT}s")
        await _xadd(redis, job_id, "done", "[TIMEOUT]")
        await chat_jobs.mark_error(job_id, f"timeout tras {RESUMABLE_JOB_TIMEOUT}s", status="timeout")
        await _expire(redis, job_id, RESUMABLE_STREAM_TTL)
    except asyncio.CancelledError:
        # Ya registrado dentro; re-raise para que asyncio cleanup limpie el task.
        raise
    except Exception:
        # Ya loggeado y persistido en _run_with_stream; no re-raise para que el
        # task termine limpio (evita "Task exception was never retrieved").
        pass


async def read_stream(
    job_id: str,
    last_event_id: str = "0",
    block_ms: int = 25000,
    count: int = 100,
):
    """Async generator que lee eventos desde Redis con XREAD BLOCK.
    Usado por el endpoint GET /stream. Termina cuando ve event="done" o después
    de múltiples BLOCK sin data (caller decide reintento).

    Args:
        last_event_id: "0" para leer desde el principio (catchup), o un stream id
                       concreto (p.ej. "1700000000000-0") para resumir.
        block_ms: timeout del XREAD BLOCK. 25s es compatible con timeouts de
                  proxies típicos (nginx default 60s).
        count: tope de eventos por iteración.

    Yields:
        dict con keys id, event, data.
    """
    redis = await get_redis()
    if redis is None:
        # Sin Redis no hay resume. Emitir error y terminar.
        yield {"id": "0-0", "event": "error", "data": "Redis no disponible"}
        return

    key = stream_key(job_id)
    cursor = last_event_id or "0"

    # Iteración principal: XREAD BLOCK hasta ver "done" o stream vacío por mucho.
    empty_reads = 0
    MAX_EMPTY = 10  # ~250s de inactividad → salir (el cliente reconectará si aún hay job)

    while True:
        try:
            results = await redis.xread({key: cursor}, count=count, block=block_ms)
        except Exception as e:
            logger.warning(f"[chat_runner] XREAD error (job={job_id}): {e}")
            yield {"id": "0-0", "event": "error", "data": f"xread error: {e}"}
            return

        if not results:
            empty_reads += 1
            # Verificar en cada empty si el job ya terminó en Mongo. Esto cubre
            # el caso: runner terminó, el stream Redis venció su TTL, y el reader
            # llegó tarde. Sin este check el cliente quedaría colgado.
            doc = await chat_jobs.get_job(job_id)
            if doc:
                status = doc.get("status")
                if status in ("done", "error", "timeout", "cancelled"):
                    # Emitir un done sintético con el final_text (si lo hay) para
                    # que el cliente pueda cerrar el stream limpio.
                    final_text = doc.get("final_text") or ""
                    if status == "done" and final_text:
                        yield {"id": "0-0", "event": "token", "data": final_text}
                    elif status != "done":
                        err = doc.get("error") or status
                        yield {"id": "0-0", "event": "error", "data": str(err)}
                    yield {"id": "0-0", "event": "done", "data": "[DONE]"}
                    return
            if empty_reads >= MAX_EMPTY:
                yield {"id": "0-0", "event": "idle", "data": "no data"}
                return
            continue
        empty_reads = 0

        # results = [(key, [(id, {event, data}), ...])]
        for _key, entries in results:
            for entry_id, fields in entries:
                cursor = entry_id
                event = fields.get("event", "message")
                data = fields.get("data", "")
                yield {"id": entry_id, "event": event, "data": data}
                if event in ("done", "error", "timeout", "cancelled"):
                    return
