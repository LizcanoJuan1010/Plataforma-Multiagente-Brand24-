"""
PalomaOS - YouTube Interview Analyzer.
Discovers, transcribes, and analyzes candidate interviews/podcasts/debates
on YouTube using LLMs to extract positions, promises, and contradictions.
"""
import asyncio
import json
from datetime import datetime, timezone, timedelta

from logger import get_logger

logger = get_logger("youtube_interviews")


class InterviewAnalyzer:
    """Discovers, transcribes, and analyzes candidate YouTube interviews."""

    async def discover_interviews(
        self, candidate_id: str, candidate_name: str, max_results: int = 10, days: int = 30
    ) -> list[dict]:
        """Search YouTube for recent interviews of a candidate."""
        try:
            from config import YOUTUBE_API_KEY
            if not YOUTUBE_API_KEY:
                logger.warning("[Interviews] No YOUTUBE_API_KEY configured")
                return []
            from googleapiclient.discovery import build
        except ImportError:
            return []

        loop = asyncio.get_running_loop()
        yt = build("youtube", "v3", developerKey=YOUTUBE_API_KEY)

        queries = [
            f'"{candidate_name}" entrevista',
            f'"{candidate_name}" debate 2026',
            f'"{candidate_name}" podcast',
        ]

        published_after = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat() + "Z"
        seen_ids: set[str] = set()
        videos: list[dict] = []

        for query in queries:
            try:
                request = yt.search().list(
                    part="snippet",
                    q=query,
                    order="relevance",
                    maxResults=min(max_results, 10),
                    type="video",
                    publishedAfter=published_after,
                    relevanceLanguage="es",
                )
                response = await loop.run_in_executor(None, request.execute)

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
                        "url": f"https://youtube.com/watch?v={vid}",
                    })
            except Exception as e:
                logger.error(f"[Interviews] Search error for '{query}': {e}")

        # Enrich with stats
        if videos:
            try:
                video_ids = [v["video_id"] for v in videos[:max_results]]
                stats_req = yt.videos().list(
                    part="statistics,contentDetails",
                    id=",".join(video_ids),
                )
                stats_resp = await loop.run_in_executor(None, stats_req.execute)
                stats_map = {
                    it["id"]: it for it in stats_resp.get("items", [])
                }
                for v in videos:
                    st = stats_map.get(v["video_id"], {})
                    stats = st.get("statistics", {})
                    v["views"] = int(stats.get("viewCount", 0))
                    v["duration"] = st.get("contentDetails", {}).get("duration", "")
            except Exception as e:
                logger.error(f"[Interviews] Stats error: {e}")

        return videos[:max_results]

    def get_transcript(self, video_id: str) -> str | None:
        """Get transcript for a YouTube video using auto-generated subtitles."""
        try:
            from youtube_transcript_api import YouTubeTranscriptApi
        except ImportError:
            logger.error("[Interviews] youtube-transcript-api not installed")
            return None

        try:
            transcript = YouTubeTranscriptApi.get_transcript(
                video_id, languages=["es", "es-419", "es-US"]
            )
            return " ".join(entry["text"] for entry in transcript)
        except Exception:
            pass

        # Try auto-generated fallback
        try:
            transcript_list = YouTubeTranscriptApi.list_transcripts(video_id)
            generated = transcript_list.find_generated_transcript(["es", "es-419", "es-US"])
            transcript = generated.fetch()
            return " ".join(entry["text"] for entry in transcript)
        except Exception as e:
            logger.warning(f"[Interviews] No transcript for {video_id}: {e}")
            return None

    async def analyze_interview(
        self, video_info: dict, transcript: str, candidate_id: str
    ) -> dict | None:
        """Run multi-stage LLM analysis on an interview transcript."""
        from db import get_db
        from config import ANTHROPIC_API_KEY

        candidate_name = video_info.get("title", candidate_id)

        # Truncate very long transcripts to ~8000 chars for LLM context
        transcript_excerpt = transcript[:8000] if len(transcript) > 8000 else transcript

        # --- Stage 1: Extract positions, promises, attacks, tone ---
        extraction_prompt = f"""Analiza esta transcripción de una entrevista/aparición mediática del candidato presidencial colombiano.
Candidato: {candidate_id}
Título del video: {video_info.get('title', '')}
Canal: {video_info.get('channel', '')}

TRANSCRIPCIÓN:
{transcript_excerpt}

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

        extraction_result = await self._call_llm(extraction_prompt)
        if not extraction_result:
            return None

        try:
            extracted = json.loads(extraction_result)
        except json.JSONDecodeError:
            logger.error(f"[Interviews] Failed to parse LLM extraction for {video_info.get('video_id')}")
            return None

        # --- Stage 2: Contradiction detection (if historical positions exist) ---
        contradictions = []
        db = get_db()
        if db is not None:
            try:
                cursor = db["candidate_positions"].find(
                    {"candidate_id": candidate_id}, {"_id": 0}
                )
                existing_positions = await cursor.to_list(length=100)

                if existing_positions and extracted.get("positions"):
                    contradiction_prompt = f"""Compara las NUEVAS posturas del candidato {candidate_id} con su historial previo.

