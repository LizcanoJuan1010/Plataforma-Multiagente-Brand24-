"""
PalomaOS - RAG Tools.
Herramientas de busqueda que permiten a los agentes consultar
toda la informacion del sistema: noticias, redes sociales, alertas,
perfiles politicos, briefs, datos legales/fiscales, crisis.
Keyword-based search con MongoDB $text + JSON fallback.
"""
import json
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR
from db import get_db

# Data directories (JSON fallback)
_MONITOR_DIR = BASE_DIR / "proactive_data" / "monitor"
_BRIEFS_DIR = BASE_DIR / "briefs_data"
_ALERTS_DIR = BASE_DIR / "proactive_data" / "alerts"
_SOCIAL_DIR = BASE_DIR / "social_media_data"
_LEGAL_DIR = BASE_DIR / "legal_data"
_FISCAL_DIR = BASE_DIR / "fiscal_data"
_CRISIS_DIR = BASE_DIR / "crisis_data"
_PROFILES_DIR = BASE_DIR / "features" / "profiles"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _days_ago(days: int) -> str:
    return (_now() - timedelta(days=days)).isoformat()


def _load_json(path: Path) -> list | dict:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, (list, dict)) else []
    except (json.JSONDecodeError, OSError):
        return []


def _matches_query(text: str, query: str) -> bool:
    """Keyword matching mejorado: busca cada palabra del query en el texto.
    Soporta coincidencia parcial (substring) para capturar variantes
    como 'seguridad' dentro de 'inseguridad', plurales, etc.
    Requiere que al menos la mitad+1 de las palabras coincidan (tolerancia a typos).
    """
    if not text or not query:
        return False
    text_lower = text.lower()
    words = query.lower().split()
    if not words:
        return False
    matches = sum(1 for word in words if word in text_lower)
    # Para queries de 1-2 palabras, exigir todas; para 3+, tolerar 1 fallo
    threshold = len(words) if len(words) <= 2 else len(words) - 1
    return matches >= threshold


def _truncate(text: str, max_len: int = 600) -> str:
    """Trunca texto preservando palabras completas."""
    if not text:
        return ""
    if len(text) <= max_len:
        return text
    # Cortar en el último espacio antes del límite para no partir palabras
    truncated = text[:max_len].rsplit(" ", 1)[0]
    return truncated + "..."


# ---- 1. Search News / Monitor Items ----


async def rag_search_news(query: str = "", days: int = 7, limit: int = 10) -> str:
    """
    Busca noticias y items del monitor. Retorna titulo, fuente, fecha, resumen, sentimiento.
    Si query esta vacio, retorna las mas recientes.
    Usa published_at (fecha de publicacion real) cuando esta disponible,
    con fallback a collected_at.
    """
    cutoff = _days_ago(days)
    results = []

    db = get_db()
    if db is not None:
        try:
            col = db["monitor_items"]
            if query:
                try:
                    cursor = col.find(
                        {"$text": {"$search": query}},
                        {"score": {"$meta": "textScore"}},
                    ).sort([("score", {"$meta": "textScore"})]).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
                except Exception:
                    # Fallback to regex if text index not available
                    pattern = re.compile(re.escape(query), re.IGNORECASE)
                    cursor = col.find(
                        {"$or": [{"title": pattern}, {"text": pattern}]},
                    ).sort("collected_at", -1).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
            else:
                # Filter by published_at if available, fallback to collected_at
                cursor = col.find(
                    {"$or": [
                        {"published_at": {"$gte": cutoff}},
                        {"published_at": {"$exists": False}, "collected_at": {"$gte": cutoff}},
                    ]},
                ).sort("collected_at", -1).limit(limit)
                async for doc in cursor:
                    results.append(doc)
        except Exception:
            pass

    # JSON fallback
    if not results:
        items_file = _MONITOR_DIR / "items.json"
        items = _load_json(items_file)
        if isinstance(items, list):
            for item in items:
                if query and not _matches_query(
                    f"{item.get('title', '')} {item.get('text', '')}", query
                ):
                    continue
                if not query:
                    # Use published_at for freshness when available
                    date_field = item.get("published_at", item.get("collected_at", ""))
                    if date_field < cutoff:
                        continue
                results.append(item)
            results = results[:limit]

    if not results:
        return f"No se encontraron noticias{' para: ' + query if query else ' recientes'}."

    lines = [f"📰 **Noticias encontradas: {len(results)}**\n"]
    for item in results:
        title = item.get("title", "Sin titulo")
        source = item.get("feed", item.get("source", "?"))
        # Show published_at (real news date) when available
        date = item.get("published_at", item.get("collected_at", ""))[:10]
        text = _truncate(item.get("text", ""), 400)
        url = item.get("url", "")
        lines.append(f"- **{title}** ({source}, {date})")
        if text:
            lines.append(f"  {text}")
        if url:
            lines.append(f"  URL: {url}")

    return "\n".join(lines)


