"""
PalomaOS - Herramientas directas (sin MCP).
Implementa web_search, file_reader y google_trends como funciones Python nativas.
Mismo resultado, cero subprocesos, funciona en cualquier entorno.
"""
from config import DOCS_DIR

import asyncio
import json
import re
import uuid
from datetime import datetime, timezone

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None

try:
    from pytrends_modern import TrendReq, TrendsRSS
except ImportError:
    TrendReq = None
    TrendsRSS = None

from memory import add_memory

try:
    from evolution_client import evolution_client
    from whatsapp_handler import compliance_gate
    from whatsapp_storage import save_audit_entry, create_poll_record
except ImportError:
    evolution_client = None
    compliance_gate = None
    save_audit_entry = None
    create_poll_record = None

try:
    from sheets_client import read_module, search_actor
except ImportError:
    read_module = None
    search_actor = None

try:
    from news_feeds import search_news as _news_search_fn
except ImportError:
    _news_search_fn = None

try:
    from alerts import create_alert as _create_alert_fn
except ImportError:
    _create_alert_fn = None

# ---- Pre-compiled regex patterns ----
_NON_WORD_RE = re.compile(r'[^\w\s]')
_SPAM_PATTERN = re.compile(r'login|sign in|log in|fedex|ups\.com', re.IGNORECASE)


# ---- Tool Registry ----

