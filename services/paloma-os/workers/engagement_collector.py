"""
PalomaOS - Candidate Official Engagement Collector.
Fetches posts from candidate official accounts and tracks engagement metrics.
Runs as background task, separate from the mention collection loop.
"""
import asyncio
from datetime import datetime, timezone, timedelta

from logger import get_logger
from config import ENGAGEMENT_POLL_INTERVAL
from core.monitoring_subjects import get_official_accounts

logger = get_logger("engagement_collector")

_engagement_state = {
    "last_collection_at": None,
    "running": False,
    "total_posts_collected": 0,
    "errors": 0,
}


def get_engagement_status() -> dict:
    return dict(_engagement_state)


async def engagement_collection_loop():
    """Background task: collect candidate official content every ENGAGEMENT_POLL_INTERVAL."""
    logger.info(f"[Engagement] Collection loop started (interval: {ENGAGEMENT_POLL_INTERVAL}s)")
    await asyncio.sleep(45)  # Wait for APIs and DB to initialize
    consecutive_errors = 0

    while True:
        try:
            _engagement_state["running"] = True
            await _collect_all_candidate_engagement()
            _engagement_state["last_collection_at"] = datetime.now(timezone.utc).isoformat()
            consecutive_errors = 0
        except asyncio.CancelledError:
            logger.info("[Engagement] Worker shutting down...")
            break
        except Exception as e:
            consecutive_errors += 1
            backoff = min(60 * (2 ** consecutive_errors), 3600)
            logger.error(f"[Engagement] Error (#{consecutive_errors}, backoff {backoff}s): {e}", exc_info=True)
            _engagement_state["errors"] += 1
            await asyncio.sleep(backoff)
            continue
        finally:
            _engagement_state["running"] = False

        await asyncio.sleep(ENGAGEMENT_POLL_INTERVAL)


async def _collect_all_candidate_engagement():
    """Collect posts from all candidate official accounts."""
    from db import get_db
    db = get_db()
    if db is None:
        logger.warning("[Engagement] No MongoDB connection, skipping")
        return

    total = 0
    for candidate_id, accounts in get_official_accounts().items():
        try:
            # Twitter
            if accounts.get("twitter"):
                posts = await _collect_twitter_official(candidate_id, accounts["twitter"])
                await _store_engagement_posts(db, posts)
                total += len(posts)

            # YouTube
            if accounts.get("youtube_channel"):
                posts = await _collect_youtube_official(candidate_id, accounts["youtube_channel"])
                await _store_engagement_posts(db, posts)
                total += len(posts)

            # Facebook (limited — requires page token for full data)
            if accounts.get("facebook_page"):
                posts = await _collect_facebook_official(candidate_id, accounts["facebook_page"])
                await _store_engagement_posts(db, posts)
                total += len(posts)

            await asyncio.sleep(2)  # Rate limit between candidates
        except Exception as e:
            logger.error(f"[Engagement] Error collecting for {candidate_id}: {e}")

    # Compute daily aggregates
    await _compute_daily_engagement_aggregates(db)

    _engagement_state["total_posts_collected"] += total
    logger.info(f"[Engagement] Collected {total} posts from official accounts")


