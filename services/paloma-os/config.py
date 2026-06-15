"""
PalomaOS - Configuracion central.
Carga variables de entorno y configura el cliente OpenAI apuntando a DeepSeek.
"""
import os
from pathlib import Path

from dotenv import load_dotenv
from openai import AsyncOpenAI

from clients._loop_cache import LoopClientCache

# Paths
BASE_DIR = Path(__file__).resolve().parent
AGENTS_DIR = BASE_DIR / "agents"
AGENTS_ASTROLOGY_DIR = BASE_DIR / "agents_astrology"
TEMPLATES_DIR = BASE_DIR / "templates"
STATIC_DIR = BASE_DIR / "static"
DOCS_DIR = BASE_DIR / "docs"
UPLOADS_DIR = BASE_DIR / "uploads"

# File uploads
MAX_UPLOAD_SIZE = int(os.getenv("MAX_UPLOAD_SIZE", str(10 * 1024 * 1024)))  # 10MB
MAX_UPLOAD_FILES = int(os.getenv("MAX_UPLOAD_FILES", "5"))

# Load .env
load_dotenv(BASE_DIR / ".env")

# DeepSeek via OpenAI SDK
# MIGRACION pendiente: el alias "deepseek-chat" se retira el 2026-07-24.
# Antes de esa fecha, cambiar MODEL_NAME a "deepseek-v4-flash" en .env.production
# y pasar extra_body={"thinking":{"type":"disabled"}} en cada chat.completions.create
# para preservar costo/latencia (V4 Flash directo trae thinking enabled por default).
OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
OPENAI_API_BASE: str = os.getenv("OPENAI_API_BASE", "https://api.deepseek.com/v1")
MODEL_NAME: str = os.getenv("MODEL_NAME", "deepseek-v4-flash")

# Evolution API (WhatsApp)
EVOLUTION_API_URL: str = os.getenv("EVOLUTION_API_URL", "http://localhost:8080")
EVOLUTION_API_KEY: str = os.getenv("EVOLUTION_API_KEY", "")
WHATSAPP_DATA_DIR = BASE_DIR / "whatsapp_data"

# ---------------------------------------------------------------------------
# Camera Vision / Video Wall (modulo de vigilancia)
# El servicio de inferencia GPU vive en un host aparte (dentro del tunel a las
# camaras). Mientras no exista, CV_INFERENCE_URL queda vacio y el modulo degrada
# con gracia: el CRUD funciona, pero probe/stream de inferencia responden
# "no disponible" y el worker de supervision no hace nada.
CV_INFERENCE_URL: str = os.getenv("CV_INFERENCE_URL", "")          # https del host GPU (/probe, /health)
CV_MEDIA_BASE: str = os.getenv("CV_MEDIA_BASE", "")               # https://media.pipe-ia.com (HLS)
CV_INGEST_SECRET: str = os.getenv("CV_INGEST_SECRET", os.getenv("API_SECRET_KEY", ""))
CAMERA_CRED_KEY: str = os.getenv("ENCRYPTION_KEY", "")            # cifrado de credenciales de camara
CAMERA_EVENTS_TTL_DAYS: int = int(os.getenv("CAMERA_EVENTS_TTL_DAYS", "30"))