TOOL_SCHEMAS: dict[str, dict] = {
    "web_search": {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": (
                "Busca en internet usando DuckDuckGo. Util para tendencias, "
                "noticias, verificacion de hechos y analisis de opinion publica."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "La consulta de busqueda",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Numero maximo de resultados (default: 5)",
                        "default": 5,
                    },
                },
                "required": ["query"],
            },
        },
    },
    "read_file": {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": (
                "Lee un documento de la campana. Proporciona la ruta relativa "
                "dentro de docs/ (ej: 'normativa_cne/ley_996.txt')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {
                        "type": "string",
                        "description": "Ruta relativa al archivo dentro de docs/",
                    },
                },
                "required": ["path"],
            },
        },
    },
    "list_documents": {
        "type": "function",
        "function": {
            "name": "list_documents",
            "description": "Lista todos los documentos disponibles en la carpeta de campana.",
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    "google_trends": {
        "type": "function",
        "function": {
            "name": "google_trends",
            "description": (
                "Consulta Google Trends para obtener el interes de busqueda de keywords "
                "a lo largo del tiempo. Devuelve datos cuantitativos (0-100) de popularidad. "
                "Util para comparar temas, medir interes ciudadano y detectar picos de busqueda."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "keywords": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Lista de keywords a comparar (maximo 5)",
                    },
                    "timeframe": {
                        "type": "string",
                        "description": "Periodo: 'today 1-m' (1 mes), 'today 3-m' (3 meses), 'today 12-m' (1 ano), 'today 5-y' (5 anos). Default: 'today 3-m'",
                        "default": "today 3-m",
                    },
                    "geo": {
                        "type": "string",
                        "description": "Codigo de pais ISO (ej: 'CO' para Colombia, '' para global). Default: 'CO'",
                        "default": "CO",
                    },
                },
                "required": ["keywords"],
            },
        },
    },
    "google_trends_related": {
        "type": "function",
        "function": {
            "name": "google_trends_related",
            "description": (
                "Obtiene consultas y temas relacionados a un keyword en Google Trends. "
                "Muestra que mas buscan las personas interesadas en ese tema. "
                "Util para descubrir oportunidades de contenido y entender la intencion de busqueda."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "keyword": {
                        "type": "string",
                        "description": "El keyword a investigar",
                    },
                    "geo": {
                        "type": "string",
                        "description": "Codigo de pais ISO (ej: 'CO' para Colombia). Default: 'CO'",
                        "default": "CO",
                    },
                },
                "required": ["keyword"],
            },
        },
    },
    "google_trending": {
        "type": "function",
        "function": {
            "name": "google_trending",
            "description": (
                "Obtiene las busquedas que son tendencia en Google ahora mismo para un pais. "
                "Respuesta rapida via RSS. Ideal para saber de que habla la gente hoy."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "geo": {
                        "type": "string",
                        "description": "Codigo de pais ISO (ej: 'CO' para Colombia). Default: 'CO'",
                        "default": "CO",
                    },
                },
            },
        },
    },
    "generate_chart": {
        "type": "function",
        "function": {
            "name": "generate_chart",
            "description": (
                "Genera una grafica interactiva a partir de datos estructurados. "
                "El agente proporciona tipo de grafica, etiquetas, y conjuntos de datos. "
                "La grafica se renderiza automaticamente en la interfaz del usuario."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "chart_type": {
                        "type": "string",
                        "enum": ["line", "bar", "pie", "doughnut", "radar", "polarArea"],
                        "description": "Tipo de grafica",
                    },
                    "title": {
                        "type": "string",
                        "description": "Titulo de la grafica",
                    },
                    "labels": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Etiquetas del eje X o categorias",
                    },
                    "datasets": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "label": {"type": "string"},
                                "data": {
                                    "type": "array",
                                    "items": {"type": "number"},
                                },
                            },
                            "required": ["label", "data"],
                        },
                        "description": "Conjuntos de datos a graficar",
                    },
                },
                "required": ["chart_type", "title", "labels", "datasets"],
            },
        },
    },
    "save_memory": {
        "type": "function",
        "function": {
            "name": "save_memory",
            "description": (
                "Guarda informacion importante en tu memoria persistente para recordarla "
                "en futuras conversaciones. Usa esto para hallazgos clave, decisiones, "
                "datos relevantes o alertas que no quieras olvidar."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "content": {
                        "type": "string",
                        "description": "El contenido a recordar. Se conciso y especifico.",
                    },
                    "category": {
                        "type": "string",
                        "enum": ["decision", "estrategia", "talking_point", "dato_clave", "alerta"],
                        "description": "Categoria de la memoria.",
                    },
                },
                "required": ["content", "category"],
            },
        },
    },
    "read_google_sheets": {
        "type": "function",
        "function": {
            "name": "read_google_sheets",
            "description": (
                "Lee datos de actores politicos desde las hojas de Google Sheets de la campana. "
                "Contiene informacion de senadores, representantes a la camara, diputados, "
                "concejales y ediles: nombre, departamento, partido, votos, redes sociales, contacto."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "module": {
                        "type": "string",
                        "enum": ["SENADO", "CAMARA", "DIPUTADOS", "CONCEJALES", "EDILES"],
                        "description": "Modulo/hoja a consultar",
                    },
                    "department": {
                        "type": "string",
                        "description": "Filtrar por departamento (ej: 'Antioquia', 'Bogota'). Opcional.",
                    },
                    "party": {
                        "type": "string",
                        "description": "Filtrar por partido politico. Opcional.",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Maximo de resultados a retornar (default: 20)",
                        "default": 20,
                    },
                },
                "required": ["module"],
            },
        },
    },
    "search_news": {
        "type": "function",
        "function": {
            "name": "search_news",
            "description": (
                "Busca noticias recientes de Colombia en medios principales (El Tiempo, Semana, "
                "RCN, Caracol, Google News). Util para monitorear temas de campana, verificar "
                "hechos y seguir la cobertura mediatica."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Terminos de busqueda (ej: 'reforma pensional', 'Paloma Valencia')",
                    },
                    "source": {
                        "type": "string",
                        "enum": ["all", "eltiempo", "semana", "rcn", "caracol"],
                        "description": "Fuente especifica o 'all' para buscar en todas. Default: 'all'",
                        "default": "all",
                    },
                    "days": {
                        "type": "integer",
                        "description": "Buscar en los ultimos N dias. Default: 7",
                        "default": 7,
                    },
                },
                "required": ["query"],
            },
        },
    },
    "analyze_actor": {
        "type": "function",
        "function": {
            "name": "analyze_actor",
            "description": (
                "Busca y analiza un actor politico por nombre en la base de datos de la campana. "
                "Retorna perfil completo: departamento, partido, votos, redes sociales, contacto, "
                "estado (electo/no electo/actual) y resena estrategica si existe."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "Nombre (o parte del nombre) del actor politico a buscar",
                    },
                },
                "required": ["name"],
            },
        },
    },
    "generate_report": {
        "type": "function",
        "function": {
            "name": "generate_report",
            "description": (
                "Genera un reporte descargable en formato Markdown. Usa esta herramienta "
                "para crear documentos estructurados como briefings, analisis, alertas o "
                "informes de cumplimiento que el usuario pueda descargar."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Titulo del reporte",
                    },
                    "content": {
                        "type": "string",
                        "description": "Contenido completo del reporte en formato Markdown",
                    },
                    "category": {
                        "type": "string",
                        "enum": ["briefing", "analysis", "alert", "compliance", "strategy"],
                        "description": "Categoria del reporte",
                    },
                },
                "required": ["title", "content", "category"],
            },
        },
    },
    "create_alert": {
        "type": "function",
        "function": {
            "name": "create_alert",
            "description": (
                "Crea una alerta/notificacion que aparece en el panel principal de la plataforma. "
                "Usa esta herramienta cuando encuentres informacion critica, cambios importantes, "
                "riesgos detectados o actualizaciones urgentes que el equipo debe conocer."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Titulo breve de la alerta (max 80 caracteres)",
                    },
                    "message": {
                        "type": "string",
                        "description": "Descripcion detallada de la alerta",
                    },
                    "severity": {
                        "type": "string",
                        "enum": ["info", "warning", "critical"],
                        "description": "Severidad: info (informativa), warning (atencion), critical (urgente)",
                    },
                    "category": {
                        "type": "string",
                        "enum": ["news", "compliance", "crisis", "strategy", "data", "general"],
                        "description": "Categoria de la alerta",
                    },
                },
                "required": ["title", "message", "severity"],
            },
        },
    },
    # ---- WhatsApp Tools ----
    "whatsapp_send_text": {
        "type": "function",
        "function": {
            "name": "whatsapp_send_text",
            "description": (
                "Envia un mensaje de texto por WhatsApp. El mensaje sera revisado "
                "por el Verificador Legal antes de enviarse."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "phone": {
                        "type": "string",
                        "description": "Numero de telefono con codigo de pais (ej: 573001234567)",
                    },
                    "message": {
                        "type": "string",
                        "description": "Texto del mensaje a enviar",
                    },
                    "instance_name": {
                        "type": "string",
                        "description": "Nombre de la instancia de WhatsApp (default: primera disponible)",
                    },
                },
                "required": ["phone", "message"],
            },
        },
    },
    "whatsapp_send_poll": {
        "type": "function",
        "function": {
            "name": "whatsapp_send_poll",
            "description": "Envia una encuesta nativa de WhatsApp a un contacto o grupo.",
            "parameters": {
                "type": "object",
                "properties": {
                    "recipient": {
                        "type": "string",
                        "description": "Numero de telefono o JID de grupo",
                    },
                    "question": {
                        "type": "string",
                        "description": "Pregunta de la encuesta (max 256 caracteres)",
                    },
                    "options": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Opciones de respuesta (2-12 opciones, max 100 chars cada una)",
                    },
                },
                "required": ["recipient", "question", "options"],
            },
        },
    },
    "whatsapp_check_number": {
        "type": "function",
        "function": {
            "name": "whatsapp_check_number",
            "description": "Verifica si un numero de telefono tiene WhatsApp activo.",
            "parameters": {
                "type": "object",
                "properties": {
                    "phone": {
                        "type": "string",
                        "description": "Numero con codigo de pais (ej: 573001234567)",
                    },
                },
                "required": ["phone"],
            },
        },
    },
    "whatsapp_group_info": {
        "type": "function",
        "function": {
            "name": "whatsapp_group_info",
            "description": "Obtiene informacion de un grupo de WhatsApp monitoreado (nombre, miembros, descripcion).",
            "parameters": {
                "type": "object",
                "properties": {
                    "group_jid": {
                        "type": "string",
                        "description": "JID del grupo de WhatsApp",
                    },
                },
                "required": ["group_jid"],
            },
        },
    },
    "whatsapp_compliance_check": {
        "type": "function",
        "function": {
            "name": "whatsapp_compliance_check",
            "description": (
                "Evalua un mensaje contra la normativa electoral colombiana (Ley 996) "
                "antes de enviarlo. Retorna APROBADO, REQUIERE_AJUSTES o RECHAZADO."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "message_text": {
                        "type": "string",
                        "description": "Texto del mensaje a evaluar",
                    },
                    "context": {
                        "type": "string",
                        "description": "Contexto del envio (canal_directo, chatbot, broadcast, encuesta)",
                    },
                },
                "required": ["message_text"],
            },
        },
    },
}

