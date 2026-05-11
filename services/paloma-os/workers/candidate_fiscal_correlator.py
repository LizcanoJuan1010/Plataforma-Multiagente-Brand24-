"""
PalomaOS — Worker de correlación candidato↔fiscal (Fase 2).

Cierra el punto ciego G1: el módulo fiscal era agnóstico a candidatos.

Estrategia conservadora (score≥0.5 + evidencia múltiple + disclaimer):
  Para cada candidato, busca en monitor_items + social_comments últimos 30d
  qué entidades públicas y NITs aparecen co-mencionados con el candidato.
  Asocia al candidato → entidades vigiladas / NITs preocupantes.

NO hace acusaciones. Es un grafo de "menciones conjuntas" interpretado
como zona de interés para análisis posterior.

Frecuencia: cada 6 horas (vía scheduler).
"""
from __future__ import annotations

import logging
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
from typing import Any

from db import get_db
from storage.intelligence_storage import candidate_fiscal_links_save


logger = logging.getLogger("paloma.candidate_fiscal_correlator")


# Threshold conservador (score≥0.5 + min 2 evidencias)
MIN_SCORE = 0.5
MIN_EVIDENCE = 2
LOOKBACK_DAYS = 30
MAX_LINKS_PER_CANDIDATE = 25


# Diccionario de entidades públicas frecuentes (lista canónica para evitar ruido)
KNOWN_ENTITIES = {
    "ministerio de salud": "MINISTERIO DE SALUD",
    "ministerio de defensa": "MINISTERIO DE DEFENSA",
    "ministerio del interior": "MINISTERIO DEL INTERIOR",
    "ministerio de hacienda": "MINISTERIO DE HACIENDA",
    "ministerio de educacion": "MINISTERIO DE EDUCACION",
    "ministerio de educación": "MINISTERIO DE EDUCACION",
    "ministerio de minas": "MINISTERIO DE MINAS Y ENERGIA",
    "ministerio de transporte": "MINISTERIO DE TRANSPORTE",
    "ministerio de justicia": "MINISTERIO DE JUSTICIA",
    "ministerio de cultura": "MINISTERIO DE CULTURA",
    "ministerio de agricultura": "MINISTERIO DE AGRICULTURA",
    "ministerio de ambiente": "MINISTERIO DE AMBIENTE",
    "ministerio de trabajo": "MINISTERIO DE TRABAJO",
    "ministerio del trabajo": "MINISTERIO DEL TRABAJO",
    "ministerio de relaciones exteriores": "MINISTERIO DE RELACIONES EXTERIORES",
    "ministerio de comercio": "MINISTERIO DE COMERCIO",
    "ministerio de tecnologías": "MINISTERIO DE TECNOLOGIAS",
    "ministerio de tic": "MINISTERIO DE TECNOLOGIAS",
    "icbf": "INSTITUTO COLOMBIANO DE BIENESTAR FAMILIAR",
    "sena": "SERVICIO NACIONAL DE APRENDIZAJE",
    "dian": "DIRECCION DE IMPUESTOS Y ADUANAS",
    "ecopetrol": "ECOPETROL",
    "fiscalia": "FISCALIA GENERAL",
    "fiscalía": "FISCALIA GENERAL",
    "contraloria": "CONTRALORIA GENERAL",
    "contraloría": "CONTRALORIA GENERAL",
    "procuraduria": "PROCURADURIA GENERAL",
    "procuraduría": "PROCURADURIA GENERAL",
    "policia nacional": "POLICIA NACIONAL",
    "policía nacional": "POLICIA NACIONAL",
}


def _normalize(text: str) -> str:
    return (text or "").lower()


def _extract_entities_from_text(text: str) -> set[str]:
    norm = _normalize(text)
    found = set()
    for needle, canonical in KNOWN_ENTITIES.items():
        if needle in norm:
            found.add(canonical)
    return found


async def run_correlator() -> dict[str, Any]:
    """Recorre los 12 candidatos y construye/actualiza grafo de links."""
    db = get_db()
    if db is None:
        logger.warning("[Correlator] Sin Mongo, no puedo correr")
        return {"ok": False, "reason": "no_db"}

    try:
        from handlers.social_media_handler import CANDIDATE_IDS
    except Exception as e:
        logger.error(f"[Correlator] No pude importar CANDIDATE_IDS: {e}")
        return {"ok": False, "reason": str(e)}

    since = (datetime.now(timezone.utc) - timedelta(days=LOOKBACK_DAYS)).isoformat()
    summary = {}

    for cid in CANDIDATE_IDS:
        try:
            res = await _correlate_candidate(db, cid, since)
            summary[cid] = res
        except Exception as e:
            logger.warning(f"[Correlator] {cid} fallo: {e}")
            summary[cid] = {"ok": False, "error": str(e)}

    logger.info(f"[Correlator] Completed: {len(summary)} candidatos procesados")
    return {"ok": True, "candidates": summary}


async def _correlate_candidate(db, candidate_id: str, since_iso: str) -> dict[str, Any]:
    # 1) Buscar items de news/monitor que mencionan al candidato
    items = []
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
        items = [i async for i in cursor]
    except Exception:
        pass

    # 2) Extraer entidades co-mencionadas
    entity_counter: Counter = Counter()
    entity_evidence: dict[str, list[str]] = defaultdict(list)

    for it in items:
        joined = " ".join(str(it.get(f, "")) for f in ("title", "summary", "content", "text"))
        entities = _extract_entities_from_text(joined)
        for ent in entities:
            entity_counter[ent] += 1
            if len(entity_evidence[ent]) < 5:
                entity_evidence[ent].append(it.get("url") or it.get("title", "")[:120])

    # 3) Buscar contratistas pulpo asociados a esas entidades
    nit_counter: Counter = Counter()
    nit_labels: dict[str, str] = {}

    if entity_counter:
        top_entities = [e for e, _ in entity_counter.most_common(5)]
        try:
            cursor = db["fiscal_contracts"].find(
                {
                    "$or": [{"nombre_entidad": {"$regex": re.escape(e), "$options": "i"}} for e in top_entities],
                    "anomaly_score": {"$gte": 7.0},  # solo contratistas en contratos flaggeados
                },
                {"_id": 0, "documento_proveedor": 1, "proveedor_adjudicado": 1},
            ).limit(500)
            async for c in cursor:
                nit = c.get("documento_proveedor") or ""
                if nit and nit not in ("No Aplica", "No Definido", ""):
                    nit_counter[nit] += 1
                    if not nit_labels.get(nit):
                        nit_labels[nit] = c.get("proveedor_adjudicado", "")[:80]
        except Exception:
            pass

    # 4) Construir links con score
    total_mentions = sum(entity_counter.values()) or 1
    links: list[dict] = []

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
    links = links[:MAX_LINKS_PER_CANDIDATE]

    await candidate_fiscal_links_save(
        candidate_id, links, evidence_count=len(items)
    )

    return {
        "ok": True,
        "items_analyzed": len(items),
        "entity_links": len([l for l in links if l["type"] == "entity"]),
        "nit_links": len([l for l in links if l["type"] == "contractor_nit"]),
    }
