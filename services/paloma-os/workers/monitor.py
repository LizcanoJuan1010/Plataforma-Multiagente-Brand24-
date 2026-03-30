"""
PalomaOS - Monitor Proactivo.
Pipeline: Recoleccion (RSS/Trends/Search) -> Preprocesamiento (NLP) -> Analisis (LLM) -> Alertas.
Corre como background task, alimenta el panel MonitorPipeline del Centro Neural.
"""
import asyncio
import json
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR, SOCIAL_MEDIA_KEYWORDS
from features.activity_log import create_activity, complete_activity
from core.orchestrator_telemetry import emit_event
from handlers.social_media_handler import _process_and_store
from logger import get_logger

try:
    from core.sentiment import analyze_sentiment as _analyze_sentiment
except ImportError:
    _analyze_sentiment = None

logger = get_logger("monitor")

MONITOR_DIR = BASE_DIR / "proactive_data" / "monitor"
MONITOR_DIR.mkdir(parents=True, exist_ok=True)

ITEMS_FILE = MONITOR_DIR / "items.json"
ALERTS_FILE = MONITOR_DIR / "alerts.json"
DIGESTS_FILE = MONITOR_DIR / "digests.json"

# SSE subscribers for monitor alerts
monitor_alert_subscribers: list[asyncio.Queue] = []

# In-memory state
_monitor_state = {
    "total_items": 0,
    "pending_analysis": 0,
    "total_digests": 0,
    "total_alerts": 0,
    "last_rss_run": None,
    "last_trends_run": None,
    "last_search_run": None,
    "last_analysis_run": None,
    "running": False,
}


def _load_json(path: Path) -> list:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_json(path: Path, data: list):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def get_monitor_status() -> dict:
    return dict(_monitor_state)


def get_monitor_items(limit: int = 50) -> list[dict]:
    items = _load_json(ITEMS_FILE)
    return sorted(items, key=lambda x: x.get("collected_at", ""), reverse=True)[:limit]


def get_monitor_alerts(limit: int = 20) -> list[dict]:
    alerts = _load_json(ALERTS_FILE)
    return sorted(alerts, key=lambda x: x.get("created_at", ""), reverse=True)[:limit]


def _save_item(item: dict):
    items = _load_json(ITEMS_FILE)
    items.append(item)
    # Keep max 500 items
    if len(items) > 500:
        items = items[-500:]
    _save_json(ITEMS_FILE, items)


def _classify_alert_sentiment(alert: dict) -> dict:
    """Add sentiment field to alert using NLP analysis."""
    if _analyze_sentiment is None:
        return alert
    text = f"{alert.get('title', '')} {alert.get('message', '')}".strip()
    if not text:
        return alert
    try:
        result = _analyze_sentiment(text[:500])
        label_map = {"POS": "positive", "NEG": "negative", "NEU": "neutral"}
        alert["sentiment"] = label_map.get(result.get("label", "NEU"), "neutral")
        alert["sentiment_score"] = result.get("score", 0.0)
    except Exception:
        alert["sentiment"] = "neutral"
        alert["sentiment_score"] = 0.0
    return alert


def _save_alert(alert: dict):
    alert = _classify_alert_sentiment(alert)
    alerts = _load_json(ALERTS_FILE)
    alerts.append(alert)
    _save_json(ALERTS_FILE, alerts)
    _monitor_state["total_alerts"] = len(alerts)

    # Broadcast alert via SSE
    dead = []
    for queue in monitor_alert_subscribers:
        try:
            queue.put_nowait(alert)
        except asyncio.QueueFull:
            dead.append(queue)
    for q in dead:
        if q in monitor_alert_subscribers:
            monitor_alert_subscribers.remove(q)

    # Emit telemetry
    emit_event({
        "type": "alert_created",
        "agent_id": "proactive_monitor",
        "agent_name": "Monitor Proactivo",
        "context": alert.get("type", "general"),
    })

    # Dispatch to Telegram via centralized queue (sync-safe)
    from features.alert_dispatcher import enqueue_alert
    enqueue_alert({
        "title": alert.get("title", ""),
        "message": alert.get("message", "")[:500],
        "severity": alert.get("severity", "info"),
        "category": alert.get("category", alert.get("type", "general")),
        "timestamp": alert.get("created_at", ""),
        "source_name": alert.get("source_name", ""),
        "source_url": alert.get("source_url", ""),
    })


