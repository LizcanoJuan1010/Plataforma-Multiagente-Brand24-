"""
PalomaOS - Influencer Score Calculator.
Computes a 0-100 composite score per author×candidate pair based on
engagement power, reach, mention frequency, follower authority,
and platform diversity. Replaces simple follower_count ranking.
"""
import math
from datetime import datetime, timezone

from logger import get_logger

logger = get_logger("influencer_score")


class InfluencerScoreCalculator:
    """Calculates a composite influencer score (0-100) for each author×candidate pair."""

    WEIGHTS = {
        "engagement_power": 0.30,
        "reach": 0.25,
        "mention_frequency": 0.20,
        "follower_authority": 0.15,
        "platform_diversity": 0.10,
    }

    # Baselines tuned for Colombian political context
    ENGAGEMENT_BASELINE = 200       # ~200 engagement score/day is "average" influencer
    REACH_BASELINE = 50_000         # ~50k reach is "average" influencer
    MENTION_BASELINE = 10           # ~10 mentions/day about a candidate is "average"
    FOLLOWER_BASELINE = 100_000     # ~100k followers is "average" political influencer
    MAX_PLATFORMS = 7               # twitter, youtube, facebook, instagram, linkedin, tiktok, news

    @classmethod
    def calculate(
        cls,
        total_engagement: int,
        total_reach: int,
        mention_count: int,
        follower_count: int,
        platform_count: int,
    ) -> dict:
        """Calculate influencer score and return score + components breakdown."""

        # 1. Engagement power (log-scaled, 0-100)
        engagement_score = min(100, cls._log_scale(total_engagement, cls.ENGAGEMENT_BASELINE))

        # 2. Reach (log-scaled, 0-100)
        reach_score = min(100, cls._log_scale(total_reach, cls.REACH_BASELINE))

        # 3. Mention frequency (log-scaled, 0-100)
        mention_score = min(100, cls._log_scale(mention_count, cls.MENTION_BASELINE))

        # 4. Follower authority (log-scaled, 0-100)
        follower_score = min(100, cls._log_scale(follower_count, cls.FOLLOWER_BASELINE))

        # 5. Platform diversity (linear, 0-100)
        diversity_score = min(100, (platform_count / cls.MAX_PLATFORMS) * 100)

        # Weighted composite
        composite = (
            engagement_score * cls.WEIGHTS["engagement_power"]
            + reach_score * cls.WEIGHTS["reach"]
            + mention_score * cls.WEIGHTS["mention_frequency"]
            + follower_score * cls.WEIGHTS["follower_authority"]
            + diversity_score * cls.WEIGHTS["platform_diversity"]
        )

        score = max(0, min(100, round(composite)))

        return {
            "score": score,
            "components": {
                "engagement_power": round(engagement_score, 1),
                "reach": round(reach_score, 1),
                "mention_frequency": round(mention_score, 1),
                "follower_authority": round(follower_score, 1),
                "platform_diversity": round(diversity_score, 1),
            },
        }

    @staticmethod
    def _log_scale(value: float, baseline: float) -> float:
        """Log-scale a value relative to a baseline, producing 0-100 range.
        baseline maps to ~50, 10x baseline maps to ~100."""
        if value <= 0:
            return 0
        return min(100, (math.log1p(value) / math.log1p(baseline)) * 50)


async def compute_and_store_influencer_scores(
    comments: list[dict], candidate_ids: list[str]
) -> dict[str, list[dict]]:
    """Compute influencer scores for all author×candidate pairs and store in MongoDB.

    Returns {candidate_id: [top_50_influencer_docs]} for embedding in sentiment aggregate.
    """
    from db import get_db

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    db = get_db()
    calculator = InfluencerScoreCalculator()
    results: dict[str, list[dict]] = {}

    for candidate_id in candidate_ids:
        candidate_comments = [
            c for c in comments
            if candidate_id in c.get("entities", [])
        ]

        if not candidate_comments:
            continue

        # Group by author
        author_stats: dict[str, dict] = {}
        for c in candidate_comments:
            author = c.get("author", "?")
            if author in ("?", "desconocido", ""):
                continue

            if author not in author_stats:
                author_stats[author] = {
                    "author": author,
                    "total_engagement": 0,
                    "total_reach": 0,
                    "mention_count": 0,
                    "follower_count": 0,
                    "platforms": set(),
                    "sentiment_sum": 0.0,
                }

            stats = author_stats[author]
            stats["mention_count"] += 1
            stats["total_engagement"] += c.get("engagement_score", 0) or 0
            stats["total_reach"] += c.get("reach_estimate", 0) or 0
            stats["platforms"].add(c.get("platform", "unknown"))

            # Keep highest follower count seen
            fc = c.get("follower_count", 0) or 0
            if fc > stats["follower_count"]:
                stats["follower_count"] = fc

            # Accumulate sentiment for averaging
            ss = c.get("sentiment_score", 0) or 0
            stats["sentiment_sum"] += ss

        # Compute scores
        scored_influencers = []
        for author, stats in author_stats.items():
            result = calculator.calculate(
                total_engagement=stats["total_engagement"],
                total_reach=stats["total_reach"],
                mention_count=stats["mention_count"],
                follower_count=stats["follower_count"],
                platform_count=len(stats["platforms"]),
            )

            platforms_list = sorted(stats["platforms"])
            # Primary platform = most mentioned (we track via comments)
            platform_counts: dict[str, int] = {}
            for c in candidate_comments:
                if c.get("author") == author:
                    p = c.get("platform", "unknown")
                    platform_counts[p] = platform_counts.get(p, 0) + 1
            primary_platform = max(platform_counts, key=platform_counts.get) if platform_counts else "unknown"

            avg_sentiment = (
                stats["sentiment_sum"] / stats["mention_count"]
                if stats["mention_count"] > 0
                else 0.0
            )

            doc = {
                "author": author,
                "candidate_id": candidate_id,
                "date": today,
                "score": result["score"],
                "components": result["components"],
                "mention_count": stats["mention_count"],
                "total_engagement": stats["total_engagement"],
                "total_reach": stats["total_reach"],
                "follower_count": stats["follower_count"],
                "platforms": platforms_list,
                "primary_platform": primary_platform,
                "avg_sentiment": round(avg_sentiment, 3),
                "computed_at": datetime.now(timezone.utc).isoformat(),
            }

            scored_influencers.append(doc)

            # Store in MongoDB
            if db is not None:
                try:
                    await db["influencer_scores"].update_one(
                        {"author": author, "candidate_id": candidate_id, "date": today},
                        {"$set": doc},
                        upsert=True,
                    )
                except Exception as e:
                    logger.error(f"[InfluencerScore] Error storing for {author}/{candidate_id}: {e}")

        # Sort by score DESC, keep top 50
        scored_influencers.sort(key=lambda x: x["score"], reverse=True)
        results[candidate_id] = scored_influencers[:50]

    total_stored = sum(len(v) for v in results.values())
    logger.info(f"[InfluencerScore] Computed for {len(results)} candidates, {total_stored} influencers")
    return results
