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

try:
    from serpapi import GoogleSearch as SerpApiSearch
except ImportError:
    SerpApiSearch = None

from config import SERPAPI_KEY

from core.memory import add_memory
from core.astrology_tools import (
    calculate_natal_chart as _astro_natal,
    calculate_transits as _astro_transits,
    calculate_synastry as _astro_synastry,
    calculate_horary as _astro_horary,
    get_daily_positions as _astro_daily,
)

try:
    from features.news_feeds import search_news as _news_search_fn
except ImportError:
    _news_search_fn = None

try:
    from clients.sheets_client import (
        read_module as _sheets_read_module,
        search_actor as _sheets_search_actor,
        get_module_stats as _sheets_get_module_stats,
    )
except ImportError:
    _sheets_read_module = None
    _sheets_search_actor = None
    _sheets_get_module_stats = None

try:
    from features.alerts import (
        create_alert as _alerts_create_fn,
        get_alerts as _alerts_get_fn,
    )
except ImportError:
    _alerts_create_fn = None
    _alerts_get_fn = None

try:
    from clients.evolution_client import evolution_client
    from handlers.whatsapp_handler import compliance_gate
    from storage.whatsapp_storage import save_audit_entry, create_poll_record
except ImportError:
    evolution_client = None
    compliance_gate = None
    save_audit_entry = None
    create_poll_record = None

try:
    from config import (
        YOUTUBE_API_KEY, YOUTUBE_CHANNEL_ID,
        GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN,
        YOUTUBE_CHANNEL_TOKENS,
        META_APP_ID, FACEBOOK_PAGE_ID, FACEBOOK_PAGE_ACCESS_TOKEN,
        INSTAGRAM_BUSINESS_ACCOUNT_ID,
    )
except ImportError:
    YOUTUBE_API_KEY = ""
    YOUTUBE_CHANNEL_ID = ""
    GOOGLE_CLIENT_ID = ""
    GOOGLE_CLIENT_SECRET = ""
    YOUTUBE_REFRESH_TOKEN = ""
    YOUTUBE_CHANNEL_TOKENS = {}
    META_APP_ID = ""
    FACEBOOK_PAGE_ID = ""
    FACEBOOK_PAGE_ACCESS_TOKEN = ""
    INSTAGRAM_BUSINESS_ACCOUNT_ID = ""

try:
    from handlers.legal_handler import (
        search_legal_sources as lh_search_legal,
        get_recent_legal_alerts_text as lh_get_alerts,
        get_legal_risk_summary_text as lh_risk_summary,
        draft_legal_communication_text as lh_draft_comm,
        get_case_status_text as lh_case_status,
    )
except ImportError:
    lh_search_legal = None
    lh_get_alerts = None
    lh_risk_summary = None
    lh_draft_comm = None
    lh_case_status = None

try:
    from storage.strategy_storage import (
        get_strategy_directives as ss_get_directives,
        publish_strategy as ss_publish_strategy,
        get_latest_strategy as ss_get_latest,
    )
except ImportError:
    ss_get_directives = None
    ss_publish_strategy = None
    ss_get_latest = None

try:
    from storage.content_storage import (
        create_draft as cs_create_draft,
        get_content_calendar as cs_get_calendar,
        get_content_stats as cs_get_stats,
    )
except ImportError:
    cs_create_draft = None
    cs_get_calendar = None
    cs_get_stats = None

try:
    from storage.crisis_storage import (
        get_crisis_history_text as cr_get_history,
        save_crisis as cr_save_crisis,
    )
except ImportError:
    cr_get_history = None
    cr_save_crisis = None

try:
    from storage.video_storage import (
        create_video_brief as vs_create_brief,
        get_video_briefs as vs_get_briefs,
        save_weekly_plan as vs_save_plan,
        get_weekly_plan as vs_get_plan,
        get_trending_hooks as vs_get_hooks,
    )
except ImportError:
    vs_create_brief = None
    vs_get_briefs = None
    vs_save_plan = None
    vs_get_plan = None
    vs_get_hooks = None

try:
    from clients.calendar_client import (
        create_event as cal_create_event,
        get_upcoming_events as cal_upcoming,
        get_daily_agenda as cal_daily_agenda,
        check_conflicts as cal_check_conflicts,
        get_electoral_calendar as cal_electoral,
    )
except ImportError:
    cal_create_event = None
    cal_upcoming = None
    cal_daily_agenda = None
    cal_check_conflicts = None
    cal_electoral = None

try:
    from handlers.social_media_handler import (
        collect_social_mentions, analyze_batch_sentiment,
        analyze_sentiment as sm_analyze_sentiment,
        queue_response, PLATFORM_SITES,
    )
    from storage.social_media_storage import (
        get_comments as sm_get_comments,
        get_pending_responses as sm_get_pending,
        get_sentiment_history,
        get_comments_stats_async as sm_get_stats_async,
        get_stats_by_candidate_async as sm_get_by_candidate_async,
    )
except ImportError:
    collect_social_mentions = None
    analyze_batch_sentiment = None
    sm_analyze_sentiment = None
    queue_response = None
    PLATFORM_SITES = {}
    sm_get_comments = None
    sm_get_pending = None
    sm_get_stats_async = None
    sm_get_by_candidate_async = None
    get_sentiment_history = None

try:
    from clients.secop_client import (
        search_contracts as secop_search, get_contract_detail as secop_detail,
        get_contractor_history as secop_history, get_recent_contracts as secop_recent,
        search_datos_gov as secop_datos_gov,
    )
    from storage.fiscal_storage import (
        save_fiscal_alert, get_fiscal_alerts as fs_get_alerts,
        get_fiscal_stats as fs_get_stats, get_contracts as fs_get_contracts,
        save_contractor_profile, get_contractor_profile, save_report,
    )
except ImportError:
    secop_search = None
    secop_detail = None
    secop_history = None
    secop_recent = None
    secop_datos_gov = None
    save_fiscal_alert = None
    fs_get_alerts = None
    fs_get_stats = None
    fs_get_contracts = None
    save_contractor_profile = None
    get_contractor_profile = None
    save_report = None

try:
    from clients.dian_client import (
        validate_nit as dian_validate_nit_fn,
        consult_cufe as dian_consult_cufe_fn,
        consult_rut as dian_consult_rut_fn,
        check_sanctions as dian_check_sanctions_fn,
    )
    from clients.ubl_parser import (
        parse_ubl_invoice as dian_parse_ubl_fn,
        validate_ubl_basic as dian_validate_ubl_fn,
    )
except ImportError:
    dian_validate_nit_fn = None
    dian_consult_cufe_fn = None
    dian_consult_rut_fn = None
    dian_check_sanctions_fn = None
    dian_parse_ubl_fn = None
    dian_validate_ubl_fn = None

# Pre-compiled regex patterns
_NON_WORD_RE = re.compile(r'[^\w\s]')
_SPAM_PATTERN = re.compile(r'login|sign in|log in|fedex|ups\.com', re.IGNORECASE)


# ---- Source Scoring: confiabilidad de fuentes ----

_INSTITUTIONAL_DOMAINS = {
    "dane.gov.co", "dnp.gov.co", "registraduria.gov.co", "cnecolombia.gov.co",
    "funcionpublica.gov.co", "contraloria.gov.co", "procuraduria.gov.co",
    "senado.gov.co", "camara.gov.co", "corteconstitucional.gov.co",
    "banrep.gov.co", "minhacienda.gov.co", "secop.gov.co",
    "mineducacion.gov.co", "minsalud.gov.co", "mindefensa.gov.co",
}

_TIER1_DOMAINS = {
    "eltiempo.com", "elespectador.com", "semana.com", "lasillavacia.com",
    "colombiacheck.com", "caracol.com.co", "rcnradio.com", "bluradio.com",
    "wradio.com.co", "pulzo.com", "elcolombiano.com", "portafolio.co",
    "dinero.com", "razonpublica.com", "verdadabierta.com", "cerosetenta.uniandes.edu.co",
    "ideaspaz.org", "bbc.com", "reuters.com", "apnews.com", "france24.com",
    "nytimes.com", "elpais.com", "dw.com", "infobae.com",
}

_LOW_TRUST_DOMAINS = {
    "reddit.com", "quora.com", "yahoo.com", "answers.com",
    "blogspot.com", "wordpress.com", "medium.com", "tiktok.com",
}


def _score_source(url: str) -> tuple[str, int]:
    """Clasifica una fuente y retorna (etiqueta, score 0-3)."""
    from urllib.parse import urlparse
    try:
        domain = urlparse(url).netloc.replace("www.", "")
    except Exception:
        return "FUENTE NO CLASIFICADA", 1
    if domain in _INSTITUTIONAL_DOMAINS:
        return "FUENTE INSTITUCIONAL", 3
    if domain in _TIER1_DOMAINS:
        return "FUENTE CONFIABLE", 2
    if domain in _LOW_TRUST_DOMAINS:
        return "FUENTE NO VERIFICADA", 0
    return "FUENTE GENERAL", 1


# ---- Tool Registry ----

