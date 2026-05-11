"""
F0 — Auditoría de cobertura por candidato.

Mide cuántos eventos hubo en los últimos 7 días para cada uno de los 12
candidatos presidenciales en cada pipeline:

  - social     → social_comments (Twitter/IG/YouTube/TikTok), entities[] match
  - news       → monitor_items con entities[] match (RSS+Bing News)
  - monitor    → monitor_alerts (con entities[] o keywords match)
  - alerts_gen → alerts generales (con entities[] match o regex en texto)
  - fiscal     → 0 esperado hoy (cero correlación implementada → confirma G1)
  - wa_crisis  → wa_crisis_alerts (regex en texto)

Imprime una matriz tabular y marca con ⚠ los candidatos por debajo del
umbral de cobertura efectiva (<5 alertas totales en 7 días).

Uso:
    docker exec palomapresidentialadministrativecomplete-paloma-os-1 \
        python scripts/audit_candidate_coverage.py
"""
from __future__ import annotations

import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Asegurar que el módulo handlers/ sea importable.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pymongo import MongoClient

from handlers.social_media_handler import (
    CANDIDATE_IDS,
    CANDIDATE_PRIORITY,
    CANDIDATE_SEARCH_TERMS,
)


WINDOW_DAYS = 7
COVERAGE_MIN_TOTAL = 5  # umbral de cobertura efectiva
SINCE = datetime.now(timezone.utc) - timedelta(days=WINDOW_DAYS)
SINCE_ISO = SINCE.isoformat()


def _build_text_regex(cid: str) -> re.Pattern:
    terms = CANDIDATE_SEARCH_TERMS.get(cid, [])
    if not terms:
        # fallback al id sin underscore
        terms = [cid.replace("_", " ")]
    # construir alternancia case-insensitive con escape
    parts = sorted({re.escape(t) for t in terms}, key=len, reverse=True)
    pattern = r"(?:" + "|".join(parts) + r")"
    return re.compile(pattern, re.IGNORECASE)


def _ts_clause(ts_fields: list[str], since_iso: str, since_dt: datetime) -> dict:
    """Devuelve $or que matchea cualquiera de los posibles ts fields, mezclando
    isoformat string vs datetime nativo (los workers usan ambos según el caso)."""
    clauses = []
    for f in ts_fields:
        clauses.append({f: {"$gte": since_iso}})
        clauses.append({f: {"$gte": since_dt}})
    return {"$or": clauses}


def _count_with_entities(
    coll, cid: str, since_iso: str, since_dt: datetime, ts_fields: list[str]
) -> int:
    return coll.count_documents({
        "$and": [
            {"entities": cid},
            _ts_clause(ts_fields, since_iso, since_dt),
        ]
    })


def _count_with_text(
    coll, cid: str, since_iso: str, since_dt: datetime,
    ts_fields: list[str], text_fields: list[str],
) -> int:
    rx = _build_text_regex(cid)
    or_text = [{f: rx} for f in text_fields]
    return coll.count_documents({
        "$and": [
            {"$or": or_text},
            _ts_clause(ts_fields, since_iso, since_dt),
        ]
    })