# Mapeo: nombre de "servidor" MCP -> herramientas que contiene
# Esto permite que los YAML de agentes sigan usando tools: [web_search, file_reader]
SERVER_TOOLS: dict[str, list[str]] = {
    "web_search": ["web_search"],
    "file_reader": ["read_file", "list_documents"],
    "google_trends": ["google_trends", "google_trends_related", "google_trending"],
    "visualization": ["generate_chart"],
    "memory": ["save_memory"],
    "google_sheets": ["read_google_sheets", "analyze_actor"],
    "news": ["search_news"],
    "reports": ["generate_report"],
    "alerts": ["create_alert"],
    "whatsapp": ["whatsapp_send_text", "whatsapp_send_poll", "whatsapp_check_number", "whatsapp_group_info"],
    "compliance": ["whatsapp_compliance_check"],
}


def get_tools_schema(tool_server_names: list[str]) -> list[dict]:
    """Retorna schemas OpenAI function-calling para los servers solicitados."""
    schemas = []
    for server_name in tool_server_names:
        tool_names = SERVER_TOOLS.get(server_name, [])
        for name in tool_names:
            if name in TOOL_SCHEMAS:
                schemas.append(TOOL_SCHEMAS[name])
    return schemas


# ---- Implementaciones ----

async def _web_search(arguments: dict) -> str:
    """Busqueda web via DuckDuckGo (paquete ddgs)."""
    query = arguments.get("query", "")
    max_results = arguments.get("max_results", 5)
    if not query:
        return "Error: se requiere una consulta de busqueda."
    if DDGS is None:
        return "Error: paquete 'ddgs' no instalado. Ejecuta: pip install ddgs"

    try:
        results = []
        with DDGS() as ddgs:
            results = list(ddgs.text(query, max_results=max_results))

        # Si no hay resultados, reintentar sin acentos/caracteres especiales
        if not results:
            clean_query = _NON_WORD_RE.sub('', query)
            if clean_query != query:
                with DDGS() as ddgs:
                    results = list(ddgs.text(clean_query, max_results=max_results))

        if not results:
            return f"No se encontraron resultados para: '{query}'"

        # Filtrar resultados irrelevantes (spam, login pages, etc.)
        filtered = []
        for r in results:
            title_lower = (r.get("title", "") + r.get("body", "")).lower()
            if not _SPAM_PATTERN.search(title_lower):
                filtered.append(r)
        results = filtered if filtered else results[:max_results]

        formatted = []
        for r in results:
            title = r.get("title", "Sin titulo")
            body = r.get("body", "")
            href = r.get("href", "")
            formatted.append(f"**{title}**\n{body}\nURL: {href}\n")
        return "\n---\n".join(formatted) if formatted else f"No se encontraron resultados relevantes para: '{query}'"
    except Exception as e:
        return f"Error en busqueda web: {str(e)}"


def _read_file(arguments: dict) -> str:
    """Lee un documento de campana desde docs/."""
    rel_path = arguments.get("path", "")
    if not rel_path:
        return "Error: se requiere una ruta de archivo."
    file_path = DOCS_DIR / rel_path
    # Path traversal protection
    if not file_path.resolve().is_relative_to(DOCS_DIR.resolve()):
        return "Error: ruta fuera del directorio permitido."
    if not file_path.exists():
        return f"Error: archivo no encontrado: {rel_path}"
    content = file_path.read_text(encoding="utf-8", errors="replace")
    if len(content) > 20_000:
        content = content[:20_000] + "\n\n[...truncado a 20,000 caracteres...]"
    return content


