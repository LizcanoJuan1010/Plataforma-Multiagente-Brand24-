"""
PalomaOS - Generador de reportes PDF de inteligencia politica.
Genera reportes diarios, semanales, y de crisis con graficas embebidas.
Usa Jinja2 para templates HTML y WeasyPrint para conversion a PDF.
Fallback a HTML si WeasyPrint no esta instalado.
"""
import json
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR, get_llm_client, MODEL_NAME
from logger import get_logger

logger = get_logger("report_generator")

try:
    from jinja2 import Environment, FileSystemLoader, BaseLoader
    _HAS_JINJA2 = True
except ImportError:
    _HAS_JINJA2 = False

try:
    from weasyprint import HTML
    _HAS_WEASYPRINT = True
except ImportError:
    _HAS_WEASYPRINT = False

REPORTS_DIR = BASE_DIR / "reports"
REPORTS_DIR.mkdir(parents=True, exist_ok=True)

# ---- HTML Template ----

_REPORT_HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>{{ title }}</title>
<style>
    @page { size: A4; margin: 2cm; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, sans-serif; color: #1a1a2e; line-height: 1.6; font-size: 11pt; }
    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; border-radius: 12px; margin-bottom: 25px; }
    .header h1 { margin: 0; font-size: 24pt; }
    .header .subtitle { opacity: 0.9; margin-top: 5px; font-size: 11pt; }
    .header .date { opacity: 0.8; font-size: 10pt; margin-top: 10px; }
    .section { margin-bottom: 20px; page-break-inside: avoid; }
    .section h2 { color: #667eea; border-bottom: 2px solid #667eea; padding-bottom: 5px; font-size: 14pt; }
    .section h3 { color: #764ba2; font-size: 12pt; }
    .metric-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 15px 0; }
    .metric-card { background: #f8f9fa; border-radius: 8px; padding: 15px; text-align: center; border-left: 4px solid #667eea; }
    .metric-card .value { font-size: 24pt; font-weight: bold; color: #1a1a2e; }
    .metric-card .label { font-size: 9pt; color: #666; text-transform: uppercase; }
    .positive { color: #10B981; }
    .negative { color: #EF4444; }
    .neutral { color: #6B7280; }
    .alert-box { background: #FEF2F2; border-left: 4px solid #EF4444; padding: 12px; margin: 10px 0; border-radius: 4px; }
    .alert-box.warning { background: #FEF3C7; border-left-color: #F59E0B; }
    .alert-box.info { background: #EFF6FF; border-left-color: #3B82F6; }
    .opportunity-box { background: #ECFDF5; border-left: 4px solid #10B981; padding: 12px; margin: 10px 0; border-radius: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 15px 0; font-size: 10pt; }
    th { background: #667eea; color: white; padding: 10px; text-align: left; }
    td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
    tr:nth-child(even) { background: #f8f9fa; }
    .bar { height: 20px; border-radius: 4px; display: inline-block; }
    .bar-positive { background: #10B981; }
    .bar-negative { background: #EF4444; }
    .bar-neutral { background: #6B7280; }
    .narrative-tag { display: inline-block; background: #EDE9FE; color: #7C3AED; padding: 3px 8px; border-radius: 12px; font-size: 9pt; margin: 2px; }
    .footer { text-align: center; color: #999; font-size: 9pt; margin-top: 30px; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    .traffic-light { display: inline-block; width: 16px; height: 16px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }
    .traffic-green { background: #10B981; }
    .traffic-yellow { background: #F59E0B; }
    .traffic-red { background: #EF4444; }
</style>
</head>
<body>
<div class="header">
    <h1>{{ title }}</h1>
    <div class="subtitle">{{ subtitle }}</div>
    <div class="date">Generado: {{ generated_at }} | Periodo: {{ period }}</div>
</div>

{% if executive_summary %}
<div class="section">
    <h2>Resumen Ejecutivo</h2>
    <p>{{ executive_summary }}</p>
</div>
{% endif %}

{% if metrics %}
<div class="section">
    <h2>Metricas Clave</h2>
    <div class="metric-grid">
        {% for m in metrics %}
        <div class="metric-card">
            <div class="value {{ m.color_class }}">{{ m.value }}</div>
            <div class="label">{{ m.label }}</div>
        </div>
        {% endfor %}
    </div>
</div>
{% endif %}

{% if sentiment %}
<div class="section">
    <h2>Sentimiento General</h2>
    <div class="metric-grid">
        <div class="metric-card"><div class="value positive">{{ sentiment.positive_pct }}%</div><div class="label">Positivo</div></div>
        <div class="metric-card"><div class="value negative">{{ sentiment.negative_pct }}%</div><div class="label">Negativo</div></div>
        <div class="metric-card"><div class="value neutral">{{ sentiment.neutral_pct }}%</div><div class="label">Neutral</div></div>
        <div class="metric-card"><div class="value">{{ sentiment.total }}</div><div class="label">Total menciones</div></div>
    </div>
    {% if sentiment.dominant_emotion %}
    <p><strong>Emocion dominante:</strong> {{ sentiment.dominant_emotion }} | <strong>Perfil votante:</strong> {{ sentiment.dominant_voter_profile }}</p>
    {% endif %}
</div>
{% endif %}

{% if sov_candidates %}
<div class="section">
    <h2>Share of Voice</h2>
    <table>
        <tr><th>Candidato</th><th>Menciones</th><th>SOV</th><th>Sentimiento +</th><th>Sentimiento -</th><th>Engagement</th></tr>
        {% for c in sov_candidates %}
        <tr>
            <td><strong>{{ c.candidate_name }}</strong></td>
            <td>{{ c.mention_count }}</td>
            <td>{{ c.share_of_voice_pct }}%</td>
            <td class="positive">{{ c.positive_pct }}%</td>
            <td class="negative">{{ c.negative_pct }}%</td>
            <td>{{ c.engagement_total }}</td>
        </tr>
        {% endfor %}
    </table>
</div>
{% endif %}

{% if narratives %}
<div class="section">
    <h2>Narrativas Principales</h2>
    {% for n in narratives %}
    <div style="margin-bottom: 12px;">
        <h3>{{ loop.index }}. {{ n.label }}</h3>
        <p>{{ n.document_count }} menciones
        {% for kw in n.keywords[:5] %}<span class="narrative-tag">{{ kw }}</span>{% endfor %}
        </p>
        {% if n.example_texts %}
        <p style="font-style: italic; color: #666; font-size: 10pt;">"{{ n.example_texts[0][:150] }}..."</p>
        {% endif %}
    </div>
    {% endfor %}
</div>
{% endif %}

{% if crisis_alerts %}
<div class="section">
    <h2>Alertas de Crisis</h2>
    {% for alert in crisis_alerts %}
    <div class="alert-box">
        <strong>{{ alert.title }}</strong><br>
        {{ alert.description }}
    </div>
    {% endfor %}
</div>
{% endif %}

{% if manipulation_alerts %}
<div class="section">
    <h2>Alertas de Manipulacion</h2>
    {% for alert in manipulation_alerts %}
    <div class="alert-box warning">
        <strong>[{{ alert.alert_type }}]</strong> {{ alert.description }}
    </div>
    {% endfor %}
</div>
{% endif %}

{% if opportunities %}
<div class="section">
    <h2>Oportunidades</h2>
    {% for opp in opportunities %}
    <div class="opportunity-box">{{ opp }}</div>
    {% endfor %}
</div>
{% endif %}

{% if recommendations %}
<div class="section">
    <h2>Acciones Recomendadas</h2>
    <ol>
    {% for rec in recommendations %}
        <li>{{ rec }}</li>
    {% endfor %}
    </ol>
</div>
{% endif %}

<div class="footer">
    PalomaOS - Plataforma de Inteligencia Politica | Reporte generado automaticamente | Confidencial
</div>
</body>
</html>"""


async def generate_daily_report(
    hours: int = 24,
    include_ai_summary: bool = True,
) -> dict:
    """Genera un reporte diario de inteligencia politica.

    Returns: {
        "html": str,
        "pdf_path": str | None,
        "data": dict,
    }
    """
    from storage.social_media_storage import get_comments_async, get_sentiment_history_async
    from core.sentiment import get_political_summary
    from handlers.social_media_handler import CANDIDATE_IDS, POLITICAL_ENTITIES

    now = datetime.now(timezone.utc)
    period = f"Ultimas {hours} horas"

    # Collect data
    comments = await get_comments_async(hours=hours)
    texts = [c.get("text", "") for c in comments if c.get("text")]

    # Sentiment summary
    sentiment = get_political_summary(texts) if texts else {}

    # SOV by candidate
    sov_candidates = []
    total = len(comments)
    for cid in CANDIDATE_IDS:
        entity = POLITICAL_ENTITIES.get(cid, {})
        matching = [c for c in comments if cid in c.get("entities", [])]
        count = len(matching)
        if count == 0:
            continue
        sents = [c.get("sentiment", "neutral") for c in matching]
        sov_candidates.append({
            "candidate_id": cid,
            "candidate_name": entity.get("label", cid),
            "mention_count": count,
            "share_of_voice_pct": round(count / max(total, 1) * 100, 1),
            "positive_pct": round(sents.count("positive") / max(count, 1) * 100, 1),
            "negative_pct": round(sents.count("negative") / max(count, 1) * 100, 1),
            "engagement_total": sum(c.get("engagement_score", 0) or 0 for c in matching),
        })
    sov_candidates.sort(key=lambda x: x["mention_count"], reverse=True)

    # Narratives
    narratives = []
    try:
        from core.narratives import extract_narratives
        narr_result = extract_narratives(texts, n_topics=8)
        narratives = narr_result.get("narratives", [])[:8]
    except Exception as e:
        logger.warning(f"[Report] Error extrayendo narrativas: {e}")

    # Crisis alerts
    crisis_comments = [c for c in comments if c.get("is_crisis")]
    crisis_alerts = [
        {"title": f"Crisis en {c.get('platform', 'desconocida')}", "description": c.get("text", "")[:200]}
        for c in crisis_comments[:5]
    ]

    # Manipulation
    manipulation_alerts = []
    try:
        from core.manipulation_detector import run_full_analysis
        manip = run_full_analysis(comments)
        for alert in manip.get("coordinated_posting", []) + manip.get("astroturfing", []):
            manipulation_alerts.append(alert)
    except Exception as e:
        logger.debug(f"[Report] Error en deteccion de manipulacion: {e}")

    # AI Executive Summary
    executive_summary = ""
    if include_ai_summary and texts:
        executive_summary = await _generate_ai_summary(sentiment, sov_candidates, narratives, crisis_alerts)

    # Recommendations
    recommendations = _generate_recommendations(sentiment, crisis_alerts, manipulation_alerts)

    # Metrics
    metrics = [
        {"value": str(total), "label": "Total menciones", "color_class": ""},
        {"value": f"{sentiment.get('positive_pct', 0)}%", "label": "Sentimiento positivo", "color_class": "positive"},
        {"value": str(len(crisis_comments)), "label": "Alertas de crisis", "color_class": "negative"},
        {"value": str(len(sov_candidates)), "label": "Candidatos activos", "color_class": ""},
    ]

    # Render
    template_data = {
        "title": "Reporte de Inteligencia Politica",
        "subtitle": "PalomaOS - Monitoreo Electoral Colombia 2026",
        "generated_at": now.strftime("%Y-%m-%d %H:%M UTC"),
        "period": period,
        "executive_summary": executive_summary,
        "metrics": metrics,
        "sentiment": sentiment,
        "sov_candidates": sov_candidates,
        "narratives": narratives,
        "crisis_alerts": crisis_alerts,
        "manipulation_alerts": manipulation_alerts[:5],
        "opportunities": [],
        "recommendations": recommendations,
    }

    html = _render_html(template_data)
    pdf_path = None

    if _HAS_WEASYPRINT:
        try:
            filename = f"reporte_{now.strftime('%Y%m%d_%H%M')}.pdf"
            pdf_path = str(REPORTS_DIR / filename)
            HTML(string=html).write_pdf(pdf_path)
            logger.info(f"[Report] PDF generado: {pdf_path}")
        except Exception as e:
            logger.error(f"[Report] Error generando PDF: {e}")
            pdf_path = None

    # Guardar HTML siempre
    html_filename = f"reporte_{now.strftime('%Y%m%d_%H%M')}.html"
    html_path = str(REPORTS_DIR / html_filename)
    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html)

    return {
        "html": html,
        "html_path": html_path,
        "pdf_path": pdf_path,
        "data": template_data,
    }


async def _generate_ai_summary(
    sentiment: dict,
    sov_candidates: list[dict],
    narratives: list[dict],
    crisis_alerts: list[dict],
) -> str:
    """Genera resumen ejecutivo con IA."""
    try:
        client = get_llm_client()
        context = json.dumps({
            "sentiment": {k: sentiment.get(k) for k in ["positive_pct", "negative_pct", "neutral_pct", "sentiment_label", "dominant_emotion", "dominant_voter_profile"]},
            "top_candidates": [{"name": c["candidate_name"], "mentions": c["mention_count"], "sov": c["share_of_voice_pct"]} for c in sov_candidates[:5]],
            "top_narratives": [{"label": n["label"], "count": n["document_count"]} for n in narratives[:5]],
            "crisis_count": len(crisis_alerts),
        }, ensure_ascii=False)

        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[{
                "role": "user",
                "content": (
                    "Genera un resumen ejecutivo de 3-4 oraciones para un reporte de inteligencia politica. "
                    "Datos del periodo:\n" + context + "\n\n"
                    "El resumen debe ser profesional, directo, y enfocado en insights accionables. "
                    "No uses listas, solo prosa. Maximo 150 palabras."
                ),
            }],
            temperature=0.5,
            max_tokens=300,
        )
        return response.choices[0].message.content.strip()
    except Exception as e:
        logger.warning(f"[Report] Error generando AI summary: {e}")
        return ""


def _generate_recommendations(
    sentiment: dict,
    crisis_alerts: list,
    manipulation_alerts: list,
) -> list[str]:
    """Genera recomendaciones basicas basadas en los datos."""
    recs = []
    neg_pct = sentiment.get("negative_pct", 0)
    if neg_pct > 40:
        recs.append(f"Sentimiento negativo elevado ({neg_pct}%). Activar protocolo de comunicacion defensiva.")
    if crisis_alerts:
        recs.append(f"{len(crisis_alerts)} alerta(s) de crisis detectadas. Verificar y preparar respuesta inmediata.")
    if manipulation_alerts:
        recs.append(f"{len(manipulation_alerts)} patron(es) de manipulacion detectados. Documentar evidencia y evaluar denuncia.")
    voter_profile = sentiment.get("dominant_voter_profile", "")
    if voter_profile == "indignado_activo":
        recs.append("Perfil votante dominante: indignado activo. Enfocar mensajes en soluciones concretas y cambio.")
    elif voter_profile == "temeroso_pasivo":
        recs.append("Perfil votante dominante: temeroso pasivo. Reforzar mensajes de seguridad y proteccion.")
    if not recs:
        recs.append("Situacion estable. Continuar monitoreo regular y mantener calendario de contenido.")
    return recs


def _render_html(data: dict) -> str:
    """Renderiza el template HTML con los datos."""
    if _HAS_JINJA2:
        env = Environment(loader=BaseLoader())
        template = env.from_string(_REPORT_HTML_TEMPLATE)
        return template.render(**data)
    else:
        # Fallback basico sin Jinja2
        html = _REPORT_HTML_TEMPLATE
        for key, value in data.items():
            if isinstance(value, str):
                html = html.replace(f"{{{{ {key} }}}}", value)
        return html


def is_available() -> bool:
    """Verifica si las dependencias estan instaladas."""
    return _HAS_JINJA2
