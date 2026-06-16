"""
PalomaOS - Datos semilla del registro dinámico de sujetos monitoreados.

Módulo PURO (sin `re.compile`, sin imports de handlers/storage) para evitar
imports circulares: tanto `core/monitoring_subjects.py` (loader) como
`storage/monitoring_subjects_storage.py` (CRUD/seed) lo importan.

Traduce 1:1 lo que antes estaba hard-codeado en
`handlers/social_media_handler.py` (POLITICAL_ENTITIES, CANDIDATE_PRIORITY,
CANDIDATE_SEARCH_TERMS) y `config.py` (CANDIDATE_OFFICIAL_ACCOUNTS) a un
modelo de "sujeto" genérico. `slug == entity_id` histórico, por lo que los
datos 2026 ya almacenados siguen siendo válidos.

Configuración inicial = SEGUNDA VUELTA: solo `ivan_cepeda` y
`abelardo_espriella` quedan activos/comparables (cepeda como principal); el
resto de personas/partidos quedan sembrados pero `is_active=False`
(históricos, no visibles hasta activarse). Los temas quedan activos como
`type="topic"` para alimentar narrativa, sentimiento-por-tema y reglas de
alerta, pero NO aparecen como "candidatos" (`is_comparable=False`).
"""
from __future__ import annotations

import copy
from datetime import datetime, timezone


# ---------------------------------------------------------------------------
# Sujetos semilla.  `pattern_raw` conserva EXACTAMENTE el regex histórico de
# POLITICAL_ENTITIES para garantizar paridad de detección. `keywords` es la
# versión legible/editable desde la UI (de ella se compila el regex cuando no
# hay `pattern_raw`).
# ---------------------------------------------------------------------------

