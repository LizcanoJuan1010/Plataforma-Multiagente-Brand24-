"""
PalomaOS — Worker dian_sync_daily.

Sincronización diaria de fuentes oficiales de control fiscal:
  1. Catálogo PSE (Proveedores Tecnológicos DIAN)
  2. Inhabilitados Procuraduría (SIRI)
  3. Responsables fiscales Contraloría (boletín / SIRECI)

Cada fuente alimenta una colección Mongo (`dian_pse`, `dian_sanctions`)
con índice por NIT/cédula → consultable en tiempo real por las tools
`dian_check_sanctions` y `fiscal_cross_reference`.

Diseño:
  - Función pública por fuente: `sync_pse_catalog()`, `sync_procuraduria()`,
    `sync_contraloria()`. Cada una es idempotente (upsert por clave natural).
  - Entry point `run_dian_sync()` orquesta las tres en paralelo con
    `asyncio.gather`. Si una falla, las otras siguen.
  - Persiste stats `dian_sync_state` (último run OK por fuente, conteos).
  - El parser específico de cada fuente vive en una función `_parse_*`
    aislada para que sea reemplazable cuando cambie el markup oficial.

Frecuencia: 24h (scheduler).
"""
from __future__ import annotations

import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import Any

import httpx

from config import (
    PROCURADURIA_INHABILITADOS_URL,
    CONTRALORIA_BOLETIN_URL,
    DIAN_HTTP_TIMEOUT,
)
from db import get_db

logger = logging.getLogger("paloma.dian_sync_daily")


PSE_CATALOG_URL = (
    "https://factura-electronica.dian.gov.co/catalogo-participantes-11.html"
)


async def run_dian_sync() -> dict[str, Any]:
    """
    Entry point del scheduler. Ejecuta los 3 syncs en paralelo y persiste
    estado.
    """
    started = datetime.now(timezone.utc)
    results = await asyncio.gather(
        sync_pse_catalog(),
        sync_procuraduria(),
        sync_contraloria(),
        return_exceptions=True,
    )

    summary: dict[str, Any] = {
        "started_at": started.isoformat(),
        "finished_at": datetime.now(timezone.utc).isoformat(),
        "sources": {},
    }
    for name, r in zip(("pse", "procuraduria", "contraloria"), results):
        if isinstance(r, Exception):
            logger.exception("[DIAN-Sync] fuente=%s falló", name)
            summary["sources"][name] = {"ok": False, "error": str(r)}
        else:
            summary["sources"][name] = r

    db = get_db()
    if db is not None:
        try:
            await db["dian_sync_state"].insert_one(summary)
        except Exception:
            logger.exception("[DIAN-Sync] error persistiendo dian_sync_state")

    logger.info(
        "[DIAN-Sync] Completado: pse=%s proc=%s contr=%s",
        summary["sources"].get("pse", {}).get("count", "err"),
        summary["sources"].get("procuraduria", {}).get("count", "err"),
        summary["sources"].get("contraloria", {}).get("count", "err"),
    )
    return summary


# ─────────────────────────────────────────────────────────────────────────────
# Fuente 1 — Catálogo PSE DIAN
# ─────────────────────────────────────────────────────────────────────────────

async def sync_pse_catalog() -> dict[str, Any]:
    """
    Sincroniza catálogo de Proveedores Tecnológicos DIAN.

    El catálogo público lista los PSE habilitados con NIT, razón social,
    estado y fecha de habilitación. Se usa para validar emisores en
    facturas UBL ("este NIT está autorizado por DIAN?").
    """
    db = get_db()
    if db is None:
        return {"ok": False, "reason": "no_db"}

    html = await _fetch(PSE_CATALOG_URL)
    if not html:
        return {"ok": False, "reason": "fetch_failed"}

    entries = _parse_pse_catalog(html)
    if not entries:
        return {"ok": True, "count": 0, "note": "parser_no_match"}

    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        from pymongo import UpdateOne
        ops = [
            UpdateOne(
                {"nit": e["nit"]},
                {"$set": {**e, "synced_at": now_iso}},
                upsert=True,
            )
            for e in entries
            if e.get("nit")
        ]
        if ops:
            await db["dian_pse"].bulk_write(ops, ordered=False)
    except Exception:
        logger.exception("[DIAN-Sync] error guardando dian_pse")
        return {"ok": False, "reason": "db_error", "count": 0}

    return {"ok": True, "count": len(entries)}


_PSE_ROW_RE = re.compile(
    r"<tr[^>]*>\s*(.*?)\s*</tr>", re.DOTALL | re.IGNORECASE
)
_PSE_CELL_RE = re.compile(r"<td[^>]*>(.*?)</td>", re.DOTALL | re.IGNORECASE)
_TAG_RE = re.compile(r"<[^>]+>")


