"""
PalomaOS - Handler de redes sociales.
Recolecta menciones via DuckDuckGo, analiza sentimiento con DeepSeek LLM,
gestiona cola de aprobacion de respuestas y broadcasting SSE.
"""
import asyncio
import json
import math
import re
import hashlib
from collections import Counter, deque
from datetime import datetime, timezone, timedelta

try:
    from ddgs import DDGS
except ImportError:
    try:
        from duckduckgo_search import DDGS
    except ImportError:
        DDGS = None

from config import (
    SOCIAL_MEDIA_KEYWORDS, SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS,
    SOCIAL_MEDIA_POLL_INTERVAL, WAR_ROOM_PHONE,
    get_llm_client, MODEL_NAME,
)
from logger import get_logger

logger = get_logger("social_media_handler")
from storage.social_media_storage import (
    save_comment, save_comment_async, get_comments, get_comments_async,
    save_pending_response,
    get_pending_responses, approve_response, reject_response,
    save_sentiment_aggregate, get_settings, update_settings,
    is_human_approval_enabled,
    approve_response_async, reject_response_async,
    save_comments_batch, save_sentiment_aggregate_async,
)

# Reusar crisis detection de WhatsApp
try:
    from handlers.whatsapp_handler import CRISIS_PATTERN
except ImportError:
    CRISIS_PATTERN = re.compile(
        r"escandalo|denuncia|fraude|corrupcion|soborno|fake\s*news|"
        r"noticia\s+falsa|desinformacion|manipulacion|amenaza|hackeo|"
        r"filtracion|video\s+comprometedor|audio\s+filtrado",
        re.IGNORECASE,
    )

# Filtro de relevancia: solo guardar comentarios que mencionan temas de campaña
_RELEVANCE_TERMS = re.compile(
    # Candidatos presidenciales 2026
    r"clara\s*lopez|lopez\s*obregon|esperanza\s*democr|"
    r"oscar\s*lizcano|lizcano\s*arango|coalicion\s*familia|"
    r"raul\s*botero|botero\s*jaramillo|romper\s*el\s*sistema|"
    r"miguel\s*uribe|uribe\s*londono|democrata\s*colombiano|"
    r"sondra\s*macollins|macollins|abogada\s*de\s*hierro|"
    r"ivan\s*cepeda|cepeda\s*castro|pacto\s*hist|pacto\s*historico|"
    r"abelardo|espriella|defensores\s*de\s*la\s*patria|"
    r"claudia\s*lopez|claudia\s*imparables|"
    r"paloma|valencia|centro\s*democr|palomavalencia|"
    r"sergio\s*fajardo|fajardo|dignidad\s*compromiso|"
    r"roy\s*barreras|barreras\s*montealegre|la\s*fuerza\s*partido|"
    r"pipe\s*cordoba|felipe\s*cordoba|"
    # Partidos y movimientos
    r"uribe|uribis|uribismo|"
    r"colombia\s*humana|"
    r"partido\s*conservador|partido\s*liberal|cambio\s*radical|"
    r"alianza\s*verde|polo\s*democr|"
    r"coalicion|nueva\s*fuerza|"
    # Gobierno actual y figuras
    r"petro|gustavo\s*petro|francia\s*marquez|"
    # Gobierno e instituciones
    r"gobierno|president|ministr|congres|senado|camara|"
    r"registradur|CNE|consejo\s*electoral|procuradur|contralor|fiscal|"
    # Temas electorales
    r"campana|candidat|eleccion|elecci|votacion|votar|primera\s*vuelta|"
    r"segunda\s*vuelta|encuesta|tarjeton|inscripcion|"
    # Temas de campaña clave
    r"seguridad|inseguridad|econom|reforma|impuesto|tributari|"
    r"corrupcion|paz\s*total|narcotrafic|extradicion|"
    r"EPS|salud|pension|educacion|empleo|desempleo|"
    r"migracion|venezolan|frontera|"
    r"miner[io]|fracking|ambiental|glifosato|"
    # Medios y opinion
    r"derecha|izquierda|oposicion|oficialismo|"
    r"fake\s*news|desinformacion|manipulacion",
    re.IGNORECASE,
)

# ---- Deteccion de entidades politicas para sentimiento por tema ----
POLITICAL_ENTITIES = {
    # ---- Candidatos presidenciales 2026 ----
    "clara_lopez": {
        "label": "Clara Eugenia López Obregón",
        "pattern": re.compile(
            r"clara\s*lopez|lopez\s*obregon|clara\s*eugenia|esperanza\s*democr",
            re.IGNORECASE,
        ),
    },
    "oscar_lizcano": {
        "label": "Óscar Mauricio Lizcano Arango",
        "pattern": re.compile(
            r"oscar\s*lizcano|lizcano\s*arango|lizcano\s*president|coalicion\s*familia",
            re.IGNORECASE,
        ),
    },
    "raul_botero": {
        "label": "Raúl Santiago Botero Jaramillo",
        "pattern": re.compile(
            r"raul\s*botero|botero\s*jaramillo|romper\s*el\s*sistema",
            re.IGNORECASE,
        ),
    },
    "miguel_uribe": {
        "label": "Miguel Uribe Londoño",
        "pattern": re.compile(
            r"miguel\s*uribe|uribe\s*londono|democrata\s*colombiano",
            re.IGNORECASE,
        ),
    },
    "sondra_macollins": {
        "label": "Sondra Macollins Garvin Pinto",
        "pattern": re.compile(
            r"sondra\s*macollins|macollins\s*garvin|abogada\s*de\s*hierro|macollins",
            re.IGNORECASE,
        ),
    },
    "ivan_cepeda": {
        "label": "Iván Cepeda Castro",
        "pattern": re.compile(
            r"ivan\s*cepeda|cepeda\s*candidat|cepeda\s*president|senador\s*cepeda|"
            r"cepeda\s*castro|cepeda\s*pacto|cepeda\s*izquierda|"
            r"(?<!\w)cepeda(?!\w)(?!.*(?:lorna|actriz|famosos|casa\s*de))",
            re.IGNORECASE,
        ),
    },
    "abelardo_espriella": {
        "label": "Abelardo Gabriel de la Espriella",
        "pattern": re.compile(
            r"abelardo\s*espriella|de\s*la\s*espriella|abelardo\s*gabriel|"
            r"defensores\s*de\s*la\s*patria|espriella\s*president",
            re.IGNORECASE,
        ),
    },
    "claudia_lopez": {
        "label": "Claudia Nayibe López Hernández",
        "pattern": re.compile(
            r"claudia\s*lopez|lopez\s*hernandez|claudia\s*imparables|"
            r"claudia\s*nayibe|claudia\s*president",
            re.IGNORECASE,
        ),
    },
    "paloma_valencia": {
        "label": "Paloma Susana Valencia Laserna",
        "pattern": re.compile(
            r"paloma\s*valencia|valencia\s*laserna|palomavalencia|paloma\s*2026|"
            r"paloma\s*president",
            re.IGNORECASE,
        ),
    },
    "sergio_fajardo": {
        "label": "Sergio Fajardo Valderrama",
        "pattern": re.compile(
            r"sergio\s*fajardo|fajardo\s*valderrama|fajardo\s*president|"
            r"dignidad\s*compromiso",
            re.IGNORECASE,
        ),
    },
    "roy_barreras": {
        "label": "Roy Leonardo Barreras Montealegre",
        "pattern": re.compile(
            r"roy\s*barreras|barreras\s*montealegre|barreras\s*president|"
            r"la\s*fuerza\s*partido",
            re.IGNORECASE,
        ),
    },
    "pipe_cordoba": {
        "label": "Pipe Córdoba",
        "pattern": re.compile(
            r"pipe\s*cordoba|felipe\s*cordoba|cordoba\s*president",
            re.IGNORECASE,
        ),
    },
    # ---- Partidos y movimientos ----
    "centro_democratico": {
        "label": "Centro Democrático",
        "pattern": re.compile(
            r"centro\s*democr|uribis|uribismo",
            re.IGNORECASE,
        ),
    },
    "pacto_historico": {
        "label": "Pacto Histórico",
        "pattern": re.compile(
            r"pacto\s*hist|colombia\s*humana|progresismo|progresista",
            re.IGNORECASE,
        ),
    },
    # ---- Gobierno actual ----
    "gustavo_petro": {
        "label": "Gustavo Petro (Presidente)",
        "pattern": re.compile(
            r"petro|gustavo\s*petro|presidente\s*petro|gobierno\s*petro",
            re.IGNORECASE,
        ),
    },
    # ---- Temas clave ----
    "seguridad": {
        "label": "Seguridad",
        "pattern": re.compile(
            r"seguridad|inseguridad|homicidio|hurto|robo|narcotrafic|extradicion|"
            r"policia|ejercito|fuerza\s*publica|crimen",
            re.IGNORECASE,
        ),
    },
    "economia": {
        "label": "Economía",
        "pattern": re.compile(
            r"econom|impuesto|tributari|inflacion|desempleo|empleo|dolar|"
            r"reforma\s*tributar|salario|costo\s*de\s*vida|pobreza",
            re.IGNORECASE,
        ),
    },
    "paz_total": {
        "label": "Paz Total",
        "pattern": re.compile(
            r"paz\s*total|proceso\s*de\s*paz|dialogo|negociacion|guerrilla|ELN|FARC|"
            r"disidencia|cese\s*al\s*fuego",
            re.IGNORECASE,
        ),
    },
    "salud_eps": {
        "label": "Salud / EPS",
        "pattern": re.compile(
            r"EPS|salud|reforma\s*salud|hospital|pension|sistema\s*de\s*salud",
            re.IGNORECASE,
        ),
    },
    "corrupcion": {
        "label": "Corrupción",
        "pattern": re.compile(
            r"corrupcion|corrupto|robar|peculado|soborno|clientelism|mermelada",
            re.IGNORECASE,
        ),
    },
}


CANDIDATE_IDS = [
    "clara_lopez", "oscar_lizcano", "raul_botero", "miguel_uribe",
    "sondra_macollins", "ivan_cepeda", "abelardo_espriella",
    "claudia_lopez", "paloma_valencia", "sergio_fajardo",
    "roy_barreras", "pipe_cordoba",
]

# ---- Candidate Priority & Weighted Extraction ----
# Priority candidates get 3x search queries; others get 1x
CANDIDATE_PRIORITY = {
    "paloma_valencia": 3,
    "abelardo_espriella": 3,
    "ivan_cepeda": 3,
    "pipe_cordoba": 3,
    "clara_lopez": 1,
    "oscar_lizcano": 1,
    "raul_botero": 1,
    "miguel_uribe": 1,
    "sondra_macollins": 1,
    "claudia_lopez": 1,
    "sergio_fajardo": 1,
    "roy_barreras": 1,
}

