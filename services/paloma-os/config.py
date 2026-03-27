"""
PalomaOS - Configuracion central.
Carga variables de entorno y configura el cliente OpenAI apuntando a DeepSeek.
"""
import os
from pathlib import Path

from dotenv import load_dotenv
from openai import AsyncOpenAI

# Paths
BASE_DIR = Path(__file__).resolve().parent
AGENTS_DIR = BASE_DIR / "agents"
TEMPLATES_DIR = BASE_DIR / "templates"
STATIC_DIR = BASE_DIR / "static"
DOCS_DIR = BASE_DIR / "docs"

# Load .env
load_dotenv(BASE_DIR / ".env")

# DeepSeek via OpenAI SDK
OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
OPENAI_API_BASE: str = os.getenv("OPENAI_API_BASE", "https://api.deepseek.com/v1")
MODEL_NAME: str = os.getenv("MODEL_NAME", "deepseek-chat")

# Evolution API (WhatsApp)
EVOLUTION_API_URL: str = os.getenv("EVOLUTION_API_URL", "http://localhost:8080")
EVOLUTION_API_KEY: str = os.getenv("EVOLUTION_API_KEY", "")
WHATSAPP_DATA_DIR = BASE_DIR / "whatsapp_data"

# Social Media - General
SOCIAL_MEDIA_DATA_DIR = BASE_DIR / "social_media_data"
SOCIAL_MEDIA_KEYWORDS: list[str] = os.getenv(
    "SOCIAL_MEDIA_KEYWORDS", "Paloma Valencia,PalomaValencia,ConFirmezaYCorazon"
).split(",")
SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS: list[str] = os.getenv(
    "SOCIAL_MEDIA_OPPORTUNITY_KEYWORDS",
    "Paloma Valencia presidenta,elecciones 2026 Colombia,candidatos presidenciales Colombia,"
    "Petro gobierno,Petro fracaso gobierno,Pacto Historico,Ivan Cepeda senador,"
    "Centro Democratico 2026,Fico Gutierrez,Sergio Fajardo,Vargas Lleras,"
    "seguridad Colombia 2026,reforma tributaria Colombia,EPS crisis Colombia,"
    "paz total Colombia,corrupcion gobierno Colombia"
).split(",")
SOCIAL_MEDIA_POLL_INTERVAL: int = int(os.getenv("SOCIAL_MEDIA_POLL_INTERVAL", "900"))
SOCIAL_MEDIA_HUMAN_APPROVAL: bool = os.getenv("SOCIAL_MEDIA_HUMAN_APPROVAL", "true").lower() == "true"

# Twitter/X - twscrape (lectura) + tweepy (escritura)
TWITTER_API_KEY: str = os.getenv("TWITTER_API_KEY", "")
TWITTER_API_SECRET: str = os.getenv("TWITTER_API_SECRET", "")
TWITTER_ACCESS_TOKEN: str = os.getenv("TWITTER_ACCESS_TOKEN", "")
TWITTER_ACCESS_TOKEN_SECRET: str = os.getenv("TWITTER_ACCESS_TOKEN_SECRET", "")
TWSCRAPE_ACCOUNTS_FILE: str = os.getenv("TWSCRAPE_ACCOUNTS_FILE", str(BASE_DIR / "twscrape_accounts.txt"))
TWSCRAPE_PROXY: str = os.getenv("TWSCRAPE_PROXY", "")  # ej: http://user:pass@proxy:port

