"""
PalomaOS — Cliente DIAN (Dirección de Impuestos y Aduanas Nacionales).

Provee acceso a los servicios públicos de la DIAN para el módulo de
control fiscal. Todas las consultas son sobre endpoints públicos
documentados; no se requieren credenciales ni firma electrónica.

Funcionalidad:
  - `validate_nit(nit)`         — verifica el dígito de verificación NIT
                                  con el algoritmo oficial DIAN (módulo 11).
  - `consult_cufe(cufe)`        — consulta estado de un documento electrónico
                                  por su CUFE en catalogo-vpfe.dian.gov.co.
  - `consult_rut(nit)`          — placeholder con cache: la consulta RUT
                                  pública pasa por MUISCA con captcha; aquí
                                  servimos lo que el worker de sync haya
                                  guardado en Mongo.
  - `check_sanctions(nit_cc)`   — cruza con dian_sanctions (Procuraduría +
                                  Contraloría sincronizadas por worker).

Política:
  - Cache Mongo (TTL configurable) para CUFE y RUT.
  - Circuit breaker: tras N fallos consecutivos contra DIAN, abre el
    breaker por backoff exponencial y devuelve `{ok: False, reason: ...}`
    sin reintentar.
  - Logging estructurado en cada operación.

Multi-loop safe: usa `httpx.AsyncClient` por llamada (no cachea cliente).
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime, timezone, timedelta
from typing import Any

import httpx

from config import (
    DIAN_CUFE_LOOKUP_URL,
    DIAN_RUT_LOOKUP_URL,
    DIAN_CACHE_TTL_HOURS,
    DIAN_HTTP_TIMEOUT,
)
from db import get_db

logger = logging.getLogger("paloma.dian_client")


# ─────────────────────────────────────────────────────────────────────────────
# Dígito de verificación NIT (algoritmo oficial DIAN)
# ─────────────────────────────────────────────────────────────────────────────

# Pesos definidos en el Estatuto Tributario, art. 555-1.
_DV_WEIGHTS = (71, 67, 59, 53, 47, 43, 41, 37, 29, 23, 19, 17, 13, 7, 3)

_NIT_RE = re.compile(r"^\d{1,15}(-\d)?$")


def _strip_nit(raw: str) -> tuple[str, str | None]:
    """Separa el NIT base de su DV (si viene como `xxxxxxxxx-d`)."""
    raw = (raw or "").strip().replace(".", "").replace(" ", "")
    if "-" in raw:
        base, dv = raw.split("-", 1)
        return base, dv
    return raw, None


def compute_nit_dv(nit_base: str) -> int:
    """
    Calcula el dígito de verificación NIT (algoritmo módulo 11 DIAN).

    Args:
        nit_base: NIT sin el DV (solo dígitos).

    Returns:
        Dígito de verificación (0-9).

    Raises:
        ValueError si el NIT no es numérico.
    """
    nit_base = nit_base.strip()
    if not nit_base.isdigit():
        raise ValueError(f"NIT base no numérico: {nit_base!r}")

    digits = nit_base.zfill(15)  # left-pad a 15
    total = sum(int(d) * w for d, w in zip(digits, _DV_WEIGHTS))
    mod = total % 11
    if mod >= 2:
        return 11 - mod
    return mod


def validate_nit(nit: str) -> dict[str, Any]:
    """
    Valida un NIT colombiano:
      - estructura (solo dígitos + opcional `-d`)
      - dígito de verificación según algoritmo DIAN

    Args:
        nit: NIT en cualquier formato común ("900123456", "900123456-7",
             "900.123.456-7").

    Returns:
        {
          "ok": bool,
          "nit": "900123456",       # NIT base normalizado
          "dv_provided": "7" | None,
          "dv_expected": "7",
          "valid": bool,            # True si el DV provisto coincide
          "reason": str (si !ok)
        }
    """
    base, dv_provided = _strip_nit(nit)
    out: dict[str, Any] = {
        "ok": False,
        "nit": base,
        "dv_provided": dv_provided,
        "dv_expected": None,
        "valid": False,
    }
    if not base.isdigit() or not 5 <= len(base) <= 15:
        out["reason"] = "formato_invalido"
        return out
    dv_expected = compute_nit_dv(base)
    out["dv_expected"] = str(dv_expected)
    out["ok"] = True
    if dv_provided is None:
        out["valid"] = True  # estructura OK, sin DV para validar
        out["note"] = "dv_no_provisto"
    else:
        out["valid"] = dv_provided == str(dv_expected)
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Circuit breaker simple por endpoint
# ─────────────────────────────────────────────────────────────────────────────

_BREAKER_THRESHOLD = 5         # tras N fallos consecutivos, abrir
_BREAKER_OPEN_SECS = 300       # mantener abierto 5 min
_BREAKER_BACKOFF_MAX = 3600

_breaker_state: dict[str, dict] = {}


def _breaker_allows(key: str) -> bool:
    st = _breaker_state.get(key)
    if not st:
        return True
    if st["open_until"] > time.time():
        return False
    return True


def _breaker_record_failure(key: str):
    st = _breaker_state.setdefault(
        key, {"failures": 0, "open_until": 0.0}
    )
    st["failures"] += 1
    if st["failures"] >= _BREAKER_THRESHOLD:
        backoff = min(_BREAKER_OPEN_SECS * (2 ** (st["failures"] - _BREAKER_THRESHOLD)),
                      _BREAKER_BACKOFF_MAX)
        st["open_until"] = time.time() + backoff
        logger.warning(
            "[DIAN] Circuit breaker abierto para %s: %d fallos, %ds backoff",
            key, st["failures"], backoff,
        )


def _breaker_record_success(key: str):
    if key in _breaker_state:
        _breaker_state[key]["failures"] = 0
        _breaker_state[key]["open_until"] = 0.0


# ─────────────────────────────────────────────────────────────────────────────
# Cache Mongo (TTL configurable)
# ─────────────────────────────────────────────────────────────────────────────

def _cache_iso_cutoff() -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=DIAN_CACHE_TTL_HOURS)).isoformat()


async def _cache_get(collection: str, key: str) -> dict | None:
    db = get_db()
    if db is None:
        return None
    try:
        doc = await db[collection].find_one(
            {"key": key, "updated_at": {"$gte": _cache_iso_cutoff()}},
            {"_id": 0},
        )
        return doc
    except Exception:
        logger.exception("[DIAN] Error leyendo cache %s key=%s", collection, key)
        return None


async def _cache_set(collection: str, key: str, payload: dict):
    db = get_db()
    if db is None:
        return
    doc = {
        "key": key,
        "payload": payload,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await db[collection].update_one(
            {"key": key}, {"$set": doc}, upsert=True
        )
    except Exception:
        logger.exception("[DIAN] Error guardando cache %s key=%s", collection, key)


# ─────────────────────────────────────────────────────────────────────────────
# Consulta CUFE (estado documento electrónico)
# ─────────────────────────────────────────────────────────────────────────────

_CUFE_RE = re.compile(r"^[A-Fa-f0-9]{96}$")


async def consult_cufe(cufe: str, force_refresh: bool = False) -> dict[str, Any]:
    """
    Consulta estado de un documento electrónico por CUFE en
    catalogo-vpfe.dian.gov.co.

    El portal público devuelve HTML; este cliente extrae información
    estructurada cuando puede, o devuelve `{ok: False, reason}` cuando
    no hay coincidencia, captcha o circuit breaker abierto.

    Args:
        cufe: Código Único de Factura Electrónica (96 chars hex).
        force_refresh: si True, ignora cache.

    Returns:
        {
          "ok": bool,
          "cufe": str,
          "status": "Aceptado" | "Rechazado" | "No encontrado" | "Indeterminado",
          "issuer_nit": str | None,
          "receiver_nit": str | None,
          "total_cop": float | None,
          "issued_at": str | None,
          "checked_at": ISO,
          "source": "cache" | "live",
        }
    """
    cufe = (cufe or "").strip()
    if not _CUFE_RE.match(cufe):
        return {"ok": False, "cufe": cufe, "reason": "cufe_formato_invalido"}

    if not force_refresh:
        cached = await _cache_get("dian_cufe_cache", cufe)
        if cached:
            payload = cached["payload"]
            payload["source"] = "cache"
            return payload

    breaker_key = "cufe"
    if not _breaker_allows(breaker_key):
        return {"ok": False, "cufe": cufe, "reason": "breaker_open"}

    try:
        async with httpx.AsyncClient(timeout=DIAN_HTTP_TIMEOUT) as client:
            resp = await client.get(
                DIAN_CUFE_LOOKUP_URL,
                params={"documentKey": cufe},
                headers={
                    "Accept": "text/html,application/xhtml+xml,application/xml",
                    "User-Agent": "PalomaOS/1.0 (Control Fiscal)",
                },
                follow_redirects=True,
            )
            resp.raise_for_status()
            html = resp.text
    except Exception as e:
        _breaker_record_failure(breaker_key)
        logger.warning("[DIAN] CUFE lookup falló (%s): %s", cufe[:12], e)
        return {"ok": False, "cufe": cufe, "reason": f"http_error:{type(e).__name__}"}

    _breaker_record_success(breaker_key)
    parsed = _parse_cufe_response(html, cufe)
    parsed["source"] = "live"
    parsed["checked_at"] = datetime.now(timezone.utc).isoformat()
    if parsed.get("ok"):
        await _cache_set("dian_cufe_cache", cufe, parsed)
    return parsed


def _parse_cufe_response(html: str, cufe: str) -> dict[str, Any]:
    """
    Extrae estado/emisor/receptor/total de la página de catálogo VPFE.

    Estrategia: regex sobre el HTML (el portal no expone JSON público).
    Si el patrón cambia, se devuelve `status=Indeterminado` pero el
    fetch sigue siendo válido.
    """
    out: dict[str, Any] = {
        "ok": True,
        "cufe": cufe,
        "status": "Indeterminado",
        "issuer_nit": None,
        "receiver_nit": None,
        "total_cop": None,
        "issued_at": None,
    }

    # Patrones tolerantes a cambios de markup
    if "No se encontr" in html or "no se encuentra" in html.lower():
        out["status"] = "No encontrado"
        return out

    status_match = re.search(
        r"(Estado|estado)[^<>]*[:>]\s*</[a-z]+>\s*<[a-z]+[^>]*>\s*([A-Za-zÁÉÍÓÚÑáéíóúñ ]+)",
        html,
    )
    if status_match:
        out["status"] = status_match.group(2).strip()

    issuer = re.search(r"NIT\s*[Ee]misor[^<>]*[:>][^<>]*?(\d{6,13})", html)
    if issuer:
        out["issuer_nit"] = issuer.group(1)

    receiver = re.search(r"NIT\s*[Aa]dquiriente[^<>]*[:>][^<>]*?(\d{6,13})", html)
    if receiver:
        out["receiver_nit"] = receiver.group(1)

    total = re.search(r"[Tt]otal[^<>]*[:>][^<>]*?\$?\s*([\d.,]+)", html)
    if total:
        try:
            raw = total.group(1).replace(".", "").replace(",", ".")
            out["total_cop"] = float(raw)
        except ValueError:
            pass

    issued = re.search(r"(Fecha|fecha)[^<>]*?(\d{4}-\d{2}-\d{2})", html)
    if issued:
        out["issued_at"] = issued.group(2)

    return out


# ─────────────────────────────────────────────────────────────────────────────
# Consulta RUT (estado tributario por NIT)
# ─────────────────────────────────────────────────────────────────────────────

async def consult_rut(nit: str, force_refresh: bool = False) -> dict[str, Any]:
    """
    Consulta estado RUT de un NIT.

    La consulta pública en MUISCA exige captcha → no es scrapeable
    de manera estable. Esta función:
      1. Verifica cache `dian_rut_cache`.
      2. Si hay miss, retorna estado mínimo derivado del DV y deja
         marcado `requires_manual_fetch: True` para que un operador o
         un worker con resolución de captcha lo refresque.

    Args:
        nit: NIT (con o sin DV).
        force_refresh: marca el item como pendiente de refresh manual.

    Returns:
        {
          "ok": bool,
          "nit": str,
          "dv_valid": bool,
          "razon_social": str | None,
          "estado": "ACTIVO" | "SUSPENDIDO" | "CANCELADO" | "DESCONOCIDO",
          "actividad_economica": str | None,
          "responsabilidades": [str],
          "source": "cache" | "stub",
          "requires_manual_fetch": bool,
        }
    """
    nit_validation = validate_nit(nit)
    base = nit_validation.get("nit") or nit
    out: dict[str, Any] = {
        "ok": nit_validation.get("ok", False),
        "nit": base,
        "dv_valid": nit_validation.get("valid", False),
        "razon_social": None,
        "estado": "DESCONOCIDO",
        "actividad_economica": None,
        "responsabilidades": [],
        "source": "stub",
        "requires_manual_fetch": True,
    }
    if not nit_validation.get("ok"):
        out["reason"] = nit_validation.get("reason")
        return out

    if not force_refresh:
        cached = await _cache_get("dian_rut_cache", base)
        if cached:
            payload = cached["payload"]
            payload["source"] = "cache"
            payload["requires_manual_fetch"] = False
            return payload

    # Sin captcha-solver no podemos resolver vivos. Marcamos pendiente.
    # El worker dian_sync_daily puede traer este NIT desde el catálogo
    # PSE u otras fuentes que sí podamos parsear.
    return out


# ─────────────────────────────────────────────────────────────────────────────
# Sanciones (cross-check con Procuraduría + Contraloría sincronizadas)
# ─────────────────────────────────────────────────────────────────────────────

async def check_sanctions(identifier: str) -> dict[str, Any]:
    """
    Cruza un NIT o cédula contra `dian_sanctions` (Procuraduría / Contraloría
    sincronizados a diario por `workers/dian_sync_daily`).

    Returns:
        {
          "ok": True,
          "identifier": str,
          "found": int,             # número de coincidencias
          "items": [
            {"source": "procuraduria"|"contraloria"|"sireci",
             "tipo": str, "fecha": ISO, "descripcion": str,
             "vigente_hasta": ISO | None}
          ]
        }
    """
    base, _ = _strip_nit(identifier)
    db = get_db()
    if db is None:
        return {"ok": False, "identifier": base, "reason": "no_db"}

    try:
        cursor = db["dian_sanctions"].find(
            {"identifier": base}, {"_id": 0}
        ).limit(50)
        items = [doc async for doc in cursor]
    except Exception:
        logger.exception("[DIAN] check_sanctions falló para %s", base)
        return {"ok": False, "identifier": base, "reason": "db_error"}

    return {
        "ok": True,
        "identifier": base,
        "found": len(items),
        "items": items,
    }


__all__ = [
    "validate_nit",
    "compute_nit_dv",
    "consult_cufe",
    "consult_rut",
    "check_sanctions",
]
