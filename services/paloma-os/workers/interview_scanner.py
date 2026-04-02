"""
PalomaOS - Interview Scanner Worker.
Background task that periodically scans YouTube for new candidate interviews.
Runs every 6 hours, cycling through all candidates with priority weighting.
"""
import asyncio
from datetime import datetime, timezone

from logger import get_logger

logger = get_logger("interview_scanner")

# Scan every 6 hours (4 times/day)
SCAN_INTERVAL = 6 * 3600

# Priority candidates get more videos analyzed per cycle
CANDIDATE_PRIORITY = {
    "paloma_valencia": 10,
    "abelardo_espriella": 8,
    "ivan_cepeda": 8,
    "pipe_cordoba": 8,
}
DEFAULT_MAX_INTERVIEWS = 5

_scanner_state = {
    "last_scan_at": None,
    "running": False,
    "total_analyzed": 0,
    "last_candidate": None,
    "errors": 0,
    "cycle_count": 0,
}


def get_interview_scanner_status() -> dict:
    return dict(_scanner_state)


async def interview_scanner_loop():
    """Background task: scan YouTube for candidate interviews periodically."""
    logger.info(f"[InterviewScanner] Started (interval: {SCAN_INTERVAL}s = {SCAN_INTERVAL // 3600}h)")
    await asyncio.sleep(120)  # Wait for DB and APIs to initialize

    consecutive_errors = 0

    while True:
        try:
            _scanner_state["running"] = True
            _scanner_state["cycle_count"] += 1
            analyzed = await _scan_all_candidates()
            _scanner_state["total_analyzed"] += analyzed
            _scanner_state["last_scan_at"] = datetime.now(timezone.utc).isoformat()
            consecutive_errors = 0
            logger.info(f"[InterviewScanner] Cycle #{_scanner_state['cycle_count']} complete: {analyzed} new analyses")
        except asyncio.CancelledError:
            logger.info("[InterviewScanner] Shutting down...")
            break
        except Exception as e:
            consecutive_errors += 1
            backoff = min(300 * (2 ** consecutive_errors), 7200)  # max 2h backoff
            _scanner_state["errors"] += 1
            logger.error(f"[InterviewScanner] Error (#{consecutive_errors}, backoff {backoff}s): {e}", exc_info=True)
            await asyncio.sleep(backoff)
            continue
        finally:
            _scanner_state["running"] = False

        await asyncio.sleep(SCAN_INTERVAL)


async def _scan_all_candidates():
    """Scan all candidates for new interviews. Returns total new analyses."""
    from handlers.social_media_handler import CANDIDATE_IDS, POLITICAL_ENTITIES
    from features.youtube_interviews import InterviewAnalyzer

    analyzer = InterviewAnalyzer()
    total_new = 0

    for candidate_id in CANDIDATE_IDS:
        entity = POLITICAL_ENTITIES.get(candidate_id, {})
        candidate_name = entity.get("label", candidate_id)
        max_interviews = CANDIDATE_PRIORITY.get(candidate_id, DEFAULT_MAX_INTERVIEWS)

        _scanner_state["last_candidate"] = candidate_id

        try:
            results = await analyzer.run_full_pipeline(
                candidate_id, candidate_name, max_interviews=max_interviews
            )
            total_new += len(results)
        except Exception as e:
            logger.error(f"[InterviewScanner] Error for {candidate_id}: {e}")

        # Pause between candidates to avoid API rate limits
        await asyncio.sleep(10)

    return total_new