# Social Media - General
SOCIAL_MEDIA_DATA_DIR = BASE_DIR / "social_media_data"
SOCIAL_MEDIA_KEYWORDS: list[str] = os.getenv(
    "SOCIAL_MEDIA_KEYWORDS",
    "Clara Lopez,Clara Eugenia Lopez,Esperanza Democratica,"
    "Oscar Lizcano,Lizcano Arango,Coalicion FAMILIA,"
    "Raul Botero,Botero Jaramillo,Romper el sistema,"
    "Miguel Uribe,Uribe Londono,Democrata Colombiano,"
    "Sondra Macollins,Macollins Garvin,abogada de hierro,"
    "Ivan Cepeda,Cepeda Castro,Pacto Historico,"
    "Abelardo de la Espriella,Espriella,Defensores de la patria,"
    "Claudia Lopez,Claudia imparables,ClaudiaLopez,"
    "Paloma Valencia,PalomaValencia,Centro Democratico,"
    "Sergio Fajardo,Fajardo Valderrama,Dignidad Compromiso,"
    "Roy Barreras,Barreras Montealegre,La Fuerza partido,"
    "Pipe Cordoba,Felipe Cordoba"
).split(",")
SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS: list[str] = os.getenv(
    "SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS",
    "elecciones 2026 Colombia,candidatos presidenciales Colombia 2026,"
    "Clara Lopez presidenta,Clara Lopez Esperanza Democratica,"
    "Oscar Lizcano presidente,Lizcano Coalicion FAMILIA,"
    "Raul Botero presidente,Botero Romper el sistema,"
    "Miguel Uribe presidente,Uribe Democrata Colombiano,"
    "Sondra Macollins presidenta,Macollins abogada de hierro,"
    "Ivan Cepeda presidente,Cepeda Pacto Historico,"
    "Abelardo Espriella presidente,Espriella Defensores patria,"
    "Claudia Lopez presidenta,Claudia imparables 2026,"
    "Paloma Valencia presidenta,Valencia Centro Democratico,"
    "Sergio Fajardo presidente,Fajardo Dignidad Compromiso,"
    "Roy Barreras presidente,Barreras La Fuerza,"
    "Pipe Cordoba presidente,Felipe Cordoba,"
    "encuestas presidenciales Colombia 2026,debate presidencial Colombia,"
    "gobierno Petro,seguridad Colombia 2026,reforma tributaria Colombia,"
    "EPS crisis Colombia,paz total Colombia,corrupcion gobierno Colombia"
).split(",")
SOCIAL_MEDIA_POLL_INTERVAL: int = int(os.getenv("SOCIAL_MEDIA_POLL_INTERVAL", "180"))
SOCIAL_MEDIA_HUMAN_APPROVAL: bool = os.getenv("SOCIAL_MEDIA_HUMAN_APPROVAL", "true").lower() == "true"

# Twitter/X - twscrape (lectura) + tweepy (escritura)
TWITTER_API_KEY: str = os.getenv("TWITTER_API_KEY", "")
TWITTER_API_SECRET: str = os.getenv("TWITTER_API_SECRET", "")
TWITTER_ACCESS_TOKEN: str = os.getenv("TWITTER_ACCESS_TOKEN", "")
TWITTER_ACCESS_TOKEN_SECRET: str = os.getenv("TWITTER_ACCESS_TOKEN_SECRET", "")
TWSCRAPE_ACCOUNTS_FILE: str = os.getenv("TWSCRAPE_ACCOUNTS_FILE", str(BASE_DIR / "twscrape_accounts.txt"))
TWSCRAPE_PROXY: str = os.getenv("TWSCRAPE_PROXY", "")  # ej: http://user:pass@proxy:port

# YouTube Data API v3
# Pool de keys (coma-separado) para rotacion automatica en caso de quotaExceeded.
# Si esta vacio, el manager usa YOUTUBE_API_KEY singular como fallback.
YOUTUBE_API_KEYS: list[str] = [
    k.strip() for k in os.getenv("YOUTUBE_API_KEYS", "").split(",") if k.strip()
]
YOUTUBE_API_KEY: str = os.getenv("YOUTUBE_API_KEY", "")
YOUTUBE_CHANNEL_ID: str = os.getenv("YOUTUBE_CHANNEL_ID", "")
YOUTUBE_MONITOR_CHANNELS: list[str] = [
    ch.strip() for ch in os.getenv("YOUTUBE_MONITOR_CHANNELS", "").split(",") if ch.strip()
]
GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")
YOUTUBE_REFRESH_TOKEN: str = os.getenv("YOUTUBE_REFRESH_TOKEN", "")

# YouTube Multi-Channel OAuth Pool
# Formato env: YOUTUBE_CHANNEL_TOKENS="channel_id1:refresh_token1,channel_id2:refresh_token2,..."
# Cada canal con su propio refresh token permite responder comentarios en multiples canales.
# El token principal (YOUTUBE_REFRESH_TOKEN) se usa como fallback para YOUTUBE_CHANNEL_ID.
def _parse_channel_tokens() -> dict[str, str]:
    raw = os.getenv("YOUTUBE_CHANNEL_TOKENS", "")
    tokens: dict[str, str] = {}
    if raw:
        for pair in raw.split(","):
            pair = pair.strip()
            if ":" in pair:
                ch_id, token = pair.split(":", 1)
                ch_id = ch_id.strip()
                token = token.strip()
                if ch_id and token:
                    tokens[ch_id] = token
    # Agregar el token principal como fallback del canal principal
    if YOUTUBE_CHANNEL_ID and YOUTUBE_REFRESH_TOKEN and YOUTUBE_CHANNEL_ID not in tokens:
        tokens[YOUTUBE_CHANNEL_ID] = YOUTUBE_REFRESH_TOKEN
    return tokens

