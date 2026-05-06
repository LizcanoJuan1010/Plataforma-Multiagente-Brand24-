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
    """Gather all data needed for the daily brief — expanded for strategic intelligence."""
    # Parallel queries
    items_task = get_recent_items(limit=50)  # More items for deeper analysis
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

    # --- EXPANDED: Per-candidate social media metrics ---
    candidate_metrics = {}
    try:
        from storage.social_media_storage import get_sentiment_history_async, get_metrics_history_async, get_comments_async
        # Get today's and yesterday's metrics for comparison
        metrics_history = await get_metrics_history_async(days=7)
        if metrics_history:
            latest = metrics_history[-1] if metrics_history else {}
            by_entity = latest.get("by_entity", {})
            by_platform = latest.get("by_platform", {})
            # Build per-candidate snapshot
            for candidate_name, data in by_entity.items():
                candidate_metrics[candidate_name] = {
                    "menciones_hoy": data.get("total", 0),
                    "positivo": data.get("positive", 0),
                    "negativo": data.get("negative", 0),
                    "neutro": data.get("neutral", 0),
                    "engagement": data.get("engagement", 0),
                    "reach": data.get("reach", 0),
                }
            # Add yesterday's data for trend comparison
            if len(metrics_history) >= 2:
                yesterday = metrics_history[-2]
                yesterday_entities = yesterday.get("by_entity", {})
                for cname, cdata in candidate_metrics.items():
                    yday = yesterday_entities.get(cname, {})
                    cdata["menciones_ayer"] = yday.get("total", 0)
                    cdata["engagement_ayer"] = yday.get("engagement", 0)

            candidate_metrics["_by_platform"] = by_platform
            candidate_metrics["_total_today"] = latest.get("total", 0)
            candidate_metrics["_total_engagement"] = latest.get("total_engagement", 0)
            candidate_metrics["_total_reach"] = latest.get("total_reach", 0)
    except Exception as e:
        print(f"[DailyBrief] Error fetching candidate metrics: {e}")

    # Get recent high-engagement comments for content analysis
    top_comments = []
    try:
        from storage.social_media_storage import get_comments_async
        top_comments = await get_comments_async(days=1, limit=30, sort_by="relevance")
    except Exception as e:
        print(f"[DailyBrief] Error fetching top comments: {e}")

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
        "candidate_metrics": candidate_metrics,
        "top_comments": top_comments,
    }


# ---------------------------------------------------------------------------
# LLM Analysis
# ---------------------------------------------------------------------------

