"""
PalomaOS - Media Analysis & Agenda Setting Analyzer.
Monitors traditional media coverage per candidate and correlates
with social media conversation to determine who sets the agenda.
"""
import numpy as np
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("media_analysis")

# Known news sources for share-of-voice breakdown
NEWS_SOURCES = [
    "eltiempo", "semana", "rcn", "caracol", "elespectador",
    "bluradio", "wradio", "lasillavacia", "las2orillas",
    "razonpublica", "colombiacheck", "google_news", "other",
]


def _classify_news_source(url: str, source_field: str = "") -> str:
    """Classify a news item into a known source bucket."""
    text = (url + " " + source_field).lower()
    if "eltiempo" in text:
        return "eltiempo"
    if "semana" in text:
        return "semana"
    if "rcn" in text or "rcnradio" in text:
        return "rcn"
    if "caracol" in text:
        return "caracol"
    if "elespectador" in text:
        return "elespectador"
    if "bluradio" in text or "blu" in text:
        return "bluradio"
    if "wradio" in text:
        return "wradio"
    if "lasillavacia" in text:
        return "lasillavacia"
    if "las2orillas" in text:
        return "las2orillas"
    if "razonpublica" in text:
        return "razonpublica"
    if "colombiacheck" in text:
        return "colombiacheck"
    if "news.google" in text or "google.com/rss" in text:
        return "google_news"
    return "other"


