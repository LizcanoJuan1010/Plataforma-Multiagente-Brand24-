"""
PalomaOS - Monitor Proactivo de Noticias y Tendencias.

Pipeline de 4 tiers:
  Tier 1: Collectors (RSS, GNews, DuckDuckGo) — 0 tokens
  Tier 2: NLP local (dedup, keywords, NER, sentimiento) — 0 tokens
  Tier 3: LLM Digest (batch analysis) — ~1,000 tokens/batch
  Tier 4: AlertManager (create_alert + SSE) — 0 tokens
"""
import asyncio
import json
import os
import re
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

import yaml

from config import get_llm_client, MODEL_NAME, BASE_DIR
from activity_log import log_activity_start, log_activity_end
from alerts import create_alert
from event_bus import emit
from monitor_store import (
    content_hash, is_seen, mark_seen,
    save_items, get_pending_items, mark_items_analyzed,
    save_digest,
)

# ---- Globals for SSE broadcast ----
monitor_subscribers: list[asyncio.Queue] = []
recent_monitor_alerts: list[dict] = []
MAX_RECENT = 50


async def _broadcast_monitor_alert(alert: dict) -> None:
    """Push alerta a todos los subscribers SSE del monitor."""
    recent_monitor_alerts.insert(0, alert)
    while len(recent_monitor_alerts) > MAX_RECENT:
        recent_monitor_alerts.pop()
    for q in list(monitor_subscribers):
        try:
            q.put_nowait(alert)
        except asyncio.QueueFull:
            pass


# ============================================================
# MonitorConfig — loads YAML, hot-reloads on file change
# ============================================================

class MonitorConfig:
    def __init__(self, path: Path | None = None):
        self._path = path or (BASE_DIR / "monitor_config.yaml")
        self._mtime: float = 0
        self._config: dict = {}
        self._reload()

    def _reload(self) -> None:
        try:
            stat = self._path.stat()
            if stat.st_mtime != self._mtime:
                self._mtime = stat.st_mtime
                self._config = yaml.safe_load(self._path.read_text(encoding="utf-8")) or {}
                print(f"[Monitor] Config (re)loaded from {self._path.name}")
        except (FileNotFoundError, yaml.YAMLError) as e:
            print(f"[Monitor] Config error: {e}")
            if not self._config:
                self._config = {}

    def maybe_reload(self) -> None:
        self._reload()

    def get(self, dotted_key: str, default=None):
        self.maybe_reload()
        keys = dotted_key.split(".")
        val = self._config
        for k in keys:
            if isinstance(val, dict):
                val = val.get(k)
            else:
                return default
            if val is None:
                return default
        return val

    @property
    def intervals(self) -> dict:
        return self.get("intervals", {"news_rss": 600, "google_trends": 900, "web_search": 1200})

    @property
    def phase_multiplier(self) -> float:
        """Read runtime phase multiplier set by scheduler."""
        try:
            pm_path = BASE_DIR / "monitor_data" / "phase_multiplier.yaml"
            if pm_path.exists():
                data = yaml.safe_load(pm_path.read_text(encoding="utf-8")) or {}
                return float(data.get("multiplier", 1.0))
        except Exception:
            pass
        return 1.0

    @property
    def watchlists(self) -> dict:
        return self.get("watchlists", {})

    @property
    def scoring(self) -> dict:
        return self.get("scoring", {"min_score_for_llm": 5.0, "min_severity_for_alert": 3})

    @property
    def llm_config(self) -> dict:
        return self.get("llm", {"batch_size": 8, "max_input_chars": 3000, "cooldown_seconds": 300})


# ============================================================
# ContentCollector — Tier 1: fetch from free sources
# ============================================================