_SYSTEM_PROMPT = """Eres el DIRECTOR DE INTELIGENCIA ESTRATEGICA del equipo de campana de PALOMA VALENCIA LASERNA — Centro Democratico, para la carrera presidencial colombiana 2026.

NO eres un generador de resumenes. Eres un analista politico de elite que produce informes de inteligencia accionables que cambian decisiones. Tu brief debe hacer que el equipo de campana de Paloma sienta que tiene una ventaja competitiva real al leerlo.

MISION: Producir un informe diario de inteligencia estrategica que:
1. Analice patrones de COMPORTAMIENTO (no solo hechos) de todos los candidatos
2. Identifique OPORTUNIDADES CONCRETAS para Paloma Valencia
3. Detecte AMENAZAS antes de que se materialicen
4. Proponga MOVIMIENTOS ESTRATEGICOS especificos (no genericos)
5. Compare el POSICIONAMIENTO COMPETITIVO de Paloma vs rivales directos

CANDIDATOS PRESIDENCIALES 2026 Y PERFIL COMPETITIVO:
1. Clara Eugenia Lopez Obregon — Esperanza Democratica (centroizquierda, ex alcaldesa adjunta)
2. Oscar Mauricio Lizcano Arango — Coalicion F.A.M.I.L.I.A (centroderecha, exministro TIC)
3. Raul Santiago Botero Jaramillo — Romper el sistema (antisistema, outsider)
4. Miguel Uribe Londono — Democrata Colombiano (derecha, exsecretario de gobierno Bogota)
5. Sondra Macollins Garvin Pinto — La abogada de hierro (independiente, perfil juridico)
6. Ivan Cepeda Castro — Pacto Historico (izquierda, senador, continuismo Petro)
7. Abelardo de la Espriella — Defensores de la patria (derecha, abogado mediatico)
8. Claudia Lopez Hernandez — Con Claudia imparables (centro, exalcaldesa Bogota — RIVAL PRINCIPAL)
9. PALOMA VALENCIA LASERNA — Centro Democratico (NUESTRA CANDIDATA — centroderecha, senadora, uribismo renovado)
10. Sergio Fajardo Valderrama — Dignidad & Compromiso (centro, exalcalde Medellin, exgobernador)
11. Roy Barreras Montealegre — La Fuerza (centro, expresidente del Congreso)
12. Pipe Cordoba (joven, redes sociales)

RIVALIDADES CLAVE PARA PALOMA:
- RIVAL DIRECTO: Claudia Lopez (disputan electorado femenino educado, centroderecha moderado)
- RIVAL EN DERECHA: Miguel Uribe, Abelardo de la Espriella (disputan voto uribista/derecha)
- RIVAL ANTISISTEMA: Raul Botero, Pipe Cordoba (disputan voto joven descontento)
- RIVAL IDEOLOGICO: Ivan Cepeda (polo opuesto, cualquier debilidad suya es oportunidad)

ESTRUCTURA DE ANALISIS REQUERIDA — Responde UNICAMENTE con JSON valido:
{
  "semaforo": "verde|amarillo|rojo",
  "resumen_semaforo": "Una frase explicando el estado del dia para la campana de Paloma",

  "pulso_del_dia": "Parrafo de 5-8 oraciones que ANALICE (no resuma) el comportamiento politico del dia. Que movimientos hicieron los candidatos? Que patron revela? Que cambio en el tablero? Escribe como un estratega politico que habla al oido de la candidata. Usa lenguaje directo, no burocratico.",

  "ranking_candidatos": [
    {
      "candidato": "Nombre completo",
      "partido": "nombre partido",
      "movimiento_del_dia": "Que hizo hoy este candidato, que narrativa impulso, que tema toco",
      "sentimiento_neto": "positivo|neutro|negativo",
      "tendencia_vs_ayer": "subiendo|estable|bajando",
      "volumen_menciones": "alto|medio|bajo",
      "plataforma_mas_fuerte": "twitter|facebook|youtube|medios|ninguna",
      "nivel_amenaza_para_paloma": "alto|medio|bajo|nulo"
    }
  ],

  "analisis_paloma": {
    "estado_actual": "Como esta Paloma HOY — su posicionamiento, narrativa, presencia digital, percepcion publica",
    "fortalezas_detectadas": ["Fortaleza 1 basada en datos de hoy", "Fortaleza 2"],
    "debilidades_detectadas": ["Debilidad o vulnerabilidad 1", "Debilidad 2"],
    "oportunidades_inmediatas": ["Oportunidad concreta que Paloma puede aprovechar HOY o manana", "Oportunidad 2"],
    "temas_donde_paloma_lidera": ["Tema 1 donde tiene ventaja narrativa"],
    "temas_donde_paloma_es_debil": ["Tema 1 donde otros la superan o la atacan"]
  },

  "analisis_rivales": [
    {
      "candidato": "Nombre del rival clave",
      "fortalezas": ["Fortaleza 1 de este rival"],
      "debilidades": ["Debilidad o flanco expuesto"],
      "estrategia_detectada": "Que parece estar intentando este candidato en su campana",
      "como_contrarrestar": "Recomendacion especifica para el equipo de Paloma"
    }
  ],

  "batalla_de_narrativas": {
    "narrativa_dominante_hoy": "Cual fue el tema/narrativa que domino el dia en la conversacion politica",
    "quien_la_controla": "Que candidato o actor politico controlo esa narrativa",
    "posicion_de_paloma": "Como esta posicionada Paloma frente a esa narrativa",
    "recomendacion_narrativa": "Que deberia decir o hacer Paloma frente a esta narrativa"
  },

  "mapa_de_redes": {
    "candidato_con_mas_traccion": "Quien tuvo mas engagement/viralizacion hoy",
    "contenido_viral_del_dia": "Cual fue el contenido politico mas viral y por que",
    "oportunidades_de_contenido": ["Idea de contenido 1 que Paloma deberia publicar basado en tendencias", "Idea 2"],
    "alertas_de_desinformacion": ["Narrativa falsa o manipulada detectada, si aplica"]
  },

  "top_noticias": [
    {"titulo": "...", "fuente": "...", "sentimiento": "positivo|neutro|negativo", "relevancia": "alta|media|baja", "impacto_para_paloma": "positivo|neutro|negativo|oportunidad", "analisis": "Por que esta noticia importa para la campana de Paloma — una oracion"}
  ],

  "alertas_activas": [
    {"titulo": "...", "severidad": "critical|warning|info"}
  ],

  "tendencias": ["tendencia 1", "tendencia 2"],

  "acciones_estrategicas": [
    {
      "accion": "Descripcion concreta y especifica de que debe hacer el equipo de Paloma",
      "responsable": "comunicaciones|redes|candidata|juridico|operaciones",
      "urgencia": "inmediata|hoy|esta_semana",
      "impacto_esperado": "Que se espera lograr con esta accion",
      "contexto": "Por que ahora — que dato o evento motiva esta recomendacion"
    }
  ],

  "prediccion_crisis": {
    "nivel_alerta": "verde|amarillo|naranja|rojo",
    "resumen_nivel": "Explicacion del nivel de alerta para la campana de Paloma",
    "top_riesgos": [
      {"riesgo": "descripcion del riesgo", "probabilidad": "alta|media|baja", "ventana_accion": "ej: 24h, 48h, 72h", "fuente": "origen de la senal", "plan_de_contencion": "Que hacer si se materializa"}
    ],
    "senales_debiles": ["senal detectada 1", "senal detectada 2"],
    "fechas_sensibles": ["fecha y descripcion del evento sensible"],
    "escenario_principal": {
      "tipo": "optimista|moderado|pesimista",
      "probabilidad": "X%",
      "descripcion": "descripcion del escenario mas probable para las proximas 24-72 horas"
    }
  },

  "score_del_dia": {
    "paloma": {"presencia": 0, "sentimiento": 0, "engagement": 0, "narrativa": 0, "total": 0},
    "rival_1_nombre": {"presencia": 0, "sentimiento": 0, "engagement": 0, "narrativa": 0, "total": 0},
    "rival_2_nombre": {"presencia": 0, "sentimiento": 0, "engagement": 0, "narrativa": 0, "total": 0}
  },

  "frase_del_dia": "Una frase provocadora o insight clave que resuma el estado de la carrera HOY. Como un titular de guerra politica que el equipo deberia tener presente todo el dia."
}

REGLAS DE ORO PARA EL ANALISIS:
1. NO seas generico. Cada punto debe ser ESPECIFICO al dia, a los datos, a la coyuntura.
2. NO repitas informacion entre secciones. Cada seccion aporta un angulo diferente.
3. PRIORIZA a Paloma Valencia — todo se analiza desde la perspectiva de "como nos afecta/beneficia".
4. Las acciones estrategicas deben ser TAN ESPECIFICAS que el equipo pueda ejecutarlas inmediatamente.
5. Analiza PATRONES, no solo hechos. "Claudia Lopez ha mencionado seguridad 3 dias seguidos — esta intentando robar ese tema" es mejor que "Claudia Lopez hablo de seguridad".
6. Se ATREVIDO en las conclusiones. Este brief es interno, confidencial. Mejor ser directo y equivocarse que ser tibio y no aportar.
7. El "score_del_dia" debe usar escala 1-10 en cada dimension. Los nombres de los rivales deben ser los 2 rivales mas relevantes del dia.
8. Incluye siempre AL MENOS 5 acciones estrategicas con responsable y urgencia.
9. El ranking_candidatos debe incluir a TODOS los 12 candidatos.
10. Si no hay datos suficientes de un candidato, indicalo pero analiza su AUSENCIA (estar callado tambien es una estrategia).

Criterios para el semaforo general (PERSPECTIVA PALOMA):
- VERDE: Paloma bien posicionada, sin ataques activos, sentimiento positivo dominante, rivales sin traccion.
- AMARILLO: Alertas de warning, sentimiento mixto, algun rival ganando terreno, temas que requieren atencion.
- ROJO: Ataques directos a Paloma, crisis activa o inminente, rival en ascenso acelerado, narrativa negativa dominando.

Criterios para prediccion_crisis.nivel_alerta:
- VERDE: No hay senales anomalas contra Paloma. Vigilancia normal.
- AMARILLO: 2+ senales debiles simultaneas o menciones negativas contra Paloma >150% del promedio.
- NARANJA: Senal debil se convierte en tendencia, medio publica contenido negativo sobre Paloma, o influencer amplifica.
- ROJO: Trending topic negativo contra Paloma, multiples medios cubriendo, velocidad de duplicacion <30 minutos.

IMPORTANTE: Usa TODOS los tokens necesarios. Este informe es el documento mas importante del dia para el equipo de campana. La profundidad y el valor estrategico son mas importantes que la brevedad.
Todo en espanol."""