YOUTUBE_CHANNEL_TOKENS: dict[str, str] = _parse_channel_tokens()

# Meta (Facebook + Instagram)
META_APP_ID: str = os.getenv("META_APP_ID", "")
META_APP_SECRET: str = os.getenv("META_APP_SECRET", "")
FACEBOOK_PAGE_ID: str = os.getenv("FACEBOOK_PAGE_ID", "")
FACEBOOK_PAGE_ACCESS_TOKEN: str = os.getenv("FACEBOOK_PAGE_ACCESS_TOKEN", "")
INSTAGRAM_BUSINESS_ACCOUNT_ID: str = os.getenv("INSTAGRAM_BUSINESS_ACCOUNT_ID", "")

# Meta - Cuentas publicas a monitorear (sin necesidad de Page Access Token)
META_MONITOR_FB_PAGES: list[str] = [
    p.strip() for p in os.getenv(
        "META_MONITOR_FB_PAGES",
        "ClaraLopezObregon,OscarLizcanoArango,MiguelUribeLondono,"
        "SondraMacollins,IvanCepedaCastro,AbelardoDeLaEspriella,"
        "ClaudiaLopez,PalomaValenciaL,SergioFajardoV,"
        "RoyBarrerasM,PipeCordobaOficial,"
        "CentroDemocraticoOficial,PactoHistoricoOficial"
    ).split(",") if p.strip()
]
META_MONITOR_IG_ACCOUNTS: list[str] = [
    a.strip() for a in os.getenv(
        "META_MONITOR_IG_ACCOUNTS",
        "claralopezobregon,oscarlizcano,migueluribelondono,"
        "sondramacollins,ivancepedacastro,aborespriella,"
        "claudialopez,palomavalencial,sergiofajardo,"
        "roybarreras,pipecordoba,"
        "centrodemocratico,pactohistorico"
    ).split(",") if a.strip()
]

# LinkedIn - Perfiles y empresas a monitorear (usa DuckDuckGo, sin API key)
LINKEDIN_MONITOR_PROFILES: list[str] = [
    p.strip() for p in os.getenv(
        "LINKEDIN_MONITOR_PROFILES",
        "Clara Lopez Obregon,Oscar Lizcano Arango,Raul Botero Jaramillo,"
        "Miguel Uribe Londono,Sondra Macollins,Ivan Cepeda Castro,"
        "Abelardo de la Espriella,Claudia Lopez Hernandez,"
        "Paloma Valencia Laserna,Sergio Fajardo Valderrama,"
        "Roy Barreras Montealegre,Pipe Cordoba"
    ).split(",") if p.strip()
]
LINKEDIN_MONITOR_COMPANIES: list[str] = [
    c.strip() for c in os.getenv(
        "LINKEDIN_MONITOR_COMPANIES",
        "Esperanza Democratica,Coalicion FAMILIA,Romper el sistema,"
        "Democrata Colombiano,Pacto Historico,Defensores de la patria,"
        "Centro Democratico,Dignidad Compromiso,La Fuerza partido"
    ).split(",") if c.strip()
]