def _list_documents() -> str:
    """Lista todos los documentos disponibles."""
    if not DOCS_DIR.exists():
        return "No hay documentos disponibles."
    files = []
    for p in sorted(DOCS_DIR.rglob("*")):
        if p.is_file():
            files.append(str(p.relative_to(DOCS_DIR)))
    return "\n".join(files) if files else "No hay documentos disponibles."


# ---- Helpers Google Trends ----

_GEO_NAMES = {
    "CO": "Colombia", "MX": "México", "AR": "Argentina",
    "ES": "España", "CL": "Chile", "PE": "Perú",
    "EC": "Ecuador", "VE": "Venezuela", "US": "Estados Unidos",
    "": "Global",
}


def _build_pytrends():
    """Crea instancia TrendReq con configuracion robusta anti-bloqueo."""
    if TrendReq is None:
        raise ImportError("pytrends-modern no instalado")
    return TrendReq(
        hl="es-CO",
        tz=300,
        retries=5,
        backoff_factor=2,
        timeout=(10, 30),
    )


def _sync_web_search(query: str, max_results: int = 8) -> list[dict]:
    """Busqueda web sincrona via DuckDuckGo (para fallbacks internos)."""
    if DDGS is None:
        return []
    try:
        with DDGS() as ddgs:
            return list(ddgs.text(query, max_results=max_results))
    except Exception:
        return []


async def _trends_fallback_search(keywords: list[str], geo: str, error_detail: str) -> str:
    """Fallback: busca info de tendencias via DuckDuckGo cuando Google Trends API falla."""
    geo_name = _GEO_NAMES.get(geo, geo or "Global")
    query = f"tendencias busqueda Google {' vs '.join(keywords)} {geo_name}"
    loop = asyncio.get_event_loop()
    results = await loop.run_in_executor(None, _sync_web_search, query)

    if not results:
        return (
            f"Google Trends no disponible temporalmente ({error_detail}). "
            f"No se encontraron resultados alternativos para: {', '.join(keywords)}. "
            "Intenta de nuevo en 1-2 minutos."
        )

    lines = [f"## Tendencias de busqueda: {', '.join(keywords)}"]
    lines.append(f"Region: {geo_name}")
    lines.append("*Datos via busqueda web (Google Trends API no disponible temporalmente)*\n")
    for r in results:
        title = r.get("title", "Sin titulo")
        body = r.get("body", "")
        href = r.get("href", "")
        lines.append(f"**{title}**\n{body}\nFuente: {href}\n")
    return "\n".join(lines)


async def _related_fallback_search(keyword: str, geo: str, error_detail: str) -> str:
    """Fallback: busca consultas relacionadas via DuckDuckGo."""
    geo_name = _GEO_NAMES.get(geo, geo or "Global")
    query = f"busquedas relacionadas \"{keyword}\" {geo_name} tendencias Google"
    loop = asyncio.get_event_loop()
    results = await loop.run_in_executor(None, _sync_web_search, query)

    if not results:
        return (
            f"Google Trends Related no disponible temporalmente ({error_detail}). "
            f"No se encontraron resultados alternativos para: '{keyword}'. "
            "Intenta de nuevo en 1-2 minutos."
        )

    lines = [f"## Busquedas relacionadas con: {keyword}"]
    lines.append(f"Region: {geo_name}")
    lines.append("*Datos via busqueda web (Google Trends API no disponible temporalmente)*\n")
    for r in results:
        title = r.get("title", "Sin titulo")
        body = r.get("body", "")
        href = r.get("href", "")
        lines.append(f"**{title}**\n{body}\nFuente: {href}\n")
    return "\n".join(lines)


# ---- Google Trends (pytrends-modern con fallback web) ----