CANDIDATE_SEARCH_TERMS = {
    "paloma_valencia": [
        "Paloma Valencia", "PalomaValencia", "Valencia Laserna",
        "Paloma presidenta 2026", "ConFirmezaYCorazon",
        "Paloma Centro Democratico", "senadora Paloma Valencia",
    ],
    "abelardo_espriella": [
        "Abelardo de la Espriella", "de la Espriella presidente",
        "Espriella candidato", "Defensores de la Patria",
        "Espriella 2026", "abogado Espriella",
    ],
    "ivan_cepeda": [
        "Ivan Cepeda", "Cepeda Castro", "Cepeda presidente",
        "Cepeda Pacto Historico", "Cepeda candidato 2026",
        "senador Cepeda", "Cepeda izquierda",
    ],
    "pipe_cordoba": [
        "Pipe Cordoba", "Carlos Felipe Cordoba", "Cordoba Larrarte",
        "Felipe Cordoba excontralor", "Pipe Cordoba presidente",
        "Pipe Cordoba 2026", "Volvamos a Confiar", "VolvamosAConfiar",
        "@pipecordoba",
    ],
    "clara_lopez": [
        "Clara Lopez Obregon", "Esperanza Democratica", "Clara Lopez presidenta",
        "Clara Eugenia Lopez", "Clara Lopez 2026", "Clara Lopez candidata",
    ],
    "oscar_lizcano": [
        "Oscar Lizcano", "Coalicion FAMILIA", "Lizcano presidente",
        "Oscar Lizcano 2026", "Lizcano candidato", "Lizcano Arango",
    ],
    "raul_botero": [
        "Raul Botero", "Romper el sistema", "Botero Jaramillo",
        "Raul Botero presidente", "Botero candidato 2026",
    ],
    "miguel_uribe": [
        "Miguel Uribe Londono", "Democrata Colombiano", "Miguel Uribe presidente",
        "Miguel Uribe Turbay", "Uribe Turbay 2026", "Miguel Uribe candidato",
    ],
    "sondra_macollins": [
        "Sondra Macollins", "abogada de hierro", "Macollins presidenta",
        "Macollins 2026", "Macollins candidata",
    ],
    "claudia_lopez": [
        "Claudia Lopez presidenta", "Claudia imparables", "Claudia Lopez 2026",
        "ClaudiaLopez", "Claudia Lopez Hernandez", "Claudia candidata",
    ],
    "sergio_fajardo": [
        "Sergio Fajardo", "Dignidad Compromiso", "Fajardo presidente",
        "Fajardo 2026", "Fajardo Valderrama", "Fajardo candidato",
    ],
    "roy_barreras": [
        "Roy Barreras", "La Fuerza partido", "Roy Barreras presidente",
        "Barreras 2026", "Barreras Montealegre", "Roy candidato",
    ],
}

_keyword_cycle_counter = 0


def _get_weighted_keywords_for_cycle() -> list[str]:
    """Genera keywords ponderados por prioridad de candidato.
    Usa TODOS los terminos de cada candidato, no solo 3.
    Candidatos prioritarios obtienen repeticiones extra.
    """
    global _keyword_cycle_counter
    _keyword_cycle_counter += 1

    weighted: list[str] = []
    for cid, terms in CANDIDATE_SEARCH_TERMS.items():
        weight = CANDIDATE_PRIORITY.get(cid, 1)
        if not terms:
            continue
        # Usar TODOS los terminos de busqueda del candidato
        for _ in range(weight):
            weighted.extend(terms)

    # General election terms (always included)
    weighted.extend([
        "elecciones 2026 Colombia", "candidatos presidenciales Colombia 2026",
        "encuestas presidenciales 2026", "debate presidencial Colombia",
        "primera vuelta Colombia 2026", "encuesta CNC Colombia",
        "encuesta Invamer Colombia", "encuesta Datexco Colombia",
    ])

    # Tambien incluir los opportunity keywords del config
    from config import SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS
    weighted.extend(SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS)

    return weighted


def detect_entities(text: str) -> list[str]:
    """Detecta qué entidades políticas se mencionan en un texto."""
    return [
        entity_id
        for entity_id, entity in POLITICAL_ENTITIES.items()
        if entity["pattern"].search(text)
    ]


# ---- In-memory state ----

# SSE subscribers para comentarios en tiempo real
social_media_subscribers: list[asyncio.Queue] = []

# SSE subscribers para respuestas pendientes
pending_response_subscribers: list[asyncio.Queue] = []

# Buffer de items recientes para nuevos SSE subscribers
recent_social_items: deque = deque(maxlen=100)

# SSE subscribers para alertas del War Room (crisis, high-severity)
war_room_alert_subscribers: list[asyncio.Queue] = []

# Buffer de alertas recientes del War Room para nuevos SSE subscribers
recent_war_room_alerts: deque = deque(maxlen=50)

# Deduplicacion con bounded cache (evita memory leak)
from collections import OrderedDict

class _BoundedSet:
    """Set con tamano maximo. Elimina los mas viejos al exceder."""
    def __init__(self, maxsize: int = 20000):
        self._data: OrderedDict[str, None] = OrderedDict()
        self._maxsize = maxsize

    def __contains__(self, key: str) -> bool:
        return key in self._data

    def add(self, key: str):
        if key in self._data:
            self._data.move_to_end(key)
        else:
            self._data[key] = None
            if len(self._data) > self._maxsize:
                self._data.popitem(last=False)

_seen_ids = _BoundedSet(maxsize=200000)

# Persistencia de IDs de deduplicacion para sobrevivir reinicios
from pathlib import Path as _Path
_SEEN_IDS_FILE = _Path("social_media_data/seen_ids.json")
_seen_ids_counter = 0  # Contador para guardar cada N inserciones

def _load_seen_ids():
    """Carga IDs vistos de disco al iniciar."""
    if _SEEN_IDS_FILE.exists():
        try:
            with open(_SEEN_IDS_FILE) as f:
                ids = json.load(f)
            for id_ in ids[-200000:]:
                _seen_ids.add(id_)
            logger.info(f"[Social] Cargados {len(ids)} IDs de dedup desde disco")
        except Exception as e:
            logger.warning(f"[Social] Error cargando seen_ids: {e}")

def _save_seen_ids():
    """Persiste IDs vistos a disco."""
    try:
        ids = list(_seen_ids._data.keys())
        _SEEN_IDS_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = _SEEN_IDS_FILE.with_suffix(".tmp")
        with open(tmp, "w") as f:
            json.dump(ids, f)
        tmp.replace(_SEEN_IDS_FILE)
    except Exception as e:
        logger.warning(f"[Social] Error guardando seen_ids: {e}")

_load_seen_ids()


# ---- Sentiment Analysis (via DeepSeek LLM) ----

_SENTIMENT_PROMPT = (
    "Clasifica el sentimiento del siguiente texto en español. "
    "Responde SOLO con un JSON valido: {\"label\": \"POS\"|\"NEG\"|\"NEU\", "
    "\"scores\": {\"POS\": float, \"NEG\": float, \"NEU\": float}}. "
    "Los scores deben sumar 1.0. Sin explicaciones.\n\nTexto: "
)

def _neutral_fallback(reason: str) -> dict:
    """Sentiment neutral degradado, etiquetado con la razón del fallback.

    El campo `status` permite distinguir en MongoDB un análisis legítimamente
    neutro (status=llm_ok) de uno degradado por error (status=fallback_*).
    Sin esta distinción, los dashboards inflan 'NEU' cuando el LLM falla.
    """
    return {
        "label": "NEU",
        "scores": {"POS": 0.33, "NEG": 0.33, "NEU": 0.34},
        "status": f"fallback_{reason}",
    }

# Pool compartido para analyze_sentiment cuando se invoca desde async context.
# Antes se creaba un ThreadPoolExecutor NUEVO por llamada + asyncio.run dentro,
# lo que bajo carga (cientos de items/minuto) explotaba en cientos de threads
# + event loops ad-hoc. Ahora un pool estable de 4 workers por proceso.
import concurrent.futures as _futures
_SENTIMENT_POOL: _futures.ThreadPoolExecutor | None = None


def _get_sentiment_pool() -> _futures.ThreadPoolExecutor:
    global _SENTIMENT_POOL
    if _SENTIMENT_POOL is None:
        _SENTIMENT_POOL = _futures.ThreadPoolExecutor(
            max_workers=4, thread_name_prefix="sentiment"
        )
    return _SENTIMENT_POOL


def _sentiment_run_in_new_loop(text: str) -> dict:
    """Corre _analyze_sentiment_async en un loop fresco (del thread del pool)."""
    loop = asyncio.new_event_loop()
    try:
        asyncio.set_event_loop(loop)
        return loop.run_until_complete(_analyze_sentiment_async(text))
    finally:
        loop.close()


def analyze_sentiment(text: str) -> dict:
    """Analiza sentimiento de un texto via DeepSeek (sync wrapper). Retorna {label, scores}."""
    try:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop is not None and loop.is_running():
            # Dentro de async context: delegar al pool compartido, no crear uno nuevo.
            fut = _get_sentiment_pool().submit(_sentiment_run_in_new_loop, text)
            return fut.result(timeout=15)
        # Contexto sync puro: asyncio.run es seguro
        return asyncio.run(_analyze_sentiment_async(text))
    except _futures.TimeoutError:
        logger.warning("[Social] analyze_sentiment timeout >15s; neutral fallback")
        return _neutral_fallback("timeout")
    except Exception as e:
        logger.warning(f"[Social] analyze_sentiment fallo: {e}; neutral fallback")
        return _neutral_fallback("sync_error")


async def _analyze_sentiment_async(text: str) -> dict:
    """Llamada async a DeepSeek para analisis de sentimiento."""
    try:
        client = get_llm_client()
        truncated = text[:500]
        # max_tokens=200: con 100 el modelo cortaba por length antes de emitir
        # el JSON (reasoning tokens consumian el budget) y devolvia "" => parse_error.
        # response_format json_object fuerza salida JSON valida en proveedores compatibles.
        kwargs = dict(
            model=MODEL_NAME,
            messages=[{"role": "user", "content": _SENTIMENT_PROMPT + truncated}],
            temperature=0.1,
            max_tokens=200,
        )
        try:
            response = await client.chat.completions.create(
                **kwargs, response_format={"type": "json_object"}
            )
        except Exception:
            # Proveedor que no soporta response_format: reintentar sin el campo
            response = await client.chat.completions.create(**kwargs)
        choice = response.choices[0]
        raw = (choice.message.content or "").strip()
        if not raw:
            finish = getattr(choice, "finish_reason", "unknown")
            logger.warning(
                f"[Social] Sentiment LLM devolvio vacio (finish={finish}); fallback"
            )
            return _neutral_fallback(f"empty_{finish}")
        # Extraer JSON de la respuesta
        start = raw.find("{")
        end = raw.rfind("}") + 1
        if start >= 0 and end > start:
            result = json.loads(raw[start:end])
            if "label" in result and "scores" in result:
                return {
                    "label": result["label"],
                    "scores": {
                        "POS": round(float(result["scores"].get("POS", 0)), 3),
                        "NEG": round(float(result["scores"].get("NEG", 0)), 3),
                        "NEU": round(float(result["scores"].get("NEU", 0)), 3),
                    },
                    "status": "llm_ok",
                }
    except Exception as e:
        logger.warning(f"[Social] Error en analisis de sentimiento LLM: {e}")
        return _neutral_fallback("llm_error")
    return _neutral_fallback("parse_error")


