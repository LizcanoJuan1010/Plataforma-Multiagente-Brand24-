"""
PalomaOS - Legal Handler (Monitor Juridico Proactivo).
Pipeline: RSS/Web scan -> Filtrado por keywords -> Clasificacion LLM -> Alertas.
Patron similar a monitor.py.
"""
import asyncio
import json
import re
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None

try:
    import httpx
except ImportError:
    httpx = None

from config import BASE_DIR
from logger import get_logger

logger = get_logger("legal_handler")

from storage.legal_storage import (
    save_alert, get_alerts, save_norm, get_norms,
    get_legal_stats,
)
from core.orchestrator_telemetry import emit_event

# ---- Configuration ----

try:
    from config import LEGAL_SCAN_INTERVAL, LEGAL_KEYWORDS
except ImportError:
    LEGAL_SCAN_INTERVAL = 1800
    LEGAL_KEYWORDS = ["Paloma Valencia", "reforma electoral", "garantias electorales", "CNE"]

# RSS feeds de fuentes juridicas colombianas
# Note: Many .gov.co sites don't expose stable RSS feeds.  We keep the
# canonical URLs but also add Google News RSS as a reliable fallback.
LEGAL_RSS_FEEDS = [
    {
        "name": "Senado de Colombia",
        "url": "https://www.senado.gov.co/index.php/component/content/?format=feed&type=rss",
        "fuente": "Gaceta del Congreso",
    },
    {
        "name": "Corte Constitucional",
        "url": "https://www.corteconstitucional.gov.co/rss/rss.xml",
        "fuente": "Corte Constitucional",
    },
    # NOTA: SUIN-Juriscol, Imprenta Nacional y CNE rss endpoints retornan
    # CERTIFICATE_VERIFY_FAILED + 404 (validado 2026-04-17). Quedan removidos
    # de la rotación para no contaminar logs. La cobertura legal queda con
    # Senado, Corte Constitucional, Procuraduria y Google News fallbacks.
    {
        "name": "Diario Oficial (Imprenta Nacional)",
        "url": "http://www.imprenta.gov.co/diariop/diario2.rss",
        "fuente": "Diario Oficial de Colombia",
    },
    {
        "name": "Procuraduria General",
        "url": "https://www.procuraduria.gov.co/rss.xml",
        "fuente": "Procuraduria General de la Nacion",
    },
    # Google News RSS fallbacks — reliable and always available
    {
        "name": "Google News - Electoral Colombia",
        "url": "https://news.google.com/rss/search?q=reforma+electoral+Colombia+2026&hl=es-419&gl=CO&ceid=CO:es-419",
        "fuente": "Google News (Electoral)",
    },
    {
        "name": "Google News - Paloma Valencia Legal",
        "url": "https://news.google.com/rss/search?q=Paloma+Valencia+juridico+OR+investigacion+OR+demanda+OR+tutela&hl=es-419&gl=CO&ceid=CO:es-419",
        "fuente": "Google News (Paloma Legal)",
    },
    {
        "name": "Google News - CNE Elecciones",
        "url": "https://news.google.com/rss/search?q=CNE+elecciones+Colombia+2026+resolucion&hl=es-419&gl=CO&ceid=CO:es-419",
        "fuente": "Google News (CNE)",
    },
    {
        "name": "Google News - Proyectos de Ley Colombia",
        "url": "https://news.google.com/rss/search?q=proyecto+de+ley+Colombia+2026+Congreso&hl=es-419&gl=CO&ceid=CO:es-419",
        "fuente": "Google News (Legislativo)",
    },
]

# Web search queries para monitoreo juridico
LEGAL_SEARCH_QUERIES = [
    "Paloma Valencia investigacion judicial 2026",
    "reforma electoral Colombia 2026 proyecto ley",
    "CNE resolucion campana presidencial 2026",
    "Consejo Estado demanda electoral 2026",
    "Procuraduria inhabilidad candidato presidencial 2026",
    # Diario Oficial - fallback web search
    "diario oficial Colombia decreto ley 2026",
    # CNE keywords
    "CNE resolucion electoral Colombia",
    "Consejo Nacional Electoral resolucion 2026",
    # Procuraduria keywords
    "Procuraduria falta disciplinaria candidato 2026",
    "Procuraduria General sancion disciplinaria",
    # Consejo de Estado keywords
    "Consejo de Estado sentencia nulidad electoral 2026",
    "Consejo de Estado demanda nulidad electoral Colombia",
]