TOOL_SCHEMAS: dict[str, dict] = {
    "generar_documento": {
        "type": "function",
        "function": {
            "name": "generar_documento",
            "description": (
                "Genera un documento Word (.docx) DESCARGABLE, elegante y con la "
                "identidad visual de campaña (portada, encabezado/pie, estilos). "
                "Úsala cuando el usuario pida un documento entregable: informe, "
                "brief, memorando, propuesta, carta, minuta, acta, etc. NO pegues "
                "el contenido del documento como texto en el chat: estructúralo en "
                "'secciones' y llama esta herramienta; el sistema produce el archivo "
                "y muestra un botón de descarga."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "titulo": {"type": "string", "description": "Título principal (portada)."},
                    "subtitulo": {"type": "string", "description": "Subtítulo opcional."},
                    "tipo": {
                        "type": "string",
                        "description": "Tipo de documento.",
                        "enum": ["informe", "brief", "memorando", "propuesta",
                                  "carta", "minuta", "acta", "otro"],
                    },
                    "secciones": {
                        "type": "array",
                        "description": "Contenido estructurado, en orden.",
                        "items": {
                            "type": "object",
                            "properties": {
                                "tipo": {
                                    "type": "string",
                                    "enum": ["heading", "parrafo", "lista", "tabla", "cita", "salto"],
                                },
                                "nivel": {"type": "integer", "description": "1-3 para heading."},
                                "texto": {"type": "string", "description": "Para heading/parrafo/cita."},
                                "estilo": {
                                    "type": "string",
                                    "enum": ["vinetas", "numerada"],
                                    "description": "Para lista.",
                                },
                                "items": {
                                    "type": "array", "items": {"type": "string"},
                                    "description": "Para lista.",
                                },
                                "encabezados": {
                                    "type": "array", "items": {"type": "string"},
                                    "description": "Para tabla: fila de encabezado (los títulos de columna).",
                                },
                                "filas": {
                                    "type": "array",
                                    "items": {"type": "array", "items": {"type": "string"}},
                                    "description": (
                                        "Para tabla: OBLIGATORIO. Lista de filas de DATOS, donde "
                                        "cada fila es una lista de celdas (strings), una celda por "
                                        "columna. Ej: [[\"Ana\",\"CEO\"],[\"Beto\",\"CTO\"]]. NUNCA "
                                        "dejes una tabla solo con 'encabezados' y 'filas' vacía: "
                                        "incluye SIEMPRE todas las filas de datos. Si la tabla es "
                                        "grande, usa el campo 'markdown' en su lugar."
                                    ),
                                },
                                "markdown": {
                                    "type": "string",
                                    "description": (
                                        "Alternativa para tabla: la tabla COMPLETA en formato "
                                        "Markdown (con | y la fila de guiones ---). Útil para "
                                        "tablas grandes; el sistema la convierte en tabla Word con "
                                        "todas sus filas. Usa 'markdown' O ('encabezados'+'filas'), "
                                        "no ambos."
                                    ),
                                },
                            },
                            "required": ["tipo"],
                        },
                    },
                },
                "required": ["titulo", "secciones"],
            },
        },
    },
    "generar_tutela": {
        "type": "function",
        "function": {
            "name": "generar_tutela",
            "description": (
                "Genera un BORRADOR de Acción de Tutela (Colombia, art. 86 C.P. — "
                "Decreto 2591/1991) en Word (.docx) descargable, con marca de agua "
                "de BORRADOR y disclaimer de validación por abogado. Reúne primero "
                "los hechos conversando; si falta un campo obligatorio, pregúntalo "
                "antes de llamar. El documento NO es definitivo ni reemplaza a un "
                "abogado titulado."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "ciudad": {"type": "string"},
                    "juez_competente": {"type": "string"},
                    "accionante": {
                        "type": "object",
                        "properties": {
                            "nombre": {"type": "string"},
                            "tipo_id": {"type": "string", "description": "C.C., C.E., NIT, etc."},
                            "num_id": {"type": "string"},
                            "domicilio": {"type": "string"},
                            "email": {"type": "string"},
                            "telefono": {"type": "string"},
                        },
                        "required": ["nombre"],
                    },
                    "accionado": {
                        "type": "object",
                        "properties": {
                            "entidad": {"type": "string"},
                            "naturaleza": {"type": "string", "description": "pública/privada."},
                            "representante": {"type": "string"},
                            "direccion_notificacion": {"type": "string"},
                        },
                        "required": ["entidad"],
                    },
                    "hechos": {"type": "array", "items": {"type": "string"}},
                    "derechos_vulnerados": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "articulo_cp": {"type": "string"},
                                "descripcion": {"type": "string"},
                            },
                        },
                    },
                    "pretensiones": {"type": "array", "items": {"type": "string"}},
                    "medida_cautelar": {
                        "type": "object",
                        "properties": {
                            "descripcion": {"type": "string"},
                            "justificacion": {"type": "string"},
                        },
                    },
                    "fundamentos_derecho": {"type": "string"},
                    "juramento_no_otra_tutela": {"type": "boolean"},
                    "anexos": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["accionante", "accionado", "hechos",
                              "derechos_vulnerados", "pretensiones"],
            },
        },
    },
    "web_search": {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": (
                "Busca en internet via cadena multi-provider OSS "
                "(Google News RSS + Bing + Brave). Util para tendencias, "
                "noticias, verificacion de hechos y opinion publica. "
                "Las queries con palabras 'noticia/hoy/recientemente' "
                "priorizan Google News RSS para titulares frescos."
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
    "list_agents": {
        "type": "function",
        "function": {
            "name": "list_agents",
            "description": (
                "Catalogo OFICIAL en tiempo real de los agentes de IA disponibles en la plataforma. "
                "USALA SIEMPRE que el usuario pregunte cuantos agentes hay, que agentes existen, "
                "que hace un agente especifico, como activar un agente, o cuales agentes hay en un area. "
                "Devuelve nombre amigable, area, descripcion breve, y como invocar cada agente. "
                "Acepta filtros opcionales: 'area' (ej: 'juridico', 'crisis', 'salud', 'redes', 'paid media') "
                "y 'tema' (busqueda libre por palabra clave en nombre o descripcion, ej: 'penal', 'entrevista', 'video'). "
                "Sin filtros devuelve el catalogo completo agrupado por area."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "area": {
                        "type": "string",
                        "description": (
                            "Filtra por area/division. Acepta texto libre: 'juridico', 'legal', 'crisis', "
                            "'salud', 'redes sociales', 'paid media', 'estrategia', 'soporte', 'relaciones publicas'."
                        ),
                    },
                    "tema": {
                        "type": "string",
                        "description": (
                            "Busqueda libre por palabra clave en el nombre o descripcion del agente. "
                            "Ej: 'penal', 'electoral', 'tributario', 'video', 'whatsapp', 'fiscal'."
                        ),
                    },
                },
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
                "Renderiza una gráfica interactiva (bar, line, pie, doughnut, radar, polarArea) "
                "en la interfaz del chat. IMPORTANTE: INVOCA esta función vía function calling — "
                "NUNCA escribas el JSON de la gráfica como texto plano en tu respuesta, y NUNCA "
                "envuelvas el JSON en bloques ```json. Siempre que quieras mostrar una gráfica, "
                "llama esta función con chart_type, title, labels y datasets, y el sistema se "
                "encarga de renderizarla."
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
    # ---- Social Media Tools ----
    "social_search": {
        "type": "function",
        "function": {
            "name": "social_search",
            "description": (
                "Busca menciones en redes sociales (X/Twitter, Instagram, Facebook, "
                "TikTok, YouTube, LinkedIn) sobre un tema o persona."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Consulta de busqueda (ej: 'Paloma Valencia')",
                    },
                    "platform": {
                        "type": "string",
                        "enum": ["twitter", "instagram", "facebook", "tiktok", "youtube", "linkedin", "all"],
                        "description": "Plataforma a buscar (default: all)",
                        "default": "all",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Resultados por plataforma (default: 10)",
                        "default": 10,
                    },
                },
                "required": ["query"],
            },
        },
    },
    "social_get_comments": {
        "type": "function",
        "function": {
            "name": "social_get_comments",
            "description": (
                "Obtiene los comentarios de redes sociales ya recolectados y almacenados, "
                "filtrados por plataforma, sentimiento o periodo."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "platform": {
                        "type": "string",
                        "enum": ["twitter", "instagram", "facebook", "tiktok", "youtube", "linkedin", "all"],
                        "default": "all",
                    },
                    "sentiment": {
                        "type": "string",
                        "enum": ["positive", "negative", "neutral", "all"],
                        "default": "all",
                    },
                    "days": {
                        "type": "integer",
                        "description": "Dias hacia atras (default: 7)",
                        "default": 7,
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Maximo de resultados (default: 30)",
                        "default": 30,
                    },
                },
            },
        },
    },
    "social_analyze_sentiment": {
        "type": "function",
        "function": {
            "name": "social_analyze_sentiment",
            "description": (
                "Analiza el sentimiento (positivo/negativo/neutro) de uno o mas textos "
                "usando IA. Retorna clasificacion y scores de confianza."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "texts": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Lista de textos a analizar (max 50)",
                    },
                    "include_details": {
                        "type": "boolean",
                        "description": "Incluir scores detallados por texto",
                        "default": False,
                    },
                },
                "required": ["texts"],
            },
        },
    },
    "social_generate_response": {
        "type": "function",
        "function": {
            "name": "social_generate_response",
            "description": (
                "Envia una respuesta propuesta a la cola de aprobacion. "
                "La respuesta sera verificada por compliance antes de aprobarse."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "comment_id": {
                        "type": "string",
                        "description": "ID del comentario al que se responde",
                    },
                    "reply_text": {
                        "type": "string",
                        "description": "Texto de la respuesta propuesta",
                    },
                    "alternative_text": {
                        "type": "string",
                        "description": "Version alternativa mas conservadora",
                        "default": "",
                    },
                    "justification": {
                        "type": "string",
                        "description": "Justificacion de por que esta respuesta es apropiada",
                    },
                    "risk_level": {
                        "type": "string",
                        "enum": ["low", "medium", "high"],
                        "description": "Nivel de riesgo de la respuesta",
                        "default": "medium",
                    },
                },
                "required": ["comment_id", "reply_text", "justification"],
            },
        },
    },
    "social_get_pending": {
        "type": "function",
        "function": {
            "name": "social_get_pending",
            "description": "Lista las respuestas pendientes de aprobacion humana.",
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    "social_get_stats": {
        "type": "function",
        "function": {
            "name": "social_get_stats",
            "description": (
                "Estadísticas de redes sociales del UNIVERSO COMPLETO (no muestra capeada): "
                "total de menciones, positivas/negativas/neutras y desglose por plataforma. "
                "Úsalo para responder '¿cómo va el sentimiento?' o '¿cuántas menciones de X?'. "
                "Soporta filtro por candidato (slug: paloma_valencia, ivan_cepeda, etc.) — "
                "si se omite, devuelve totales globales."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {
                        "type": "integer",
                        "description": "Dias de historial (default: 7)",
                        "default": 7,
                    },
                    "platform": {
                        "type": "string",
                        "enum": ["twitter", "instagram", "facebook", "tiktok", "youtube", "linkedin", "news", "blog", "forum", "all"],
                        "default": "all",
                    },
                    "candidate": {
                        "type": "string",
                        "description": "Slug del candidato para filtrar (ej: paloma_valencia). 'all' = universo global.",
                        "default": "all",
                    },
                },
            },
        },
    },
    "social_get_candidates_comparison": {
        "type": "function",
        "function": {
            "name": "social_get_candidates_comparison",
            "description": (
                "Compara métricas entre TODOS los candidatos presidenciales 2026: "
                "menciones, %positivas, %negativas, alcance total, engagement total, "
                "top platform. Úsalo cuando el usuario pregunte '¿cómo va X vs Y?', "
                "'ranking de candidatos', '¿quién tiene más menciones?'. "
                "Devuelve tabla markdown ordenada por menciones."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {
                        "type": "integer",
                        "description": "Ventana de tiempo (default: 14)",
                        "default": 14,
                    },
                },
            },
        },
    },
    "alerts_get_stats": {
        "type": "function",
        "function": {
            "name": "alerts_get_stats",
            "description": (
                "Resumen agregado de alertas del sistema: cuántas por categoría "
                "(legal/fiscal/monitor/system), cuántas por candidato, "
                "unread count, por severidad. Úsalo cuando preguntan "
                "'¿hay alertas importantes hoy?', '¿cuántas alertas jurídicas?', "
                "'¿qué tiene Paloma este mes?'."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {
                        "type": "integer",
                        "description": "Ventana en dias (default: 30)",
                        "default": 30,
                    },
                    "candidate": {
                        "type": "string",
                        "description": "Slug candidato o 'all'",
                        "default": "all",
                    },
                },
            },
        },
    },
    # ---- YouTube Tools ----
    "youtube_search_comments": {
        "type": "function",
        "function": {
            "name": "youtube_search_comments",
            "description": (
                "Busca comentarios en el canal de YouTube de la campana "
                "que contengan palabras clave especificas."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "search_terms": {
                        "type": "string",
                        "description": "Palabras clave a buscar en comentarios",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Numero maximo de resultados (default: 20)",
                        "default": 20,
                    },
                },
                "required": ["search_terms"],
            },
        },
    },
    "youtube_video_comments": {
        "type": "function",
        "function": {
            "name": "youtube_video_comments",
            "description": "Obtiene los comentarios de un video de YouTube especifico.",
            "parameters": {
                "type": "object",
                "properties": {
                    "video_id": {
                        "type": "string",
                        "description": "ID del video de YouTube (ej: dQw4w9WgXcQ)",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Numero de comentarios (default: 50)",
                        "default": 50,
                    },
                    "order": {
                        "type": "string",
                        "enum": ["relevance", "time"],
                        "description": "Orden (default: relevance)",
                        "default": "relevance",
                    },
                },
                "required": ["video_id"],
            },
        },
    },
    "youtube_post_reply": {
        "type": "function",
        "function": {
            "name": "youtube_post_reply",
            "description": "Publica una respuesta a un comentario de YouTube. Soporta multiples canales con OAuth independiente. Si no se pasa channel_id, lo resuelve automaticamente del video.",
            "parameters": {
                "type": "object",
                "properties": {
                    "comment_id": {
                        "type": "string",
                        "description": "ID del comentario al que se responde",
                    },
                    "text": {
                        "type": "string",
                        "description": "Texto de la respuesta",
                    },
                    "channel_id": {
                        "type": "string",
                        "description": "ID del canal de YouTube (opcional, se resuelve automaticamente del video)",
                    },
                },
                "required": ["comment_id", "text"],
            },
        },
    },
    "youtube_video_stats": {
        "type": "function",
        "function": {
            "name": "youtube_video_stats",
            "description": "Obtiene estadisticas de un video (views, likes, comentarios).",
            "parameters": {
                "type": "object",
                "properties": {
                    "video_id": {
                        "type": "string",
                        "description": "ID del video de YouTube",
                    },
                },
                "required": ["video_id"],
            },
        },
    },
    # ---- Meta (Facebook + Instagram) Tools ----
    "facebook_page_comments": {
        "type": "function",
        "function": {
            "name": "facebook_page_comments",
            "description": (
                "Busca publicaciones y comentarios de Facebook. "
                "Si hay Page ID configurado, obtiene comentarios de la pagina propia. "
                "Si no, busca publicaciones publicas sobre un tema (ej. 'Paloma Valencia', 'Petro')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Termino de busqueda (ej. 'Paloma Valencia'). Obligatorio si no hay Page ID configurado.",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero de resultados (default: 10)",
                        "default": 10,
                    },
                },
            },
        },
    },
    "facebook_reply_comment": {
        "type": "function",
        "function": {
            "name": "facebook_reply_comment",
            "description": "Responde a un comentario en un post de la Pagina de Facebook.",
            "parameters": {
                "type": "object",
                "properties": {
                    "comment_id": {
                        "type": "string",
                        "description": "ID del comentario de Facebook",
                    },
                    "message": {
                        "type": "string",
                        "description": "Texto de la respuesta",
                    },
                },
                "required": ["comment_id", "message"],
            },
        },
    },
    "instagram_media_comments": {
        "type": "function",
        "function": {
            "name": "instagram_media_comments",
            "description": (
                "Busca publicaciones y comentarios de Instagram. "
                "Si hay cuenta Business configurada, obtiene comentarios de la cuenta propia. "
                "Si no, busca publicaciones publicas sobre un tema (ej. 'Paloma Valencia', 'Petro')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Termino de busqueda (ej. 'Paloma Valencia'). Obligatorio si no hay cuenta configurada.",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero de resultados (default: 10)",
                        "default": 10,
                    },
                },
            },
        },
    },
    "instagram_reply_comment": {
        "type": "function",
        "function": {
            "name": "instagram_reply_comment",
            "description": "Responde a un comentario en una publicacion de Instagram.",
            "parameters": {
                "type": "object",
                "properties": {
                    "comment_id": {
                        "type": "string",
                        "description": "ID del comentario de Instagram",
                    },
                    "message": {
                        "type": "string",
                        "description": "Texto de la respuesta",
                    },
                },
                "required": ["comment_id", "message"],
            },
        },
    },
    # ---- LinkedIn ----
    "linkedin_search_posts": {
        "type": "function",
        "function": {
            "name": "linkedin_search_posts",
            "description": (
                "Busca posts publicos de LinkedIn por keyword via DuckDuckGo. "
                "Retorna posts con autor, texto y URL. Gratis, sin API key. "
                "Util para monitorear menciones politicas y opinion profesional."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Termino de busqueda (ej. 'Paloma Valencia', 'elecciones Colombia 2026')",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Numero maximo de resultados (default: 10)",
                        "default": 10,
                    },
                },
                "required": ["query"],
            },
        },
    },
    "linkedin_post_comments": {
        "type": "function",
        "function": {
            "name": "linkedin_post_comments",
            "description": (
                "Busca discusion y menciones relacionadas a un tema o URL de LinkedIn. "
                "Usa DuckDuckGo para encontrar conversaciones publicas."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "post_url": {
                        "type": "string",
                        "description": "URL del post de LinkedIn o tema de busqueda",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Numero maximo de resultados (default: 20)",
                        "default": 20,
                    },
                },
                "required": ["post_url"],
            },
        },
    },
    "linkedin_profile_info": {
        "type": "function",
        "function": {
            "name": "linkedin_profile_info",
            "description": (
                "Busca actividad publica de una persona en LinkedIn via DuckDuckGo. "
                "Retorna posts y menciones recientes. Util para monitorear figuras politicas."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "profile_name": {
                        "type": "string",
                        "description": "Nombre de la persona (ej. 'Paloma Valencia', 'Gustavo Petro')",
                    },
                },
                "required": ["profile_name"],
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
    # ---- Fiscal / SECOP II ----
    "secop_search_contracts": {
        "type": "function",
        "function": {
            "name": "secop_search_contracts",
            "description": (
                "Busca contratos en SECOP II (datos.gov.co). Filtra por entidad, "
                "NIT contratista, valor, fecha, palabra clave en el objeto."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "entity": {"type": "string", "description": "Nombre de la entidad contratante (parcial)"},
                    "contractor_nit": {"type": "string", "description": "NIT del contratista"},
                    "keyword": {"type": "string", "description": "Palabra clave en el objeto del contrato"},
                    "min_value": {"type": "number", "description": "Valor minimo del contrato en COP"},
                    "max_value": {"type": "number", "description": "Valor maximo del contrato en COP"},
                    "date_from": {"type": "string", "description": "Fecha inicio (YYYY-MM-DD)"},
                    "date_to": {"type": "string", "description": "Fecha fin (YYYY-MM-DD)"},
                    "limit": {"type": "integer", "description": "Max resultados (default 20)", "default": 20},
                },
                "required": [],
            },
        },
    },
    "secop_contract_detail": {
        "type": "function",
        "function": {
            "name": "secop_contract_detail",
            "description": "Obtiene detalle completo de un contrato SECOP II por ID de proceso.",
            "parameters": {
                "type": "object",
                "properties": {
                    "process_id": {"type": "string", "description": "ID del proceso de compra en SECOP II"},
                },
                "required": ["process_id"],
            },
        },
    },
    "secop_contractor_history": {
        "type": "function",
        "function": {
            "name": "secop_contractor_history",
            "description": (
                "Obtiene historial de todos los contratos de un contratista por NIT. "
                "Util para detectar contratistas recurrentes o sospechosos."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "nit": {"type": "string", "description": "NIT del contratista a investigar"},
                    "limit": {"type": "integer", "description": "Max resultados (default 50)", "default": 50},
                },
                "required": ["nit"],
            },
        },
    },
    "secop_recent_contracts": {
        "type": "function",
        "function": {
            "name": "secop_recent_contracts",
            "description": "Obtiene contratos/registros fiscales recientes de multiples fuentes: SECOP I/II, SIIF, SPI, CHIP, PACO.",
            "parameters": {
                "type": "object",
                "properties": {
                    "hours": {"type": "integer", "description": "Horas hacia atras (default 24)", "default": 24},
                    "limit": {"type": "integer", "description": "Max resultados (default 50)", "default": 50},
                    "source": {"type": "string", "description": "Filtrar por fuente: secop, siif, spi, chip, paco. Sin filtro retorna todas.", "enum": ["secop", "siif", "spi", "chip", "paco"]},
                },
                "required": [],
            },
        },
    },
    "datos_gov_query": {
        "type": "function",
        "function": {
            "name": "datos_gov_query",
            "description": (
                "Consulta generica a cualquier dataset de datos.gov.co por ID. "
                "Util para SIIF (presupuesto), SPI (proyectos de inversion), etc."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "dataset_id": {"type": "string", "description": "ID del dataset en datos.gov.co"},
                    "where": {"type": "string", "description": "Clausula SoQL $where (ej: valor > 1000000)"},
                    "select": {"type": "string", "description": "Campos a retornar (ej: nombre, valor)"},
                    "limit": {"type": "integer", "description": "Max resultados (default 50)", "default": 50},
                },
                "required": ["dataset_id"],
            },
        },
    },
    "fiscal_alert_create": {
        "type": "function",
        "function": {
            "name": "fiscal_alert_create",
            "description": (
                "Crea una alerta fiscal con nivel de severidad. "
                "Niveles: critica (contratista inhabilitado, fraccionamiento), "
                "media (contratacion directa sospechosa), info (nueva licitacion de interes)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "severity": {"type": "string", "enum": ["critica", "media", "info"], "description": "Nivel de severidad"},
                    "title": {"type": "string", "description": "Titulo corto de la alerta"},
                    "description": {"type": "string", "description": "Descripcion detallada del hallazgo"},
                    "contract_ids": {
                        "type": "array", "items": {"type": "string"},
                        "description": "IDs de contratos SECOP relacionados",
                    },
                },
                "required": ["severity", "title", "description"],
            },
        },
    },
    "fiscal_get_alerts": {
        "type": "function",
        "function": {
            "name": "fiscal_get_alerts",
            "description": "Obtiene alertas fiscales recientes, opcionalmente filtradas por severidad.",
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {"type": "integer", "description": "Dias hacia atras (default 7)", "default": 7},
                    "severity": {"type": "string", "enum": ["critica", "media", "info"], "description": "Filtrar por severidad"},
                    "limit": {"type": "integer", "description": "Max resultados (default 20)", "default": 20},
                },
                "required": [],
            },
        },
    },
    "fiscal_get_stats": {
        "type": "function",
        "function": {
            "name": "fiscal_get_stats",
            "description": "Obtiene estadisticas agregadas del monitoreo fiscal (contratos, alertas, valores, top entidades).",
            "parameters": {
                "type": "object",
                "properties": {
                    "hours": {"type": "integer", "description": "Horas hacia atras (default 24)", "default": 24},
                },
                "required": [],
            },
        },
    },
    "fiscal_generate_report": {
        "type": "function",
        "function": {
            "name": "fiscal_generate_report",
            "description": (
                "Genera un borrador de reporte/denuncia a partir de una alerta fiscal. "
                "Tipos: denuncia_contraloria, denuncia_procuraduria, hilo_twitter, comunicado_prensa."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "report_type": {
                        "type": "string",
                        "enum": ["denuncia_contraloria", "denuncia_procuraduria", "hilo_twitter", "comunicado_prensa"],
                        "description": "Tipo de reporte a generar",
                    },
                    "title": {"type": "string", "description": "Titulo del reporte"},
                    "content": {"type": "string", "description": "Contenido del reporte/denuncia"},
                    "alert_id": {"type": "string", "description": "ID de la alerta fiscal asociada (opcional)"},
                    "contract_ids": {
                        "type": "array", "items": {"type": "string"},
                        "description": "IDs de contratos SECOP como evidencia",
                    },
                },
                "required": ["report_type", "title", "content"],
            },
        },
    },
    "fiscal_cross_reference": {
        "type": "function",
        "function": {
            "name": "fiscal_cross_reference",
            "description": (
                "Cruza informacion de un contratista contra multiples fuentes: "
                "historial SECOP, entidades contratantes, valores acumulados. "
                "Detecta patrones de fraccionamiento y contratista recurrente."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "nit": {"type": "string", "description": "NIT del contratista a investigar"},
                    "entity": {"type": "string", "description": "Entidad especifica para cruzar (opcional)"},
                    "days": {"type": "integer", "description": "Periodo de analisis en dias (default 90)", "default": 90},
                },
                "required": ["nit"],
            },
        },
    },
    # ─── DIAN / Facturación electrónica / Sanciones ──────────────────────────
    "dian_validate_nit": {
        "type": "function",
        "function": {
            "name": "dian_validate_nit",
            "description": (
                "Valida un NIT colombiano: estructura y digito de verificacion (DV) segun "
                "algoritmo oficial DIAN (modulo 11). Util para detectar NITs falsos o "
                "mal digitados en contratos SECOP."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "nit": {
                        "type": "string",
                        "description": "NIT con o sin DV. Formatos: '900123456', '900123456-7', '900.123.456-7'.",
                    },
                },
                "required": ["nit"],
            },
        },
    },
    "dian_consult_cufe": {
        "type": "function",
        "function": {
            "name": "dian_consult_cufe",
            "description": (
                "Consulta el estado de un documento electronico (factura, nota credito/debito) "
                "en el catalogo publico DIAN (catalogo-vpfe.dian.gov.co) usando su CUFE/CUDE. "
                "Devuelve estado (Aceptado/Rechazado/No encontrado), emisor, receptor y total."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "cufe": {
                        "type": "string",
                        "description": "CUFE/CUDE — codigo unico de 96 caracteres hexadecimales.",
                    },
                    "force_refresh": {
                        "type": "boolean",
                        "description": "Ignorar cache (TTL 30d) y forzar lookup en vivo.",
                        "default": False,
                    },
                },
                "required": ["cufe"],
            },
        },
    },
    "dian_consult_rut": {
        "type": "function",
        "function": {
            "name": "dian_consult_rut",
            "description": (
                "Consulta estado RUT (Registro Unico Tributario) de un NIT. "
                "Sirve cache Mongo si existe; si no, valida estructura DV y marca "
                "el NIT como pendiente de refresh manual (consulta MUISCA requiere captcha)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "nit": {"type": "string", "description": "NIT a consultar."},
                    "force_refresh": {
                        "type": "boolean",
                        "description": "Marcar para refresh manual.",
                        "default": False,
                    },
                },
                "required": ["nit"],
            },
        },
    },
    "dian_check_sanctions": {
        "type": "function",
        "function": {
            "name": "dian_check_sanctions",
            "description": (
                "Cruza un NIT o cedula contra el indice unificado de sanciones "
                "(Procuraduria/SIRI inhabilitados + Contraloria/Boletin responsables "
                "fiscales). Devuelve coincidencias con tipo, fecha, descripcion y vigencia."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "identifier": {
                        "type": "string",
                        "description": "NIT o numero de cedula del sujeto a verificar.",
                    },
                },
                "required": ["identifier"],
            },
        },
    },
    "dian_parse_ubl": {
        "type": "function",
        "function": {
            "name": "dian_parse_ubl",
            "description": (
                "Parsea una factura electronica UBL 2.1 DIAN y devuelve campos canonicos: "
                "CUFE, emisor, adquiriente, totales, IVA, lineas. Tambien valida estructura "
                "minima (campos obligatorios del Anexo Tecnico DIAN 1.9)."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "xml_content": {
                        "type": "string",
                        "description": "Contenido XML de la factura (UBL 2.1) como string.",
                    },
                },
                "required": ["xml_content"],
            },
        },
    },
    "fiscal_legal_check": {
        "type": "function",
        "function": {
            "name": "fiscal_legal_check",
            "description": (
                "Tool integrada: dado un contrato SECOP (proceso_de_compra o id_del_portafolio), "
                "obtiene el detalle del contrato (secop_contract_detail) y simultaneamente "
                "consulta el corpus juridico (derecho_rag, rama=fiscal_control_juridico) por "
                "la normativa aplicable a su modalidad/objeto. Cierra el gap fiscal+juridico: "
                "permite responder 'este contrato cumple Ley 80?' en una sola llamada."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "process_id": {
                        "type": "string",
                        "description": "Identificador del proceso de compra o id_del_portafolio.",
                    },
                },
                "required": ["process_id"],
            },
        },
    },
    "candidate_fiscal_footprint": {
        "type": "function",
        "function": {
            "name": "candidate_fiscal_footprint",
            "description": (
                "Obtiene el grafo de menciones conjuntas candidato↔entidad/NIT acumulado por "
                "el correlator. Devuelve entidades vigiladas y NITs con anomalias asociados "
                "al candidato, con score y evidencia. NO es acusacion, es 'zona de interes'."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "candidate_id": {
                        "type": "string",
                        "description": "ID del candidato (ej. 'paloma_valencia', 'ivan_cepeda').",
                    },
                },
                "required": ["candidate_id"],
            },
        },
    },
    # ---- derecho_rag externo (corpus juridico curado en Atlas) ----
    "derecho_rag_search": {
        "type": "function",
        "function": {
            "name": "derecho_rag_search",
            "description": (
                "Busca en el CORPUS JURIDICO OFICIAL CURADO (MongoDB Atlas externo, "
                "db: derecho_rag). Este es el corpus PRIMARIO para los agentes legales: "
                "contiene chunks ya procesados de codigos, leyes, sentencias, doctrina "
                "y jurisprudencia colombiana. USALO COMO PRIMERA FUENTE — los libros "
                "subidos por el equipo (kb_search) son COMPLEMENTARIOS, no primarios."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Consulta en lenguaje natural. Usa terminologia juridica precisa.",
                    },
                    "rama": {
                        "type": "string",
                        "description": "Filtro opcional de categoria/rama (ej. 'constitucional', 'penal', 'tributario'). Si se omite, busca en todas.",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero maximo de fragmentos (1-20). Default 8.",
                    },
                },
                "required": ["query"],
            },
        },
    },
    "derecho_rag_health": {
        "type": "function",
        "function": {
            "name": "derecho_rag_health",
            "description": "Diagnostico de la conexion a derecho_rag: verifica acceso al Atlas externo y muestra el schema detectado (collections, campos, indices, dimensionalidad). Util para troubleshooting.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    # ---- KB Universal (libros, doctrina, normas subidas por el equipo) ----
    "kb_search": {
        "type": "function",
        "function": {
            "name": "kb_search",
            "description": (
                "Busca en la Base de Conocimiento Universal de PalomaOS (libros, "
                "doctrina, normas y materiales que el equipo ha cargado). "
                "Filtra automaticamente por TU especialidad (agente que llama). "
                "USALO COMO PRIMER PASO antes de responder cualquier consulta "
                "para apoyarte en el material curado. Si tu busqueda restringida "
                "no devuelve nada, el tool intenta automaticamente con 'todos'."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Consulta en lenguaje natural. Ej: 'tutela contra particulares', 'art. 23 CP derecho de peticion'.",
                    },
                    "categoria": {
                        "type": "string",
                        "description": "Filtro de categoria opcional (ej. 'constitucional', 'penal', 'jurisprudencia', 'doctrina_juridica'). Si se omite, busca en todas tus categorias.",
                    },
                    "agente": {
                        "type": "string",
                        "description": "Override del filtro por agente. Default: tu propio ID. Usa 'todos' para buscar en todo el corpus universal.",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero maximo de fragmentos a retornar (1-20). Default 8.",
                    },
                },
                "required": ["query"],
            },
        },
    },
    # ---- Legal / Juridico ----
    "legal_search": {
        "type": "function",
        "function": {
            "name": "legal_search",
            "description": (
                "Busca en fuentes juridicas colombianas (Gaceta del Congreso, Diario Oficial, "
                "Rama Judicial, CNE, Corte Constitucional) y en alertas almacenadas. "
                "Util para investigar normas, proyectos de ley y acciones judiciales."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Consulta de busqueda juridica",
                    },
                },
                "required": ["query"],
            },
        },
    },
    "legal_get_alerts": {
        "type": "function",
        "function": {
            "name": "legal_get_alerts",
            "description": (
                "Obtiene alertas juridicas recientes del monitor legal. "
                "Incluye clasificacion de severidad: critica, media, info."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    "legal_risk_summary": {
        "type": "function",
        "function": {
            "name": "legal_risk_summary",
            "description": (
                "Genera un resumen del panorama de riesgo legal actual de la campana. "
                "Incluye riesgos activos, alertas pendientes y casos en curso."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    "legal_draft_communication": {
        "type": "function",
        "function": {
            "name": "legal_draft_communication",
            "description": (
                "Genera un borrador de comunicacion juridica. Tipos: derecho_peticion, "
                "tutela, denuncia_penal, queja_disciplinaria, demanda_electoral. "
                "IMPORTANTE: Todo borrador requiere revision y aprobacion del abogado."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "tipo": {
                        "type": "string",
                        "enum": ["derecho_peticion", "tutela", "denuncia_penal", "queja_disciplinaria", "demanda_electoral"],
                        "description": "Tipo de comunicacion juridica",
                    },
                    "contexto": {
                        "type": "string",
                        "description": "Contexto y hechos relevantes para el borrador",
                    },
                },
                "required": ["tipo", "contexto"],
            },
        },
    },
    "legal_case_status": {
        "type": "function",
        "function": {
            "name": "legal_case_status",
            "description": (
                "Consulta el estado de un caso juridico especifico de la campana. "
                "Busca por referencia (ej: CAS-2026-001) o por titulo del caso."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "referencia": {
                        "type": "string",
                        "description": "Referencia del caso (ej: CAS-2026-001) o texto para buscar en el titulo",
                    },
                },
                "required": ["referencia"],
            },
        },
    },
    # ---- Strategy Tools ----
    "get_strategy_directives": {
        "type": "function",
        "function": {
            "name": "get_strategy_directives",
            "description": (
                "Lee las directivas estrategicas del dia producidas por el Cerebro Central. "
                "Retorna el documento completo de estrategia incluyendo semaforo, temas, "
                "lineas rojas, agenda de publicacion y directivas por agente."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    "publish_strategy": {
        "type": "function",
        "function": {
            "name": "publish_strategy",
            "description": (
                "Publica la estrategia del dia para que todos los agentes la lean. "
                "Usa esta herramienta despues de generar el documento de estrategia diaria."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "content": {
                        "type": "string",
                        "description": "Contenido completo del documento de estrategia del dia",
                    },
                    "semaforo": {
                        "type": "string",
                        "description": "Estado del dia: verde, amarillo o rojo",
                        "enum": ["verde", "amarillo", "rojo"],
                        "default": "verde",
                    },
                    "temas": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Top 3 temas del dia",
                    },
                },
                "required": ["content"],
            },
        },
    },
    "get_daily_inputs": {
        "type": "function",
        "function": {
            "name": "get_daily_inputs",
            "description": (
                "Agrega noticias, tendencias, sentimiento y calendario en un solo briefing matutino. "
                "Usa esta herramienta PRIMERO cada manana para obtener el contexto completo del dia."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    # ---- Content Tools ----
    "create_draft_post": {
        "type": "function",
        "function": {
            "name": "create_draft_post",
            "description": (
                "Crea un borrador de publicacion para una red social especifica. "
                "El borrador pasa a cola de aprobacion humana antes de publicarse."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "platform": {
                        "type": "string",
                        "description": "Plataforma destino",
                        "enum": ["x", "instagram", "tiktok", "youtube", "linkedin", "facebook"],
                    },
                    "content": {
                        "type": "string",
                        "description": "Texto del contenido adaptado a la plataforma",
                    },
                    "media_suggestions": {
                        "type": "string",
                        "description": "Sugerencias de media: foto, video, carrusel, infografia, etc.",
                    },
                    "scheduled_time": {
                        "type": "string",
                        "description": "Hora sugerida de publicacion (formato HH:MM, hora Colombia)",
                    },
                    "hashtags": {
                        "type": "string",
                        "description": "Hashtags sugeridos para la publicacion",
                    },
                    "post_type": {
                        "type": "string",
                        "description": "Tipo de publicacion",
                        "enum": ["post", "story", "reel", "thread", "short", "carousel", "live"],
                        "default": "post",
                    },
                },
                "required": ["platform", "content"],
            },
        },
    },
    "get_content_calendar": {
        "type": "function",
        "function": {
            "name": "get_content_calendar",
            "description": (
                "Consulta el calendario de contenido para una fecha especifica. "
                "Muestra los borradores organizados por plataforma."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {
                        "type": "string",
                        "description": "Fecha en formato YYYY-MM-DD (default: hoy)",
                    },
                },
            },
        },
    },
    # ---- Crisis Tools ----
    "crisis_history": {
        "type": "function",
        "function": {
            "name": "crisis_history",
            "description": (
                "Obtiene el historial de crisis pasadas con lecciones aprendidas. "
                "Util para referenciar como se manejaron situaciones similares."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    "crisis_register": {
        "type": "function",
        "function": {
            "name": "crisis_register",
            "description": "Registra un evento de crisis con su contexto y respuesta elegida.",
            "parameters": {
                "type": "object",
                "properties": {
                    "titulo": {"type": "string", "description": "Titulo breve de la crisis"},
                    "descripcion": {"type": "string", "description": "Descripcion del evento"},
                    "severity": {"type": "string", "enum": ["baja", "media", "alta", "critica"]},
                    "origen": {"type": "string", "description": "Plataforma/fuente de origen"},
                    "respuesta_elegida": {"type": "string", "description": "Respuesta que se dio"},
                    "tono_respuesta": {"type": "string", "enum": ["institucional", "cercano", "contundente"]},
                },
                "required": ["titulo", "descripcion", "severity"],
            },
        },
    },
    # ---- Video Tools ----
    "create_video_brief": {
        "type": "function",
        "function": {
            "name": "create_video_brief",
            "description": (
                "Crea un brief/libreto de video para una plataforma especifica. "
                "Incluye guion, sugerencias de tomas y musica."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "platform": {
                        "type": "string",
                        "description": "Plataforma destino",
                        "enum": ["tiktok", "youtube", "instagram", "youtube_shorts"],
                    },
                    "topic": {
                        "type": "string",
                        "description": "Tema del video",
                    },
                    "format": {
                        "type": "string",
                        "description": "Formato del video",
                        "enum": ["short", "long", "reel", "live"],
                    },
                    "duration": {
                        "type": "string",
                        "description": "Duracion estimada (ej: '30s', '60s', '8-15min')",
                    },
                    "hook": {
                        "type": "string",
                        "description": "Gancho para los primeros 3 segundos",
                    },
                    "script": {
                        "type": "string",
                        "description": "Guion completo del video",
                    },
                    "shot_list": {
                        "type": "string",
                        "description": "Lista de tomas y b-roll necesarios",
                    },
                    "music_suggestions": {
                        "type": "string",
                        "description": "Sugerencias de musica o audio trending",
                    },
                },
                "required": ["platform", "topic", "format", "duration"],
            },
        },
    },
    "get_weekly_video_plan": {
        "type": "function",
        "function": {
            "name": "get_weekly_video_plan",
            "description": "Obtiene el plan de video de la semana actual o una semana especifica.",
            "parameters": {
                "type": "object",
                "properties": {
                    "week_start": {
                        "type": "string",
                        "description": "Lunes de la semana en formato YYYY-MM-DD (default: semana actual)",
                    },
                },
            },
        },
    },
    "get_trending_hooks": {
        "type": "function",
        "function": {
            "name": "get_trending_hooks",
            "description": "Obtiene formulas de ganchos virales probados y tendencias actuales de video.",
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    # ---- Image & Video Generation Tools ----
    "generate_image": {
        "type": "function",
        "function": {
            "name": "generate_image",
            "description": (
                "Genera una imagen con IA a partir de un prompt descriptivo. "
                "Usa modelos como Flux o Stable Diffusion. Ideal para crear escenas de video, "
                "portadas, thumbnails, posts y material visual para campana."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "prompt": {
                        "type": "string",
                        "description": "Descripcion detallada de la imagen a generar (en ingles para mejor calidad)",
                    },
                    "aspect_ratio": {
                        "type": "string",
                        "description": "Relacion de aspecto",
                        "enum": ["1:1", "16:9", "9:16", "4:3", "3:4"],
                        "default": "16:9",
                    },
                    "style": {
                        "type": "string",
                        "description": "Estilo visual: cinematic, photographic, illustration, 3d_render, anime, digital_art",
                        "default": "cinematic",
                    },
                    "scene_id": {
                        "type": "string",
                        "description": "ID de escena (para storyboards de video, ej: 'scene_01')",
                    },
                },
                "required": ["prompt"],
            },
        },
    },
    "generate_video_scenes": {
        "type": "function",
        "function": {
            "name": "generate_video_scenes",
            "description": (
                "Genera un storyboard completo para un video: divide el concepto en escenas, "
                "genera una imagen por escena, y produce un plan de ensamblaje con transiciones, "
                "textos y musica sugerida. Cada escena incluye: prompt visual, duracion, "
                "texto overlay, transicion y la imagen generada."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "concept": {
                        "type": "string",
                        "description": "Concepto/tema del video a crear",
                    },
                    "platform": {
                        "type": "string",
                        "description": "Plataforma destino",
                        "enum": ["tiktok", "youtube_shorts", "instagram_reel", "youtube", "general"],
                        "default": "tiktok",
                    },
                    "duration_seconds": {
                        "type": "integer",
                        "description": "Duracion total del video en segundos",
                        "default": 30,
                    },
                    "style": {
                        "type": "string",
                        "description": "Estilo visual del video",
                        "default": "cinematic",
                    },
                    "num_scenes": {
                        "type": "integer",
                        "description": "Numero de escenas a generar (3-10)",
                        "default": 5,
                    },
                    "include_text_overlays": {
                        "type": "boolean",
                        "description": "Incluir textos superpuestos en cada escena",
                        "default": True,
                    },
                    "music_mood": {
                        "type": "string",
                        "description": "Estado de animo para la musica sugerida (epic, calm, energetic, emotional, corporate)",
                    },
                },
                "required": ["concept"],
            },
        },
    },
    # ---- Calendar Tools ----
    "get_upcoming_events": {
        "type": "function",
        "function": {
            "name": "get_upcoming_events",
            "description": "Obtiene los eventos de la agenda politica para los proximos N dias.",
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {
                        "type": "integer",
                        "description": "Numero de dias a consultar (default: 7)",
                        "default": 7,
                    },
                },
            },
        },
    },
    "create_event": {
        "type": "function",
        "function": {
            "name": "create_event",
            "description": "Crea un evento en la agenda politica con verificacion de conflictos.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Titulo del evento",
                    },
                    "date": {
                        "type": "string",
                        "description": "Fecha del evento (YYYY-MM-DD)",
                    },
                    "time_start": {
                        "type": "string",
                        "description": "Hora de inicio (HH:MM)",
                    },
                    "time_end": {
                        "type": "string",
                        "description": "Hora de fin (HH:MM)",
                    },
                    "event_type": {
                        "type": "string",
                        "description": "Tipo de evento",
                        "enum": ["debate", "session", "press", "rally", "visit", "recording", "interview", "meeting", "campaign", "deadline"],
                    },
                    "location": {
                        "type": "string",
                        "description": "Ubicacion del evento",
                    },
                    "description": {
                        "type": "string",
                        "description": "Descripcion y notas del evento",
                    },
                    "preparation_notes": {
                        "type": "string",
                        "description": "Notas de preparacion (talking points, documentos, vestuario)",
                    },
                },
                "required": ["title", "date", "time_start"],
            },
        },
    },
    "check_conflicts": {
        "type": "function",
        "function": {
            "name": "check_conflicts",
            "description": "Verifica si hay conflictos de agenda en un horario especifico.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {
                        "type": "string",
                        "description": "Fecha a verificar (YYYY-MM-DD)",
                    },
                    "time_start": {
                        "type": "string",
                        "description": "Hora de inicio (HH:MM)",
                    },
                    "time_end": {
                        "type": "string",
                        "description": "Hora de fin (HH:MM)",
                    },
                },
                "required": ["date", "time_start", "time_end"],
            },
        },
    },
    "get_daily_agenda": {
        "type": "function",
        "function": {
            "name": "get_daily_agenda",
            "description": "Obtiene la agenda completa del dia con bloques horarios y notas de preparacion.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {
                        "type": "string",
                        "description": "Fecha a consultar (YYYY-MM-DD, default: hoy)",
                    },
                },
            },
        },
    },
    # Firecrawl - web scraping avanzado (fallback schemas si MCP no disponible)
    "firecrawl_scrape": {
        "type": "function",
        "function": {
            "name": "firecrawl_scrape",
            "description": "Scrapea una URL y retorna el contenido limpio en markdown. Util para leer articulos, paginas gubernamentales, portales de noticias.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "URL a scrapear"},
                    "formats": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Formatos deseados: markdown, html, links",
                    },
                },
                "required": ["url"],
            },
        },
    },
    "firecrawl_search": {
        "type": "function",
        "function": {
            "name": "firecrawl_search",
            "description": "Busca en la web y retorna contenido completo de las paginas encontradas. Mas potente que DuckDuckGo porque retorna el texto completo, no solo snippets.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Consulta de busqueda"},
                    "limit": {"type": "integer", "description": "Numero de resultados (default: 5)"},
                },
                "required": ["query"],
            },
        },
    },
    "firecrawl_extract": {
        "type": "function",
        "function": {
            "name": "firecrawl_extract",
            "description": "Extrae datos estructurados de una pagina web usando un schema. Util para extraer datos de portales gubernamentales, tablas de contratos, etc.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "URL de la pagina"},
                    "prompt": {"type": "string", "description": "Instruccion de que datos extraer"},
                },
                "required": ["url", "prompt"],
            },
        },
    },
    "firecrawl_map": {
        "type": "function",
        "function": {
            "name": "firecrawl_map",
            "description": "Obtiene todas las URLs de un sitio web. Util para descubrir contenido en portales gubernamentales o sitios de noticias.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "URL base del sitio"},
                    "limit": {"type": "integer", "description": "Maximo de URLs a retornar"},
                },
                "required": ["url"],
            },
        },
    },
    # ---- News Tools ----
    "search_news": {
        "type": "function",
        "function": {
            "name": "search_news",
            "description": "Busca noticias recientes en medios colombianos (El Tiempo, Semana, RCN, Caracol, Google News). Util para obtener contexto de prensa.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Termino de busqueda"},
                    "source": {
                        "type": "string",
                        "description": "Fuente especifica (default: all)",
                        "enum": ["all", "eltiempo", "semana", "rcn", "caracol"],
                        "default": "all",
                    },
                    "days": {
                        "type": "integer",
                        "description": "Dias de antiguedad maxima (default: 7)",
                        "default": 7,
                    },
                },
                "required": ["query"],
            },
        },
    },
    # ---- Google Sheets Tools ----
    "read_module": {
        "type": "function",
        "function": {
            "name": "read_module",
            "description": "Lee datos de un modulo legislativo desde Google Sheets (Senado, Camara, Diputados, Concejales, Ediles). Retorna informacion de congresistas/funcionarios.",
            "parameters": {
                "type": "object",
                "properties": {
                    "module": {
                        "type": "string",
                        "description": "Modulo a consultar",
                        "enum": ["SENADO", "CAMARA", "DIPUTADOS", "CONCEJALES", "EDILES"],
                    },
                    "department": {"type": "string", "description": "Filtrar por departamento (opcional)"},
                    "party": {"type": "string", "description": "Filtrar por partido politico (opcional)"},
                    "limit": {"type": "integer", "description": "Maximo de resultados (default: 20)", "default": 20},
                },
                "required": ["module"],
            },
        },
    },
    "search_actor": {
        "type": "function",
        "function": {
            "name": "search_actor",
            "description": "Busca un actor politico por nombre en la base de datos de Google Sheets.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Nombre del actor a buscar"},
                },
                "required": ["name"],
            },
        },
    },
    "get_module_stats": {
        "type": "function",
        "function": {
            "name": "get_module_stats",
            "description": "Obtiene estadisticas de un modulo legislativo (total, por partido, por departamento).",
            "parameters": {
                "type": "object",
                "properties": {
                    "module": {
                        "type": "string",
                        "description": "Modulo a consultar",
                        "enum": ["SENADO", "CAMARA", "DIPUTADOS", "CONCEJALES", "EDILES"],
                    },
                },
                "required": ["module"],
            },
        },
    },
    # ---- Alert Tools ----
    "create_alert": {
        "type": "function",
        "function": {
            "name": "create_alert",
            "description": "Crea una alerta en el sistema para notificar al equipo sobre hallazgos importantes, riesgos o eventos criticos.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Titulo corto de la alerta"},
                    "message": {"type": "string", "description": "Descripcion detallada de la alerta"},
                    "severity": {
                        "type": "string",
                        "description": "Nivel de severidad",
                        "enum": ["info", "warning", "critical"],
                        "default": "info",
                    },
                    "category": {"type": "string", "description": "Categoria de la alerta (general, legal, fiscal, crisis, etc.)", "default": "general"},
                },
                "required": ["title", "message"],
            },
        },
    },
    "get_alerts": {
        "type": "function",
        "function": {
            "name": "get_alerts",
            "description": "Obtiene las alertas recientes del sistema.",
            "parameters": {
                "type": "object",
                "properties": {
                    "limit": {"type": "integer", "description": "Maximo de alertas (default: 20)", "default": 20},
                    "unread_only": {"type": "boolean", "description": "Solo alertas no leidas", "default": False},
                },
                "required": [],
            },
        },
    },
    # ── Astrologia ──
    "ephemeris_natal": {
        "type": "function",
        "function": {
            "name": "ephemeris_natal",
            "description": (
                "Calcula una carta natal completa con posiciones planetarias, casas, aspectos y dignidades. "
                "Requiere fecha de nacimiento (YYYY-MM-DD), hora (HH:MM) y ciudad o coordenadas (lat/lng). "
                "PREFERIR lat/lng si el usuario proporciono ubicacion del dispositivo."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "Fecha de nacimiento formato YYYY-MM-DD"},
                    "time": {"type": "string", "description": "Hora de nacimiento formato HH:MM"},
                    "city": {"type": "string", "description": "Ciudad de nacimiento (opcional si se usan lat/lng)"},
                    "lat": {"type": "number", "description": "Latitud del lugar de nacimiento"},
                    "lng": {"type": "number", "description": "Longitud del lugar de nacimiento"},
                    "tz_str": {"type": "string", "description": "Timezone IANA (ej: America/Bogota)"},
                    "name": {"type": "string", "description": "Nombre de la persona", "default": "Consultante"},
                },
                "required": ["date", "time"],
            },
        },
    },
    "ephemeris_transits": {
        "type": "function",
        "function": {
            "name": "ephemeris_transits",
            "description": (
                "Calcula los transitos planetarios actuales sobre una carta natal. "
                "Muestra aspectos entre planetas en transito y planetas natales, retrogradaciones activas. "
                "PREFERIR lat/lng si el usuario proporciono ubicacion del dispositivo."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "natal_date": {"type": "string", "description": "Fecha de nacimiento formato YYYY-MM-DD"},
                    "natal_time": {"type": "string", "description": "Hora de nacimiento formato HH:MM"},
                    "natal_city": {"type": "string", "description": "Ciudad de nacimiento (opcional si se usan lat/lng)"},
                    "lat": {"type": "number", "description": "Latitud del lugar de nacimiento"},
                    "lng": {"type": "number", "description": "Longitud del lugar de nacimiento"},
                    "tz_str": {"type": "string", "description": "Timezone IANA (ej: America/Bogota)"},
                    "transit_date": {"type": "string", "description": "Fecha del transito YYYY-MM-DD (vacio = hoy)", "default": ""},
                    "name": {"type": "string", "description": "Nombre de la persona", "default": "Consultante"},
                },
                "required": ["natal_date", "natal_time"],
            },
        },
    },
    "ephemeris_synastry": {
        "type": "function",
        "function": {
            "name": "ephemeris_synastry",
            "description": (
                "Calcula la sinastria (compatibilidad) entre dos personas. "
                "Muestra aspectos cruzados entre ambas cartas natales."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "person1_date": {"type": "string", "description": "Fecha nacimiento persona 1 YYYY-MM-DD"},
                    "person1_time": {"type": "string", "description": "Hora nacimiento persona 1 HH:MM"},
                    "person1_city": {"type": "string", "description": "Ciudad nacimiento persona 1"},
                    "person1_name": {"type": "string", "description": "Nombre persona 1"},
                    "person2_date": {"type": "string", "description": "Fecha nacimiento persona 2 YYYY-MM-DD"},
                    "person2_time": {"type": "string", "description": "Hora nacimiento persona 2 HH:MM"},
                    "person2_city": {"type": "string", "description": "Ciudad nacimiento persona 2"},
                    "person2_name": {"type": "string", "description": "Nombre persona 2"},
                },
                "required": ["person1_date", "person1_time", "person1_city", "person1_name",
                             "person2_date", "person2_time", "person2_city", "person2_name"],
            },
        },
    },
    "ephemeris_horary": {
        "type": "function",
        "function": {
            "name": "ephemeris_horary",
            "description": (
                "Genera una carta horaria para el momento actual de la pregunta. "
                "Usada en astrologia horaria para responder preguntas directas (si/no). "
                "PREFERIR lat/lng si el usuario proporciono ubicacion del dispositivo."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "city": {"type": "string", "description": "Ciudad donde se hace la pregunta (opcional si se usan lat/lng)"},
                    "lat": {"type": "number", "description": "Latitud de la ubicacion"},
                    "lng": {"type": "number", "description": "Longitud de la ubicacion"},
                    "tz_str": {"type": "string", "description": "Timezone IANA (ej: America/Bogota)"},
                    "question": {"type": "string", "description": "La pregunta del consultante", "default": ""},
                },
                "required": [],
            },
        },
    },
    "ephemeris_daily": {
        "type": "function",
        "function": {
            "name": "ephemeris_daily",
            "description": (
                "Obtiene las posiciones planetarias actuales, fase lunar, retrogradaciones "
                "y clima astrologico del dia. PREFERIR lat/lng si el usuario proporciono ubicacion."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "city": {"type": "string", "description": "Ciudad de referencia (opcional si se usan lat/lng)", "default": "Bogota"},
                    "lat": {"type": "number", "description": "Latitud de la ubicacion"},
                    "lng": {"type": "number", "description": "Longitud de la ubicacion"},
                    "tz_str": {"type": "string", "description": "Timezone IANA (ej: America/Bogota)"},
                },
                "required": [],
            },
        },
    },
    # ---- RAG Tools (consulta integral de datos del sistema) ----
    "rag_search_news": {
        "type": "function",
        "function": {
            "name": "rag_search_news",
            "description": (
                "Busca noticias y items del monitor de medios. Retorna titulo, fuente, "
                "fecha, resumen y sentimiento. Si no se pasa query, retorna las mas recientes."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Palabras clave de busqueda (opcional)", "default": ""},
                    "days": {"type": "integer", "description": "Dias hacia atras (default: 7)", "default": 7},
                    "limit": {"type": "integer", "description": "Maximo de resultados (default: 10)", "default": 10},
                },
                "required": [],
            },
        },
    },
    "rag_search_social": {
        "type": "function",
        "function": {
            "name": "rag_search_social",
            "description": (
                "Busca comentarios y menciones en redes sociales (Twitter, Instagram, TikTok, "
                "Facebook, noticias). Filtra por plataforma y/o texto."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Palabras clave de busqueda (opcional)", "default": ""},
                    "platform": {"type": "string", "description": "Filtrar por plataforma: twitter, instagram, tiktok, facebook, news (opcional)", "default": ""},
                    "days": {"type": "integer", "description": "Dias hacia atras (default: 7)", "default": 7},
                    "limit": {"type": "integer", "description": "Maximo de resultados (default: 10)", "default": 10},
                },
                "required": [],
            },
        },
    },
    "rag_get_briefs": {
        "type": "function",
        "function": {
            "name": "rag_get_briefs",
            "description": (
                "Obtiene los briefings diarios de inteligencia recientes. Incluye semaforo, "
                "resumen ejecutivo, top noticias y acciones recomendadas."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {"type": "integer", "description": "Dias hacia atras (default: 7)", "default": 7},
                    "limit": {"type": "integer", "description": "Maximo de briefings (default: 5)", "default": 5},
                },
                "required": [],
            },
        },
    },
    "rag_search_profiles": {
        "type": "function",
        "function": {
            "name": "rag_search_profiles",
            "description": (
                "Busca perfiles politicos en la base de datos de OSINT. Busca por nombre, "
                "partido, cargo o temas clave. Retorna influencia, tendencia, riesgo y recomendaciones."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Nombre, partido o tema a buscar (opcional)", "default": ""},
                    "limit": {"type": "integer", "description": "Maximo de perfiles (default: 5)", "default": 5},
                },
                "required": [],
            },
        },
    },
    "rag_get_dashboard_summary": {
        "type": "function",
        "function": {
            "name": "rag_get_dashboard_summary",
            "description": (
                "Genera un snapshot completo del estado actual del sistema: alertas activas, "
                "semaforo, sentimiento en redes, calendario electoral y estadisticas del monitor."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    "rag_search_alerts": {
        "type": "function",
        "function": {
            "name": "rag_search_alerts",
            "description": (
                "Busca alertas del sistema por texto y/o severidad. Incluye alertas de crisis, "
                "legales, fiscales, monitor y briefing."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Palabras clave de busqueda (opcional)", "default": ""},
                    "severity": {"type": "string", "description": "Filtrar por severidad: info, warning, critical (opcional)", "default": ""},
                    "limit": {"type": "integer", "description": "Maximo de alertas (default: 10)", "default": 10},
                },
                "required": [],
            },
        },
    },
    "rag_search_legal_fiscal": {
        "type": "function",
        "function": {
            "name": "rag_search_legal_fiscal",
            "description": (
                "Busca alertas legales y fiscales del sistema. Incluye alertas de riesgo legal, "
                "anomalias en contratos publicos y denuncias fiscales."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Palabras clave de busqueda (opcional)", "default": ""},
                    "type_filter": {"type": "string", "description": "Filtrar por tipo: legal, fiscal, o vacio para ambos", "default": ""},
                    "limit": {"type": "integer", "description": "Maximo de resultados (default: 10)", "default": 10},
                },
                "required": [],
            },
        },
    },
    "rag_search_interviews": {
        "type": "function",
        "function": {
            "name": "rag_search_interviews",
            "description": (
                "Busca entrevistas de YouTube ya analizadas para uno o todos los candidatos. "
                "Retorna posiciones politicas, promesas, ataques a oponentes, contradicciones, "
                "tono y nivel de agresividad. Usa esta tool cuando el usuario pregunte por lo "
                "que un candidato ha dicho, prometido o atacado en entrevistas."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "candidate": {"type": "string", "description": "Slug del candidato (ej: 'paloma_valencia', 'ivan_cepeda', 'miguel_uribe'). Vacio = todos.", "default": ""},
                    "query": {"type": "string", "description": "Palabras clave a buscar dentro del contenido de las entrevistas (opcional)", "default": ""},
                    "limit": {"type": "integer", "description": "Maximo de entrevistas (default: 5)", "default": 5},
                },
                "required": [],
            },
        },
    },
}