async def _google_trends(arguments: dict) -> str:
    """Interes de busqueda por keywords a lo largo del tiempo."""
    keywords = arguments.get("keywords", [])
    if not keywords:
        return "Error: se requiere al menos un keyword."
    keywords = keywords[:5]  # Google Trends max 5
    timeframe = arguments.get("timeframe", "today 3-m")
    geo = arguments.get("geo", "CO")

    pytrends_error = None
    try:
        loop = asyncio.get_event_loop()
        pytrends = _build_pytrends()
        await loop.run_in_executor(None, lambda: pytrends.build_payload(keywords, timeframe=timeframe, geo=geo))
        df = await loop.run_in_executor(None, pytrends.interest_over_time)

        if df.empty:
            raise ValueError(f"sin datos para: {', '.join(keywords)}")

        # Formatear DataFrame a texto legible
        lines = [f"## Google Trends: {', '.join(keywords)}"]
        lines.append(f"Periodo: {timeframe} | Region: {geo or 'Global'}")
        lines.append(f"Escala: 0-100 (100 = maximo interes relativo)\n")

        # Resumen: promedio y maximo por keyword
        for kw in keywords:
            if kw in df.columns:
                avg = df[kw].mean()
                max_val = df[kw].max()
                max_date = df[kw].idxmax()
                lines.append(f"**{kw}**: promedio={avg:.0f}, maximo={max_val} ({max_date.strftime('%Y-%m-%d')})")

        # Ultimos 10 registros como tabla
        lines.append("\n### Datos recientes:")
        recent = df[keywords].tail(10)
        header = "Fecha | " + " | ".join(keywords)
        lines.append(header)
        lines.append("|".join(["---"] * (len(keywords) + 1)))
        for date, row in recent.iterrows():
            vals = " | ".join(str(int(row[kw])) for kw in keywords if kw in row)
            lines.append(f"{date.strftime('%Y-%m-%d')} | {vals}")

        # Generate Chart.js line chart
        chart_colors = ["#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444"]
        chart_labels = [d.strftime("%Y-%m-%d") for d in df.index]
        chart_datasets = []
        for i, kw in enumerate(keywords):
            if kw in df.columns:
                color = chart_colors[i % len(chart_colors)]
                chart_datasets.append({
                    "label": kw,
                    "data": [int(v) for v in df[kw].values],
                    "borderColor": color,
                    "backgroundColor": color + "1A",
                    "fill": True,
                    "tension": 0.3,
                    "pointRadius": 2,
                })
        chart_config = {
            "type": "line",
            "data": {"labels": chart_labels, "datasets": chart_datasets},
            "options": {
                "plugins": {
                    "title": {"display": True, "text": f"Google Trends: {', '.join(keywords)}"},
                    "legend": {"position": "top"},
                },
                "scales": {
                    "y": {"beginAtZero": True, "max": 100,
                           "title": {"display": True, "text": "Interes (0-100)"}},
                },
            },
        }
        lines.append(f"\n```chart-json\n{json.dumps(chart_config)}\n```")

        return "\n".join(lines)
    except ImportError:
        pytrends_error = "pytrends-modern no instalado"
    except Exception as e:
        pytrends_error = str(e)

    # Fallback: busqueda web cuando Google Trends API no responde
    return await _trends_fallback_search(keywords, geo, pytrends_error)


async def _google_trends_related(arguments: dict) -> str:
    """Consultas y temas relacionados a un keyword."""
    keyword = arguments.get("keyword", "")
    if not keyword:
        return "Error: se requiere un keyword."
    geo = arguments.get("geo", "CO")

    loop = asyncio.get_running_loop()

    async def _try_request(func, retries=2, delay=3):
        """Retry wrapper for Google Trends API calls with rate limit handling."""
        for attempt in range(retries + 1):
            try:
                return await loop.run_in_executor(None, func)
            except Exception as e:
                if "429" in str(e) and attempt < retries:
                    await asyncio.sleep(delay * (attempt + 1))
                    continue
                raise

    pytrends_error = None
    try:
        pytrends = _build_pytrends()
        await loop.run_in_executor(None, lambda: pytrends.build_payload([keyword], timeframe="today 3-m", geo=geo))

        lines = [f"## Busquedas relacionadas con: {keyword}"]
        lines.append(f"Region: {geo or 'Global'}\n")

        # Consultas relacionadas (with retry)
        related = None
        try:
            related = await _try_request(pytrends.related_queries)
            if keyword in related and related[keyword]:
                top_q = related[keyword].get("top")
                rising_q = related[keyword].get("rising")

                if top_q is not None and not top_q.empty:
                    lines.append("### Consultas principales:")
                    for _, row in top_q.head(15).iterrows():
                        lines.append(f"- {row['query']} (valor: {row['value']})")

                if rising_q is not None and not rising_q.empty:
                    lines.append("\n### Consultas en ascenso:")
                    for _, row in rising_q.head(15).iterrows():
                        lines.append(f"- {row['query']} (valor: {row['value']})")
        except Exception:
            lines.append("(Consultas relacionadas temporalmente no disponibles. Google limita estas consultas cuando se hacen muchas seguidas. Espera 1-2 minutos e intenta de nuevo.)")

        await asyncio.sleep(2)  # Pause between API calls to avoid rate limits

        # Temas relacionados (with retry)
        try:
            topics = await _try_request(pytrends.related_topics)
            if keyword in topics and topics[keyword]:
                top_t = topics[keyword].get("top")
                rising_t = topics[keyword].get("rising")

                if top_t is not None and not top_t.empty:
                    lines.append("\n### Temas principales:")
                    for _, row in top_t.head(10).iterrows():
                        title = row.get("topic_title", row.get("title", ""))
                        topic_type = row.get("topic_type", "")
                        val = row.get("value", "")
                        lines.append(f"- {title} ({topic_type}) - valor: {val}")

                if rising_t is not None and not rising_t.empty:
                    lines.append("\n### Temas en ascenso:")
                    for _, row in rising_t.head(10).iterrows():
                        title = row.get("topic_title", row.get("title", ""))
                        topic_type = row.get("topic_type", "")
                        val = row.get("value", "")
                        lines.append(f"- {title} ({topic_type}) - valor: {val}")
        except Exception:
            lines.append("(Temas relacionados temporalmente no disponibles. Espera 1-2 minutos e intenta de nuevo.)")

        if len(lines) <= 2:
            raise ValueError(f"sin datos relacionados para '{keyword}'")

        # Generate bar chart for top queries if data available
        try:
            chart_labels = []
            chart_values = []
            if related is not None and keyword in related and related[keyword]:
                top_q = related[keyword].get("top")
                if top_q is not None and not top_q.empty:
                    for _, row in top_q.head(10).iterrows():
                        chart_labels.append(str(row["query"]))
                        chart_values.append(int(row["value"]))
            if chart_labels:
                chart_config = {
                    "type": "bar",
                    "data": {
                        "labels": chart_labels,
                        "datasets": [{
                            "label": f"Relevancia para '{keyword}'",
                            "data": chart_values,
                            "backgroundColor": "#38BDF81A",
                            "borderColor": "#38BDF8",
                            "borderWidth": 1,
                        }],
                    },
                    "options": {
                        "indexAxis": "y",
                        "plugins": {
                            "title": {"display": True, "text": f"Consultas relacionadas: {keyword}"},
                        },
                        "scales": {
                            "x": {"beginAtZero": True,
                                   "title": {"display": True, "text": "Relevancia"}},
                        },
                    },
                }
                lines.append(f"\n```chart-json\n{json.dumps(chart_config)}\n```")
        except Exception:
            pass  # Chart generation is optional, don't break the response

        return "\n".join(lines)
    except ImportError:
        pytrends_error = "pytrends-modern no instalado"
    except Exception as e:
        pytrends_error = str(e)

    # Fallback: busqueda web cuando Google Trends API no responde
    return await _related_fallback_search(keyword, geo, pytrends_error)