class AgendaSettingAnalyzer:
    """Analyzes media coverage and computes agenda-setting correlations."""

    async def compute_daily_media_analysis(self, date_str: str | None = None) -> dict | None:
        """Compute media analysis for a given date (default: today).

        Reads from monitor_items (RSS news) and social_comments (news-type),
        detects entities, computes share of voice, sentiment, and agenda correlations.
        """
        from db import get_db
        from handlers.social_media_handler import detect_entities, POLITICAL_ENTITIES, CANDIDATE_IDS

        db = get_db()
        if db is None:
            logger.warning("[MediaAnalysis] No MongoDB connection, skipping")
            return None

        today = date_str or datetime.now(timezone.utc).strftime("%Y-%m-%d")

        # --- 1. Collect media items ---
        media_items = []

        # From monitor_items (RSS collected by workers/monitor.py)
        try:
            cursor = db["monitor_items"].find(
                {"collected_at": {"$regex": f"^{today}"}},
                {"_id": 0, "title": 1, "text": 1, "url": 1, "source": 1, "collected_at": 1},
            )
            monitor_docs = await cursor.to_list(length=5000)
            for doc in monitor_docs:
                media_items.append({
                    "title": doc.get("title", ""),
                    "text": doc.get("text", ""),
                    "url": doc.get("url", ""),
                    "source": doc.get("source", ""),
                    "collected_at": doc.get("collected_at", ""),
                    "origin": "monitor",
                })
        except Exception as e:
            logger.error(f"[MediaAnalysis] Error reading monitor_items: {e}")

        # From social_comments with news/blog platform
        try:
            cursor = db["social_comments"].find(
                {
                    "collected_at": {"$regex": f"^{today}"},
                    "$or": [
                        {"source_type": "news"},
                        {"platform": {"$in": ["news", "blog"]}},
                    ],
                },
                {"_id": 0, "text": 1, "url": 1, "platform": 1, "news_source": 1,
                 "sentiment": 1, "entities": 1, "collected_at": 1, "author": 1},
            )
            news_comments = await cursor.to_list(length=5000)
            for doc in news_comments:
                media_items.append({
                    "title": doc.get("text", "")[:200],
                    "text": doc.get("text", ""),
                    "url": doc.get("url", ""),
                    "source": doc.get("news_source", ""),
                    "collected_at": doc.get("collected_at", ""),
                    "sentiment": doc.get("sentiment"),
                    "entities": doc.get("entities", []),
                    "origin": "social_comment",
                })
        except Exception as e:
            logger.error(f"[MediaAnalysis] Error reading social_comments: {e}")

        if not media_items:
            logger.info(f"[MediaAnalysis] No media items found for {today}")
            return None

        # --- 2. Entity detection + source classification ---
        for item in media_items:
            if not item.get("entities"):
                combined_text = f"{item.get('title', '')} {item.get('text', '')}"
                item["entities"] = detect_entities(combined_text)
            item["news_source"] = _classify_news_source(
                item.get("url", ""), item.get("source", "")
            )

        total_media = len(media_items)

        # --- 3. Share of voice per candidate ---
        candidates_data: dict[str, dict] = {}

        for cid in CANDIDATE_IDS:
            cid_items = [it for it in media_items if cid in it.get("entities", [])]
            mentions = len(cid_items)

            # Sentiment breakdown
            pos = sum(1 for it in cid_items if it.get("sentiment") == "positive")
            neg = sum(1 for it in cid_items if it.get("sentiment") == "negative")
            neu = mentions - pos - neg

            # By source breakdown
            by_source: dict[str, int] = {}
            for it in cid_items:
                src = it.get("news_source", "other")
                by_source[src] = by_source.get(src, 0) + 1

            candidates_data[cid] = {
                "media_mentions": mentions,
                "share_of_voice": round(mentions / total_media * 100, 2) if total_media > 0 else 0,
                "media_sentiment": {"positive": pos, "negative": neg, "neutral": neu},
                "by_source": by_source,
                "label": POLITICAL_ENTITIES.get(cid, {}).get("label", cid),
            }

        # --- 4. Agenda correlation (media vs social, hourly time series) ---
        agenda_correlations = await self._compute_agenda_correlations(db, CANDIDATE_IDS, today)

        # --- 5. Store result ---
        doc = {
            "date": today,
            "candidates": candidates_data,
            "agenda_correlations": agenda_correlations,
            "total_media_items": total_media,
            "computed_at": datetime.now(timezone.utc).isoformat(),
        }

        try:
            await db["media_analysis"].update_one(
                {"date": today},
                {"$set": doc},
                upsert=True,
            )
        except Exception as e:
            logger.error(f"[MediaAnalysis] Error storing analysis: {e}")

        logger.info(
            f"[MediaAnalysis] Computed for {today}: {total_media} media items, "
            f"{len([c for c in candidates_data.values() if c['media_mentions'] > 0])} candidates with coverage"
        )
        return doc

    async def _compute_agenda_correlations(
        self, db, candidate_ids: list[str], date_str: str, window_hours: int = 72
    ) -> list[dict]:
        """Compute cross-correlation between media and social mention time series.

        Positive lag = media leads (media_first), negative lag = social leads (social_first).
        """
        from handlers.social_media_handler import detect_entities

        cutoff = datetime.now(timezone.utc) - timedelta(hours=window_hours)
        cutoff_iso = cutoff.isoformat()

        # Fetch media items (news/blog) in window
        try:
            cursor = db["social_comments"].find(
                {
                    "collected_at": {"$gte": cutoff_iso},
                    "$or": [
                        {"source_type": "news"},
                        {"platform": {"$in": ["news", "blog"]}},
                    ],
                },
                {"_id": 0, "entities": 1, "collected_at": 1},
            )
            media_docs = await cursor.to_list(length=10000)
        except Exception:
            media_docs = []

        # Fetch social items (non-news) in window
        try:
            cursor = db["social_comments"].find(
                {
                    "collected_at": {"$gte": cutoff_iso},
                    "source_type": {"$ne": "news"},
                    "platform": {"$nin": ["news", "blog"]},
                },
                {"_id": 0, "entities": 1, "collected_at": 1},
            )
            social_docs = await cursor.to_list(length=10000)
        except Exception:
            social_docs = []

        if not media_docs or not social_docs:
            return []

        correlations = []
        for cid in candidate_ids:
            # Build hourly time series
            media_ts = self._build_hourly_series(
                [d for d in media_docs if cid in d.get("entities", [])],
                cutoff, window_hours,
            )
            social_ts = self._build_hourly_series(
                [d for d in social_docs if cid in d.get("entities", [])],
                cutoff, window_hours,
            )

            # Skip if either series is all zeros
            if np.sum(media_ts) == 0 or np.sum(social_ts) == 0:
                continue

            # Normalize
            media_norm = media_ts - np.mean(media_ts)
            social_norm = social_ts - np.mean(social_ts)

            std_product = np.std(media_norm) * np.std(social_norm)
            if std_product == 0:
                continue

            # Cross-correlation
            xcorr = np.correlate(media_norm, social_norm, mode="full")
            xcorr = xcorr / (len(media_ts) * std_product)

            # Find lag with max correlation
            lags = np.arange(-(window_hours - 1), window_hours)
            max_idx = np.argmax(xcorr)
            best_lag = int(lags[max_idx])
            max_corr = float(xcorr[max_idx])

            # Determine agenda origin
            if best_lag > 2:
                origin = "media_first"
            elif best_lag < -2:
                origin = "social_first"
            else:
                origin = "simultaneous"

            correlations.append({
                "candidate_id": cid,
                "max_correlation": round(max_corr, 3),
                "lag_hours": best_lag,
                "agenda_origin": origin,
            })

        return correlations

    @staticmethod
    def _build_hourly_series(docs: list[dict], start: datetime, hours: int) -> np.ndarray:
        """Build an hourly count array from documents with collected_at timestamps."""
        series = np.zeros(hours, dtype=float)
        for doc in docs:
            ts_str = doc.get("collected_at", "")
            if not ts_str:
                continue
            try:
                ts = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                delta_hours = (ts - start).total_seconds() / 3600
                idx = int(delta_hours)
                if 0 <= idx < hours:
                    series[idx] += 1
            except (ValueError, TypeError):
                continue
        return series
