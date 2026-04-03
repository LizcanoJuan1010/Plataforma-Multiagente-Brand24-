"""
PalomaOS - Presence Score Calculator.
Computes a 0-100 score per candidate based on mention volume, reach,
sentiment, engagement, and source diversity. Inspired by Brand24.
"""
import math
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("presence_score")


class PresenceScoreCalculator:
    """Calculates a composite presence score (0-100) for each candidate."""

    # Weight for each sub-score component
    WEIGHTS = {
        "mention_volume": 0.30,
        "reach": 0.25,
        "sentiment_ratio": 0.20,
        "engagement_rate": 0.15,
        "source_diversity": 0.10,
    }

    # Baselines for log-scaling (tuned for Colombian political context)
    MENTION_BASELINE = 50      # ~50 mentions/day is "average"
    REACH_BASELINE = 10_000    # ~10k reach/day is "average"
    ENGAGEMENT_BASELINE = 100  # ~100 engagement score/day is "average"
    MAX_PLATFORMS = 7          # twitter, youtube, facebook, instagram, linkedin, tiktok, news

    @classmethod
    def calculate(
        cls,
        mentions: int,
        total_reach: int,
        positive_count: int,
        negative_count: int,
        neutral_count: int,
        total_engagement: int,
        platform_count: int,
    ) -> dict:
        """Calculate presence score and return score + components breakdown."""
        total = positive_count + negative_count + neutral_count

        # 1. Mention volume (log-scaled, 0-100)
        mention_score = min(100, cls._log_scale(mentions, cls.MENTION_BASELINE))

        # 2. Reach (log-scaled, 0-100)
        reach_score = min(100, cls._log_scale(total_reach, cls.REACH_BASELINE))

        # 3. Sentiment ratio: (positive - negative) / total, mapped to 0-100
        if total > 0:
            net_sentiment = (positive_count - negative_count) / total  # -1 to 1
            sentiment_score = (net_sentiment + 1) / 2 * 100  # 0-100
        else:
            sentiment_score = 50  # neutral default

        # 4. Engagement rate (avg engagement per mention, log-scaled)
        avg_engagement = total_engagement / max(mentions, 1)
        engagement_score = min(100, cls._log_scale(avg_engagement, cls.ENGAGEMENT_BASELINE / cls.MENTION_BASELINE))

        # 5. Source diversity (platforms / max_platforms * 100)
        diversity_score = min(100, (platform_count / cls.MAX_PLATFORMS) * 100)

        # Weighted composite
        composite = (
            mention_score * cls.WEIGHTS["mention_volume"]
            + reach_score * cls.WEIGHTS["reach"]
            + sentiment_score * cls.WEIGHTS["sentiment_ratio"]
            + engagement_score * cls.WEIGHTS["engagement_rate"]
            + diversity_score * cls.WEIGHTS["source_diversity"]
        )

        score = max(0, min(100, round(composite)))

        return {
            "score": score,
            "components": {
                "mention_volume": round(mention_score, 1),
                "reach": round(reach_score, 1),
                "sentiment_ratio": round(sentiment_score, 1),
                "engagement_rate": round(engagement_score, 1),
                "source_diversity": round(diversity_score, 1),
            },
        }

    @staticmethod
    def _log_scale(value: float, baseline: float) -> float:
        """Log-scale a value relative to a baseline, producing 0-100 range.
        baseline maps to ~50, 10x baseline maps to ~100."""
        if value <= 0:
            return 0
        return min(100, (math.log1p(value) / math.log1p(baseline)) * 50)


async def compute_and_store_presence_scores(comments: list[dict], candidate_ids: list[str]):
    """Compute presence scores for all candidates from today's comments and store in MongoDB."""
    from db import get_db

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    db = get_db()
    calculator = PresenceScoreCalculator()
    results = {}

    for candidate_id in candidate_ids:
        candidate_comments = [
            c for c in comments
            if candidate_id in c.get("entities", [])
        ]

        if not candidate_comments:
            continue

        mentions = len(candidate_comments)
        total_reach = sum(c.get("reach_estimate", 0) for c in candidate_comments)
        positive = sum(1 for c in candidate_comments if c.get("sentiment") == "positive")
        negative = sum(1 for c in candidate_comments if c.get("sentiment") == "negative")
        neutral = sum(1 for c in candidate_comments if c.get("sentiment") == "neutral")
        total_engagement = sum(c.get("engagement_score", 0) for c in candidate_comments)
        platforms = set(c.get("platform", "unknown") for c in candidate_comments)

        result = calculator.calculate(
            mentions=mentions,
            total_reach=total_reach,
            positive_count=positive,
            negative_count=negative,
            neutral_count=neutral,
            total_engagement=total_engagement,
            platform_count=len(platforms),
        )

        doc = {
            "candidate_id": candidate_id,
            "date": today,
            "score": result["score"],
            "components": result["components"],
            "mentions": mentions,
            "reach": total_reach,
            "engagement": total_engagement,
            "computed_at": datetime.now(timezone.utc).isoformat(),
        }

        results[candidate_id] = doc

        if db is not None:
            try:
                await db["presence_scores"].update_one(
                    {"candidate_id": candidate_id, "date": today},
                    {"$set": doc},
                    upsert=True,
                )
            except Exception as e:
                logger.error(f"[PresenceScore] Error storing for {candidate_id}: {e}")

    logger.info(f"[PresenceScore] Computed for {len(results)} candidates")
    return results