# Mapeo: nombre de "servidor" MCP -> herramientas que contiene
# Esto permite que los YAML de agentes sigan usando tools: [web_search, file_reader]
SERVER_TOOLS: dict[str, list[str]] = {
    # derecho_rag externo (Plan v1.1 — Fase 0.5, corpus juridico Atlas)
    "derecho_rag": ["derecho_rag_search", "derecho_rag_health"],
    "derecho_rag_search": ["derecho_rag_search"],   # alias para listing directo
    # KB Universal (Plan v1.1 — Fase 0)
    "knowledge_base": ["kb_search"],
    "kb_search": ["kb_search"],   # alias para YAMLs que listen `kb_search` directo
    "web_search": ["web_search"],
    "file_reader": ["read_file", "list_documents"],
    # Catalogo de agentes (usado por platform_guide para responder
    # preguntas sobre cuantos agentes hay, que hace cada uno, como activarlos).
    "platform_catalog": ["list_agents"],
    "google_trends": ["google_trends", "google_trends_related", "google_trending"],
    "visualization": ["generate_chart"],
    "memory": ["save_memory"],
    # Generación de documentos descargables
    "document_generator": ["generar_documento"],  # universal (inyectado a todos)
    "legal_drafting": ["generar_tutela"],          # solo agentes jurídicos
    "whatsapp": ["whatsapp_send_text", "whatsapp_send_poll", "whatsapp_check_number", "whatsapp_group_info"],
    "compliance": ["whatsapp_compliance_check"],
    "social_media": [
        "social_search", "social_get_comments", "social_analyze_sentiment",
        "social_generate_response", "social_get_pending", "social_get_stats",
        "social_get_candidates_comparison",
    ],
    "youtube": [
        "youtube_search_comments", "youtube_video_comments",
        "youtube_post_reply", "youtube_video_stats",
    ],
    "meta": [
        "facebook_page_comments", "facebook_reply_comment",
        "instagram_media_comments", "instagram_reply_comment",
    ],
    "linkedin": [
        "linkedin_search_posts", "linkedin_post_comments", "linkedin_profile_info",
    ],
    "fiscal": [
        "secop_search_contracts", "secop_contract_detail", "secop_contractor_history",
        "secop_recent_contracts", "datos_gov_query",
        "fiscal_alert_create", "fiscal_get_alerts", "fiscal_get_stats",
        "fiscal_generate_report", "fiscal_cross_reference",
        # DIAN / facturación electrónica / sanciones
        "dian_validate_nit", "dian_consult_cufe", "dian_consult_rut",
        "dian_check_sanctions", "dian_parse_ubl",
        # Orquestación fiscal+jurídico
        "fiscal_legal_check", "candidate_fiscal_footprint",
    ],
    # Subset read-only para agentes jurídicos: pueden VER datos vivos
    # SECOP+DIAN pero no crear alertas ni reportes (eso es atribución de
    # fiscal_control).
    "fiscal_read": [
        "secop_search_contracts", "secop_contract_detail", "secop_contractor_history",
        "secop_recent_contracts", "datos_gov_query",
        "fiscal_get_alerts", "fiscal_get_stats", "fiscal_cross_reference",
        "dian_validate_nit", "dian_consult_cufe", "dian_consult_rut",
        "dian_check_sanctions", "dian_parse_ubl",
        "candidate_fiscal_footprint",
    ],
    "legal_monitor": [
        "legal_search", "legal_get_alerts", "legal_risk_summary",
        "legal_draft_communication", "legal_case_status",
    ],
    "strategy": [
        "get_strategy_directives", "publish_strategy", "get_daily_inputs",
    ],
    "content": [
        "create_draft_post", "get_content_calendar",
    ],
    "crisis": [
        "crisis_history", "crisis_register",
    ],
    "video": [
        "create_video_brief", "get_weekly_video_plan", "get_trending_hooks",
        "generate_image", "generate_video_scenes",
    ],
    "calendar": [
        "get_upcoming_events", "create_event", "check_conflicts", "get_daily_agenda",
    ],
    "firecrawl": [
        "firecrawl_scrape", "firecrawl_search", "firecrawl_extract", "firecrawl_map",
    ],
    "news": ["search_news"],
    "google_sheets": ["read_module", "search_actor", "get_module_stats"],
    "reports": ["fiscal_generate_report"],
    "alerts": ["create_alert", "get_alerts", "alerts_get_stats"],
    "ephemeris_calculate": [
        # Legacy v4 (mantienen firma actual)
        "ephemeris_natal", "ephemeris_transits", "ephemeris_synastry",
        "ephemeris_horary", "ephemeris_daily",
        # v5 ─ 17 nuevas tools: sinastría avanzada, tradicional, partes árabes,
        # estrellas fijas, patrones, VOC, horas planetarias, horaria completa,
        # tránsitos timeline, eclipses, progresiones, retornos, mundano.
        "ephemeris_relationship_score", "ephemeris_house_overlay",
        "ephemeris_composite", "ephemeris_compare_subjects",
        "ephemeris_progressions", "ephemeris_planetary_return",
        "ephemeris_eclipses",
        "ephemeris_traditional", "ephemeris_patterns",
        "ephemeris_arabic_parts", "ephemeris_fixed_stars",
        "ephemeris_void_of_course", "ephemeris_planetary_hours",
        "ephemeris_horary_full",
        "ephemeris_country_chart", "ephemeris_cardinal_ingress",
        "ephemeris_mundane_climate",
    ],
    "rag": [
        "rag_search_news", "rag_search_social", "rag_get_briefs",
        "rag_search_profiles", "rag_get_dashboard_summary",
        "rag_search_alerts", "rag_search_legal_fiscal",
        "rag_search_interviews",
    ],
}


