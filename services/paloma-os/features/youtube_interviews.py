"""
PipeOs - YouTube Interview Analyzer.
Discovers, transcribes, and analyzes candidate interviews/podcasts/debates
on YouTube using LLMs to extract positions, promises, and contradictions.

Supports:
- 6-month lookback window with relevance+recency ranking
- Chunked analysis for long videos (1h+)
- Deduplication via MongoDB unique index
- Automatic scheduled scanning via interview_scanner worker
"""
import asyncio
import json
import re
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("youtube_interviews")

# ---- Configuration ----
DEFAULT_LOOKBACK_DAYS = 180  # 6 months
MAX_TRANSCRIPT_CHUNK = 7000  # chars per LLM chunk (~1800 tokens)
CHUNK_OVERLAP = 500  # overlap between chunks for context continuity
MAX_LLM_RETRIES = 2
RATE_LIMIT_SLEEP = 3  # seconds between LLM calls


class InterviewAnalyzer:
    """Discovers, transcribes, and analyzes candidate YouTube interviews."""

    # ------------------------------------------------------------------ #
    #  Stage 1: Discovery
    # ------------------------------------------------------------------ #

    async def discover_interviews(
        self,
        candidate_id: str,
        candidate_name: str,
        max_results: int = 15,
        days: int = DEFAULT_LOOKBACK_DAYS,
    ) -> list[dict]:
        """Search YouTube for recent interviews of a candidate.

        Returns videos sorted by a combined relevance+recency score.
        """
        try:
            from core.youtube_keys import execute_with_rotation, get_manager
        except ImportError:
            logger.error("[Interviews] core.youtube_keys import failed")
            return []
        if not get_manager()._keys:
            logger.warning("[Interviews] No YouTube keys configured")
            return []

        loop = asyncio.get_running_loop()

        # Reducido de 5 a 2 keywords: mayor cobertura con menor costo de cuota
        # (cada search.list = 100 unidades). Cuando haya extension aprobada de
        # Google, se pueden volver a subir a 5.
        queries = [
            f'"{candidate_name}" entrevista',
            f'"{candidate_name}" debate 2026',
        ]

        published_after = (
            (datetime.now(timezone.utc) - timedelta(days=days))
            .replace(microsecond=0)
            .strftime("%Y-%m-%dT%H:%M:%SZ")
        )
        seen_ids: set[str] = set()
        videos: list[dict] = []

        quota_exhausted = False
        for query in queries:
            if quota_exhausted:
                break  # Circuit breaker: no intentar mas queries si ya agotamos todas las keys
            try:
                def _do_search(yt, q=query):
                    return yt.search().list(
                        part="snippet",
                        q=q,
                        order="relevance",
                        maxResults=min(max_results, 15),
                        type="video",
                        publishedAfter=published_after,
                        relevanceLanguage="es",
                    ).execute()

                response = await loop.run_in_executor(
                    None, lambda: execute_with_rotation(_do_search)
                )
                if response is None:
                    quota_exhausted = True
                    logger.warning(f"[Interviews] Todas las YT keys agotadas, skip resto de queries")
                    break

                for item in response.get("items", []):
                    vid = item.get("id", {}).get("videoId")
                    if not vid or vid in seen_ids:
                        continue
                    seen_ids.add(vid)
                    snippet = item.get("snippet", {})
                    videos.append({
                        "video_id": vid,
                        "title": snippet.get("title", ""),
                        "channel": snippet.get("channelTitle", ""),
                        "published_at": snippet.get("publishedAt", ""),
                        "description": snippet.get("description", ""),
                        "url": f"https://youtube.com/watch?v={vid}",
                    })
            except Exception as e:
                logger.error(f"[Interviews] Search error for '{query}': {e}")

        # Enrich with stats (views, duration) con rotacion
        if videos and not quota_exhausted:
            try:
                for batch_start in range(0, len(videos), 50):
                    batch = videos[batch_start:batch_start + 50]
                    video_ids = [v["video_id"] for v in batch]

                    def _do_stats(yt, ids=video_ids):
                        return yt.videos().list(
                            part="statistics,contentDetails",
                            id=",".join(ids),
                        ).execute()

                    stats_resp = await loop.run_in_executor(
                        None, lambda: execute_with_rotation(_do_stats)
                    )
                    if stats_resp is None:
                        break  # quota agotada, sin stats
                    stats_map = {it["id"]: it for it in stats_resp.get("items", [])}
                    for v in batch:
                        st = stats_map.get(v["video_id"], {})
                        stats = st.get("statistics", {})
                        v["views"] = int(stats.get("viewCount", 0))
                        v["likes"] = int(stats.get("likeCount", 0))
                        v["duration"] = st.get("contentDetails", {}).get("duration", "")
                        v["duration_seconds"] = self._parse_duration(v["duration"])
            except Exception as e:
                logger.error(f"[Interviews] Stats error: {e}")

        # Rank by combined relevance + recency score
        videos = self._rank_videos(videos)
        return videos[:max_results]

    def _rank_videos(self, videos: list[dict]) -> list[dict]:
        """Score and sort videos by combined relevance (views, likes) and recency."""
        now = datetime.now(timezone.utc)
        for v in videos:
            # Recency: days since publication (lower = more recent = better)
            try:
                pub = datetime.fromisoformat(v.get("published_at", "").replace("Z", "+00:00"))
                days_ago = max((now - pub).days, 1)
            except (ValueError, TypeError):
                days_ago = 180

            # Engagement score: views + likes*10
            views = v.get("views", 0)
            likes = v.get("likes", 0)
            engagement = views + likes * 10

            # Duration bonus: longer interviews (10-90 min) are more valuable
            dur_sec = v.get("duration_seconds", 0)
            if 600 <= dur_sec <= 5400:  # 10-90 min sweet spot
                dur_bonus = 1.5
            elif dur_sec > 5400:  # >90 min still good
                dur_bonus = 1.2
            else:  # short clips < 10 min
                dur_bonus = 0.8

            # Combined score: engagement / sqrt(days_ago) * duration_bonus
            v["_score"] = (engagement / (days_ago ** 0.5)) * dur_bonus

        videos.sort(key=lambda v: v.get("_score", 0), reverse=True)

        # Remove internal score from output
        for v in videos:
            v.pop("_score", None)
        return videos

    @staticmethod
    def _parse_duration(iso_duration: str) -> int:
        """Parse ISO 8601 duration (PT1H27M3S) to seconds."""
        if not iso_duration:
            return 0
        match = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso_duration)
        if not match:
            return 0
        h, m, s = (int(g) if g else 0 for g in match.groups())
        return h * 3600 + m * 60 + s

    # ------------------------------------------------------------------ #
    #  Stage 2: Transcription
    # ------------------------------------------------------------------ #

    def get_transcript(self, video_id: str) -> str | None:
        """Get transcript for a YouTube video using auto-generated subtitles."""
        import os
        try:
            from youtube_transcript_api import YouTubeTranscriptApi
        except ImportError:
            logger.error("[Interviews] youtube-transcript-api not installed")
            return None

        # YouTube banea IPs de datacenter (RequestBlocked/IpBlocked) -> el VPS
        # no puede bajar transcripts directo. Si hay credenciales de proxy
        # residencial en env, enruta por ahí; si no, conexión directa (igual
        # que antes). Webshare es el proveedor recomendado por el autor de la lib.
        proxy_config = None
        try:
            ws_user = os.getenv("WEBSHARE_PROXY_USERNAME")
            ws_pass = os.getenv("WEBSHARE_PROXY_PASSWORD")
            if ws_user and ws_pass:
                from youtube_transcript_api.proxies import WebshareProxyConfig
                proxy_config = WebshareProxyConfig(
                    proxy_username=ws_user, proxy_password=ws_pass
                )
            elif os.getenv("YT_PROXY_HTTP_URL"):
                from youtube_transcript_api.proxies import GenericProxyConfig
                _h = os.getenv("YT_PROXY_HTTP_URL")
                proxy_config = GenericProxyConfig(
                    http_url=_h, https_url=os.getenv("YT_PROXY_HTTPS_URL") or _h
                )
        except Exception as e:
            logger.warning(f"[Interviews] proxy_config invalido, conexion directa: {e}")

        api = YouTubeTranscriptApi(proxy_config=proxy_config)

        # Try manual transcripts first, then auto-generated
        try:
            transcript = api.fetch(video_id, languages=["es", "es-419", "es-US"])
            return " ".join(entry.text for entry in transcript)
        except Exception:
            pass

        # Try auto-generated fallback via list
        try:
            transcript_list = api.list(video_id)
            generated = transcript_list.find_generated_transcript(["es", "es-419", "es-US"])
            transcript = generated.fetch()
            return " ".join(entry.text for entry in transcript)
        except Exception as e:
            logger.warning(f"[Interviews] No transcript for {video_id}: {e}")
            return None

    # ------------------------------------------------------------------ #
    #  Stage 3: Chunked LLM Analysis
    # ------------------------------------------------------------------ #

    async def analyze_interview(
        self, video_info: dict, transcript: str, candidate_id: str
    ) -> dict | None:
        """Run multi-stage LLM analysis on an interview transcript.

        For long videos, splits transcript into chunks, analyzes each,
        then merges the results into a unified analysis.
        """
        from db import get_db

        transcript_len = len(transcript)
        dur_sec = video_info.get("duration_seconds", 0)
        logger.info(
            f"[Interviews] Analyzing '{video_info.get('title', '')[:50]}' "
            f"({transcript_len} chars, ~{dur_sec // 60}min)"
        )

        # --- Chunk the transcript for long videos ---
        chunks = self._split_transcript(transcript)
        logger.info(f"[Interviews] Split into {len(chunks)} chunk(s)")

        # --- Analyze each chunk ---
        all_positions = []
        all_promises = []
        all_attacks = []
        all_key_points = []
        tones = []
        aggressiveness_scores = []
        target_audiences = []

        for i, chunk in enumerate(chunks):
            chunk_label = f"[{i + 1}/{len(chunks)}]" if len(chunks) > 1 else ""
            extraction = await self._extract_from_chunk(
                chunk, candidate_id, video_info, chunk_label
            )
            if extraction:
                all_positions.extend(extraction.get("positions", []))
                all_promises.extend(extraction.get("promises", []))
                all_attacks.extend(extraction.get("opponent_attacks", []))
                all_key_points.extend(extraction.get("key_points", []))
                if extraction.get("tone"):
                    tones.append(extraction["tone"])
                if extraction.get("aggressiveness"):
                    aggressiveness_scores.append(extraction["aggressiveness"])
                if extraction.get("target_audience"):
                    target_audiences.append(extraction["target_audience"])

            if i < len(chunks) - 1:
                await asyncio.sleep(RATE_LIMIT_SLEEP)

        if not all_positions and not all_promises and not all_attacks:
            logger.warning(f"[Interviews] No data extracted from any chunk for {video_info.get('video_id')}")
            return None

        # --- Deduplicate positions/promises/attacks ---
        positions = self._deduplicate_items(all_positions, key="topic")
        promises = self._deduplicate_items(all_promises, key="promise")
        attacks = self._deduplicate_items(all_attacks, key="criticism")

        # If many chunks, consolidate key points with LLM
        if len(chunks) > 2 and len(all_key_points) > 5:
            all_key_points = await self._consolidate_key_points(all_key_points, candidate_id)

        # Aggregate tone: most frequent
        dominant_tone = max(set(tones), key=tones.count) if tones else ""
        avg_aggressiveness = (
            round(sum(aggressiveness_scores) / len(aggressiveness_scores))
            if aggressiveness_scores else 5
        )

        # --- Contradiction detection ---
        contradictions = await self._detect_contradictions(candidate_id, positions)

        # --- Build final analysis document ---
        analysis = {
            "video_id": video_info.get("video_id", ""),
            "candidate_id": candidate_id,
            "video_title": video_info.get("title", ""),
            "channel": video_info.get("channel", ""),
            "published_at": video_info.get("published_at", ""),
            "duration": video_info.get("duration", ""),
            "duration_seconds": video_info.get("duration_seconds", 0),
            "views": video_info.get("views", 0),
            "likes": video_info.get("likes", 0),
            "video_url": video_info.get("url", ""),
            "transcript_length": transcript_len,
            "chunks_analyzed": len(chunks),
            "positions": positions,
            "promises": promises,
            "opponent_attacks": attacks,
            "tone": dominant_tone,
            "contradictions": contradictions,
            "summary": {
                "key_points": all_key_points[:7],
                "target_audience": target_audiences[0] if target_audiences else "",
                "aggressiveness": avg_aggressiveness,
            },
            "analyzed_at": datetime.now(timezone.utc).isoformat(),
        }

        # Store in MongoDB
        db = get_db()
        if db is not None:
            try:
                await db["interview_analyses"].update_one(
                    {"candidate_id": candidate_id, "video_id": analysis["video_id"]},
                    {"$set": analysis},
                    upsert=True,
                )
            except Exception as e:
                logger.error(f"[Interviews] Error storing analysis: {e}")

        # Update consolidated candidate positions
        await self._update_candidate_positions(candidate_id, positions, video_info)

        logger.info(
            f"[Interviews] Analyzed '{video_info.get('title', '')[:50]}' for {candidate_id}: "
            f"{len(positions)} positions, {len(promises)} promises, "
            f"{len(attacks)} attacks, {len(contradictions)} contradictions "
            f"(tone={dominant_tone}, aggr={avg_aggressiveness}/10)"
        )
        return analysis

    def _split_transcript(self, transcript: str) -> list[str]:
        """Split long transcripts into overlapping chunks."""
        if len(transcript) <= MAX_TRANSCRIPT_CHUNK:
            return [transcript]

        chunks = []
        start = 0
        while start < len(transcript):
            end = start + MAX_TRANSCRIPT_CHUNK
            # Try to break at sentence boundary
            if end < len(transcript):
                # Look for last period/question mark in the last 500 chars of chunk
                boundary_zone = transcript[end - 300:end]
                last_period = max(
                    boundary_zone.rfind(". "),
                    boundary_zone.rfind("? "),
                    boundary_zone.rfind("! "),
                )
                if last_period > 0:
                    end = end - 300 + last_period + 2

            chunks.append(transcript[start:end])
            start = end - CHUNK_OVERLAP  # overlap for context
            if start < 0:
                start = 0
        return chunks

    async def _extract_from_chunk(
        self, chunk: str, candidate_id: str, video_info: dict, label: str
    ) -> dict | None:
        """Extract positions, promises, attacks from a single transcript chunk."""
        extraction_prompt = f"""Analiza esta transcripción de una entrevista/aparición mediática del candidato presidencial colombiano.
Candidato: {candidate_id}
Título del video: {video_info.get('title', '')}
Canal: {video_info.get('channel', '')}
{f"(Fragmento {label} del transcript completo)" if label else ""}

TRANSCRIPCIÓN:
{chunk}

Extrae la siguiente información y responde ÚNICAMENTE con JSON válido (sin texto adicional):
{{
  "positions": [
    {{"topic": "tema político", "stance": "posición clara del candidato", "quote": "cita textual relevante"}}
  ],
  "promises": [
    {{"promise": "promesa específica", "context": "contexto de la promesa", "quote": "cita textual"}}
  ],
  "opponent_attacks": [
    {{"opponent": "nombre del oponente", "criticism": "crítica realizada", "quote": "cita textual"}}
  ],
  "tone": "agresivo|conciliador|técnico|populista|defensivo",
  "key_points": ["punto clave 1", "punto clave 2", "punto clave 3"],
  "target_audience": "audiencia objetivo del mensaje",
  "aggressiveness": 5
}}

REGLAS:
- Solo incluir información que esté EXPLÍCITAMENTE en la transcripción
- Las citas deben ser textuales de la transcripción
- Si no hay información para un campo, dejar array vacío
- El campo aggressiveness es un número del 1 al 10"""

        result = await self._call_llm(extraction_prompt)
        if not result:
            return None

        try:
            return json.loads(self._clean_json_response(result))
        except json.JSONDecodeError:
            logger.error(
                f"[Interviews] Failed to parse chunk {label} for "
                f"{video_info.get('video_id')}: {result[:200]}"
            )
            return None

    async def _consolidate_key_points(self, points: list[str], candidate_id: str) -> list[str]:
        """Use LLM to consolidate many key points into top 5-7."""
        prompt = f"""De la siguiente lista de puntos clave extraídos de una entrevista del candidato {candidate_id},
consolida y resume en los 5-7 puntos MÁS IMPORTANTES. Elimina duplicados y redundancias.

Puntos originales:
{json.dumps(points, ensure_ascii=False)}

Responde ÚNICAMENTE con JSON: {{"key_points": ["punto 1", "punto 2", ...]}}"""

        result = await self._call_llm(prompt)
        if result:
            try:
                parsed = json.loads(self._clean_json_response(result))
                return parsed.get("key_points", points[:7])
            except json.JSONDecodeError:
                pass
        return points[:7]

    @staticmethod
    def _deduplicate_items(items: list[dict], key: str) -> list[dict]:
        """Remove near-duplicate items based on a key field."""
        seen = set()
        unique = []
        for item in items:
            val = item.get(key, "").strip().lower()
            if not val:
                continue
            # Simple dedup: skip if a very similar key was already seen
            is_dup = False
            for s in seen:
                # If one is substring of the other, consider duplicate
                if val in s or s in val:
                    is_dup = True
                    break
            if not is_dup:
                seen.add(val)
                unique.append(item)
        return unique

    async def _detect_contradictions(
        self, candidate_id: str, new_positions: list[dict]
    ) -> list[dict]:
        """Compare new positions against historical ones to find contradictions."""
        from db import get_db
        db = get_db()
        if db is None or not new_positions:
            return []

        try:
            cursor = db["candidate_positions"].find(
                {"candidate_id": candidate_id}, {"_id": 0}
            )
            existing = await cursor.to_list(length=100)
            if not existing:
                return []

            prompt = f"""Compara las NUEVAS posturas del candidato {candidate_id} con su historial previo.

HISTORIAL PREVIO:
{json.dumps(existing, ensure_ascii=False)[:4000]}

NUEVAS POSTURAS:
{json.dumps(new_positions, ensure_ascii=False)[:2000]}

Identifica CONTRADICCIONES donde el candidato cambió de posición.
Responde ÚNICAMENTE con JSON válido:
{{
  "contradictions": [
    {{
      "topic": "tema",
      "previous_stance": "postura anterior",
      "current_stance": "postura actual",
      "level": "leve|moderada|grave"
    }}
  ]
}}

Si no hay contradicciones, responde: {{"contradictions": []}}"""

            result = await self._call_llm(prompt)
            if result:
                parsed = json.loads(self._clean_json_response(result))
                return parsed.get("contradictions", [])
        except Exception as e:
            logger.error(f"[Interviews] Error checking contradictions: {e}")
        return []

    # ------------------------------------------------------------------ #
    #  Candidate Positions Storage
    # ------------------------------------------------------------------ #

    async def _update_candidate_positions(
        self, candidate_id: str, new_positions: list[dict], source_video: dict
    ):
        """Update the consolidated candidate_positions collection."""
        from db import get_db
        db = get_db()
        if db is None or not new_positions:
            return

        source_ref = {
            "video_id": source_video.get("video_id", ""),
            "title": source_video.get("title", ""),
            "date": source_video.get("published_at", ""),
        }

        for pos in new_positions:
            topic = pos.get("topic", "").strip().lower()
            if not topic:
                continue
            try:
                existing = await db["candidate_positions"].find_one(
                    {"candidate_id": candidate_id, "topic": topic}
                )
                if existing:
                    history = existing.get("history", [])
                    history.append({
                        "stance": pos.get("stance", ""),
                        "quote": pos.get("quote", ""),
                        "source": source_ref,
                        "date": datetime.now(timezone.utc).isoformat(),
                    })
                    await db["candidate_positions"].update_one(
                        {"_id": existing["_id"]},
                        {"$set": {
                            "current_stance": pos.get("stance", ""),
                            "history": history,
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }},
                    )
                else:
                    await db["candidate_positions"].insert_one({
                        "candidate_id": candidate_id,
                        "topic": topic,
                        "current_stance": pos.get("stance", ""),
                        "history": [{
                            "stance": pos.get("stance", ""),
                            "quote": pos.get("quote", ""),
                            "source": source_ref,
                            "date": datetime.now(timezone.utc).isoformat(),
                        }],
                        "created_at": datetime.now(timezone.utc).isoformat(),
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    })
            except Exception as e:
                logger.error(f"[Interviews] Error updating position {topic}: {e}")

    # ------------------------------------------------------------------ #
    #  LLM Helpers
    # ------------------------------------------------------------------ #

    @staticmethod
    def _clean_json_response(text: str) -> str:
        """Strip markdown code fences that LLMs often wrap around JSON."""
        cleaned = re.sub(r"^```(?:json)?\s*\n?", "", text.strip())
        cleaned = re.sub(r"\n?```\s*$", "", cleaned)
        return cleaned.strip()

    async def _call_llm(self, prompt: str) -> str | None:
        """Call LLM (Claude for critical political analysis) and return response text."""
        for attempt in range(MAX_LLM_RETRIES + 1):
            try:
                from core.llm_router import get_client_for_agent
                client, model = get_client_for_agent("youtube_interview_analyst")

                response = await asyncio.wait_for(
                    client.chat.completions.create(
                        model=model,
                        messages=[{"role": "user", "content": prompt}],
                        temperature=0.3,
                        max_tokens=2500,
                    ),
                    timeout=90,
                )
                return response.choices[0].message.content.strip()
            except asyncio.TimeoutError:
                logger.warning(f"[Interviews] LLM timeout (attempt {attempt + 1})")
                if attempt < MAX_LLM_RETRIES:
                    await asyncio.sleep(5)
            except Exception as e:
                logger.error(f"[Interviews] LLM call error (attempt {attempt + 1}): {e}")
                if attempt < MAX_LLM_RETRIES:
                    await asyncio.sleep(3)
        return None

    # ------------------------------------------------------------------ #
    #  Full Pipeline
    # ------------------------------------------------------------------ #

    async def run_full_pipeline(
        self,
        candidate_id: str,
        candidate_name: str,
        max_interviews: int = 10,
        days: int = DEFAULT_LOOKBACK_DAYS,
    ) -> list[dict]:
        """Run full discovery → transcript → analysis pipeline for a candidate.

        Skips videos already analyzed (deduplication via MongoDB).
        """
        videos = await self.discover_interviews(
            candidate_id, candidate_name, max_results=max_interviews, days=days
        )
        if not videos:
            logger.info(f"[Interviews] No videos found for {candidate_id}")
            return []

        from db import get_db
        db = get_db()
        results = []
        skipped = 0

        for video in videos:
            # Skip already analyzed
            if db is not None:
                existing = await db["interview_analyses"].find_one(
                    {"candidate_id": candidate_id, "video_id": video["video_id"]}
                )
                if existing:
                    skipped += 1
                    continue

            # Get transcript
            transcript = await asyncio.get_running_loop().run_in_executor(
                None, self.get_transcript, video["video_id"]
            )
            if not transcript:
                continue

            # Analyze
            analysis = await self.analyze_interview(video, transcript, candidate_id)
            if analysis:
                results.append(analysis)

            await asyncio.sleep(RATE_LIMIT_SLEEP)

        logger.info(
            f"[Interviews] Pipeline complete for {candidate_id}: "
            f"{len(results)} new, {skipped} skipped (already analyzed), "
            f"{len(videos) - len(results) - skipped} without transcript"
        )
        return results
