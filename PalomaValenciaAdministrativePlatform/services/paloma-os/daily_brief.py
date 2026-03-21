"""
PalomaOS - Daily Intelligence Brief Generator.
Genera, renderiza (HTML + PDF) y distribuye el briefing diario de inteligencia.
Pipeline: Data Collection -> LLM Analysis -> HTML Render -> PDF -> Email + Save.
"""
import asyncio
import json
import traceback
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

import markdown as md_lib
from jinja2 import Environment, FileSystemLoader

from activity_log import log_activity_start, log_activity_end
from config import BASE_DIR, REPORTS_DIR, MODEL_NAME, ELECTION_DATE
from db import get_db
from alerts import create_alert, get_alerts
from monitor_store import get_recent_items, get_monitor_stats
from scheduler import get_calendar_info
from email_service import send_email

# ---------------------------------------------------------------------------
# Jinja2 template environment
# ---------------------------------------------------------------------------

_TEMPLATE_DIR = BASE_DIR / "templates"
_jinja_env = Environment(
    loader=FileSystemLoader(str(_TEMPLATE_DIR)),
    autoescape=True,
)
# Allow enumerate in templates
_jinja_env.globals["enumerate"] = enumerate

_BRIEFS_DIR = BASE_DIR / "briefs_data"


# ---------------------------------------------------------------------------
# Data Collection
# ---------------------------------------------------------------------------

async def _collect_brief_data() -> dict:
    """Gather all data needed for the daily brief."""
    # Parallel queries
    items_task = get_recent_items(limit=20)
    alerts_task = get_alerts()
    stats_task = get_monitor_stats()

    items, all_alerts, stats = await asyncio.gather(
        items_task, alerts_task, stats_task,
        return_exceptions=True,
    )

    # Handle exceptions gracefully
    if isinstance(items, Exception):
        print(f"[DailyBrief] Error fetching items: {items}")
        items = []
    if isinstance(all_alerts, Exception):
        print(f"[DailyBrief] Error fetching alerts: {all_alerts}")
        all_alerts = []
    if isinstance(stats, Exception):
        print(f"[DailyBrief] Error fetching stats: {stats}")
        stats = {}

    # Filter alerts from last 24h
    cutoff = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    recent_alerts = [
        a for a in (all_alerts or [])
        if a.get("timestamp", "") >= cutoff
    ]

    # Calendar info
    calendar = get_calendar_info()

    return {
        "monitor_items": items or [],
        "recent_alerts": recent_alerts,
        "monitor_stats": stats or {},
        "calendar": calendar,
    }


# ---------------------------------------------------------------------------
# LLM Analysis
# ---------------------------------------------------------------------------

_SYSTEM_PROMPT = """Eres el generador de briefing diario de inteligencia para la campana presidencial de Paloma Valencia en Colombia.
Tu tarea es analizar los datos del monitor de noticias y alertas y producir un briefing ejecutivo estructurado.

RESPONDE UNICAMENTE con un JSON valido con esta estructura exacta:
{
  "semaforo": "verde|amarillo|rojo",
  "resumen_semaforo": "Una frase explicando el estado",
  "resumen_ejecutivo": "Parrafo de 3-5 oraciones con el panorama general del dia",
  "top_noticias": [
    {"titulo": "...", "fuente": "...", "sentimiento": "positivo|neutro|negativo", "relevancia": "alta|media|baja"}
  ],
  "alertas_activas": [
    {"titulo": "...", "severidad": "critical|warning|info"}
  ],
  "tendencias": ["tendencia 1", "tendencia 2"],
  "acciones_recomendadas": ["accion 1", "accion 2", "accion 3"]
}

Criterios para el semaforo:
- VERDE: Sin alertas criticas, sentimiento general neutro o positivo.
- AMARILLO: Alertas de warning activas, sentimiento mixto, temas que requieren atencion.
- ROJO: Alertas criticas, sentimiento mayoritariamente negativo, crisis activa o inminente.

Selecciona las 5 noticias mas relevantes para la campana.
Incluye 3-5 acciones recomendadas concretas y accionables.
Todo en espanol."""