_SUBJECTS: list[dict] = [
    # ---- Candidatos ACTIVOS para Segunda Vuelta ----
    {
        "slug": "ivan_cepeda",
        "label": "Iván Cepeda Castro",
        "type": "person",
        "aliases": ["Iván Cepeda", "Cepeda Castro"],
        "keywords": ["ivan cepeda", "cepeda castro", "cepeda presidente",
                     "senador cepeda", "cepeda pacto historico"],
        "pattern_raw": (
            r"ivan\s*cepeda|cepeda\s*candidat|cepeda\s*president|senador\s*cepeda|"
            r"cepeda\s*castro|cepeda\s*pacto|cepeda\s*izquierda|"
            r"(?<!\w)cepeda(?!\w)(?!.*(?:lorna|actriz|famosos|casa\s*de))"
        ),
        "search_terms": ["Ivan Cepeda", "Cepeda Castro", "Cepeda presidente",
                         "Cepeda Pacto Historico", "Cepeda candidato 2026",
                         "senador Cepeda", "Cepeda izquierda"],
        "official_accounts": {
            "twitter": "IvanCepedaCast", "youtube_channel": "UC9QwHvkEn4ooZbjiLp0k11w",
            "facebook_page": "IvanCepedaCastro", "instagram": "ivancepedacastro",
        },
        "priority": 3, "color": "#dc2626",
        "is_primary": True, "is_comparable": True, "is_active": True,
        "tags": ["pacto_historico"],
    },
    {
        "slug": "abelardo_espriella",
        "label": "Abelardo Gabriel de la Espriella",
        "type": "person",
        "aliases": ["Abelardo de la Espriella", "Espriella"],
        "keywords": ["abelardo espriella", "de la espriella", "abelardo gabriel",
                     "defensores de la patria", "espriella presidente"],
        "pattern_raw": (
            r"abelardo\s*espriella|de\s*la\s*espriella|abelardo\s*gabriel|"
            r"defensores\s*de\s*la\s*patria|espriella\s*president"
        ),
        "search_terms": ["Abelardo de la Espriella", "de la Espriella presidente",
                         "Espriella candidato", "Defensores de la Patria",
                         "Espriella 2026", "abogado Espriella"],
        "official_accounts": {
            "twitter": "ABORESPRIELLA", "youtube_channel": "UCWp0rGvNF4c9so-IqJL9-Ng",
            "facebook_page": "AbelardoDeLaEspriella", "instagram": "aborespriella",
        },
        "priority": 3, "color": "#1d4ed8",
        "is_primary": False, "is_comparable": True, "is_active": True,
        "tags": ["defensores_patria"],
    },

    # ---- Candidatos / personas INACTIVOS (seed histórico) ----
    {
        "slug": "clara_lopez",
        "label": "Clara Eugenia López Obregón",
        "type": "person",
        "aliases": ["Clara López", "Clara Eugenia López"],
        "keywords": ["clara lopez", "lopez obregon", "clara eugenia",
                     "esperanza democratica"],
        "pattern_raw": r"clara\s*lopez|lopez\s*obregon|clara\s*eugenia|esperanza\s*democr",
        "search_terms": ["Clara Lopez Obregon", "Esperanza Democratica",
                         "Clara Lopez presidenta", "Clara Eugenia Lopez",
                         "Clara Lopez 2026", "Clara Lopez candidata"],
        "official_accounts": {
            "twitter": "ClaraLopezObre", "youtube_channel": "UC6fLD8awFrVE30zaYT6gaZw",
            "facebook_page": "ClaraLopezObregon", "instagram": "claralopezobregon",
        },
        "priority": 1, "color": "#f59e0b",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "oscar_lizcano",
        "label": "Óscar Mauricio Lizcano Arango",
        "type": "person",
        "aliases": ["Óscar Lizcano", "Lizcano Arango"],
        "keywords": ["oscar lizcano", "lizcano arango", "coalicion familia"],
        "pattern_raw": r"oscar\s*lizcano|lizcano\s*arango|lizcano\s*president|coalicion\s*familia",
        "search_terms": ["Oscar Lizcano", "Coalicion FAMILIA", "Lizcano presidente",
                         "Oscar Lizcano 2026", "Lizcano candidato", "Lizcano Arango"],
        "official_accounts": {
            "twitter": "OscarLizcworking", "youtube_channel": "UCgvosGgMlI5xpYEG2MD3k7w",
            "facebook_page": "OscarLizcanoArango", "instagram": "oscarlizcano",
        },
        "priority": 1, "color": "#10b981",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "raul_botero",
        "label": "Raúl Santiago Botero Jaramillo",
        "type": "person",
        "aliases": ["Raúl Botero", "Botero Jaramillo"],
        "keywords": ["raul botero", "botero jaramillo", "romper el sistema"],
        "pattern_raw": r"raul\s*botero|botero\s*jaramillo|romper\s*el\s*sistema",
        "search_terms": ["Raul Botero", "Romper el sistema", "Botero Jaramillo",
                         "Raul Botero presidente", "Botero candidato 2026"],
        "official_accounts": {"twitter": "", "youtube_channel": "",
                              "facebook_page": "", "instagram": ""},
        "priority": 1, "color": "#8b5cf6",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "miguel_uribe",
        "label": "Miguel Uribe Londoño",
        "type": "person",
        "aliases": ["Miguel Uribe", "Uribe Londoño"],
        "keywords": ["miguel uribe", "uribe londono", "democrata colombiano"],
        "pattern_raw": r"miguel\s*uribe|uribe\s*londono|democrata\s*colombiano",
        "search_terms": ["Miguel Uribe Londono", "Democrata Colombiano",
                         "Miguel Uribe presidente", "Miguel Uribe Turbay",
                         "Uribe Turbay 2026", "Miguel Uribe candidato"],
        "official_accounts": {
            "twitter": "MiguelUribeCol", "youtube_channel": "UCyYlx78WTOeujPOTnkTzPTg",
            "facebook_page": "MiguelUribeLondono", "instagram": "migueluribelondono",
        },
        "priority": 1, "color": "#0ea5e9",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "sondra_macollins",
        "label": "Sondra Macollins Garvin Pinto",
        "type": "person",
        "aliases": ["Sondra Macollins", "Macollins"],
        "keywords": ["sondra macollins", "macollins garvin", "abogada de hierro",
                     "macollins"],
        "pattern_raw": r"sondra\s*macollins|macollins\s*garvin|abogada\s*de\s*hierro|macollins",
        "search_terms": ["Sondra Macollins", "abogada de hierro", "Macollins presidenta",
                         "Macollins 2026", "Macollins candidata"],
        "official_accounts": {
            "twitter": "SondraMacollins", "youtube_channel": "",
            "facebook_page": "SondraMacollins", "instagram": "sondramacollins",
        },
        "priority": 1, "color": "#ec4899",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "claudia_lopez",
        "label": "Claudia Nayibe López Hernández",
        "type": "person",
        "aliases": ["Claudia López", "Claudia Nayibe"],
        "keywords": ["claudia lopez", "lopez hernandez", "claudia imparables",
                     "claudia nayibe"],
        "pattern_raw": (
            r"claudia\s*lopez|lopez\s*hernandez|claudia\s*imparables|"
            r"claudia\s*nayibe|claudia\s*president"
        ),
        "search_terms": ["Claudia Lopez presidenta", "Claudia imparables",
                         "Claudia Lopez 2026", "ClaudiaLopez",
                         "Claudia Lopez Hernandez", "Claudia candidata"],
        "official_accounts": {
            "twitter": "ClaudiaLopez", "youtube_channel": "UCdkN4yBvGeOGDLuaaA3wiCg",
            "facebook_page": "ClaudiaLopez", "instagram": "claudialopez",
        },
        "priority": 1, "color": "#22c55e",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "paloma_valencia",
        "label": "Paloma Susana Valencia Laserna",
        "type": "person",
        "aliases": ["Paloma Valencia", "Valencia Laserna"],
        "keywords": ["paloma valencia", "valencia laserna", "palomavalencia",
                     "paloma 2026", "paloma presidente"],
        "pattern_raw": (
            r"paloma\s*valencia|valencia\s*laserna|palomavalencia|paloma\s*2026|"
            r"paloma\s*president"
        ),
        "search_terms": ["Paloma Valencia", "PalomaValencia", "Valencia Laserna",
                         "Paloma presidenta 2026", "ConFirmezaYCorazon",
                         "Paloma Centro Democratico", "senadora Paloma Valencia"],
        "official_accounts": {
            "twitter": "PalomaValworking", "youtube_channel": "UC2d3cQi9QTF-in6AEtP2GFg",
            "facebook_page": "PalomaValenciaL", "instagram": "palomavalencial",
        },
        "priority": 1, "color": "#1f3f78",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": ["centro_democratico"],
    },
    {
        "slug": "sergio_fajardo",
        "label": "Sergio Fajardo Valderrama",
        "type": "person",
        "aliases": ["Sergio Fajardo", "Fajardo Valderrama"],
        "keywords": ["sergio fajardo", "fajardo valderrama", "dignidad compromiso"],
        "pattern_raw": r"sergio\s*fajardo|fajardo\s*valderrama|fajardo\s*president|dignidad\s*compromiso",
        "search_terms": ["Sergio Fajardo", "Dignidad Compromiso", "Fajardo presidente",
                         "Fajardo 2026", "Fajardo Valderrama", "Fajardo candidato"],
        "official_accounts": {
            "twitter": "sergio_fajardo", "youtube_channel": "UCq_bB1yFEZRyOiQiiI1hqwQ",
            "facebook_page": "SergioFajardoV", "instagram": "sergiofajardo",
        },
        "priority": 1, "color": "#14b8a6",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "roy_barreras",
        "label": "Roy Leonardo Barreras Montealegre",
        "type": "person",
        "aliases": ["Roy Barreras", "Barreras Montealegre"],
        "keywords": ["roy barreras", "barreras montealegre", "la fuerza partido"],
        "pattern_raw": r"roy\s*barreras|barreras\s*montealegre|barreras\s*president|la\s*fuerza\s*partido",
        "search_terms": ["Roy Barreras", "La Fuerza partido", "Roy Barreras presidente",
                         "Barreras 2026", "Barreras Montealegre", "Roy candidato"],
        "official_accounts": {
            "twitter": "RoyBarreras", "youtube_channel": "UCpsW8qHV9GTTEbcJS8ZGJtA",
            "facebook_page": "RoyBarrerasM", "instagram": "roybarreras",
        },
        "priority": 1, "color": "#a855f7",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },
    {
        "slug": "pipe_cordoba",
        "label": "Pipe Córdoba",
        "type": "person",
        "aliases": ["Pipe Córdoba", "Felipe Córdoba"],
        "keywords": ["pipe cordoba", "felipe cordoba", "cordoba presidente"],
        "pattern_raw": r"pipe\s*cordoba|felipe\s*cordoba|cordoba\s*president",
        "search_terms": ["Pipe Cordoba", "Carlos Felipe Cordoba", "Cordoba Larrarte",
                         "Felipe Cordoba excontralor", "Pipe Cordoba presidente",
                         "Pipe Cordoba 2026", "Volvamos a Confiar", "VolvamosAConfiar",
                         "@pipecordoba"],
        "official_accounts": {
            "twitter": "PipeCordobaOfi", "youtube_channel": "UCxHhh4zuUX5smKEfvidfjVg",
            "facebook_page": "PipeCordobaOficial", "instagram": "pipecordoba",
        },
        "priority": 1, "color": "#eab308",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": [],
    },

    # ---- Gobierno (inactivo por defecto) ----
    {
        "slug": "gustavo_petro",
        "label": "Gustavo Petro (Presidente)",
        "type": "person",
        "aliases": ["Gustavo Petro", "Petro"],
        "keywords": ["petro", "gustavo petro", "presidente petro", "gobierno petro"],
        "pattern_raw": r"petro|gustavo\s*petro|presidente\s*petro|gobierno\s*petro",
        "search_terms": ["Gustavo Petro", "gobierno Petro", "presidente Petro"],
        "official_accounts": {},
        "priority": 1, "color": "#ef4444",
        "is_primary": False, "is_comparable": True, "is_active": False,
        "tags": ["gobierno"],
    },

    # ---- Partidos (inactivos por defecto) ----
    {
        "slug": "centro_democratico",
        "label": "Centro Democrático",
        "type": "party",
        "aliases": ["Centro Democrático", "Uribismo"],
        "keywords": ["centro democratico", "uribismo"],
        "pattern_raw": r"centro\s*democr|uribis|uribismo",
        "search_terms": ["Centro Democratico", "uribismo"],
        "official_accounts": {},
        "priority": 1, "color": "#1e40af",
        "is_primary": False, "is_comparable": False, "is_active": False,
        "tags": [],
    },
    {
        "slug": "pacto_historico",
        "label": "Pacto Histórico",
        "type": "party",
        "aliases": ["Pacto Histórico", "Colombia Humana"],
        "keywords": ["pacto historico", "colombia humana", "progresismo"],
        "pattern_raw": r"pacto\s*hist|colombia\s*humana|progresismo|progresista",
        "search_terms": ["Pacto Historico", "Colombia Humana"],
        "official_accounts": {},
        "priority": 1, "color": "#b91c1c",
        "is_primary": False, "is_comparable": False, "is_active": False,
        "tags": [],
    },

    # ---- Temas de interés (ACTIVOS como topic, no comparables) ----
    {
        "slug": "seguridad",
        "label": "Seguridad",
        "type": "topic",
        "aliases": [],
        "keywords": ["seguridad", "inseguridad", "homicidio", "hurto", "robo",
                     "narcotrafico", "extradicion", "policia", "ejercito",
                     "fuerza publica", "crimen"],
        "pattern_raw": (
            r"seguridad|inseguridad|homicidio|hurto|robo|narcotrafic|extradicion|"
            r"policia|ejercito|fuerza\s*publica|crimen"
        ),
        "search_terms": ["seguridad Colombia 2026", "inseguridad Colombia"],
        "official_accounts": {},
        "priority": 1, "color": "#0891b2",
        "is_primary": False, "is_comparable": False, "is_active": True,
        "tags": ["tema"],
    },
    {
        "slug": "economia",
        "label": "Economía",
        "type": "topic",
        "aliases": [],
        "keywords": ["economia", "impuesto", "tributaria", "inflacion", "desempleo",
                     "empleo", "dolar", "reforma tributaria", "salario",
                     "costo de vida", "pobreza"],
        "pattern_raw": (
            r"econom|impuesto|tributari|inflacion|desempleo|empleo|dolar|"
            r"reforma\s*tributar|salario|costo\s*de\s*vida|pobreza"
        ),
        "search_terms": ["reforma tributaria Colombia", "economia Colombia 2026"],
        "official_accounts": {},
        "priority": 1, "color": "#65a30d",
        "is_primary": False, "is_comparable": False, "is_active": True,
        "tags": ["tema"],
    },
    {
        "slug": "paz_total",
        "label": "Paz Total",
        "type": "topic",
        "aliases": [],
        "keywords": ["paz total", "proceso de paz", "dialogo", "negociacion",
                     "guerrilla", "ELN", "FARC", "disidencia", "cese al fuego"],
        "pattern_raw": (
            r"paz\s*total|proceso\s*de\s*paz|dialogo|negociacion|guerrilla|ELN|FARC|"
            r"disidencia|cese\s*al\s*fuego"
        ),
        "search_terms": ["paz total Colombia", "proceso de paz Colombia"],
        "official_accounts": {},
        "priority": 1, "color": "#0d9488",
        "is_primary": False, "is_comparable": False, "is_active": True,
        "tags": ["tema"],
    },
    {
        "slug": "salud_eps",
        "label": "Salud / EPS",
        "type": "topic",
        "aliases": [],
        "keywords": ["EPS", "salud", "reforma salud", "hospital", "pension",
                     "sistema de salud"],
        "pattern_raw": r"EPS|salud|reforma\s*salud|hospital|pension|sistema\s*de\s*salud",
        "search_terms": ["EPS crisis Colombia", "reforma salud Colombia"],
        "official_accounts": {},
        "priority": 1, "color": "#db2777",
        "is_primary": False, "is_comparable": False, "is_active": True,
        "tags": ["tema"],
    },
    {
        "slug": "corrupcion",
        "label": "Corrupción",
        "type": "topic",
        "aliases": [],
        "keywords": ["corrupcion", "corrupto", "peculado", "soborno",
                     "clientelismo", "mermelada"],
        "pattern_raw": r"corrupcion|corrupto|robar|peculado|soborno|clientelism|mermelada",
        "search_terms": ["corrupcion gobierno Colombia"],
        "official_accounts": {},
        "priority": 1, "color": "#ca8a04",
        "is_primary": False, "is_comparable": False, "is_active": True,
        "tags": ["tema"],
    },
]