# YouTube Data API v3
YOUTUBE_API_KEY: str = os.getenv("YOUTUBE_API_KEY", "")
YOUTUBE_CHANNEL_ID: str = os.getenv("YOUTUBE_CHANNEL_ID", "")
YOUTUBE_MONITOR_CHANNELS: list[str] = [
    ch.strip() for ch in os.getenv("YOUTUBE_MONITOR_CHANNELS", "").split(",") if ch.strip()
]
GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET: str = os.getenv("GOOGLE_CLIENT_SECRET", "")
YOUTUBE_REFRESH_TOKEN: str = os.getenv("YOUTUBE_REFRESH_TOKEN", "")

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
        "CentroDemocraticoOficial,PalomaValenciaL,MatadorCartoons,GustavoBolivar.B,FranciaMarquezMina"
    ).split(",") if p.strip()
]
META_MONITOR_IG_ACCOUNTS: list[str] = [
    a.strip() for a in os.getenv(
        "META_MONITOR_IG_ACCOUNTS",
        "centrodemocratico,paborvalencia,mataborista,gustavobolivar,franciamarquezm"
    ).split(",") if a.strip()
]

# Fiscal Control - datos.gov.co (Socrata API) / SECOP II
FISCAL_DATA_DIR = BASE_DIR / "fiscal_data"
DATOS_GOV_APP_TOKEN: str = os.getenv("DATOS_GOV_APP_TOKEN", "")
SECOP2_CONTRACTS_DATASET: str = os.getenv("SECOP2_CONTRACTS_DATASET", "jbjy-vk9h")
SECOP2_PROCESSES_DATASET: str = os.getenv("SECOP2_PROCESSES_DATASET", "p6dx-8zbt")
SECOP1_CONTRACTS_DATASET: str = os.getenv("SECOP1_CONTRACTS_DATASET", "f789-7hwg")
PACO_DATASET: str = os.getenv("PACO_DATASET", "3e3q-9hva")
FISCAL_MONITOR_INTERVAL: int = int(os.getenv("FISCAL_MONITOR_INTERVAL", "1800"))
FISCAL_ALERT_WHATSAPP_PHONE: str = os.getenv("FISCAL_ALERT_WHATSAPP_PHONE", "")

# Legal Monitor
LEGAL_DATA_DIR = BASE_DIR / "legal_data"
LEGAL_SCAN_INTERVAL: int = int(os.getenv("LEGAL_SCAN_INTERVAL", "1800"))
LEGAL_KEYWORDS: list[str] = os.getenv(
    "LEGAL_KEYWORDS", "Paloma Valencia,reforma electoral,garantias electorales,CNE"
).split(",")

# War Room
WAR_ROOM_PHONE: str = os.getenv("WAR_ROOM_PHONE", "")


# FreshRSS (agregador RSS self-hosted)
FRESHRSS_URL: str = os.getenv("FRESHRSS_URL", "")
FRESHRSS_USER: str = os.getenv("FRESHRSS_USER", "admin")
FRESHRSS_API_PASSWORD: str = os.getenv("FRESHRSS_API_PASSWORD", "")

# Firecrawl (web scraping avanzado, self-hosted)
FIRECRAWL_URL: str = os.getenv("FIRECRAWL_URL", "http://localhost:3002/v1")

# MongoDB
MONGODB_URI: str = os.getenv("MONGODB_URI", "")
MONGODB_DB_NAME: str = os.getenv("MONGODB_DB_NAME", "paloma_os")

# Reports & Briefs
REPORTS_DIR = BASE_DIR / "reports"
ELECTION_DATE: str = os.getenv("ELECTION_DATE", "2026-05-31")

# Email (Resend)
RESEND_API_KEY: str = os.getenv("RESEND_API_KEY", "")
RESEND_FROM_EMAIL: str = os.getenv("RESEND_FROM_EMAIL", "")

# MCP Servers
MCP_SERVERS_DIR = BASE_DIR / "mcp_servers"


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

    log.info(f"Configuracion validada. API keys activas: {sum(1 for v in optional.values() if v)}/{len(optional)}")


def get_llm_client() -> AsyncOpenAI:
    """Crea un cliente AsyncOpenAI configurado para DeepSeek."""
    return AsyncOpenAI(
        api_key=OPENAI_API_KEY,
        base_url=OPENAI_API_BASE,
    )