def get_tools_schema(tool_server_names: list[str]) -> list[dict]:
    """Retorna schemas OpenAI function-calling para los servers solicitados (nativos + MCP)."""
    # Inyección universal de generación de documentos: cualquier agente con tools
    # puede producir un .docx descargable sin editar su YAML. Los agentes jurídicos
    # (identificados por tener acceso al corpus `derecho_rag`) además reciben la
    # herramienta especializada de tutela.
    effective = list(tool_server_names)
    if "document_generator" not in effective:
        effective.append("document_generator")
    if "derecho_rag" in effective and "legal_drafting" not in effective:
        effective.append("legal_drafting")

    schemas = []
    for server_name in effective:
        # 1. Tools nativas
        tool_names = SERVER_TOOLS.get(server_name, [])
        for name in tool_names:
            if name in TOOL_SCHEMAS:
                schemas.append(TOOL_SCHEMAS[name])

        # 2. Tools MCP (si el server_name coincide con un MCP server registrado)
        if _mcp_manager:
            mcp_schemas = _mcp_manager.get_openai_tools_schema([server_name])
            schemas.extend(mcp_schemas)

    return schemas


# ---- Implementaciones ----

async def _web_search(arguments: dict) -> str:
    """Búsqueda web multi-provider OSS con source scoring + enriquecimiento.

    Cadena de fallback: Google News RSS → Bing → Brave → DDG (cuando vuelva).
    Implementación en clients/web_search_client.py — esta función sólo
    formatea para los agentes con scoring por fuente y nota de actualidad.
    """
    from clients.web_search_client import safe_search

    query = arguments.get("query", "")
    max_results = int(arguments.get("max_results", 8))
    if not query:
        return "Error: se requiere una consulta de busqueda."

    # Enriquecer con contexto geográfico si la query no lo tiene.
    query_lower = query.lower()
    _GEO_TERMS = {"colombia", "colombian", "bogota", "medellin", "cali", "barranquilla",
                   "paloma valencia", "petro", "uribe", "centro democratico"}
    if not any(term in query_lower for term in _GEO_TERMS) and "global" not in query_lower:
        query = f"{query} Colombia"

    try:
        results = await safe_search(query, max_results=max_results)
        if not results:
            # Reintentar sin acentos por si la cadena rebotó por encoding
            clean_query = _NON_WORD_RE.sub("", query)
            if clean_query != query:
                results = await safe_search(clean_query, max_results=max_results)
        if not results:
            return f"No se encontraron resultados para: '{query}' (todos los providers degradados)."

        # Filtrar spam / páginas de login.
        filtered = []
        for r in results:
            blob = ((r.get("title") or "") + " " + (r.get("snippet") or "")).lower()
            if not _SPAM_PATTERN.search(blob):
                filtered.append(r)
        results = filtered if filtered else results[:max_results]

        # Source scoring + formato.
        scored = []
        for r in results:
            title = r.get("title", "Sin titulo")
            body = r.get("snippet", "")
            href = r.get("url", "")
            provider = r.get("provider", "")
            label, score = _score_source(href)
            scored.append(
                (score, f"[{label}] **{title}**\n{body}\nURL: {href}\n_(via {provider})_\n")
            )
        scored.sort(key=lambda x: x[0], reverse=True)
        formatted = [text for _, text in scored]
        if not formatted:
            return f"No se encontraron resultados relevantes para: '{query}'"
        result_text = "\n---\n".join(formatted)
        result_text += (
            "\n\n---\n"
            "NOTA: Verifica la actualidad de cada resultado antes de citarlo como reciente."
        )
        return result_text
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


# ---- Catalogo de agentes (para platform_guide) ----

# Sinonimos en lenguaje natural -> nombre de division friendly.
# Mapeamos lo que el usuario podria escribir a la cadena que aparece en
# division_name del YAML (o un substring). Si el usuario escribe algo no
# mapeado, hacemos match parcial contra division_name directo.
_AGENT_AREA_SYNONYMS: dict[str, list[str]] = {
    "juridico y legal": [
        "juridico", "jurídico", "legal", "derecho", "abogado", "abogados", "leyes",
    ],
    "salud integral": [
        "salud", "medico", "médico", "medicina", "wearable", "wearables",
    ],
    "manejo de crisis y testing": [
        "crisis", "emergencia", "incidente", "incidentes", "war room emergencia",
    ],
    "soporte y war room": [
        "soporte", "war room", "analisis", "análisis", "cerebro", "investigacion",
        "investigación", "reporte", "reportes", "brief", "ejecutivo", "agenda",
        "calendario", "fiscal", "secop",
    ],
    "contexto y relaciones publicas": [
        "redes", "redes sociales", "social", "contenido", "video", "videos",
        "whatsapp", "comunicacion", "comunicación", "relaciones publicas",
        "relaciones públicas", "rrpp", "cultural", "entrevista", "entrevistas",
        "youtube", "perfil", "perfilamiento", "osint",
    ],
    "paid media": [
        "paid", "paid media", "pauta", "publicidad", "ads", "anuncios",
        "campaña pagada", "google ads", "meta ads",
    ],
    "producto y estrategia": [
        "producto", "estrategia", "tendencias", "trends", "feedback",
        "retroalimentacion", "retroalimentación", "nudge", "conducta",
        "conductual", "behavioral",
    ],
}


def _normalize_text(s: str) -> str:
    """Quita acentos y baja a minusculas para match flexible."""
    import unicodedata
    if not s:
        return ""
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.lower().strip()


def _match_area_filter(area_query: str, division_name: str) -> bool:
    """Decide si el filtro 'area' del usuario calza con la division del agente."""
    if not area_query:
        return True
    aq = _normalize_text(area_query)
    dn = _normalize_text(division_name)
    if aq in dn:
        return True
    # Mapeo por sinonimos
    for canonical, syns in _AGENT_AREA_SYNONYMS.items():
        if any(_normalize_text(syn) in aq or aq in _normalize_text(syn) for syn in syns):
            if canonical in dn:
                return True
    return False


def _activation_examples(agent) -> list[str]:
    """Construye 1-2 ejemplos de prompt para activar el agente en el chat."""
    examples: list[str] = []
    quick = getattr(agent, "quick_actions", []) or []
    for qa in quick[:2]:
        prompt = (qa.get("prompt") or "").strip() if isinstance(qa, dict) else ""
        if prompt:
            examples.append(prompt)
    if not examples:
        # Fallback generico apoyandose en el nombre del agente
        examples.append(
            f"Ayudame con un tema de {agent.name.lower()}."
        )
    return examples


async def _list_agents(arguments: dict) -> str:
    """Devuelve el catalogo amigable de agentes para el usuario final.

    NO expone informacion tecnica (tools internas, modelos, IDs internos,
    config de thinking). Solo: nombre, area, que hace, como activarlo.

    Filtros opcionales:
    - area: nombre amigable o sinonimo de la division (ej "juridico", "crisis")
    - tema: palabra clave que se busca en nombre + descripcion
    """
    import json as _json

    # Import diferido para evitar ciclo (app.py importa core.tools).
    # Acceso por atributo en cada call: si se hace `from app import orchestrator`
    # se captura el valor en el momento del import (probablemente None antes
    # del startup). Con `app.orchestrator` siempre leemos el actual.
    try:
        import app as _app_module
        _orch = getattr(_app_module, "orchestrator", None)
    except Exception as e:
        return f"[ERROR_CATALOGO] No fue posible acceder al catalogo de agentes: {e}"

    if _orch is None:
        return (
            "[ERROR_CATALOGO] El orquestador aun no esta inicializado. "
            "Reintenta en unos segundos."
        )

    area = (arguments or {}).get("area", "") or ""
    tema = (arguments or {}).get("tema", "") or ""
    tema_norm = _normalize_text(tema)

    all_agents = _orch.get_all_agents()
    total_cargados = len(all_agents)

    # Agrupar por division_name friendly (no por id de division)
    grouped: dict[str, list] = {}
    for ag in all_agents:
        # Filtro por area
        div_label = (
            ag.division_name
            or ag.division.replace("_", " ").title()
        )
        if not _match_area_filter(area, div_label):
            continue
        # Filtro por tema
        if tema_norm:
            blob = _normalize_text(f"{ag.name} {ag.description}")
            if tema_norm not in blob:
                continue
        grouped.setdefault(div_label, []).append(ag)

    if not grouped:
        return _json.dumps({
            "total_agentes_en_plataforma": total_cargados,
            "resultados_filtrados": 0,
            "filtros_aplicados": {"area": area or None, "tema": tema or None},
            "mensaje": (
                "No se encontraron agentes que coincidan con los filtros. "
                "Sugiere al usuario probar sin filtros o con un termino mas amplio."
            ),
        }, ensure_ascii=False, indent=2)

    divisiones_payload = []
    total_filtrados = 0
    for div_label, items in grouped.items():
        items_sorted = sorted(items, key=lambda a: a.name.lower())
        agentes = []
        for ag in items_sorted:
            agentes.append({
                "nombre": ag.name,
                "emoji": ag.emoji,
                "que_hace": ag.description or "Sin descripcion disponible.",
                "como_activar": [
                    f"Selecciona '{ag.name}' en el panel lateral de agentes "
                    f"(seccion '{div_label}') para chatear directo con el.",
                    "O escribe tu pregunta en el chat unificado y el sistema "
                    "lo enrutara automaticamente.",
                ],
                "ejemplos_de_prompt": _activation_examples(ag),
            })
        total_filtrados += len(items_sorted)
        divisiones_payload.append({
            "area": div_label,
            "cantidad": len(items_sorted),
            "agentes": agentes,
        })

    divisiones_payload.sort(key=lambda d: d["area"].lower())

    payload = {
        "total_agentes_en_plataforma": total_cargados,
        "total_areas": len(divisiones_payload),
        "resultados_filtrados": total_filtrados,
        "filtros_aplicados": {"area": area or None, "tema": tema or None},
        "instrucciones_para_responder": (
            "Presenta esta informacion al usuario en lenguaje natural y amigable. "
            "No menciones IDs internos, modelos de IA, ni configuracion tecnica. "
            "Si el usuario pregunto cuantos hay, da el total. Si pregunto por un area, "
            "agrupa por area. Incluye 1-2 ejemplos de prompt para que sepa como pedirle al agente."
        ),
        "areas": divisiones_payload,
    }
    return _json.dumps(payload, ensure_ascii=False, indent=2)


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
    """Búsqueda web sincrona — wrapper sobre safe_search OSS para callers sync."""
    import asyncio as _asyncio
    from clients.web_search_client import safe_search
    try:
        try:
            _asyncio.get_running_loop()
            return []  # caller debe usar await safe_search() directo
        except RuntimeError:
            pass
        results = _asyncio.run(safe_search(query, max_results=max_results))
        return [
            {"title": r.get("title", ""), "body": r.get("snippet", ""), "href": r.get("url", "")}
            for r in results
        ]
    except Exception:
        return []


async def _trends_fallback_search(keywords: list[str], geo: str, error_detail: str) -> str:
    """Fallback: busca info de tendencias via DuckDuckGo cuando Google Trends API falla."""
    geo_name = _GEO_NAMES.get(geo, geo or "Global")
    query = f"tendencias busqueda Google {' vs '.join(keywords)} {geo_name}"
    loop = asyncio.get_running_loop()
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
    loop = asyncio.get_running_loop()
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
        loop = asyncio.get_running_loop()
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

    # Fallback 1: SerpApi (mas estable que pytrends)
    if SerpApiSearch and SERPAPI_KEY:
        try:
            loop = asyncio.get_running_loop()
            def _serpapi_trends():
                params = {
                    "engine": "google_trends",
                    "q": ",".join(keywords),
                    "geo": geo,
                    "date": "today 3-m",
                    "api_key": SERPAPI_KEY,
                }
                search = SerpApiSearch(params)
                return search.get_dict()
            result = await loop.run_in_executor(None, _serpapi_trends)
            interest = result.get("interest_over_time", {})
            timeline = interest.get("timeline_data", [])
            if timeline:
                lines = [f"## Google Trends (via SerpApi): {', '.join(keywords)}"]
                lines.append(f"Region: {geo or 'Global'}\n")
                for point in timeline[-10:]:
                    date = point.get("date", "?")
                    values = []
                    for val in point.get("values", []):
                        values.append(f"{val.get('query', '?')}: {val.get('value', '?')}")
                    lines.append(f"{date} | {' | '.join(values)}")
                return "\n".join(lines)
        except Exception:
            pass

    # Fallback 2: busqueda web cuando Google Trends API no responde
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
            if keyword in related and related[keyword]:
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
    loop = asyncio.get_running_loop()

    try:
        if TrendsRSS is None:
            raise ImportError("pytrends-modern no instalado")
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
    """Genera una grafica interactiva a partir de datos estructurados del agente.
    Acepta tanto chart_type/labels/datasets (nuestro schema) como type/data
    (Chart.js nativo) para robustez si el LLM confunde formatos."""
    # Soporte de ambos formatos (por si el LLM usa type en vez de chart_type)
    chart_type = arguments.get("chart_type") or arguments.get("type") or "bar"
    title = arguments.get("title", "Grafica")
    # Formato A: labels/datasets al top-level (schema tool)
    labels = arguments.get("labels", [])
    datasets = arguments.get("datasets", [])
    # Formato B: Chart.js nativo {data: {labels, datasets}}
    if not labels and isinstance(arguments.get("data"), dict):
        labels = arguments["data"].get("labels", [])
        datasets = arguments["data"].get("datasets", [])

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


async def _save_memory(arguments: dict, agent_id: str, user_id: str = "") -> str:
    """Guarda un recuerdo persistente para el agente + usuario.

    AISLAMIENTO POR USUARIO (fix 2026-05): cada memoria queda particionada
    por (agent_id, user_id). Sin esto, todos los usuarios compartían las
    memorias del agente — fuga de privacidad. Si user_id no llega
    (caller legacy), se guarda con LEGACY_USER_ID y se loggea warning.
    """
    if not agent_id:
        return "Error: no se pudo identificar el agente."
    content = arguments.get("content", "").strip()
    category = arguments.get("category", "general")
    if not content:
        return "Error: se requiere contenido para guardar."
    await add_memory(agent_id, content, category, user_id=user_id or None)
    return f"Memoria guardada exitosamente: [{category}] {content}"


# ---- WhatsApp Tool Implementations ----

async def _whatsapp_send_text(arguments: dict) -> str:
    """Envia un mensaje de texto por WhatsApp via Evolution API."""
    phone = arguments.get("phone", "").strip()
    message = arguments.get("message", "").strip()
    instance_name = arguments.get("instance_name", "")

    if not phone or not message:
        return "Error: se requiere phone y message."

    # Compliance check
    compliance = await compliance_gate(message, "agent_tool")
    if compliance.get("verdict") == "RECHAZADO":
        return (
            f"MENSAJE BLOQUEADO por compliance legal.\n"
            f"Veredicto: {compliance.get('verdict')}\n"
            f"Razon: {compliance.get('reason')}\n"
            f"Sugerencias: {compliance.get('suggestions')}"
        )

    if not instance_name:
        # Use first available instance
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
        save_audit_entry(
            user_id="agent",
            instance=instance_name,
            recipient=phone,
            message_type="text",
            message_content=message,
            compliance_verdict=compliance.get("verdict", "APROBADO"),
            compliance_reason=compliance.get("reason", ""),
            feature="agent_tool",
        )
        return f"Mensaje enviado exitosamente a {phone}."
    except Exception as e:
        return f"Error enviando mensaje: {str(e)}"


async def _whatsapp_send_poll(arguments: dict) -> str:
    """Envia una encuesta nativa de WhatsApp."""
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

        # Save poll record
        poll_id = result.get("key", {}).get("id", str(uuid.uuid4())[:8])
        create_poll_record(poll_id, question, options, [recipient], "agent")

        return f"Encuesta enviada exitosamente a {recipient}. ID: {poll_id}"
    except Exception as e:
        return f"Error enviando encuesta: {str(e)}"


async def _whatsapp_check_number(arguments: dict) -> str:
    """Verifica si un numero tiene WhatsApp."""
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

        return (
            f"Grupo: {name}\n"
            f"Miembros: {size}\n"
            f"Descripcion: {desc}\n"
            f"JID: {group_jid}"
        )
    except Exception as e:
        return f"Error obteniendo info del grupo: {str(e)}"


async def _whatsapp_compliance_check(arguments: dict) -> str:
    """Evalua un mensaje contra normativa electoral colombiana."""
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


# ---- Social Media Tool Implementations ----

async def _social_search(arguments: dict) -> str:
    """Busca menciones en redes sociales via DuckDuckGo con filtro site:."""
    query = arguments.get("query", "")
    platform = arguments.get("platform", "all")
    max_results = arguments.get("max_results", 10)

    if not query:
        return "Error: se requiere una consulta de busqueda."
    if DDGS is None:
        return "Error: paquete 'ddgs' no instalado."

    platforms = [platform] if platform != "all" else list(PLATFORM_SITES.keys())
    all_results = []
    loop = asyncio.get_running_loop()

    for plat in platforms:
        site_filter = PLATFORM_SITES.get(plat, "")
        full_query = f'{site_filter} "{query}"'

        try:
            results = await loop.run_in_executor(
                None, _sync_web_search, full_query, max_results
            )
        except Exception:
            results = []

        for r in results:
            url = r.get("href", "")
            title = r.get("title", "Sin titulo")
            body = r.get("body", "")
            text = f"{title} {body}".strip()

            # Sentiment analysis
            sentiment = {"label": "NEU", "scores": {}}
            if sm_analyze_sentiment:
                sentiment = sm_analyze_sentiment(text)

            label_map = {"POS": "positivo", "NEG": "negativo", "NEU": "neutro"}
            label = label_map.get(sentiment["label"], "neutro")

            all_results.append(
                f"[{plat.upper()}] **{title}**\n"
                f"{body}\n"
                f"Sentimiento: {label} ({sentiment['label']})\n"
                f"URL: {url}\n"
            )

    if not all_results:
        return f"No se encontraron menciones de '{query}' en redes sociales."

    header = f"## Menciones de '{query}' en redes sociales ({len(all_results)} resultados)\n"
    return header + "\n---\n".join(all_results)


async def _social_get_comments(arguments: dict) -> str:
    """Obtiene comentarios almacenados con filtros."""
    if sm_get_comments is None:
        return "Error: modulo social_media_storage no disponible."

    platform = arguments.get("platform", "all")
    sentiment = arguments.get("sentiment", "all")
    days = arguments.get("days", 7)
    limit = arguments.get("limit", 30)

    comments = sm_get_comments(days=days, platform=platform, sentiment=sentiment, limit=limit)

    if not comments:
        return f"No hay comentarios almacenados (ultimos {days} dias, plataforma: {platform}, sentimiento: {sentiment})."

    # Estadisticas
    pos = sum(1 for c in comments if c.get("sentiment") == "positive")
    neg = sum(1 for c in comments if c.get("sentiment") == "negative")
    neu = sum(1 for c in comments if c.get("sentiment") == "neutral")
    total = len(comments)

    lines = [
        f"## Comentarios de redes sociales ({total} resultados)",
        f"Periodo: ultimos {days} dias | Plataforma: {platform} | Filtro: {sentiment}",
        f"Sentimiento: {pos} positivos ({pos/total*100:.0f}%), "
        f"{neg} negativos ({neg/total*100:.0f}%), "
        f"{neu} neutros ({neu/total*100:.0f}%)\n",
    ]

    for c in comments[:limit]:
        plat = c.get("platform", "?").upper()
        sent = {"positive": "+", "negative": "-", "neutral": "~"}.get(c.get("sentiment", ""), "?")
        author = c.get("author", "desconocido")
        text = c.get("text", "")[:200]
        url = c.get("url", "")
        cid = c.get("id", "")
        lines.append(f"[{sent}] [{plat}] @{author}: {text}")
        if url:
            lines.append(f"   URL: {url} | ID: {cid}")
        lines.append("")

    return "\n".join(lines)


async def _social_analyze_sentiment(arguments: dict) -> str:
    """Analiza sentimiento de multiples textos."""
    texts = arguments.get("texts", [])
    include_details = arguments.get("include_details", False)

    if not texts:
        return "Error: se requiere al menos un texto."
    texts = texts[:50]

    if analyze_batch_sentiment is None:
        return "Error: modulo social_media_handler no disponible."

    results = analyze_batch_sentiment(texts)

    # Estadisticas agregadas
    labels = [r["label"] for r in results]
    pos = labels.count("POS")
    neg = labels.count("NEG")
    neu = labels.count("NEU")
    total = len(labels)

    lines = [
        f"## Analisis de Sentimiento ({total} textos)",
        f"Positivos: {pos} ({pos/total*100:.0f}%)",
        f"Negativos: {neg} ({neg/total*100:.0f}%)",
        f"Neutros: {neu} ({neu/total*100:.0f}%)\n",
    ]

    if include_details:
        label_map = {"POS": "POSITIVO", "NEG": "NEGATIVO", "NEU": "NEUTRO"}
        lines.append("### Detalle por texto:")
        for i, (text, result) in enumerate(zip(texts, results), 1):
            preview = text[:100] + ("..." if len(text) > 100 else "")
            label = label_map.get(result["label"], "NEUTRO")
            scores = result.get("scores", {})
            lines.append(
                f"{i}. [{label}] \"{preview}\"\n"
                f"   POS: {scores.get('POS', 0):.2f} | "
                f"NEG: {scores.get('NEG', 0):.2f} | "
                f"NEU: {scores.get('NEU', 0):.2f}"
            )

    return "\n".join(lines)


async def _social_generate_response(arguments: dict) -> str:
    """Genera una respuesta y la envia a la cola de aprobacion."""
    comment_id = arguments.get("comment_id", "")
    reply_text = arguments.get("reply_text", "")
    alternative_text = arguments.get("alternative_text", "")
    justification = arguments.get("justification", "")
    risk_level = arguments.get("risk_level", "medium")

    if not reply_text:
        return "Error: se requiere reply_text."

    # Buscar el comentario original
    original_comment = {}
    if comment_id and sm_get_comments:
        comments = sm_get_comments(days=30, limit=200)
        for c in comments:
            if c.get("id") == comment_id:
                original_comment = c
                break

    # Compliance check
    compliance_result = {"verdict": "NO_CHECK", "reason": "Compliance no disponible"}
    if compliance_gate:
        compliance_result = await compliance_gate(reply_text, "social_media")

    if compliance_result.get("verdict") == "RECHAZADO":
        return (
            f"RESPUESTA BLOQUEADA por compliance legal.\n"
            f"Veredicto: {compliance_result.get('verdict')}\n"
            f"Razon: {compliance_result.get('reason')}\n"
            f"Sugerencias: {compliance_result.get('suggestions', '')}"
        )

    # Encolar respuesta
    if queue_response is None:
        return "Error: modulo social_media_handler no disponible."

    result = await queue_response(
        original_comment=original_comment,
        reply_text=reply_text,
        alternative_text=alternative_text,
        justification=justification,
        risk_level=risk_level,
        compliance_result=compliance_result,
    )

    status = result.get("status", "unknown")
    if status == "pending":
        return (
            f"Respuesta enviada a cola de aprobacion humana.\n"
            f"ID: {result.get('id')}\n"
            f"Compliance: {compliance_result.get('verdict')}\n"
            f"Riesgo: {risk_level}\n"
            f"Texto: {reply_text}"
        )
    elif status == "auto_approved":
        return (
            f"Respuesta APROBADA automaticamente (aprobacion humana desactivada).\n"
            f"Compliance: {compliance_result.get('verdict')}\n"
            f"Texto: {reply_text}"
        )
    else:
        return f"Estado de respuesta: {status}. Compliance: {compliance_result.get('verdict')}"


def _social_get_pending() -> str:
    """Lista respuestas pendientes de aprobacion."""
    if sm_get_pending is None:
        return "Error: modulo social_media_storage no disponible."

    pending = sm_get_pending()
    if not pending:
        return "No hay respuestas pendientes de aprobacion."

    lines = [f"## Respuestas Pendientes ({len(pending)})\n"]
    for r in pending:
        comment = r.get("original_comment", {})
        lines.append(
            f"**ID: {r.get('id')}** | Riesgo: {r.get('risk_level', '?')}\n"
            f"Comentario original [{comment.get('platform', '?')}]: "
            f"{comment.get('text', '?')[:100]}\n"
            f"Respuesta propuesta: {r.get('proposed_reply', '')[:200]}\n"
            f"Compliance: {r.get('compliance_verdict', '?')}\n"
        )
    return "\n---\n".join(lines)