# ---- Candidate Official Accounts (for own-content engagement tracking) ----
CANDIDATE_OFFICIAL_ACCOUNTS: dict[str, dict[str, str]] = {
    "clara_lopez": {
        "twitter": "ClaraLopezObre", "youtube_channel": "UC6fLD8awFrVE30zaYT6gaZw",
        "facebook_page": "ClaraLopezObregon", "instagram": "claralopezobregon",
    },
    "oscar_lizcano": {
        "twitter": "OscarLizcworking", "youtube_channel": "UCgvosGgMlI5xpYEG2MD3k7w",
        "facebook_page": "OscarLizcanoArango", "instagram": "oscarlizcano",
    },
    "raul_botero": {
        "twitter": "", "youtube_channel": "",
        "facebook_page": "", "instagram": "",
    },
    "miguel_uribe": {
        "twitter": "MiguelUribeCol", "youtube_channel": "UCyYlx78WTOeujPOTnkTzPTg",
        "facebook_page": "MiguelUribeLondono", "instagram": "migueluribelondono",
    },
    "sondra_macollins": {
        "twitter": "SondraMacollins", "youtube_channel": "",
        "facebook_page": "SondraMacollins", "instagram": "sondramacollins",
    },
    "ivan_cepeda": {
        "twitter": "IvanCepedaCast", "youtube_channel": "UC9QwHvkEn4ooZbjiLp0k11w",
        "facebook_page": "IvanCepedaCastro", "instagram": "ivancepedacastro",
    },
    "abelardo_espriella": {
        "twitter": "ABORESPRIELLA", "youtube_channel": "UCWp0rGvNF4c9so-IqJL9-Ng",
        "facebook_page": "AbelardoDeLaEspriella", "instagram": "aborespriella",
    },
    "claudia_lopez": {
        "twitter": "ClaudiaLopez", "youtube_channel": "UCdkN4yBvGeOGDLuaaA3wiCg",
        "facebook_page": "ClaudiaLopez", "instagram": "claudialopez",
    },
    "paloma_valencia": {
        "twitter": "PalomaValworking", "youtube_channel": "UC2d3cQi9QTF-in6AEtP2GFg",
        "facebook_page": "PalomaValenciaL", "instagram": "palomavalencial",
    },
    "sergio_fajardo": {
        "twitter": "sergio_fajardo", "youtube_channel": "UCq_bB1yFEZRyOiQiiI1hqwQ",
        "facebook_page": "SergioFajardoV", "instagram": "sergiofajardo",
    },
    "roy_barreras": {
        "twitter": "RoyBarreras", "youtube_channel": "UCpsW8qHV9GTTEbcJS8ZGJtA",
        "facebook_page": "RoyBarrerasM", "instagram": "roybarreras",
    },
    "pipe_cordoba": {
        "twitter": "PipeCordobaOfi", "youtube_channel": "UCxHhh4zuUX5smKEfvidfjVg",
        "facebook_page": "PipeCordobaOficial", "instagram": "pipecordoba",
    },
}
ENGAGEMENT_POLL_INTERVAL: int = int(os.getenv("ENGAGEMENT_POLL_INTERVAL", "3600"))

# Fiscal Control - datos.gov.co (Socrata API) / SECOP II
FISCAL_DATA_DIR = BASE_DIR / "fiscal_data"
DATOS_GOV_APP_TOKEN: str = os.getenv("DATOS_GOV_APP_TOKEN", "")
SECOP2_CONTRACTS_DATASET: str = os.getenv("SECOP2_CONTRACTS_DATASET", "jbjy-vk9h")
SECOP2_PROCESSES_DATASET: str = os.getenv("SECOP2_PROCESSES_DATASET", "p6dx-8zbt")
SECOP1_CONTRACTS_DATASET: str = os.getenv("SECOP1_CONTRACTS_DATASET", "f789-7hwg")
PACO_DATASET: str = os.getenv("PACO_DATASET", "rgxm-mmea")
SIIF_DATASET: str = os.getenv("SIIF_DATASET", "f85n-h38d")
SPI_DATASET: str = os.getenv("SPI_DATASET", "mzgh-shtp")
CHIP_DATASET: str = os.getenv("CHIP_DATASET", "5c7g-ptic")
FISCAL_MONITOR_INTERVAL: int = int(os.getenv("FISCAL_MONITOR_INTERVAL", "1800"))
FISCAL_ALERT_WHATSAPP_PHONE: str = os.getenv("FISCAL_ALERT_WHATSAPP_PHONE", "")

# DIAN — Facturación electrónica + RUT (servicios públicos)
DIAN_DATA_DIR = BASE_DIR / "dian_data"
DIAN_CUFE_LOOKUP_URL: str = os.getenv(
    "DIAN_CUFE_LOOKUP_URL",
    "https://catalogo-vpfe.dian.gov.co/Document/FindDocument",
)
DIAN_RUT_LOOKUP_URL: str = os.getenv(
    "DIAN_RUT_LOOKUP_URL",
    "https://muisca.dian.gov.co/WebRutMuisca/DefConsultaEstadoRUT.faces",
)
DIAN_CACHE_TTL_HOURS: int = int(os.getenv("DIAN_CACHE_TTL_HOURS", "720"))  # 30 días
DIAN_HTTP_TIMEOUT: float = float(os.getenv("DIAN_HTTP_TIMEOUT", "20.0"))
DIAN_SYNC_INTERVAL: int = int(os.getenv("DIAN_SYNC_INTERVAL", "86400"))  # 24h