# ---- 2. Search Social Media Comments ----


async def rag_search_social(
    query: str = "", platform: str = "", days: int = 7, limit: int = 10
) -> str:
    """
    Busca comentarios y menciones en redes sociales.
    Filtra por plataforma (twitter, instagram, tiktok, facebook, news) y/o texto.
    """
    results = []
    cutoff_date = (_now() - timedelta(days=days)).strftime("%Y-%m-%d")

    # Scan daily comment files
    comments_dir = _SOCIAL_DIR / "comments"
    if comments_dir.exists():
        for fpath in sorted(comments_dir.glob("*.json"), reverse=True):
            date_str = fpath.stem
            if date_str < cutoff_date:
                break
            day_comments = _load_json(fpath)
            if isinstance(day_comments, list):
                for c in day_comments:
                    if platform and c.get("platform", "") != platform:
                        continue
                    if query and not _matches_query(c.get("text", ""), query):
                        continue
                    results.append(c)
                    if len(results) >= limit:
                        break
            if len(results) >= limit:
                break

    if not results:
        return f"No se encontraron menciones{' en ' + platform if platform else ''}{' para: ' + query if query else ''}."

    lines = [f"💬 **Menciones encontradas: {len(results)}**\n"]
    for c in results:
        plat = c.get("platform", "?")
        author = c.get("author", "?")
        text = _truncate(c.get("text", ""), 400)
        sentiment = c.get("sentiment", "?")
        date = c.get("collected_at", c.get("timestamp", ""))[:10]
        emoji = {"POS": "🟢", "NEG": "🔴", "NEU": "⚪"}.get(sentiment, "⚪")
        lines.append(f"- [{plat}] {emoji} @{author} ({date}): {text}")

    return "\n".join(lines)


# ---- 3. Get Recent Briefs ----


async def rag_get_briefs(days: int = 7, limit: int = 5) -> str:
    """
    Retorna briefings diarios recientes con semaforo, resumen ejecutivo y acciones.
    """
    results = []
    cutoff = _days_ago(days)

    db = get_db()
    if db is not None:
        try:
            cursor = db["daily_briefs"].find(
                {"date": {"$gte": cutoff[:10]}},
            ).sort("date", -1).limit(limit)
            async for doc in cursor:
                results.append(doc)
        except Exception:
            pass

    # JSON fallback
    if not results and _BRIEFS_DIR.exists():
        for fpath in sorted(_BRIEFS_DIR.glob("brief_*.json"), reverse=True):
            doc = _load_json(fpath)
            if isinstance(doc, dict):
                if doc.get("date", "") >= cutoff[:10]:
                    results.append(doc)
            if len(results) >= limit:
                break

    if not results:
        return "No hay briefings disponibles en el periodo solicitado."

    lines = [f"📋 **Briefings recientes: {len(results)}**\n"]
    for brief in results:
        data = brief.get("data", brief)
        date = brief.get("date", "?")
        semaforo = data.get("semaforo", "?")
        emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")
        resumen = _truncate(data.get("resumen_ejecutivo", ""), 800)
        acciones = data.get("acciones_recomendadas", [])[:3]

        lines.append(f"### {emoji} Briefing {date} — Semaforo: {semaforo.upper()}")
        lines.append(f"**Resumen:** {resumen}")
        if acciones:
            lines.append("**Acciones recomendadas:**")
            for i, a in enumerate(acciones, 1):
                accion = a if isinstance(a, str) else str(a)
                lines.append(f"  {i}. {_truncate(accion, 300)}")
        lines.append("")

    return "\n".join(lines)


# ---- 4. Search Political Profiles ----