async def _social_get_stats(arguments: dict) -> str:
    """Obtiene estadisticas de sentimiento del UNIVERSO completo.
    Usa count_documents + $facet aggregation en Mongo — NO carga documentos.
    Soporta filtro por candidato (slug)."""
    days = int(arguments.get("days", 7))
    platform = arguments.get("platform", "all")
    candidate = arguments.get("candidate", "all")

    # Path primary: usar el agregado del universo
    if sm_get_stats_async is not None:
        try:
            stats = await sm_get_stats_async(
                days=days, platform=platform, candidate=candidate,
            )
            total = stats.get("total", 0)
            if total == 0:
                return f"No hay datos de redes sociales (ultimos {days} dias, candidate={candidate})."
            pos = stats.get("positive", 0)
            neg = stats.get("negative", 0)
            neu = stats.get("neutral", 0)
            crisis = stats.get("crisis", 0)
            by_platform = stats.get("by_platform", {})
            by_source_type = stats.get("by_source_type", {})

            lines = [
                f"## Estadisticas de Redes Sociales (ventana: {days} dias" + (f", candidato: {candidate}" if candidate != "all" else "") + ")",
                f"**Total menciones (universo):** {total:,}",
                f"**Positivas:** {pos:,} ({pos*100//max(1,total)}%)",
                f"**Negativas:** {neg:,} ({neg*100//max(1,total)}%)",
                f"**Neutras:** {neu:,} ({neu*100//max(1,total)}%)",
                f"**Crisis detectadas:** {crisis:,}\n",
                "### Por plataforma:",
            ]
            for plat, n in sorted(by_platform.items(), key=lambda x: -x[1]):
                lines.append(f"- **{plat}**: {n:,} menciones")
            if by_source_type:
                lines.append("\n### Por tipo de fuente:")
                for st, n in sorted(by_source_type.items(), key=lambda x: -x[1]):
                    lines.append(f"- **{st}**: {n:,}")
            return "\n".join(lines)
        except Exception as e:
            # Fallback al path legacy abajo si algo falla con Mongo
            pass

    # Fallback legacy: contar desde comments (capeado, menos preciso)
    if sm_get_comments is None:
        return "Error: modulo social_media_storage no disponible."
    comments = sm_get_comments(days=days, platform=platform, limit=2000)
    if not comments:
        return f"No hay datos de redes sociales (ultimos {days} dias)."
    total = len(comments)
    pos = sum(1 for c in comments if c.get("sentiment") == "positive")
    neg = sum(1 for c in comments if c.get("sentiment") == "negative")
    neu = sum(1 for c in comments if c.get("sentiment") == "neutral")
    crisis = sum(1 for c in comments if c.get("is_crisis"))
    by_platform = {}
    for c in comments:
        p = c.get("platform", "unknown")
        by_platform.setdefault(p, {"total": 0})
        by_platform[p]["total"] += 1

    lines = [
        f"## Estadisticas de Redes Sociales (ultimos {days} dias) — modo fallback",
        f"Total menciones (muestra): {total}",
        f"Positivas: {pos} ({pos*100//max(1,total)}%)",
        f"Negativas: {neg} ({neg*100//max(1,total)}%)",
        f"Neutras: {neu} ({neu*100//max(1,total)}%)",
        f"Alertas de crisis: {crisis}\n",
        "### Por plataforma:",
    ]
    for plat, stats in sorted(by_platform.items()):
        lines.append(f"- **{plat}**: {stats['total']} menciones")

    # Historial de sentimiento
    if get_sentiment_history:
        history = get_sentiment_history(days=days)
        if history:
            lines.append("\n### Historial diario:")
            for day in history[-10:]:
                d = day.get("date", "?")
                lines.append(
                    f"- {d}: +{day.get('positive', 0)} "
                    f"-{day.get('negative', 0)} "
                    f"~{day.get('neutral', 0)}"
                )

    return "\n".join(lines)


async def _social_get_candidates_comparison(arguments: dict) -> str:
    """Tabla comparativa por candidato (menciones, sentimiento, alcance, engagement)."""
    days = int(arguments.get("days", 14))

    if sm_get_by_candidate_async is None:
        return "Error: módulo de agregación por candidato no disponible."

    try:
        rows = await sm_get_by_candidate_async(days=days)
    except Exception as e:
        return f"Error consultando comparativa: {e}"

    labels = {
        "clara_lopez": "Clara López", "oscar_lizcano": "Óscar Lizcano",
        "raul_botero": "Raúl Botero", "miguel_uribe": "Miguel Uribe",
        "sondra_macollins": "Sondra Macollins", "ivan_cepeda": "Iván Cepeda",
        "abelardo_espriella": "Abelardo de la Espriella", "claudia_lopez": "Claudia López",
        "paloma_valencia": "Paloma Valencia", "sergio_fajardo": "Sergio Fajardo",
        "roy_barreras": "Roy Barreras", "pipe_cordoba": "Pipe Córdoba",
    }
    KNOWN = set(labels.keys())

    candidates = [r for r in rows if r.get("candidate_id") in KNOWN]
    candidates.sort(key=lambda r: r.get("total", 0), reverse=True)

    if not candidates:
        return f"No hay datos de candidatos presidenciales en los ultimos {days} dias."

    lines = [
        f"## Comparativa de candidatos — últimos {days} días",
        "",
        f"{'Candidato':<28s} {'Menciones':>10s} {'%Pos':>7s} {'%Neg':>7s} {'Alcance':>12s} {'Engagement':>11s}  Top",
        "─" * 95,
    ]
    for r in candidates:
        name = labels.get(r["candidate_id"], r["candidate_id"])
        total = r.get("total", 0)
        pos_pct = r.get("pos_pct", 0)
        neg_pct = r.get("neg_pct", 0)
        reach = r.get("reach_total", 0)
        eng = r.get("engagement_total", 0)
        top = r.get("top_platform", "-")
        crisis = r.get("crisis", 0)
        crisis_flag = f" ⚠️{crisis}" if crisis > 0 else ""
        lines.append(
            f"{name:<28s} {total:>10,} {pos_pct:>6.1f}% {neg_pct:>6.1f}% {reach:>12,} {eng:>11,}  {top}{crisis_flag}"
        )
    lines.append("")
    lines.append(f"**Total candidatos activos:** {len(candidates)} de 12 conocidos.")
    lines.append("⚠️ = crisis detectadas en ventana")
    return "\n".join(lines)


async def _alerts_get_stats(arguments: dict) -> str:
    """Resumen agregado de alertas: por categoría, candidato, severidad."""
    import re
    from datetime import datetime, timezone, timedelta
    from db import get_db as _gdb

    days = int(arguments.get("days", 30))
    candidate = arguments.get("candidate", "all")

    db = _gdb()
    if db is None:
        return "Error: sin conexión a MongoDB."

    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()

    CANDIDATE_PATTERNS = {
        "clara_lopez":         ["clara lópez", "clara lopez", "lópez obregón", "lopez obregon"],
        "oscar_lizcano":       ["óscar lizcano", "oscar lizcano"],
        "raul_botero":         ["raúl botero", "raul botero"],
        "miguel_uribe":        ["miguel uribe"],
        "sondra_macollins":    ["macollins"],
        "ivan_cepeda":         ["iván cepeda", "ivan cepeda"],
        "abelardo_espriella":  ["abelardo de la espriella", "de la espriella"],
        "claudia_lopez":       ["claudia lópez", "claudia lopez"],
        "paloma_valencia":     ["paloma valencia"],
        "sergio_fajardo":      ["sergio fajardo"],
        "roy_barreras":        ["roy barreras"],
        "pipe_cordoba":        ["pipe córdoba", "pipe cordoba"],
    }
    _rx = {s: re.compile("|".join(re.escape(p) for p in pats), re.IGNORECASE)
           for s, pats in CANDIDATE_PATTERNS.items()}

    all_alerts = []
    try:
        for col, src_name, ts_field in [
            ("monitor_alerts", "monitor", "created_at"),
            ("legal_alerts", "legal", "fecha"),
            ("fiscal_alerts", "fiscal", "created_at"),
            ("alerts", "system", "timestamp"),
        ]:
            cursor = db[col].find(
                {ts_field: {"$gte": cutoff}},
                {"_id": 0, "title": 1, "titulo": 1, "message": 1, "descripcion": 1,
                 "severity": 1, ts_field: 1, "read": 1, "leida": 1, "entities": 1}
            ).limit(2000)
            async for a in cursor:
                a["_source"] = src_name
                all_alerts.append(a)
    except Exception as e:
        return f"Error consultando alertas: {e}"

    # Enriquecer entities
    for a in all_alerts:
        if a.get("entities"):
            continue
        text = f"{a.get('title', a.get('titulo', ''))} {a.get('message', a.get('descripcion', ''))}"
        a["entities"] = [s for s, rx in _rx.items() if rx.search(text)]

    by_category: dict[str, int] = {}
    by_candidate: dict[str, int] = {}
    by_severity: dict[int, int] = {}
    unread = 0

    for a in all_alerts:
        src = a.get("_source", "unknown")
        by_category[src] = by_category.get(src, 0) + 1
        sev_raw = a.get("severity", 2)
        try: sev = int(sev_raw) if isinstance(sev_raw, (int, float)) else 2
        except Exception: sev = 2
        by_severity[sev] = by_severity.get(sev, 0) + 1
        if not (a.get("read") or a.get("leida")):
            unread += 1
        for ent in a.get("entities", []):
            by_candidate[ent] = by_candidate.get(ent, 0) + 1

    total = len(all_alerts)
    if candidate != "all":
        filtered_count = sum(1 for a in all_alerts if candidate in a.get("entities", []))
    else:
        filtered_count = total

    labels_map = {
        "clara_lopez": "Clara López", "oscar_lizcano": "Óscar Lizcano",
        "raul_botero": "Raúl Botero", "miguel_uribe": "Miguel Uribe",
        "sondra_macollins": "Sondra Macollins", "ivan_cepeda": "Iván Cepeda",
        "abelardo_espriella": "Abelardo de la Espriella", "claudia_lopez": "Claudia López",
        "paloma_valencia": "Paloma Valencia", "sergio_fajardo": "Sergio Fajardo",
        "roy_barreras": "Roy Barreras", "pipe_cordoba": "Pipe Córdoba",
    }

    lines = [
        f"## 🚨 Resumen de Alertas (últimos {days} días" + (f", candidato: {labels_map.get(candidate, candidate)}" if candidate != "all" else "") + ")",
        "",
        f"**Total alertas:** {total:,} · **Sin leer:** {unread:,}",
        "",
        "### Por categoría:",
    ]
    for cat, n in sorted(by_category.items(), key=lambda x: -x[1]):
        pct = n*100//max(1,total)
        lines.append(f"- **{cat}**: {n:,} ({pct}%)")

    if by_severity:
        lines.append("")
        lines.append("### Por severidad:")
        sev_names = {5: "🚨 Crítica", 4: "🟠 Alta", 3: "🟡 Media", 2: "⚪ Info", 1: "▪️ Baja"}
        for sev in sorted(by_severity.keys(), reverse=True):
            lines.append(f"- {sev_names.get(sev, f'Nivel {sev}')}: {by_severity[sev]:,}")

    candidate_rows = [(labels_map.get(k, k), v) for k, v in by_candidate.items() if k in labels_map]
    candidate_rows.sort(key=lambda x: -x[1])
    if candidate_rows:
        lines.append("")
        lines.append("### Top candidatos mencionados en alertas:")
        for name, n in candidate_rows[:8]:
            lines.append(f"- {name}: {n:,} alertas")

    if candidate != "all":
        lines.append("")
        lines.append(f"**Filtrado por {labels_map.get(candidate, candidate)}:** {filtered_count:,} alertas matchean.")

    return "\n".join(lines)


# ---- YouTube Tool Implementations ----

_youtube_service_cache: dict = {}  # key -> client


def _get_youtube_service():
    """Retorna el cliente YouTube v3 con la key actualmente activa.

    Usa el manager de rotacion (core/youtube_keys): si todas las keys estan
    exhausted retorna None (caller muestra error limpio). Al cambiar la
    key activa, el singleton se reemplaza automaticamente.
    """
    try:
        from core.youtube_keys import get_active_youtube_key
    except ImportError:
        return None
    active = get_active_youtube_key()
    if not active:
        return None
    client = _youtube_service_cache.get(active)
    if client is not None:
        return client
    try:
        from googleapiclient.discovery import build
        client = build("youtube", "v3", developerKey=active, cache_discovery=False)
        _youtube_service_cache[active] = client
        print(f"[YouTube] Servicio inicializado con API Key (rotation pool)")
        return client
    except Exception as e:
        print(f"[YouTube] Error: {e}")
        return None


def _execute_youtube_request(request, loop=None):
    """Ejecuta un request YouTube ya construido; si recibe quotaExceeded
    marca la key activa como exhausted y devuelve None. Caller maneja None.
    """
    try:
        return request.execute()
    except Exception as e:
        try:
            from core.youtube_keys import _is_quota_exceeded, mark_youtube_key_exhausted, get_active_youtube_key
            if _is_quota_exceeded(e):
                k = get_active_youtube_key()
                if k:
                    mark_youtube_key_exhausted(k)
                return None
        except ImportError:
            pass
        raise


_youtube_auth_service = None
# Pool de servicios OAuth por canal: {channel_id: youtube_service}
_youtube_auth_pool: dict[str, object] = {}


def _get_youtube_auth_service(channel_id: str = ""):
    """Lazy-init del servicio YouTube con OAuth (para escritura).
    Si channel_id se especifica y tiene token en YOUTUBE_CHANNEL_TOKENS,
    usa ese token. Si no, usa el token principal (YOUTUBE_REFRESH_TOKEN).
    """
    global _youtube_auth_service

    # Si piden un canal especifico del pool
    if channel_id and channel_id in YOUTUBE_CHANNEL_TOKENS:
        if channel_id in _youtube_auth_pool:
            return _youtube_auth_pool[channel_id]
        refresh_token = YOUTUBE_CHANNEL_TOKENS[channel_id]
        svc = _build_youtube_auth(refresh_token, channel_id)
        if svc:
            _youtube_auth_pool[channel_id] = svc
        return svc

    # Fallback: servicio principal (singleton)
    if _youtube_auth_service is not None:
        return _youtube_auth_service
    if not YOUTUBE_REFRESH_TOKEN or not GOOGLE_CLIENT_ID:
        return None
    _youtube_auth_service = _build_youtube_auth(YOUTUBE_REFRESH_TOKEN, "principal")
    return _youtube_auth_service


def _build_youtube_auth(refresh_token: str, label: str = ""):
    """Construye un servicio YouTube autenticado con OAuth."""
    if not refresh_token or not GOOGLE_CLIENT_ID:
        return None
    try:
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build
        creds = Credentials(
            token=None,
            refresh_token=refresh_token,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=GOOGLE_CLIENT_ID,
            client_secret=GOOGLE_CLIENT_SECRET,
        )
        svc = build("youtube", "v3", credentials=creds)
        print(f"[YouTube] Servicio OAuth inicializado: {label}")
        return svc
    except Exception as e:
        print(f"[YouTube] Error OAuth ({label}): {e}")
        return None


def get_youtube_auth_channels() -> list[str]:
    """Retorna los channel IDs que tienen OAuth configurado para escritura."""
    channels = list(YOUTUBE_CHANNEL_TOKENS.keys())
    if YOUTUBE_CHANNEL_ID and YOUTUBE_REFRESH_TOKEN and YOUTUBE_CHANNEL_ID not in channels:
        channels.append(YOUTUBE_CHANNEL_ID)
    return channels


async def _youtube_search_comments(arguments: dict) -> str:
    """Busca comentarios en el canal que contengan palabras clave."""
    search_terms = arguments.get("search_terms", "")
    max_results = min(arguments.get("max_results", 20), 100)
    if not search_terms:
        return "Error: se requiere search_terms."
    yt = _get_youtube_service()
    if yt is None:
        return "Error: YOUTUBE_API_KEY no configurada."

    loop = asyncio.get_running_loop()
    try:
        params = {
            "part": "snippet",
            "searchTerms": search_terms,
            "maxResults": max_results,
            "order": "relevance",
            "textFormat": "plainText",
        }
        if YOUTUBE_CHANNEL_ID:
            params["allThreadsRelatedToChannelId"] = YOUTUBE_CHANNEL_ID

        request = yt.commentThreads().list(**params)
        response = await loop.run_in_executor(None, request.execute)
        items = response.get("items", [])

        if not items:
            return f"No se encontraron comentarios con '{search_terms}'."

        lines = [f"## Comentarios YouTube con '{search_terms}' ({len(items)} resultados)\n"]
        for item in items:
            top_comment = item.get("snippet", {}).get("topLevelComment", {})
            snippet = top_comment.get("snippet", {})
            author = snippet.get("authorDisplayName", "?")
            text = snippet.get("textDisplay", "")
            likes = snippet.get("likeCount", 0)
            date = snippet.get("publishedAt", "")[:10]
            vid = snippet.get("videoId", "")
            cid = top_comment.get("id", "")
            replies = item.get("snippet", {}).get("totalReplyCount", 0)

            lines.append(
                f"**{author}** [{date}] (Likes: {likes}, Replies: {replies})\n"
                f"{text}\n"
                f"Comment ID: {cid} | Video: https://youtube.com/watch?v={vid}"
            )
        return "\n\n---\n\n".join(lines)
    except Exception as e:
        return f"Error buscando comentarios YouTube: {e}"


async def _youtube_video_comments(arguments: dict) -> str:
    """Obtiene comentarios de un video especifico."""
    video_id = arguments.get("video_id", "")
    max_results = min(arguments.get("max_results", 50), 100)
    order = arguments.get("order", "relevance")
    if not video_id:
        return "Error: se requiere video_id."
    yt = _get_youtube_service()
    if yt is None:
        return "Error: YOUTUBE_API_KEY no configurada."

    loop = asyncio.get_running_loop()
    try:
        request = yt.commentThreads().list(
            part="snippet,replies",
            videoId=video_id,
            maxResults=max_results,
            order=order,
            textFormat="plainText",
        )
        response = await loop.run_in_executor(None, request.execute)
        items = response.get("items", [])

        if not items:
            return f"No hay comentarios en el video {video_id}."

        lines = [f"## Comentarios del video {video_id} ({len(items)} hilos)\n"]
        for item in items:
            top_comment = item.get("snippet", {}).get("topLevelComment", {})
            snippet = top_comment.get("snippet", {})
            author = snippet.get("authorDisplayName", "?")
            text = snippet.get("textDisplay", "")
            likes = snippet.get("likeCount", 0)
            date = snippet.get("publishedAt", "")[:10]
            cid = top_comment.get("id", "")
            reply_count = item.get("snippet", {}).get("totalReplyCount", 0)

            entry = f"**{author}** [{date}] (Likes: {likes})\n{text}\nID: {cid}"

            # Incluir replies inline si hay
            if reply_count > 0 and "replies" in item:
                for reply in item.get("replies", {}).get("comments", [])[:3]:
                    rs = reply.get("snippet", {})
                    entry += (
                        f"\n  > **{rs.get('authorDisplayName', '?')}**: "
                        f"{rs.get('textDisplay', '')[:200]}"
                    )
                if reply_count > 3:
                    entry += f"\n  > ... y {reply_count - 3} replies mas"

            lines.append(entry)
        return "\n\n---\n\n".join(lines)
    except Exception as e:
        return f"Error obteniendo comentarios: {e}"


async def _youtube_post_reply(arguments: dict) -> str:
    """Publica una respuesta a un comentario de YouTube.
    Si se pasa channel_id, usa el OAuth de ese canal especifico.
    Si no, intenta resolver el canal del video, o usa el principal.
    """
    comment_id = arguments.get("comment_id", "")
    text = arguments.get("text", "")
    channel_id = arguments.get("channel_id", "")
    if not comment_id or not text:
        return "Error: se requiere comment_id y text."

    # Intentar resolver el canal si no se especifica
    if not channel_id:
        channel_id = await _resolve_channel_from_comment(comment_id)

    yt = _get_youtube_auth_service(channel_id)
    if yt is None:
        configured = get_youtube_auth_channels()
        if configured:
            return (
                f"Error: no hay OAuth para canal '{channel_id}'. "
                f"Canales con OAuth: {', '.join(configured)}. "
                f"Agrega el refresh token en YOUTUBE_CHANNEL_TOKENS."
            )
        return "Error: YouTube OAuth no configurado. Se requiere GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y YOUTUBE_REFRESH_TOKEN."

    loop = asyncio.get_running_loop()
    try:
        request = yt.comments().insert(
            part="snippet",
            body={
                "snippet": {
                    "parentId": comment_id,
                    "textOriginal": text,
                }
            },
        )
        response = await loop.run_in_executor(None, request.execute)
        new_id = response.get("id", "?")
        return f"Reply publicado en YouTube (canal: {channel_id or 'principal'}).\nComment ID: {new_id}\nTexto: {text}"
    except Exception as e:
        return f"Error publicando reply en YouTube: {e}"


async def _resolve_channel_from_comment(comment_id: str) -> str:
    """Dado un comment_id, resuelve el channel_id del video al que pertenece.
    Esto permite usar el OAuth del canal correcto automaticamente.
    """
    yt = _get_youtube_service()  # Solo lectura (API key)
    if yt is None:
        return ""
    try:
        loop = asyncio.get_running_loop()
        # Obtener el comentario para sacar el videoId
        request = yt.comments().list(part="snippet", id=comment_id)
        response = await loop.run_in_executor(None, request.execute)
        items = response.get("items", [])
        if not items:
            return ""
        video_id = items[0].get("snippet", {}).get("videoId", "")
        if not video_id:
            return ""
        # Obtener el video para sacar el channelId
        request = yt.videos().list(part="snippet", id=video_id)
        response = await loop.run_in_executor(None, request.execute)
        items = response.get("items", [])
        if not items:
            return ""
        channel_id = items[0].get("snippet", {}).get("channelId", "")
        return channel_id
    except Exception:
        return ""


async def _youtube_video_stats(arguments: dict) -> str:
    """Obtiene estadisticas de un video."""
    video_id = arguments.get("video_id", "")
    if not video_id:
        return "Error: se requiere video_id."
    yt = _get_youtube_service()
    if yt is None:
        return "Error: YOUTUBE_API_KEY no configurada."

    loop = asyncio.get_running_loop()
    try:
        request = yt.videos().list(part="snippet,statistics", id=video_id)
        response = await loop.run_in_executor(None, request.execute)
        items = response.get("items", [])
        if not items:
            return f"Video {video_id} no encontrado."

        video = items[0]
        snippet = video["snippet"]
        stats = video["statistics"]
        return (
            f"## {snippet.get('title', '?')}\n"
            f"Canal: {snippet.get('channelTitle', '?')}\n"
            f"Publicado: {snippet.get('publishedAt', '?')[:10]}\n\n"
            f"Views: {int(stats.get('viewCount', 0)):,}\n"
            f"Likes: {int(stats.get('likeCount', 0)):,}\n"
            f"Comentarios: {int(stats.get('commentCount', 0)):,}\n"
            f"URL: https://youtube.com/watch?v={video_id}"
        )
    except Exception as e:
        return f"Error obteniendo stats: {e}"


# ---- Meta (Facebook + Instagram) Tool Implementations ----

_META_GRAPH_URL = "https://graph.facebook.com/v21.0"


async def _meta_api_get(endpoint: str, params: dict | None = None) -> dict:
    """Llamada GET al Graph API de Meta."""
    import httpx
    url = f"{_META_GRAPH_URL}/{endpoint}"
    all_params = {"access_token": FACEBOOK_PAGE_ACCESS_TOKEN}
    if params:
        all_params.update(params)
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(url, params=all_params)
        resp.raise_for_status()
        return resp.json()


async def _meta_api_post(endpoint: str, data: dict) -> dict:
    """Llamada POST al Graph API de Meta."""
    import httpx
    url = f"{_META_GRAPH_URL}/{endpoint}"
    data["access_token"] = FACEBOOK_PAGE_ACCESS_TOKEN
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(url, data=data)
        resp.raise_for_status()
        return resp.json()


async def _facebook_page_comments(arguments: dict) -> str:
    """Obtiene comentarios de Facebook: via Graph API si hay Page ID, o busqueda publica si no."""
    limit = arguments.get("limit", 10)
    query = arguments.get("query", "").strip()

    # --- Modo Page API (si hay credenciales) ---
    if FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN:
        try:
            posts = await _meta_api_get(
                f"{FACEBOOK_PAGE_ID}/posts",
                {"fields": "id,message,created_time,comments.limit(10){id,message,from,created_time,like_count}", "limit": str(limit)},
            )
            all_comments = []
            for post in posts.get("data", []):
                post_msg = (post.get("message") or "")[:100]
                comments = post.get("comments", {}).get("data", [])
                for c in comments:
                    author = c.get("from", {}).get("name", "?")
                    msg = c.get("message", "")
                    likes = c.get("like_count", 0)
                    date = c.get("created_time", "")[:10]
                    cid = c.get("id", "")
                    all_comments.append(
                        f"**{author}** [{date}] (Likes: {likes})\n"
                        f"Re: \"{post_msg}...\"\n"
                        f"{msg}\n"
                        f"Comment ID: {cid}"
                    )
            if not all_comments:
                return "No hay comentarios recientes en la Pagina de Facebook."
            header = f"## Comentarios Facebook - Pagina ({len(all_comments)} encontrados)\n"
            return header + "\n\n---\n\n".join(all_comments)
        except Exception as e:
            return f"Error obteniendo comentarios Facebook (Page API): {e}"

    # --- Modo busqueda publica (DuckDuckGo) ---
    if not query:
        query = "Paloma Valencia"
    try:
        from clients.web_search_client import safe_search
        search_query = f'site:facebook.com "{query}"'
        results = await safe_search(search_query, max_results=limit, region="co-es")
        if not results:
            return f"No se encontraron publicaciones de Facebook sobre '{query}'."
        lines = []
        for r in results:
            title = r.get("title", "")
            body = r.get("snippet", "")
            url = r.get("url", "")
            lines.append(f"**{title}**\n{body}\nURL: {url}")
        header = f"## Facebook - Busqueda publica: \"{query}\" ({len(lines)} resultados)\n"
        return header + "\n\n---\n\n".join(lines)
    except Exception as e:
        return f"Error buscando en Facebook: {e}"