# SSE subscribers for legal alerts
legal_alert_subscribers: list[asyncio.Queue] = []

# In-memory state
_legal_state = {
    "total_scans": 0,
    "total_alerts": 0,
    "total_norms": 0,
    "last_scan": None,
    "running": False,
}

# Deduplication set (bounded)
_seen_items: set[str] = set()
_MAX_SEEN = 2000


def _dedup_key(title: str, source: str) -> str:
    return f"{source}:{title[:80].lower().strip()}"


def _is_relevant(text: str) -> bool:
    """Check if text contains any legal keyword."""
    text_lower = text.lower()
    for kw in LEGAL_KEYWORDS:
        if kw.lower() in text_lower:
            return True
    # Also check for generic legal terms relevant to the campaign
    legal_terms = [
        "campana presidencial", "elecciones 2026", "financiacion electoral",
        "ley de garantias", "nulidad inscripcion", "inhabilidad",
        "tutela", "derecho peticion", "procuraduria", "fiscalia",
        "consejo estado", "corte constitucional",
        "diario oficial", "decreto ley", "resolucion cne",
        "consejo nacional electoral", "falta disciplinaria",
        "nulidad electoral", "sentencia consejo de estado",
        "procuraduria general", "imprenta nacional",
    ]
    for term in legal_terms:
        if term in text_lower:
            return True
    return False


# ---- RSS Collection ----