def analyze_batch_sentiment(texts: list[str]) -> list[dict]:
    """Analiza sentimiento de multiples textos."""
    return [analyze_sentiment(t) for t in texts]


def _sentiment_label_to_str(label: str) -> str:
    """Convierte label de sentimiento a formato legible."""
    return {"POS": "positive", "NEG": "negative", "NEU": "neutral"}.get(label, "neutral")


# ---- Platform Detection ----

_PLATFORM_PATTERNS = {
    "twitter": re.compile(r"(twitter\.com|x\.com)", re.IGNORECASE),
    "instagram": re.compile(r"instagram\.com", re.IGNORECASE),
    "facebook": re.compile(r"facebook\.com", re.IGNORECASE),
    "tiktok": re.compile(r"tiktok\.com", re.IGNORECASE),
    "youtube": re.compile(r"(youtube\.com|youtu\.be)", re.IGNORECASE),
    "linkedin": re.compile(r"linkedin\.com", re.IGNORECASE),
    "forum": re.compile(
        r"(reddit\.com|foro|forum|comunidad|quora\.com|"
        r"city-data\.com|skyscrapercity\.com|taringa\.net|"
        r"forocoches\.com|mediavida\.com|r/colombia)",
        re.IGNORECASE,
    ),
    "blog": re.compile(
        r"(medium\.com|substack\.com|blogspot\.com|wordpress\.com|"
        r"tumblr\.com|ghost\.io|hashnode\.dev|dev\.to|"
        r"lasillavacia\.com|razonpublica\.com|las2orillas\.co|"
        r"colombiacheck\.com|verdadabierta\.com|cerosetenta\.uniandes)",
        re.IGNORECASE,
    ),
    "news": re.compile(
        r"(eltiempo\.com|semana\.com|elespectador\.com|rcnradio\.com|"
        r"caracol\.com|bluradio\.com|wradio\.com|news\.google\.com)",
        re.IGNORECASE,
    ),
}

PLATFORM_SITES = {
    "twitter": "site:twitter.com OR site:x.com",
    "instagram": "site:instagram.com",
    "facebook": "site:facebook.com",
    "tiktok": "site:tiktok.com",
    "youtube": "site:youtube.com",
    "linkedin": "site:linkedin.com",
    "forum": "site:reddit.com OR site:quora.com OR inurl:foro OR inurl:forum",
    "blog": "site:medium.com OR site:substack.com OR site:lasillavacia.com OR site:las2orillas.co OR site:razonpublica.com",
}


def _detect_platform(url: str) -> str:
    """Detecta la plataforma a partir de la URL."""
    for platform, pattern in _PLATFORM_PATTERNS.items():
        if pattern.search(url):
            return platform
    return "unknown"


def _extract_author(title: str, url: str) -> str:
    """Intenta extraer el nombre del autor del titulo o URL."""
    # Twitter: "Nombre (@handle) / X"
    match = re.search(r"(.+?)\s*\(@(\w+)\)", title)
    if match:
        return f"@{match.group(2)}"
    # Patron generico "Autor - Plataforma" o "Autor | Plataforma"
    for sep in [" - ", " | ", " · "]:
        if sep in title:
            return title.split(sep)[0].strip()
    return "desconocido"


def _generate_comment_id(url: str, text: str) -> str:
    """Genera un ID determinista para deduplicacion."""
    raw = f"{url}:{text[:100]}"
    return hashlib.md5(raw.encode()).hexdigest()[:12]


# ---- Collection ----

def _sync_search(query: str, max_results: int = 10) -> list[dict]:
    """Búsqueda sincrona via cadena multi-provider OSS.

    Wrapper de `safe_ddg_text` que normaliza el shape al formato que el resto
    del social_media_handler espera (claves "title", "body", "href").
    """
    import asyncio as _asyncio
    from clients.web_search_client import safe_ddg_text
    try:
        # Si ya estamos en un loop async, no podemos asyncio.run; hacemos
        # to_thread con un loop nuevo. Si no hay loop, asyncio.run directo.
        try:
            _asyncio.get_running_loop()
            in_loop = True
        except RuntimeError:
            in_loop = False
        if in_loop:
            # Estamos dentro de un loop — esto NO debería pasar porque
            # _sync_search es llamado desde un thread del executor. Si pasa,
            # significa que algún caller cambió. Devolver [] sin bloquear.
            logger.debug("[Social] _sync_search llamado desde loop async; saltado")
            return []
        results = _asyncio.run(safe_ddg_text(query, max_results=max_results, timelimit="d"))
        # Normalizar: el resto del handler espera title/body/href.
        return [
            {
                "title": r.get("title", ""),
                "body": r.get("snippet", "") or r.get("body", ""),
                "href": r.get("url", "") or r.get("href", ""),
            }
            for r in results
        ]
    except Exception as e:
        logger.warning(f"[Social] Error en busqueda OSS: {e}")
        return []


async def _process_and_store(comment: dict) -> dict | None:
    """Procesa un comentario: dedup, sentiment, crisis, store, broadcast."""
    text = comment.get("text", "")
    if not text:
        return None

    cid = comment.get("id") or _generate_comment_id(comment.get("url", ""), text)
    comment["id"] = cid

    # Deduplicacion (bounded set, sin memory leak)
    if cid in _seen_ids:
        return None
    _seen_ids.add(cid)

    # Persistir IDs cada 50 inserciones
    global _seen_ids_counter
    _seen_ids_counter += 1
    if _seen_ids_counter % 20 == 0:
        _save_seen_ids()

    # Filtro de relevancia: descartar comentarios que no mencionan temas de campaña
    if not _RELEVANCE_TERMS.search(text):
        return None

    # Filtro de frescura: descartar contenido > 24h
    _MAX_CONTENT_AGE = timedelta(hours=24)
    pub_str = comment.get("published_at") or comment.get("created_at") or ""
    if pub_str:
        try:
            pub_dt = datetime.fromisoformat(pub_str.replace("Z", "+00:00"))
            if pub_dt.tzinfo is None:
                pub_dt = pub_dt.replace(tzinfo=timezone.utc)
            if (datetime.now(timezone.utc) - pub_dt) > _MAX_CONTENT_AGE:
                logger.debug(f"[Social] Descartado por antiguo (>{24}h): {text[:60]}")
                return None
        except (ValueError, TypeError):
            pass

    # Defaults para source_type (backward compat)
    comment.setdefault("source_type", "social")

    # Detectar plataforma desde URL solo si no viene pre-asignada
    # Plataformas como news, linkedin (DDG), etc. ya traen platform correcto
    existing_platform = comment.get("platform", "")
    if existing_platform and existing_platform not in ("unknown", ""):
        pass  # Mantener plataforma pre-asignada
    else:
        comment["platform"] = _detect_platform(comment.get("url", ""))

    # Sentiment (LLM-based)
    sentiment_result = analyze_sentiment(text)
    comment["sentiment"] = _sentiment_label_to_str(sentiment_result["label"])
    comment["sentiment_score"] = sentiment_result["scores"].get(sentiment_result["label"], 0.5)
    comment["sentiment_scores"] = sentiment_result["scores"]
    comment["sentiment_status"] = sentiment_result.get("status", "unknown")

    # Analisis avanzado de emociones, hate speech, ironia, VAD (pysentimiento)
    try:
        from core.sentiment import analyze_full as _analyze_full_nlp
        full_analysis = _analyze_full_nlp(text)

        # Emociones granulares (joy, anger, sadness, fear, surprise, disgust)
        emo = full_analysis.get("emotion", {})
        comment["emotion"] = emo.get("label", "others")
        comment["emotion_score"] = emo.get("score", 0.0)
        comment["emotion_probabilities"] = emo.get("probabilities", {})

        # Hate speech detection
        hs = full_analysis.get("hate_speech", {})
        comment["is_hate_speech"] = hs.get("is_hateful", False)
        comment["is_aggressive"] = hs.get("is_aggressive", False)

        # Ironia/sarcasmo
        irony = full_analysis.get("irony", {})
        comment["is_ironic"] = irony.get("is_ironic", False)

        # VAD (Valence-Arousal-Dominance) para psicologia del votante
        vad = full_analysis.get("vad", {})
        comment["vad"] = {
            "valence": vad.get("valence", 0.0),
            "arousal": vad.get("arousal", 0.0),
            "dominance": vad.get("dominance", 0.0),
        }
        comment["voter_profile"] = vad.get("voter_profile", "mixto")

        # Urgencia mejorada (integra hate speech)
        comment["urgency"] = full_analysis.get("urgency", 1)
    except Exception as e:
        logger.debug(f"[Social] Analisis avanzado no disponible: {e}")
        comment["emotion"] = "others"
        comment["is_hate_speech"] = False
        comment["is_ironic"] = False
        comment["vad"] = {"valence": 0.0, "arousal": 0.0, "dominance": 0.0}
        comment["voter_profile"] = "mixto"
        comment["urgency"] = 1

    # Deteccion de entidades politicas
    comment["entities"] = detect_entities(text)

    # Crisis
    comment["is_crisis"] = bool(CRISIS_PATTERN.search(text))
    comment.setdefault("timestamp", datetime.now(timezone.utc).isoformat())

    # --- Engagement & relevance metrics ---
    likes = comment.get("likes") or 0
    shares = comment.get("shares") or 0
    views = comment.get("views") or 0
    replies_count = comment.get("replies_count") or 0
    follower_count = comment.get("follower_count") or 0

    # Si no hay metricas de engagement reales (DDG, blogs, foros, etc.),
    # estimar basado en la fuente y longitud del contenido.
    # Esto evita que el 90% del contenido tenga engagement=0.
    source = comment.get("source", "")
    platform = comment.get("platform", "unknown")
    text_len = len(text)

    if likes == 0 and shares == 0 and views == 0 and follower_count == 0:
        # Estimaciones por tipo de fuente (basadas en promedios reales colombianos)
        _PLATFORM_ESTIMATES = {
            # Blogs/medios de opinion: alto alcance, bajo engagement directo
            "blog": {"views": 2000, "likes": 15, "shares": 5, "followers": 10000},
            "news": {"views": 5000, "likes": 20, "shares": 10, "followers": 50000},
            # Foros: engagement medio, alcance medio
            "forum": {"views": 500, "likes": 8, "shares": 2, "followers": 1000},
            # Redes sociales via DDG: bajo (no tenemos datos reales)
            "linkedin": {"views": 300, "likes": 5, "shares": 2, "followers": 500},
            "facebook": {"views": 400, "likes": 10, "shares": 3, "followers": 2000},
            "instagram": {"views": 600, "likes": 20, "shares": 5, "followers": 3000},
            "tiktok": {"views": 1000, "likes": 30, "shares": 10, "followers": 5000},
            "twitter": {"views": 200, "likes": 5, "shares": 2, "followers": 500},
        }
        est = _PLATFORM_ESTIMATES.get(platform, {"views": 100, "likes": 2, "shares": 1, "followers": 100})

        # Escalar por longitud de contenido (mas largo = mas sustancial)
        quality_factor = min(2.0, max(0.5, text_len / 200))

        # Fuentes conocidas de medios grandes obtienen boost
        news_source = comment.get("news_source", "")
        _BIG_MEDIA = {"La Silla Vacia", "Las 2 Orillas", "Razon Publica", "El Tiempo",
                       "Semana", "El Espectador", "Caracol", "RCN", "Infobae", "Pulzo"}
        media_boost = 3.0 if any(m.lower() in news_source.lower() for m in _BIG_MEDIA if news_source) else 1.0

        likes = int(est["likes"] * quality_factor * media_boost)
        shares = int(est["shares"] * quality_factor * media_boost)
        views = int(est["views"] * quality_factor * media_boost)
        follower_count = int(est["followers"] * media_boost)

        comment["likes"] = likes
        comment["shares"] = shares
        comment["views"] = views
        comment["follower_count"] = follower_count
        comment["engagement_estimated"] = True  # Flag para distinguir de datos reales

    # Reach estimate: views if available, else 10% of follower count
    comment["reach_estimate"] = views if views > 0 else int(follower_count * 0.1)

    # Engagement score: weighted sum of interactions
    comment["engagement_score"] = likes + shares * 2 + replies_count * 3

    # Relevance score: engagement * recency_decay * source_authority
    pub_str_rel = comment.get("published_at") or comment.get("timestamp", "")
    try:
        pub_dt_rel = datetime.fromisoformat(pub_str_rel.replace("Z", "+00:00"))
        if pub_dt_rel.tzinfo is None:
            pub_dt_rel = pub_dt_rel.replace(tzinfo=timezone.utc)
        hours_ago = max(0.1, (datetime.now(timezone.utc) - pub_dt_rel).total_seconds() / 3600)
        recency_decay = 1.0 / (1.0 + hours_ago * 0.1)  # Decay over hours
    except (ValueError, TypeError):
        recency_decay = 0.5

    # Source authority: higher for known platforms with real engagement data
    source_authority = {
        "twitter": 1.2, "youtube": 1.1, "facebook": 1.0,
        "instagram": 1.0, "linkedin": 0.9, "tiktok": 1.3,
        "news": 1.5, "blog": 1.4, "forum": 1.1, "unknown": 0.5,
    }.get(comment.get("platform", "unknown"), 0.5)

    comment["relevance_score"] = round(
        (comment["engagement_score"] + 1) * recency_decay * source_authority, 2
    )

    # Extract hashtags from text
    comment["hashtags"] = re.findall(r'#(\w+)', text.lower())

    await save_comment_async(comment)
    await _broadcast_social_item(comment)

    # Trigger War Room alert on crisis detection
    if comment["is_crisis"]:
        platform = comment.get("platform", "desconocida")
        author = comment.get("author", "desconocido")
        snippet = text[:200] + ("..." if len(text) > 200 else "")
        send_war_room_alert(
            f"Crisis detectada en {platform} por {author}:\n{snippet}",
            severity="alta",
        )

    return comment