async def _facebook_reply_comment(arguments: dict) -> str:
    """Responde a un comentario de Facebook."""
    comment_id = arguments.get("comment_id", "")
    message = arguments.get("message", "")
    if not comment_id or not message:
        return "Error: se requiere comment_id y message."
    if not FACEBOOK_PAGE_ACCESS_TOKEN:
        return "Error: FACEBOOK_PAGE_ACCESS_TOKEN no configurado."

    try:
        result = await _meta_api_post(
            f"{comment_id}/comments",
            {"message": message},
        )
        new_id = result.get("id", "?")
        return f"Reply publicado en Facebook.\nComment ID: {new_id}\nTexto: {message}"
    except Exception as e:
        return f"Error respondiendo en Facebook: {e}"


async def _instagram_media_comments(arguments: dict) -> str:
    """Obtiene comentarios de Instagram: via Graph API si hay cuenta, o busqueda publica si no."""
    limit = arguments.get("limit", 10)
    query = arguments.get("query", "").strip()

    # --- Modo Business Account API (si hay credenciales) ---
    if INSTAGRAM_BUSINESS_ACCOUNT_ID and FACEBOOK_PAGE_ACCESS_TOKEN:
        try:
            media = await _meta_api_get(
                f"{INSTAGRAM_BUSINESS_ACCOUNT_ID}/media",
                {"fields": "id,caption,timestamp,comments.limit(10){id,text,username,timestamp,like_count}", "limit": str(limit)},
            )
            all_comments = []
            for post in media.get("data", []):
                caption = (post.get("caption") or "")[:100]
                comments = post.get("comments", {}).get("data", [])
                for c in comments:
                    username = c.get("username", "?")
                    text = c.get("text", "")
                    likes = c.get("like_count", 0)
                    date = c.get("timestamp", "")[:10]
                    cid = c.get("id", "")
                    all_comments.append(
                        f"**@{username}** [{date}] (Likes: {likes})\n"
                        f"Re: \"{caption}...\"\n"
                        f"{text}\n"
                        f"Comment ID: {cid}"
                    )
            if not all_comments:
                return "No hay comentarios recientes en Instagram."
            header = f"## Comentarios Instagram - Cuenta ({len(all_comments)} encontrados)\n"
            return header + "\n\n---\n\n".join(all_comments)
        except Exception as e:
            return f"Error obteniendo comentarios Instagram (Business API): {e}"

    # --- Modo busqueda publica (DuckDuckGo) ---
    if not query:
        query = "Paloma Valencia"
    try:
        from clients.web_search_client import safe_search
        search_query = f'site:instagram.com "{query}"'
        results = await safe_search(search_query, max_results=limit, region="co-es")
        if not results:
            return f"No se encontraron publicaciones de Instagram sobre '{query}'."
        lines = []
        for r in results:
            title = r.get("title", "")
            body = r.get("snippet", "")
            url = r.get("url", "")
            lines.append(f"**{title}**\n{body}\nURL: {url}")
        header = f"## Instagram - Busqueda publica: \"{query}\" ({len(lines)} resultados)\n"
        return header + "\n\n---\n\n".join(lines)
    except Exception as e:
        return f"Error buscando en Instagram: {e}"


async def _instagram_reply_comment(arguments: dict) -> str:
    """Responde a un comentario de Instagram."""
    comment_id = arguments.get("comment_id", "")
    message = arguments.get("message", "")
    if not comment_id or not message:
        return "Error: se requiere comment_id y message."
    if not FACEBOOK_PAGE_ACCESS_TOKEN:
        return "Error: FACEBOOK_PAGE_ACCESS_TOKEN no configurado."

    try:
        result = await _meta_api_post(
            f"{comment_id}/replies",
            {"message": message},
        )
        new_id = result.get("id", "?")
        return f"Reply publicado en Instagram.\nComment ID: {new_id}\nTexto: {message}"
    except Exception as e:
        return f"Error respondiendo en Instagram: {e}"


# ---- LinkedIn Tools ----

async def _linkedin_search_posts(arguments: dict) -> str:
    """Busca posts publicos de LinkedIn por keyword via DuckDuckGo."""
    query = arguments.get("query", "")
    max_results = arguments.get("max_results", 10)
    if not query:
        return "Error: se requiere una consulta de busqueda."

    try:
        from clients.linkedin_client import linkedin_client
    except ImportError:
        return "Error: cliente LinkedIn no disponible."

    if not linkedin_client.is_configured:
        return "Error: ddgs no instalado (pip install ddgs)."

    try:
        posts = await linkedin_client.search_posts(query, max_results)
        if not posts:
            return f"Sin resultados de LinkedIn para '{query}'."

        lines = []
        for i, post in enumerate(posts, 1):
            author = post.get("author", "?")
            text = post.get("text", "")[:500]
            url = post.get("url", "")
            lines.append(
                f"**{i}. {author}**\n"
                f"{text}\n"
                f"URL: {url}"
            )
        return f"## LinkedIn - '{query}' ({len(posts)} resultados)\n\n" + "\n\n---\n\n".join(lines)
    except Exception as e:
        return f"Error buscando en LinkedIn: {e}"


async def _linkedin_post_comments(arguments: dict) -> str:
    """Busca menciones y discusion sobre un tema de LinkedIn via DDG + Google News RSS."""
    post_url = arguments.get("post_url", "")
    max_results = arguments.get("max_results", 20)
    if not post_url:
        return "Error: se requiere post_url o tema de busqueda."

    try:
        from clients.linkedin_client import linkedin_client
    except ImportError:
        return "Error: cliente LinkedIn no disponible."

    if not linkedin_client.is_configured:
        return "Error: ddgs no instalado (pip install ddgs)."

    try:
        # Buscar discusion alrededor del tema/URL
        query = post_url if "linkedin.com" not in post_url else post_url.split("/")[-1]
        results = await linkedin_client.search_posts(query, max_results)
        if not results:
            return f"Sin discusion encontrada para: {post_url}"

        lines = []
        for i, r in enumerate(results, 1):
            author = r.get("author", "?")
            text = r.get("text", "")[:300]
            url = r.get("url", "")
            lines.append(f"**{i}. {author}**\n{text}\nURL: {url}")
        return f"## Discusion LinkedIn ({len(results)} resultados)\n\n" + "\n\n".join(lines)
    except Exception as e:
        return f"Error buscando discusion en LinkedIn: {e}"


async def _linkedin_profile_info(arguments: dict) -> str:
    """Busca actividad publica de un perfil de LinkedIn via DuckDuckGo."""
    profile_name = arguments.get("profile_name", "")
    if not profile_name:
        return "Error: se requiere profile_name (nombre de la persona)."

    try:
        from clients.linkedin_client import linkedin_client
    except ImportError:
        return "Error: cliente LinkedIn no disponible."

    if not linkedin_client.is_configured:
        return "Error: ddgs no instalado (pip install ddgs)."

    try:
        results = await linkedin_client.search_profile_activity(profile_name, max_results=10)
        if not results:
            return f"Sin actividad publica encontrada para: {profile_slug}"

        lines = [f"## Actividad LinkedIn - {profile_slug}\n"]
        for i, post in enumerate(results, 1):
            text = post.get("text", "")[:300]
            url = post.get("url", "")
            lines.append(f"**{i}.** {text}\nURL: {url}")

        return "\n\n".join(lines)
    except Exception as e:
        return f"Error buscando perfil en LinkedIn: {e}"


# ---- derecho_rag externo (Atlas corpus juridico) ----

async def _derecho_rag_search(arguments: dict) -> str:
    """Busqueda en corpus juridico curado Atlas externo (db: derecho_rag).
    Auto-deteccion de schema; soporta $text, regex y $vectorSearch.
    """
    try:
        from core.derecho_rag_client import (
            is_configured, search_text, search_vector, detect_schema,
            format_chunks_md,
        )
    except Exception as e:
        return f"Error: no se pudo cargar el cliente derecho_rag: {e}"

    if not is_configured():
        return (
            "Error: derecho_rag no esta configurado. "
            "Debe setearse DERECHO_RAG_URI (o MONGO_URI) en .env.production. "
            "Mientras tanto, usa kb_search para consultar libros del equipo."
        )

    query = (arguments.get("query") or "").strip()
    if not query:
        return "Error: se requiere `query`."

    rama = arguments.get("rama") or None
    try:
        limit = max(1, min(int(arguments.get("limit", 8)), 20))
    except (TypeError, ValueError):
        limit = 8

    try:
        schema = await detect_schema()
        if schema.get("error"):
            return (
                f"Error en derecho_rag: {schema['error']}. "
                f"Collections detectadas: {schema.get('all_collections', [])[:10]}. "
                f"Revisa el schema manualmente."
            )

        # Estrategia: text/regex (rapido, no requiere embedder). Vector search
        # requeriria un embedder, que se anade en Fase 2 del plan.
        chunks = await search_text(query=query, rama=rama, limit=limit)
        if not chunks:
            # Reintento sin filtro de rama
            if rama:
                chunks = await search_text(query=query, rama=None, limit=limit)

        return format_chunks_md(chunks, schema, query)
    except Exception as e:
        return f"Error consultando derecho_rag: {e}"


async def _derecho_rag_health(_arguments: dict | None = None) -> str:
    """Health check / diagnostico del corpus externo."""
    try:
        from core.derecho_rag_client import health_check
    except Exception as e:
        return f"Error importando derecho_rag_client: {e}"
    info = await health_check()
    lines = ["### derecho_rag - Diagnostico\n"]
    lines.append(f"- Configurado (URI presente): **{info.get('uri_present')}**")
    lines.append(f"- DB target: `{info.get('db_name')}`")
    lines.append(f"- Status: **{info.get('status')}**")
    if info.get("error"):
        lines.append(f"- Error: `{info['error']}`")
    schema = info.get("schema") or {}
    if schema:
        lines.append(f"- Collections detectadas: `{schema.get('all_collections', [])}`")
        lines.append(f"- Chunks collection: **`{schema.get('chunks_collection')}`**")
        lines.append(f"- Text field: `{schema.get('text_field')}`")
        lines.append(f"- Title field: `{schema.get('title_field')}`")
        lines.append(f"- Category field: `{schema.get('category_field')}`")
        lines.append(f"- Embedding field: `{schema.get('embedding_field')}` (dim={schema.get('embedding_dim')})")
        lines.append(f"- Text index activo: **{schema.get('text_search_index')}**")
        lines.append(f"- Vector search index: `{schema.get('vector_search_index')}`")
        lines.append(f"- All search indexes: `{schema.get('all_search_indexes')}`")
        lines.append(f"- Sample keys: `{schema.get('sample_keys')}`")
    if "chunks_count" in info:
        lines.append(f"- Total chunks (estimated): **{info['chunks_count']:,}**")
    return "\n".join(lines)


# ---- KB Universal (knowledge_base) ----

async def _kb_search(arguments: dict, agent_id: str = "") -> str:
    """Busca en la Base de Conocimiento Universal (salud_rag_chunks).

    Filtra por agente que llama, con fallback a 'todos' si la busqueda
    restringida no produce resultados. Devuelve markdown con citas.
    """
    # Import perezoso para evitar import cycle (service.py importa db.py)
    try:
        from features.salud.rag.service import RAGService, CATEGORIAS_VALORES
    except Exception as e:
        return f"Error: no se pudo cargar el subsistema RAG: {e}"

    query = (arguments.get("query") or "").strip()
    if not query:
        return "Error: se requiere `query`."

    # Resolver agente: arg explicito > agent_id del orquestador > 'todos'
    agente = (arguments.get("agente") or agent_id or "todos").strip()
    categoria = arguments.get("categoria") or None
    if categoria and categoria not in CATEGORIAS_VALORES:
        categoria = None  # ignora categorias invalidas silenciosamente

    try:
        limit = max(1, min(int(arguments.get("limit", 8)), 20))
    except (TypeError, ValueError):
        limit = 8

    try:
        chunks = await RAGService.search_chunks(
            query=query, categoria=categoria, agente=agente, limit=limit,
        )
    except Exception as e:
        return f"Error en kb_search: {e}"

    # Fallback: si filtramos por agente especifico y no hay resultados,
    # reintentar con 'todos' para no dejar al agente sin contexto.
    if not chunks and agente not in ("todos", ""):
        try:
            chunks = await RAGService.search_chunks(
                query=query, categoria=categoria, agente="todos", limit=limit,
            )
        except Exception:
            chunks = []

    if not chunks:
        return (
            f"Sin resultados en la base de conocimiento para: {query!r} "
            f"(categoria={categoria!r}, agente={agente!r}). "
            f"Considera ampliar la consulta o pedir al equipo que suba "
            f"material via /inteligencia/base-conocimiento."
        )

    lines = [f"### Resultados de la Base de Conocimiento ({len(chunks)} fragmentos)\n"]
    for i, ch in enumerate(chunks, 1):
        doc = ch.get("document_titulo") or "Documento"
        cat = ch.get("categoria") or "general"
        texto = (ch.get("texto") or "").strip()
        score = round(ch.get("relevance_score", 0) or 0, 3)
        doc_id = ch.get("document_id", "")
        idx = ch.get("indice", 0)
        # Cap por chunk para no inflar context
        if len(texto) > 1800:
            texto = texto[:1800] + "..."
        lines.append(
            f"**[{i}] {doc}** — categoria: `{cat}` — chunk {idx} — relevancia {score}\n"
            f"`fuente_id: {doc_id}#{idx}`\n\n"
            f"{texto}\n"
        )
    return "\n---\n".join(lines)


# ---- Legal Tools ----

async def _legal_search(arguments: dict) -> str:
    if lh_search_legal is None:
        return "Error: modulo legal_handler no disponible."
    query = arguments.get("query", "")
    if not query:
        return "Error: se requiere una consulta de busqueda juridica."
    return await lh_search_legal(query)


async def _legal_get_alerts() -> str:
    if lh_get_alerts is None:
        return "Error: modulo legal_handler no disponible."
    return await lh_get_alerts()


async def _legal_risk_summary() -> str:
    if lh_risk_summary is None:
        return "Error: modulo legal_handler no disponible."
    return await lh_risk_summary()


async def _legal_draft_communication(arguments: dict) -> str:
    if lh_draft_comm is None:
        return "Error: modulo legal_handler no disponible."
    return await lh_draft_comm(arguments)


async def _legal_case_status(arguments: dict) -> str:
    if lh_case_status is None:
        return "Error: modulo legal_handler no disponible."
    return await lh_case_status(arguments)


# ---- Fiscal / SECOP II Implementations ----

async def _secop_search_contracts(arguments: dict) -> str:
    """Busca contratos en SECOP II via datos.gov.co."""
    if not secop_search:
        return "Error: modulo secop_client no disponible."
    try:
        results = await secop_search(
            entity=arguments.get("entity"),
            contractor_nit=arguments.get("contractor_nit"),
            keyword=arguments.get("keyword"),
            min_value=arguments.get("min_value"),
            max_value=arguments.get("max_value"),
            date_from=arguments.get("date_from"),
            date_to=arguments.get("date_to"),
            limit=arguments.get("limit", 20),
        )
        if not results:
            return "No se encontraron contratos con esos criterios."
        lines = [f"## Contratos SECOP II ({len(results)} encontrados)\n"]
        for c in results:
            valor = c.get("valor_del_contrato", "N/A")
            if isinstance(valor, (int, float)):
                valor = f"${valor:,.0f} COP"
            lines.append(
                f"- **{c.get('nombre_entidad', 'N/A')}** -> {c.get('proveedor_adjudicado', c.get('documento_proveedor', 'N/A'))}\n"
                f"  Valor: {valor} | Modalidad: {c.get('modalidad_de_contratacion', 'N/A')}\n"
                f"  Objeto: {(c.get('objeto_del_contrato', '') or '')[:120]}...\n"
                f"  Fecha: {c.get('fecha_de_firma', 'N/A')} | Estado: {c.get('estado_contrato', 'N/A')}\n"
            )
        return "\n".join(lines)
    except Exception as e:
        return f"Error buscando contratos SECOP: {e}"


async def _secop_contract_detail(arguments: dict) -> str:
    """Obtiene detalle de un contrato SECOP II."""
    if not secop_detail:
        return "Error: modulo secop_client no disponible."
    process_id = arguments.get("process_id", "")
    if not process_id:
        return "Error: se requiere process_id."
    try:
        result = await secop_detail(process_id)
        if not result:
            return f"No se encontro contrato con proceso: {process_id}"
        return f"## Detalle Contrato SECOP II\n```json\n{json.dumps(result, ensure_ascii=False, indent=2)[:3000]}\n```"
    except Exception as e:
        return f"Error obteniendo detalle: {e}"


async def _secop_contractor_history(arguments: dict) -> str:
    """Historial de contratos por NIT."""
    if not secop_history:
        return "Error: modulo secop_client no disponible."
    nit = arguments.get("nit", "")
    if not nit:
        return "Error: se requiere NIT del contratista."
    try:
        results = await secop_history(nit, limit=arguments.get("limit", 50))
        if not results:
            return f"No se encontraron contratos para NIT: {nit}"
        total_value = sum(float(c.get("valor_del_contrato", 0) or 0) for c in results)
        entities = set(c.get("nombre_entidad", "") for c in results)
        lines = [
            f"## Historial Contratista NIT {nit} ({len(results)} contratos)\n",
            f"**Valor total acumulado**: ${total_value:,.0f} COP",
            f"**Entidades contratantes**: {len(entities)}\n",
        ]
        for c in results[:20]:
            valor = c.get("valor_del_contrato", "N/A")
            if isinstance(valor, (int, float)):
                valor = f"${valor:,.0f}"
            lines.append(
                f"- {c.get('nombre_entidad', 'N/A')} | {valor} COP | "
                f"{c.get('fecha_de_firma', 'N/A')} | {c.get('modalidad_de_contratacion', 'N/A')}"
            )
        if len(results) > 20:
            lines.append(f"\n... y {len(results) - 20} contratos mas.")
        return "\n".join(lines)
    except Exception as e:
        return f"Error obteniendo historial: {e}"