# Procuraduría — Sistema de Información de Registro de Sanciones (SIRI)
PROCURADURIA_INHABILITADOS_URL: str = os.getenv(
    "PROCURADURIA_INHABILITADOS_URL",
    "https://www.procuraduria.gov.co/iiac/consultas/consultaPersona.public",
)

# Contraloría — Sistema de Información de Responsables Fiscales (SIRECI / Boletín)
CONTRALORIA_BOLETIN_URL: str = os.getenv(
    "CONTRALORIA_BOLETIN_URL",
    "https://www.contraloria.gov.co/web/guest/responsables-fiscales-boletin",
)

# Legal Monitor
LEGAL_DATA_DIR = BASE_DIR / "legal_data"
LEGAL_SCAN_INTERVAL: int = int(os.getenv("LEGAL_SCAN_INTERVAL", "1800"))
LEGAL_KEYWORDS: list[str] = os.getenv(
    "LEGAL_KEYWORDS",
    "Clara Lopez Obregon,Oscar Lizcano,Raul Botero,Miguel Uribe Londono,"
    "Sondra Macollins,Ivan Cepeda,Abelardo de la Espriella,"
    "Claudia Lopez,Paloma Valencia,Sergio Fajardo,Roy Barreras,"
    "Pipe Cordoba,reforma electoral,garantias electorales,CNE,"
    "elecciones presidenciales 2026"
).split(",")

# War Room
WAR_ROOM_PHONE: str = os.getenv("WAR_ROOM_PHONE", "")


# FreshRSS (agregador RSS self-hosted)
# Fix M3: default "admin" era peligroso si alguien configuraba URL sin USER
# (caia a credencial publica). Ahora default vacio; el cliente chequea ambos.
FRESHRSS_URL: str = os.getenv("FRESHRSS_URL", "")
FRESHRSS_USER: str = os.getenv("FRESHRSS_USER", "")
FRESHRSS_API_PASSWORD: str = os.getenv("FRESHRSS_API_PASSWORD", "")

# Firecrawl (web scraping avanzado, self-hosted)
FIRECRAWL_URL: str = os.getenv("FIRECRAWL_URL", "http://localhost:3002/v1")

# MongoDB
MONGODB_URI: str = os.getenv("MONGODB_URI", "")
MONGODB_DB_NAME: str = os.getenv("MONGODB_DB_NAME", "paloma_os")

# Astrology engine selector. "v4" mantiene el motor legacy (astrology_tools.py
# usando AstrologicalSubject + SynastryAspects + NatalAspects de Kerykeion v4).
# "v5" enciende el paquete nuevo core/astrology/ que usa las factories de
# Kerykeion v5.12 + swisseph nativo + flatlib + timezonefinder, exponiendo
# dignidades, almuten, patrones, partes árabes, estrellas fijas, VOC, horas
# planetarias, tránsitos timeline, eclipses, progresiones, retornos, sinastría
# con score Discepolo oficial, house overlays bidireccionales, carta compuesta,
# comparación N-way para multi-subject y cartas mundanas.
# Rollback en 30s: ASTROLOGY_ENGINE=v4 + restart container.
ASTROLOGY_ENGINE: str = os.getenv("ASTROLOGY_ENGINE", "v5")

# Redis (resumable chat streams). Vacío = deshabilitado, el chat cae al path legacy.
REDIS_URL: str = os.getenv("REDIS_URL", "")

# Resumable chat: feature flag para el flujo nuevo (POST /send + XREAD /stream).
# Requiere REDIS_URL configurado. En rollout gradual, dejar en "false" por default.
RESUMABLE_CHAT: bool = os.getenv("RESUMABLE_CHAT", "false").lower() in ("1", "true", "yes")
# TTL del stream en Redis una vez el job termina (segundos).
RESUMABLE_STREAM_TTL: int = int(os.getenv("RESUMABLE_STREAM_TTL", "1800"))
# Timeout hard del job: si no termina, se cancela y se marca error.
RESUMABLE_JOB_TIMEOUT: int = int(os.getenv("RESUMABLE_JOB_TIMEOUT", "600"))

# Reports & Briefs
REPORTS_DIR = BASE_DIR / "reports"
ELECTION_DATE: str = os.getenv("ELECTION_DATE", "2026-05-31")