HISTORIAL PREVIO:
{json.dumps(existing_positions, ensure_ascii=False)[:4000]}

NUEVAS POSTURAS:
{json.dumps(extracted.get('positions', []), ensure_ascii=False)[:2000]}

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

                    contradiction_result = await self._call_llm(contradiction_prompt)
                    if contradiction_result:
                        try:
                            parsed = json.loads(contradiction_result)
                            contradictions = parsed.get("contradictions", [])
                        except json.JSONDecodeError:
                            pass
            except Exception as e:
                logger.error(f"[Interviews] Error checking contradictions: {e}")

        # --- Build final analysis document ---
        analysis = {
            "video_id": video_info.get("video_id", ""),
            "candidate_id": candidate_id,
            "video_title": video_info.get("title", ""),
            "channel": video_info.get("channel", ""),
            "published_at": video_info.get("published_at", ""),
            "duration": video_info.get("duration", ""),
            "views": video_info.get("views", 0),
            "video_url": video_info.get("url", ""),
            "positions": extracted.get("positions", []),
            "promises": extracted.get("promises", []),
            "opponent_attacks": extracted.get("opponent_attacks", []),
            "tone": extracted.get("tone", ""),
            "contradictions": contradictions,
            "summary": {
                "key_points": extracted.get("key_points", []),
                "target_audience": extracted.get("target_audience", ""),
                "aggressiveness": extracted.get("aggressiveness", 5),
            },
            "analyzed_at": datetime.now(timezone.utc).isoformat(),
        }

        # Store analysis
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
        await self._update_candidate_positions(
            candidate_id, extracted.get("positions", []), video_info
        )

        logger.info(
            f"[Interviews] Analyzed {video_info.get('title', '')[:60]} for {candidate_id}: "
            f"{len(extracted.get('positions', []))} positions, "
            f"{len(extracted.get('promises', []))} promises, "
            f"{len(contradictions)} contradictions"
        )
        return analysis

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
                    # Add to history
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
                    # Create new position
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

    async def _call_llm(self, prompt: str) -> str | None:
        """Call LLM (Claude for critical political analysis) and return response text."""
        try:
            from core.llm_router import get_client_for_agent
            client, model = get_client_for_agent("youtube_interview_analyst")

            response = await asyncio.wait_for(
                client.chat.completions.create(
                    model=model,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.3,
                    max_tokens=2000,
                ),
                timeout=60,
            )
            return response.choices[0].message.content.strip()
        except Exception as e:
            logger.error(f"[Interviews] LLM call error: {e}")
            return None

    async def run_full_pipeline(self, candidate_id: str, candidate_name: str, max_interviews: int = 5) -> list[dict]:
        """Run full discovery → transcript → analysis pipeline for a candidate."""
        videos = await self.discover_interviews(candidate_id, candidate_name, max_results=max_interviews)
        results = []

        for video in videos:
            # Check if already analyzed
            from db import get_db
            db = get_db()
            if db is not None:
                existing = await db["interview_analyses"].find_one(
                    {"candidate_id": candidate_id, "video_id": video["video_id"]}
                )
                if existing:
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

            await asyncio.sleep(3)  # Rate limit between analyses

        logger.info(f"[Interviews] Pipeline complete for {candidate_id}: {len(results)} new analyses")
        return results
