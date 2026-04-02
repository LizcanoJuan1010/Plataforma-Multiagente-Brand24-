"""
PalomaOS - Electoral Nowcasting.
Daily estimation of voting intention per candidate using social media signals
combined with polling data. Three-phase model: heuristic → Ridge → GBM.
"""
import math
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("nowcasting")

# Weights for heuristic model (Phase 1 — no training required)
HEURISTIC_WEIGHTS = {
    "mention_volume_norm": 0.25,
    "sentiment_ratio": 0.20,
    "presence_score": 0.15,
    "media_share_of_voice": 0.15,
    "official_engagement_rate": 0.10,
    "influencer_support": 0.10,
    "source_diversity": 0.05,
}


class ElectoralNowcaster:
    """Daily electoral prediction using social signals + polling anchoring."""

    async def build_feature_vector(self, candidate_id: str, date_str: str) -> dict:
        """Build a feature vector for a candidate on a given date."""
        from db import get_db
        db = get_db()
        if db is None:
            return {}

        features = {}

        # 1-2. Mention volume + normalized
        try:
            total_mentions = await db["social_comments"].count_documents(
                {"collected_at": {"$regex": f"^{date_str}"}}
            )
            candidate_mentions = await db["social_comments"].count_documents(
                {"collected_at": {"$regex": f"^{date_str}"}, "entities": candidate_id}
            )
            features["mention_volume"] = candidate_mentions
            features["mention_volume_norm"] = (
                candidate_mentions / total_mentions if total_mentions > 0 else 0
            )
        except Exception:
            features["mention_volume"] = 0
            features["mention_volume_norm"] = 0

        # 3-4. Sentiment ratio + positive_pct
        try:
            cursor = db["social_comments"].find(
                {"collected_at": {"$regex": f"^{date_str}"}, "entities": candidate_id},
                {"sentiment": 1},
            )
            comments = await cursor.to_list(length=10000)
            pos = sum(1 for c in comments if c.get("sentiment") == "positive")
            neg = sum(1 for c in comments if c.get("sentiment") == "negative")
            total = len(comments)
            features["sentiment_ratio"] = (pos - neg) / total if total > 0 else 0
            features["positive_pct"] = pos / total if total > 0 else 0
        except Exception:
            features["sentiment_ratio"] = 0
            features["positive_pct"] = 0

        # 5. Presence score
        try:
            ps_doc = await db["presence_scores"].find_one(
                {"candidate_id": candidate_id, "date": date_str}
            )
            features["presence_score"] = (ps_doc or {}).get("score", 0) / 100
        except Exception:
            features["presence_score"] = 0

        # 6-7. Engagement + Reach
        try:
            pipeline = [
                {"$match": {"collected_at": {"$regex": f"^{date_str}"}, "entities": candidate_id}},
                {"$group": {
                    "_id": None,
                    "engagement": {"$sum": "$engagement_score"},
                    "reach": {"$sum": "$reach_estimate"},
                    "platforms": {"$addToSet": "$platform"},
                }},
            ]
            agg = await db["social_comments"].aggregate(pipeline).to_list(length=1)
            if agg:
                features["engagement_total"] = agg[0].get("engagement", 0)
                features["reach_total"] = agg[0].get("reach", 0)
                features["source_diversity"] = len(agg[0].get("platforms", [])) / 7
            else:
                features["engagement_total"] = 0
                features["reach_total"] = 0
                features["source_diversity"] = 0
        except Exception:
            features["engagement_total"] = 0
            features["reach_total"] = 0
            features["source_diversity"] = 0

        # 8-9. Media share of voice + sentiment (from Feature 4)
        try:
            media_doc = await db["media_analysis"].find_one({"date": date_str})
            if media_doc:
                cand_data = media_doc.get("candidates", {}).get(candidate_id, {})
                features["media_share_of_voice"] = cand_data.get("share_of_voice", 0) / 100
                ms = cand_data.get("media_sentiment", {})
                ms_total = ms.get("positive", 0) + ms.get("negative", 0) + ms.get("neutral", 0)
                features["media_sentiment"] = (
                    (ms.get("positive", 0) - ms.get("negative", 0)) / ms_total
                    if ms_total > 0 else 0
                )
            else:
                features["media_share_of_voice"] = 0
                features["media_sentiment"] = 0
        except Exception:
            features["media_share_of_voice"] = 0
            features["media_sentiment"] = 0

        # 10. Official engagement rate (from Feature 2)
        try:
            eng_doc = await db["candidate_engagement_daily"].find_one(
                {"candidate_id": candidate_id, "date": date_str},
                sort=[("avg_engagement_rate", -1)],
            )
            features["official_engagement_rate"] = min(
                (eng_doc or {}).get("avg_engagement_rate", 0) / 10, 1.0
            )
        except Exception:
            features["official_engagement_rate"] = 0

        # 11. Influencer support (from Feature 1)
        try:
            pipeline = [
                {"$match": {"candidate_id": candidate_id, "date": date_str}},
                {"$group": {"_id": None, "avg_score": {"$avg": "$score"}}},
            ]
            agg = await db["influencer_scores"].aggregate(pipeline).to_list(length=1)
            features["influencer_support"] = (agg[0]["avg_score"] / 100) if agg else 0
        except Exception:
            features["influencer_support"] = 0

        return features

    async def predict(self, date_str: str | None = None) -> dict:
        """Generate electoral nowcast prediction for all candidates."""
        from db import get_db
        from handlers.social_media_handler import CANDIDATE_IDS, POLITICAL_ENTITIES

        db = get_db()
        today = date_str or datetime.now(timezone.utc).strftime("%Y-%m-%d")

        # Determine model phase
        model_version = "heuristic_v1"
        polling_count = 0
        if db is not None:
            try:
                polling_count = await db["polling_data"].count_documents({})
            except Exception:
                pass

        # Build feature vectors for all candidates
        candidate_features: dict[str, dict] = {}
        for cid in CANDIDATE_IDS:
            features = await self.build_feature_vector(cid, today)
            candidate_features[cid] = features

        # --- Phase 1: Heuristic Weighted Sum ---
        signal_strengths: dict[str, float] = {}
        for cid, features in candidate_features.items():
            signal = 0.0
            for feature_name, weight in HEURISTIC_WEIGHTS.items():
                val = features.get(feature_name, 0)
                # Normalize: sentiment_ratio is -1 to 1, map to 0-1
                if feature_name == "sentiment_ratio":
                    val = (val + 1) / 2
                signal += val * weight
            signal_strengths[cid] = max(0, signal)

        # Normalize signals to sum to 1
        total_signal = sum(signal_strengths.values())
        if total_signal > 0:
            for cid in signal_strengths:
                signal_strengths[cid] /= total_signal

        # --- Anchoring with polling data ---
        polling_anchor = {"source": None, "date": None, "blend_ratio": 0.0}
        poll_shares: dict[str, float] = {}

        if db is not None and polling_count > 0:
            try:
                latest_poll = await db["polling_data"].find_one(
                    {}, sort=[("date", -1)]
                )
                if latest_poll:
                    poll_date = latest_poll.get("date", "")
                    days_old = (datetime.now(timezone.utc) - datetime.strptime(poll_date, "%Y-%m-%d").replace(tzinfo=timezone.utc)).days
                    if days_old <= 14:
                        polling_anchor = {
                            "source": latest_poll.get("source", "unknown"),
                            "date": poll_date,
                            "blend_ratio": 0.6,
                        }
                        for entry in latest_poll.get("candidates", []):
                            poll_shares[entry["candidate_id"]] = entry["percentage"]
            except Exception:
                pass

        # Blend signals with polling
        blend = polling_anchor["blend_ratio"]
        predictions = []
        for cid in CANDIDATE_IDS:
            signal_share = signal_strengths.get(cid, 0) * 100
            poll_share = poll_shares.get(cid, signal_share)

            vote_share = blend * poll_share + (1 - blend) * signal_share

            # Confidence interval (wider without polling anchor)
            ci_width = 3.0 if blend > 0 else 5.0

            entity = POLITICAL_ENTITIES.get(cid, {})
            predictions.append({
                "candidate_id": cid,
                "candidate_name": entity.get("label", cid),
                "vote_share": round(vote_share, 1),
                "confidence_low": round(max(0, vote_share - ci_width), 1),
                "confidence_high": round(min(100, vote_share + ci_width), 1),
                "signal_strength": round(signal_strengths.get(cid, 0), 4),
                "features": {k: round(v, 4) if isinstance(v, float) else v
                             for k, v in candidate_features.get(cid, {}).items()},
            })

        # Sort by vote_share DESC
        predictions.sort(key=lambda p: p["vote_share"], reverse=True)

        # Normalize vote_shares to sum to 100
        total_vs = sum(p["vote_share"] for p in predictions)
        if total_vs > 0 and abs(total_vs - 100) > 1:
            for p in predictions:
                p["vote_share"] = round(p["vote_share"] / total_vs * 100, 1)
                p["confidence_low"] = round(max(0, p["vote_share"] - ci_width), 1)
                p["confidence_high"] = round(min(100, p["vote_share"] + ci_width), 1)

        result = {
            "date": today,
            "model_version": model_version,
            "predictions": predictions,
            "polling_anchor": polling_anchor,
            "computed_at": datetime.now(timezone.utc).isoformat(),
        }

        # Store prediction
        if db is not None:
            try:
                await db["nowcast_predictions"].update_one(
                    {"date": today},
                    {"$set": result},
                    upsert=True,
                )
            except Exception as e:
                logger.error(f"[Nowcast] Error storing prediction: {e}")

        logger.info(
            f"[Nowcast] Prediction for {today}: "
            f"{predictions[0]['candidate_name']}={predictions[0]['vote_share']}% "
            f"(model={model_version}, polls={polling_count})"
        )
        return result