async def _fetch_rss(feed: dict) -> list[dict]:
    """Fetch and parse a single RSS feed."""
    if not httpx:
        return []
    items = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(feed["url"])
            resp.raise_for_status()
        root = ET.fromstring(resp.text)
        for item in root.iter("item"):
            title = item.findtext("title", "").strip()
            link = item.findtext("link", "").strip()
            desc = item.findtext("description", "").strip()
            pub_date = item.findtext("pubDate", "").strip()

            if not title:
                continue

            key = _dedup_key(title, feed["name"])
            if key in _seen_items:
                continue

            full_text = f"{title} {desc}"
            if not _is_relevant(full_text):
                continue

            _seen_items.add(key)
            if len(_seen_items) > _MAX_SEEN:
                # Evict oldest (just clear half)
                to_remove = list(_seen_items)[:_MAX_SEEN // 2]
                for k in to_remove:
                    _seen_items.discard(k)

            items.append({
                "titulo": title,
                "descripcion": desc[:500],
                "enlace": link,
                "fecha": pub_date or datetime.now(timezone.utc).isoformat(),
                "fuente": feed["fuente"],
                "source_feed": feed["name"],
            })
    except httpx.HTTPStatusError as e:
        if e.response.status_code == 404:
            logger.debug(f"[Legal RSS] {feed['name']}: 404 (feed no disponible)")
        else:
            logger.warning(f"[Legal RSS] {feed['name']}: HTTP {e.response.status_code}")
    except Exception as e:
        # Errores de transporte/SSL/timeouts son ruido conocido en sitios .gov.co —
        # los Google News fallbacks ya cubren la cobertura. Bajamos a debug.
        msg = str(e)
        if any(tag in msg for tag in ("CERTIFICATE_VERIFY_FAILED", "ConnectError", "ReadTimeout", "ConnectTimeout", "not well-formed")):
            logger.debug(f"[Legal RSS] {feed['name']}: {msg[:120]}")
        else:
            logger.warning(f"[Legal RSS] Error fetching {feed['name']}: {e}")
    return items


async def _fetch_freshrss_legal() -> list[dict]:
    """Fetch legal items from FreshRSS if available."""
    try:
        from clients.freshrss_client import is_available, get_unread_items, FRESHRSS_URL
        if not FRESHRSS_URL or not await is_available():
            return []
        items = await get_unread_items(category="Legal", limit=30)
        # Normalize to legal handler format
        normalized = []
        for item in items:
            if _is_relevant(item.get("title", "") + " " + item.get("description", "")):
                normalized.append({
                    "titulo": item.get("title", ""),
                    "enlace": item.get("link", ""),
                    "descripcion": item.get("description", "")[:500],
                    "fecha": item.get("published", ""),
                    "fuente": f"FreshRSS: {item.get('source', 'N/A')}",
                })
        return normalized
    except Exception as e:
        logger.warning(f"FreshRSS legal fetch failed: {e}")
        return []


async def collect_rss_sources() -> list[dict]:
    """Collect items from all RSS feeds in parallel."""
    tasks = [_fetch_rss(feed) for feed in LEGAL_RSS_FEEDS]
    tasks.append(_fetch_freshrss_legal())  # Add FreshRSS
    results = await asyncio.gather(*tasks, return_exceptions=True)
    items = []
    for r in results:
        if isinstance(r, list):
            items.extend(r)
    return items


# ---- Web Search Collection ----

async def collect_web_search() -> list[dict]:
    """Search for legal news via cadena multi-provider OSS."""
    from clients.web_search_client import safe_ddg_news
    items = []
    for query in LEGAL_SEARCH_QUERIES:
        try:
            results = await safe_ddg_news(query, max_results=3, region="co-es")
            for r in results:
                title = r.get("title", "")
                body = r.get("snippet") or r.get("body", "")
                url = r.get("url") or r.get("href", "")
                key = _dedup_key(title, "web_search")
                if key in _seen_items:
                    continue
                if not _is_relevant(f"{title} {body}"):
                    continue
                _seen_items.add(key)
                items.append({
                    "titulo": title,
                    "descripcion": body[:500],
                    "enlace": url,
                    "fecha": r.get("date", datetime.now(timezone.utc).isoformat()),
                    "fuente": r.get("source", "Web"),
                    "source_feed": "DuckDuckGo News",
                })
        except Exception as e:
            logger.error(f"[Legal Search] Error for '{query}': {e}", exc_info=True)
        await asyncio.sleep(1)  # Rate limit
    return items


# ---- Classification ----

def _classify_severity(text: str) -> str:
    """Rule-based severity classification before LLM."""
    text_lower = text.lower()
    critical_patterns = [
        "investigacion", "fiscalia", "imputacion", "captura",
        "acusacion", "detencion", "apertura investigacion",
        "nulidad inscripcion", "inhabilidad confirmada",
    ]
    medium_patterns = [
        "proyecto de ley", "debate", "reforma", "demanda",
        "queja disciplinaria", "procuraduria", "tutela",
        "recurso", "apelacion",
    ]
    for p in critical_patterns:
        if p in text_lower:
            return "critica"
    for p in medium_patterns:
        if p in text_lower:
            return "media"
    return "info"


def _detect_norm_type(text: str) -> str | None:
    """Detect if an item is a trackable norm and return its type."""
    text_lower = text.lower()
    if any(k in text_lower for k in ("proyecto de ley", "pl ", "pl-")):
        return "proyecto_ley"
    if any(k in text_lower for k in ("decreto ", "decreto-ley")):
        return "decreto"
    if any(k in text_lower for k in ("sentencia ", "sentencia-", "su-", "c-", "t-")):
        return "sentencia"
    if any(k in text_lower for k in ("resolucion ", "resolucion-", "res.")):
        return "resolucion"
    if any(k in text_lower for k in ("acuerdo ", "acuerdo-")):
        return "acuerdo"
    return None


def _is_opponent_action(text: str) -> bool:
    """Check if an item relates to opponent legal actions against the campaign."""
    text_lower = text.lower()
    opponent_patterns = [
        "demanda", "denuncia", "queja", "accion popular",
        "tutela contra", "nulidad", "recurso contra",
        "oposicion", "opositor", "impugnacion",
        "investigacion contra", "acusacion contra",
    ]
    return any(p in text_lower for p in opponent_patterns)


async def classify_and_store_items(items: list[dict]):
    """Classify items and store as alerts AND norms when applicable."""
    from features.entity_extractor import extract_candidates
    for item in items:
        full_text = f"{item['titulo']} {item.get('descripcion', '')}"
        severity = _classify_severity(full_text)

        alert = save_alert({
            "tipo": severity,
            "titulo": item["titulo"],
            "descripcion": item.get("descripcion", ""),
            "fuente": item.get("fuente", ""),
            "enlace": item.get("enlace", ""),
            "es_accion_opositor": _is_opponent_action(full_text),
            "entities": extract_candidates(full_text),
        })

        # Also save as a tracked norm if it looks like legislation/regulation
        norm_type = _detect_norm_type(full_text)
        if norm_type:
            save_norm({
                "tipo": norm_type,
                "titulo": item["titulo"],
                "entidad": item.get("fuente", ""),
                "estado": "en_tramite" if norm_type == "proyecto_ley" else "vigente",
                "relevancia": severity,
                "resumen_ia": item.get("descripcion", "")[:400],
                "impacto_campana": "",
                "enlace": item.get("enlace", ""),
            })
            _legal_state["total_norms"] += 1

        # Broadcast to SSE subscribers
        for q in legal_alert_subscribers:
            try:
                q.put_nowait(alert)
            except asyncio.QueueFull:
                pass

        # Emit telemetry
        emit_event({
            "type": "legal_alert",
            "severity": severity,
            "title": item["titulo"][:100],
            "source": item.get("fuente", ""),
        })

    _legal_state["total_alerts"] += len(items)


# ---- Main Loop ----

async def legal_scan_loop(orchestrator=None):
    """Background loop that scans legal sources periodically."""
    _legal_state["running"] = True
    logger.info(f"[Legal Monitor] Iniciando monitoreo juridico (intervalo: {LEGAL_SCAN_INTERVAL}s)")

    # Wait for startup
    await asyncio.sleep(10)

    while True:
        try:
            await scan_legal_sources_once()
        except Exception as e:
            logger.error(f"[Legal Monitor] Error en scan: {e}", exc_info=True)
        await asyncio.sleep(LEGAL_SCAN_INTERVAL)


async def scan_legal_sources_once():
    """Run one full scan cycle."""
    _legal_state["last_scan"] = datetime.now(timezone.utc).isoformat()
    _legal_state["total_scans"] += 1

    # Collect from all sources
    rss_items = await collect_rss_sources()
    web_items = await collect_web_search()
    all_items = rss_items + web_items

    if all_items:
        await classify_and_store_items(all_items)
        logger.info(f"[Legal Monitor] Scan #{_legal_state['total_scans']}: {len(all_items)} items ({len(rss_items)} RSS, {len(web_items)} web)")
    else:
        logger.info(f"[Legal Monitor] Scan #{_legal_state['total_scans']}: sin nuevos items")


# ---- Tool Functions (called from tools.py) ----

async def search_legal_sources(query: str) -> str:
    """Search legal sources for a specific query. Used as a tool."""
    results = []

    # Web search with legal context (cadena multi-provider OSS)
    try:
        from clients.web_search_client import safe_ddg_news
        web_results = await safe_ddg_news(
            f"{query} Colombia derecho electoral", max_results=5, region="co-es"
        )
        for r in web_results:
            body = r.get("snippet") or r.get("body", "")
            url = r.get("url") or r.get("href", "")
            results.append(f"- {r.get('title', '')} ({r.get('source', '')})\n  {body[:200]}\n  {url}")
    except Exception:
        pass

    # Also check stored alerts
    alerts = get_alerts(limit=10)
    query_lower = query.lower()
    matching = [a for a in alerts if query_lower in a.get("titulo", "").lower() or query_lower in a.get("descripcion", "").lower()]
    if matching:
        results.append("\n--- Alertas almacenadas relevantes ---")
        for a in matching[:5]:
            results.append(f"- [{a.get('tipo', 'info').upper()}] {a.get('titulo', '')} (Fuente: {a.get('fuente', '')})")

    if not results:
        return f"No se encontraron resultados juridicos para: {query}"
    return "\n\n".join(results)


async def get_recent_legal_alerts_text() -> str:
    """Get recent legal alerts as formatted text. Used as a tool."""
    alerts = get_alerts(limit=10)
    if not alerts:
        return "No hay alertas juridicas recientes."
    lines = ["Alertas juridicas recientes:"]
    for a in alerts:
        sev = a.get("tipo", "info").upper()
        lines.append(f"- [{sev}] {a.get('titulo', '')} | Fuente: {a.get('fuente', '')} | {a.get('fecha', '')}")
        if a.get("descripcion"):
            lines.append(f"  {a['descripcion'][:150]}")
    return "\n".join(lines)


async def get_legal_risk_summary_text() -> str:
    """Get risk summary as formatted text. Used as a tool."""
    from storage.legal_storage import get_risks
    stats = get_legal_stats()
    risks = get_risks(limit=10, status="activo")

    lines = [
        f"Resumen de riesgo legal:",
        f"- Riesgos activos: {stats['riesgos_activos']}",
        f"- Riesgos criticos: {stats['riesgos_criticos']}",
        f"- Alertas sin leer: {stats['alertas_activas']}",
        f"- Casos activos: {stats['casos_activos']}",
    ]
    if risks:
        lines.append("\nRiesgos activos:")
        for r in risks:
            lines.append(f"- [{r.get('categoria', '').upper()}] {r.get('titulo', '')} (P:{r.get('probabilidad', '?')} I:{r.get('impacto', '?')}) - {r.get('estado', '')}")
    return "\n".join(lines)


async def draft_legal_communication_text(arguments: dict) -> str:
    """Generate a draft legal communication. Returns guidance text."""
    tipo = arguments.get("tipo", "derecho_peticion")
    contexto = arguments.get("contexto", "")

    tipo_labels = {
        "derecho_peticion": "Derecho de Peticion (Art. 23 CP, Ley 1755/2015)",
        "tutela": "Accion de Tutela (Art. 86 CP, Decreto 2591/1991)",
        "denuncia_penal": "Denuncia Penal ante Fiscalia General",
        "queja_disciplinaria": "Queja Disciplinaria ante Procuraduria",
        "demanda_electoral": "Demanda Electoral ante Consejo de Estado / CNE",
    }

    label = tipo_labels.get(tipo, tipo)

    return (
        f"BORRADOR DE {label.upper()}\n\n"
        f"Contexto proporcionado: {contexto}\n\n"
        f"NOTA: Este es un borrador generado por IA que REQUIERE revision y aprobacion "
        f"del abogado responsable antes de cualquier envio. El agente juridico ha preparado "
        f"el contexto legal relevante. Proceda a redactar el documento con los fundamentos "
        f"normativos aplicables segun el marco juridico electoral colombiano.\n\n"
        f"Tipo de comunicacion: {label}\n"
        f"Estado: borrador_ia (pendiente de revision humana)"
    )


async def get_case_status_text(arguments: dict) -> str:
    """Get status of a specific legal case. Used as a tool."""
    from storage.legal_storage import get_cases
    case_ref = arguments.get("referencia", "")
    cases = get_cases(limit=100)

    if case_ref:
        matching = [c for c in cases if case_ref.lower() in c.get("referencia", "").lower() or case_ref.lower() in c.get("titulo", "").lower()]
    else:
        matching = cases[:5]

    if not matching:
        return f"No se encontro caso con referencia: {case_ref}" if case_ref else "No hay casos registrados."

    lines = []
    for c in matching:
        lines.append(
            f"Caso {c.get('referencia', '?')}: {c.get('titulo', '')}\n"
            f"  Tipo: {c.get('tipo', '')} | Categoria: {c.get('categoria', '')} | Estado: {c.get('estado', '')}\n"
            f"  Prioridad: {c.get('prioridad', '')} | Abogado: {c.get('abogado_responsable', 'Sin asignar')}\n"
            f"  Proxima actuacion: {c.get('proxima_actuacion', 'N/A')} ({c.get('fecha_proxima_actuacion', '')})\n"
            f"  Documentos: {c.get('documentos_count', 0)}"
        )
    return "\n\n".join(lines)


def get_legal_monitor_status() -> dict:
    return dict(_legal_state)


# ---- Weekly Reports (Outputs 3 & 4) ----

def get_opponent_legal_actions_map() -> dict:
    """Output 3: Mapa de acciones legales de opositores actualizado semanalmente."""
    alerts = get_alerts(limit=200)
    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=7)

    opponent_actions = []
    for a in alerts:
        if not a.get("es_accion_opositor"):
            continue
        fecha = a.get("fecha", "")
        try:
            if fecha and fecha >= week_ago.isoformat():
                opponent_actions.append(a)
        except (TypeError, ValueError):
            opponent_actions.append(a)

    # Group by severity
    by_severity = {"critica": [], "media": [], "info": []}
    for a in opponent_actions:
        sev = a.get("tipo", "info")
        by_severity.setdefault(sev, []).append(a)

    return {
        "periodo": f"{week_ago.strftime('%Y-%m-%d')} a {now.strftime('%Y-%m-%d')}",
        "total_acciones": len(opponent_actions),
        "por_severidad": {k: len(v) for k, v in by_severity.items()},
        "acciones": [
            {
                "titulo": a.get("titulo", ""),
                "tipo": a.get("tipo", "info"),
                "fuente": a.get("fuente", ""),
                "fecha": a.get("fecha", ""),
                "descripcion": a.get("descripcion", "")[:200],
            }
            for a in opponent_actions
        ],
    }