async def rag_search_profiles(query: str = "", limit: int = 5) -> str:
    """
    Busca perfiles politicos en la base de datos de OSINT.
    Busca por nombre, partido, cargo, o temas clave.
    """
    results = []

    db = get_db()
    if db is not None:
        try:
            col = db["profiles"]
            if query:
                try:
                    cursor = col.find(
                        {"$text": {"$search": query}},
                        {"score": {"$meta": "textScore"}},
                    ).sort([("score", {"$meta": "textScore"})]).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
                except Exception:
                    pattern = re.compile(re.escape(query), re.IGNORECASE)
                    cursor = col.find(
                        {"$or": [
                            {"record_id": pattern},
                            {"gremio_principal": pattern},
                            {"tendencia_politica": pattern},
                        ]},
                    ).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
            else:
                cursor = col.find().sort("score_influencia", -1).limit(limit)
                async for doc in cursor:
                    results.append(doc)
        except Exception:
            pass

    # JSON fallback
    if not results and _PROFILES_DIR.exists():
        for fpath in _PROFILES_DIR.glob("*.json"):
            doc = _load_json(fpath)
            if isinstance(doc, dict):
                searchable = " ".join([
                    doc.get("record_id", ""),
                    doc.get("gremio_principal", ""),
                    doc.get("tendencia_politica", ""),
                    " ".join(doc.get("temas_clave", [])),
                ])
                if not query or _matches_query(searchable, query):
                    results.append(doc)
            if len(results) >= limit:
                break

    if not results:
        return f"No se encontraron perfiles{' para: ' + query if query else ''}."

    lines = [f"👤 **Perfiles encontrados: {len(results)}**\n"]
    for p in results:
        record_id = p.get("record_id", "?")
        influence = p.get("score_influencia", "?")
        sector = p.get("gremio_principal", "?")
        tendency = p.get("tendencia_politica", "?")
        risk = p.get("riesgo_reputacional", "?")
        temas = ", ".join(p.get("temas_clave", [])[:5])
        recomendacion = _truncate(p.get("recomendacion_acercamiento", ""), 400)

        lines.append(f"### {record_id} — Influencia: {influence}/100")
        lines.append(f"  Sector: {sector} | Tendencia: {tendency} | Riesgo: {risk}")
        if temas:
            lines.append(f"  Temas: {temas}")
        if recomendacion:
            lines.append(f"  Recomendacion: {recomendacion}")
        lines.append("")

    return "\n".join(lines)


# ---- 5. Dashboard Summary (multi-source snapshot) ----


async def rag_get_dashboard_summary() -> str:
    """
    Genera un snapshot del estado actual del sistema:
    alertas activas, semaforo, sentimiento, items del monitor.
    """
    parts = []

    # Alerts summary
    try:
        from features.alerts import get_alerts, get_unread_count
        unread = await get_unread_count()
        alerts = await get_alerts(limit=10, unread_only=True)
        critical = sum(1 for a in alerts if a.get("severity") == "critical")
        warning = sum(1 for a in alerts if a.get("severity") == "warning")
        parts.append(
            f"**Alertas:** {unread} sin leer (🚨 {critical} criticas, ⚠️ {warning} advertencias)"
        )
    except Exception:
        parts.append("**Alertas:** No disponible")

    # Latest brief semaforo
    try:
        from features.daily_brief import get_latest_brief
        brief = await get_latest_brief()
        if brief:
            data = brief.get("data", brief)
            semaforo = data.get("semaforo", "?")
            emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")
            parts.append(f"**Semaforo:** {emoji} {semaforo.upper()} ({brief.get('date', '?')})")
            resumen = _truncate(data.get("resumen_ejecutivo", ""), 600)
            if resumen:
                parts.append(f"**Resumen:** {resumen}")
    except Exception:
        pass

    # Sentiment trend (last 7 days)
    try:
        sentiment_dir = _SOCIAL_DIR / "sentiment"
        if sentiment_dir.exists():
            recent_files = sorted(sentiment_dir.glob("*.json"), reverse=True)[:7]
            total_pos = total_neg = total_neu = 0
            for fpath in recent_files:
                data = _load_json(fpath)
                if isinstance(data, dict):
                    total_pos += data.get("positive", 0)
                    total_neg += data.get("negative", 0)
                    total_neu += data.get("neutral", 0)
            total = total_pos + total_neg + total_neu
            if total > 0:
                parts.append(
                    f"**Sentimiento (7d):** 🟢 {total_pos} positivos ({total_pos*100//total}%) "
                    f"| 🔴 {total_neg} negativos ({total_neg*100//total}%) "
                    f"| ⚪ {total_neu} neutros ({total_neu*100//total}%)"
                )
    except Exception:
        pass

    # Calendar info
    try:
        from workers.scheduler import get_calendar_info
        cal = get_calendar_info()
        days_left = cal.get("days_to_election", "?")
        phase = cal.get("current_phase", {})
        phase_name = phase.get("name", "?") if isinstance(phase, dict) else str(phase)
        parts.append(f"**Calendario:** {days_left} dias para eleccion — Fase: {phase_name}")
    except Exception:
        pass

    # Monitor stats
    try:
        items_file = _MONITOR_DIR / "items.json"
        items = _load_json(items_file)
        if isinstance(items, list):
            parts.append(f"**Monitor:** {len(items)} items recopilados")
    except Exception:
        pass

    if not parts:
        return "No se pudo obtener informacion del dashboard."

    return "📊 **Dashboard Summary**\n\n" + "\n".join(parts)


# ---- 6. Search Alerts ----