# Email (Resend)
RESEND_API_KEY: str = os.getenv("RESEND_API_KEY", "")
RESEND_FROM_EMAIL: str = os.getenv("RESEND_FROM_EMAIL", "")

# SMTP (Gmail) — metodo principal de envio de emails
SMTP_HOST: str = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587").strip())
SMTP_USER: str = os.getenv("SMTP_USER", "")
SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM_EMAIL: str = os.getenv("SMTP_FROM_EMAIL", "") or os.getenv("SMTP_USER", "")

# Telegram Bot (credentials loaded from platform_accounts DB, env vars as fallback)
TELEGRAM_BOT_TOKEN: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_ALERT_CHAT_ID: str = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
TELEGRAM_POLL_TIMEOUT: int = int(os.getenv("TELEGRAM_POLL_TIMEOUT", "30"))
TELEGRAM_RETRY_DELAY: int = int(os.getenv("TELEGRAM_RETRY_DELAY", "5"))
TELEGRAM_MAX_RETRY_DELAY: int = int(os.getenv("TELEGRAM_MAX_RETRY_DELAY", "60"))
TELEGRAM_ORCHESTRATOR_TIMEOUT: int = int(os.getenv("TELEGRAM_ORCHESTRATOR_TIMEOUT", "600"))
TELEGRAM_MAX_CONCURRENT: int = int(os.getenv("TELEGRAM_MAX_CONCURRENT", "3"))

# Public URL del servidor (para auto-registrar webhooks de Telegram, WhatsApp, etc.)
BASE_URL: str = os.getenv("BASE_URL", "")

# Multi-LLM Support
ANTHROPIC_API_KEY: str = os.getenv("ANTHROPIC_API_KEY", "")
GOOGLE_AI_KEY: str = os.getenv("GOOGLE_AI_KEY", "")

# Video Generation (Higgsfield AI)
VIDEO_OUTPUT_DIR = BASE_DIR / "video_generated"
REFERENCE_IMAGES_DIR = BASE_DIR / "reference_images"
HIGGSFIELD_API_KEY: str = os.getenv("HIGGSFIELD_API_KEY", "")
HIGGSFIELD_API_SECRET: str = os.getenv("HIGGSFIELD_API_SECRET", "")

# TwitterAPI.io (lectura alternativa a twscrape)
TWITTER_API_IO_KEY: str = os.getenv("TWITTER_API_IO_KEY", "")

# Apify (TikTok + scrapers)
APIFY_API_KEY: str = os.getenv("APIFY_API_KEY", "")

# NewsAPI.ai (monitoreo de noticias)
NEWSAPI_AI_KEY: str = os.getenv("NEWSAPI_AI_KEY", "")

# SerpApi (Google Trends estable)
SERPAPI_KEY: str = os.getenv("SERPAPI_KEY", "")

# Brand24 (social listening all-in-one, opcional)
BRAND24_API_KEY: str = os.getenv("BRAND24_API_KEY", "")

# WhatsApp Business API oficial (alternativa a Evolution API)
WHATSAPP_PHONE_NUMBER_ID: str = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
WHATSAPP_ACCESS_TOKEN: str = os.getenv("WHATSAPP_ACCESS_TOKEN", "")
WHATSAPP_VERIFY_TOKEN: str = os.getenv("WHATSAPP_VERIFY_TOKEN", "")

# MCP Servers
MCP_SERVERS_DIR = BASE_DIR / "mcp_servers"

# Terra API (wearables aggregator: Apple Watch, Whoop, Garmin, Fitbit, Oura)
# https://docs.tryterra.co — used by Salud360 wearables module.
TERRA_API_KEY: str = os.getenv("TERRA_API_KEY", "")
TERRA_DEV_ID: str = os.getenv("TERRA_DEV_ID", "")
TERRA_WEBHOOK_SECRET: str = os.getenv("TERRA_WEBHOOK_SECRET", "")