async def _google_trending(arguments: dict) -> str:
    """Busquedas trending ahora mismo via RSS (rapido, sin rate limits)."""
    geo = arguments.get("geo", "CO")

    try:
        if TrendsRSS is None:
            raise ImportError("pytrends-modern no instalado")
        loop = asyncio.get_event_loop()
        rss = TrendsRSS()
        trends = await loop.run_in_executor(None, lambda: rss.get_trends(geo=geo))

        if not trends:
            raise ValueError("sin tendencias")

        lines = [f"## Tendencias de busqueda en Google ahora ({geo}):\n"]
        for i, trend in enumerate(trends[:20], 1):
            if isinstance(trend, dict):
                title = trend.get("title", trend.get("query", str(trend)))
                traffic = trend.get("traffic", trend.get("formattedTraffic", ""))
                lines.append(f"{i}. **{title}**" + (f" ({traffic})" if traffic else ""))
            else:
                lines.append(f"{i}. **{trend}**")

        return "\n".join(lines)
    except Exception as e:
        # Fallback: busqueda web
        geo_name = _GEO_NAMES.get(geo, geo or "Global")
        query = f"tendencias Google hoy {geo_name} trending"
        loop = asyncio.get_event_loop()
        results = await loop.run_in_executor(None, _sync_web_search, query)

        if not results:
            return (
                f"Google Trending no disponible ({e}). "
                f"No se encontraron tendencias alternativas para {geo}. "
                "Intenta de nuevo en 1-2 minutos."
            )

        lines = [f"## Tendencias de busqueda ({geo}):"]
        lines.append("*Datos via busqueda web (Google Trending RSS no disponible temporalmente)*\n")
        for i, r in enumerate(results[:15], 1):
            title = r.get("title", "Sin titulo")
            body = r.get("body", "")
            lines.append(f"{i}. **{title}** - {body}")
        return "\n".join(lines)


def _generate_chart(arguments: dict) -> str:
    """Genera una grafica interactiva a partir de datos estructurados del agente."""
    chart_type = arguments.get("chart_type", "bar")
    title = arguments.get("title", "Grafica")
    labels = arguments.get("labels", [])
    datasets = arguments.get("datasets", [])

    if not labels or not datasets:
        return "Error: se requieren labels y datasets para generar la grafica."

    chart_colors = ["#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EF4444",
                    "#38BDF8", "#F43F5E", "#A855F7", "#14B8A6", "#FB923C"]

    chart_datasets = []
    for i, ds in enumerate(datasets):
        color = chart_colors[i % len(chart_colors)]
        dataset = {
            "label": ds.get("label", f"Serie {i+1}"),
            "data": ds.get("data", []),
        }
        if chart_type in ("line",):
            dataset["borderColor"] = color
            dataset["backgroundColor"] = color + "1A"
            dataset["fill"] = True
            dataset["tension"] = 0.3
            dataset["pointRadius"] = 3
        elif chart_type in ("bar",):
            dataset["backgroundColor"] = color + "33"
            dataset["borderColor"] = color
            dataset["borderWidth"] = 1
        elif chart_type in ("pie", "doughnut", "polarArea"):
            # Each slice gets a different color
            dataset["backgroundColor"] = [chart_colors[j % len(chart_colors)] + "99" for j in range(len(ds.get("data", [])))]
            dataset["borderColor"] = [chart_colors[j % len(chart_colors)] for j in range(len(ds.get("data", [])))]
            dataset["borderWidth"] = 1
        elif chart_type in ("radar",):
            dataset["borderColor"] = color
            dataset["backgroundColor"] = color + "1A"
            dataset["pointBackgroundColor"] = color
        chart_datasets.append(dataset)

    chart_config = {
        "type": chart_type,
        "data": {"labels": labels, "datasets": chart_datasets},
        "options": {
            "plugins": {
                "title": {"display": True, "text": title},
                "legend": {"position": "top"},
            },
        },
    }

    # Add axis config for non-radial charts
    if chart_type in ("line", "bar"):
        chart_config["options"]["scales"] = {
            "y": {"beginAtZero": True},
        }

    return f"```chart-json\n{json.dumps(chart_config)}\n```"


