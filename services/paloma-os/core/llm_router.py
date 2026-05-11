"""
PalomaOS - Router Multi-LLM.

ESTADO 2026-05-09: Single-provider DeepSeek V4 Flash en producción.
ANTHROPIC_API_KEY y GOOGLE_AI_KEY no están seteadas → todas las llamadas
caen al fallback de DeepSeek (ver get_provider_for_agent línea ~58).

Las funciones siguen importándose desde features/youtube_interviews.py y
features/salud/wearables/rules_engine.py. Conservamos la firma para no
romper esos call sites; el routing es efectivamente un no-op.

Si en el futuro se reactiva Claude/Gemini, basta con setear las env vars.
"""
from openai import AsyncOpenAI
from config import (
    OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME,
    ANTHROPIC_API_KEY, GOOGLE_AI_KEY,
)

# Agentes que requieren modelo de alta calidad (analisis politico sensible)
# DeepSeek puede censurar contenido politico por ser modelo chino
CRITICAL_AGENTS = {
    "crisis_predictor",
    "social_media_crisis",
    "incident_response_commander",
    "legal_compliance_checker",
    "legal_agent",
    "reality_checker",
    "cerebro_central",
    "political_profiler",
    "behavioral_nudge_engine",
    "youtube_interview_analyst",
    "salud_ai_alerts",
}

# Agentes que pueden usar modelo rapido/barato
FAST_AGENTS = {
    "calendar_manager",
    "platform_guide",
    "search_query_analyst",
}

# Configuracion de providers
PROVIDERS = {
    "deepseek": {
        "api_key_var": OPENAI_API_KEY,
        "base_url": OPENAI_API_BASE,
        "model": MODEL_NAME,
    },
    "anthropic": {
        "api_key_var": ANTHROPIC_API_KEY,
        "base_url": "https://api.anthropic.com/v1",
        "model": "claude-sonnet-4-20250514",
    },
    "google": {
        "api_key_var": GOOGLE_AI_KEY,
        "base_url": "https://generativelanguage.googleapis.com/v1beta/openai/",
        "model": "gemini-2.5-flash",
    },
}


def get_provider_for_agent(agent_id: str) -> str:
    """Determina el provider optimo para un agente."""
    if agent_id in CRITICAL_AGENTS and ANTHROPIC_API_KEY:
        return "anthropic"
    if agent_id in FAST_AGENTS and GOOGLE_AI_KEY:
        return "google"
    return "deepseek"


def get_model_for_agent(agent_id: str) -> str:
    """Retorna el nombre del modelo a usar para un agente."""
    provider = get_provider_for_agent(agent_id)
    return PROVIDERS[provider]["model"]


def get_client_for_agent(agent_id: str) -> tuple[AsyncOpenAI, str]:
    """Retorna (client, model_name) para un agente."""
    provider = get_provider_for_agent(agent_id)
    config = PROVIDERS[provider]

    client = AsyncOpenAI(
        api_key=config["api_key_var"],
        base_url=config["base_url"],
    )
    return client, config["model"]


def get_available_providers() -> dict[str, bool]:
    """Retorna que providers estan configurados."""
    return {
        "deepseek": bool(OPENAI_API_KEY),
        "anthropic": bool(ANTHROPIC_API_KEY),
        "google": bool(GOOGLE_AI_KEY),
    }