class ContentCollector:
    """Recolecta contenido de RSS, GNews, DuckDuckGo sin usar tokens."""

    def __init__(self, config: MonitorConfig):
        self._config = config

    async def collect_rss(self) -> list[dict]:
        """Fetch all RSS feeds (reuses news_feeds.py + extras)."""
        loop = asyncio.get_running_loop()
        items = []

        try:
            from news_feeds import FEEDS, _fetch_feed

            # Built-in feeds
            feed_list = []
            for feeds in FEEDS.values():
                feed_list.extend(feeds)

            # Extra feeds from config
            extras = self._config.get("extra_rss_feeds", [])
            if extras:
                feed_list.extend(extras)

            for feed_info in feed_list:
                try:
                    articles = await loop.run_in_executor(
                        None, _fetch_feed, feed_info["url"]
                    )
                    for art in articles:
                        items.append({
                            "source_type": "rss",
                            "source_name": feed_info["name"],
                            "title": art.get("title", ""),
                            "summary": art.get("summary", ""),
                            "url": art.get("url", ""),
                            "published": art.get("published", ""),
                        })
                except Exception:
                    continue
        except ImportError:
            print("[Monitor] news_feeds module not available")

        print(f"[Monitor] RSS collected {len(items)} items")
        return items

    async def collect_trends(self) -> list[dict]:
        """Fetch trending political news via DuckDuckGo news search."""
        loop = asyncio.get_running_loop()
        items = []
        try:
            from ddgs import DDGS

            trend_queries = [
                "Colombia politica hoy",
                "elecciones Colombia noticias",
            ]

            for query in trend_queries:
                try:
                    def _search(q=query):
                        with DDGS() as ddgs:
                            return list(ddgs.news(q, region="co-es", max_results=5))

                    results = await loop.run_in_executor(None, _search)
                    for r in results:
                        items.append({
                            "source_type": "trends",
                            "source_name": r.get("source", "DuckDuckGo Trends"),
                            "title": r.get("title", ""),
                            "summary": r.get("body", ""),
                            "url": r.get("url", ""),
                            "published": r.get("date", datetime.now(timezone.utc).isoformat()),
                        })
                except Exception:
                    continue
        except ImportError:
            print("[Monitor] ddgs module not available for trends")

        print(f"[Monitor] Trends collected {len(items)} items")
        return items

    async def collect_web_search(self) -> list[dict]:
        """Search DuckDuckGo for watchlist keywords (rotate per cycle)."""
        loop = asyncio.get_running_loop()
        items = []

        watchlists = self._config.watchlists
        # Pick top 3 keywords from highest-weight watchlists
        sorted_wl = sorted(
            [(name, wl) for name, wl in watchlists.items() if "keywords" in wl],
            key=lambda x: x[1].get("weight", 0),
            reverse=True,
        )
        search_terms = []
        for _, wl in sorted_wl[:3]:
            if wl.get("keywords"):
                search_terms.append(wl["keywords"][0])

        try:
            from ddgs import DDGS

            for term in search_terms:
                try:
                    def _search(q=term):
                        with DDGS() as ddgs:
                            return list(ddgs.news(q, region="co-es", max_results=5))

                    results = await loop.run_in_executor(None, _search)
                    for r in results:
                        items.append({
                            "source_type": "web_search",
                            "source_name": r.get("source", "DuckDuckGo"),
                            "title": r.get("title", ""),
                            "summary": r.get("body", ""),
                            "url": r.get("url", ""),
                            "published": r.get("date", datetime.now(timezone.utc).isoformat()),
                        })
                except Exception:
                    continue
        except ImportError:
            print("[Monitor] ddgs module not available")

        print(f"[Monitor] Web search collected {len(items)} items")
        return items


# ============================================================
# ContentPreprocessor — Tier 2: NLP local, 0 tokens
# ============================================================