def _save_digest(digest: dict):
    digests = _load_json(DIGESTS_FILE)
    digests.append(digest)
    if len(digests) > 100:
        digests = digests[-100:]
    _save_json(DIGESTS_FILE, digests)
    _monitor_state["total_digests"] = len(digests)


# ---- Collection Sources ----

async def _collect_rss() -> list[dict]:
    """Recolecta noticias de fuentes RSS colombianas relevantes."""
    items = []

    KEYWORDS = SOCIAL_MEDIA_KEYWORDS

    # Try FreshRSS first (if available)
    try:
        from clients.freshrss_client import is_available, get_unread_items, FRESHRSS_URL
        if FRESHRSS_URL and await is_available():
            freshrss_items = await get_unread_items(limit=50)
            for item in freshrss_items:
                # Normalize to monitor item format
                normalized = {
                    "id": uuid.uuid4().hex[:12],
                    "title": item.get("title", ""),
                    "text": item.get("description", "")[:500],
                    "url": item.get("link", ""),
                    "source": f"freshrss:{item.get('source', 'unknown')}",
                    "collected_at": datetime.now(timezone.utc).isoformat(),
                    "analyzed": False,
                }
                # Keyword filter (same as existing)
                text_lower = (normalized["title"] + " " + normalized["text"]).lower()
                if any(kw.lower() in text_lower for kw in KEYWORDS):
                    items.append(normalized)
            logger.info(f"FreshRSS: {len(freshrss_items)} items, {len([i for i in items if i.get('source','').startswith('freshrss:')])} relevantes")
    except Exception as e:
        logger.warning(f"FreshRSS no disponible, usando feedparser: {e}")

    try:
        import feedparser
    except ImportError:
        return items

    RSS_FEEDS = [
        "https://www.eltiempo.com/rss/politica.xml",
        "https://www.semana.com/rss/nacion.xml",
        "https://www.elespectador.com/rss/politica.xml",
        "https://www.rcnradio.com/rss/politica.xml",
    ]

    loop = asyncio.get_running_loop()
    for feed_url in RSS_FEEDS:
        try:
            feed = await loop.run_in_executor(None, feedparser.parse, feed_url)
            for entry in feed.entries[:5]:
                title = entry.get("title", "")
                summary = entry.get("summary", "")
                link = entry.get("link", "")

                # Filter: only if keywords are mentioned
                combined = f"{title} {summary}".lower()
                if any(kw.lower() in combined for kw in SOCIAL_MEDIA_KEYWORDS):
                    items.append({
                        "id": uuid.uuid4().hex[:12],
                        "source": "rss",
                        "title": title,
                        "text": summary[:500],
                        "url": link,
                        "feed": feed_url.split("/")[2],
                        "collected_at": datetime.now(timezone.utc).isoformat(),
                        "analyzed": False,
                    })
        except Exception as e:
            logger.error(f"[Monitor] RSS error ({feed_url}): {e}", exc_info=True)

    return items