def main() -> int:
    mongo_uri = os.getenv("MONGO_URI") or os.getenv("MONGO_URL") or "mongodb://mongodb:27017"
    db_name = os.getenv("MONGO_DB", "paloma_os")
    client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
    db = client[db_name]

    # Existencia de colecciones (algunas pueden faltar en setup minimal)
    existing = set(db.list_collection_names())

    rows: list[tuple[str, int, int, int, int, int, int, int, int, int]] = []
    grand_total = 0
    gap_candidates: list[str] = []

    print(f"\nAuditoría de cobertura ventana={WINDOW_DAYS}d desde {SINCE_ISO}")
    print(f"Mongo URI={mongo_uri}  DB={db_name}\n")

    # Mapeo collection → ts fields candidatos (cubrir variantes históricas)
    TS_FIELDS = {
        "social_comments": ["collected_at"],
        "monitor_items":   ["collected_at", "ts", "created_at"],
        "monitor_alerts":  ["created_at_dt", "created_at", "ts"],
        "alerts":          ["timestamp", "ts_date", "ts"],
        "fiscal_alerts":   ["created_at_dt", "created_at", "ts"],
        "legal_alerts":    ["fecha_dt", "fecha", "ts"],
        "wa_crisis_alerts": ["timestamp"],
    }

    for cid in CANDIDATE_IDS:
        prio = CANDIDATE_PRIORITY.get(cid, 1)

        # 1) social_comments por entities[]
        social = 0
        if "social_comments" in existing:
            social = _count_with_entities(
                db.social_comments, cid, SINCE_ISO, SINCE, TS_FIELDS["social_comments"]
            )

        # 2) news (monitor_items) — RSS + Bing News pipeline
        news = 0
        if "monitor_items" in existing:
            news = _count_with_entities(
                db.monitor_items, cid, SINCE_ISO, SINCE, TS_FIELDS["monitor_items"]
            )
            if news == 0:
                news = _count_with_text(
                    db.monitor_items, cid, SINCE_ISO, SINCE,
                    TS_FIELDS["monitor_items"],
                    ["title", "summary", "content", "text"],
                )

        # 3) monitor_alerts
        monitor = 0
        if "monitor_alerts" in existing:
            monitor = _count_with_entities(
                db.monitor_alerts, cid, SINCE_ISO, SINCE, TS_FIELDS["monitor_alerts"]
            )
            if monitor == 0:
                monitor = _count_with_text(
                    db.monitor_alerts, cid, SINCE_ISO, SINCE,
                    TS_FIELDS["monitor_alerts"],
                    ["title", "summary", "description", "message"],
                )

        # 4) alerts (generales)
        alerts_gen = 0
        if "alerts" in existing:
            alerts_gen = _count_with_entities(
                db.alerts, cid, SINCE_ISO, SINCE, TS_FIELDS["alerts"]
            )
            if alerts_gen == 0:
                alerts_gen = _count_with_text(
                    db.alerts, cid, SINCE_ISO, SINCE,
                    TS_FIELDS["alerts"],
                    ["triggerMessage", "aiAnalysis", "title", "description", "message"],
                )

        # 5) fiscal_alerts — punto ciego G1: esperamos 0
        fiscal = 0
        if "fiscal_alerts" in existing:
            fiscal = _count_with_text(
                db.fiscal_alerts, cid, SINCE_ISO, SINCE,
                TS_FIELDS["fiscal_alerts"],
                ["title", "description"],
            )

        # 6) wa_crisis_alerts
        wa_crisis = 0
        if "wa_crisis_alerts" in existing:
            wa_crisis = _count_with_text(
                db.wa_crisis_alerts, cid, SINCE_ISO, SINCE,
                TS_FIELDS["wa_crisis_alerts"],
                ["triggerMessage", "aiAnalysis"],
            )

        # 7) legal_alerts — verificar tagging
        legal = 0
        if "legal_alerts" in existing:
            legal = _count_with_text(
                db.legal_alerts, cid, SINCE_ISO, SINCE,
                TS_FIELDS["legal_alerts"],
                ["titulo", "descripcion"],
            )

        # 8) candidate_engagement (signals) — sanity check
        engage = 0
        if "candidate_engagement" in existing:
            try:
                engage = db.candidate_engagement.count_documents({
                    "candidate_id": cid,
                })
            except Exception:
                engage = 0

        total = social + news + monitor + alerts_gen + fiscal + wa_crisis + legal
        grand_total += total
        if total < COVERAGE_MIN_TOTAL:
            gap_candidates.append(cid)

        rows.append((cid, prio, social, news, monitor, alerts_gen, fiscal, wa_crisis, legal, engage))

    # Render tabla
    headers = ["candidate", "prio", "social", "news", "monitor", "alerts", "fiscal", "wa", "legal", "engage"]
    widths = [22, 4, 8, 6, 8, 7, 7, 5, 6, 7]
    line = "  ".join(h.ljust(w) for h, w in zip(headers, widths))
    print(line)
    print("-" * len(line))
    for r in sorted(rows, key=lambda x: -(x[2] + x[3] + x[4] + x[5])):
        cid, prio, social, news, monitor, alerts_gen, fiscal, wa, legal, engage = r
        flag = " ⚠" if (social + news + monitor + alerts_gen) < COVERAGE_MIN_TOTAL else ""
        cells = [
            cid + flag,
            str(prio),
            str(social),
            str(news),
            str(monitor),
            str(alerts_gen),
            str(fiscal),
            str(wa),
            str(legal),
            str(engage),
        ]
        print("  ".join(c.ljust(w) for c, w in zip(cells, widths)))

    print("-" * len(line))
    print(f"TOTAL eventos {WINDOW_DAYS}d: {grand_total}")
    print(f"Candidatos con cobertura efectiva <{COVERAGE_MIN_TOTAL}: {len(gap_candidates)}/{len(CANDIDATE_IDS)}")
    if gap_candidates:
        print("  ⚠ Gaps:", ", ".join(gap_candidates))

    # Resumen por pipeline (cobertura agregada)
    print()
    print("Cobertura por pipeline (candidatos con ≥1 evento):")
    pipelines = ["social", "news", "monitor", "alerts", "fiscal_corr", "wa_crisis", "legal"]
    idx_offsets = [2, 3, 4, 5, 6, 7, 8]
    for name, idx in zip(pipelines, idx_offsets):
        covered = sum(1 for r in rows if r[idx] > 0)
        print(f"  {name:<12} {covered}/{len(CANDIDATE_IDS)}")

    return 0 if not gap_candidates else 1


if __name__ == "__main__":
    sys.exit(main())