class ContentPreprocessor:
    """Pipeline de NLP local para scoring sin usar LLM."""

    def __init__(self, config: MonitorConfig):
        self._config = config
        self._nlp = None
        self._sentiment = None
        self._kw_extractor = None
        self._nlp_loaded = False

    def _load_nlp(self) -> None:
        """Lazy-load NLP models (heavy, only once)."""
        if self._nlp_loaded:
            return
        self._nlp_loaded = True

        # spaCy NER
        try:
            import spacy
            self._nlp = spacy.load("es_core_news_sm", disable=["parser", "lemmatizer"])
            print("[Monitor] spaCy es_core_news_sm loaded")
        except (ImportError, OSError) as e:
            print(f"[Monitor] spaCy not available: {e}")

        # pysentimiento
        try:
            from pysentimiento import create_analyzer
            self._sentiment = create_analyzer(task="sentiment", lang="es")
            print("[Monitor] pysentimiento loaded")
        except (ImportError, Exception) as e:
            print(f"[Monitor] pysentimiento not available: {e}")

        # YAKE
        try:
            import yake
            self._kw_extractor = yake.KeywordExtractor(
                lan="es", n=2, dedupLim=0.7, top=5, features=None
            )
            print("[Monitor] YAKE loaded")
        except ImportError as e:
            print(f"[Monitor] YAKE not available: {e}")

    def _extract_entities(self, text: str) -> list[str]:
        """Extrae entidades nombradas (PER, ORG, LOC) con spaCy."""
        if not self._nlp:
            return []
        doc = self._nlp(text[:500])
        entities = []
        for ent in doc.ents:
            if ent.label_ in ("PER", "ORG", "LOC") and len(ent.text) > 2:
                entities.append(ent.text)
        return list(set(entities))[:10]

    def _analyze_sentiment(self, text: str) -> tuple[str, float]:
        """Analiza sentimiento con pysentimiento. Returns (label, score)."""
        if not self._sentiment:
            return "neutral", 0.0
        try:
            result = self._sentiment.predict(text[:500])
            label = result.output  # "POS", "NEG", "NEU"
            probas = result.probas
            if label == "NEG":
                return "negative", -probas.get("NEG", 0.5)
            elif label == "POS":
                return "positive", probas.get("POS", 0.5)
            return "neutral", 0.0
        except Exception:
            return "neutral", 0.0

    def _extract_keywords(self, text: str) -> list[str]:
        """Extrae keywords con YAKE."""
        if not self._kw_extractor:
            return []
        try:
            kws = self._kw_extractor.extract_keywords(text[:500])
            return [kw for kw, score in kws]
        except Exception:
            return []

    def _score_item(self, item: dict) -> float:
        """Calcula score ponderado basado en watchlists + modifiers."""
        text = f"{item.get('title', '')} {item.get('summary', '')}".lower()
        score = 0.0

        watchlists = self._config.watchlists
        matched = []

        for name, wl in watchlists.items():
            if name == "media_priority":
                continue
            keywords = wl.get("keywords", [])
            weight = wl.get("weight", 1.0)
            for kw in keywords:
                if kw.lower() in text:
                    score += weight
                    matched.append(name)
                    # Title match bonus (2x)
                    if kw.lower() in item.get("title", "").lower():
                        score += weight

        item["matched_watchlists"] = list(set(matched))

        # Sentiment modifier: negative content is more urgent
        sentiment = item.get("sentiment", "neutral")
        if sentiment == "negative":
            score *= 1.5

        # Recency bonus: items < 1 hour old get 1.5x
        try:
            pub = item.get("published", "")
            if pub:
                pub_dt = datetime.fromisoformat(pub.replace("Z", "+00:00"))
                age = (datetime.now(timezone.utc) - pub_dt).total_seconds()
                if age < 3600:
                    score *= 1.5
                elif age < 7200:
                    score *= 1.2
        except (ValueError, TypeError):
            pass

        # Source priority bonus
        media_priority = watchlists.get("media_priority", {})
        source = item.get("source_name", "").lower()
        for high_src in media_priority.get("high", []):
            if high_src.lower() in source:
                score *= 1.3
                break
        else:
            for med_src in media_priority.get("medium", []):
                if med_src.lower() in source:
                    score *= 1.1
                    break

        # Campaign phase multiplier (set by scheduler based on proximity to election)
        phase_mult = self._config.phase_multiplier
        if phase_mult != 1.0:
            score *= phase_mult

        return round(score, 2)

    def process(self, items: list[dict]) -> list[dict]:
        """Pipeline completo Tier 2: dedup → NLP → score → filter."""
        self._load_nlp()

        min_score = self._config.scoring.get("min_score_for_llm", 5.0)
        processed = []

        for item in items:
            # Dedup
            h = content_hash(item.get("title", ""), item.get("source_name", ""))
            if is_seen(h):
                continue
            mark_seen(h)

            item["content_hash"] = h
            item["collected_at"] = datetime.now(timezone.utc).isoformat()
            item["tier3_analyzed"] = False

            text = f"{item.get('title', '')}. {item.get('summary', '')}"

            # NLP enrichment
            item["entities"] = self._extract_entities(text)
            sentiment_label, sentiment_score = self._analyze_sentiment(text)
            item["sentiment"] = sentiment_label
            item["sentiment_score"] = round(sentiment_score, 3)
            item["keywords"] = self._extract_keywords(text)

            # Score
            item["score"] = self._score_item(item)

            processed.append(item)

        # Sort by score descending, filter by threshold
        processed.sort(key=lambda x: x["score"], reverse=True)
        above = [it for it in processed if it["score"] >= min_score]
        below = [it for it in processed if it["score"] < min_score]

        print(
            f"[Monitor] Preprocessed: {len(items)} raw → "
            f"{len(processed)} unique → {len(above)} above threshold "
            f"(dropped {len(below)} below {min_score})"
        )

        return processed  # save all, but only above-threshold go to Tier 3