async def _collect_web_search() -> list[dict]:
    """Busqueda web de noticias recientes sobre la campana."""
    items = []
    try:
        from ddgs import DDGS
    except ImportError:
        try:
            from duckduckgo_search import DDGS
        except ImportError:
            return items

    # Filtro de relevancia: solo noticias que mencionan temas de campaña colombiana
    RELEVANCE_TERMS = [
        "paloma", "valencia", "cepeda", "petro", "uribe", "centro democr",
        "pacto hist", "eleccion", "candidat", "president", "campana",
        "colombia", "bogota", "senado", "congreso", "reform", "seguridad",
        "corrupcion", "paz total", "fico", "fajardo", "vargas lleras",
    ]

    loop = asyncio.get_running_loop()
    for keyword in SOCIAL_MEDIA_KEYWORDS[:3]:  # Limitar queries para free-tier
        try:
            query = f'"{keyword}" Colombia 2026'

            def _search(q=query):
                with DDGS() as ddgs:
                    return list(ddgs.news(q, max_results=5, region="co-es"))

            results = await loop.run_in_executor(None, _search)
            for r in results:
                title = r.get("title", "")
                body = r.get("body", "")
                combined = f"{title} {body}".lower()

                # Filtro: solo si menciona temas colombianos relevantes
                if not any(term in combined for term in RELEVANCE_TERMS):
                    continue

                items.append({
                    "id": uuid.uuid4().hex[:12],
                    "source": "web_search",
                    "title": title,
                    "text": body[:500],
                    "url": r.get("url", ""),
                    "keyword": keyword,
                    "collected_at": datetime.now(timezone.utc).isoformat(),
                    "analyzed": False,
                })
        except Exception as e:
            msg = str(e)
            if "No results" in msg or "Ratelimit" in msg:
                logger.debug(f"[Monitor] DDG sin resultados: {keyword}")
            else:
                logger.warning(f"[Monitor] Search error: {msg}")
        await asyncio.sleep(3)  # Pausa entre queries DDG

    return items


# ---- Analysis (LLM) ----

async def _analyze_batch(items: list[dict], orchestrator) -> dict | None:
    """Analiza un batch de items con el agente social_media_radar."""
    if not items:
        return None

    agent = orchestrator.get_agent("social_media_radar")
    if not agent:
        agent = orchestrator.get_agent("trend_researcher")
    if not agent:
        return None

    # Build summary of items for analysis
    items_text = "\n".join(
        f"- [{i+1}] {item['title']} ({item['source']}): {item['text'][:200]}"
        for i, item in enumerate(items[:10])
    )

    prompt = (
        f"TAREA PROACTIVA - ANALISIS DE INTELIGENCIA ELECTORAL\n\n"
        f"Se han recolectado {len(items)} items de noticias y redes sociales.\n"
        f"Fecha: {datetime.now().strftime('%d/%m/%Y %H:%M')}\n"
        f"Candidata: Paloma Valencia (Centro Democratico) — #ConFirmezaYCorazon\n\n"
        f"ITEMS:\n{items_text}\n\n"
        f"INSTRUCCIONES — Para CADA noticia relevante (ALTA o MEDIA), genera:\n\n"
        f"## 1. RESUMEN EJECUTIVO\n"
        f"Resume la noticia en 3-4 lineas. Explica por que es relevante para la campana.\n"
        f"Clasifica: [CRISIS] / [OPORTUNIDAD] / [MENCION] / [TENDENCIA]\n"
        f"Severidad: CRITICO / ALTO / MEDIO / BAJO\n\n"
        f"## 2. IDEA DE POST PARA REDES\n"
        f"Genera un post listo para publicar (tweet de max 280 chars) en la voz de Paloma.\n"
        f"Debe posicionar a Paloma como lider en el tema. Incluye hashtag de campana.\n\n"
        f"## 3. GUION DE VIDEO (30-60 seg)\n"
        f"Escribe un guion corto para TikTok/Reels que aproveche esta noticia:\n"
        f"- HOOK (3 seg): Frase de apertura que enganche\n"
        f"- CUERPO (20-40 seg): Posicion de Paloma sobre el tema\n"
        f"- CTA (5 seg): Llamado a la accion\n"
        f"- TEXTO EN PANTALLA sugerido\n\n"
        f"## 4. CLASIFICACION\n"
        f"- Relevancia: ALTA / MEDIA / BAJA\n"
        f"- Tipo: CRISIS / OPORTUNIDAD / MENCION / TENDENCIA\n"
        f"- Entidades mencionadas: (Paloma, Petro, Cepeda, etc.)\n"
        f"- Sentimiento general del tema: POSITIVO / NEGATIVO / NEUTRO\n\n"
        f"IMPORTANTE: Si detectas una CRISIS o ATAQUE contra Paloma, marca como CRITICO.\n"
        f"Prioriza noticias donde Paloma pueda tomar posicion y ganar terreno narrativo.\n"
    )

    activity = create_activity(
        agent_id=agent.id,
        agent_name=agent.name,
        action="monitor_analysis",
        metadata={"items_count": len(items)},
    )

    emit_event({
        "type": "activity_update",
        "agent_id": agent.id,
        "agent_name": agent.name,
        "activity_id": activity["id"],
        "action": "Analisis de monitoreo",
        "status": "running",
    })

    try:
        response = await orchestrator.run_agent(
            agent_id=agent.id,
            user_message=prompt,
        )

        tokens_est = len(prompt) // 4 + len(response) // 4
        completed = complete_activity(
            activity["id"],
            status="success",
            result={"response_length": len(response), "preview": response[:500]},
            tokens_used=tokens_est,
        )

        emit_event({
            "type": "activity_update",
            "agent_id": agent.id,
            "agent_name": agent.name,
            "activity_id": activity["id"],
            "action": "Analisis de monitoreo",
            "status": "success",
            "duration_ms": completed["duration_ms"] if completed else None,
            "tokens_used": tokens_est,
        })

        # Create digest
        digest = {
            "id": uuid.uuid4().hex[:12],
            "created_at": datetime.now(timezone.utc).isoformat(),
            "items_analyzed": len(items),
            "analysis": response[:5000],
            "agent_id": agent.id,
        }
        _save_digest(digest)

        # Parse response to extract individual alerts per news item
        _extract_and_save_alerts(response, items, agent.id, agent.name)

        return digest

    except Exception as e:
        error_msg = str(e)
        complete_activity(activity["id"], status="error", error=error_msg)
        emit_event({
            "type": "activity_update",
            "agent_id": agent.id,
            "agent_name": agent.name,
            "activity_id": activity["id"],
            "action": "Analisis de monitoreo",
            "status": "error",
            "error": error_msg,
        })
        return None


