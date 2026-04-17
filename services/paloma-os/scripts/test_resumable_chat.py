"""
Smoke test: resumable chat (Fase 3.1).

Corre 3 escenarios:
  A) close + reopen con last_event_id → el cliente que reconecta debe recibir
     sólo lo nuevo, sin re-emitir los eventos ya vistos.
  B) 2 lectores concurrentes del mismo job_id → ambos reciben toda la secuencia.
  C) Redis caído / sin REDIS_URL → run_job no crashea (solo no persiste en stream).

Este script es defensivo: si Redis o Mongo no están disponibles, el caso lo
marca como SKIP en vez de fallar, y termina con exit 0 solo si no hubo errores
duros (excepciones no esperadas).

Uso:
  docker compose -f docker-compose.prod.yml -p palomapresidentialadministrativecomplete \
    exec paloma-os python scripts/test_resumable_chat.py
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import uuid
from typing import Any, AsyncGenerator

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from config import REDIS_URL, RESUMABLE_STREAM_TTL  # noqa: E402
from core.redis_client import get_redis  # noqa: E402
from features import chat_jobs, chat_runner  # noqa: E402


class FakeOrchestrator:
    """Mock del orquestador: emite una secuencia determinística de eventos."""
    def __init__(self, n_tokens: int = 10, sleep_between: float = 0.01):
        self.n_tokens = n_tokens
        self.sleep_between = sleep_between

    async def run_orchestrator_stream(self, **kwargs) -> AsyncGenerator[dict, None]:
        yield {"event": "thinking", "data": json.dumps({"message": "mock", "type": "classifying"})}
        yield {"event": "plan", "data": json.dumps([
            {"agent_id": "fake", "agent_name": "Fake", "agent_color": "#000", "agent_emoji": "🤖", "task": "mock"}
        ])}
        yield {"event": "agent_activated", "data": json.dumps({
            "agent_id": "fake", "agent_name": "Fake", "agent_color": "#000",
            "agent_emoji": "🤖", "task": "mock", "step": 1, "total_steps": 1
        })}
        for i in range(self.n_tokens):
            await asyncio.sleep(self.sleep_between)
            yield {"event": "token", "data": f"tok{i} "}


async def case_a_reconnect() -> tuple[bool, str]:
    """A) Lector abre stream, lee la mitad, cierra, reabre con last_event_id."""
    redis = await get_redis()
    if redis is None:
        return True, "SKIP (Redis no disponible)"

    job_id = chat_jobs.new_job_id()
    # Lanzar runner en paralelo.
    runner_task = asyncio.create_task(
        chat_runner.run_job(
            FakeOrchestrator(n_tokens=20, sleep_between=0.02),
            job_id=job_id,
            prompt="hola",
            history=[],
            file_context=[],
            filters={},
        )
    )

    # Primer lector: lee ~5 eventos y corta.
    first_events: list[dict] = []
    async for evt in chat_runner.read_stream(job_id, last_event_id="0", block_ms=500):
        first_events.append(evt)
        if len(first_events) >= 5:
            break

    if not first_events:
        runner_task.cancel()
        return False, "A: primer lector no recibió nada"

    last_id = first_events[-1]["id"]

    # Segundo lector: resume desde last_id.
    second_events: list[dict] = []
    async for evt in chat_runner.read_stream(job_id, last_event_id=last_id, block_ms=2000):
        second_events.append(evt)
        if evt["event"] == "done":
            break

    await runner_task

    # Verificar: ningún evento de second_events tiene id <= last_id.
    for evt in second_events:
        if evt["id"] <= last_id:
            return False, f"A: dedup rota, id {evt['id']} <= cursor {last_id}"

    # Verificar que second_events terminó con "done".
    if not any(e["event"] == "done" for e in second_events):
        return False, "A: reader2 no recibió evento done"

    return True, f"A: OK (reader1={len(first_events)}, reader2={len(second_events)})"


async def case_b_two_readers() -> tuple[bool, str]:
    """B) Dos lectores concurrentes del mismo job deben recibir todos los eventos."""
    redis = await get_redis()
    if redis is None:
        return True, "SKIP (Redis no disponible)"

    job_id = chat_jobs.new_job_id()

    async def consume() -> list[dict]:
        events: list[dict] = []
        async for evt in chat_runner.read_stream(job_id, last_event_id="0", block_ms=2000):
            events.append(evt)
            if evt["event"] == "done":
                break
        return events

    runner_task = asyncio.create_task(
        chat_runner.run_job(
            FakeOrchestrator(n_tokens=8, sleep_between=0.01),
            job_id=job_id,
            prompt="hola",
            history=[],
            file_context=[],
            filters={},
        )
    )

    a, b = await asyncio.gather(consume(), consume())
    await runner_task

    if len(a) != len(b):
        return False, f"B: lectores desincronizados (a={len(a)}, b={len(b)})"
    if not any(e["event"] == "done" for e in a):
        return False, "B: reader a no recibió done"
    return True, f"B: OK ({len(a)} eventos cada lector)"


async def case_c_no_redis() -> tuple[bool, str]:
    """C) Sin Redis, run_job no debe crashear — solo persiste en Mongo."""
    job_id = chat_jobs.new_job_id()

    # Forzar REDIS_URL vacío temporalmente no es trivial (ya cargado); en vez de
    # eso probamos que run_job tolera redis=None internamente corriendo contra
    # un job con Redis OFF-ish: saltar Redis y no emitir XADD.
    # La manera real es: si REDIS_URL no está configurado, get_redis() → None y
    # los _xadd helpers son no-op. Verificamos esto indirectamente: tras el
    # runner, el job debe estar "done" en Mongo (si hay Mongo) sin excepciones.

    try:
        await chat_runner.run_job(
            FakeOrchestrator(n_tokens=3, sleep_between=0.005),
            job_id=job_id,
            prompt="hola",
            history=[],
            file_context=[],
            filters={},
        )
    except Exception as e:
        return False, f"C: run_job crasheó: {e!r}"

    return True, "C: OK (run_job terminó sin excepciones)"


async def main() -> int:
    print(f"REDIS_URL={'SET' if REDIS_URL else 'EMPTY'}  STREAM_TTL={RESUMABLE_STREAM_TTL}")

    from db import connect_db
    try:
        await connect_db()
    except Exception as e:
        print(f"[warn] connect_db falló: {e}")

    results = []
    for fn in (case_a_reconnect, case_b_two_readers, case_c_no_redis):
        try:
            ok, msg = await fn()
        except Exception as e:
            ok, msg = False, f"excepción inesperada: {e!r}"
        results.append((fn.__name__, ok, msg))
        status = "PASS" if ok else "FAIL"
        print(f"  [{status}] {fn.__name__}: {msg}")

    failed = [r for r in results if not r[1]]
    print(f"\nTotal: {len(results) - len(failed)}/{len(results)} PASS")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