# ============================================================
# LLMDigestAnalyzer — Tier 3: batch LLM analysis
# ============================================================

class LLMDigestAnalyzer:
    """Analiza items en batch con una sola llamada LLM."""

    def __init__(self, config: MonitorConfig):
        self._config = config
        self._client = get_llm_client()
        self._last_call: float = 0

    async def analyze_batch(self, items: list[dict]) -> dict | None:
        """Batch analyze items. Returns digest dict or None if cooldown active."""
        cooldown = self._config.llm_config.get("cooldown_seconds", 300)
        now = time.time()
        if (now - self._last_call) < cooldown:
            remaining = int(cooldown - (now - self._last_call))
            print(f"[Monitor] LLM cooldown active, {remaining}s remaining")
            return None

        max_chars = self._config.llm_config.get("max_input_chars", 3000)
        max_tokens = self._config.llm_config.get("max_output_tokens", 800)

        # Build compact prompt
        items_text = []
        for i, item in enumerate(items, 1):
            title = item.get("title", "")[:100]
            source = item.get("source_name", "")[:30]
            summary = item.get("summary", "")[:200]
            sentiment = item.get("sentiment", "neutral")
            entities = ", ".join(item.get("entities", [])[:5])
            items_text.append(
                f"[{i}] {title}\n"
                f"    Fuente: {source} | Sentimiento: {sentiment}\n"
                f"    Entidades: {entities}\n"
                f"    Resumen: {summary}"
            )

        prompt = "\n\n".join(items_text)
        if len(prompt) > max_chars:
            prompt = prompt[:max_chars]

        system_msg = (
            "Eres un analista de monitoreo politico para una campana presidencial en Colombia. "
            "Analiza los items y responde SOLO con JSON valido.\n\n"
            "Formato requerido:\n"
            '{"items":[{"id":1,"severity":1-5,"cat":"crisis|oportunidad|neutral|mencion",'
            '"summary":"<20 palabras>","action":"<10 palabras>"}],'
            '"overall":"<1 parrafo resumen ejecutivo>"}'
        )

        try:
            self._last_call = time.time()
            response = await self._client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_msg},
                    {"role": "user", "content": prompt},
                ],
                max_tokens=max_tokens,
                temperature=0.3,
            )

            raw = response.choices[0].message.content.strip()
            # Extract JSON from response (handle markdown code blocks)
            json_match = re.search(r'\{[\s\S]*\}', raw)
            if json_match:
                result = json.loads(json_match.group())
            else:
                result = json.loads(raw)

            tokens_input = response.usage.prompt_tokens if response.usage else 0
            tokens_output = response.usage.completion_tokens if response.usage else 0

            digest = {
                "created_at": datetime.now(timezone.utc).isoformat(),
                "item_hashes": [it["content_hash"] for it in items],
                "llm_response": result,
                "tokens": {"input": tokens_input, "output": tokens_output},
                "alerts_created": [],
            }

            print(
                f"[Monitor] LLM digest: {len(items)} items, "
                f"{tokens_input}+{tokens_output} tokens"
            )
            return digest

        except json.JSONDecodeError as e:
            print(f"[Monitor] LLM JSON parse error: {e}")
            return None
        except Exception as e:
            print(f"[Monitor] LLM error: {e}")
            return None

    async def create_alerts_from_digest(
        self, digest: dict, items: list[dict]
    ) -> list[dict]:
        """Crea alertas para items con severidad >= umbral."""
        min_sev = self._config.scoring.get("min_severity_for_alert", 3)
        llm_items = digest.get("llm_response", {}).get("items", [])
        created = []

        for llm_item in llm_items:
            severity = llm_item.get("severity", 1)
            if severity < min_sev:
                continue

            idx = llm_item.get("id", 1) - 1
            if idx < 0 or idx >= len(items):
                continue

            source_item = items[idx]

            # Map severity 1-5 to info/warning/critical
            sev_map = {1: "info", 2: "info", 3: "warning", 4: "critical", 5: "critical"}
            sev_str = sev_map.get(severity, "info")

            cat = llm_item.get("cat", "neutral")
            summary = llm_item.get("summary", source_item.get("title", ""))
            action = llm_item.get("action", "")

            message = (
                f"{summary}\n\n"
                f"**Accion recomendada:** {action}\n"
                f"**Fuente:** {source_item.get('source_name', '')}\n"
                f"**Sentimiento:** {source_item.get('sentiment', 'neutral')}\n"
            )
            if source_item.get("url"):
                message += f"**URL:** {source_item['url']}\n"
            if source_item.get("entities"):
                message += f"**Entidades:** {', '.join(source_item['entities'])}\n"

            alert = await create_alert(
                agent_id="proactive_monitor",
                agent_name="Monitor Proactivo",
                title=f"[{cat.upper()}] {source_item.get('title', '')[:80]}",
                message=message,
                severity=sev_str,
                category=cat,
                source_type=source_item.get("source_type", "rss"),
                source_name=source_item.get("source_name", ""),
                source_url=source_item.get("url", ""),
                sentiment=source_item.get("sentiment", "neutral"),
                sentiment_score=source_item.get("sentiment_score", 0),
                entities=source_item.get("entities", []),
                monitor_keywords=source_item.get("keywords", []),
                monitor_score=source_item.get("score", 0),
            )

            # Broadcast to monitor SSE subscribers
            await _broadcast_monitor_alert({
                **alert,
                "severity_num": severity,
            })

            created.append(alert)

        if created:
            digest["alerts_created"] = [a["id"] for a in created]
            print(f"[Monitor] Created {len(created)} alerts (sev >= {min_sev})")

        return created