def _extract_and_save_alerts(response: str, items: list[dict], agent_id: str, agent_name: str):
    """Extrae alertas del análisis del LLM.
    Busca noticias individuales (NOTICIA N: titulo) y crea una alerta por cada una
    con su análisis completo (resumen + post + guión + clasificación).
    Si no encuentra noticias individuales, guarda una sola alerta con todo el análisis.
    """
    import re

    now = datetime.now(timezone.utc).isoformat()

    # Detect overall type from response
    response_upper = response.upper()
    crisis_kw = ["CRITICO", "CRISIS", "URGENTE", "ATAQUE VIRAL"]
    opportunity_kw = ["OPORTUNIDAD", "FAVORABLE"]

    # Split by news item patterns the LLM uses:
    # "## ITEM 1 & 7: titulo", "NOTICIA 2: titulo", "**ITEM 3:** titulo", etc.
    news_pattern = re.compile(
        r'(?:^|\n)\s*(?:#{1,4}\s*)?(?:\*\*)?'
        r'(?:NOTICIA|ITEM|NOTICIAS?)\s*'
        r'(\d+(?:\s*[&y,]\s*\d+)*)'  # "1", "1 & 7", "2, 3"
        r'\s*[:\.\-]\s*'
        r'(.+?)(?:\*\*)?(?=\n)',
        re.IGNORECASE | re.MULTILINE,
    )
    matches = list(news_pattern.finditer(response))

    # Build source URL map from items
    source_urls = {item.get("title", "")[:50]: item.get("url", "") for item in items if item.get("url")}
    all_urls = [item.get("url", "") for item in items if item.get("url")]

    if matches:
        # Split response into sections per news item
        alert_count = 0
        for i, match in enumerate(matches):
            start = match.start()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(response)
            section = response[start:end].strip()

            # Extract title (clean markdown)
            title = match.group(2).strip().strip("*").strip()
            if len(title) < 5:
                continue

            # Determine type from section content
            sec_upper = section.upper()
            if any(kw in sec_upper for kw in crisis_kw):
                sev, stype = "critical", "crisis"
            elif any(kw in sec_upper for kw in opportunity_kw):
                sev, stype = "warning", "oportunidad"
            elif "TENDENCIA" in sec_upper:
                sev, stype = "info", "tendencia"
            else:
                sev, stype = "info", "mencion"

            # Try to find matching source URL
            source_url = ""
            for src_title, url in source_urls.items():
                if any(word in title.lower() for word in src_title.lower().split()[:3] if len(word) > 3):
                    source_url = url
                    break
            if not source_url and all_urls:
                # Use item index if available
                item_nums = re.findall(r'\d+', match.group(1))
                for num in item_nums:
                    idx = int(num) - 1
                    if 0 <= idx < len(items) and items[idx].get("url"):
                        source_url = items[idx]["url"]
                        break

            _save_alert({
                "id": uuid.uuid4().hex[:12],
                "agent_id": agent_id,
                "agent_name": agent_name,
                "type": stype,
                "severity": sev,
                "category": stype,
                "title": f"[{stype.upper()}] {title[:150]}",
                "message": section[:4000],
                "created_at": now,
                "source": "monitor_analysis",
                "source_url": source_url,
                "source_name": items[0].get("feed", items[0].get("source", "")) if items else "",
                "read": False,
            })
            alert_count += 1

        _save_content_from_analysis(response, items, now)
        logger.info(f"[Monitor] {alert_count} alertas generadas (por noticia)")
        return

    # No individual news items found — save as single comprehensive alert
    if any(kw in response_upper for kw in crisis_kw):
        sev, stype = "critical", "crisis"
    elif any(kw in response_upper for kw in opportunity_kw):
        sev, stype = "warning", "oportunidad"
    else:
        sev, stype = "info", "mencion"

    # Extract a clean title from first meaningful line
    title = "Análisis de inteligencia electoral"
    for line in response.split("\n"):
        clean = line.strip().strip("#").strip("*").strip()
        if clean and len(clean) > 15 and not clean.startswith("He consultado"):
            title = clean[:150]
            break

    # Append source links to message
    source_links = "\n\n---\n**Fuentes:**\n"
    for item in items[:10]:
        if item.get("url"):
            source_links += f"- [{item.get('title', 'Fuente')[:80]}]({item['url']})\n"

    _save_alert({
        "id": uuid.uuid4().hex[:12],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "type": stype,
        "severity": sev,
        "category": stype,
        "title": f"[{stype.upper()}] {title}",
        "message": (response + source_links)[:5000],
        "created_at": now,
        "source": "monitor_analysis",
        "source_url": items[0].get("url", "") if items else "",
        "source_name": items[0].get("feed", items[0].get("source", "")) if items else "",
        "read": False,
    })
    _save_content_from_analysis(response, items, now)
    logger.info("[Monitor] 1 alerta generada (análisis completo)")