async def rag_search_alerts(
    query: str = "", severity: str = "", limit: int = 10
) -> str:
    """
    Busca alertas del sistema por texto y/o severidad (info, warning, critical).
    """
    results = []

    db = get_db()
    if db is not None:
        try:
            col = db["alerts"]
            filters: dict = {}
            if severity:
                filters["severity"] = severity
            if query:
                try:
                    filters["$text"] = {"$search": query}
                    cursor = col.find(filters).sort("timestamp", -1).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
                except Exception:
                    if "$text" in filters:
                        del filters["$text"]
                    pattern = re.compile(re.escape(query), re.IGNORECASE)
                    filters["$or"] = [{"title": pattern}, {"message": pattern}]
                    cursor = col.find(filters).sort("timestamp", -1).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
            else:
                cursor = col.find(filters).sort("timestamp", -1).limit(limit)
                async for doc in cursor:
                    results.append(doc)
        except Exception:
            pass

    # JSON fallback
    if not results:
        alerts_file = _ALERTS_DIR / "alerts.json"
        if not alerts_file.exists():
            alerts_file = BASE_DIR / "features" / "alerts" / "alerts.json"
        all_alerts = _load_json(alerts_file)
        if isinstance(all_alerts, list):
            for a in all_alerts:
                if severity and a.get("severity") != severity:
                    continue
                if query and not _matches_query(
                    f"{a.get('title', '')} {a.get('message', '')}", query
                ):
                    continue
                results.append(a)
                if len(results) >= limit:
                    break

    if not results:
        return f"No se encontraron alertas{' de severidad ' + severity if severity else ''}{' para: ' + query if query else ''}."

    severity_emoji = {"info": "ℹ️", "warning": "⚠️", "critical": "🚨"}
    lines = [f"🔔 **Alertas encontradas: {len(results)}**\n"]
    for a in results:
        emoji = severity_emoji.get(a.get("severity", "info"), "📋")
        title = a.get("title", "Sin titulo")
        cat = a.get("category", "general")
        ts = a.get("timestamp", "")[:16]
        msg = _truncate(a.get("message", ""), 400)
        lines.append(f"- {emoji} **[{cat.upper()}]** {title} ({ts})")
        if msg:
            lines.append(f"  {msg}")

    return "\n".join(lines)


# ---- 7. Search Legal & Fiscal ----


async def rag_search_legal_fiscal(
    query: str = "", type_filter: str = "", limit: int = 10
) -> str:
    """
    Busca alertas legales y fiscales. type_filter: 'legal', 'fiscal', o vacio para ambos.
    """
    results = []

    # Legal alerts
    if type_filter in ("", "legal"):
        legal_alerts_file = _LEGAL_DIR / "alerts.json"
        legal_risks_file = _LEGAL_DIR / "risks.json"
        for fpath, label in [(legal_alerts_file, "alerta_legal"), (legal_risks_file, "riesgo_legal")]:
            items = _load_json(fpath)
            if isinstance(items, list):
                for item in items:
                    searchable = json.dumps(item, ensure_ascii=False)
                    if query and not _matches_query(searchable, query):
                        continue
                    item["_rag_type"] = label
                    results.append(item)

    # Fiscal alerts
    if type_filter in ("", "fiscal"):
        fiscal_alerts_dir = _FISCAL_DIR / "alerts"
        if fiscal_alerts_dir.exists():
            for fpath in sorted(fiscal_alerts_dir.glob("*.json"), reverse=True)[:7]:
                items = _load_json(fpath)
                if isinstance(items, list):
                    for item in items:
                        searchable = f"{item.get('title', '')} {item.get('description', '')}"
                        if query and not _matches_query(searchable, query):
                            continue
                        item["_rag_type"] = "alerta_fiscal"
                        results.append(item)

    results = results[:limit]

    if not results:
        return f"No se encontraron datos legales/fiscales{' para: ' + query if query else ''}."

    lines = [f"⚖️ **Resultados legales/fiscales: {len(results)}**\n"]
    for r in results:
        rtype = r.get("_rag_type", "?")
        title = r.get("title", r.get("titulo", "Sin titulo"))
        severity = r.get("severity", r.get("tipo", r.get("probabilidad", "?")))
        date = r.get("fecha", r.get("created_at", r.get("fecha_identificacion", "")))[:16]
        desc = _truncate(
            r.get("description", r.get("descripcion", "")), 400
        )
        emoji = {"alerta_legal": "📜", "riesgo_legal": "⚠️", "alerta_fiscal": "💰"}.get(rtype, "📋")
        lines.append(f"- {emoji} **[{rtype}]** {title} ({severity}, {date})")
        if desc:
            lines.append(f"  {desc}")

    return "\n".join(lines)
