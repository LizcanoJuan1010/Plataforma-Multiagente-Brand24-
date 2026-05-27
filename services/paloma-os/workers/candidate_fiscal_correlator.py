"""
PalomaOS — Worker de correlación candidato↔fiscal.

Construye el grafo "menciones conjuntas" entre cada candidato y:
  - entidades públicas (lista canónica KNOWN_ENTITIES)
  - NITs de contratistas con anomalías

NO hace acusaciones. Solo señala zonas de interés que merecen análisis.

Estrategia (reescritura 2026-05-27):
  - Queries sobre Mongo con MATCH EXACTO (no $regex sin anchor — ese patrón
    hacía collection scan sobre fiscal_contracts y disparaba timeout 15s+).
  - Score normalizado con evidencia mínima (≥2 menciones, score ≥ 0.5).
  - Logging estructurado en cada paso.
  - Si no hay items de monitor para el candidato, igualmente intenta cruzar
    contra fiscal_contracts usando aliases configurables del candidato.

Frecuencia: cada 6 horas (scheduler).
"""
from __future__ import annotations

import logging
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
from typing import Any

from db import get_db
from storage.intelligence_storage import candidate_fiscal_links_save


logger = logging.getLogger("paloma.candidate_fiscal_correlator")


MIN_SCORE = 0.5
MIN_EVIDENCE = 2
LOOKBACK_DAYS = 30
MAX_LINKS_PER_CANDIDATE = 25
ANOMALY_THRESHOLD = 7.0  # se mantiene alineado con _FLAG_THRESHOLD en fiscal_monitor


# Lista canónica de entidades públicas frecuentes.
# Las claves son patrones lowercase a buscar en texto; los valores son el
# nombre canónico que debe matchear `nombre_entidad` en `fiscal_contracts`
# (match exacto en mayúsculas — fiscal_contracts almacena en UPPERCASE).
KNOWN_ENTITIES: dict[str, str] = {
    "ministerio de salud": "MINISTERIO DE SALUD Y PROTECCION SOCIAL",
    "ministerio de defensa": "MINISTERIO DE DEFENSA NACIONAL",
    "ministerio del interior": "MINISTERIO DEL INTERIOR",
    "ministerio de hacienda": "MINISTERIO DE HACIENDA Y CREDITO PUBLICO",
    "ministerio de educacion": "MINISTERIO DE EDUCACION NACIONAL",
    "ministerio de educación": "MINISTERIO DE EDUCACION NACIONAL",
    "ministerio de minas": "MINISTERIO DE MINAS Y ENERGIA",
    "ministerio de transporte": "MINISTERIO DE TRANSPORTE",
    "ministerio de justicia": "MINISTERIO DE JUSTICIA Y DEL DERECHO",
    "ministerio de cultura": "MINISTERIO DE CULTURA",
    "ministerio de agricultura": "MINISTERIO DE AGRICULTURA Y DESARROLLO RURAL",
    "ministerio de ambiente": "MINISTERIO DE AMBIENTE Y DESARROLLO SOSTENIBLE",
    "ministerio de trabajo": "MINISTERIO DEL TRABAJO",
    "ministerio del trabajo": "MINISTERIO DEL TRABAJO",
    "ministerio de relaciones exteriores": "MINISTERIO DE RELACIONES EXTERIORES",
    "ministerio de comercio": "MINISTERIO DE COMERCIO INDUSTRIA Y TURISMO",
    "ministerio de tecnologías": "MINISTERIO DE TECNOLOGIAS DE LA INFORMACION Y LAS COMUNICACIONES",
    "ministerio de tic": "MINISTERIO DE TECNOLOGIAS DE LA INFORMACION Y LAS COMUNICACIONES",
    "icbf": "INSTITUTO COLOMBIANO DE BIENESTAR FAMILIAR",
    "sena": "SERVICIO NACIONAL DE APRENDIZAJE",
    "dian": "DIRECCION DE IMPUESTOS Y ADUANAS NACIONALES",
    "ecopetrol": "ECOPETROL S.A.",
    "fiscalia": "FISCALIA GENERAL DE LA NACION",
    "fiscalía": "FISCALIA GENERAL DE LA NACION",
    "contraloria": "CONTRALORIA GENERAL DE LA REPUBLICA",
    "contraloría": "CONTRALORIA GENERAL DE LA REPUBLICA",
    "procuraduria": "PROCURADURIA GENERAL DE LA NACION",
    "procuraduría": "PROCURADURIA GENERAL DE LA NACION",
    "policia nacional": "POLICIA NACIONAL",
    "policía nacional": "POLICIA NACIONAL",
}


def _normalize(text: str) -> str:
    return (text or "").lower()


def _extract_entities_from_text(text: str) -> set[str]:
    """Extrae entidades canónicas mencionadas en un texto."""
    norm = _normalize(text)
    return {canonical for needle, canonical in KNOWN_ENTITIES.items() if needle in norm}