async def _save_memory(arguments: dict, agent_id: str) -> str:
    """Guarda un recuerdo persistente para el agente."""
    if not agent_id:
        return "Error: no se pudo identificar el agente."
    content = arguments.get("content", "").strip()
    category = arguments.get("category", "general")
    if not content:
        return "Error: se requiere contenido para guardar."
    await add_memory(agent_id, content, category)
    return f"Memoria guardada exitosamente: [{category}] {content}"


# ---- Google Sheets ----

def _read_google_sheets(arguments: dict) -> str:
    """Lee datos de actores politicos desde Google Sheets."""
    if read_module is None:
        return "Error: dependencias de Google Sheets no disponibles. Instala: pip install google-api-python-client google-auth"

    module = arguments.get("module", "")
    department = arguments.get("department", "")
    party = arguments.get("party", "")
    limit = arguments.get("limit", 20)

    try:
        return read_module(module, department=department, party=party, limit=limit)
    except Exception as e:
        return f"Error al leer Google Sheets: {e}"


# ---- News ----

def _search_news(arguments: dict) -> str:
    """Busca noticias en medios colombianos via RSS."""
    if _news_search_fn is None:
        return "Error: dependencia 'feedparser' no disponible. Instala: pip install feedparser"

    query = arguments.get("query", "")
    source = arguments.get("source", "all")
    days = arguments.get("days", 7)

    try:
        return _news_search_fn(query, source=source, days=days)
    except Exception as e:
        return f"Error al buscar noticias: {e}"


# ---- Analyze Actor ----

def _analyze_actor(arguments: dict) -> str:
    """Busca y analiza un actor politico en la base de datos."""
    if search_actor is None:
        return "Error: dependencias de Google Sheets no disponibles"

    name = arguments.get("name", "")
    if not name:
        return "Error: se requiere el nombre del actor a analizar."

    try:
        return search_actor(name)
    except Exception as e:
        return f"Error al analizar actor: {e}"


# ---- Generate Report ----

_REPORTS_DIR = DOCS_DIR.parent / "reports"


def _generate_report(arguments: dict) -> str:
    """Genera un reporte descargable en Markdown."""
    title = arguments.get("title", "Reporte")
    content = arguments.get("content", "")
    category = arguments.get("category", "analysis")

    if not content:
        return "Error: se requiere contenido para el reporte."

    _REPORTS_DIR.mkdir(exist_ok=True)

    # Generate safe filename
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    safe_title = _NON_WORD_RE.sub("", title)[:40].strip().replace(" ", "_").lower()
    filename = f"{category}_{safe_title}_{ts}.md"

    # Build report with header
    report = f"# {title}\n\n"
    report += f"**Categoria:** {category}  \n"
    report += f"**Fecha:** {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}  \n"
    report += f"**Generado por:** PalomaOS\n\n---\n\n"
    report += content

    filepath = _REPORTS_DIR / filename
    filepath.write_text(report, encoding="utf-8")

    return f"Reporte generado exitosamente.\n\n[REPORT:{filename}]\n\nTitulo: {title}\nArchivo: {filename}\nEl usuario puede descargarlo desde la interfaz."


# ---- Create Alert ----

async def _create_alert(arguments: dict, agent_id: str) -> str:
    """Crea una alerta/notificacion en la plataforma."""
    if _create_alert_fn is None:
        return "Error: modulo de alertas no disponible"

    title = arguments.get("title", "").strip()
    message = arguments.get("message", "").strip()
    severity = arguments.get("severity", "info")
    category = arguments.get("category", "general")

    if not title or not message:
        return "Error: se requiere titulo y mensaje para la alerta."

    # Get agent name from orchestrator context
    agent_name = agent_id.replace("_", " ").title()

    alert = await _create_alert_fn(
        agent_id=agent_id,
        agent_name=agent_name,
        title=title[:80],
        message=message,
        severity=severity,
        category=category,
    )
    return f"Alerta creada exitosamente.\nID: {alert['id']}\nSeveridad: {severity}\nTitulo: {title}\nLa alerta aparecera en el panel de notificaciones de la plataforma."


# ---- WhatsApp Tool Implementations ----

async def _whatsapp_send_text(arguments: dict) -> str:
    """Envia un mensaje de texto por WhatsApp via Evolution API."""
    if not evolution_client:
        return "Error: Evolution API client no disponible."
    phone = arguments.get("phone", "").strip()
    message = arguments.get("message", "").strip()
    instance_name = arguments.get("instance_name", "")

    if not phone or not message:
        return "Error: se requiere phone y message."

    # Compliance check
    if compliance_gate:
        comp = await compliance_gate(message, "agent_tool")
        if comp.get("verdict") == "RECHAZADO":
            return (
                f"MENSAJE BLOQUEADO por compliance legal.\n"
                f"Veredicto: {comp.get('verdict')}\nRazon: {comp.get('reason')}\n"
                f"Sugerencias: {comp.get('suggestions')}"
            )

    if not instance_name:
        try:
            instances = await evolution_client.fetch_instances()
            if instances:
                instance_name = instances[0].get("instance", {}).get("instanceName", "")
        except Exception:
            return "Error: no hay instancias de WhatsApp conectadas."

    if not instance_name:
        return "Error: no hay instancias de WhatsApp disponibles."

    try:
        await evolution_client.send_text(instance_name, phone, message)
        if save_audit_entry:
            await save_audit_entry(
                user_id="agent", instance=instance_name, recipient=phone,
                message_type="text", message_content=message,
                compliance_verdict="APROBADO", compliance_reason="",
                feature="agent_tool",
            )
        return f"Mensaje enviado exitosamente a {phone}."
    except Exception as e:
        return f"Error enviando mensaje: {str(e)}"


