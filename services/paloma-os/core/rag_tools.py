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
    query: str = "", platform: str = "", days: int = 7, limit: int = 10,
    candidate: str = "",
) -> str:
    """
    Busca comentarios y menciones en redes sociales. Mongo primary, JSON fallback.
    Filtra por plataforma, texto, y candidato (slug de entity).
    """
    results: list[dict] = []
    cutoff_iso = _days_ago(days)
    cutoff_date = cutoff_iso[:10]

    # --- Mongo primary ---
    db = get_db()
    if db is not None:
        try:
            q: dict = {"collected_at": {"$gte": cutoff_iso}}
            if platform:
                q["platform"] = platform
            if candidate:
                q["entities"] = candidate
            col = db["social_comments"]
            if query:
                # Text search si hay índice, else regex sobre text+author
                try:
                    cursor = col.find(
                        {**q, "$text": {"$search": query}},
                        {"_id": 0, "score": {"$meta": "textScore"}},
                    ).sort([("score", {"$meta": "textScore"})]).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
                except Exception:
                    # Fallback regex (mongo sin índice de texto)
                    import re
                    pattern = re.compile(re.escape(query), re.IGNORECASE)
                    cursor = col.find(
                        {**q, "$or": [{"text": pattern}, {"author": pattern}]},
                        {"_id": 0},
                    ).sort("collected_at", -1).limit(limit)
                    async for doc in cursor:
                        results.append(doc)
            else:
                cursor = col.find(q, {"_id": 0}).sort("collected_at", -1).limit(limit)
                async for doc in cursor:
                    results.append(doc)
        except Exception:
            results = []  # fallback a JSON

    # --- JSON fallback ---
    if not results:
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
                        if candidate and candidate not in (c.get("entities") or []):
                            continue
                        if query and not _matches_query(c.get("text", ""), query):
                            continue
                        results.append(c)
                        if len(results) >= limit:
                            break
                if len(results) >= limit:
                    break

    if not results:
        filters = []
        if platform: filters.append(f"plataforma={platform}")
        if candidate: filters.append(f"candidato={candidate}")
        if query: filters.append(f"búsqueda='{query}'")
        f_str = f" ({', '.join(filters)})" if filters else ""
        return f"No se encontraron menciones{f_str} en los últimos {days} días."

    lines = [f"💬 **Menciones encontradas: {len(results)}** (últimos {days} días)\n"]
    for c in results:
        plat = c.get("platform", "?")
        author = c.get("author", "?")
        text = _truncate(c.get("text", ""), 400)
        sentiment = c.get("sentiment", "neutral")
        date = (c.get("collected_at") or c.get("timestamp") or "")[:10]
        # Soporta ambos formatos de sentiment (POS/NEG/NEU y positive/negative/neutral)
        emoji = {
            "positive": "🟢", "negative": "🔴", "neutral": "⚪",
            "POS": "🟢", "NEG": "🔴", "NEU": "⚪",
        }.get(sentiment, "⚪")
        ents = c.get("entities") or []
        ents_str = f" [{', '.join(ents[:3])}]" if ents else ""
        lines.append(f"- [{plat}] {emoji} @{author} ({date}){ents_str}: {text}")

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
    Snapshot del estado actual del sistema leyendo de MongoDB (fuente de verdad):
    alertas, semáforo, sentimiento, monitor, top candidatos, calendario.
    """
    parts = []

    # 1. Alertas — breakdown por categoría desde Mongo
    try:
        from datetime import datetime, timezone, timedelta
        db = get_db()
        if db is not None:
            cutoff7 = (_now() - timedelta(days=7)).isoformat()
            cats_count = {}
            unread_count = 0
            crit_count = 0
            for col_name, ts_field, src in [
                ("monitor_alerts", "created_at", "monitor"),
                ("legal_alerts", "fecha", "legal"),
                ("fiscal_alerts", "created_at", "fiscal"),
                ("alerts", "timestamp", "system"),
            ]:
                try:
                    n = await db[col_name].count_documents({ts_field: {"$gte": cutoff7}})
                    cats_count[src] = n
                    u = await db[col_name].count_documents({
                        ts_field: {"$gte": cutoff7},
                        "$and": [
                            {"$or": [{"read": {"$ne": True}}, {"read": {"$exists": False}}]},
                            {"$or": [{"leida": {"$ne": True}}, {"leida": {"$exists": False}}]},
                        ],
                    })
                    unread_count += u
                    try:
                        c = await db[col_name].count_documents({
                            ts_field: {"$gte": cutoff7},
                            "severity": {"$in": [5, "critical", "critica", "alta"]},
                        })
                        crit_count += c
                    except Exception:
                        pass
                except Exception:
                    continue
            total_alerts = sum(cats_count.values())
            cats_str = ", ".join(f"{v} {k}" for k, v in sorted(cats_count.items(), key=lambda x: -x[1]) if v > 0)
            parts.append(
                f"**Alertas (7d):** {total_alerts:,} total · {unread_count:,} sin leer · 🚨 {crit_count} críticas"
                + (f" — {cats_str}" if cats_str else "")
            )
    except Exception:
        parts.append("**Alertas:** No disponible")

    # 2. Semáforo del brief más reciente
    try:
        from features.daily_brief import get_latest_brief
        brief = await get_latest_brief()
        if brief:
            data = brief.get("data", brief)
            semaforo = data.get("semaforo", "?")
            emoji = {"verde": "🟢", "amarillo": "🟡", "rojo": "🔴"}.get(semaforo, "⚪")
            parts.append(f"**Semáforo:** {emoji} {semaforo.upper()} ({brief.get('date', '?')})")
            resumen = _truncate(data.get("resumen_ejecutivo", ""), 400)
            if resumen:
                parts.append(f"**Resumen:** {resumen}")
    except Exception:
        pass

    # 3. Sentimiento 7d del UNIVERSO (stats agregados de Mongo, no JSON muerto)
    try:
        from storage.social_media_storage import get_comments_stats_async
        stats = await get_comments_stats_async(days=7)
        total = stats.get("total", 0)
        if total > 0:
            pos = stats.get("positive", 0)
            neg = stats.get("negative", 0)
            neu = stats.get("neutral", 0)
            parts.append(
                f"**Sentimiento (7d):** {total:,} menciones · 🟢 {pos:,} ({pos*100//total}%) · "
                f"🔴 {neg:,} ({neg*100//total}%) · ⚪ {neu:,} ({neu*100//total}%)"
                + (f" · ⚠️ {stats.get('crisis', 0)} crisis" if stats.get("crisis") else "")
            )
    except Exception:
        pass

    # 4. Top candidatos por menciones
    try:
        from storage.social_media_storage import get_stats_by_candidate_async
        rows = await get_stats_by_candidate_async(days=7)
        labels = {
            "clara_lopez": "Clara López", "oscar_lizcano": "Óscar Lizcano",
            "raul_botero": "Raúl Botero", "miguel_uribe": "Miguel Uribe",
            "sondra_macollins": "Sondra Macollins", "ivan_cepeda": "Iván Cepeda",
            "abelardo_espriella": "Abelardo de la Espriella", "claudia_lopez": "Claudia López",
            "paloma_valencia": "Paloma Valencia", "sergio_fajardo": "Sergio Fajardo",
            "roy_barreras": "Roy Barreras", "pipe_cordoba": "Pipe Córdoba",
        }
        filt = [r for r in rows if r.get("candidate_id") in labels][:5]
        if filt:
            parts.append("**Top 5 candidatos por menciones (7d):**")
            for r in filt:
                name = labels.get(r["candidate_id"], r["candidate_id"])
                flag = " 🚨" if r.get("crisis", 0) > 5 else ""
                parts.append(
                    f"  {filt.index(r)+1}. {name}: {r['total']:,} "
                    f"({r['pos_pct']:.0f}% 🟢 / {r['neg_pct']:.0f}% 🔴){flag}"
                )
    except Exception:
        pass

    # 5. Calendario
    try:
        from workers.scheduler import get_calendar_info
        cal = get_calendar_info()
        days_left = cal.get("days_to_election", "?")
        phase = cal.get("current_phase", {})
        phase_name = phase.get("name", "?") if isinstance(phase, dict) else str(phase)
        parts.append(f"**Calendario:** {days_left} días para elección — Fase: {phase_name}")
    except Exception:
        pass

    # 6. Monitor items (Mongo, no JSON)
    try:
        db = get_db()
        if db is not None:
            cutoff_monitor = (_now() - timedelta(days=7)).isoformat()
            monitor_count = await db["monitor_items"].count_documents(
                {"collected_at": {"$gte": cutoff_monitor}}
            )
            total_monitor = await db["monitor_items"].count_documents({})
            parts.append(
                f"**Monitor proactivo:** {monitor_count:,} items últimos 7d "
                f"({total_monitor:,} total histórico)"
            )
    except Exception:
        pass

    if not parts:
        return "No se pudo obtener información del dashboard."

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


# ---- 8. Interviews (YouTube) ----

async def rag_search_interviews(
    candidate: str = "", query: str = "", limit: int = 5
) -> str:
    """
    Busca entrevistas de YouTube ya analizadas en `interview_analyses`.
    Devuelve posiciones, promesas, ataques a oponentes, contradicciones y tono.

    Args:
        candidate: slug del candidato (ej: 'paloma_valencia', 'ivan_cepeda'). Vacio = todos.
        query: keywords a buscar dentro de positions/promises/attacks/title.
        limit: maximo de entrevistas (default 5).
    """
    db = get_db()
    if db is None:
        return "Error: DB no disponible para consultar entrevistas."

    mongo_query: dict = {}
    if candidate:
        mongo_query["candidate_id"] = candidate

    docs: list[dict] = []
    try:
        cursor = (
            db["interview_analyses"]
            .find(mongo_query, {"_id": 0})
            .sort("analyzed_at", -1)
            .limit(max(limit * 4, 20))  # sobre-traemos para filtrar por query si aplica
        )
        async for doc in cursor:
            if query:
                bag = json.dumps(
                    {
                        "title": doc.get("title", ""),
                        "positions": doc.get("positions", []),
                        "promises": doc.get("promises", []),
                        "opponent_attacks": doc.get("opponent_attacks", []),
                        "contradictions": doc.get("contradictions", []),
                        "key_points": doc.get("key_points", []),
                    },
                    ensure_ascii=False,
                )
                if not _matches_query(bag, query):
                    continue
            docs.append(doc)
            if len(docs) >= limit:
                break
    except Exception as e:
        return f"Error consultando interview_analyses: {e}"

    if not docs:
        scope = candidate or "todos"
        q = f" (query: {query})" if query else ""
        return f"No se encontraron entrevistas analizadas para {scope}{q}."

    lines = [f"🎙️ **Entrevistas analizadas: {len(docs)}**\n"]
    for d in docs:
        cid = d.get("candidate_id", "?")
        vid = d.get("video_id", "?")
        title = d.get("title") or d.get("video_title") or vid
        analyzed_at = (d.get("analyzed_at") or "")[:16]
        tone = d.get("tone", "")
        summary = d.get("summary", {}) if isinstance(d.get("summary"), dict) else {}
        aggr = summary.get("aggressiveness", "?")
        positions = d.get("positions", []) or []
        promises = d.get("promises", []) or []
        attacks = d.get("opponent_attacks", []) or []
        contradictions = d.get("contradictions", []) or []
        key_points = d.get("key_points", []) or []

        lines.append(f"### {cid} — {title}")
        lines.append(
            f"  📅 {analyzed_at} | tono: {tone} | agresividad: {aggr} | "
            f"https://youtube.com/watch?v={vid}"
        )
        if positions:
            sample = "; ".join(
                _truncate(str(p.get("topic") or p.get("text") or p), 120) for p in positions[:3]
            )
            lines.append(f"  🎯 Posiciones ({len(positions)}): {sample}")
        if promises:
            sample = "; ".join(
                _truncate(str(p.get("text") or p), 120) for p in promises[:3]
            )
            lines.append(f"  ✅ Promesas ({len(promises)}): {sample}")
        if attacks:
            sample = "; ".join(
                _truncate(str(p.get("text") or p.get("target") or p), 120) for p in attacks[:3]
            )
            lines.append(f"  ⚔️ Ataques ({len(attacks)}): {sample}")
        if contradictions:
            lines.append(f"  ⚠️ Contradicciones detectadas: {len(contradictions)}")
        if key_points and not positions:
            sample = "; ".join(_truncate(str(k), 120) for k in key_points[:3])
            lines.append(f"  📌 Puntos clave: {sample}")
        lines.append("")

    return "\n".join(lines)