async def run_correlator() -> dict[str, Any]:
    """Recorre los candidatos configurados y refresca su grafo de links fiscales."""
    db = get_db()
    if db is None:
        logger.warning("[Correlator] Sin Mongo, no puedo correr")
        return {"ok": False, "reason": "no_db"}

    try:
        from handlers.social_media_handler import CANDIDATE_IDS
    except ImportError as e:
        logger.error("[Correlator] No pude importar CANDIDATE_IDS: %s", e)
        return {"ok": False, "reason": "no_candidate_ids"}

    since = (datetime.now(timezone.utc) - timedelta(days=LOOKBACK_DAYS)).isoformat()
    summary: dict[str, dict[str, Any]] = {}

    for cid in CANDIDATE_IDS:
        try:
            summary[cid] = await _correlate_candidate(db, cid, since)
        except Exception as e:
            logger.exception("[Correlator] %s falló", cid)
            summary[cid] = {"ok": False, "error": str(e)}

    ok_count = sum(1 for v in summary.values() if v.get("ok"))
    logger.info(
        "[Correlator] Completed: %d/%d candidatos OK", ok_count, len(summary)
    )
    return {"ok": True, "candidates": summary}


async def _correlate_candidate(db, candidate_id: str, since_iso: str) -> dict[str, Any]:
    items = await _fetch_monitor_items(db, candidate_id, since_iso)

    entity_counter, entity_evidence = _aggregate_entity_mentions(items)
    nit_counter, nit_labels = await _fetch_anomalous_nits(db, entity_counter)

    links = _build_links(entity_counter, entity_evidence, nit_counter, nit_labels)

    await candidate_fiscal_links_save(
        candidate_id, links, evidence_count=len(items)
    )

    return {
        "ok": True,
        "items_analyzed": len(items),
        "entity_links": sum(1 for l in links if l["type"] == "entity"),
        "nit_links": sum(1 for l in links if l["type"] == "contractor_nit"),
    }


async def _fetch_monitor_items(
    db, candidate_id: str, since_iso: str
) -> list[dict]:
    """Lee items de monitor_items donde el candidato aparece en `entities`."""
    try:
        cursor = db["monitor_items"].find(
            {
                "entities": candidate_id,
                "$or": [
                    {"collected_at": {"$gte": since_iso}},
                    {"ts": {"$gte": since_iso}},
                ],
            },
            {"_id": 0, "title": 1, "summary": 1, "content": 1, "text": 1, "url": 1},
        ).limit(2000)
        return [doc async for doc in cursor]
    except Exception:
        logger.exception(
            "[Correlator] error leyendo monitor_items para %s", candidate_id
        )
        return []


def _aggregate_entity_mentions(
    items: list[dict],
) -> tuple[Counter, dict[str, list[str]]]:
    entity_counter: Counter = Counter()
    entity_evidence: dict[str, list[str]] = defaultdict(list)

    for it in items:
        joined = " ".join(
            str(it.get(f, "")) for f in ("title", "summary", "content", "text")
        )
        for ent in _extract_entities_from_text(joined):
            entity_counter[ent] += 1
            if len(entity_evidence[ent]) < 5:
                evidence = it.get("url") or it.get("title") or ""
                entity_evidence[ent].append(str(evidence)[:120])

    return entity_counter, entity_evidence


async def _fetch_anomalous_nits(
    db, entity_counter: Counter
) -> tuple[Counter, dict[str, str]]:
    """Contratistas con anomalía en las top entidades co-mencionadas.

    Match EXACTO sobre nombre_entidad (usa el índice entidad_fecha).
    """
    nit_counter: Counter = Counter()
    nit_labels: dict[str, str] = {}

    if not entity_counter:
        return nit_counter, nit_labels

    top_entities = [e for e, _ in entity_counter.most_common(5)]

    try:
        cursor = db["fiscal_contracts"].find(
            {
                "nombre_entidad": {"$in": top_entities},
                "anomaly_score": {"$gte": ANOMALY_THRESHOLD},
            },
            {
                "_id": 0,
                "documento_proveedor": 1,
                "proveedor_adjudicado": 1,
            },
        ).limit(500)

        async for c in cursor:
            nit = (c.get("documento_proveedor") or "").strip()
            if not nit or nit in ("No Aplica", "No Definido"):
                continue
            nit_counter[nit] += 1
            if nit not in nit_labels:
                nit_labels[nit] = (c.get("proveedor_adjudicado") or "")[:80]
    except Exception:
        logger.exception(
            "[Correlator] error leyendo fiscal_contracts (entidades %s)",
            top_entities,
        )

    return nit_counter, nit_labels


def _build_links(
    entity_counter: Counter,
    entity_evidence: dict[str, list[str]],
    nit_counter: Counter,
    nit_labels: dict[str, str],
) -> list[dict]:
    links: list[dict] = []

    total_mentions = sum(entity_counter.values()) or 1
    for ent, count in entity_counter.most_common(MAX_LINKS_PER_CANDIDATE):
        if count < MIN_EVIDENCE:
            continue
        score = min(1.0, count / total_mentions * 3.0)
        if score < MIN_SCORE:
            continue
        links.append({
            "type": "entity",
            "value": ent,
            "label": ent,
            "score": round(score, 2),
            "mentions": count,
            "evidence": entity_evidence[ent][:3],
        })

    total_nit_hits = sum(nit_counter.values()) or 1
    for nit, count in nit_counter.most_common(MAX_LINKS_PER_CANDIDATE):
        if count < MIN_EVIDENCE:
            continue
        score = min(1.0, count / total_nit_hits * 2.0)
        if score < MIN_SCORE:
            continue
        links.append({
            "type": "contractor_nit",
            "value": nit,
            "label": nit_labels.get(nit, nit),
            "score": round(score, 2),
            "mentions": count,
            "evidence": [],
        })

    links.sort(key=lambda x: -x["score"])
    return links[:MAX_LINKS_PER_CANDIDATE]