def _save_content_from_analysis(response: str, items: list[dict], timestamp: str):
    """Extrae ideas de post y guiones de video del análisis y los guarda
    en los storages de contenido y video para que estén disponibles
    en los módulos de Content y Video Strategy.
    """
    import re

    # Extract post ideas (lines after "IDEA DE POST" or "POST PARA REDES")
    post_match = re.findall(
        r'(?:IDEA DE POST|POST PARA REDES)[^\n]*\n((?:.*\n?){1,5})',
        response, re.IGNORECASE,
    )

    # Extract video scripts (sections after "GUION DE VIDEO")
    video_match = re.findall(
        r'(?:GUION DE VIDEO|GUIÓN DE VIDEO)[^\n]*\n((?:.*\n?){1,15})',
        response, re.IGNORECASE,
    )

    # Save to content drafts
    if post_match or video_match:
        try:
            from storage.content_storage import save_draft
            for i, post in enumerate(post_match):
                post_text = post.strip()
                if len(post_text) > 20:
                    save_draft({
                        "platform": "twitter",
                        "content": post_text,
                        "source": "monitor_intelligence",
                        "status": "draft",
                        "created_at": timestamp,
                    })
        except Exception as e:
            logger.warning(f"[Monitor] No se pudo guardar draft de contenido: {e}")

    if video_match:
        try:
            from storage.video_storage import save_brief
            for i, script in enumerate(video_match):
                script_text = script.strip()
                if len(script_text) > 30:
                    save_brief({
                        "platform": "tiktok",
                        "script": script_text,
                        "source": "monitor_intelligence",
                        "status": "draft",
                        "created_at": timestamp,
                    })
        except Exception as e:
            logger.warning(f"[Monitor] No se pudo guardar brief de video: {e}")


# ---- News → Sentiment Pipeline Bridge ----