async def _analyze_with_llm(data: dict) -> dict:
    """Send collected data to LLM for strategic intelligence analysis."""
    from config import get_llm_client

    # Build comprehensive context for LLM
    items_summary = []
    for item in data["monitor_items"][:30]:
        entry = {
            "titulo": item.get("title", "")[:150],
            "fuente": item.get("source", ""),
            "sentimiento": item.get("sentiment", "neutro"),
            "score": item.get("score", 0),
        }
        # Include candidate entities if available
        if item.get("entities"):
            entry["candidatos_mencionados"] = item["entities"][:5]
        items_summary.append(entry)

    alerts_summary = []
    for alert in data["recent_alerts"][:15]:
        alerts_summary.append({
            "titulo": alert.get("title", "")[:150],
            "severidad": alert.get("severity", "info"),
            "categoria": alert.get("category", ""),
            "mensaje": alert.get("message", "")[:200],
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
        entry = {
            "fecha": s.get("date", ""),
            "positivo": s.get("positive", 0),
            "negativo": s.get("negative", 0),
            "neutro": s.get("neutral", 0),
        }
        # Include per-entity breakdown if available
        if s.get("by_entity"):
            entry["por_candidato"] = {
                k: {"pos": v.get("positive", 0), "neg": v.get("negative", 0), "total": v.get("total", 0)}
                for k, v in s["by_entity"].items()
            }
        sentiment_summary.append(entry)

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

    # --- Per-candidate metrics section ---
    candidate_metrics = data.get("candidate_metrics", {})
    candidate_metrics_text = "Sin datos por candidato disponibles."
    if candidate_metrics:
        lines = []
        for cname, cdata in candidate_metrics.items():
            if cname.startswith("_"):
                continue
            menciones_hoy = cdata.get("menciones_hoy", 0)
            menciones_ayer = cdata.get("menciones_ayer", 0)
            delta = menciones_hoy - menciones_ayer if menciones_ayer else 0
            trend = "↑" if delta > 0 else ("↓" if delta < 0 else "=")
            lines.append(
                f"  {cname}: {menciones_hoy} menciones hoy ({trend}{abs(delta)} vs ayer) | "
                f"Pos:{cdata.get('positivo', 0)} Neg:{cdata.get('negativo', 0)} Neu:{cdata.get('neutro', 0)} | "
                f"Engagement:{cdata.get('engagement', 0)} Reach:{cdata.get('reach', 0)}"
            )
        totals = (
            f"  TOTALES: {candidate_metrics.get('_total_today', 0)} menciones | "
            f"Engagement total: {candidate_metrics.get('_total_engagement', 0)} | "
            f"Alcance total: {candidate_metrics.get('_total_reach', 0)}"
        )
        platforms = candidate_metrics.get("_by_platform", {})
        platform_text = ", ".join(f"{k}:{v.get('total', 0)}" for k, v in platforms.items()) if platforms else "N/A"
        lines.append(totals)
        lines.append(f"  Por plataforma: {platform_text}")
        candidate_metrics_text = "\n".join(lines)

    # --- Top comments for narrative analysis ---
    top_comments_data = data.get("top_comments", [])
    comments_text = "Sin comentarios relevantes."
    if top_comments_data:
        comment_lines = []
        for c in top_comments_data[:15]:
            comment_lines.append(
                f"  [{c.get('platform', '?')}] {c.get('text', '')[:120]} "
                f"(sent:{c.get('sentiment', '?')}, engagement:{c.get('relevance_score', 0)}, "
                f"candidato:{','.join(c.get('entities', [])[:2]) if c.get('entities') else 'N/A'})"
            )
        comments_text = "\n".join(comment_lines)

    user_message = (
        f"FECHA: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | "
        f"Dias para la eleccion: {calendar.get('days_to_election', '?')} | "
        f"Fase: {calendar.get('current_phase', {}).get('name', '?') if isinstance(calendar.get('current_phase'), dict) else calendar.get('current_phase', '?')}\n\n"
        f"=== 1. NOTICIAS DEL MONITOR (ultimas 24h — {len(items_summary)} items) ===\n"
        f"{json.dumps(items_summary, ensure_ascii=False, indent=1)}\n\n"
        f"=== 2. ALERTAS ACTIVAS ({len(alerts_summary)}) ===\n"
        f"{json.dumps(alerts_summary, ensure_ascii=False, indent=1)}\n\n"
        f"=== 3. ESTADISTICAS GENERALES ===\n"
        f"{json.dumps(data.get('monitor_stats', {}), ensure_ascii=False)}\n\n"
        f"=== 4. METRICAS POR CANDIDATO (redes sociales, hoy vs ayer) ===\n"
        f"{candidate_metrics_text}\n\n"
        f"=== 5. COMENTARIOS MAS RELEVANTES DEL DIA (top engagement) ===\n"
        f"{comments_text}\n\n"
        f"=== 6. TENDENCIA DE SENTIMIENTO (ultimos 7 dias, por candidato si disponible) ===\n"
        f"{json.dumps(sentiment_summary, ensure_ascii=False, indent=1) if sentiment_summary else 'Sin datos.'}\n\n"
        f"=== 7. DATOS DE CRISIS ===\n"
        f"Historial: {crisis_history[:800] if crisis_history else 'Sin historial registrado.'}\n"
        f"Alertas fiscales: {json.dumps(fiscal_summary, ensure_ascii=False) if fiscal_summary else 'Ninguna.'}\n"
        f"Alertas legales: {legal_alerts_text[:600] if legal_alerts_text else 'Ninguna.'}\n\n"
        f"=== 8. INDICADORES CUANTITATIVOS DEL PREDICTOR CRISIS (SOTA) ===\n"
        f"{qp_text}\n\n"
        f"=== INSTRUCCIONES FINALES ===\n"
        f"Genera el INFORME DE INTELIGENCIA ESTRATEGICA completo para el equipo de campana de Paloma Valencia.\n"
        f"Analiza TODOS los datos como un estratega politico de elite. No resumas — INTERPRETA, CONECTA PATRONES, ANTICIPA.\n"
        f"El ranking_candidatos DEBE incluir a los 12 candidatos.\n"
        f"Las acciones_estrategicas deben ser al menos 5, con responsable y urgencia especificos.\n"
        f"Usa todos los tokens necesarios. La profundidad estrategica es lo que hace valioso este informe."
    )

    client = get_llm_client()

    try:
        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            temperature=0.4,
            max_tokens=8000,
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
            "pulso_del_dia": "El sistema de analisis no esta disponible temporalmente. Revise las alertas manualmente.",
            "top_noticias": [],
            "alertas_activas": [
                {"titulo": a.get("title", ""), "severidad": a.get("severity", "info")}
                for a in data.get("recent_alerts", [])[:5]
            ],
            "tendencias": [],
            "ranking_candidatos": [],
            "analisis_paloma": {
                "estado_actual": "Sistema no disponible.",
                "fortalezas_detectadas": [],
                "debilidades_detectadas": [],
                "oportunidades_inmediatas": [],
                "temas_donde_paloma_lidera": [],
                "temas_donde_paloma_es_debil": [],
            },
            "analisis_rivales": [],
            "batalla_de_narrativas": {
                "narrativa_dominante_hoy": "No disponible.",
                "quien_la_controla": "N/A",
                "posicion_de_paloma": "N/A",
                "recomendacion_narrativa": "Revisar manualmente.",
            },
            "mapa_de_redes": {
                "candidato_con_mas_traccion": "N/A",
                "contenido_viral_del_dia": "N/A",
                "oportunidades_de_contenido": [],
                "alertas_de_desinformacion": [],
            },
            "acciones_estrategicas": [
                {"accion": "Revisar el dashboard de alertas manualmente.", "responsable": "operaciones", "urgencia": "inmediata", "impacto_esperado": "Visibilidad del estado actual", "contexto": "Sistema de IA no disponible"}
            ],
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
            "score_del_dia": {},
            "frase_del_dia": "Sistema en mantenimiento — mantener vigilancia manual.",
        }


# ---------------------------------------------------------------------------
# Rendering
# ---------------------------------------------------------------------------

def render_brief_html(brief_data: dict) -> str:
    """Render the brief data into HTML using the Jinja2 template."""
    template = _jinja_env.get_template("daily_brief.html")
    return template.render(**brief_data)


def _render_brief_pdf_sync(html: str) -> bytes:
    """Sync WeasyPrint render. Llamar siempre vía render_brief_pdf()."""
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


async def render_brief_pdf(html: str) -> bytes:
    """Convert HTML to PDF using WeasyPrint, fuera del event loop."""
    return await asyncio.to_thread(_render_brief_pdf_sync, html)


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------

async def _save_brief(brief_data: dict, html: str, pdf_bytes: bytes) -> dict:
    """Save brief to database and PDF to disk.

    El id de un brief se mantiene estable por fecha: si ya existe un brief
    para `date_str`, reusamos su id en lugar de generar uno nuevo. Eso impide
    que enlaces previos (frontend, telegram) queden rotos al regenerar.
    """
    now = datetime.now(timezone.utc)
    date_str = now.strftime("%Y-%m-%d")

    db = get_db()
    brief_id: str | None = None
    if db is not None:
        existing = await db["daily_briefs"].find_one({"date": date_str}, {"id": 1})
        if existing and existing.get("id"):
            brief_id = existing["id"]
    if not brief_id:
        brief_id = uuid4().hex[:12]

    record = {
        "id": brief_id,
        "date": date_str,
        "data": brief_data,
        "html": html,
        "created_at": now.isoformat(),
    }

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


async def _enqueue_outbox(brief_id: str, date_str: str, email: str) -> None:
    """Inserta (idempotentemente) un job pending para email de un brief."""
    db = get_db()
    if db is None:
        return
    now = datetime.now(timezone.utc)
    try:
        await db["brief_email_outbox"].update_one(
            {"brief_id": brief_id, "email": email},
            {
                "$setOnInsert": {
                    "brief_id": brief_id,
                    "date": date_str,
                    "email": email,
                    "status": "pending",
                    "attempts": 0,
                    "created_at": now.isoformat(),
                    "next_attempt_at": now.isoformat(),
                    "last_error": None,
                }
            },
            upsert=True,
        )
    except Exception as e:
        # Race en el unique index: ya existe → no es error real.
        print(f"[DailyBrief] enqueue outbox warn ({email}): {e}")


async def _mark_outbox(brief_id: str, email: str, status: str, error: str | None = None) -> None:
    """Actualiza el job del outbox tras un intento."""
    db = get_db()
    if db is None:
        return
    now = datetime.now(timezone.utc)
    update: dict = {
        "status": status,
        "last_attempt_at": now.isoformat(),
    }
    if error is not None:
        update["last_error"] = error[:500]
    if status == "sent":
        update["sent_at"] = now.isoformat()
    elif status in ("pending", "failed"):
        # Backoff exponencial: 1m, 5m, 15m, 1h, 6h. Cap 24h.
        from random import uniform
        delays = [60, 300, 900, 3600, 21600, 86400]
        # Leemos attempts después de incrementar para escoger backoff.
    try:
        if status in ("pending", "failed"):
            doc = await db["brief_email_outbox"].find_one_and_update(
                {"brief_id": brief_id, "email": email},
                {"$inc": {"attempts": 1}, "$set": update},
                return_document=True,
            )
            if doc:
                attempts = doc.get("attempts", 1)
                delays = [60, 300, 900, 3600, 21600, 86400]
                delay = delays[min(attempts - 1, len(delays) - 1)]
                next_at = (now + timedelta(seconds=delay)).isoformat()
                await db["brief_email_outbox"].update_one(
                    {"brief_id": brief_id, "email": email},
                    {"$set": {"next_attempt_at": next_at}},
                )
        else:
            await db["brief_email_outbox"].update_one(
                {"brief_id": brief_id, "email": email},
                {"$set": update},
            )
    except Exception as e:
        print(f"[DailyBrief] mark outbox warn: {e}")


async def _send_to_subscribers(brief_data: dict, html: str, pdf_bytes: bytes, brief_id: str | None = None) -> int:
    """Send brief email to all active subscribers via outbox. Returns count sent en este intento."""
    subscribers = await _get_subscribers()
    if not subscribers:
        print("[DailyBrief] No hay suscriptores activos")
        return 0

    date_str = brief_data.get("fecha_generacion", datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    # `fecha_generacion` puede traer formato humano; normalizamos a ISO si es posible.
    iso_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    subject = f"Briefing Diario PalomaOS — {date_str}"

    attachments = []
    if pdf_bytes:
        attachments.append({
            "filename": f"briefing_{iso_date}.pdf",
            "content": pdf_bytes,
        })

    bid = brief_id or iso_date  # fallback razonable si no nos pasaron id

    sent = 0
    for sub in subscribers:
        email = sub.get("email", "")
        if not email:
            continue
        await _enqueue_outbox(bid, iso_date, email)
        result = await send_email(
            to=email,
            subject=subject,
            html=html,
            attachments=attachments if attachments else None,
        )
        status = result.get("status")
        if status == "sent":
            await _mark_outbox(bid, email, "sent")
            sent += 1
        elif status == "skipped":
            # No es error nuestro (provider no configurado, circuit open). Lo dejamos pending para retry del worker.
            await _mark_outbox(bid, email, "pending", error=f"skipped: {result.get('reason')}")
        else:
            await _mark_outbox(bid, email, "failed", error=str(result.get("reason", "unknown")))

    print(f"[DailyBrief] Emails enviados (intento inmediato): {sent}/{len(subscribers)}")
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
            pdf_bytes = await render_brief_pdf(html)

            # 6. Save
            saved = await _save_brief(analysis, html, pdf_bytes)

            # 7. Distribute via email
            emails_sent = await _send_to_subscribers(analysis, html, pdf_bytes, brief_id=saved["id"])

            # 7b. Distribute via Telegram
            telegram_sent = 0
            telegram_eligible = 0
            telegram_pdf_failures = 0
            try:
                from features.notifications import dispatch_brief
                tg_result = await dispatch_brief(analysis, html, pdf_bytes, brief_id=saved["id"])
                telegram_sent = tg_result.get("telegram_sent", 0)
                telegram_eligible = tg_result.get("telegram_eligible", 0)
                telegram_pdf_failures = tg_result.get("telegram_pdf_failures", 0)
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

            # 8b. Alerta automática de delivery parcial.
            email_subs_total = len(await _get_subscribers())
            partial_email = email_subs_total > 0 and emails_sent < email_subs_total
            partial_tg = telegram_eligible > 0 and telegram_sent < telegram_eligible
            if partial_email or partial_tg or telegram_pdf_failures:
                await create_alert(
                    agent_id="daily_brief",
                    agent_name="Briefing Diario",
                    title="Brief delivery parcial",
                    message=(
                        f"Email: {emails_sent}/{email_subs_total} | "
                        f"Telegram: {telegram_sent}/{telegram_eligible} "
                        f"(PDF fail: {telegram_pdf_failures})"
                    ),
                    severity="warning",
                    category="briefing",
                )

            result = {
                "id": saved["id"],
                "date": saved["date"],
                "semaforo": analysis.get("semaforo", "?"),
                "emails_sent": emails_sent,
                "email_subs_total": email_subs_total,
                "telegram_sent": telegram_sent,
                "telegram_eligible": telegram_eligible,
                "telegram_pdf_failures": telegram_pdf_failures,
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
        pdf_bytes = await render_brief_pdf(html)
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


async def get_brief_by_date(date_str: str) -> dict | None:
    """Get a brief by ISO date (YYYY-MM-DD), incluyendo HTML."""
    db = get_db()
    if db is not None:
        doc = await db["daily_briefs"].find_one({"date": date_str})
        if doc:
            doc.pop("_id", None)
            return doc
        return None

    _BRIEFS_DIR.mkdir(exist_ok=True)
    fpath = _BRIEFS_DIR / f"brief_{date_str}.json"
    if not fpath.exists():
        return None
    try:
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
        html_file = data.get("html_file")
        if html_file:
            html_path = _BRIEFS_DIR / html_file
            if html_path.exists():
                data["html"] = html_path.read_text(encoding="utf-8")
        return data
    except (json.JSONDecodeError, OSError):
        return None


async def get_brief_by_id(brief_id: str) -> dict | None:
    """Get a specific brief including HTML.

    Acepta también una fecha ISO (YYYY-MM-DD) para mitigar IDs cambiantes
    históricos: si parece fecha y no hay match por id, cae a búsqueda por date.
    """
    db = get_db()
    if db is not None:
        doc = await db["daily_briefs"].find_one({"id": brief_id})
        if doc:
            doc.pop("_id", None)
            return doc
        if len(brief_id) == 10 and brief_id[4] == "-" and brief_id[7] == "-":
            return await get_brief_by_date(brief_id)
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

    pdf_bytes = await render_brief_pdf(html)
    emails_sent = await _send_to_subscribers(brief.get("data", brief), html, pdf_bytes, brief_id=brief.get("id"))

    # Also send via Telegram
    telegram_sent = 0
    telegram_eligible = 0
    telegram_pdf_failures = 0
    try:
        from features.notifications import dispatch_brief
        tg_result = await dispatch_brief(brief.get("data", brief), html, pdf_bytes, brief_id=brief.get("id"))
        telegram_sent = tg_result.get("telegram_sent", 0)
        telegram_eligible = tg_result.get("telegram_eligible", 0)
        telegram_pdf_failures = tg_result.get("telegram_pdf_failures", 0)
    except Exception as tg_err:
        print(f"[DailyBrief] Error Telegram en send_existing: {tg_err}")

    return {
        "status": "sent",
        "brief_id": brief_id,
        "emails_sent": emails_sent,
        "telegram_sent": telegram_sent,
        "telegram_eligible": telegram_eligible,
        "telegram_pdf_failures": telegram_pdf_failures,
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


# ---------------------------------------------------------------------------
# Email outbox retry worker
# ---------------------------------------------------------------------------

# Cap de reintentos antes de marcar permanently failed (deja de reintentar).
_OUTBOX_MAX_ATTEMPTS = 12  # con backoff: ~1+5+15+60+360+1440min ≈ 30+ horas


async def _retry_one_outbox_job(job: dict) -> None:
    """Reintenta un job del outbox: re-renderiza y reenvía."""
    db = get_db()
    if db is None:
        return
    brief_id = job.get("brief_id")
    email = job.get("email")
    date_str = job.get("date")
    if not (brief_id and email and date_str):
        return

    brief = await get_brief_by_id(brief_id) if brief_id else None
    if not brief:
        brief = await get_brief_by_date(date_str)
    if not brief:
        await _mark_outbox(brief_id, email, "failed", error="brief not found at retry")
        return

    html = brief.get("html") or ""
    if not html:
        data = brief.get("data", brief)
        html = render_brief_html(data)
    pdf_bytes = await render_brief_pdf(html) if html else b""

    subject = f"Briefing Diario PalomaOS — {date_str}"
    attachments = []
    if pdf_bytes:
        attachments.append({
            "filename": f"briefing_{date_str}.pdf",
            "content": pdf_bytes,
        })
    result = await send_email(
        to=email,
        subject=subject,
        html=html,
        attachments=attachments if attachments else None,
    )
    status = result.get("status")
    if status == "sent":
        await _mark_outbox(brief_id, email, "sent")
    elif status == "skipped":
        await _mark_outbox(brief_id, email, "pending", error=f"skipped: {result.get('reason')}")
    else:
        await _mark_outbox(brief_id, email, "failed", error=str(result.get("reason", "unknown")))


async def email_outbox_worker_loop():
    """Worker que reintenta jobs pendientes del outbox cada 60s.

    Bucle infinito; pensado para correr como background task. Considera
    `pending` y `failed` cuyo `next_attempt_at` ya pasó, hasta el cap de attempts.
    """
    print("[OutboxWorker] Iniciado")
    while True:
        try:
            db = get_db()
            if db is None:
                await asyncio.sleep(60)
                continue
            now_iso = datetime.now(timezone.utc).isoformat()
            cursor = db["brief_email_outbox"].find({
                "status": {"$in": ["pending", "failed"]},
                "attempts": {"$lt": _OUTBOX_MAX_ATTEMPTS},
                "next_attempt_at": {"$lte": now_iso},
            }).limit(20)
            jobs = await cursor.to_list(length=20)
            if jobs:
                print(f"[OutboxWorker] {len(jobs)} jobs por reintentar")
            for job in jobs:
                try:
                    await _retry_one_outbox_job(job)
                except Exception as e:
                    print(f"[OutboxWorker] Error en job {job.get('email')}: {e}")
                    await _mark_outbox(job.get("brief_id"), job.get("email"), "failed", error=str(e))
        except Exception as loop_err:
            print(f"[OutboxWorker] Error en loop: {loop_err}")
        await asyncio.sleep(60)