async def _whatsapp_send_poll(arguments: dict) -> str:
    """Envia una encuesta nativa de WhatsApp."""
    if not evolution_client:
        return "Error: Evolution API client no disponible."
    recipient = arguments.get("recipient", "").strip()
    question = arguments.get("question", "").strip()
    options = arguments.get("options", [])

    if not recipient or not question or len(options) < 2:
        return "Error: se requiere recipient, question y al menos 2 options."
    if len(options) > 12:
        return "Error: WhatsApp permite maximo 12 opciones."

    try:
        instances = await evolution_client.fetch_instances()
        if not instances:
            return "Error: no hay instancias de WhatsApp conectadas."
        instance_name = instances[0].get("instance", {}).get("instanceName", "")
        result = await evolution_client.send_poll(instance_name, recipient, question, options)
        poll_id = result.get("key", {}).get("id", str(uuid.uuid4())[:8])
        if create_poll_record:
            await create_poll_record(poll_id, question, options, [recipient], "agent")
        return f"Encuesta enviada exitosamente a {recipient}. ID: {poll_id}"
    except Exception as e:
        return f"Error enviando encuesta: {str(e)}"


async def _whatsapp_check_number(arguments: dict) -> str:
    """Verifica si un numero tiene WhatsApp."""
    if not evolution_client:
        return "Error: Evolution API client no disponible."
    phone = arguments.get("phone", "").strip()
    if not phone:
        return "Error: se requiere un numero de telefono."

    try:
        instances = await evolution_client.fetch_instances()
        if not instances:
            return "Error: no hay instancias de WhatsApp conectadas."
        instance_name = instances[0].get("instance", {}).get("instanceName", "")
        result = await evolution_client.check_number(instance_name, phone)
        if isinstance(result, list) and result:
            exists = result[0].get("exists", False)
            jid = result[0].get("jid", "")
            return f"Numero {phone}: {'tiene WhatsApp' if exists else 'NO tiene WhatsApp'}. JID: {jid}"
        return f"No se pudo verificar el numero {phone}."
    except Exception as e:
        return f"Error verificando numero: {str(e)}"


async def _whatsapp_group_info(arguments: dict) -> str:
    """Obtiene informacion de un grupo de WhatsApp."""
    if not evolution_client:
        return "Error: Evolution API client no disponible."
    group_jid = arguments.get("group_jid", "").strip()
    if not group_jid:
        return "Error: se requiere group_jid."

    try:
        instances = await evolution_client.fetch_instances()
        if not instances:
            return "Error: no hay instancias de WhatsApp conectadas."
        instance_name = instances[0].get("instance", {}).get("instanceName", "")
        info = await evolution_client.get_group_info(instance_name, group_jid)
        name = info.get("subject", info.get("name", "Desconocido"))
        desc = info.get("desc", info.get("description", "Sin descripcion"))
        size = info.get("size", info.get("participants", []))
        if isinstance(size, list):
            size = len(size)
        return f"Grupo: {name}\nMiembros: {size}\nDescripcion: {desc}\nJID: {group_jid}"
    except Exception as e:
        return f"Error obteniendo info del grupo: {str(e)}"


async def _whatsapp_compliance_check(arguments: dict) -> str:
    """Evalua un mensaje contra normativa electoral colombiana."""
    if not compliance_gate:
        return "Error: modulo de compliance no disponible."
    message_text = arguments.get("message_text", "").strip()
    context = arguments.get("context", "general")
    if not message_text:
        return "Error: se requiere message_text."

    result = await compliance_gate(message_text, context)
    return (
        f"Veredicto: {result.get('verdict', 'DESCONOCIDO')}\n"
        f"Razon: {result.get('reason', '')}\n"
        f"Sugerencias: {result.get('suggestions', '')}"
    )


# ---- Tool dispatch table ----

_TOOL_DISPATCH = {
    "web_search": _web_search,
    "read_file": _read_file,
    "list_documents": _list_documents,
    "google_trends": _google_trends,
    "google_trends_related": _google_trends_related,
    "google_trending": _google_trending,
    "generate_chart": _generate_chart,
    "save_memory": _save_memory,
    "read_google_sheets": _read_google_sheets,
    "search_news": _search_news,
    "analyze_actor": _analyze_actor,
    "generate_report": _generate_report,
    "create_alert": _create_alert,
    "whatsapp_send_text": _whatsapp_send_text,
    "whatsapp_send_poll": _whatsapp_send_poll,
    "whatsapp_check_number": _whatsapp_check_number,
    "whatsapp_group_info": _whatsapp_group_info,
    "whatsapp_compliance_check": _whatsapp_compliance_check,
}

_AGENT_ID_TOOLS = {"save_memory", "create_alert"}
_NO_ARGS_TOOLS = {"list_documents"}


async def call_tool(name: str, arguments: dict, *, agent_id: str = "") -> str:
    """Ejecuta una herramienta y retorna el resultado como texto."""
    handler = _TOOL_DISPATCH.get(name)
    if not handler:
        return f"Error: herramienta '{name}' no encontrada."
    if name in _AGENT_ID_TOOLS:
        result = handler(arguments, agent_id)
    elif name in _NO_ARGS_TOOLS:
        result = handler()
    else:
        result = handler(arguments)
    return await result if asyncio.iscoroutine(result) else result
