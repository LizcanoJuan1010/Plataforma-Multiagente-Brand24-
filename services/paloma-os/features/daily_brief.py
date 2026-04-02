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

from features.activity_log import log_activity_start, log_activity_end
from config import BASE_DIR, REPORTS_DIR, MODEL_NAME, ELECTION_DATE
from db import get_db
from features.alerts import create_alert, get_alerts
from storage.monitor_store import get_recent_items, get_monitor_stats
from workers.scheduler import get_calendar_info
from clients.email_service import send_email

# Crisis prediction data sources
try:
    from storage.crisis_storage import get_crisis_history_text as _get_crisis_history
except ImportError:
    _get_crisis_history = None

try:
    from storage.fiscal_storage import get_fiscal_alerts as _get_fiscal_alerts
except ImportError:
    _get_fiscal_alerts = None

try:
    from handlers.legal_handler import get_recent_legal_alerts_text as _get_legal_alerts
except ImportError:
    _get_legal_alerts = None

try:
    from storage.social_media_storage import get_sentiment_history as _get_sentiment_history
except ImportError:
    _get_sentiment_history = None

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

    # Crisis prediction data (best-effort, non-blocking)
    crisis_history = ""
    fiscal_alerts = []
    legal_alerts = ""
    sentiment_trend = []

    try:
        if _get_crisis_history:
            crisis_history = _get_crisis_history()
    except Exception as e:
        print(f"[DailyBrief] Error fetching crisis history: {e}")

    try:
        if _get_fiscal_alerts:
            fiscal_alerts = _get_fiscal_alerts(days=1, limit=10)
    except Exception as e:
        print(f"[DailyBrief] Error fetching fiscal alerts: {e}")

    try:
        if _get_legal_alerts:
            legal_alerts = await _get_legal_alerts()
    except Exception as e:
        print(f"[DailyBrief] Error fetching legal alerts: {e}")

    try:
        if _get_sentiment_history:
            sentiment_trend = _get_sentiment_history(days=7)
    except Exception as e:
        print(f"[DailyBrief] Error fetching sentiment history: {e}")

    # Quantitative crisis prediction (SOTA engine)
    quantitative_prediction = {}
    try:
        from core.crisis_prediction import CrisisPredictionEngine
        engine = CrisisPredictionEngine()
        quantitative_prediction = await engine.generate_prediction()
    except Exception as e:
        print(f"[DailyBrief] Error running crisis prediction engine: {e}")

    return {
        "monitor_items": items or [],
        "recent_alerts": recent_alerts,
        "monitor_stats": stats or {},
        "calendar": calendar,
        "crisis_history": crisis_history,
        "fiscal_alerts": fiscal_alerts,
        "legal_alerts": legal_alerts,
        "sentiment_trend": sentiment_trend,
        "quantitative_prediction": quantitative_prediction,
    }


# ---------------------------------------------------------------------------
# LLM Analysis
# ---------------------------------------------------------------------------

