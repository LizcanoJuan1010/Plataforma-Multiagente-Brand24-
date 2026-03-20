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


def get_llm_client() -> AsyncOpenAI:
    """Crea un cliente AsyncOpenAI configurado para DeepSeek."""
    return AsyncOpenAI(
        api_key=OPENAI_API_KEY,
        base_url=OPENAI_API_BASE,
    )