def _strip_html(s: str) -> str:
    return _TAG_RE.sub("", s).strip()


def _parse_pse_catalog(html: str) -> list[dict[str, Any]]:
    """
    Extrae filas de la tabla del catálogo PSE.

    Robustez: si el markup cambia, devuelve lista vacía sin levantar
    excepción. El catálogo histórico DIAN ha mantenido una tabla simple
    con columnas: NIT | Razón Social | Estado | Vigencia.
    """
    entries: list[dict[str, Any]] = []
    for row in _PSE_ROW_RE.findall(html):
        cells = [_strip_html(c) for c in _PSE_CELL_RE.findall(row)]
        if len(cells) < 2:
            continue
        # Intentamos detectar NIT (primer campo numérico de 6-13 dígitos)
        nit = None
        for cell in cells:
            m = re.search(r"\b(\d{6,13})\b", cell)
            if m:
                nit = m.group(1)
                break
        if not nit:
            continue
        entries.append({
            "nit": nit,
            "razon_social": cells[1] if len(cells) > 1 else "",
            "estado": cells[2] if len(cells) > 2 else "",
            "vigencia": cells[3] if len(cells) > 3 else "",
            "source": "dian_pse",
        })
    return entries


# ─────────────────────────────────────────────────────────────────────────────
# Fuente 2 — Procuraduría / SIRI (inhabilitados)
# ─────────────────────────────────────────────────────────────────────────────

async def sync_procuraduria() -> dict[str, Any]:
    """
    Sincroniza listas de inhabilitados de la Procuraduría.

    La consulta pública del SIRI requiere captcha y datos personales por
    consulta, por lo que NO se hace bulk-scrape. Esta función:
      1. Verifica que la página esté viva (smoke check).
      2. Si está disponible un CSV/Excel publicado periódicamente, lo
         ingiere. (Hoy no hay endpoint público estable.)
      3. Marca el estado como `requires_manual_dataset: True` para que
         el operador suba el archivo manualmente.

    La colección destino es `dian_sanctions` con schema unificado:
      {
        "identifier": "<NIT o cédula>",
        "source": "procuraduria",
        "tipo": "inhabilidad" | "destitucion" | "multa" | ...,
        "fecha": ISO,
        "descripcion": str,
        "vigente_hasta": ISO | None,
        "synced_at": ISO,
      }
    """
    html = await _fetch(PROCURADURIA_INHABILITADOS_URL)
    if not html:
        return {
            "ok": False,
            "count": 0,
            "reason": "fetch_failed_or_captcha",
            "requires_manual_dataset": True,
        }
    return {
        "ok": True,
        "count": 0,
        "note": "endpoint_alive_but_requires_captcha_or_manual_upload",
        "requires_manual_dataset": True,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Fuente 3 — Contraloría / Boletín de Responsables Fiscales
# ─────────────────────────────────────────────────────────────────────────────

async def sync_contraloria() -> dict[str, Any]:
    """
    Sincroniza el Boletín de Responsables Fiscales de la Contraloría.

    La Contraloría publica un boletín mensual con personas declaradas
    como responsables fiscales (Ley 610/2000). Se ingiere a
    `dian_sanctions` con source=contraloria.

    Como en Procuraduría, hoy no hay endpoint JSON público estable; esta
    función deja el endpoint vivo verificado y marca para upload manual.
    """
    html = await _fetch(CONTRALORIA_BOLETIN_URL)
    if not html:
        return {
            "ok": False,
            "count": 0,
            "reason": "fetch_failed",
            "requires_manual_dataset": True,
        }
    return {
        "ok": True,
        "count": 0,
        "note": "endpoint_alive_manual_dataset_required",
        "requires_manual_dataset": True,
    }


# ─────────────────────────────────────────────────────────────────────────────
# HTTP helper
# ─────────────────────────────────────────────────────────────────────────────

async def _fetch(url: str) -> str | None:
    try:
        async with httpx.AsyncClient(
            timeout=DIAN_HTTP_TIMEOUT,
            headers={
                "User-Agent": "PalomaOS/1.0 (Control Fiscal)",
                "Accept": "text/html,*/*",
            },
            follow_redirects=True,
        ) as client:
            r = await client.get(url)
            r.raise_for_status()
            return r.text
    except Exception as e:
        logger.warning("[DIAN-Sync] fetch %s falló: %s", url[:80], e)
        return None


__all__ = [
    "run_dian_sync",
    "sync_pse_catalog",
    "sync_procuraduria",
    "sync_contraloria",
]