def get_weekly_legal_report() -> dict:
    """Output 4: Reporte semanal consolidado del panorama juridico-politico."""
    from storage.legal_storage import get_risks, get_communications, get_cases

    stats = get_legal_stats()
    alerts = get_alerts(limit=200)
    norms = get_norms(limit=50)
    risks = get_risks(limit=50, status="activo")
    cases = get_cases(limit=50)
    opponent_map = get_opponent_legal_actions_map()

    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=7)

    # Filter alerts from last week
    week_alerts = []
    for a in alerts:
        try:
            if a.get("fecha", "") >= week_ago.isoformat():
                week_alerts.append(a)
        except (TypeError, ValueError):
            pass

    criticas = [a for a in week_alerts if a.get("tipo") == "critica"]
    medias = [a for a in week_alerts if a.get("tipo") == "media"]

    return {
        "titulo": "Reporte Semanal — Panorama Juridico-Politico",
        "periodo": opponent_map["periodo"],
        "fecha_generacion": now.isoformat(),
        "resumen": {
            "total_alertas_semana": len(week_alerts),
            "alertas_criticas": len(criticas),
            "alertas_media": len(medias),
            "normas_monitoreadas": stats["normas_monitoreadas"],
            "riesgos_activos": stats["riesgos_activos"],
            "casos_activos": stats["casos_activos"],
            "comunicaciones_pendientes": stats["comunicaciones_pendientes"],
        },
        "alertas_criticas": [
            {"titulo": a.get("titulo", ""), "fuente": a.get("fuente", ""), "fecha": a.get("fecha", "")}
            for a in criticas
        ],
        "normas_relevantes": [
            {
                "tipo": n.get("tipo", ""),
                "titulo": n.get("titulo", ""),
                "entidad": n.get("entidad", ""),
                "estado": n.get("estado", ""),
                "relevancia": n.get("relevancia", ""),
                "resumen": n.get("resumen_ia", "")[:200],
            }
            for n in norms[:10]
        ],
        "riesgos_activos": [
            {
                "titulo": r.get("titulo", ""),
                "categoria": r.get("categoria", ""),
                "probabilidad": r.get("probabilidad", ""),
                "impacto": r.get("impacto", ""),
            }
            for r in risks
        ],
        "acciones_opositores": opponent_map,
        "casos_resumen": [
            {
                "referencia": c.get("referencia", ""),
                "titulo": c.get("titulo", ""),
                "tipo": c.get("tipo", ""),
                "estado": c.get("estado", ""),
                "proxima_actuacion": c.get("proxima_actuacion", ""),
            }
            for c in cases[:10]
        ],
    }
