"""
PalomaOS — Cliente para datos abiertos del Presupuesto General de la Nación (PGN).

Consume datasets Socrata (datos.gov.co) sin saturar el cliente SECOP existente:
  - xjxk-qhsc  → Ejecución PGN (snapshot del PGN vigente, 11 columnas, ~554 filas)
  - skc9-met7  → Compromisos SECOP II (cruce SECOP↔presupuesto, con timestamp)

Reusa _query_socrata del secop_client.py (single source of truth para auth/retry).
Polling diario via workers/budget_monitor.py — 1-2 req/día agregadas al sistema.
"""
from __future__ import annotations

import logging
from typing import Any

from clients.secop_client import _query_socrata


logger = logging.getLogger("paloma.budget_client")


PGN_DATASET = "xjxk-qhsc"
SECOP2_COMMITMENTS_DATASET = "skc9-met7"


async def fetch_pgn_snapshot(limit: int = 5000) -> list[dict[str, Any]]:
    """Obtiene snapshot completo del PGN vigente.
    El dataset xjxk-qhsc no tiene timestamp; cada call devuelve el estado actual.
    El worker debe agregarle observed_date al persistir.
    """
    return await _query_socrata(PGN_DATASET, {"$limit": limit})


async def fetch_pgn_by_sector(sector_codigo: str, limit: int = 1000) -> list[dict[str, Any]]:
    return await _query_socrata(PGN_DATASET, {
        "$where": f"codigo_del_sector='{sector_codigo}'",
        "$limit": limit,
    })


async def fetch_secop_commitments_recent(hours: int = 96, limit: int = 1000) -> list[dict[str, Any]]:
    """Compromisos presupuestales SECOP II cruzados con PGN."""
    from datetime import datetime, timedelta, timezone
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%S")
    return await _query_socrata(SECOP2_COMMITMENTS_DATASET, {
        "$where": f"fecha_de_creaci_n > '{cutoff}'",
        "$order": "fecha_de_creaci_n DESC",
        "$limit": limit,
    })