async def _collect_twitter_mcp(keywords: list[str], max_results: int) -> list[dict]:
    """Recolecta de Twitter via MCP server (twscrape)."""
    try:
        from core.tools import _mcp_manager
    except ImportError:
        logger.warning("[Social] No se pudo importar _mcp_manager de tools")
        return []

    if not _mcp_manager or "twitter_search" not in getattr(_mcp_manager, "_tools", {}):
        return []

    comments = []
    for keyword in keywords:
        try:
            raw = await _mcp_manager.call_tool("twitter_search", {"query": keyword, "limit": max_results})
            if not raw or raw.startswith("Error:"):
                continue
            # Parsear los resultados del MCP (formato texto)
            for block in raw.split("\n\n---\n\n"):
                if not block.strip() or block.startswith("##"):
                    continue
                lines = block.strip().split("\n")
                author = "desconocido"
                text = ""
                url = ""
                tweet_id = ""
                for line in lines:
                    if line.startswith("@"):
                        author = line.split(" ")[0]
                    elif line.startswith("URL:"):
                        url = line.replace("URL:", "").strip()
                    elif "ID:" in line and "|" in line:
                        parts = line.split("|")
                        for p in parts:
                            p = p.strip()
                            if p.startswith("ID:"):
                                tweet_id = p.replace("ID:", "").strip()
                    elif not line.startswith("##"):
                        text += line + " "

                text = text.strip()
                if text and len(text) > 10:
                    comments.append({
                        "platform": "twitter",
                        "author": author,
                        "text": text[:500],
                        "url": url,
                        "tweet_id": tweet_id,
                        "keyword": keyword,
                    })
        except Exception as e:
            logger.error(f"[Social] Twitter MCP error para '{keyword}': {e}", exc_info=True)
    return comments