# ---------------------------------------------------------------------------
# Fragmentos generales de relevancia (NO atados a un sujeto): contexto
# político/electoral amplio que `get_relevance_pattern()` une a los patrones
# de los sujetos activos para no perder cobertura de la conversación general.
# Copiado de _RELEVANCE_TERMS (handlers/social_media_handler.py, parte no
# específica de candidatos).
# ---------------------------------------------------------------------------

BASE_RELEVANCE_FRAGMENTS: list[str] = [
    r"uribe", r"uribis", r"uribismo",
    r"colombia\s*humana",
    r"partido\s*conservador", r"partido\s*liberal", r"cambio\s*radical",
    r"alianza\s*verde", r"polo\s*democr",
    r"coalicion", r"nueva\s*fuerza",
    r"petro", r"gustavo\s*petro", r"francia\s*marquez",
    r"gobierno", r"president", r"ministr", r"congres", r"senado", r"camara",
    r"registradur", r"CNE", r"consejo\s*electoral", r"procuradur", r"contralor", r"fiscal",
    r"campana", r"candidat", r"eleccion", r"elecci", r"votacion", r"votar",
    r"primera\s*vuelta", r"segunda\s*vuelta", r"encuesta", r"tarjeton", r"inscripcion",
    r"seguridad", r"inseguridad", r"econom", r"reforma", r"impuesto", r"tributari",
    r"corrupcion", r"paz\s*total", r"narcotrafic", r"extradicion",
    r"EPS", r"salud", r"pension", r"educacion", r"empleo", r"desempleo",
    r"migracion", r"venezolan", r"frontera",
    r"miner[io]", r"fracking", r"ambiental", r"glifosato",
    r"derecha", r"izquierda", r"oposicion", r"oficialismo",
    r"fake\s*news", r"desinformacion", r"manipulacion",
]