async def _analyze_with_llm(data: dict) -> dict:
    """Send collected data to LLM for analysis and structured output."""
    from config import get_llm_client

    # Build context for LLM
    items_summary = []
    for item in data["monitor_items"][:15]:
        items_summary.append({
            "titulo": item.get("title", "")[:100],
            "fuente": item.get("source", ""),
            "sentimiento": item.get("sentiment", "neutro"),
            "score": item.get("score", 0),
        })

    alerts_summary = []
    for alert in data["recent_alerts"][:10]:
        alerts_summary.append({
            "titulo": alert.get("title", "")[:100],
            "severidad": alert.get("severity", "info"),
            "categoria": alert.get("category", ""),
        })

    calendar = data.get("calendar", {})

    user_message = (
        f"Datos del monitor (ultimas 24h):\n"
        f"- Noticias recopiladas: {json.dumps(items_summary, ensure_ascii=False)}\n\n"
        f"- Alertas activas: {json.dumps(alerts_summary, ensure_ascii=False)}\n\n"
        f"- Estadisticas: {json.dumps(data.get('monitor_stats', {}), ensure_ascii=False)}\n\n"
        f"- Dias para la eleccion: {calendar.get('days_to_election', '?')}\n"
        f"- Fase actual: {calendar.get('current_phase', {}).get('name', '?') if calendar.get('current_phase') else '?'}\n\n"
        f"Genera el briefing diario de inteligencia."
    )

    client = get_llm_client()

    try:
        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            temperature=0.3,
            max_tokens=1500,
            response_format={"type": "json_object"},
        )

        content = response.choices[0].message.content
        return json.loads(content)

    except json.JSONDecodeError:
        # Try to extract JSON from response
        content = response.choices[0].message.content
        start = content.find("{")
        end = content.rfind("}") + 1
        if start != -1 and end > start:
            return json.loads(content[start:end])
        raise

    except Exception as e:
        print(f"[DailyBrief] LLM error: {e}")
        traceback.print_exc()
        # Return a minimal brief if LLM fails
        return {
            "semaforo": "amarillo",
            "resumen_semaforo": "No se pudo generar analisis automatico.",
            "resumen_ejecutivo": "El sistema de analisis no esta disponible temporalmente. Revise las alertas manualmente.",
            "top_noticias": [],
            "alertas_activas": [
                {"titulo": a.get("title", ""), "severidad": a.get("severity", "info")}
                for a in data.get("recent_alerts", [])[:5]
            ],
            "tendencias": [],
            "acciones_recomendadas": ["Revisar el dashboard de alertas manualmente."],
        }


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------

def render_brief_html(brief_data: dict) -> str:
    """Render the brief data into HTML using the Jinja2 template."""
    template = _jinja_env.get_template("daily_brief.html")
    return template.render(**brief_data)


def render_brief_pdf(html: str) -> bytes:
    """Convert HTML to PDF using WeasyPrint."""
    try:
        from weasyprint import HTML
        return HTML(string=html).write_pdf()
    except ImportError:
        print("[DailyBrief] WeasyPrint no disponible, PDF no generado")
        return b""
    except Exception as e:
        print(f"[DailyBrief] Error generando PDF: {e}")
        traceback.print_exc()
        return b""


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------

async def _save_brief(brief_data: dict, html: str, pdf_bytes: bytes) -> dict:
    """Save brief to database and PDF to disk."""
    brief_id = uuid4().hex[:12]
    now = datetime.now(timezone.utc)
    date_str = now.strftime("%Y-%m-%d")

    record = {
        "id": brief_id,
        "date": date_str,
        "data": brief_data,
        "html": html,
        "created_at": now.isoformat(),
    }

    # Save to MongoDB
    db = get_db()
    if db is not None:
        await db["daily_briefs"].update_one(
            {"date": date_str},
            {"$set": record},
            upsert=True,
        )
    else:
        # JSON fallback
        _BRIEFS_DIR.mkdir(exist_ok=True)
        filepath = _BRIEFS_DIR / f"brief_{date_str}.json"
        save_data = {k: v for k, v in record.items() if k != "html"}
        save_data["html_file"] = f"brief_{date_str}.html"
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(save_data, f, ensure_ascii=False, indent=2)
        # Save HTML separately
        html_path = _BRIEFS_DIR / f"brief_{date_str}.html"
        html_path.write_text(html, encoding="utf-8")

    # Save PDF to reports directory
    if pdf_bytes:
        REPORTS_DIR.mkdir(exist_ok=True)
        pdf_path = REPORTS_DIR / f"briefing_diario_{date_str}.pdf"
        pdf_path.write_bytes(pdf_bytes)
        print(f"[DailyBrief] PDF guardado: {pdf_path.name}")

    return {"id": brief_id, "date": date_str}


async def _get_subscribers() -> list[dict]:
    """Get active email subscribers."""
    db = get_db()
    if db is not None:
        cursor = db["daily_brief_subscribers"].find({"active": True})
        return await cursor.to_list(length=100)

    # JSON fallback
    filepath = _BRIEFS_DIR / "subscribers.json"
    if not filepath.exists():
        return []
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            subs = json.load(f)
            return [s for s in subs if s.get("active", True)]
    except (json.JSONDecodeError, OSError):
        return []


