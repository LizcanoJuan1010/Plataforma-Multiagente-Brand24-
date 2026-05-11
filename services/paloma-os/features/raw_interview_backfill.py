"""
PalomaOS - Backfill de entrevistas desde `interviews_youtube_raw`.

Toma documentos pre-descargados (con transcript incluido) y los analiza con
`InterviewAnalyzer.analyze_interview()`, poblando `interview_analyses` (la
coleccion que consume la UI) sin re-golpear YouTube.

Idempotente: salta videos ya presentes en `interview_analyses` y videos sin
transcript. Cada doc procesado queda marcado en `interviews_youtube_raw` con
`analysis: {status, analyzed_at, counts}` para trazabilidad.
"""
import asyncio
from datetime import datetime, timezone
from typing import Optional

from logger import get_logger

logger = get_logger("raw_interview_backfill")

MIN_TRANSCRIPT_CHARS = 200
SLEEP_BETWEEN_VIDEOS = 0  # ya no se necesita gap manual: la concurrencia limita el rate
CONCURRENCY = 4            # videos analizados simultaneamente; tunable via env si crece

_backfill_state = {
    "running": False,
    "started_at": None,
    "finished_at": None,
    "scope": None,           # "all" o candidate_id
    "limit": None,
    "total_candidates": 0,
    "processed": 0,           # videos intentados
    "analyzed": 0,            # videos con analisis exitoso
    "skipped_existing": 0,    # ya en interview_analyses
    "skipped_no_transcript": 0,
    "errors": 0,
    "last_video": None,
    "last_candidate": None,
}


def get_backfill_status() -> dict:
    return dict(_backfill_state)


async def get_raw_counts() -> dict:
    """Counts raw vs ya analizados en interview_analyses (cruzando video_id+candidate_id)."""
    from db import get_db

    db = get_db()
    if db is None:
        return {"raw_total": 0, "raw_with_transcript": 0, "raw_analyzed": 0, "raw_pending": 0}

    raw_total = await db["interviews_youtube_raw"].count_documents({})
    raw_with_tx = await db["interviews_youtube_raw"].count_documents(
        {"transcript_chars": {"$gte": MIN_TRANSCRIPT_CHARS}}
    )
    # analizados: los que tienen entry en interview_analyses
    pipeline = [
        {
            "$lookup": {
                "from": "interview_analyses",
                "let": {"vid": "$video_id", "cid": "$candidate_id"},
                "pipeline": [
                    {
                        "$match": {
                            "$expr": {
                                "$and": [
                                    {"$eq": ["$video_id", "$$vid"]},
                                    {"$eq": ["$candidate_id", "$$cid"]},
                                ]
                            }
                        }
                    }
                ],
                "as": "_a",
            }
        },
        {"$match": {"_a.0": {"$exists": True}}},
        {"$count": "n"},
    ]
    analyzed = 0
    async for d in db["interviews_youtube_raw"].aggregate(pipeline):
        analyzed = int(d.get("n", 0))
    return {
        "raw_total": raw_total,
        "raw_with_transcript": raw_with_tx,
        "raw_analyzed": analyzed,
        "raw_pending": max(raw_with_tx - analyzed, 0),
    }


def _to_video_info(raw: dict) -> dict:
    """Mapea un doc de interviews_youtube_raw al shape que espera analyze_interview()."""
    return {
        "video_id": raw.get("video_id", ""),
        "title": raw.get("video_title", ""),
        "channel": raw.get("channel", ""),
        "published_at": raw.get("published_at", ""),
        "duration": raw.get("duration_string", ""),
        "duration_seconds": raw.get("duration_seconds", 0) or 0,
        "views": raw.get("views", 0) or 0,
        "likes": raw.get("likes", 0) or 0,
        "url": raw.get("video_url") or f"https://www.youtube.com/watch?v={raw.get('video_id','')}",
    }