_SYSTEM_PROMPT = """Eres el generador de briefing diario de inteligencia para la carrera presidencial colombiana 2026.
Tu tarea es analizar los datos del monitor de noticias, alertas, datos legales, fiscales, historial de crisis y tendencia de sentimiento de TODOS los candidatos, y producir un briefing ejecutivo estructurado CON una seccion de prediccion de crisis.

CANDIDATOS PRESIDENCIALES 2026:
1. Clara Eugenia López Obregón — Esperanza Democrática
2. Óscar Mauricio Lizcano Arango — Coalición F.A.M.I.L.I.A
3. Raúl Santiago Botero Jaramillo — Romper el sistema
4. Miguel Uribe Londoño — Demócrata Colombiano
5. Sondra Macollins Garvin Pinto — La abogada de hierro
6. Iván Cepeda Castro — Pacto Histórico
7. Abelardo de la Espriella — Defensores de la patria
8. Claudia López Hernández — Con Claudia imparables
9. Paloma Valencia Laserna — Centro Democrático
10. Sergio Fajardo Valderrama — Dignidad & Compromiso
11. Roy Barreras Montealegre — La Fuerza
12. Pipe Córdoba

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
  "acciones_recomendadas": ["accion 1", "accion 2", "accion 3"],
  "prediccion_crisis": {
    "nivel_alerta": "verde|amarillo|naranja|rojo",
    "resumen_nivel": "Explicacion breve del nivel de alerta predictivo actual",
    "top_riesgos": [
      {"riesgo": "descripcion del riesgo", "probabilidad": "alta|media|baja", "ventana_accion": "ej: 24h, 48h, 72h", "fuente": "origen de la senal"}
    ],
    "senales_debiles": ["senal detectada 1", "senal detectada 2"],
    "fechas_sensibles": ["fecha y descripcion del evento sensible"],
    "escenario_principal": {
      "tipo": "optimista|moderado|pesimista",
      "probabilidad": "X%",
      "descripcion": "descripcion breve del escenario mas probable"
    }
  }
}

Criterios para el semaforo general:
- VERDE: Sin alertas criticas, sentimiento general neutro o positivo.
- AMARILLO: Alertas de warning activas, sentimiento mixto, temas que requieren atencion.
- ROJO: Alertas criticas, sentimiento mayoritariamente negativo, crisis activa o inminente.

Criterios para prediccion_crisis.nivel_alerta:
- VERDE: No hay senales anomalas. Vigilancia normal.
- AMARILLO: 2+ senales debiles simultaneas o velocidad de menciones negativas >150% del promedio.
- NARANJA: Senal debil se convierte en tendencia, medio publica contenido negativo, o influencer amplifica.
- ROJO: Trending topic negativo, multiples medios cubriendo, velocidad de duplicacion <30 minutos.

Para top_riesgos, identifica los 3-5 riesgos reputacionales mas probables para las proximas 24-72 horas para cualquier candidato.
Analiza el historial de crisis para detectar patrones recurrentes.
Considera alertas legales y fiscales como posibles detonadores de crisis.
Evalua la tendencia de sentimiento de los ultimos 7 dias para anticipar cambios por candidato.
Incluye fechas sensibles proximas (aniversarios, eventos, fechas politicas).

Selecciona las 5-10 noticias mas relevantes de la carrera presidencial.
Incluye un ranking de candidatos por volumen de menciones y sentimiento.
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

    # Crisis prediction data
    crisis_history = data.get("crisis_history", "")
    fiscal_alerts_data = data.get("fiscal_alerts", [])
    fiscal_summary = []
    for fa in (fiscal_alerts_data or [])[:5]:
        fiscal_summary.append({
            "titulo": fa.get("title", "")[:100],
            "severidad": fa.get("severity", "info"),
        })
    legal_alerts_text = data.get("legal_alerts", "")
    sentiment_trend = data.get("sentiment_trend", [])
    sentiment_summary = []
    for s in (sentiment_trend or [])[-7:]:
        sentiment_summary.append({
            "fecha": s.get("date", ""),
            "positivo": s.get("positive", 0),
            "negativo": s.get("negative", 0),
            "neutro": s.get("neutral", 0),
        })

    # Quantitative prediction indicators
    qp = data.get("quantitative_prediction", {})
    qp_text = "No disponible."
    if qp and qp.get("risk_score") is not None:
        indicators = qp.get("indicators", {})
        qp_lines = [
            f"Risk Score: {qp.get('risk_score', 0)}/100 ({qp.get('nivel_alerta', 'verde').upper()})",
            f"CUSUM volumen: {'ANOMALIA' if indicators.get('cusum', {}).get('anomaly') else 'normal'} (score {indicators.get('cusum', {}).get('score', 0)}, z-score {indicators.get('cusum', {}).get('latest_zscore', 0)})",
            f"Sentimiento EWMA: {'ANOMALIA' if indicators.get('ewma', {}).get('anomaly') else 'normal'} (score {indicators.get('ewma', {}).get('score', 0)})",
            f"Velocidad sentimiento: tendencia {indicators.get('sentiment_velocity', {}).get('trend', 'stable')} (score {indicators.get('sentiment_velocity', {}).get('score', 0)}, aceleracion {indicators.get('sentiment_velocity', {}).get('acceleration', 0)})",
            f"R0 viralidad: {indicators.get('virality_r0', {}).get('r0', 0)} ({indicators.get('virality_r0', {}).get('status', 'N/A')})",
            f"Isolation Forest: {'ANOMALIA' if indicators.get('isolation_forest', {}).get('anomaly') else 'normal'} (percentil {indicators.get('isolation_forest', {}).get('percentile', 50)})",
        ]
        qp_text = "\n".join(f"  - {l}" for l in qp_lines)

    user_message = (
        f"Datos del monitor (ultimas 24h):\n"
        f"- Noticias recopiladas: {json.dumps(items_summary, ensure_ascii=False)}\n\n"
        f"- Alertas activas: {json.dumps(alerts_summary, ensure_ascii=False)}\n\n"
        f"- Estadisticas: {json.dumps(data.get('monitor_stats', {}), ensure_ascii=False)}\n\n"
        f"- Dias para la eleccion: {calendar.get('days_to_election', '?')}\n"
        f"- Fase actual: {calendar.get('current_phase', {}).get('name', '?') if isinstance(calendar.get('current_phase'), dict) else calendar.get('current_phase', '?')}\n\n"
        f"--- DATOS PARA PREDICCION DE CRISIS ---\n"
        f"- Historial de crisis: {crisis_history[:500] if crisis_history else 'Sin historial registrado.'}\n\n"
        f"- Alertas fiscales recientes: {json.dumps(fiscal_summary, ensure_ascii=False) if fiscal_summary else 'Ninguna.'}\n\n"
        f"- Alertas legales: {legal_alerts_text[:400] if legal_alerts_text else 'Ninguna.'}\n\n"
        f"- Tendencia de sentimiento (7 dias): {json.dumps(sentiment_summary, ensure_ascii=False) if sentiment_summary else 'Sin datos.'}\n\n"
        f"--- INDICADORES CUANTITATIVOS DEL PREDICTOR (SOTA) ---\n"
        f"{qp_text}\n\n"
        f"USA los indicadores cuantitativos para informar tu prediccion de crisis. Si el Risk Score es alto, el nivel_alerta de prediccion_crisis debe reflejarlo.\n"
        f"Genera el briefing diario de inteligencia CON la seccion de prediccion de crisis."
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
            max_tokens=2500,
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
            "prediccion_crisis": {
                "nivel_alerta": "amarillo",
                "resumen_nivel": "No se pudo generar prediccion automatica. Revise manualmente.",
                "top_riesgos": [],
                "senales_debiles": [],
                "fechas_sensibles": [],
                "escenario_principal": {
                    "tipo": "moderado",
                    "probabilidad": "N/A",
                    "descripcion": "Sistema de prediccion no disponible temporalmente.",
                },
            },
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

            # 7b. Distribute via Telegram
            telegram_sent = 0
            try:
                from features.notifications import dispatch_brief
                tg_result = await dispatch_brief(analysis, html, pdf_bytes)
                telegram_sent = tg_result.get("telegram_sent", 0)
            except Exception as tg_err:
                print(f"[DailyBrief] Error Telegram: {tg_err}")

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
                "telegram_sent": telegram_sent,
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


async def send_existing_brief(brief_id: str) -> dict:
    """Send an already-generated brief to all active subscribers."""
    brief = await get_brief_by_id(brief_id)
    if not brief:
        return {"status": "error", "reason": "Brief no encontrado"}

    html = brief.get("html", "")
    if not html:
        # Try to re-render from data
        data = brief.get("data", brief)
        html = render_brief_html(data)

    pdf_bytes = render_brief_pdf(html)
    emails_sent = await _send_to_subscribers(brief.get("data", brief), html, pdf_bytes)

    # Also send via Telegram
    telegram_sent = 0
    try:
        from features.notifications import dispatch_brief
        tg_result = await dispatch_brief(brief.get("data", brief), html, pdf_bytes)
        telegram_sent = tg_result.get("telegram_sent", 0)
    except Exception as tg_err:
        print(f"[DailyBrief] Error Telegram en send_existing: {tg_err}")

    return {
        "status": "sent",
        "brief_id": brief_id,
        "emails_sent": emails_sent,
        "telegram_sent": telegram_sent,
    }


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