def validate_config():
    """Valida variables de entorno requeridas al inicio."""
    from logger import get_logger
    log = get_logger("config")

    # Variables requeridas - sin estas el sistema no funciona
    required = {"OPENAI_API_KEY": OPENAI_API_KEY}
    for name, value in required.items():
        if not value:
            raise ValueError(f"Variable de entorno requerida no configurada: {name}")

    # Variables opcionales - funcionalidad limitada sin ellas
    optional = {
        "EVOLUTION_API_KEY": EVOLUTION_API_KEY,
        "TWITTER_API_KEY": TWITTER_API_KEY,
        "YOUTUBE_API_KEY": YOUTUBE_API_KEY,
        "META_APP_ID": META_APP_ID,
        "DATOS_GOV_APP_TOKEN": DATOS_GOV_APP_TOKEN,
    }
    for name, value in optional.items():
        if not value:
            log.warning(f"{name} no configurada - funcionalidad limitada")

    # Warnings criticos - agentes de redes sociales no funcionan bien sin estos
    critical_warnings = []
    if META_APP_ID and not FACEBOOK_PAGE_ID:
        critical_warnings.append(
            "FACEBOOK_PAGE_ID vacio - no se pueden leer comentarios de la pagina propia de Facebook. "
            "Obtener de Page Settings > About > Page ID"
        )
    if META_APP_ID and not INSTAGRAM_BUSINESS_ACCOUNT_ID:
        critical_warnings.append(
            "INSTAGRAM_BUSINESS_ACCOUNT_ID vacio - no se pueden leer comentarios de Instagram. "
            "Obtener via Graph Explorer: {page-id}?fields=instagram_business_account"
        )
    # Telegram: credenciales se cargan desde la UI (Seguridad > Cuentas), no env vars
    if not TWSCRAPE_PROXY and TWITTER_API_KEY:
        critical_warnings.append(
            "TWSCRAPE_PROXY vacio - lectura de Twitter via twscrape puede ser bloqueada sin proxy residencial"
        )
    if not APIFY_API_KEY:
        critical_warnings.append(
            "APIFY_API_KEY vacio - monitoreo de TikTok usara fallback DuckDuckGo (limitado). "
            "Obtener en: https://apify.com"
        )

    for w in critical_warnings:
        log.warning(f"[CRITICO] {w}")

    # Info sobre APIs avanzadas disponibles
    advanced = {
        "ANTHROPIC_API_KEY": ANTHROPIC_API_KEY,
        "TWITTER_API_IO_KEY": TWITTER_API_IO_KEY,
        "APIFY_API_KEY": APIFY_API_KEY,
        "NEWSAPI_AI_KEY": NEWSAPI_AI_KEY,
        "SERPAPI_KEY": SERPAPI_KEY,
        "BRAND24_API_KEY": BRAND24_API_KEY,
    }
    active_advanced = sum(1 for v in advanced.values() if v)
    if active_advanced > 0:
        log.info(f"APIs avanzadas activas: {active_advanced}/{len(advanced)}")
    else:
        log.info("APIs avanzadas: ninguna configurada (ver documentacion para TwitterAPI.io, Apify, NewsAPI.ai, SerpApi)")

    active_basic = sum(1 for v in optional.values() if v)
    log.info(f"Configuracion validada. APIs basicas: {active_basic}/{len(optional)} | Warnings criticos: {len(critical_warnings)}")


def _llm_factory(provider: str):
    """Closure: captura el provider y crea AsyncOpenAI cuando se invoca."""
    def _make() -> AsyncOpenAI:
        if provider == "anthropic" and ANTHROPIC_API_KEY:
            return AsyncOpenAI(
                api_key=ANTHROPIC_API_KEY,
                base_url="https://api.anthropic.com/v1",
            )
        if provider == "google" and GOOGLE_AI_KEY:
            return AsyncOpenAI(
                api_key=GOOGLE_AI_KEY,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/",
            )
        return AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
        )
    return _make


# Cache (provider, id(loop)) -> AsyncOpenAI. Workers heavy corren en threads
# con loops propios; un AsyncOpenAI compartido entre loops dispara
# 'TCPTransport closed' cuando su httpx interno se cierra desde otro loop.
# Ver clients/_loop_cache.py.
_llm_caches: dict[str, LoopClientCache] = {}


def get_llm_client(provider: str = "deepseek") -> AsyncOpenAI:
    """Cliente AsyncOpenAI cached por (provider, event_loop) — multi-loop safe.

    Debe llamarse DENTRO de un event loop activo (o sea, desde código async).
    El cliente devuelto es seguro de reutilizar para todas las requests del
    loop actual; otros loops obtienen su propia instancia.
    """
    cache = _llm_caches.get(provider)
    if cache is None:
        cache = LoopClientCache(factory=_llm_factory(provider))
        _llm_caches[provider] = cache
    return cache.get()