async def backfill_from_raw(
    candidate_id: Optional[str] = None,
    limit: Optional[int] = None,
) -> dict:
    """
    Corre el pipeline de analisis sobre documentos de `interviews_youtube_raw`.

    Args:
        candidate_id: si se pasa, solo procesa ese candidato. Default: todos.
        limit: cortar despues de N videos procesados (incluye skips). Default: sin limite.

    Returns:
        dict con el estado final (mismo shape que get_backfill_status()).
    """
    from db import get_db
    from features.youtube_interviews import InterviewAnalyzer

    if _backfill_state["running"]:
        logger.warning("[RawBackfill] Ya hay un backfill corriendo; skip.")
        return get_backfill_status()

    db = get_db()
    if db is None:
        logger.error("[RawBackfill] DB no disponible")
        return get_backfill_status()

    # Reset state
    _backfill_state.update(
        {
            "running": True,
            "started_at": datetime.now(timezone.utc).isoformat(),
            "finished_at": None,
            "scope": candidate_id or "all",
            "limit": limit,
            "total_candidates": 0,
            "processed": 0,
            "analyzed": 0,
            "skipped_existing": 0,
            "skipped_no_transcript": 0,
            "errors": 0,
            "last_video": None,
            "last_candidate": None,
        }
    )

    analyzer = InterviewAnalyzer()

    query: dict = {"transcript_chars": {"$gte": MIN_TRANSCRIPT_CHARS}}
    if candidate_id:
        query["candidate_id"] = candidate_id

    # ------------------------------------------------------------------ #
    # Round-robin: procesar 1 video por candidato rotando, para que el
    # dashboard muestre variedad desde la primera hora. Cargo solo
    # metadata (sin transcript) para armar el orden sin comerme la RAM.
    # ------------------------------------------------------------------ #
    meta_proj = {"_id": 1, "candidate_id": 1, "video_id": 1, "views": 1}
    by_cand: dict[str, list[dict]] = {}
    async for meta in db["interviews_youtube_raw"].find(query, meta_proj).sort("views", -1):
        by_cand.setdefault(meta.get("candidate_id") or "", []).append(meta)

    ordered: list[dict] = []
    while any(by_cand.values()):
        for cid in list(by_cand.keys()):
            bucket = by_cand.get(cid) or []
            if bucket:
                ordered.append(bucket.pop(0))

    candidates_seen: set[str] = set()
    sem = asyncio.Semaphore(CONCURRENCY)
    stop_flag = {"stop": False}

    async def _process_one(meta: dict) -> None:
        if stop_flag["stop"]:
            return
        cid = meta.get("candidate_id") or ""
        vid = meta.get("video_id") or ""
        if not cid or not vid:
            return

        async with sem:
            if stop_flag["stop"]:
                return
            if limit is not None and _backfill_state["processed"] >= limit:
                stop_flag["stop"] = True
                return

            candidates_seen.add(cid)
            _backfill_state["last_candidate"] = cid
            _backfill_state["last_video"] = vid
            _backfill_state["processed"] += 1

            # Skip si ya esta analizado
            existing = await db["interview_analyses"].find_one(
                {"candidate_id": cid, "video_id": vid}, {"_id": 1}
            )
            if existing:
                _backfill_state["skipped_existing"] += 1
                return

            raw = await db["interviews_youtube_raw"].find_one({"_id": meta["_id"]})
            if not raw:
                return

            transcript = raw.get("transcript") or ""
            if len(transcript) < MIN_TRANSCRIPT_CHARS:
                _backfill_state["skipped_no_transcript"] += 1
                return

            video_info = _to_video_info(raw)

            try:
                analysis = await analyzer.analyze_interview(video_info, transcript, cid)
            except Exception as e:
                _backfill_state["errors"] += 1
                logger.error(f"[RawBackfill] Error analizando {cid}/{vid}: {e}", exc_info=True)
                return

            if analysis:
                _backfill_state["analyzed"] += 1
                try:
                    await db["interviews_youtube_raw"].update_one(
                        {"_id": raw["_id"]},
                        {
                            "$set": {
                                "analysis": {
                                    "status": "done",
                                    "analyzed_at": analysis.get("analyzed_at"),
                                    "n_positions": len(analysis.get("positions", [])),
                                    "n_promises": len(analysis.get("promises", [])),
                                    "n_attacks": len(analysis.get("opponent_attacks", [])),
                                    "n_contradictions": len(analysis.get("contradictions", [])),
                                    "tone": analysis.get("tone", ""),
                                    "aggressiveness": analysis.get("summary", {}).get("aggressiveness", 0),
                                }
                            }
                        },
                    )
                except Exception as e:
                    logger.warning(f"[RawBackfill] No se pudo marcar raw {vid}: {e}")

    try:
        # Lanzar todos en paralelo bounded por el semaforo
        tasks = [asyncio.create_task(_process_one(m)) for m in ordered]
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
    finally:
        _backfill_state["total_candidates"] = len(candidates_seen)
        _backfill_state["finished_at"] = datetime.now(timezone.utc).isoformat()
        _backfill_state["running"] = False

    logger.info(
        f"[RawBackfill] Done. processed={_backfill_state['processed']} "
        f"analyzed={_backfill_state['analyzed']} "
        f"skipped_existing={_backfill_state['skipped_existing']} "
        f"skipped_no_tx={_backfill_state['skipped_no_transcript']} "
        f"errors={_backfill_state['errors']}"
    )
    return get_backfill_status()