async def _collect_twitterapi_io(keywords: list[str], max_results: int) -> list[dict]:
    """Recolecta tweets via TwitterAPI.io. Extraccion exhaustiva: todos los keywords, max resultados."""
    try:
        from clients.twitter_client import twitter_api_client
    except ImportError:
        return []

    if not twitter_api_client.is_configured:
        return []

    comments = []
    per_keyword = max(20, max_results // max(1, len(keywords)))
    for keyword in keywords:
        try:
            result = await twitter_api_client.search_tweets(
                query=f"{keyword} lang:es",
                max_results=per_keyword,
            )
            for tweet in result.get("tweets", []):
                text = tweet.get("text", "")
                author = tweet.get("author", {})
                if isinstance(author, str):
                    username = author
                else:
                    username = author.get("userName", "") or author.get("username", "")
                tweet_id = tweet.get("id", "")
                created_at = tweet.get("createdAt", "") or tweet.get("created_at", "")
                if text and len(text) > 10:
                    # Extract engagement metrics from TwitterAPI.io response
                    author_obj = author if isinstance(author, dict) else {}
                    comments.append({
                        "id": f"tw_{tweet_id}" if tweet_id else None,
                        "platform": "twitter",
                        "author": f"@{username}" if username else "desconocido",
                        "text": text[:500],
                        "url": f"https://x.com/{username}/status/{tweet_id}" if username and tweet_id else "",
                        "tweet_id": str(tweet_id),
                        "keyword": keyword,
                        "source": "twitterapi_io",
                        "published_at": created_at,
                        "likes": tweet.get("likeCount") or tweet.get("like_count") or 0,
                        "shares": tweet.get("retweetCount") or tweet.get("retweet_count") or 0,
                        "views": tweet.get("viewCount") or tweet.get("view_count") or 0,
                        "replies_count": tweet.get("replyCount") or tweet.get("reply_count") or 0,
                        "follower_count": author_obj.get("followers") or author_obj.get("followersCount") or 0,
                    })
        except Exception as e:
            logger.error(f"[Social] TwitterAPI.io error para '{keyword}': {e}")
        await asyncio.sleep(1)  # Rate limit courtesy

    logger.info(f"[Social] TwitterAPI.io: {len(comments)} tweets de {len(keywords)} keywords")
    return comments


# ─────────────── TikTok via Apify ───────────────
# Estado del gate para no quemar saldo del plan FREE de Apify ($5/mes):
# - Solo se llama cada TIKTOK_POLL_INTERVAL segundos (default 12h).
# - Solo se usan los TIKTOK_MAX_KEYWORDS_PER_RUN keywords más prioritarios.
# - El cliente trae quota guard interno: si Apify devuelve 402/429 o el uso
#   pasa de 95% del cap mensual, `is_quota_ok()` devuelve False y aquí
#   abortamos sin hacer requests, dejando que el fallback DDG se active.
_tiktok_state = {"last_run": 0.0}


async def _collect_tiktok_apify(keywords: list[str], max_results: int) -> list[dict]:
    """Recolecta videos de TikTok via Apify clockworks~tiktok-scraper.
    Gating temporal + quota guard para respetar el plan FREE de $5/mes."""
    import time as _time
    from os import getenv as _ge

    try:
        from clients.tiktok_client import tiktok_client
    except ImportError:
        return []

    if not tiktok_client.is_configured:
        return []

    poll_interval = int(_ge("TIKTOK_POLL_INTERVAL", "43200"))  # 12h default
    max_keywords = int(_ge("TIKTOK_MAX_KEYWORDS_PER_RUN", "4"))
    per_keyword = int(_ge("TIKTOK_RESULTS_PER_KEYWORD", "20"))

    now = _time.time()
    if now - _tiktok_state["last_run"] < poll_interval:
        return []  # aún no toca correr — silencioso para no spamear logs

    # Quota guard antes de cualquier request real.
    if not await tiktok_client.is_quota_ok():
        logger.info("[Social] TikTok skipped: cuota Apify agotada o en cooldown")
        return []

    _tiktok_state["last_run"] = now
    top_keywords = keywords[:max_keywords]
    comments: list[dict] = []
    for keyword in top_keywords:
        try:
            results = await tiktok_client.search_videos(keyword, max_results=per_keyword)
            for v in results:
                if not isinstance(v, dict):
                    continue
                author = v.get("authorMeta") or {}
                username = author.get("name", "") if isinstance(author, dict) else ""
                video_id = str(v.get("id", "") or "")
                if not video_id and v.get("webVideoUrl"):
                    video_id = v["webVideoUrl"].rstrip("/").rsplit("/", 1)[-1]
                text = (v.get("text") or "").strip()
                if not text or len(text) < 5:
                    continue
                comments.append({
                    "id": f"tt_{video_id}" if video_id else None,
                    "platform": "tiktok",
                    "author": f"@{username}" if username else "desconocido",
                    "text": text[:500],
                    "url": v.get("webVideoUrl", ""),
                    "video_id": video_id,
                    "keyword": keyword,
                    "source": "apify_tiktok",
                    "published_at": v.get("createTimeISO", "") or "",
                    "likes": int(v.get("diggCount", 0) or 0),
                    "shares": int(v.get("shareCount", 0) or 0),
                    "views": int(v.get("playCount", 0) or 0),
                    "replies_count": int(v.get("commentCount", 0) or 0),
                    "follower_count": int(author.get("fans", 0) or 0) if isinstance(author, dict) else 0,
                })
        except Exception as e:
            logger.error(f"[Social] TikTok Apify error para '{keyword[:30]}': {e}")
            # Si el cliente activó cooldown por 402/429, abortamos el resto de
            # los keywords del run para no acumular más errores.
            if not await tiktok_client.is_quota_ok():
                logger.warning("[Social] TikTok abortando keywords restantes — cuota agotada")
                break
        await asyncio.sleep(1)  # rate-limit courtesy
    logger.info(
        f"[Social] TikTok Apify: {len(comments)} videos de {len(top_keywords)} keywords "
        f"(quota: {tiktok_client.get_quota_snapshot()})"
    )
    return comments


async def _collect_youtube_api(keywords: list[str], max_results: int) -> list[dict]:
    """Recolecta comentarios de YouTube via API nativa.
    Itera sobre YOUTUBE_MONITOR_CHANNELS (lista de canales) + YOUTUBE_CHANNEL_ID (canal propio).
    """
    try:
        from core.tools import _get_youtube_service
        from config import YOUTUBE_CHANNEL_ID, YOUTUBE_MONITOR_CHANNELS
    except ImportError:
        logger.warning("[Social] YouTube imports no disponibles")
        return []

    yt = _get_youtube_service()
    if yt is None:
        return []

    # Construir lista de canales a monitorear
    channel_ids = list(YOUTUBE_MONITOR_CHANNELS)
    if YOUTUBE_CHANNEL_ID and YOUTUBE_CHANNEL_ID not in channel_ids:
        channel_ids.append(YOUTUBE_CHANNEL_ID)

    if not channel_ids:
        logger.warning("[Social] YouTube: sin canales configurados (YOUTUBE_MONITOR_CHANNELS / YOUTUBE_CHANNEL_ID)")
        return []

    loop = asyncio.get_running_loop()
    comments = []
    # Mas resultados por canal: minimo 10 por keyword por canal
    per_query = max(10, max_results // max(1, len(channel_ids)))

    for channel_id in channel_ids:
        for keyword in keywords:
            try:
                params = {
                    "part": "snippet",
                    "searchTerms": keyword,
                    "maxResults": per_query,
                    "textFormat": "plainText",
                    "allThreadsRelatedToChannelId": channel_id,
                }
                request = yt.commentThreads().list(**params)
                response = await loop.run_in_executor(None, request.execute)
                for item in response.get("items", []):
                    top_comment = item.get("snippet", {}).get("topLevelComment", {})
                    s = top_comment.get("snippet", {})
                    vid = s.get("videoId", "")
                    cid = top_comment.get("id", "")
                    text = s.get("textDisplay", "")
                    if not text:
                        continue
                    reply_count = item.get("snippet", {}).get("totalReplyCount", 0)
                    like_count = s.get("likeCount", 0) or 0
                    comments.append({
                        "id": cid,
                        "platform": "youtube",
                        "author": s.get("authorDisplayName", "?"),
                        "text": text,
                        "url": f"https://youtube.com/watch?v={vid}" if vid else "",
                        "comment_id": cid,
                        "keyword": keyword,
                        "published_at": s.get("publishedAt", ""),
                        "likes": like_count,
                        "replies_count": reply_count,
                        # Estimar views basado en likes (ratio tipico YouTube: 1 like = ~50 views)
                        "views": like_count * 50 if like_count > 0 else 0,
                        "channel_id": channel_id,
                    })
            except Exception as e:
                logger.error(f"[Social] YouTube API error canal={channel_id} keyword='{keyword}': {e}")
    logger.info(f"[Social] YouTube: {len(comments)} comentarios de {len(channel_ids)} canales")
    return comments


async def _collect_meta_api(keywords: list[str], max_results: int) -> list[dict]:
    """
    Recolecta contenido de Facebook/Instagram.
    - Si hay Page ID y token: usa Graph API para comentarios de pagina propia.
    - Si no: usa busqueda publica via DuckDuckGo (site:facebook.com / site:instagram.com).
    """
    try:
        from config import FACEBOOK_PAGE_ID, FACEBOOK_PAGE_ACCESS_TOKEN, INSTAGRAM_BUSINESS_ACCOUNT_ID
    except ImportError:
        FACEBOOK_PAGE_ID = ""
        FACEBOOK_PAGE_ACCESS_TOKEN = ""
        INSTAGRAM_BUSINESS_ACCOUNT_ID = ""

    comments = []
    has_page_api = bool(FACEBOOK_PAGE_ACCESS_TOKEN)

    # --- Graph API (si hay credenciales) ---
    if has_page_api:
        try:
            import httpx
        except ImportError:
            logger.warning("[Social] httpx no instalado, Meta API no disponible")
            has_page_api = False

        if has_page_api:
            base = "https://graph.facebook.com/v21.0"
            try:
                async with httpx.AsyncClient(timeout=20) as client:
                    if FACEBOOK_PAGE_ID:
                        try:
                            resp = await client.get(
                                f"{base}/{FACEBOOK_PAGE_ID}/posts",
                                params={
                                    "access_token": FACEBOOK_PAGE_ACCESS_TOKEN,
                                    "fields": "id,message,comments.limit(50){id,message,from,created_time,like_count}",
                                    "limit": "25",
                                },
                            )
                            if resp.status_code == 200:
                                data = resp.json()
                                for post in data.get("data", []):
                                    for c in post.get("comments", {}).get("data", []):
                                        cid = c.get("id", "")
                                        text = c.get("message", "")
                                        if not text:
                                            continue
                                        comments.append({
                                            "id": cid,
                                            "platform": "facebook",
                                            "author": c.get("from", {}).get("name", "?"),
                                            "text": text,
                                            "url": f"https://facebook.com/{cid}" if cid else "",
                                            "comment_id": cid,
                                            "keyword": "page_comment",
                                            "published_at": c.get("created_time", ""),
                                            "likes": c.get("like_count", 0),
                                        })
                            else:
                                logger.warning(f"[Social] Facebook API status {resp.status_code}: {resp.text[:200]}")
                        except Exception as e:
                            logger.error(f"[Social] Facebook API error: {e}", exc_info=True)

                    if INSTAGRAM_BUSINESS_ACCOUNT_ID:
                        try:
                            resp = await client.get(
                                f"{base}/{INSTAGRAM_BUSINESS_ACCOUNT_ID}/media",
                                params={
                                    "access_token": FACEBOOK_PAGE_ACCESS_TOKEN,
                                    "fields": "id,caption,comments.limit(50){id,text,username,timestamp,like_count}",
                                    "limit": "25",
                                },
                            )
                            if resp.status_code == 200:
                                data = resp.json()
                                for post in data.get("data", []):
                                    for c in post.get("comments", {}).get("data", []):
                                        cid = c.get("id", "")
                                        text = c.get("text", "")
                                        if not text:
                                            continue
                                        comments.append({
                                            "id": cid,
                                            "platform": "instagram",
                                            "author": f"@{c.get('username', '?')}",
                                            "text": text,
                                            "url": "",
                                            "likes": c.get("like_count", 0),
                                            "comment_id": cid,
                                            "keyword": "media_comment",
                                            "published_at": c.get("timestamp", ""),
                                        })
                            else:
                                logger.warning(f"[Social] Instagram API status {resp.status_code}: {resp.text[:200]}")
                        except Exception as e:
                            logger.error(f"[Social] Instagram API error: {e}", exc_info=True)
            except Exception as e:
                logger.error(f"[Social] Meta API client error: {e}", exc_info=True)

    # --- Monitoreo de cuentas publicas especificas ---
    try:
        from config import META_MONITOR_FB_PAGES, META_MONITOR_IG_ACCOUNTS
    except ImportError:
        META_MONITOR_FB_PAGES = []
        META_MONITOR_IG_ACCOUNTS = []

    loop = asyncio.get_event_loop()

    # Facebook: buscar posts recientes de cuentas publicas
    for page_slug in META_MONITOR_FB_PAGES:
        query = f'site:facebook.com/{page_slug}'
        results = await loop.run_in_executor(None, _sync_search, query, max_results)
        for r in results:
            url = r.get("href", "")
            title = r.get("title", "")
            body = r.get("body", "")
            text = f"{title} {body}".strip()
            if text:
                comments.append({
                    "platform": "facebook",
                    "author": page_slug,
                    "text": text,
                    "url": url,
                    "keyword": f"@{page_slug}",
                    "source": "public_page_monitor",
                })

    # Instagram: buscar posts recientes de cuentas publicas
    for ig_account in META_MONITOR_IG_ACCOUNTS:
        query = f'site:instagram.com/{ig_account}'
        results = await loop.run_in_executor(None, _sync_search, query, max_results)
        for r in results:
            url = r.get("href", "")
            title = r.get("title", "")
            body = r.get("body", "")
            text = f"{title} {body}".strip()
            if text:
                comments.append({
                    "platform": "instagram",
                    "author": f"@{ig_account}",
                    "text": text,
                    "url": url,
                    "keyword": f"@{ig_account}",
                    "source": "public_account_monitor",
                })

    # --- Busqueda publica DDG por keywords (si no hay credenciales) ---
    if not has_page_api:
        for keyword in keywords:
            for platform, site in [("facebook", "site:facebook.com"), ("instagram", "site:instagram.com")]:
                query = f'{site} "{keyword}"'
                results = await loop.run_in_executor(None, _sync_search, query, max_results)
                for r in results:
                    url = r.get("href", "")
                    title = r.get("title", "")
                    body = r.get("body", "")
                    text = f"{title} {body}".strip()
                    if text:
                        comments.append({
                            "platform": platform,
                            "author": _extract_author(title, url),
                            "text": text,
                            "url": url,
                            "keyword": keyword,
                            "source": "ddg_public_search",
                        })

    logger.info(f"[Social] Meta: {len(comments)} resultados ({len(META_MONITOR_FB_PAGES)} FB pages, {len(META_MONITOR_IG_ACCOUNTS)} IG accounts)")
    return comments


async def _collect_linkedin(keywords: list[str], max_results: int) -> list[dict]:
    """Recolecta posts y menciones de LinkedIn via DuckDuckGo + Google News RSS (gratis)."""
    try:
        from clients.linkedin_client import linkedin_client
        from config import LINKEDIN_MONITOR_PROFILES, LINKEDIN_MONITOR_COMPANIES
    except ImportError:
        logger.warning("[Social] LinkedIn imports no disponibles")
        return []

    if not linkedin_client.is_configured:
        logger.warning("[Social] LinkedIn: DDGS no instalado (pip install ddgs)")
        return []

    comments = []

    # 1. Buscar posts por keywords via DDG site:linkedin.com
    for keyword in keywords:
        try:
            posts = await linkedin_client.search_posts(keyword, max_results=max_results)
            for post in posts:
                text = post.get("text", "")
                url = post.get("url", "")
                author = post.get("author", "?")
                if text and len(text) > 15:
                    comments.append({
                        "platform": "linkedin",
                        "author": author,
                        "text": text[:1000],
                        "url": url,
                        "keyword": keyword,
                    })
        except Exception as e:
            logger.error(f"[Social] LinkedIn search error para '{keyword}': {e}")

    # 2. Monitorear perfiles politicos
    for profile_name in LINKEDIN_MONITOR_PROFILES:
        try:
            posts = await linkedin_client.search_profile_activity(profile_name, max_results=5)
            for post in posts:
                text = post.get("text", "")
                url = post.get("url", "")
                if text and len(text) > 15:
                    comments.append({
                        "platform": "linkedin",
                        "author": profile_name,
                        "text": text[:1000],
                        "url": url,
                        "keyword": f"perfil:{profile_name}",
                    })
        except Exception as e:
            logger.error(f"[Social] LinkedIn profile error para '{profile_name}': {e}")

    # 3. Monitorear paginas de empresa/partido
    for company_name in LINKEDIN_MONITOR_COMPANIES:
        try:
            posts = await linkedin_client.search_company_activity(company_name, max_results=5)
            for post in posts:
                text = post.get("text", "")
                url = post.get("url", "")
                if text and len(text) > 15:
                    comments.append({
                        "platform": "linkedin",
                        "author": company_name,
                        "text": text[:1000],
                        "url": url,
                        "keyword": f"empresa:{company_name}",
                    })
        except Exception as e:
            logger.error(f"[Social] LinkedIn company error para '{company_name}': {e}")

    # 4. Google News RSS - menciones de LinkedIn en noticias
    for keyword in keywords:
        try:
            news = await linkedin_client.search_google_news_rss(keyword, max_results=10)
            for item in news:
                text = item.get("text", "")
                url = item.get("url", "")
                if text and len(text) > 15:
                    comments.append({
                        "platform": "linkedin",
                        "author": item.get("author", "?"),
                        "text": text[:1000],
                        "url": url,
                        "keyword": keyword,
                        "source_type": "news",
                    })
        except Exception as e:
            logger.error(f"[Social] LinkedIn RSS error para '{keyword}': {e}")

    logger.info(f"[Social] LinkedIn: {len(comments)} resultados (DDG + Google News RSS)")
    return comments


async def _collect_blogs_forums(keywords: list[str], max_results: int) -> list[dict]:
    """Recolecta menciones de blogs colombianos, Medium, Substack, Reddit y foros.
    Usa DDG text search (con timelimit=d) + DDG news + RSS de blogs colombianos.
    """
    loop = asyncio.get_event_loop()
    comments = []

    # --- 1. Blogs colombianos via DDG ---
    blog_sites = [
        "site:lasillavacia.com", "site:las2orillas.co", "site:razonpublica.com",
        "site:colombiacheck.com", "site:verdadabierta.com", "site:cerosetenta.uniandes.edu.co",
        "site:medium.com", "site:substack.com",
    ]
    for keyword in keywords:
        for site_filter in blog_sites:
            query = f'{site_filter} "{keyword}"'
            results = await loop.run_in_executor(None, _sync_search, query, min(max_results, 5))
            for r in results:
                url = r.get("href", "")
                title = r.get("title", "")
                body = r.get("body", "")
                text = f"{title} {body}".strip()
                if text and len(text) > 20:
                    comments.append({
                        "platform": "blog",
                        "author": _extract_author(title, url),
                        "text": text[:1000],
                        "url": url,
                        "keyword": keyword,
                        "source": "ddg_blog",
                        "source_type": "news",
                        "news_source": _extract_blog_source(url),
                    })
            await asyncio.sleep(1)

    # --- 2. Foros: Reddit, Quora, foros colombianos ---
    forum_sites = [
        "site:reddit.com/r/Colombia OR site:reddit.com/r/colombiapolitica",
        "site:quora.com",
        "inurl:foro colombia politica",
    ]
    for keyword in keywords:
        for site_filter in forum_sites:
            query = f'{site_filter} "{keyword}"'
            results = await loop.run_in_executor(None, _sync_search, query, min(max_results, 5))
            for r in results:
                url = r.get("href", "")
                title = r.get("title", "")
                body = r.get("body", "")
                text = f"{title} {body}".strip()
                if text and len(text) > 20:
                    comments.append({
                        "platform": "forum",
                        "author": _extract_author(title, url),
                        "text": text[:1000],
                        "url": url,
                        "keyword": keyword,
                        "source": "ddg_forum",
                        "source_type": "social",
                    })
            await asyncio.sleep(1)

    # --- 3. DDG News para blogs/opinion (captura columnas de opinion recientes) ---
    if DDGS is not None:
        from clients.web_search_client import safe_ddg_news
        for keyword in keywords:
            try:
                query = f'"{keyword}" Colombia opinion columna blog'
                results = await safe_ddg_news(query, max_results=8, timelimit="d", region="co-es")
                for r in results:
                    url = r.get("url") or r.get("link", "") or r.get("href", "")
                    title = r.get("title", "")
                    body = r.get("snippet") or r.get("body", "")
                    text = f"{title} {body}".strip()
                    source_name = r.get("source", "")
                    published = r.get("date", "")
                    # Clasificar: si es de un blog conocido -> blog, si no -> news
                    detected = _detect_platform(url)
                    platform = detected if detected in ("blog", "forum") else "blog"
                    if text and len(text) > 20:
                        comments.append({
                            "platform": platform,
                            "author": source_name or _extract_author(title, url),
                            "text": text[:1000],
                            "url": url,
                            "keyword": keyword,
                            "source": "ddg_news_blog",
                            "source_type": "news",
                            "news_source": source_name or _extract_blog_source(url),
                            "published_at": published,
                        })
            except Exception as e:
                msg = str(e)
                if "Ratelimit" not in msg:
                    logger.warning(f"[Social] Blog/Forum DDG news error: {msg}")
            await asyncio.sleep(1)

    # --- 4. RSS de blogs/opinion colombianos ---
    BLOG_RSS_FEEDS = [
        ("La Silla Vacia", "https://www.lasillavacia.com/rss/"),
        ("Las 2 Orillas", "https://www.las2orillas.co/feed/"),
        ("Razon Publica", "https://razonpublica.com/feed/"),
        ("Colombia Check", "https://colombiacheck.com/rss.xml"),
        ("Verdad Abierta", "https://verdadabierta.com/feed/"),
        ("Cerosetenta", "https://cerosetenta.uniandes.edu.co/feed/"),
        ("Cambio Colombia", "https://cambiocolombia.com/rss.xml"),
        ("Infobae Colombia", "https://www.infobae.com/feeds/rss/colombia/"),
        ("Pulzo", "https://www.pulzo.com/rss/sitemap.xml"),
    ]
    try:
        import feedparser
        from calendar import timegm
        now_utc = datetime.now(timezone.utc)
        max_age = timedelta(hours=24)
        for feed_name, feed_url in BLOG_RSS_FEEDS:
            try:
                feed = await loop.run_in_executor(None, feedparser.parse, feed_url)
                for entry in feed.entries[:25]:
                    title = entry.get("title", "")
                    summary = entry.get("summary", "") or ""
                    link = entry.get("link", "")
                    # Filtro de fecha
                    pub_parsed = entry.get("published_parsed")
                    published_at = ""
                    if pub_parsed:
                        try:
                            pub_dt = datetime.fromtimestamp(timegm(pub_parsed), tz=timezone.utc)
                            if (now_utc - pub_dt) > max_age:
                                continue
                            published_at = pub_dt.isoformat()
                        except (ValueError, OSError, OverflowError):
                            pass
                    # Filtro de keywords
                    combined = f"{title} {summary}".lower()
                    if not any(kw.lower() in combined for kw in keywords[:10]):
                        continue
                    # Limpiar HTML del summary
                    clean_summary = re.sub(r"<[^>]+>", "", summary).strip()[:500]
                    text = f"{title}. {clean_summary}" if clean_summary else title
                    if text:
                        comments.append({
                            "platform": "blog",
                            "author": feed_name,
                            "text": text[:1000],
                            "url": link,
                            "keyword": "rss_blog",
                            "source": "rss_blog",
                            "source_type": "news",
                            "news_source": feed_name,
                            "published_at": published_at,
                        })
            except Exception as e:
                logger.warning(f"[Social] Blog RSS error ({feed_name}): {e}")
    except ImportError:
        pass

    logger.info(f"[Social] Blogs/Foros: {len(comments)} resultados (DDG + RSS)")
    return comments


def _extract_blog_source(url: str) -> str:
    """Extrae el nombre del blog/sitio de la URL."""
    try:
        from urllib.parse import urlparse
        domain = urlparse(url).netloc.replace("www.", "")
        # Mapeo de dominios conocidos
        known = {
            "lasillavacia.com": "La Silla Vacia",
            "las2orillas.co": "Las 2 Orillas",
            "razonpublica.com": "Razon Publica",
            "colombiacheck.com": "Colombia Check",
            "verdadabierta.com": "Verdad Abierta",
            "medium.com": "Medium",
            "substack.com": "Substack",
            "reddit.com": "Reddit",
            "quora.com": "Quora",
        }
        for d, name in known.items():
            if d in domain:
                return name
        return domain
    except Exception:
        return "blog"


async def _collect_ddg_fallback(keywords: list[str], platforms: list[str], max_results: int) -> list[dict]:
    """Fallback: recolecta via DuckDuckGo site: search. Extraccion exhaustiva."""
    loop = asyncio.get_event_loop()
    comments = []
    for keyword in keywords:
        for platform in platforms:
            site_filter = PLATFORM_SITES.get(platform, "")
            query = f'{site_filter} "{keyword}"'
            results = await loop.run_in_executor(None, _sync_search, query, 15)
            for r in results:
                url = r.get("href", "")
                title = r.get("title", "")
                body = r.get("body", "")
                text = f"{title} {body}".strip()
                if text:
                    comments.append({
                        "platform": _detect_platform(url) if platform == "all" else platform,
                        "author": _extract_author(title, url),
                        "text": text,
                        "url": url,
                        "keyword": keyword,
                        "source": "ddg_fallback",
                    })
            await asyncio.sleep(1)
    return comments


async def collect_social_mentions(
    keywords: list[str] | None = None,
    platforms: list[str] | None = None,
    max_results: int = 200,
) -> list[dict]:
    """
    Recolecta menciones MASIVAS de redes sociales.
    Objetivo: 20,000+ mensajes/dia con extraccion exhaustiva.
    Usa TODOS los keywords, sin limites artificiales.
    Dedup garantiza 0 duplicados.
    """
    if keywords is None:
        keywords = _get_weighted_keywords_for_cycle()
    if platforms is None:
        platforms = ["twitter", "instagram", "facebook", "tiktok", "youtube", "linkedin", "blog", "forum"]

    # Deduplicar keywords antes de buscar (evitar queries repetidos)
    seen_kw = set()
    unique_keywords = []
    for kw in keywords:
        kw_lower = kw.strip().lower()
        if kw_lower and kw_lower not in seen_kw:
            seen_kw.add(kw_lower)
            unique_keywords.append(kw.strip())
    keywords = unique_keywords

    all_comments = []

    # 1. Twitter (MCP con twscrape) — TODOS los keywords
    if "twitter" in platforms:
        raw = await _collect_twitter_mcp(keywords, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # 1b. Twitter (TwitterAPI.io) — TODOS los keywords sin @ ni #
    if "twitter" in platforms:
        twitter_kw = [k for k in keywords if not k.startswith("@") and not k.startswith("#")]
        raw = await _collect_twitterapi_io(twitter_kw, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # 2. YouTube (API v3) — TODOS los keywords
    if "youtube" in platforms:
        raw = await _collect_youtube_api(keywords, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # 3. Meta (Facebook + Instagram) — TODOS los keywords
    if "facebook" in platforms or "instagram" in platforms:
        raw = await _collect_meta_api(keywords, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # 4. LinkedIn — TODOS los keywords
    if "linkedin" in platforms:
        raw = await _collect_linkedin(keywords, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # 5. Blogs y Foros — TODOS los keywords
    if "blog" in platforms or "forum" in platforms:
        raw = await _collect_blogs_forums(keywords, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # 5b. TikTok via Apify — gateado por intervalo + quota guard.
    # Si el cliente está configurado Y la cuota OK, evitamos el fallback DDG.
    _tiktok_apify_active = False
    if "tiktok" in platforms:
        try:
            from clients.tiktok_client import tiktok_client
            _tiktok_apify_active = tiktok_client.is_configured
        except ImportError:
            _tiktok_apify_active = False
        if _tiktok_apify_active:
            raw = await _collect_tiktok_apify(keywords, max_results)
            for c in raw:
                processed = await _process_and_store(c)
                if processed:
                    all_comments.append(processed)

    # 6. DuckDuckGo fallback para plataformas sin API configurada.
    # TikTok solo cae a DDG si Apify NO está configurado (no si está cooldown
    # transitorio — para eso, deja que el ciclo siguiente reintente con Apify).
    ddg_platforms = [] if _tiktok_apify_active else [p for p in platforms if p == "tiktok"]

    # Twitter: fallback DDG solo si ni MCP ni TwitterAPI.io estan disponibles
    _twitter_api_io_available = False
    try:
        from clients.twitter_client import twitter_api_client
        _twitter_api_io_available = twitter_api_client.is_configured
    except ImportError:
        pass

    try:
        from core.tools import _mcp_manager as mcp
        mcp_twitter = mcp and "twitter_search" in getattr(mcp, "_tools", {})
    except ImportError:
        mcp_twitter = False

    if "twitter" in platforms and not mcp_twitter and not _twitter_api_io_available:
        ddg_platforms.append("twitter")

    # YouTube: fallback si no hay keys activas en el manager de rotacion
    try:
        from core.youtube_keys import get_active_youtube_key
        if "youtube" in platforms and not get_active_youtube_key():
            ddg_platforms.append("youtube")
    except ImportError:
        if "youtube" in platforms:
            ddg_platforms.append("youtube")

    # Meta: _collect_meta_api ya maneja DDG fallback internamente,
    # no necesita agregarse a ddg_platforms aqui.

    if ddg_platforms:
        raw = await _collect_ddg_fallback(keywords, ddg_platforms, max_results)
        for c in raw:
            processed = await _process_and_store(c)
            if processed:
                all_comments.append(processed)

    # Actualizar agregados de sentimiento del dia
    if all_comments:
        await _update_daily_sentiment(all_comments)

    logger.info(
        f"[Social] Recolectados {len(all_comments)} comentarios "
        f"(Twitter + YouTube + Meta + LinkedIn + Blogs/Foros + DDG fallback)"
    )
    return all_comments


# ---- Word Frequency / Hashtag Analytics ----

_SPANISH_STOPWORDS = frozenset(
    "de la el en y a los del las un una es por con se que su para al lo como no"
    " mas si ya me mi te tu le nos ha pero fue ser esta son era hay o muy"
    " todo esto este esta bien puede cuando entre sobre sin ser tiene desde"
    " hasta donde quien como porque tan cada vez solo otro otra todos todas"
    " fue puede hacer hace mejor peor aqui ahi alla asi mismo antes despues"
    " durante contra entre hacia bajo sobre unos unas ellos ellas nosotros"
    " ustedes les estos estas esos esas aquel aquella aquellos aquellas nuestro"
    " nuestra nuestros nuestras vuestro vuestra vuestros vuestras suyo suya"
    " suyos suyas mio mia mios mias tuyo tuya tuyos tuyas tambien aunque"
    " ni mas menos algo mucho poco bastante demasiado otro cosa parte tiempo"
    " dia ano hoy ayer manana siempre nunca quiero creo dice dijo ser estar"
    " tener haber ir dar saber poder decir ver querer llegar pasar deber"
    " rt via https http www com co".split()
)

# Candidate names to exclude from word cloud (they'd dominate trivially)
_CANDIDATE_NAME_STOPWORDS = frozenset(
    "paloma valencia clara lopez oscar lizcano raul botero miguel uribe"
    " sondra macollins ivan cepeda abelardo espriella claudia sergio fajardo"
    " roy barreras pipe cordoba petro gustavo francia marquez centro democratico"
    " pacto historico candidato candidata presidente presidencial colombia"
    " colombiano colombiana elecciones 2026 gobierno".split()
)


# Ruido típico de HTML/markup que se cuela cuando un snippet llega sin sanitizar.
_HTML_NOISE_STOPWORDS = frozenset({
    "href", "src", "alt", "rel", "nofollow", "noopener", "noreferrer",
    "target", "blank", "img", "div", "span", "class", "style", "http",
    "https", "www", "com", "html", "amp", "nbsp", "quot",
})


def extract_word_frequencies(comments: list[dict], limit: int = 100) -> list[dict]:
    """Extract top word frequencies from comment texts, excluding stopwords."""
    counter: Counter = Counter()
    all_stopwords = _SPANISH_STOPWORDS | _CANDIDATE_NAME_STOPWORDS | _HTML_NOISE_STOPWORDS

    for c in comments:
        text = c.get("text", "").lower()
        # Strip HTML tags and entities BEFORE tokenizing — si no, atributos como
        # `href`, `src`, etc., sobreviven al regex de chars especiales y dominan el ranking.
        text = re.sub(r'<[^>]+>', ' ', text)
        text = re.sub(r'&[a-z#0-9]+;', ' ', text)
        # Remove URLs, mentions, special chars
        text = re.sub(r'https?://\S+', '', text)
        text = re.sub(r'@\w+', '', text)
        text = re.sub(r'[^\w\s#]', '', text)
        words = text.split()
        # Count individual words (min 3 chars, not stopwords)
        for w in words:
            if len(w) >= 3 and w not in all_stopwords and not w.isdigit():
                counter[w] += 1

    return [{"word": word, "count": count} for word, count in counter.most_common(limit)]


def extract_hashtag_frequencies(comments: list[dict], limit: int = 50) -> list[dict]:
    """Extract top hashtag frequencies from comments."""
    counter: Counter = Counter()
    for c in comments:
        for tag in c.get("hashtags", []):
            if len(tag) >= 2:
                counter[f"#{tag}"] += 1
        # Also extract from text if hashtags field is missing
        if not c.get("hashtags"):
            for tag in re.findall(r'#(\w+)', c.get("text", "").lower()):
                if len(tag) >= 2:
                    counter[f"#{tag}"] += 1
    return [{"hashtag": tag, "count": count} for tag, count in counter.most_common(limit)]


def _calc_sentiment_stats(comments: list[dict]) -> dict:
    """Calcula estadísticas de sentimiento para una lista de comentarios."""
    pos = sum(1 for c in comments if c.get("sentiment") == "positive")
    neg = sum(1 for c in comments if c.get("sentiment") == "negative")
    neu = sum(1 for c in comments if c.get("sentiment") == "neutral")
    total = len(comments)
    return {
        "positive": pos,
        "negative": neg,
        "neutral": neu,
        "total": total,
        "positive_pct": round(pos / total * 100, 1) if total else 0,
        "negative_pct": round(neg / total * 100, 1) if total else 0,
        "neutral_pct": round(neu / total * 100, 1) if total else 0,
    }


async def _update_daily_sentiment(new_comments: list[dict]):
    """Actualiza estadísticas de sentimiento acumuladas del día completo.
    Lee TODOS los comentarios del día (no solo el último ciclo) para dar
    una foto precisa del sentimiento diario por entidad.
    Ahora async para escribir en MongoDB (producción).
    """
    # Leer todos los comentarios de hoy (acumulado de todos los ciclos)
    all_today = await get_comments_async(days=1, limit=50000)

    # Si los nuevos comentarios tienen entities pero los viejos no,
    # re-detectar entidades para los que les falten
    for i, c in enumerate(all_today):
        if "entities" not in c:
            c["entities"] = detect_entities(c.get("text", ""))
        if i % 200 == 0:
            await asyncio.sleep(0)  # yield control al event loop

    total_today = len(all_today)
    logger.info(f"[Social] Sentimiento diario: {total_today} comentarios acumulados hoy")

    # Sentimiento general
    general = _calc_sentiment_stats(all_today)

    # Sentimiento por entidad
    by_entity = {}
    for entity_id, entity_info in POLITICAL_ENTITIES.items():
        entity_comments = [
            c for c in all_today
            if entity_id in c.get("entities", [])
        ]
        if entity_comments:
            stats = _calc_sentiment_stats(entity_comments)
            stats["label"] = entity_info["label"]
            by_entity[entity_id] = stats

    general["by_entity"] = by_entity

    # Sentimiento por plataforma
    by_platform = {}
    platforms_found = set(c.get("platform", "unknown") for c in all_today)
    for plat in platforms_found:
        plat_comments = [c for c in all_today if c.get("platform") == plat]
        if plat_comments:
            by_platform[plat] = _calc_sentiment_stats(plat_comments)
    general["by_platform"] = by_platform

    # Sentimiento por tipo de fuente (social vs news)
    by_source_type = {}
    for st in ("social", "news"):
        st_comments = [c for c in all_today if c.get("source_type", "social") == st]
        if st_comments:
            by_source_type[st] = _calc_sentiment_stats(st_comments)
    general["by_source_type"] = by_source_type

    # Sentimiento por periodico/medio (solo noticias)
    by_news_source = {}
    news_comments = [c for c in all_today if c.get("source_type") == "news"]
    news_sources = set(c.get("news_source", "unknown") for c in news_comments)
    for ns in news_sources:
        ns_comments = [c for c in news_comments if c.get("news_source") == ns]
        if ns_comments:
            by_news_source[ns] = _calc_sentiment_stats(ns_comments)
    general["by_news_source"] = by_news_source

    general["total_accumulated"] = total_today

    # --- Extended analytics (Brand24-style) ---

    # Total reach and engagement for the day
    general["total_reach"] = sum(c.get("reach_estimate", 0) for c in all_today)
    general["total_engagement"] = sum(c.get("engagement_score", 0) for c in all_today)
    general["total_reactions"] = sum(
        (c.get("likes", 0) or 0) + (c.get("shares", 0) or 0) for c in all_today
    )

    # Word frequencies (top 100)
    general["word_frequencies"] = extract_word_frequencies(all_today, limit=100)

    # Hashtag frequencies (top 50)
    general["hashtag_frequencies"] = extract_hashtag_frequencies(all_today, limit=50)

    # Top influencers (top 20 by reach/followers)
    author_stats: dict[str, dict] = {}
    for c in all_today:
        author = c.get("author", "?")
        if author == "?" or author == "desconocido":
            continue
        if author not in author_stats:
            author_stats[author] = {
                "author": author,
                "platform": c.get("platform", "unknown"),
                "mention_count": 0,
                "reach": 0,
                "follower_count": c.get("follower_count", 0) or 0,
            }
        author_stats[author]["mention_count"] += 1
        author_stats[author]["reach"] += c.get("reach_estimate", 0)
        # Keep highest follower count seen
        fc = c.get("follower_count", 0) or 0
        if fc > author_stats[author]["follower_count"]:
            author_stats[author]["follower_count"] = fc

    top_influencers = sorted(
        author_stats.values(),
        key=lambda a: a["follower_count"],
        reverse=True,
    )[:20]
    general["top_influencers"] = top_influencers

    # Compute presence scores per candidate
    try:
        from features.presence_score import compute_and_store_presence_scores
        await compute_and_store_presence_scores(all_today, CANDIDATE_IDS)
    except Exception as e:
        logger.error(f"[Social] Error computing presence scores: {e}")

    # Compute influencer scores per candidate
    try:
        from features.influencer_score import compute_and_store_influencer_scores
        influencer_results = await compute_and_store_influencer_scores(all_today, CANDIDATE_IDS)
        general["top_influencers_scored"] = []
        for cid, inf_list in influencer_results.items():
            for inf in inf_list[:5]:
                inf["candidate_id"] = cid
                general["top_influencers_scored"].append(inf)
    except Exception as e:
        logger.error(f"[Social] Error computing influencer scores: {e}")

    # Compute media analysis (agenda setting)
    try:
        from features.media_analysis import AgendaSettingAnalyzer
        analyzer = AgendaSettingAnalyzer()
        await analyzer.compute_daily_media_analysis()
    except Exception as e:
        logger.error(f"[Social] Error computing media analysis: {e}")

    await save_sentiment_aggregate_async(general)


# ---- Response Queue ----

async def queue_response(
    original_comment: dict,
    reply_text: str,
    alternative_text: str = "",
    justification: str = "",
    risk_level: str = "medium",
    compliance_result: dict | None = None,
) -> dict:
    """
    Encola una respuesta para aprobacion (o aprueba automaticamente segun settings).
    """
    response = {
        "original_comment": original_comment,
        "proposed_reply": reply_text,
        "alternative_reply": alternative_text,
        "justification": justification,
        "risk_level": risk_level,
        "compliance_verdict": (compliance_result or {}).get("verdict", "NO_CHECK"),
        "compliance_reason": (compliance_result or {}).get("reason", ""),
    }

    # Auto-aprobar respuestas a comentarios positivos si esta habilitado
    settings = get_settings()
    original_sentiment = original_comment.get("sentiment", "")
    if (
        settings.get("auto_respond_to_positive", False)
        and original_sentiment == "positive"
        and risk_level == "low"
    ):
        response_id = save_pending_response(response)
        result = approve_response(response_id)
        if result:
            result["status"] = "auto_approved"
            return result

    if is_human_approval_enabled():
        # Cola de aprobacion humana
        response_id = save_pending_response(response)
        response["id"] = response_id
        response["status"] = "pending"
        await _broadcast_pending_response(response)
        return response
    else:
        # Auto-aprobar si pasa compliance
        verdict = (compliance_result or {}).get("verdict", "APROBADO")
        if verdict == "RECHAZADO":
            response["status"] = "rejected_by_compliance"
            return response
        response_id = save_pending_response(response)
        result = approve_response(response_id)
        if result:
            result["status"] = "auto_approved"
            return result
        response["status"] = "error"
        return response


async def publish_to_platform(response_data: dict) -> str:
    """
    Publica una respuesta aprobada en la plataforma correspondiente.
    Usa call_tool() que maneja tanto tools nativas como MCP.
    """
    from core.tools import call_tool

    comment = response_data.get("original_comment", {})
    platform = comment.get("platform", "")
    text = response_data.get("proposed_reply", "")

    # Mapeo: plataforma -> (tool_name, arguments_builder)
    platform_handlers = {
        "twitter": lambda: (
            "twitter_post_reply",
            {"tweet_id": comment.get("tweet_id", ""), "text": text[:280]},
            "tweet_id",
        ),
        "youtube": lambda: (
            "youtube_post_reply",
            {
                "comment_id": comment.get("comment_id", ""),
                "text": text,
                "channel_id": comment.get("channel_id", ""),
            },
            "comment_id",
        ),
        "facebook": lambda: (
            "facebook_reply_comment",
            {"comment_id": comment.get("comment_id", ""), "message": text},
            "comment_id",
        ),
        "instagram": lambda: (
            "instagram_reply_comment",
            {"comment_id": comment.get("comment_id", ""), "message": text},
            "comment_id",
        ),
    }

    if platform not in platform_handlers:
        # LinkedIn y otras plataformas sin API de respuesta:
        # registrar la respuesta aprobada pero no se puede publicar automaticamente
        if platform == "linkedin":
            logger.info(f"[Social] LinkedIn no soporta respuestas automaticas. Respuesta aprobada guardada para publicacion manual.")
            return f"linkedin_manual_required: respuesta aprobada, publicar manualmente en {comment.get('url', 'LinkedIn')}"
        return f"platform_not_supported: {platform}"

    try:
        tool_name, arguments, required_field = platform_handlers[platform]()
        parent_id = arguments.get(required_field, "")

        if not parent_id:
            return f"{platform}_no_{required_field}"

        result = await call_tool(tool_name, arguments)
        return f"{platform}_published: {result}"

    except Exception as e:
        logger.error(f"[Social] Error publicando en {platform}: {e}", exc_info=True)
        return f"publish_error_{platform}: {e}"


async def handle_approve(response_id: str) -> dict | None:
    """Aprueba una respuesta pendiente y la publica en la plataforma."""
    result = await approve_response_async(response_id)
    if result is None:
        return None

    # Intentar publicar en la plataforma
    publish_result = await publish_to_platform(result)
    result["publish_result"] = publish_result
    logger.info(f"[Social] Respuesta {response_id} aprobada. Publicacion: {publish_result}")
    return result


async def handle_reject(response_id: str, reason: str = "") -> dict | None:
    """Rechaza una respuesta pendiente."""
    return await reject_response_async(response_id, reason)


# ---- SSE Broadcasting ----

async def _broadcast_social_item(item: dict):
    """Broadcast un nuevo comentario a todos los SSE subscribers."""
    recent_social_items.append(item)
    dead = []
    for queue in social_media_subscribers:
        try:
            queue.put_nowait(item)
        except asyncio.QueueFull:
            dead.append(queue)
    for q in dead:
        if q in social_media_subscribers:
            social_media_subscribers.remove(q)


async def _broadcast_pending_response(response: dict):
    """Broadcast una respuesta pendiente a subscribers de aprobacion."""
    dead = []
    for queue in pending_response_subscribers:
        try:
            queue.put_nowait(response)
        except asyncio.QueueFull:
            dead.append(queue)
    for q in dead:
        if q in pending_response_subscribers:
            pending_response_subscribers.remove(q)


# ---- War Room Alerts ----

async def _broadcast_war_room_alert(alert: dict):
    """Broadcast a war room alert to all SSE subscribers."""
    recent_war_room_alerts.append(alert)
    dead = []
    for queue in war_room_alert_subscribers:
        try:
            queue.put_nowait(alert)
        except asyncio.QueueFull:
            dead.append(queue)
    for q in dead:
        if q in war_room_alert_subscribers:
            war_room_alert_subscribers.remove(q)


async def _send_whatsapp_fire_and_forget(phone: str, text: str):
    """Send a WhatsApp message via Evolution API, non-blocking fire-and-forget."""
    try:
        from clients.evolution_client import evolution_client
        instances = await evolution_client.fetch_instances()
        if not instances:
            logger.warning("[WarRoom] No hay instancias WhatsApp disponibles para alerta")
            return
        instance_name = instances[0].get("instance", {}).get("instanceName", "")
        if not instance_name:
            logger.warning("[WarRoom] No se pudo obtener nombre de instancia WhatsApp")
            return
        await evolution_client.send_text(instance_name, phone, text)
        logger.info(f"[WarRoom] Alerta WhatsApp enviada a {phone}")
    except Exception as e:
        logger.error(f"[WarRoom] Error enviando alerta WhatsApp: {e}", exc_info=True)


def send_war_room_alert(message: str, severity: str = "media"):
    """
    Send a War Room alert via SSE broadcast and optionally via WhatsApp.

    Args:
        message: The alert message text.
        severity: Alert severity level - "baja", "media", "alta", "critica".

    The SSE broadcast is immediate. The WhatsApp delivery is fire-and-forget
    (scheduled as a background task) so this function never blocks the caller.
    """
    alert = {
        "type": "war_room_alert",
        "message": message,
        "severity": severity,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "source": "social_media",
    }

    # Schedule SSE broadcast (non-blocking)
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None

    if loop and loop.is_running():
        loop.create_task(_broadcast_war_room_alert(alert))
    else:
        # Fallback: store for next SSE subscriber pickup
        recent_war_room_alerts.append(alert)

    # Schedule WhatsApp delivery if WAR_ROOM_PHONE is configured
    if WAR_ROOM_PHONE:
        severity_emoji = {
            "baja": "\u2139\ufe0f",
            "media": "\u26a0\ufe0f",
            "alta": "\U0001f534",
            "critica": "\U0001f6a8",
        }.get(severity, "\u26a0\ufe0f")
        whatsapp_text = (
            f"{severity_emoji} ALERTA WAR ROOM [{severity.upper()}]\n\n"
            f"{message}"
        )
        if loop and loop.is_running():
            loop.create_task(_send_whatsapp_fire_and_forget(WAR_ROOM_PHONE, whatsapp_text))
        else:
            logger.warning(f"[WarRoom] No event loop disponible para WhatsApp. Alerta solo via SSE.")

    logger.info(f"[WarRoom] Alerta emitida [{severity}]: {message[:120]}")


# ---- Background Collection Loop ----

async def collection_loop():
    """Background task: recolecta menciones CONTINUAMENTE.
    Nunca para. Backoff exponencial en errores, max 5 min.
    Cada ciclo extrae de TODAS las fuentes con TODOS los keywords.
    Objetivo: 20,000+ mensajes/dia.
    """
    logger.info(f"[Social] Collection loop iniciado (intervalo: {SOCIAL_MEDIA_POLL_INTERVAL}s, extraccion exhaustiva)")
    await asyncio.sleep(10)  # Espera minima para que APIs arranquen
    consecutive_errors = 0
    cycle_count = 0

    while True:
        cycle_count += 1
        cycle_start = datetime.now(timezone.utc)
        try:
            # Usar keywords ponderados (incluye TODOS los terminos + opportunity keywords)
            await collect_social_mentions()
            consecutive_errors = 0

            # Log de progreso cada 10 ciclos
            if cycle_count % 10 == 0:
                try:
                    today_count = len(await get_comments_async(days=1, limit=1))
                    # get_comments_async con limit=1 es rapido pero no da total
                    # Usar count si hay MongoDB
                    from db import get_db
                    db = get_db()
                    if db is not None:
                        cutoff = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
                        today_count = await db["social_comments"].count_documents(
                            {"collected_at": {"$gte": cutoff}}
                        )
                    logger.info(f"[Social] Ciclo #{cycle_count} | Mensajes hoy: {today_count}")
                except Exception:
                    logger.info(f"[Social] Ciclo #{cycle_count} completado")

        except Exception as e:
            consecutive_errors += 1
            # Max backoff 5 min (no 1 hora — queremos recuperarnos rapido)
            backoff = min(30 * (2 ** consecutive_errors), 300)
            logger.error(
                f"[Social] Error en ciclo #{cycle_count} (error #{consecutive_errors}, "
                f"retry en {backoff}s): {e}", exc_info=True
            )
            await asyncio.sleep(backoff)
            continue

        # Tiempo minimo entre ciclos: respetar poll_interval
        elapsed = (datetime.now(timezone.utc) - cycle_start).total_seconds()
        interval = get_settings().get("poll_interval_seconds", SOCIAL_MEDIA_POLL_INTERVAL)
        remaining = max(0, interval - elapsed)
        if remaining > 0:
            await asyncio.sleep(remaining)