async def _send_to_subscribers(brief_data: dict, html: str, pdf_bytes: bytes) -> int:
    """Send brief email to all active subscribers. Returns count sent."""
    subscribers = await _get_subscribers()
    if not subscribers:
        print("[DailyBrief] No hay suscriptores activos")
        return 0

    date_str = brief_data.get("fecha_generacion", datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    subject = f"Briefing Diario PalomaOS — {date_str}"

    attachments = []
    if pdf_bytes:
        attachments.append({
            "filename": f"briefing_{date_str}.pdf",
            "content": pdf_bytes,
        })

    sent = 0
    for sub in subscribers:
        email = sub.get("email", "")
        if not email:
            continue
        result = await send_email(
            to=email,
            subject=subject,
            html=html,
            attachments=attachments if attachments else None,
        )
        if result.get("status") == "sent":
            sent += 1

    print(f"[DailyBrief] Emails enviados: {sent}/{len(subscribers)}")
    return sent


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

class DailyBriefGenerator:
    """Orchestrates the full daily brief pipeline."""

    async def generate_and_distribute(self) -> dict:
        """Full pipeline: collect -> analyze -> render -> save -> distribute."""
        print("[DailyBrief] Iniciando generacion de briefing...")
        aid = await log_activity_start("daily_brief", "Briefing Diario", "brief_generate_and_distribute")

        try:
            # 1. Collect data
            data = await _collect_brief_data()

            # 2. LLM analysis
            analysis = await _analyze_with_llm(data)

            # 3. Enrich with calendar data
            calendar = data.get("calendar", {})
            analysis["dias_para_eleccion"] = calendar.get("days_to_election", "?")
            analysis["fase_actual"] = calendar.get("current_phase")
            analysis["fecha_generacion"] = datetime.now(timezone.utc).strftime("%d de %B de %Y, %H:%M UTC")

            # 4. Render HTML
            html = render_brief_html(analysis)

            # 5. Render PDF
            pdf_bytes = render_brief_pdf(html)

            # 6. Save
            saved = await _save_brief(analysis, html, pdf_bytes)

            # 7. Distribute via email
            emails_sent = await _send_to_subscribers(analysis, html, pdf_bytes)

            # 8. Create system alert
            await create_alert(
                agent_id="daily_brief",
                agent_name="Briefing Diario",
                title=f"Briefing generado — Semaforo: {analysis.get('semaforo', '?').upper()}",
                message=analysis.get("resumen_ejecutivo", "Briefing generado exitosamente.")[:300],
                severity="info",
                category="briefing",
            )

            result = {
                "id": saved["id"],
                "date": saved["date"],
                "semaforo": analysis.get("semaforo", "?"),
                "emails_sent": emails_sent,
                "pdf_generated": len(pdf_bytes) > 0,
            }
            print(f"[DailyBrief] Completado: {result}")
            await log_activity_end(aid, "success", result)
            return result
        except Exception as e:
            await log_activity_end(aid, "error", error=str(e))
            raise

    async def generate_only(self) -> dict:
        """Generate brief without distributing (for manual/API triggers)."""
        data = await _collect_brief_data()
        analysis = await _analyze_with_llm(data)

        calendar = data.get("calendar", {})
        analysis["dias_para_eleccion"] = calendar.get("days_to_election", "?")
        analysis["fase_actual"] = calendar.get("current_phase")
        analysis["fecha_generacion"] = datetime.now(timezone.utc).strftime("%d de %B de %Y, %H:%M UTC")

        html = render_brief_html(analysis)
        pdf_bytes = render_brief_pdf(html)
        saved = await _save_brief(analysis, html, pdf_bytes)

        return {
            "id": saved["id"],
            "date": saved["date"],
            "data": analysis,
            "html": html,
            "pdf_generated": len(pdf_bytes) > 0,
        }


# ---------------------------------------------------------------------------
# Brief retrieval helpers (for API endpoints)
# ---------------------------------------------------------------------------

async def get_briefs(limit: int = 30) -> list[dict]:
    """List recent briefs (metadata only, no HTML)."""
    db = get_db()
    if db is not None:
        cursor = db["daily_briefs"].find(
            {}, {"html": 0}
        ).sort("date", -1).limit(limit)
        docs = await cursor.to_list(length=limit)
        for doc in docs:
            doc.pop("_id", None)
        return docs

    # JSON fallback
    _BRIEFS_DIR.mkdir(exist_ok=True)
    briefs = []
    for fpath in sorted(_BRIEFS_DIR.glob("brief_*.json"), reverse=True)[:limit]:
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
                data.pop("html", None)
                briefs.append(data)
        except (json.JSONDecodeError, OSError):
            continue
    return briefs


async def get_brief_by_id(brief_id: str) -> dict | None:
    """Get a specific brief including HTML."""
    db = get_db()
    if db is not None:
        doc = await db["daily_briefs"].find_one({"id": brief_id})
        if doc:
            doc.pop("_id", None)
            return doc
        return None

    # JSON fallback
    _BRIEFS_DIR.mkdir(exist_ok=True)
    for fpath in _BRIEFS_DIR.glob("brief_*.json"):
        try:
            with open(fpath, "r", encoding="utf-8") as f:
                data = json.load(f)
                if data.get("id") == brief_id:
                    # Load HTML from separate file if exists
                    html_file = data.get("html_file")
                    if html_file:
                        html_path = _BRIEFS_DIR / html_file
                        if html_path.exists():
                            data["html"] = html_path.read_text(encoding="utf-8")
                    return data
        except (json.JSONDecodeError, OSError):
            continue
    return None


async def get_latest_brief() -> dict | None:
    """Get the most recent brief."""
    db = get_db()
    if db is not None:
        doc = await db["daily_briefs"].find_one(sort=[("date", -1)])
        if doc:
            doc.pop("_id", None)
            return doc
        return None

    briefs = await get_briefs(limit=1)
    if briefs:
        return await get_brief_by_id(briefs[0].get("id", ""))
    return None


# ---------------------------------------------------------------------------
# Subscriber management helpers
# ---------------------------------------------------------------------------

async def get_subscribers() -> list[dict]:
    """Get all subscribers."""
    db = get_db()
    if db is not None:
        cursor = db["daily_brief_subscribers"].find().sort("created_at", -1)
        docs = await cursor.to_list(length=100)
        for doc in docs:
            doc.pop("_id", None)
        return docs

    filepath = _BRIEFS_DIR / "subscribers.json"
    if not filepath.exists():
        return []
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError):
        return []


