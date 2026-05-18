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


# ---------------------------------------------------------------------------
# Plan v1.1 — Fase 0: agentes juridicos especializados con DeepSeek V4 Pro
# ---------------------------------------------------------------------------
# Estos agentes activan razonamiento profundo (thinking enabled) y usan el
# modelo Pro en lugar de Flash. La activacion final puede ser overridada por
# el campo `preferred_model` y `thinking_mode` del YAML del agente.

LEGAL_AGENTS: set[str] = {
    "legal_dispatcher",
    "legal_constitucional",
    "legal_electoral",
    "legal_contratacion_estatal",
    "legal_disciplinario",
    "legal_penal",
    "legal_administrativo",
    "legal_fiscal_control",
    "legal_jep_transicional",
    "legal_dd_humanos",
    "legal_tributario",
    "legal_laboral",
    "legal_ambiental",
    "legal_indigena_etnico",
    "legal_internacional",
    "legal_familia",
    "legal_civil",
    "legal_comercial_societario",
    "legal_competencia_consumidor",
    "legal_financiero_seguros",
    "legal_propiedad_intelectual",
    "legal_agrario_tierras",
    "legal_urbanistico",
    "legal_militar_policia",
    "legal_notarial_registral",
}

# Modelos validos a este momento (mayo 2026). Mantener sincronizado con
# api-docs.deepseek.com/quick_start/pricing.
DEEPSEEK_V4_FLASH = "deepseek-v4-flash"
DEEPSEEK_V4_PRO = "deepseek-v4-pro"
DEEPSEEK_VALID_MODELS = {DEEPSEEK_V4_FLASH, DEEPSEEK_V4_PRO}


def get_legal_completion_kwargs(
    agent_id: str,
    preferred_model: str = "",
    thinking_mode: str = "",
    reasoning_effort: str = "",
    base_kwargs: dict | None = None,
) -> dict:
    """Construye kwargs para chat.completions.create cuando el agente es legal.

    - Si `preferred_model` esta seteado en el YAML, gana sobre el default.
    - Si el agente esta en LEGAL_AGENTS y no hay preferred_model, default a V4 Pro.
    - `thinking_mode`:
        ""           -> no override (deja config existente del wrapper _call_llm)
        "auto"       -> enabled (Pro maneja internamente cuando "pensar")
        "enabled"    -> fuerza thinking on
        "disabled"   -> fuerza thinking off
    - `reasoning_effort`: low / medium / high (DeepSeek V4 Pro)

    Retorna un dict con `model` y/o `extra_body` listos para mergear.
    """
    kw: dict = dict(base_kwargs or {})

    # 1. Resolver modelo
    if preferred_model and preferred_model in DEEPSEEK_VALID_MODELS:
        kw["model"] = preferred_model
    elif agent_id in LEGAL_AGENTS:
        kw["model"] = DEEPSEEK_V4_PRO

    # 2. Resolver thinking y reasoning_effort
    extra_body = dict(kw.get("extra_body") or {})
    if thinking_mode == "enabled" or (thinking_mode == "auto" and agent_id in LEGAL_AGENTS):
        extra_body["thinking"] = {"type": "enabled"}
    elif thinking_mode == "disabled":
        extra_body["thinking"] = {"type": "disabled"}
    # else: no tocamos thinking — _call_llm wrapper decide

    if reasoning_effort in {"low", "medium", "high"}:
        extra_body["reasoning_effort"] = reasoning_effort
    elif agent_id in LEGAL_AGENTS and "reasoning_effort" not in extra_body:
        extra_body["reasoning_effort"] = "medium"

    if extra_body:
        kw["extra_body"] = extra_body
    return kw