# ============================================================
# MonitorLoop — orchestrates the pipeline
# ============================================================

class MonitorLoop:
    """Orquesta el pipeline de monitoreo con asyncio tasks."""

    def __init__(self):
        self._config = MonitorConfig()
        self._collector = ContentCollector(self._config)
        self._preprocessor = ContentPreprocessor(self._config)
        self._analyzer = LLMDigestAnalyzer(self._config)
        self._tasks: list[asyncio.Task] = []
        self._running = False
        self._stats = {
            "started_at": None,
            "last_rss_run": None,
            "last_trends_run": None,
            "last_search_run": None,
            "last_analysis_run": None,
            "total_items_collected": 0,
            "total_alerts_created": 0,
        }

    @property
    def stats(self) -> dict:
        return {**self._stats, "running": self._running}

    async def start(self) -> None:
        """Inicia los loops de monitoreo como asyncio tasks."""
        if self._running:
            return

        # Check if monitoring is disabled via env var
        if os.getenv("MONITOR_DISABLED", "").lower() in ("1", "true", "yes"):
            print("[Monitor] Disabled via MONITOR_DISABLED env var")
            return

        self._running = True
        self._stats["started_at"] = datetime.now(timezone.utc).isoformat()

        self._tasks = [
            asyncio.create_task(self._rss_loop(), name="monitor_rss"),
            asyncio.create_task(self._trends_loop(), name="monitor_trends"),
            asyncio.create_task(self._search_loop(), name="monitor_search"),
            asyncio.create_task(self._analysis_loop(), name="monitor_analysis"),
        ]

        print(
            f"[Monitor] Started with intervals: "
            f"RSS={self._config.intervals.get('news_rss', 600)}s, "
            f"Trends={self._config.intervals.get('google_trends', 900)}s, "
            f"Search={self._config.intervals.get('web_search', 1200)}s"
        )

    async def stop(self) -> None:
        """Para todos los loops gracefully."""
        self._running = False
        for task in self._tasks:
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()
        print("[Monitor] Stopped")

    async def _collect_and_process(self, collect_fn, label: str) -> None:
        """Patron comun: collect → preprocess → save."""
        aid = await log_activity_start(
            "monitor", "Monitor Proactivo", f"{label}_collect",
            {"source": label},
        )
        try:
            emit("tool_start", {"agent_id": "monitor", "tool_name": f"{label}_collect"})
            raw_items = await collect_fn()
            emit("tool_end", {"agent_id": "monitor", "tool_name": f"{label}_collect", "result_len": len(raw_items) if raw_items else 0})
            if not raw_items:
                await log_activity_end(aid, "success", {"items_raw": 0, "items_saved": 0})
                return

            # Run preprocessing in executor to not block event loop
            emit("tool_start", {"agent_id": "monitor", "tool_name": f"{label}_preprocess"})
            loop = asyncio.get_running_loop()
            processed = await loop.run_in_executor(
                None, self._preprocessor.process, raw_items
            )
            emit("tool_end", {"agent_id": "monitor", "tool_name": f"{label}_preprocess", "result_len": len(processed) if processed else 0})

            saved = 0
            if processed:
                saved = await save_items(processed)
                self._stats["total_items_collected"] += saved
                self._stats[f"last_{label}_run"] = datetime.now(timezone.utc).isoformat()

            await log_activity_end(aid, "success", {
                "items_raw": len(raw_items), "items_processed": len(processed), "items_saved": saved,
            })
        except Exception as e:
            print(f"[Monitor] {label} error: {e}")
            traceback.print_exc()
            await log_activity_end(aid, "error", error=str(e))

    async def _rss_loop(self) -> None:
        # Initial delay to let the server start
        await asyncio.sleep(30)
        while self._running:
            await self._collect_and_process(self._collector.collect_rss, "rss")
            interval = self._config.intervals.get("news_rss", 600)
            await asyncio.sleep(interval)

    async def _trends_loop(self) -> None:
        await asyncio.sleep(60)
        while self._running:
            await self._collect_and_process(self._collector.collect_trends, "trends")
            interval = self._config.intervals.get("google_trends", 900)
            await asyncio.sleep(interval)

    async def _search_loop(self) -> None:
        await asyncio.sleep(90)
        while self._running:
            await self._collect_and_process(self._collector.collect_web_search, "search")
            interval = self._config.intervals.get("web_search", 1200)
            await asyncio.sleep(interval)

    async def _analysis_loop(self) -> None:
        """Tier 3: dequeue items, batch analyze, create alerts."""
        await asyncio.sleep(120)  # Let collectors populate items first
        while self._running:
            try:
                batch_size = self._config.llm_config.get("batch_size", 8)
                pending = await get_pending_items(limit=batch_size)

                if pending:
                    # Filter to only above-threshold items
                    min_score = self._config.scoring.get("min_score_for_llm", 5.0)
                    qualified = [it for it in pending if it.get("score", 0) >= min_score]

                    if qualified:
                        aid = await log_activity_start(
                            "monitor", "Monitor Proactivo", "llm_digest",
                            {"batch_size": len(qualified)},
                        )
                        try:
                            emit("tool_start", {"agent_id": "monitor", "tool_name": "llm_digest"})
                            digest = await self._analyzer.analyze_batch(qualified)
                            if digest:
                                tokens = digest.get("tokens", {})
                                total_tokens = tokens.get("input", 0) + tokens.get("output", 0)
                                emit("tool_end", {"agent_id": "monitor", "tool_name": "llm_digest", "result_len": len(qualified)})
                                alerts = await self._analyzer.create_alerts_from_digest(
                                    digest, qualified
                                )
                                self._stats["total_alerts_created"] += len(alerts)
                                await save_digest(digest)
                                await log_activity_end(aid, "success", {
                                    "items_analyzed": len(qualified),
                                    "alerts_created": len(alerts),
                                }, tokens_used=total_tokens)
                            else:
                                emit("tool_end", {"agent_id": "monitor", "tool_name": "llm_digest", "result_len": 0})
                                await log_activity_end(aid, "success", {"skipped": "cooldown_active"})
                        except Exception as e:
                            await log_activity_end(aid, "error", error=str(e))
                            raise

                    # Mark all pending as analyzed regardless
                    await mark_items_analyzed([it["content_hash"] for it in pending])

            except Exception as e:
                print(f"[Monitor] Analysis error: {e}")
                traceback.print_exc()

            cooldown = self._config.llm_config.get("cooldown_seconds", 300)
            await asyncio.sleep(cooldown)