async def add_subscriber(email: str, name: str) -> dict:
    """Add a new subscriber."""
    sub = {
        "id": uuid4().hex[:12],
        "email": email.strip().lower(),
        "name": name.strip(),
        "active": True,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

    db = get_db()
    if db is not None:
        await db["daily_brief_subscribers"].update_one(
            {"email": sub["email"]},
            {"$set": sub},
            upsert=True,
        )
    else:
        _BRIEFS_DIR.mkdir(exist_ok=True)
        filepath = _BRIEFS_DIR / "subscribers.json"
        existing = []
        if filepath.exists():
            try:
                with open(filepath, "r", encoding="utf-8") as f:
                    existing = json.load(f)
            except (json.JSONDecodeError, OSError):
                existing = []
        # Remove existing with same email
        existing = [s for s in existing if s.get("email") != sub["email"]]
        existing.append(sub)
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(existing, f, ensure_ascii=False, indent=2)

    return sub


async def remove_subscriber(sub_id: str) -> bool:
    """Remove a subscriber by ID."""
    db = get_db()
    if db is not None:
        result = await db["daily_brief_subscribers"].delete_one({"id": sub_id})
        return result.deleted_count > 0

    filepath = _BRIEFS_DIR / "subscribers.json"
    if not filepath.exists():
        return False
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            existing = json.load(f)
        new_list = [s for s in existing if s.get("id") != sub_id]
        if len(new_list) == len(existing):
            return False
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(new_list, f, ensure_ascii=False, indent=2)
        return True
    except (json.JSONDecodeError, OSError):
        return False


async def toggle_subscriber(sub_id: str) -> dict | None:
    """Toggle subscriber active status."""
    db = get_db()
    if db is not None:
        doc = await db["daily_brief_subscribers"].find_one({"id": sub_id})
        if not doc:
            return None
        new_active = not doc.get("active", True)
        await db["daily_brief_subscribers"].update_one(
            {"id": sub_id},
            {"$set": {"active": new_active, "updated_at": datetime.now(timezone.utc).isoformat()}},
        )
        doc["active"] = new_active
        doc.pop("_id", None)
        return doc

    filepath = _BRIEFS_DIR / "subscribers.json"
    if not filepath.exists():
        return None
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            existing = json.load(f)
        for s in existing:
            if s.get("id") == sub_id:
                s["active"] = not s.get("active", True)
                s["updated_at"] = datetime.now(timezone.utc).isoformat()
                with open(filepath, "w", encoding="utf-8") as f:
                    json.dump(existing, f, ensure_ascii=False, indent=2)
                return s
        return None
    except (json.JSONDecodeError, OSError):
        return None