_DOMAIN_TO_SOURCE = {
    "www.eltiempo.com": "eltiempo",
    "www.semana.com": "semana",
    "www.elespectador.com": "elespectador",
    "www.rcnradio.com": "rcnradio",
    "caracol.com.co": "caracol",
    "news.google.com": "google_news",
    "www.bluradio.com": "bluradio",
    "www.wradio.com.co": "wradio",
}


async def _feed_news_to_sentiment(items: list[dict]):
    """Alimenta items de noticias al pipeline de sentimiento de redes sociales
    para que reciban analisis de sentimiento, deteccion de entidades, y storage unificado."""
    fed = 0
    for item in items:
        feed_domain = item.get("feed", "")
        source_name = item.get("source", "")
        # Normalizar dominio a nombre de periodico
        news_source = _DOMAIN_TO_SOURCE.get(feed_domain, "")
        if not news_source and source_name:
            # Intentar extraer de source (ej. "freshrss:eltiempo.com")
            for domain, ns in _DOMAIN_TO_SOURCE.items():
                if domain.replace("www.", "") in source_name.lower():
                    news_source = ns
                    break
        if not news_source:
            news_source = feed_domain or "unknown"

        comment = {
            "platform": "news",
            "source_type": "news",
            "news_source": news_source,
            "author": news_source,
            "text": f"{item.get('title', '')}. {item.get('text', '')}".strip(". "),
            "url": item.get("url", ""),
            "keyword": item.get("keyword", ""),
        }
        result = await _process_and_store(comment)
        if result:
            fed += 1
    if fed:
        logger.info(f"[Monitor] {fed} noticias alimentadas al pipeline de sentimiento")


# ---- Monitor Loop ----

async def monitor_loop(orchestrator):
    """
    Background task: pipeline proactivo de monitoreo.
    Ciclo: Recolectar -> Almacenar -> Analizar (LLM) -> Alertar
    Intervalo: 30 minutos (configurable)
    """
    MONITOR_INTERVAL = 1800  # 30 minutos
    ANALYSIS_EVERY_N_CYCLES = 1  # Analizar con LLM cada ciclo (30 min)

    logger.info("[Monitor] Pipeline proactivo iniciado")
    await asyncio.sleep(45)  # Espera inicial
    _monitor_state["running"] = True
    cycle_count = 0

    while True:
        try:
            cycle_count += 1
            now = datetime.now(timezone.utc).isoformat()

            # Phase 1: Collect from RSS
            rss_items = await _collect_rss()
            _monitor_state["last_rss_run"] = now
            for item in rss_items:
                _save_item(item)

            # Phase 2: Collect from web search
            search_items = await _collect_web_search()
            _monitor_state["last_search_run"] = now

            for item in search_items:
                _save_item(item)

            # Update counts
            all_items = _load_json(ITEMS_FILE)
            pending = [i for i in all_items if not i.get("analyzed", True)]
            _monitor_state["total_items"] = len(all_items)
            _monitor_state["pending_analysis"] = len(pending)

            collected_count = len(rss_items) + len(search_items)
            logger.info(f"[Monitor] Ciclo {cycle_count}: {collected_count} items recolectados, {len(pending)} pendientes de analisis")

            # Phase 2.5: Feed news items into sentiment pipeline
            await _feed_news_to_sentiment(rss_items + search_items)

            # Phase 3: LLM Analysis (every N cycles to save tokens)
            if cycle_count % ANALYSIS_EVERY_N_CYCLES == 0 and pending:
                _monitor_state["last_analysis_run"] = now
                digest = await _analyze_batch(pending[:10], orchestrator)

                # Mark analyzed items
                if digest:
                    analyzed_ids = {i["id"] for i in pending[:10]}
                    for item in all_items:
                        if item["id"] in analyzed_ids:
                            item["analyzed"] = True
                    _save_json(ITEMS_FILE, all_items)
                    _monitor_state["pending_analysis"] = max(0, _monitor_state["pending_analysis"] - len(analyzed_ids))

        except Exception as e:
            logger.error(f"[Monitor] Error en ciclo {cycle_count}: {e}", exc_info=True)

        await asyncio.sleep(MONITOR_INTERVAL)