async def _secop_recent_contracts(arguments: dict) -> str:
    """Contratos/registros fiscales recientes de multiples fuentes."""
    if not secop_recent:
        return "Error: modulo secop_client no disponible."
    try:
        source_filter = arguments.get("source")
        hours = arguments.get("hours", 24)
        limit = arguments.get("limit", 50)

        # Fetch from storage (already collected by fiscal_monitor from all sources)
        try:
            from storage.fiscal_storage import get_contracts
            results = get_contracts(days=max(1, hours // 24 + 1), limit=limit * 2)
            if source_filter:
                results = [c for c in results if c.get("source", "secop") == source_filter]
            results = results[:limit]
        except ImportError:
            # Fallback to direct SECOP II query
            results = await secop_recent(hours=hours, limit=limit)

        if not results:
            src_label = f" ({source_filter})" if source_filter else ""
            return f"No se encontraron registros fiscales recientes{src_label}."

        # Group by source for summary
        source_counts: dict[str, int] = {}
        for c in results:
            src = c.get("source", "secop")
            source_counts[src] = source_counts.get(src, 0) + 1

        src_summary = ", ".join(f"{k}: {v}" for k, v in sorted(source_counts.items()))
        lines = [f"## Registros fiscales recientes ({len(results)}) — Fuentes: {src_summary}\n"]
        for c in results[:20]:
            valor = c.get("valor_del_contrato", "N/A")
            if isinstance(valor, (int, float)):
                valor = f"${valor:,.0f}"
            src = c.get("source", "secop").upper()
            lines.append(
                f"- [{src}] **{c.get('nombre_entidad', 'N/A')}** -> {c.get('proveedor_adjudicado', 'N/A')}\n"
                f"  {valor} COP | {c.get('modalidad_de_contratacion', 'N/A')} | {c.get('fecha_de_firma', 'N/A')}"
            )
        return "\n".join(lines)
    except Exception as e:
        return f"Error obteniendo registros fiscales recientes: {e}"


async def _datos_gov_query(arguments: dict) -> str:
    """Consulta generica a datos.gov.co."""
    if not secop_datos_gov:
        return "Error: modulo secop_client no disponible."
    dataset_id = arguments.get("dataset_id", "")
    if not dataset_id:
        return "Error: se requiere dataset_id."
    try:
        results = await secop_datos_gov(
            dataset_id=dataset_id,
            where=arguments.get("where"),
            select=arguments.get("select"),
            limit=arguments.get("limit", 50),
        )
        if not results:
            return f"Sin resultados para dataset {dataset_id}."
        preview = json.dumps(results[:10], ensure_ascii=False, indent=2)[:3000]
        return f"## datos.gov.co ({len(results)} registros)\n```json\n{preview}\n```"
    except Exception as e:
        return f"Error consultando datos.gov.co: {e}"


def _fiscal_alert_create(arguments: dict) -> str:
    """Crea una alerta fiscal."""
    if not save_fiscal_alert:
        return "Error: modulo fiscal_storage no disponible."
    severity = arguments.get("severity", "info")
    title = arguments.get("title", "")
    description = arguments.get("description", "")
    if not title or not description:
        return "Error: se requiere title y description."
    alert = {
        "severity": severity,
        "title": title,
        "description": description,
        "contracts": arguments.get("contract_ids", []),
        "source": "fiscal_control_agent",
    }
    save_fiscal_alert(alert)
    return f"Alerta fiscal creada: [{severity.upper()}] {title}"


def _fiscal_get_alerts(arguments: dict) -> str:
    """Obtiene alertas fiscales."""
    if not fs_get_alerts:
        return "Error: modulo fiscal_storage no disponible."
    alerts = fs_get_alerts(
        days=arguments.get("days", 7),
        severity=arguments.get("severity"),
        limit=arguments.get("limit", 20),
    )
    if not alerts:
        return "No hay alertas fiscales en el periodo."
    lines = [f"## Alertas Fiscales ({len(alerts)})\n"]
    for a in alerts:
        sev = a.get("severity", "info").upper()
        lines.append(f"- **[{sev}]** {a.get('title', '')}\n  {a.get('description', '')[:200]}\n  {a.get('created_at', '')}\n")
    return "\n".join(lines)


def _fiscal_get_stats(arguments: dict) -> str:
    """Estadisticas fiscales agregadas."""
    if not fs_get_stats:
        return "Error: modulo fiscal_storage no disponible."
    stats = fs_get_stats(hours=arguments.get("hours", 24))
    return (
        f"## Estadisticas Fiscales (ultimas {stats.get('period_hours', 24)}h)\n"
        f"- Contratos monitoreados: {stats.get('total_contracts', 0)}\n"
        f"- Alertas totales: {stats.get('total_alerts', 0)}\n"
        f"  - Criticas: {stats.get('alerts_by_severity', {}).get('critica', 0)}\n"
        f"  - Medias: {stats.get('alerts_by_severity', {}).get('media', 0)}\n"
        f"  - Info: {stats.get('alerts_by_severity', {}).get('info', 0)}\n"
        f"- Valor total: ${stats.get('total_value', 0):,.0f} COP\n"
    )


def _fiscal_generate_report(arguments: dict) -> str:
    """Genera un borrador de reporte/denuncia."""
    if not save_report:
        return "Error: modulo fiscal_storage no disponible."
    report = {
        "type": arguments.get("report_type", "denuncia_contraloria"),
        "title": arguments.get("title", ""),
        "content": arguments.get("content", ""),
        "alert_id": arguments.get("alert_id", ""),
        "contracts": arguments.get("contract_ids", []),
    }
    report_id = save_report(report)
    return f"Reporte generado (ID: {report_id}). Tipo: {report['type']}. Estado: draft."


async def _fiscal_cross_reference(arguments: dict) -> str:
    """Cruza datos de un contratista contra SECOP."""
    if not secop_search:
        return "Error: modulo secop_client no disponible."
    nit = arguments.get("nit", "")
    if not nit:
        return "Error: se requiere NIT."
    entity_filter = arguments.get("entity")
    days = arguments.get("days", 90)
    try:
        from datetime import datetime, timedelta
        date_from = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")
        contracts = await secop_search(contractor_nit=nit, date_from=date_from, limit=200)
        if not contracts:
            return f"Sin contratos para NIT {nit} en los ultimos {days} dias."

        entity_map: dict[str, list] = {}
        total_value = 0.0
        for c in contracts:
            ent = c.get("nombre_entidad", "Desconocida")
            entity_map.setdefault(ent, []).append(c)
            total_value += float(c.get("valor_del_contrato", 0) or 0)

        if entity_filter:
            eu = entity_filter.upper()
            entity_map = {k: v for k, v in entity_map.items() if eu in k.upper()}

        lines = [
            f"## Cruce NIT {nit} (ultimos {days} dias)\n",
            f"**Total contratos**: {len(contracts)}",
            f"**Valor acumulado**: ${total_value:,.0f} COP",
            f"**Entidades**: {len(entity_map)}\n",
        ]
        flags = []
        for ent, ec in entity_map.items():
            if len(ec) > 5:
                flags.append(f"CONTRATISTA RECURRENTE: {len(ec)} contratos con {ent}")
            et = sum(float(c.get("valor_del_contrato", 0) or 0) for c in ec)
            directas = [c for c in ec if "directa" in (c.get("modalidad_de_contratacion", "") or "").lower()]
            if len(directas) > 1 and et > 123_000_000:
                flags.append(f"POSIBLE FRACCIONAMIENTO: {len(directas)} directas con {ent}, total ${et:,.0f} COP")

        if flags:
            lines.append("### Anomalias detectadas\n" + "\n".join(f"- {f}" for f in flags))
        else:
            lines.append("### Sin anomalias evidentes")

        lines.append("\n### Detalle por entidad")
        for ent, ec in sorted(entity_map.items(), key=lambda x: len(x[1]), reverse=True)[:10]:
            et = sum(float(c.get("valor_del_contrato", 0) or 0) for c in ec)
            lines.append(f"- **{ent}**: {len(ec)} contratos, ${et:,.0f} COP")

        if save_contractor_profile:
            save_contractor_profile(nit, {
                "total_contracts": len(contracts), "total_value": total_value,
                "entities": len(entity_map), "flags": flags, "last_analysis_days": days,
            })
        return "\n".join(lines)
    except Exception as e:
        return f"Error en cruce de datos: {e}"


# ---- DIAN Tool Implementations ----

async def _dian_validate_nit(arguments: dict) -> str:
    if not dian_validate_nit_fn:
        return "Error: clients/dian_client no disponible."
    nit = arguments.get("nit", "")
    if not nit:
        return "Error: se requiere NIT."
    r = dian_validate_nit_fn(nit)
    if not r.get("ok"):
        return f"NIT {nit!r} invalido: {r.get('reason', 'estructura no reconocida')}."
    lines = [
        f"## Validacion NIT {r['nit']}",
        f"- DV provisto: {r['dv_provided'] or '(no provisto)'}",
        f"- DV calculado: {r['dv_expected']}",
        f"- Coincide: {'SI' if r['valid'] else 'NO'}",
    ]
    if r.get("note"):
        lines.append(f"- Nota: {r['note']}")
    return "\n".join(lines)


async def _dian_consult_cufe(arguments: dict) -> str:
    if not dian_consult_cufe_fn:
        return "Error: clients/dian_client no disponible."
    cufe = arguments.get("cufe", "")
    if not cufe:
        return "Error: se requiere CUFE."
    force = bool(arguments.get("force_refresh", False))
    r = await dian_consult_cufe_fn(cufe, force_refresh=force)
    if not r.get("ok"):
        return f"Consulta CUFE falló: {r.get('reason', 'desconocido')}."
    lines = [
        f"## CUFE {cufe[:12]}... ({r.get('source', 'live')})",
        f"- Estado DIAN: **{r.get('status', 'Indeterminado')}**",
        f"- NIT emisor: {r.get('issuer_nit') or 'n/d'}",
        f"- NIT adquiriente: {r.get('receiver_nit') or 'n/d'}",
        f"- Total: ${r.get('total_cop'):,.0f} COP" if r.get("total_cop") else "- Total: n/d",
        f"- Fecha emision: {r.get('issued_at') or 'n/d'}",
        f"- Consulta: {r.get('checked_at') or 'n/d'}",
    ]
    return "\n".join(lines)


async def _dian_consult_rut(arguments: dict) -> str:
    if not dian_consult_rut_fn:
        return "Error: clients/dian_client no disponible."
    nit = arguments.get("nit", "")
    if not nit:
        return "Error: se requiere NIT."
    force = bool(arguments.get("force_refresh", False))
    r = await dian_consult_rut_fn(nit, force_refresh=force)
    if not r.get("ok"):
        return f"Consulta RUT falló: {r.get('reason', 'NIT invalido')}."
    lines = [
        f"## RUT {r['nit']} ({r.get('source')})",
        f"- DV válido: {'SI' if r['dv_valid'] else 'NO'}",
        f"- Estado: {r.get('estado', 'DESCONOCIDO')}",
        f"- Razón social: {r.get('razon_social') or 'n/d'}",
        f"- Actividad económica: {r.get('actividad_economica') or 'n/d'}",
    ]
    if r.get("responsabilidades"):
        lines.append("- Responsabilidades: " + ", ".join(r["responsabilidades"]))
    if r.get("requires_manual_fetch"):
        lines.append(
            "- ⚠ Sin datos en cache. MUISCA exige captcha — refrescar vía operador."
        )
    return "\n".join(lines)


async def _dian_check_sanctions(arguments: dict) -> str:
    if not dian_check_sanctions_fn:
        return "Error: clients/dian_client no disponible."
    ident = arguments.get("identifier", "")
    if not ident:
        return "Error: se requiere identifier (NIT o cedula)."
    r = await dian_check_sanctions_fn(ident)
    if not r.get("ok"):
        return f"Consulta sanciones falló: {r.get('reason', 'desconocido')}."
    if r["found"] == 0:
        return f"Sin coincidencias en Procuraduría/Contraloría para {r['identifier']}."
    lines = [f"## Sanciones para {r['identifier']} ({r['found']} coincidencias)"]
    for it in r["items"][:20]:
        lines.append(
            f"- [{it.get('source', '?').upper()}] {it.get('tipo', 'sanción')} | "
            f"{it.get('fecha', 'fecha n/d')}: {it.get('descripcion', '')[:160]}"
            + (f" | vigente hasta {it['vigente_hasta']}" if it.get("vigente_hasta") else "")
        )
    return "\n".join(lines)


async def _dian_parse_ubl(arguments: dict) -> str:
    if not dian_parse_ubl_fn or not dian_validate_ubl_fn:
        return "Error: clients/ubl_parser no disponible."
    xml_content = arguments.get("xml_content", "")
    if not xml_content:
        return "Error: se requiere xml_content."
    xml_bytes = xml_content.encode("utf-8") if isinstance(xml_content, str) else xml_content
    try:
        parsed = dian_parse_ubl_fn(xml_bytes)
    except ValueError as e:
        return f"Factura UBL invalida: {e}"
    validation = dian_validate_ubl_fn(xml_bytes)
    lines = [
        f"## Factura UBL — {parsed.get('doc_type')} {parsed.get('id') or '(sin ID)'}",
        f"- CUFE/CUDE: {(parsed.get('cufe') or '')[:24]}...",
        f"- Fecha emisión: {parsed.get('issue_date') or 'n/d'}",
        f"- Moneda: {parsed.get('currency')}",
        f"- Emisor: NIT {parsed['issuer'].get('nit') or 'n/d'} — "
        f"{parsed['issuer'].get('name') or 'n/d'}",
        f"- Adquiriente: NIT {parsed['customer'].get('nit') or 'n/d'} — "
        f"{parsed['customer'].get('name') or 'n/d'}",
        f"- Subtotal: ${(parsed['totals'].get('subtotal') or 0):,.0f} COP",
        f"- Total: ${(parsed['totals'].get('total') or 0):,.0f} COP",
        f"- Líneas: {len(parsed.get('lines', []))}",
    ]
    if parsed.get("tax_breakdown"):
        lines.append("### Impuestos")
        for t in parsed["tax_breakdown"]:
            lines.append(
                f"  - {t.get('name')}: {t.get('rate_pct') or 0}% = "
                f"${(t.get('amount') or 0):,.0f} COP"
            )
    lines.append(
        f"\n### Validación estructural: {'OK ✓' if validation['ok'] else 'FALLA ✗'}"
    )
    for v in validation.get("violations", []):
        lines.append(f"- ❌ {v}")
    for w in validation.get("warnings", []):
        lines.append(f"- ⚠ {w}")
    return "\n".join(lines)


async def _fiscal_legal_check(arguments: dict) -> str:
    """Une detalle SECOP + normativa juridica aplicable en una sola respuesta."""
    process_id = arguments.get("process_id", "")
    if not process_id:
        return "Error: se requiere process_id."
    if not secop_detail:
        return "Error: secop_client no disponible."

    detail = await secop_detail(process_id)
    if not detail:
        return f"Sin coincidencias SECOP para process_id={process_id}."

    modalidad = (detail.get("modalidad_de_contratacion") or "").strip()
    objeto = (detail.get("objeto_del_contrato") or "")[:200]
    valor = detail.get("valor_del_contrato") or 0
    entidad = detail.get("nombre_entidad") or "n/d"
    proveedor = detail.get("proveedor_adjudicado") or "n/d"
    nit = detail.get("documento_proveedor") or "n/d"

    lines = [
        f"## Análisis fiscal + jurídico — proceso {process_id}",
        f"### Datos SECOP",
        f"- Entidad: {entidad}",
        f"- Proveedor: {proveedor} (NIT {nit})",
        f"- Modalidad: {modalidad}",
        f"- Valor: ${float(valor or 0):,.0f} COP",
        f"- Objeto: {objeto}",
    ]

    # Validar NIT del proveedor
    if dian_validate_nit_fn and nit and nit != "n/d":
        vn = dian_validate_nit_fn(nit)
        if vn.get("ok"):
            estado_dv = "valido" if vn.get("valid") else "INVALIDO"
            lines.append(f"- DV NIT: {estado_dv} (esperado={vn.get('dv_expected')})")

    # Cruzar con sanciones
    if dian_check_sanctions_fn and nit and nit != "n/d":
        try:
            sanc = await dian_check_sanctions_fn(nit)
            if sanc.get("found", 0) > 0:
                lines.append(f"- ⚠ Sanciones registradas: {sanc['found']} coincidencias")
        except Exception:
            pass

    # Normativa aplicable vía derecho_rag
    try:
        rag_query = (
            f"normativa aplicable contratacion publica modalidad {modalidad}"
            f" objeto {objeto[:80]}"
        )
        rag_response = await _derecho_rag_search({
            "query": rag_query,
            "rama": "fiscal_control_juridico",
            "limit": 5,
        })
        lines.append("\n### Marco jurídico aplicable")
        lines.append(rag_response)
    except Exception as e:
        lines.append(f"\n### Marco jurídico: no disponible ({e})")

    return "\n".join(lines)


async def _candidate_fiscal_footprint(arguments: dict) -> str:
    candidate_id = arguments.get("candidate_id", "")
    if not candidate_id:
        return "Error: se requiere candidate_id."
    try:
        from storage.intelligence_storage import candidate_fiscal_links_get
        doc = await candidate_fiscal_links_get(candidate_id)
    except Exception as e:
        return f"Error consultando footprint: {e}"
    if not doc or not doc.get("links"):
        return f"Sin footprint fiscal para {candidate_id} (correlator aún no ha corrido o sin evidencia)."
    links = doc.get("links", [])
    entities = [l for l in links if l["type"] == "entity"][:10]
    nits = [l for l in links if l["type"] == "contractor_nit"][:10]
    lines = [
        f"## Footprint fiscal — {candidate_id}",
        f"- Items analizados: {doc.get('evidence_count', 0)}",
        f"- Actualizado: {doc.get('updated_at', 'n/d')}",
        "\n**Disclaimer**: menciones conjuntas en monitor, NO acusación.",
    ]
    if entities:
        lines.append("\n### Entidades co-mencionadas")
        for l in entities:
            lines.append(
                f"- {l['label']} (score {l['score']}, {l['mentions']} menciones)"
            )
    if nits:
        lines.append("\n### NITs contratistas con anomalías")
        for l in nits:
            lines.append(
                f"- {l['label']} (NIT {l['value']}, score {l['score']})"
            )
    return "\n".join(lines)


# ---- Strategy Tool Implementations ----

def _get_strategy_directives() -> str:
    """Retorna las directivas estrategicas del dia."""
    if not ss_get_directives:
        return "Error: modulo strategy_storage no disponible."
    return ss_get_directives()


def _publish_strategy(arguments: dict) -> str:
    """Publica la estrategia del dia."""
    if not ss_publish_strategy:
        return "Error: modulo strategy_storage no disponible."
    content = arguments.get("content", "")
    if not content:
        return "Error: se requiere el contenido de la estrategia."
    semaforo = arguments.get("semaforo", "verde")
    temas = arguments.get("temas", [])
    strategy = ss_publish_strategy(content=content, semaforo=semaforo, temas=temas)
    return (
        f"Estrategia del dia publicada exitosamente.\n"
        f"ID: {strategy.get('id')}\n"
        f"Semaforo: {strategy.get('semaforo', 'verde').upper()}\n"
        f"Temas: {', '.join(strategy.get('temas_dia', []))}\n"
        f"Todos los agentes pueden leer las directivas del dia."
    )


async def _get_daily_inputs(arguments: dict = None) -> str:
    """Agrega inputs de multiples fuentes para el briefing matutino."""
    parts = ["## BRIEFING MATUTINO — INPUTS DEL DIA\n"]

    # 1. Noticias recientes via web search
    try:
        news = await _web_search({"query": "Colombia politica noticias hoy", "max_results": 5})
        parts.append("### Noticias del dia\n" + news[:1500])
    except Exception:
        parts.append("### Noticias: No disponibles\n")

    # 2. Sentimiento social
    if sm_get_comments:
        try:
            comments = sm_get_comments(limit=20)
            if comments:
                positive = sum(1 for c in comments if c.get("sentiment") == "positive")
                negative = sum(1 for c in comments if c.get("sentiment") == "negative")
                neutral = sum(1 for c in comments if c.get("sentiment") == "neutral")
                crisis = sum(1 for c in comments if c.get("is_crisis"))
                parts.append(
                    f"### Pulso de redes sociales\n"
                    f"- Positivo: {positive} | Negativo: {negative} | Neutral: {neutral}\n"
                    f"- Alertas de crisis: {crisis}\n"
                    f"- Ultimas menciones: {', '.join(c.get('text', '')[:60] for c in comments[:3])}"
                )
        except Exception:
            pass

    # 3. Estrategia anterior (para continuidad)
    if ss_get_latest:
        prev = ss_get_latest()
        if prev:
            parts.append(
                f"### Estrategia anterior\n"
                f"- Semaforo: {prev.get('semaforo', 'N/A')}\n"
                f"- Temas: {', '.join(prev.get('temas_dia', []))}\n"
                f"- Tono: {prev.get('tono_general', 'N/A')}"
            )

    # 4. Tendencias Google
    try:
        trends = await _web_search({"query": "tendencias politicas Colombia hoy", "max_results": 3})
        parts.append("### Tendencias\n" + trends[:800])
    except Exception:
        pass

    # 5. Alertas legales y fiscales recientes
    if lh_get_alerts:
        try:
            legal = lh_get_alerts()
            if legal and legal != "No hay alertas juridicas recientes.":
                parts.append("### Alertas juridicas\n" + legal[:500])
        except Exception:
            pass

    if fs_get_alerts:
        try:
            fiscal = fs_get_alerts(days=1, limit=5)
            if fiscal:
                parts.append(f"### Alertas fiscales: {len(fiscal)} en las ultimas 24h")
        except Exception:
            pass

    return "\n\n".join(parts)


# ---- Content Tool Implementations ----

def _create_draft_post(arguments: dict) -> str:
    """Crea un borrador de post para una red social."""
    if not cs_create_draft:
        return "Error: modulo content_storage no disponible."
    platform = arguments.get("platform", "")
    content = arguments.get("content", "")
    if not platform or not content:
        return "Error: se requiere platform y content."
    draft = cs_create_draft(
        platform=platform,
        content=content,
        media_suggestions=arguments.get("media_suggestions", ""),
        scheduled_time=arguments.get("scheduled_time", ""),
        hashtags=arguments.get("hashtags", ""),
        post_type=arguments.get("post_type", "post"),
    )
    return (
        f"Borrador creado exitosamente.\n"
        f"- ID: {draft['id']}\n"
        f"- Plataforma: {draft['platform']}\n"
        f"- Tipo: {draft['post_type']}\n"
        f"- Estado: draft (pendiente de aprobacion humana)\n"
        f"- Hora sugerida: {draft.get('scheduled_time', 'No definida')}\n"
        f"El contenido esta en la cola de aprobacion."
    )


def _get_content_calendar(arguments: dict) -> str:
    """Retorna el calendario de contenido del dia."""
    if not cs_get_calendar:
        return "Error: modulo content_storage no disponible."
    date = arguments.get("date")
    calendar = cs_get_calendar(date=date)
    lines = [f"## Calendario de Contenido — {calendar['date']}\n"]
    total = 0
    for platform, drafts in calendar.get("platforms", {}).items():
        count = len(drafts)
        total += count
        if count > 0:
            lines.append(f"### {platform.upper()} ({count} piezas)")
            for d in drafts:
                status = d.get("status", "draft").upper()
                ptype = d.get("post_type", "post")
                time = d.get("scheduled_time", "sin hora")
                lines.append(f"  - [{status}] {ptype}: {d.get('content', '')[:80]}... ({time})")
        else:
            lines.append(f"### {platform.upper()} — Sin contenido programado")
    lines.insert(1, f"Total de piezas: {total}\n")
    return "\n".join(lines)


# ---- Crisis Tool Implementations ----

def _crisis_history() -> str:
    """Retorna historial de crisis."""
    if not cr_get_history:
        return "Error: modulo crisis_storage no disponible."
    return cr_get_history()


def _crisis_register(arguments: dict) -> str:
    """Registra un evento de crisis."""
    if not cr_save_crisis:
        return "Error: modulo crisis_storage no disponible."
    titulo = arguments.get("titulo", "")
    if not titulo:
        return "Error: se requiere titulo de la crisis."
    crisis = cr_save_crisis({
        "titulo": titulo,
        "descripcion": arguments.get("descripcion", ""),
        "severity": arguments.get("severity", "media"),
        "origen": arguments.get("origen", ""),
        "respuesta_elegida": arguments.get("respuesta_elegida", ""),
        "tono_respuesta": arguments.get("tono_respuesta", ""),
    })
    return f"Crisis registrada: [{crisis.get('severity', 'media').upper()}] {titulo} (ID: {crisis['id']})"


# ---- Video Tool Implementations ----

def _create_video_brief(arguments: dict) -> str:
    """Crea un brief de video."""
    if not vs_create_brief:
        return "Error: modulo video_storage no disponible."
    platform = arguments.get("platform", "")
    topic = arguments.get("topic", "")
    fmt = arguments.get("format", "short")
    duration = arguments.get("duration", "")
    if not platform or not topic or not duration:
        return "Error: se requiere platform, topic y duration."
    brief = vs_create_brief(
        platform=platform, topic=topic, format=fmt, duration=duration,
        hook=arguments.get("hook", ""),
        script=arguments.get("script", ""),
        shot_list=arguments.get("shot_list", ""),
        music_suggestions=arguments.get("music_suggestions", ""),
    )
    return (
        f"Brief de video creado exitosamente.\n"
        f"- ID: {brief['id']}\n"
        f"- Plataforma: {brief['platform']}\n"
        f"- Tema: {brief['topic']}\n"
        f"- Formato: {brief['format']} ({brief['duration']})\n"
        f"- Estado: draft (pendiente de aprobacion)"
    )


def _get_weekly_video_plan(arguments: dict) -> str:
    """Obtiene el plan de video semanal."""
    if not vs_get_plan:
        return "Error: modulo video_storage no disponible."
    week_start = arguments.get("week_start")
    plan = vs_get_plan(week_start=week_start)
    if not plan:
        return "No hay plan de video para esta semana. Usa create_video_brief para crear briefs individuales."
    return (
        f"## Plan de Video — Semana del {plan.get('week_start', 'N/A')}\n\n"
        f"{plan.get('plan_content', 'Sin contenido')}\n\n"
        f"Videos planificados: {len(plan.get('videos', []))}"
    )


def _get_trending_hooks() -> str:
    """Retorna formulas de ganchos virales."""
    if not vs_get_hooks:
        return "Error: modulo video_storage no disponible."
    return vs_get_hooks()


# ---- Calendar Tool Implementations ----

def _get_upcoming_events(arguments: dict) -> str:
    """Obtiene eventos proximos."""
    if not cal_upcoming:
        return "Error: modulo calendar_client no disponible."
    days = arguments.get("days", 7)
    events = cal_upcoming(days=days)
    if not events:
        return f"No hay eventos programados en los proximos {days} dias."
    lines = [f"## Agenda — Proximos {days} dias ({len(events)} eventos)\n"]
    for e in events:
        etype = e.get("event_type", "general").upper()
        lines.append(
            f"- **{e.get('date', '')} {e.get('time_start', '')}** [{etype}] "
            f"{e.get('title', '')}"
            f"{' @ ' + e['location'] if e.get('location') else ''}"
        )
    return "\n".join(lines)


def _create_event(arguments: dict) -> str:
    """Crea un evento en la agenda."""
    if not cal_create_event:
        return "Error: modulo calendar_client no disponible."
    title = arguments.get("title", "")
    date = arguments.get("date", "")
    time_start = arguments.get("time_start", "")
    if not title or not date or not time_start:
        return "Error: se requiere title, date y time_start."
    event = cal_create_event(
        title=title, date=date, time_start=time_start,
        time_end=arguments.get("time_end", ""),
        event_type=arguments.get("event_type", "general"),
        location=arguments.get("location", ""),
        description=arguments.get("description", ""),
        preparation_notes=arguments.get("preparation_notes", ""),
    )
    if isinstance(event, dict) and event.get("error"):
        return f"Error creando evento: {event['error']}"
    return (
        f"Evento creado exitosamente.\n"
        f"- ID: {event.get('id', 'N/A')}\n"
        f"- {event.get('title', '')} — {event.get('date', '')} {event.get('time_start', '')}\n"
        f"- Tipo: {event.get('event_type', 'general')}"
    )


def _check_conflicts(arguments: dict) -> str:
    """Verifica conflictos de agenda."""
    if not cal_check_conflicts:
        return "Error: modulo calendar_client no disponible."
    date = arguments.get("date", "")
    time_start = arguments.get("time_start", "")
    time_end = arguments.get("time_end", "")
    if not date or not time_start or not time_end:
        return "Error: se requiere date, time_start y time_end."
    conflicts = cal_check_conflicts(date=date, time_start=time_start, time_end=time_end)
    if not conflicts:
        return f"Sin conflictos para {date} {time_start}-{time_end}. El horario esta disponible."
    lines = [f"## CONFLICTOS DETECTADOS ({len(conflicts)})\n"]
    for c in conflicts:
        lines.append(f"- {c.get('time_start', '')}-{c.get('time_end', '')}: {c.get('title', '')}")
    return "\n".join(lines)


def _get_daily_agenda(arguments: dict) -> str:
    """Obtiene la agenda del dia."""
    if not cal_daily_agenda:
        return "Error: modulo calendar_client no disponible."
    date = arguments.get("date")
    return cal_daily_agenda(date=date)


# ---- Firecrawl native fallbacks (cuando MCP no esta disponible) ----

async def _firecrawl_scrape(arguments: dict) -> str:
    return "Firecrawl no disponible. Usa web_search como alternativa."


async def _firecrawl_search(arguments: dict) -> str:
    return "Firecrawl no disponible. Usa web_search como alternativa."


async def _firecrawl_extract(arguments: dict) -> str:
    return "Firecrawl no disponible. Usa web_search como alternativa."


async def _firecrawl_map(arguments: dict) -> str:
    return "Firecrawl no disponible. Usa web_search como alternativa."


# ---- News / Sheets / Alerts Tool Handlers ----

def _search_news_tool(arguments: dict) -> str:
    """Busca noticias recientes en medios colombianos."""
    if _news_search_fn is None:
        return "Error: modulo de noticias no disponible."
    return _news_search_fn(
        arguments.get("query", ""),
        arguments.get("source", "all"),
        arguments.get("days", 7),
    )


def _read_module_tool(arguments: dict) -> str:
    """Lee datos de un modulo legislativo."""
    if _sheets_read_module is None:
        return "Error: modulo de Google Sheets no disponible."
    return _sheets_read_module(
        arguments.get("module", "SENADO"),
        arguments.get("department"),
        arguments.get("party"),
        arguments.get("limit", 20),
    )


def _search_actor_tool(arguments: dict) -> str:
    """Busca un actor politico por nombre."""
    if _sheets_search_actor is None:
        return "Error: modulo de Google Sheets no disponible."
    return _sheets_search_actor(arguments.get("name", ""))


def _get_module_stats_tool(arguments: dict) -> str:
    """Obtiene estadisticas de un modulo legislativo."""
    if _sheets_get_module_stats is None:
        return "Error: modulo de Google Sheets no disponible."
    return json.dumps(
        _sheets_get_module_stats(arguments.get("module", "SENADO")),
        ensure_ascii=False,
    )


async def _create_alert_tool(arguments: dict, agent_id: str) -> str:
    """Crea una alerta en el sistema."""
    if _alerts_create_fn is None:
        return "Error: modulo de alertas no disponible."
    result = await _alerts_create_fn(
        agent_id=agent_id,
        agent_name=agent_id,
        title=arguments.get("title", ""),
        message=arguments.get("message", ""),
        severity=arguments.get("severity", "info"),
        category=arguments.get("category", "general"),
    )
    return json.dumps(result, ensure_ascii=False, default=str)


async def _get_alerts_tool() -> str:
    """Obtiene alertas recientes del sistema."""
    if _alerts_get_fn is None:
        return "Error: modulo de alertas no disponible."
    alerts = await _alerts_get_fn(limit=20)
    return json.dumps(alerts, ensure_ascii=False, default=str)


# ---- Astrology wrappers ----

def _check_required(arguments: dict, fields: list[str]) -> str | None:
    """Valida campos requeridos. Si tiene lat/lng, no exige city."""
    has_coords = arguments.get("lat") is not None and arguments.get("lng") is not None
    missing = []
    for f in fields:
        if f in ("city", "natal_city") and has_coords:
            continue  # coords replace city
        if not arguments.get(f):
            missing.append(f)
    if missing:
        labels = {"date": "fecha de nacimiento (YYYY-MM-DD)", "time": "hora de nacimiento (HH:MM)",
                  "city": "ciudad de nacimiento", "natal_date": "fecha de nacimiento (YYYY-MM-DD)",
                  "natal_time": "hora de nacimiento (HH:MM)", "natal_city": "ciudad de nacimiento",
                  "question": "la pregunta a consultar"}
        items = ", ".join(labels.get(f, f) for f in missing)
        return json.dumps({"missing_fields": missing, "message": f"Necesito que el usuario proporcione: {items}. Preguntale amablemente."}, ensure_ascii=False)
    return None


def _geo_kwargs(arguments: dict) -> dict:
    """Extract lat/lng/tz_str from arguments for kerykeion."""
    kw = {}
    if arguments.get("lat") is not None:
        kw["lat"] = float(arguments["lat"])
    if arguments.get("lng") is not None:
        kw["lng"] = float(arguments["lng"])
    if arguments.get("tz_str"):
        kw["tz_str"] = arguments["tz_str"]
    return kw


async def _ephemeris_natal(arguments: dict) -> str:
    err = _check_required(arguments, ["date", "time", "city"])
    if err: return err
    return await _astro_natal(
        date=arguments["date"], time=arguments["time"],
        city=arguments.get("city", ""), name=arguments.get("name", "Consultante"),
        **_geo_kwargs(arguments),
    )

async def _ephemeris_transits(arguments: dict) -> str:
    err = _check_required(arguments, ["natal_date", "natal_time", "natal_city"])
    if err: return err
    return await _astro_transits(
        natal_date=arguments["natal_date"], natal_time=arguments["natal_time"],
        natal_city=arguments.get("natal_city", ""), transit_date=arguments.get("transit_date", ""),
        name=arguments.get("name", "Consultante"),
        **_geo_kwargs(arguments),
    )

async def _ephemeris_synastry(arguments: dict) -> str:
    required = ["person1_date", "person1_time", "person1_city",
                "person2_date", "person2_time", "person2_city"]
    err = _check_required(arguments, required)
    if err: return err
    return await _astro_synastry(
        person1_date=arguments["person1_date"], person1_time=arguments["person1_time"],
        person1_city=arguments.get("person1_city", ""), person1_name=arguments.get("person1_name", "Persona 1"),
        person2_date=arguments["person2_date"], person2_time=arguments["person2_time"],
        person2_city=arguments.get("person2_city", ""), person2_name=arguments.get("person2_name", "Persona 2"),
        **_geo_kwargs(arguments),
    )

async def _ephemeris_horary(arguments: dict) -> str:
    return await _astro_horary(
        city=arguments.get("city", ""), question=arguments.get("question", ""),
        **_geo_kwargs(arguments),
    )

async def _ephemeris_daily(arguments: dict) -> str:
    return await _astro_daily(
        city=arguments.get("city", "Bogota"),
        **_geo_kwargs(arguments),
    )


# ---- RAG tool wrappers ----

try:
    from core.rag_tools import (
        rag_search_news as _rag_search_news_fn,
        rag_search_social as _rag_search_social_fn,
        rag_get_briefs as _rag_get_briefs_fn,
        rag_search_profiles as _rag_search_profiles_fn,
        rag_get_dashboard_summary as _rag_get_dashboard_summary_fn,
        rag_search_alerts as _rag_search_alerts_fn,
        rag_search_legal_fiscal as _rag_search_legal_fiscal_fn,
        rag_search_interviews as _rag_search_interviews_fn,
    )
except ImportError:
    _rag_search_news_fn = None
    _rag_search_social_fn = None
    _rag_get_briefs_fn = None
    _rag_search_profiles_fn = None
    _rag_get_dashboard_summary_fn = None
    _rag_search_alerts_fn = None
    _rag_search_legal_fiscal_fn = None
    _rag_search_interviews_fn = None


async def _rag_search_news(arguments: dict) -> str:
    if _rag_search_news_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_search_news_fn(**arguments)


async def _rag_search_social(arguments: dict) -> str:
    if _rag_search_social_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_search_social_fn(**arguments)


async def _rag_get_briefs(arguments: dict) -> str:
    if _rag_get_briefs_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_get_briefs_fn(**arguments)


async def _rag_search_profiles(arguments: dict) -> str:
    if _rag_search_profiles_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_search_profiles_fn(**arguments)


async def _rag_get_dashboard_summary() -> str:
    if _rag_get_dashboard_summary_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_get_dashboard_summary_fn()


async def _rag_search_alerts(arguments: dict) -> str:
    if _rag_search_alerts_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_search_alerts_fn(**arguments)


async def _rag_search_legal_fiscal(arguments: dict) -> str:
    if _rag_search_legal_fiscal_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_search_legal_fiscal_fn(**arguments)


async def _rag_search_interviews(arguments: dict) -> str:
    if _rag_search_interviews_fn is None:
        return "Error: modulo RAG no disponible."
    return await _rag_search_interviews_fn(**arguments)


# ---- Image & Video Generation ----

async def _generate_image(arguments: dict) -> str:
    """Genera imagenes con IA usando Replicate o FAL.ai."""
    import os
    prompt = arguments.get("prompt", "")
    if not prompt:
        return "Error: se requiere 'prompt' para generar la imagen."

    aspect = arguments.get("aspect_ratio", "16:9")
    style = arguments.get("style", "cinematic")
    scene_id = arguments.get("scene_id", "")

    # Intentar con FAL.ai primero (Flux), luego Replicate
    fal_key = os.getenv("FAL_KEY", "")
    replicate_key = os.getenv("REPLICATE_API_TOKEN", "")

    full_prompt = f"{prompt}, {style} style, professional quality, 8k" if style else prompt

    if fal_key:
        try:
            import httpx
            async with httpx.AsyncClient(timeout=120) as client:
                res = await client.post(
                    "https://queue.fal.run/fal-ai/flux-pro/v1.1",
                    headers={"Authorization": f"Key {fal_key}", "Content-Type": "application/json"},
                    json={
                        "prompt": full_prompt,
                        "image_size": {"width": 1280, "height": 720} if "16:9" in aspect
                        else {"width": 720, "height": 1280} if "9:16" in aspect
                        else {"width": 1024, "height": 1024},
                        "num_images": 1,
                        "enable_safety_checker": True,
                    },
                )
                if res.status_code == 200:
                    data = res.json()
                    images = data.get("images", [])
                    if images:
                        url = images[0].get("url", "")
                        result = f"Imagen generada exitosamente:\n"
                        if scene_id:
                            result += f"Escena: {scene_id}\n"
                        result += f"URL: {url}\n"
                        result += f"Prompt: {prompt}\n"
                        result += f"Estilo: {style}\nAspecto: {aspect}"
                        return result
                return f"Error FAL.ai: {res.status_code} - {res.text[:200]}"
        except Exception as e:
            logger.warning(f"[generate_image] FAL.ai error: {e}")

    if replicate_key:
        try:
            import httpx
            async with httpx.AsyncClient(timeout=120) as client:
                res = await client.post(
                    "https://api.replicate.com/v1/predictions",
                    headers={"Authorization": f"Bearer {replicate_key}", "Content-Type": "application/json"},
                    json={
                        "version": "black-forest-labs/flux-1.1-pro",
                        "input": {"prompt": full_prompt, "aspect_ratio": aspect},
                    },
                )
                if res.status_code in (200, 201):
                    data = res.json()
                    output = data.get("output")
                    if output:
                        url = output if isinstance(output, str) else output[0]
                        result = f"Imagen generada exitosamente:\n"
                        if scene_id:
                            result += f"Escena: {scene_id}\n"
                        result += f"URL: {url}\nPrompt: {prompt}\nEstilo: {style}"
                        return result
                    return f"Imagen en cola de generacion. ID: {data.get('id', 'unknown')}. Consulta en unos segundos."
                return f"Error Replicate: {res.status_code} - {res.text[:200]}"
        except Exception as e:
            logger.warning(f"[generate_image] Replicate error: {e}")

    # Fallback: no hay API key configurada — devolver instrucciones detalladas
    return (
        f"[IMAGEN GENERADA - PREVIEW]\n"
        f"Prompt: {full_prompt}\n"
        f"Aspecto: {aspect}\n"
        f"Estilo: {style}\n"
        f"{'Escena: ' + scene_id if scene_id else ''}\n\n"
        f"NOTA: Para generar imagenes reales, configura FAL_KEY o REPLICATE_API_TOKEN en .env\n"
        f"Sin API key, el agente describira la imagen detalladamente para que pueda ser generada manualmente."
    )


async def _generate_video_scenes(arguments: dict) -> str:
    """Genera un storyboard de video con escenas, prompts visuales y plan de ensamblaje."""
    concept = arguments.get("concept", "")
    if not concept:
        return "Error: se requiere 'concept' para generar el video."

    platform = arguments.get("platform", "tiktok")
    duration = arguments.get("duration_seconds", 30)
    style = arguments.get("style", "cinematic")
    num_scenes = min(max(arguments.get("num_scenes", 5), 3), 10)
    text_overlays = arguments.get("include_text_overlays", True)
    music_mood = arguments.get("music_mood", "energetic")

    scene_duration = round(duration / num_scenes, 1)

    # Generar cada escena con imagen
    scenes = []
    for i in range(1, num_scenes + 1):
        scene_id = f"scene_{i:02d}"
        # Generar imagen para esta escena
        img_result = await _generate_image({
            "prompt": f"Scene {i}/{num_scenes} for {platform} video about: {concept}. "
                      f"Scene focus: {'Opening hook shot' if i == 1 else 'Closing call-to-action' if i == num_scenes else f'Development scene {i}'}",
            "aspect_ratio": "9:16" if platform in ("tiktok", "instagram_reel", "youtube_shorts") else "16:9",
            "style": style,
            "scene_id": scene_id,
        })

        scenes.append({
            "scene_id": scene_id,
            "duration_s": scene_duration,
            "image_result": img_result,
            "transition": "fade" if i == 1 else "cut" if i == num_scenes else "slide",
        })

    # Construir resultado
    result = f"STORYBOARD DE VIDEO GENERADO\n"
    result += f"{'='*40}\n"
    result += f"Concepto: {concept}\n"
    result += f"Plataforma: {platform}\n"
    result += f"Duracion: {duration}s | Escenas: {num_scenes}\n"
    result += f"Estilo: {style} | Musica: {music_mood}\n\n"

    for s in scenes:
        result += f"--- {s['scene_id']} ({s['duration_s']}s) ---\n"
        result += f"{s['image_result']}\n"
        result += f"Transicion: {s['transition']}\n\n"

    result += f"\nPLAN DE ENSAMBLAJE:\n"
    result += f"1. Importar {num_scenes} imagenes generadas en editor de video\n"
    result += f"2. Aplicar efecto Ken Burns (zoom lento) a cada escena\n"
    result += f"3. Duracion por escena: {scene_duration}s\n"
    result += f"4. Agregar transiciones: fade in/out, cortes dinamicos\n"
    result += f"5. Musica sugerida: mood '{music_mood}'\n"
    if text_overlays:
        result += f"6. Agregar textos overlay en cada escena\n"
    result += f"7. Exportar en formato {'vertical 9:16' if platform in ('tiktok', 'instagram_reel', 'youtube_shorts') else 'horizontal 16:9'}\n"

    return result


# ---- Generación de documentos descargables ----

# Resolver opcional agent_id -> nombre legible (inyectado por app.py tras cargar
# el orquestador). Desacopla tools.py del registro de agentes (evita import
# circular). Si no está, se humaniza el agent_id.
_agent_name_resolver = None


def set_agent_name_resolver(fn) -> None:
    global _agent_name_resolver
    _agent_name_resolver = fn


def _agent_label(agent_id: str) -> str:
    if agent_id and _agent_name_resolver:
        try:
            name = _agent_name_resolver(agent_id)
            if name:
                return name
        except Exception:
            pass
    if agent_id:
        return agent_id.replace("_", " ").title()
    return "PalomaOS"


def _generar_documento(arguments: dict, agent_id: str = "", user_id: str = "") -> dict:
    """Genera un .docx universal y lo guarda con scoping por usuario."""
    from features.documents import build_docx
    from features.documents.storage import save_generated_docx

    titulo = (arguments.get("titulo") or "Documento").strip()
    secciones = arguments.get("secciones") or []
    if not secciones:
        return ("No generé el documento: faltan 'secciones' con el contenido "
                "estructurado. Arma al menos un encabezado y un párrafo y reintenta.")

    agente = _agent_label(agent_id)
    try:
        content = build_docx(arguments, agente=agente)
    except Exception as e:
        logger.exception("Error generando .docx")
        return f"Error generando el documento Word: {e}"

    meta = save_generated_docx(
        content, filename=f"{titulo}.docx", user_id=user_id or "default",
        agent_id=agent_id, kind="docx", title=titulo,
    )
    return {
        "type": "generated_file",
        "text": (
            f"Documento Word generado: «{titulo}». Está listo para descargar "
            f"({round(meta['size']/1024)} KB). Dile brevemente al usuario que el "
            f"documento quedó listo y que puede descargarlo con el botón. NO copies "
            f"su contenido en el chat."
        ),
        "attachment": {
            "file_id": meta["id"],
            "filename": meta["filename"],
            "title": titulo,
            "kind": "docx",
            "size": meta["size"],
            "download_url": f"/api/documents/download/{meta['id']}",
        },
    }


def _generar_tutela(arguments: dict, agent_id: str = "", user_id: str = "") -> dict:
    """Genera un BORRADOR de acción de tutela (.docx) con marca de agua."""
    from features.documents import build_tutela
    from features.documents.storage import save_generated_docx

    faltan = [k for k in ("accionante", "accionado", "hechos",
                          "derechos_vulnerados", "pretensiones")
              if not arguments.get(k)]
    if faltan:
        return ("No generé la tutela todavía: faltan datos obligatorios "
                f"({', '.join(faltan)}). Pregúntalos al usuario y reintenta.")

    agente = _agent_label(agent_id)
    try:
        content = build_tutela(arguments, agente=agente)
    except Exception as e:
        logger.exception("Error generando tutela")
        return f"Error generando el borrador de tutela: {e}"

    nombre = (arguments.get("accionante") or {}).get("nombre") or "accionante"
    titulo = f"Tutela - {nombre}"
    meta = save_generated_docx(
        content, filename=f"{titulo}.docx", user_id=user_id or "default",
        agent_id=agent_id, kind="tutela", title=titulo,
    )
    return {
        "type": "generated_file",
        "text": (
            f"BORRADOR de acción de tutela generado para {nombre}. Listo para "
            f"descargar (.docx). RECUÉRDALE al usuario, de forma clara, que es un "
            f"BORRADOR que debe ser revisado y firmado por un abogado titulado y "
            f"que las citas normativas deben verificarse. NO copies el documento "
            f"en el chat."
        ),
        "attachment": {
            "file_id": meta["id"],
            "filename": meta["filename"],
            "title": titulo,
            "kind": "tutela",
            "size": meta["size"],
            "download_url": f"/api/documents/download/{meta['id']}",
        },
    }


# ---- Tool Dispatch ----

_TOOL_DISPATCH = {
    "generar_documento": _generar_documento,
    "generar_tutela": _generar_tutela,
    # derecho_rag externo (Plan v1.1 — Fase 0.5, Atlas corpus juridico)
    "derecho_rag_search": _derecho_rag_search,
    "derecho_rag_health": _derecho_rag_health,
    # KB Universal (Plan v1.1 — Fase 0)
    "kb_search": _kb_search,
    "web_search": _web_search,
    "read_file": _read_file,
    "list_documents": _list_documents,
    "list_agents": _list_agents,
    "google_trends": _google_trends,
    "google_trends_related": _google_trends_related,
    "google_trending": _google_trending,
    "generate_chart": _generate_chart,
    "save_memory": _save_memory,
    "whatsapp_send_text": _whatsapp_send_text,
    "whatsapp_send_poll": _whatsapp_send_poll,
    "whatsapp_check_number": _whatsapp_check_number,
    "whatsapp_group_info": _whatsapp_group_info,
    "whatsapp_compliance_check": _whatsapp_compliance_check,
    # Social Media
    "social_search": _social_search,
    "social_get_comments": _social_get_comments,
    "social_analyze_sentiment": _social_analyze_sentiment,
    "social_generate_response": _social_generate_response,
    "social_get_pending": _social_get_pending,
    "social_get_stats": _social_get_stats,
    "social_get_candidates_comparison": _social_get_candidates_comparison,
    "alerts_get_stats": _alerts_get_stats,
    # YouTube
    "youtube_search_comments": _youtube_search_comments,
    "youtube_video_comments": _youtube_video_comments,
    "youtube_post_reply": _youtube_post_reply,
    "youtube_video_stats": _youtube_video_stats,
    # Meta (Facebook + Instagram)
    "facebook_page_comments": _facebook_page_comments,
    "facebook_reply_comment": _facebook_reply_comment,
    "instagram_media_comments": _instagram_media_comments,
    "instagram_reply_comment": _instagram_reply_comment,
    # LinkedIn
    "linkedin_search_posts": _linkedin_search_posts,
    "linkedin_post_comments": _linkedin_post_comments,
    "linkedin_profile_info": _linkedin_profile_info,
    # Legal
    "legal_search": _legal_search,
    "legal_get_alerts": _legal_get_alerts,
    "legal_risk_summary": _legal_risk_summary,
    "legal_draft_communication": _legal_draft_communication,
    "legal_case_status": _legal_case_status,
    # Fiscal / SECOP II
    "secop_search_contracts": _secop_search_contracts,
    "secop_contract_detail": _secop_contract_detail,
    "secop_contractor_history": _secop_contractor_history,
    "secop_recent_contracts": _secop_recent_contracts,
    "datos_gov_query": _datos_gov_query,
    "fiscal_alert_create": _fiscal_alert_create,
    "fiscal_get_alerts": _fiscal_get_alerts,
    "fiscal_get_stats": _fiscal_get_stats,
    "fiscal_generate_report": _fiscal_generate_report,
    "fiscal_cross_reference": _fiscal_cross_reference,
    # DIAN / facturación electrónica / sanciones
    "dian_validate_nit": _dian_validate_nit,
    "dian_consult_cufe": _dian_consult_cufe,
    "dian_consult_rut": _dian_consult_rut,
    "dian_check_sanctions": _dian_check_sanctions,
    "dian_parse_ubl": _dian_parse_ubl,
    # Orquestación fiscal+jurídico
    "fiscal_legal_check": _fiscal_legal_check,
    "candidate_fiscal_footprint": _candidate_fiscal_footprint,
    # Strategy
    "get_strategy_directives": _get_strategy_directives,
    "publish_strategy": _publish_strategy,
    "get_daily_inputs": _get_daily_inputs,
    # Content
    "create_draft_post": _create_draft_post,
    "get_content_calendar": _get_content_calendar,
    # Crisis
    "crisis_history": _crisis_history,
    "crisis_register": _crisis_register,
    # Video
    "create_video_brief": _create_video_brief,
    "get_weekly_video_plan": _get_weekly_video_plan,
    "get_trending_hooks": _get_trending_hooks,
    # Image & Video Generation
    "generate_image": _generate_image,
    "generate_video_scenes": _generate_video_scenes,
    # Calendar
    "get_upcoming_events": _get_upcoming_events,
    "create_event": _create_event,
    "check_conflicts": _check_conflicts,
    "get_daily_agenda": _get_daily_agenda,
    # Firecrawl (fallback nativo si MCP no disponible)
    "firecrawl_scrape": _firecrawl_scrape,
    "firecrawl_search": _firecrawl_search,
    "firecrawl_extract": _firecrawl_extract,
    "firecrawl_map": _firecrawl_map,
    # News
    "search_news": _search_news_tool,
    # Google Sheets
    "read_module": _read_module_tool,
    "search_actor": _search_actor_tool,
    "get_module_stats": _get_module_stats_tool,
    # Alerts
    "create_alert": _create_alert_tool,
    "get_alerts": _get_alerts_tool,
    # Astrology (ephemeris) — wrappers v4 legacy
    "ephemeris_natal": _ephemeris_natal,
    "ephemeris_transits": _ephemeris_transits,
    "ephemeris_synastry": _ephemeris_synastry,
    "ephemeris_horary": _ephemeris_horary,
    "ephemeris_daily": _ephemeris_daily,
    # Astrology v5 — 17 nuevas tools (core/astrology/ — Kerykeion v5 factories +
    # swisseph nativo). Se mergean dinámicamente desde astrology_v5_tools.
    # Las dependencies del módulo se importan tarde (lazy) para no romper si
    # alguien tira tools.py sin Kerykeion v5 disponible.
    **__import__("core.astrology_v5_tools", fromlist=["TOOL_HANDLERS_V5"]).TOOL_HANDLERS_V5,
    # RAG (consulta integral de datos)
    "rag_search_news": _rag_search_news,
    "rag_search_social": _rag_search_social,
    "rag_get_briefs": _rag_get_briefs,
    "rag_search_profiles": _rag_search_profiles,
    "rag_get_dashboard_summary": _rag_get_dashboard_summary,
    "rag_search_alerts": _rag_search_alerts,
    "rag_search_legal_fiscal": _rag_search_legal_fiscal,
    "rag_search_interviews": _rag_search_interviews,
}

# Tools that receive agent_id as second parameter
_AGENT_ID_TOOLS = {"save_memory", "create_alert", "kb_search"}

# Tools de generación de documentos: firma (arguments, agent_id, user_id) y
# retornan dict {type:"generated_file", text, attachment} en vez de string.
_DOCUMENT_TOOLS = {"generar_documento", "generar_tutela"}

# Tools that take no arguments
_NO_ARGS_TOOLS = {"list_documents", "social_get_pending", "legal_get_alerts", "legal_risk_summary", "get_strategy_directives", "get_daily_inputs", "get_trending_hooks", "crisis_history", "get_alerts", "rag_get_dashboard_summary", "derecho_rag_health"}
# NOTA: ephemeris_void_of_course y ephemeris_mundane_climate aceptan args
# vacíos pero exigen el parámetro `args: dict` — NO los pongas en _NO_ARGS_TOOLS,
# el dispatcher los llamaría sin argumento y rompería con TypeError.


# ─── Merge schemas v5 al TOOL_SCHEMAS global ───
# Esto va al final del archivo (post-declaración) para no introducir orden
# implícito. Las definiciones viven en core/astrology_v5_tools.py.
try:
    from core.astrology_v5_tools import TOOL_SCHEMAS_V5 as _ASTRO_V5_SCHEMAS
    for _name, _schema in _ASTRO_V5_SCHEMAS.items():
        TOOL_SCHEMAS[_name] = _schema
except ImportError as _e:
    import logging as _logging
    _logging.getLogger("tools").warning(
        f"[Astro v5] No se pudieron cargar los schemas v5: {_e}"
    )


# Reference to MCP manager (set by app.py after startup)
_mcp_manager = None


def set_mcp_manager(manager) -> None:
    """Inyecta el MCPManager para fallback de tools MCP."""
    global _mcp_manager
    _mcp_manager = manager


async def call_tool(
    name: str,
    arguments: dict,
    *,
    agent_id: str = "",
    user_id: str = "",
) -> str:
    """Ejecuta una herramienta nativa o MCP y retorna el resultado como texto.

    `user_id` se propaga a tools sensibles que particionan datos por usuario
    (actualmente solo `save_memory`). Si la tool soporta ambos params, los
    recibe; si solo soporta uno, llamamos con la firma correcta.
    """
    # 1. Intentar tool nativa
    handler = _TOOL_DISPATCH.get(name)
    if handler:
        if name in _DOCUMENT_TOOLS:
            # Generación de documentos: necesita agent_id (para autoría/portada)
            # y user_id (para scoping de propiedad del archivo descargable).
            result = handler(arguments, agent_id, user_id)
        elif name == "save_memory":
            # Tool con firma especial (agent_id + user_id) — fix 2026-05 para
            # aislamiento por usuario.
            result = handler(arguments, agent_id, user_id)
        elif name in _AGENT_ID_TOOLS:
            result = handler(arguments, agent_id)
        elif name in _NO_ARGS_TOOLS:
            result = handler()
        else:
            result = handler(arguments)
        return await result if asyncio.iscoroutine(result) else result

    # 2. Fallback: intentar MCP tool
    if _mcp_manager and name in _mcp_manager._tools:
        return await _mcp_manager.call_tool(name, arguments)

    return f"Error: herramienta '{name}' no encontrada."