async def _collect_twitter_official(candidate_id: str, username: str) -> list[dict]:
    """Fetch recent tweets from a candidate's official Twitter account."""
    try:
        from clients.twitter_client import twitter_api_client
    except ImportError:
        return []

    if not twitter_api_client.is_configured:
        return []

    try:
        result = await twitter_api_client.get_user_tweets(username, max_results=20)
        posts = []
        for tweet in result.get("tweets", []):
            tweet_id = tweet.get("id", "")
            text = tweet.get("text", "")

            # Extract engagement metrics (TwitterAPI.io field names)
            likes = tweet.get("likeCount") or tweet.get("like_count") or 0
            shares = tweet.get("retweetCount") or tweet.get("retweet_count") or 0
            comments = tweet.get("replyCount") or tweet.get("reply_count") or 0
            views = tweet.get("viewCount") or tweet.get("view_count") or 0
            total_interactions = likes + shares + comments
            engagement_rate = (total_interactions / views * 100) if views > 0 else 0

            # Determine post type
            post_type = "tweet"
            if text.startswith("RT @"):
                post_type = "retweet"
            elif tweet.get("media"):
                post_type = "media"

            created_at = tweet.get("createdAt") or tweet.get("created_at") or ""

            posts.append({
                "candidate_id": candidate_id,
                "platform": "twitter",
                "post_id": f"tw_{tweet_id}",
                "post_url": f"https://x.com/{username}/status/{tweet_id}",
                "text": text[:500],
                "post_type": post_type,
                "published_at": created_at,
                "collected_at": datetime.now(timezone.utc).isoformat(),
                "metrics": {
                    "likes": likes,
                    "shares": shares,
                    "comments": comments,
                    "views": views,
                    "engagement_rate": round(engagement_rate, 2),
                },
                "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            })
        return posts
    except Exception as e:
        logger.error(f"[Engagement] Twitter error for {candidate_id}/{username}: {e}")
        return []


async def _collect_youtube_official(candidate_id: str, channel_id: str) -> list[dict]:
    """Fetch recent videos from a candidate's YouTube channel.

    Usa rotacion de keys (core/youtube_keys): si la primera se agota
    (quotaExceeded), intenta con la siguiente sin interrumpir el ciclo.
    """
    try:
        from core.youtube_keys import execute_with_rotation, get_manager
    except ImportError:
        return []
    if not get_manager()._keys:
        return []

    loop = asyncio.get_running_loop()
    posts = []

    try:
        published_after = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")

        def _do_search(yt):
            return yt.search().list(
                part="snippet",
                channelId=channel_id,
                order="date",
                maxResults=10,
                type="video",
                publishedAfter=published_after,
            ).execute()

        response = await loop.run_in_executor(
            None,
            lambda: execute_with_rotation(_do_search),
        )
        if response is None:
            # Todas las keys agotadas; no logueamos por canal para no spam
            return []

        video_ids = [
            item["id"]["videoId"]
            for item in response.get("items", [])
            if item.get("id", {}).get("videoId")
        ]

        if not video_ids:
            return []

        # Get video statistics (tambien con rotacion)
        def _do_stats(yt):
            return yt.videos().list(
                part="statistics,snippet",
                id=",".join(video_ids),
            ).execute()

        stats_response = await loop.run_in_executor(
            None,
            lambda: execute_with_rotation(_do_stats),
        )
        if stats_response is None:
            return []

        for item in stats_response.get("items", []):
            vid = item["id"]
            stats = item.get("statistics", {})
            snippet = item.get("snippet", {})
            views = int(stats.get("viewCount", 0))
            likes = int(stats.get("likeCount", 0))
            comments_count = int(stats.get("commentCount", 0))
            total = likes + comments_count
            engagement_rate = (total / views * 100) if views > 0 else 0

            posts.append({
                "candidate_id": candidate_id,
                "platform": "youtube",
                "post_id": f"yt_{vid}",
                "post_url": f"https://youtube.com/watch?v={vid}",
                "text": snippet.get("title", "")[:500],
                "post_type": "video",
                "published_at": snippet.get("publishedAt", ""),
                "collected_at": datetime.now(timezone.utc).isoformat(),
                "metrics": {
                    "likes": likes,
                    "shares": 0,  # YouTube API does not expose share count
                    "comments": comments_count,
                    "views": views,
                    "engagement_rate": round(engagement_rate, 2),
                },
                "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            })
    except Exception as e:
        logger.error(f"[Engagement] YouTube error for {candidate_id}/{channel_id}: {e}")

    return posts


async def _collect_facebook_official(candidate_id: str, page_slug: str) -> list[dict]:
    """Fetch posts from candidate's Facebook page via Graph API (if token available)."""
    import httpx
    from config import FACEBOOK_PAGE_ACCESS_TOKEN

    if not FACEBOOK_PAGE_ACCESS_TOKEN:
        return []

    posts = []
    try:
        base = "https://graph.facebook.com/v21.0"
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                f"{base}/{page_slug}/posts",
                params={
                    "access_token": FACEBOOK_PAGE_ACCESS_TOKEN,
                    "fields": "id,message,created_time,shares,likes.summary(true),comments.summary(true)",
                    "limit": "10",
                },
            )
            if resp.status_code == 200:
                data_list = resp.json().get("data", [])
                missing_shares = 0
                for post in data_list:
                    likes = post.get("likes", {}).get("summary", {}).get("total_count", 0)
                    comments_count = post.get("comments", {}).get("summary", {}).get("total_count", 0)
                    # Graph API v21: 'shares' solo viene si hay al menos 1 share.
                    # Si el campo esta ausente lo tratamos como 0, pero lo registramos
                    # para diagnosticar permisos faltantes vs posts sin compartir (fix M4).
                    shares_field = post.get("shares")
                    if shares_field is None:
                        shares = 0
                        if likes >= 20:  # Post con engagement pero sin shares reportados = sospechoso
                            missing_shares += 1
                    else:
                        shares = shares_field.get("count", 0)

                    posts.append({
                        "candidate_id": candidate_id,
                        "platform": "facebook",
                        "post_id": f"fb_{post.get('id', '')}",
                        "post_url": f"https://facebook.com/{post.get('id', '')}",
                        "text": (post.get("message", ""))[:500],
                        "post_type": "post",
                        "published_at": post.get("created_time", ""),
                        "collected_at": datetime.now(timezone.utc).isoformat(),
                        "metrics": {
                            "likes": likes,
                            "shares": shares,
                            "comments": comments_count,
                            "views": 0,
                            "engagement_rate": 0,
                        },
                        "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                    })
                if missing_shares >= 3:
                    logger.warning(
                        f"[Engagement] Facebook page {page_slug}: {missing_shares}/{len(data_list)} "
                        "posts con likes>=20 sin campo 'shares'. Posible falta de permiso read_insights "
                        "en el access token o schema v21+ diferente. Metricas de shares pueden estar subestimadas."
                    )
            elif resp.status_code in (401, 403):
                logger.error(
                    f"[Engagement] Facebook {page_slug}: {resp.status_code} — "
                    f"token invalido o permisos insuficientes: {resp.text[:200]}"
                )
            elif resp.status_code == 429:
                logger.warning(f"[Engagement] Facebook {page_slug}: rate limit (429). Skip ciclo.")
            else:
                logger.warning(f"[Engagement] Facebook {page_slug}: HTTP {resp.status_code}")
    except Exception as e:
        logger.error(f"[Engagement] Facebook API error for {candidate_id}/{page_slug}: {e}")

    return posts


async def _store_engagement_posts(db, posts: list[dict]):
    """Store engagement posts with upsert (update metrics on re-collection)."""
    if db is None or not posts:
        return
    for post in posts:
        try:
            await db["candidate_engagement"].update_one(
                {
                    "candidate_id": post["candidate_id"],
                    "platform": post["platform"],
                    "post_id": post["post_id"],
                },
                {"$set": post},
                upsert=True,
            )
        except Exception as e:
            logger.error(f"[Engagement] Store error: {e}")


async def _compute_daily_engagement_aggregates(db):
    """Compute daily engagement aggregates per candidate x platform."""
    if db is None:
        return
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    pipeline = [
        {"$match": {"date": today}},
        {"$group": {
            "_id": {"candidate_id": "$candidate_id", "platform": "$platform"},
            "post_count": {"$sum": 1},
            "total_likes": {"$sum": "$metrics.likes"},
            "total_shares": {"$sum": "$metrics.shares"},
            "total_comments": {"$sum": "$metrics.comments"},
            "total_views": {"$sum": "$metrics.views"},
            "avg_engagement_rate": {"$avg": "$metrics.engagement_rate"},
        }},
    ]

    try:
        results = await db["candidate_engagement"].aggregate(pipeline).to_list(length=200)
    except Exception as e:
        logger.error(f"[Engagement] Aggregation error: {e}")
        return

    for r in results:
        doc = {
            "candidate_id": r["_id"]["candidate_id"],
            "platform": r["_id"]["platform"],
            "date": today,
            "post_count": r["post_count"],
            "total_likes": r["total_likes"],
            "total_shares": r["total_shares"],
            "total_comments": r["total_comments"],
            "total_views": r["total_views"],
            "avg_engagement_rate": round(r.get("avg_engagement_rate", 0), 2),
            "computed_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            await db["candidate_engagement_daily"].update_one(
                {"candidate_id": doc["candidate_id"], "platform": doc["platform"], "date": today},
                {"$set": doc},
                upsert=True,
            )
        except Exception as e:
            logger.error(f"[Engagement] Daily aggregate store error: {e}")