# ---------------------------------------------------------------------------
# Fragmentos genéricos de crisis (NO atados a un candidato). La atribución a
# un sujeto la hace `detect_entities()` sobre el mismo texto.
# Unión de CRISIS_PATTERN (social_media) y CRISIS_KEYWORDS (whatsapp), sin las
# líneas con nombres fijos ("paloma valencia.*escandalo").
# ---------------------------------------------------------------------------

BASE_CRISIS_FRAGMENTS: list[str] = [
    r"escandalo", r"denuncia", r"fraude", r"corrupcion", r"soborno",
    r"investigacion\s+penal", r"captura", r"detencion",
    r"fake\s*news", r"noticia\s+falsa", r"desinformacion", r"manipulacion",
    r"abuso\s+de\s+poder", r"lavado\s+de\s+dinero", r"compra\s+de\s+votos",
    r"amenaza", r"atentado", r"violencia\s+politica", r"hackeo",
    r"filtracion", r"video\s+comprometedor", r"audio\s+filtrado",
]


# ---------------------------------------------------------------------------
# Objetivo/evento y regla de alerta por defecto (Segunda Vuelta).
# ---------------------------------------------------------------------------

DEFAULT_OBJECTIVE: dict = {
    "_id": "active",
    "name": "Segunda vuelta presidencial",
    "target_date": "2026-06-21T08:00:00-05:00",   # 21-jun 8:00 a.m. Colombia; editable desde la UI
    "is_active": True,
}

DEFAULT_ALERT_RULES: list[dict] = [
    {
        "id": "segunda_vuelta",
        "name": "Segunda vuelta",
        "subjects": ["ivan_cepeda", "abelardo_espriella"],
        "topics": ["seguridad", "economia", "paz_total", "salud_eps", "corrupcion"],
        "keywords": [],
        "min_severity": 3,
        "telegram_chat_id": None,
        "is_active": True,
    },
]


# ---------------------------------------------------------------------------
# Accessors (devuelven copias para que nadie mute la semilla en memoria).
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def default_subjects() -> list[dict]:
    """Lista de sujetos semilla (copias profundas), sin timestamps."""
    return [copy.deepcopy(s) for s in _SUBJECTS]


def build_seed_docs() -> list[dict]:
    """Sujetos semilla listos para insertar (con timestamps)."""
    ts = _now_iso()
    docs = default_subjects()
    for d in docs:
        d.setdefault("created_at", ts)
        d.setdefault("updated_at", ts)
    return docs


def default_objective() -> dict:
    return copy.deepcopy(DEFAULT_OBJECTIVE)


def default_alert_rules() -> list[dict]:
    return [copy.deepcopy(r) for r in DEFAULT_ALERT_RULES]
