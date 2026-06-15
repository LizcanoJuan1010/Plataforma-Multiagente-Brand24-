"""
PalomaOS - Orquestador de Agentes.
Carga definiciones de agentes desde YAML, construye prompts con KB + memoria,
enruta tool calls y gestiona el flujo de conversacion.
Multi-round tool calling con timeouts y manejo robusto de errores.
"""
import asyncio
import json
import yaml
from dataclasses import dataclass, field
from pathlib import Path
from typing import AsyncGenerator

from openai import AsyncOpenAI
from openai.types.chat import ChatCompletionMessageParam

from config import AGENTS_DIR, DOCS_DIR, MODEL_NAME, get_llm_client
from core.tools import get_tools_schema, call_tool
from core.memory import get_memory_context
from core.llm_router import get_legal_completion_kwargs, LEGAL_AGENTS
from logger import get_logger

logger = get_logger("agents")

# Configuracion del orquestador
MAX_TOOL_ROUNDS = 5        # Maximo de rondas de tool calling por peticion (subido de 3 para investigacion profunda)
TOOL_CALL_TIMEOUT = 30     # Timeout por tool call individual (segundos)
LLM_CALL_TIMEOUT = 180     # Timeout por llamada al LLM (segundos, subido de 120 para respuestas largas)
TOOL_TEMPERATURE = 0.3     # Baja temperatura para tool calling (precision)
RESPONSE_TEMPERATURE = 0.7 # Temperatura default para respuestas (override por agente)

# Tope de tokens de salida del LLM. DeepSeek V4 Flash soporta hasta 8192
# tokens de output. Valor anterior (4096) cortaba respuestas largas — un
# plan de campaña por día, un brief ejecutivo o un análisis profundo
# rápidamente excede 4K tokens. Subido a 8192 para evitar cortes.
# Override por agente desde el YAML: campo `max_response_tokens`.
DEFAULT_MAX_RESPONSE_TOKENS = 8192

# ── Generación de documentos: red de seguridad del "botón de descarga" ──
# El modelo a veces narra el documento como texto (ej. "[DOCUMENTO GENERADO] …
# listo para descargar") SIN llamar la herramienta, así que el usuario no
# recibe ningún archivo. Detectamos esa afirmación y forzamos una llamada real.
_DOC_TOOL_NAMES = {"generar_documento", "generar_tutela"}

# Frases con las que el modelo "afirma" haber producido un documento descargable.
_DOC_CLAIM_PHRASES = (
    "[documento generado]", "documento generado", "documento listo",
    "listo para descargar", "lista para descargar", "puedes descargar",
    "para descargarlo", "boton de descarga", "botón de descarga",
    "documento descargable", "aqui esta tu documento", "aquí está tu documento",
    "aqui tienes el documento", "aquí tienes el documento",
    "he generado el documento", "generé el documento", "genere el documento",
    "tu documento word", "el archivo word", "descarga el word",
    "documento adjunto", "adjunto el documento",
)


def _claims_generated_document(text: str) -> bool:
    """True si el texto final del modelo afirma haber generado/adjuntado un
    documento descargable. Conservador: solo dispara la red de seguridad cuando
    el modelo cree que terminó (no cuando pide más datos)."""
    if not text:
        return False
    t = text.lower()
    return any(p in t for p in _DOC_CLAIM_PHRASES)


# Petición EXPLÍCITA de un archivo descargable (no basta "informe"/"documento" a
# secas, demasiado ambiguo: el usuario podría querer solo la respuesta en chat).
_DOWNLOAD_INTENT_PHRASES = (
    "descargable", "para descargar", "para descargarlo", "que pueda descargar",
    "descárgalo", "descargalo", "en word", "en .docx", "en docx",
    "documento word", "archivo word", "un word", "el word", "formato word",
    "documento descargable", "bájame", "bajame", "genera el documento",
    "generame el documento", "genérame el documento", "genera el word",
    "generame el word", "genérame el word", "dame el word", "quiero el word",
)


def _explicit_download_request(text: str) -> bool:
    """True si el usuario pidió EXPLÍCITAMENTE un archivo Word descargable."""
    if not text:
        return False
    return any(p in text.lower() for p in _DOWNLOAD_INTENT_PHRASES)


# Señales de que el agente está PIDIENDO datos (no entregando): no debemos forzar
# una generación prematura en ese caso (importante para el flujo de tutela).
_CLARIFY_PHRASES = (
    "necesito que me confirmes", "necesito que me digas", "respóndeme",
    "respondeme", "podrías indicarme", "antes de generar", "antes de redactar",
    "necesito algunos datos", "necesito la siguiente", "me confirmas",
    "para poder generar", "qué información", "que informacion necesito",
    "necesito saber", "cuéntame", "información que necesito",
    "datos obligatorios", "respóndeme punto por punto",
)


def _looks_like_clarifying_question(text: str) -> bool:
    """True si la respuesta final parece estar pidiendo más datos al usuario."""
    if not text:
        return False
    t = text.strip()
    if t.endswith("?"):
        return True
    low = t.lower()
    return any(p in low for p in _CLARIFY_PHRASES)


def _close_bracket_stack(head: str) -> str:
    """Devuelve los cierres (] / }) necesarios para balancear `head`, ignorando
    brackets dentro de strings JSON."""
    stack: list = []
    in_str = False
    esc = False
    for ch in head:
        if esc:
            esc = False
            continue
        if ch == "\\" and in_str:
            esc = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if in_str:
            continue
        if ch in "[{":
            stack.append(ch)
        elif ch in "]}":
            if stack:
                stack.pop()
    return "".join("]" if b == "[" else "}" for b in reversed(stack))


def _loads_lenient(s: str):
    """json.loads tolerante a los tool-call args malformados de deepseek-v4.

    El modelo cierra mal los arrays anidados de tablas grandes (ej. emite
    `…"Derecha"]}]}` donde faltaba `]` para cerrar `filas`). En vez de tirar TODO
    el documento, truncamos en el punto del error y re-cerramos el stack de
    brackets — recupera el contenido válido previo (incluidas todas las filas).
    Verificado: recupera 12/12 filas en outputs reales malformados."""
    if not s:
        return {}
    try:
        return json.loads(s)
    except json.JSONDecodeError as e:
        pos = e.pos
    except TypeError:
        return None
    for cut in (pos, len(s)):
        head = s[:cut].rstrip()
        if head.endswith(","):
            head = head[:-1]
        try:
            return json.loads(head + _close_bracket_stack(head))
        except Exception:
            continue
    return None


@dataclass
class AgentDefinition:
    """Representa un agente cargado desde YAML."""
    id: str
    name: str
    emoji: str
    division: str
    division_name: str
    description: str
    color: str
    tools: list[str]
    system_prompt: str
    quick_actions: list[dict] = field(default_factory=list)
    # --- Campos de calidad (cargados desde YAML) ---
    temperature: float = RESPONSE_TEMPERATURE   # Temperatura de respuesta por agente
    agent_type: str = "general"                 # analytical | creative | critical | operational
    knowledge_files: list[str] = field(default_factory=list)  # KB selectiva por agente
    restrictions: str = ""                      # Limites explicitos
    output_format: str = ""                     # Formato de salida esperado
    quality_criteria: str = ""                  # Criterios de calidad
    uncertainty_handling: str = ""              # Que hacer cuando no sabe
    search_instructions: str = ""              # Como usar herramientas de busqueda
    requires_quality_gate: bool = True          # Pasar por verificacion de calidad
    # Tope de tokens de salida. Default global = 8192 (DEFAULT_MAX_RESPONSE_TOKENS).
    # Para agentes que generan briefings/planes largos puede subirse vía YAML.
    max_response_tokens: int = 0   # 0 = usar default global; >0 = override
    # --- Plan v1.1 — Fase 0: agentes legales con V4 Pro + thinking ---
    preferred_model: str = ""       # "" = default global MODEL_NAME; ej. "deepseek-v4-pro"
    thinking_mode: str = ""         # "" | "auto" | "enabled" | "disabled"
    reasoning_effort: str = ""      # "" | "low" | "medium" | "high"
    rag_categories: list[str] = field(default_factory=list)  # categorias default para kb_search
    # Si True, el agente NO hereda la KB global de campaña ("CONTEXTO DE LA
    # CANDIDATA"). Necesario para agentes no-políticos (salud, astrología) que
    # antes recibían el FAQ ciudadano y respondían como la candidata.
    disable_default_kb: bool = False
    # Etiqueta del bloque KB inyectado. Default = framing de candidata (legacy).
    # Agentes meta (platform_guide) usan una etiqueta neutra para no inducir
    # al LLM a interpretar TODA pregunta como si fuera sobre la candidata
    # (ej: "¿cuántos agentes legales hay?" → no es personal jurídico de
    # campaña, son agentes de IA cargados en la plataforma).
    kb_label: str = "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia)"


DIVISIONS: dict[str, dict] = {
    "producto_estrategia": {
        "name": "Producto y Estrategia",
        "color": "#3B82F6",
        "order": 1,
    },
    "contexto_relaciones": {
        "name": "Contexto y Relaciones P\u00fablicas",
        "color": "#10B981",
        "order": 2,
    },
    "paid_media": {
        "name": "Paid Media",
        "color": "#F59E0B",
        "order": 3,
    },
    "soporte_war_room": {
        "name": "Soporte y War Room",
        "color": "#8B5CF6",
        "order": 4,
    },
    "crisis_testing": {
        "name": "Manejo de Crisis y Testing",
        "color": "#EF4444",
        "order": 5,
    },
    "juridico_legal": {
        "name": "Juridico y Legal",
        "color": "#7C3AED",
        "order": 6,
    },
}


# Pre-computed division order (avoids sorting on every call)
_DIVISION_ORDER = sorted(DIVISIONS.keys(), key=lambda d: DIVISIONS[d]["order"])

# Knowledge base: se carga una sola vez al inicio
_knowledge_base: str = ""


def _load_knowledge_base() -> str:
    """Carga la base de conocimiento sobre Paloma Valencia desde docs/knowledge_base/."""
    global _knowledge_base
    if _knowledge_base:
        return _knowledge_base
    kb_dir = DOCS_DIR / "knowledge_base"
    if not kb_dir.exists():
        return ""
    parts = []
    for f in sorted(kb_dir.glob("*.txt")):
        parts.append(f.read_text(encoding="utf-8", errors="replace"))
    _knowledge_base = "\n\n".join(parts)
    if _knowledge_base:
        logger.info(f"[KB] Base de conocimiento cargada ({len(_knowledge_base)} chars)")
    return _knowledge_base


CLASSIFICATION_TEMPERATURE = 0.1  # Muy baja para clasificacion precisa
CLASSIFICATION_MAX_TOKENS = 800   # JSON array con plan de agentes (300 truncaba JSON con plans multi-agente)
DEFAULT_FALLBACK_AGENT = "cerebro_central"


class AgentOrchestrator:
    """
    Orquestador central: carga agentes, construye prompts con KB + memoria,
    llama al LLM, maneja tool-call loops y streaming.
    """

    def __init__(self, fallback_agent: str | None = None) -> None:
        self._agents: dict[str, AgentDefinition] = {}
        # NOTA: el AsyncOpenAI ya NO se cachea aquí. get_llm_client() resuelve
        # el cliente por id(event_loop) en cada call (ver config.py). Esto
        # evita 'TCPTransport closed' cuando workers heavy invocan run_agent
        # desde sus propios loops.
        self._kb: str = ""
        self._classification_prompt: str = ""
        self._fallback_agent: str = fallback_agent or DEFAULT_FALLBACK_AGENT
        # NOTA: los filtros por request (kb_filter, roles_context, rag_categories) se
        # pasan como argumentos a run_orchestrator_stream → run_agent_stream →
        # _build_messages → _build_system_prompt. NO usar atributos `self._active_*`
        # porque rompen con jobs concurrentes (el singleton se comparte entre requests).

    def load_agents(self, agents_dir: "Path | None" = None) -> None:
        """Carga todos los archivos YAML de agentes y la KB."""
        self._kb = _load_knowledge_base()
        target_dir = agents_dir or AGENTS_DIR
        # Plan v1.1 — Fase 0: rglob para incluir subdirectorios como agents/legal/.
        # Mantiene compat con YAMLs flat en la raíz de agents/.
        for yaml_path in sorted(target_dir.rglob("*.yaml")):
            with open(yaml_path, "r", encoding="utf-8") as f:
                data = yaml.safe_load(f)
            agent = AgentDefinition(
                id=data["id"],
                name=data["name"],
                emoji=data.get("emoji", "\U0001f916"),
                division=data["division"],
                division_name=data.get("division_name", ""),
                description=data.get("description", ""),
                color=data.get("color", "#6B7280"),
                tools=data.get("tools", []),
                system_prompt=data.get("system_prompt", ""),
                quick_actions=data.get("quick_actions", []),
                # Campos de calidad
                temperature=data.get("temperature", RESPONSE_TEMPERATURE),
                agent_type=data.get("agent_type", "general"),
                knowledge_files=data.get("knowledge_files", []),
                restrictions=data.get("restrictions", ""),
                output_format=data.get("output_format", ""),
                quality_criteria=data.get("quality_criteria", ""),
                uncertainty_handling=data.get("uncertainty_handling", ""),
                search_instructions=data.get("search_instructions", ""),
                requires_quality_gate=data.get("requires_quality_gate", True),
                max_response_tokens=int(data.get("max_response_tokens", 0)),
                # Plan v1.1 — Fase 0
                preferred_model=str(data.get("preferred_model", "") or ""),
                thinking_mode=str(data.get("thinking_mode", "") or ""),
                reasoning_effort=str(data.get("reasoning_effort", "") or ""),
                rag_categories=list(data.get("rag_categories", []) or []),
                disable_default_kb=bool(data.get("disable_default_kb", False)),
                kb_label=str(
                    data.get("kb_label", "")
                    or "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia)"
                ),
            )
            self._agents[agent.id] = agent
            logger.info(f"[Agente] {agent.name} cargado ({len(agent.tools)} tools)")
        self._classification_prompt = self._build_classification_prompt()

    def get_agent(self, agent_id: str) -> AgentDefinition | None:
        return self._agents.get(agent_id)

    def get_all_agents(self) -> list[AgentDefinition]:
        return list(self._agents.values())

    def get_agents_by_division(self) -> dict[str, list[AgentDefinition]]:
        """Agrupa agentes por division, respetando el orden de las divisiones."""
        grouped: dict[str, list[AgentDefinition]] = {}
        for agent in self._agents.values():
            grouped.setdefault(agent.division, []).append(agent)
        ordered = {}
        for div_id in _DIVISION_ORDER:
            if div_id in grouped:
                ordered[div_id] = grouped[div_id]
        return ordered

    def _build_classification_prompt(self, allowed_divisions: list[str] | None = None) -> str:
        """Construye el prompt de clasificacion multi-agente, opcionalmente filtrado por divisiones."""
        lines = []
        for agent in self._agents.values():
            # Filtrar por divisiones si se especificaron
            if allowed_divisions and agent.division not in allowed_divisions:
                continue
            # Mostrar TODAS las herramientas para que el clasificador sepa las capacidades completas
            tools_str = ", ".join(agent.tools) if agent.tools else "ninguna"
            lines.append(
                f"- {agent.id}: {agent.name} ({agent.agent_type}) — "
                f"{agent.description} [tools: {tools_str}]"
            )
        catalog = "\n".join(lines)
        return (
            "Eres un orquestador experto de IA multiagente. Tu trabajo es crear el PLAN OPTIMO "
            "de agentes para completar la tarea del usuario con la mayor calidad posible.\n\n"
            "REGLAS DE PLANIFICACION:\n"
            "1. Analiza la tarea y determina que CAPACIDADES se necesitan (investigar, crear, generar imagenes, analizar, etc.)\n"
            "2. Selecciona los agentes que tienen las HERRAMIENTAS CORRECTAS para esas capacidades\n"
            "3. Para tareas complejas: usa 2-3 agentes en SECUENCIA donde cada uno aporta su especialidad\n"
            "4. Orden: investigacion/analisis PRIMERO → creacion/generacion DESPUES\n"
            "5. Cada agente recibe el resultado del anterior como contexto para hacer su trabajo mejor\n"
            "6. La 'task' debe ser una instruccion CLARA y ACCIONABLE para ese agente especifico\n"
            "7. Maximo 3 agentes por plan\n"
            "8. NUNCA uses platform_guide para tareas creativas, de analisis o generacion\n"
            "9. Si la tarea requiere datos criticos (legal, fiscal), incluye un agente de verificacion\n\n"
            "CAPACIDADES ESPECIALES DE GENERACION:\n"
            "- generate_image: genera imagenes con IA (Flux/DALL-E) — SOLO video_director y content_writer la tienen\n"
            "- generate_video_scenes: genera storyboard con imagenes por escena — SOLO video_director la tiene\n"
            "- Si el usuario pide GENERAR/CREAR/HACER una imagen, caricatura, video, thumbnail, meme, etc. "
            "→ OBLIGATORIO usar video_director (o content_writer si es para post)\n\n"
            "CUANDO USAR content_writer (ESCRITOR POLITICO) — OBLIGATORIO:\n"
            "Si el usuario pide escribir/redactar/crear CUALQUIER pieza de contenido para redes o medios, "
            "content_writer DEBE estar en el plan. Palabras-gatillo: escribe, redacta, crea, hazme, genera, "
            "dame, propon un/una — seguido de: post, tuit/tweet, hilo, thread, publicacion, borrador, copy, "
            "caption, story, reel, guion, articulo, columna, carrusel, mensaje, comunicado, frase, hashtag.\n"
            "- Si la peticion es directa y no requiere investigacion adicional (ej: 'escribe un tuit sobre seguridad') "
            "→ plan = [content_writer] SOLO.\n"
            "- Si requiere datos frescos o trending (ej: 'hilo sobre lo que esta pasando hoy en...') "
            "→ plan = [trend_researcher, content_writer].\n"
            "- Si requiere verificacion legal/factual de cifras → [deep_researcher, content_writer].\n\n"
            "CUANDO ENCADENAR INVESTIGACION + REDACCION — OBLIGATORIO:\n"
            "Los agentes 'analytical' (trend_researcher, deep_researcher, social_media_radar, political_profiler) "
            "recolectan datos con herramientas, PERO NO son buenos redactando reportes finales narrativos. "
            "Si el usuario pide 'investiga/analiza/dame informacion/que esta pasando/cuales son las tendencias/ "
            "como esta X/reporte de X' y espera una RESPUESTA REDACTADA coherente (no solo datos crudos), "
            "DEBES encadenar con un agente redactor:\n"
            "- Tendencias / redes / opinion publica → [trend_researcher, analyst_reporter]\n"
            "- Investigacion profunda de un tema / candidato / hecho → [deep_researcher, analyst_reporter]\n"
            "- Si el usuario pide explicitamente 'brief / resumen ejecutivo / para la cupula' → usa executive_summary_generator en lugar de analyst_reporter\n"
            "- Monitoreo de redes + sintesis → [social_media_radar, analyst_reporter]\n"
            "- Analizar perfil de un candidato + reporte → [political_profiler, analyst_reporter]\n"
            "Si el usuario SOLO pide datos crudos (ej: 'dame los numeros de trends de hoy'), puedes usar el "
            "analytical solo. Pero si hay ambiguedad, encadena con analyst_reporter por defecto.\n\n"
            "ESTRATEGIAS DE ALTA CALIDAD:\n"
            "- Generar imagen/caricatura: political_profiler o deep_researcher → video_director (generate_image)\n"
            "- Crear video: trend_researcher → video_director (generate_video_scenes)\n"
            "- Crear contenido con imagen: deep_researcher → content_writer (generate_image)\n"
            "- Analizar candidato (reporte): political_profiler → analyst_reporter\n"
            "- Investigar tema con reporte final: deep_researcher → analyst_reporter\n"
            "- Tendencias con reporte: trend_researcher → analyst_reporter\n"
            "- Brief ejecutivo matutino: trend_researcher → executive_summary_generator\n"
            "- Verificacion factual: deep_researcher → reality_checker\n"
            "- Estrategia: social_media_radar → cerebro_central\n"
            "- Crisis: social_media_radar → crisis_predictor → incident_response_commander\n"
            "- Análisis fiscal+jurídico integrado (contrato SECOP + ley aplicable): "
            "[fiscal_control, legal_fiscal_control]. Úsalos en SECUENCIA siempre que "
            "la pregunta combine 'este contrato/proceso/NIT' con 'cumple/incumple/Ley/norma/Art.'. "
            "fiscal_control trae datos vivos SECOP+DIAN; legal_fiscal_control aplica el marco "
            "jurídico (Ley 80, 1150, 1474, 610, Decreto 1082). Existe la tool integrada "
            "`fiscal_legal_check(process_id)` que en una sola llamada combina ambos.\n"
            "- Validación NIT / Estado RUT / CUFE factura / Sanciones Procuraduría-Contraloría: "
            "fiscal_control SOLO (tiene tools `dian_validate_nit`, `dian_consult_cufe`, "
            "`dian_check_sanctions`, `dian_parse_ubl`).\n"
            "- Solo doctrina jurídica fiscal/tributaria/contratación (sin datos vivos): "
            "legal_fiscal_control o legal_tributario o legal_contratacion_estatal SOLO.\n"
            "- Escribir post/tuit/hilo/guion corto y directo: content_writer (SOLO)\n"
            "- Escribir contenido con datos frescos: trend_researcher → content_writer\n"
            "- Planear video completo: trend_researcher → video_director\n"
            "- Preguntas sobre la plataforma: platform_guide (SOLO para esto)\n\n"
            f"AGENTES DISPONIBLES:\n{catalog}\n\n"
            "Responde UNICAMENTE con un JSON array valido, sin texto adicional:\n"
            '[{"agent_id": "<id>", "task": "<instruccion especifica para este agente>"}]'
        )

    async def classify_intent(
        self, user_message: str, history: list[dict] | None = None,
        allowed_divisions: list[str] | None = None,
    ) -> list[dict]:
        """Clasifica el intent y retorna un plan de agentes [{agent_id, task}]."""
        # Usar prompt filtrado si hay divisiones especificas
        if allowed_divisions:
            prompt = self._build_classification_prompt(allowed_divisions)
        else:
            prompt = self._classification_prompt
        messages = [
            {"role": "system", "content": prompt},
        ]
        # §2.2 — Si hay un mensaje de [RESUMEN DE SESIÓN PREVIA] inyectado por
        # compact_history (siempre va al inicio con role=system), preservarlo
        # aunque el slicing de últimos 3 lo deje fuera. Sin esto, el classifier
        # de un chat largo perdería el hilo de turnos viejos en cada mensaje.
        h = history or []
        if h and h[0].get("role") == "system" and "[RESUMEN DE SESIÓN PREVIA]" in (h[0].get("content") or ""):
            messages.append(h[0])
            h = h[1:]
        for msg in h[-3:]:
            messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": user_message})

        try:
            response = await self._call_llm(
                messages,
                temperature=CLASSIFICATION_TEMPERATURE,
                max_tokens=CLASSIFICATION_MAX_TOKENS,
                stream=False,
                timeout=60,
            )
            raw = response.choices[0].message.content or ""
            raw = raw.strip()
            if raw.startswith("```"):
                raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
            plan = json.loads(raw)

            if not isinstance(plan, list) or not plan:
                logger.warning("[Orchestrator] Plan vacio o invalido, usando fallback")
                return [{"agent_id": self._fallback_agent, "task": user_message}]

            validated = []
            for step in plan[:3]:
                aid = step.get("agent_id", self._fallback_agent)
                if aid not in self._agents:
                    logger.warning(f"[Orchestrator] Agent '{aid}' desconocido, saltando")
                    continue
                validated.append({"agent_id": aid, "task": step.get("task", user_message)})

            if not validated:
                return [{"agent_id": self._fallback_agent, "task": user_message}]

            logger.info(f"[Orchestrator] Plan: {[s['agent_id'] for s in validated]}")
            return validated
        except Exception as e:
            logger.error(f"[Orchestrator] Error clasificando: {e}", exc_info=True)
            return [{"agent_id": self._fallback_agent, "task": user_message}]

    async def run_orchestrator_stream(
        self,
        user_message: str,
        history: list[dict] | None = None,
        file_context: list[dict] | None = None,
        agent_divisions: list[str] | None = None,
        kb_filter: list[str] | None = None,
        roles_context: list[str] | None = None,
        rag_categories: list[str] | None = None,
        generation_caps: list[str] | None = None,
        thinking: bool = False,
        user_id: str | None = None,
    ) -> AsyncGenerator[dict, None]:
        """
        Chat unificado con pipeline multi-agente.
        Clasifica el intent, crea un plan de 1-3 agentes,
        y los ejecuta en secuencia pasando contexto acumulado.
        Soporta archivos adjuntos via file_context.
        Soporta filtros de divisiones, KB, roles y categorias RAG.
        """
        yield {"event": "thinking", "data": json.dumps({"message": "Analizando tu mensaje...", "type": "classifying"})}
        await asyncio.sleep(0)  # Flush SSE inmediato

        # §2.1+§2.2 — Compactación rolling de sesión. Cuando history supera
        # 10 turnos, resumimos los más viejos en bullets para que el classifier
        # (que solo veía los últimos 3 raw) y los agentes mantengan el hilo
        # completo de la sesión sin gastar tokens linealmente.
        from core.session_summary import compact_history, inject_summary_message
        session_summary_text, history = await compact_history(history or [])
        if session_summary_text:
            history = inject_summary_message(session_summary_text, history)
            yield {
                "event": "thinking",
                "data": json.dumps({
                    "message": "Compactando contexto de sesión larga…",
                    "type": "compacting",
                }),
            }
            await asyncio.sleep(0)

        # Construir mensaje enriquecido con archivos adjuntos
        file_preamble = ""
        if file_context:
            from core.file_storage import format_file_context_for_prompt
            file_preamble = format_file_context_for_prompt(file_context)

        # Para clasificacion, usar version corta (solo nombres de archivos)
        classification_message = user_message
        if file_context:
            file_names = ", ".join(f.get("original_name", "archivo") for f in file_context)
            classification_message = f"[Archivos adjuntos: {file_names}] {user_message}"

        # Inyectar contexto de roles profesionales en el mensaje de clasificacion
        if roles_context:
            roles_str = "\n".join(roles_context)
            classification_message = (
                f"[PERFILES PROFESIONALES ACTIVOS - el usuario ha seleccionado estos roles. "
                f"Prioriza agentes que mejor cumplan estos perfiles:\n{roles_str}]\n\n{classification_message}"
            )

        # Inyectar categorias RAG si el usuario filtro
        if rag_categories:
            cats_str = ", ".join(rag_categories)
            classification_message = (
                f"[CATEGORIAS RAG ACTIVAS: {cats_str} — si el agente tiene herramienta rag_search, "
                f"debe filtrar por estas categorias]\n\n{classification_message}"
            )

        # Inyectar capacidades de generacion
        if generation_caps:
            caps_str = ", ".join(generation_caps)
            classification_message = (
                f"[CAPACIDADES DE GENERACION ACTIVAS: {caps_str} — el usuario tiene habilitada "
                f"la generacion de contenido visual. Si la tarea involucra crear imagenes o videos, "
                f"PRIORIZA agentes con herramientas generate_image o generate_video_scenes "
                f"(como video_director o content_writer).]\n\n{classification_message}"
            )

        plan = await self.classify_intent(classification_message, history, agent_divisions)
        total_steps = len(plan)

        # Emitir plan completo
        plan_data = []
        for step in plan:
            agent = self.get_agent(step["agent_id"])
            if agent:
                plan_data.append({
                    "agent_id": agent.id,
                    "agent_name": agent.name,
                    "agent_color": agent.color,
                    "agent_emoji": agent.emoji,
                    "task": step["task"],
                })
        yield {"event": "plan", "data": json.dumps(plan_data)}
        await asyncio.sleep(0)  # Flush plan al frontend

        accumulated_context = ""
        # §2.3 — Cap subido a 64k chars (DeepSeek V4 soporta 128k context). Cuando
        # se cruza, compactamos en vez de truncar bruto: una llamada LLM corta
        # resume las secciones viejas en bullets para no perder la pregunta original
        # ni hallazgos clave de agentes anteriores.
        _MAX_CONTEXT_CHARS = 64000
        # Target post-compactación: ~50% del cap para que vuelva a haber espacio.
        _COMPACT_TARGET_CHARS = 32000

        for i, step in enumerate(plan):
            agent = self.get_agent(step["agent_id"])
            if not agent:
                continue
            is_last = (i == total_steps - 1)

            yield {"event": "agent_activated", "data": json.dumps({
                "agent_id": agent.id,
                "agent_name": agent.name,
                "agent_color": agent.color,
                "agent_emoji": agent.emoji,
                "task": step["task"],
                "step": i + 1,
                "total_steps": total_steps,
            })}
            await asyncio.sleep(0)  # Flush agent_activated inmediato

            # Construir mensaje con contexto acumulado + archivos adjuntos
            parts = []
            if file_preamble:
                parts.append(file_preamble)
            if accumulated_context:
                # §2.3 — Si el contexto excede el cap, compactar las secciones
                # viejas con un LLM call corto (en vez de truncar bruto que
                # podría tirar la pregunta original o hallazgos clave).
                if len(accumulated_context) > _MAX_CONTEXT_CHARS:
                    try:
                        accumulated_context = await self._compact_accumulated_context(
                            accumulated_context, target_chars=_COMPACT_TARGET_CHARS,
                        )
                    except Exception as e:
                        logger.warning(f"[Orchestrator] Compactación de contexto falló, truncando: {e}")
                        accumulated_context = (
                            "[NOTA: Contexto parcial — agentes anteriores resumidos por overflow.]\n"
                            + accumulated_context[-_COMPACT_TARGET_CHARS:]
                        )
                parts.append(f"CONTEXTO DE AGENTES ANTERIORES:\n{accumulated_context}")
            parts.append(f"MENSAJE ORIGINAL DEL USUARIO: {user_message}")
            if total_steps > 1 or accumulated_context:
                parts.append(f"TU TAREA ESPECIFICA: {step['task']}")
            task_message = "\n\n".join(parts)

            # §3.3 — Más rondas para chats que prometen más profundidad:
            # thinking activo o plan multi-agente. Cap a 7 (vs default 5).
            adaptive_rounds: int | None = None
            if thinking or total_steps >= 2:
                adaptive_rounds = 7

            # Ejecutar agente y colectar respuesta
            agent_response = ""
            async for evt in self.run_agent_stream(
                agent.id, task_message, history,
                kb_filter=kb_filter,
                roles_context=roles_context,
                thinking=thinking,
                max_tool_rounds=adaptive_rounds,
                user_id=user_id,
            ):
                if evt["event"] == "token":
                    agent_response += evt["data"]
                yield evt

            # Quality Gate desactivado: agrega 15-45s de latencia bloqueante
            # que impide el streaming progresivo (la respuesta llega de golpe).
            # TODO: reimplementar como post-procesamiento no-bloqueante si se necesita.
            # if is_last and agent.requires_quality_gate and agent_response:
            #     yield {"event": "thinking", "data": json.dumps({"message": "Verificando calidad...", "type": "quality_check"})}
            #     passed, improved = await self._quality_gate(agent, user_message, agent_response)
            #     if not passed and improved != agent_response:
            #         yield {"event": "quality_refined", "data": improved}
            #         agent_response = improved

            # Handoff estructurado para agentes intermedios
            if not is_last and total_steps > 1:
                yield {"event": "thinking", "data": json.dumps({"message": "Preparando contexto para siguiente agente...", "type": "handoff"})}
                await asyncio.sleep(0)  # Flush thinking antes de handoff LLM call
                handoff = await self._generate_handoff(agent, agent_response)
                accumulated_context += f"\n\n## [{agent.name}] — Hallazgos:\n{handoff}"
            else:
                accumulated_context += f"\n\n## [{agent.name}]:\n{agent_response}"

            if not is_last:
                yield {"event": "agent_completed", "data": json.dumps({
                    "agent_id": agent.id,
                    "agent_name": agent.name,
                })}

    async def _build_system_prompt(
        self,
        agent: AgentDefinition,
        kb_filter: list[str] | None = None,
        roles_context: list[str] | None = None,
        user_query: str | None = None,
        user_id: str | None = None,
    ) -> str:
        """
        Construye el system prompt completo:
        KB selectiva + prompt del agente + bloques de calidad + memorias.

        AISLAMIENTO POR USUARIO (fix 2026-05): cuando viene `user_id`, todas
        las memorias inyectadas son SOLO de la partición de ese usuario. Antes
        del fix, las memorias eran globales por agente y se mezclaba contexto
        entre usuarios. CRÍTICO para privacidad.

        Si `user_query` viene, además inyecta memorias HISTÓRICAS cross-agent
        relevantes a la query — SIEMPRE dentro de la partición del user.
        """
        parts = []

        # 1. Knowledge base SELECTIVA (solo archivos relevantes para este agente)
        # Aplicar filtro de KB del usuario si existe (pasado por request, no state global)
        # disable_default_kb: agentes no-políticos (salud, astrología) saltan
        # tanto los knowledge_files declarados como el fallback global, para no
        # heredar "CONTEXTO DE LA CANDIDATA" y responder fuera de su dominio.
        if agent.disable_default_kb:
            pass
        elif agent.knowledge_files:
            kb_parts = []
            kb_dir = DOCS_DIR / "knowledge_base"
            for fname in agent.knowledge_files:
                # Si hay filtro de KB activo, solo cargar archivos permitidos
                if kb_filter and fname not in kb_filter:
                    continue
                fpath = kb_dir / fname
                if fpath.exists():
                    kb_parts.append(fpath.read_text(encoding="utf-8", errors="replace"))
            if kb_parts:
                parts.append(
                    f"{agent.kb_label}:\n"
                    + "\n\n".join(kb_parts)
                )
        elif self._kb:
            # Fallback: cargar toda la KB si no hay archivos especificos definidos
            if kb_filter:
                # Cargar solo los archivos permitidos por el filtro
                kb_parts = []
                kb_dir = DOCS_DIR / "knowledge_base"
                for fname in kb_filter:
                    fpath = kb_dir / fname
                    if fpath.exists():
                        kb_parts.append(fpath.read_text(encoding="utf-8", errors="replace"))
                if kb_parts:
                    parts.append(
                        f"{agent.kb_label}:\n"
                        + "\n\n".join(kb_parts)
                    )
            else:
                parts.append(
                    f"{agent.kb_label}:\n"
                    + self._kb
                )

        # 2. Fecha y hora actual
        from datetime import datetime
        now = datetime.now()
        days_es = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
        months_es = ["", "enero", "febrero", "marzo", "abril", "mayo", "junio",
                     "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
        day_name = days_es[now.weekday()]
        parts.append(
            f"FECHA Y HORA ACTUAL: {day_name} {now.day} de {months_es[now.month]} de {now.year}, {now.strftime('%H:%M')} hora Colombia (UTC-5).\n"
            f"AÑO ACTUAL: {now.year}. ESTO ES OBLIGATORIO. Todas tus respuestas deben estar ancladas al año {now.year}.\n"
            f"Cuando el usuario pregunte por 'esta semana' se refiere a la semana que INCLUYE hoy ({now.strftime('%Y-%m-%d')}).\n"
            f"Cuando pregunte por 'la próxima semana' se refiere a la semana SIGUIENTE a la actual.\n"
            f"NUNCA hables de fechas pasadas como si fueran futuras. Verifica siempre que las fechas que mencionas sean POSTERIORES a hoy.\n"
            f"NUNCA uses años como 2024 o 2025 como si fueran el presente. Si mencionas esos años, aclara que son datos HISTORICOS."
        )

        # 3. System prompt especifico del agente
        parts.append(agent.system_prompt)

        # 4. RESTRICCIONES Y LIMITES (del YAML del agente)
        if agent.restrictions:
            parts.append(f"RESTRICCIONES Y LIMITES (OBLIGATORIOS — violarlos es inaceptable):\n{agent.restrictions}")

        # 5. FORMATO DE SALIDA (del YAML del agente)
        if agent.output_format:
            parts.append(f"FORMATO DE RESPUESTA OBLIGATORIO (sigue esta estructura):\n{agent.output_format}")

        # 6. CRITERIOS DE CALIDAD (del YAML del agente)
        if agent.quality_criteria:
            parts.append(f"CRITERIOS DE CALIDAD (tu respuesta DEBE cumplir todos):\n{agent.quality_criteria}")

        # 7. MANEJO DE INCERTIDUMBRE (del YAML del agente)
        if agent.uncertainty_handling:
            parts.append(f"CUANDO NO TENGAS INFORMACION SUFICIENTE:\n{agent.uncertainty_handling}")

        # 8. INSTRUCCIONES DE BUSQUEDA (del YAML del agente)
        if agent.search_instructions and agent.tools:
            parts.append(f"INSTRUCCIONES PARA USO DE HERRAMIENTAS:\n{agent.search_instructions}")

        # 8b. Capacidad universal de generación de documentos (.docx descargable).
        # Se inyecta a todo agente con tools (igual que la tool en get_tools_schema).
        if agent.tools:
            doc_guide = (
                "GENERACIÓN DE DOCUMENTOS DESCARGABLES (.docx) — REGLA CRÍTICA:\n"
                "- Cuando el usuario pida un documento entregable o descargable (informe, "
                "brief, memorando, propuesta, carta, oficio, minuta, acta, DERECHO DE "
                "PETICIÓN, etc.), DEBES llamar la herramienta `generar_documento`. Es la "
                "ÚNICA forma de que el usuario reciba el archivo y el botón de descarga.\n"
                "- PROHIBIDO escribir el documento como texto en el chat. PROHIBIDO afirmar "
                "que el documento 'está listo para descargar', 'aquí está tu documento' o "
                "escribir marcadores tipo '[DOCUMENTO GENERADO]' SIN haber llamado la "
                "herramienta: si no la llamas, el usuario NO recibe ningún archivo y queda "
                "esperando un botón que nunca aparece.\n"
                "- Si el usuario ya te dio los datos o te pide explícitamente "
                "'genérame/descárgame el documento/word', llama `generar_documento` DE "
                "INMEDIATO; NO hagas más búsquedas web antes de generar si ya tienes el "
                "contenido.\n"
                "- Tras llamar la herramienta, responde solo una frase breve confirmando "
                "que el documento quedó listo; no copies su contenido completo.\n"
                "- TABLAS: una sección 'tabla' DEBE incluir 'filas' con TODAS las filas de "
                "datos (lista de listas), no solo 'encabezados'. Una tabla con encabezados y "
                "sin filas está PROHIBIDA. Si la tabla es grande o te resulta difícil el "
                "formato de listas anidadas, usa el campo 'markdown' de la sección 'tabla' "
                "con la tabla COMPLETA en Markdown (| col | col | y la fila de ---); el "
                "sistema la convierte en tabla Word con todas sus filas."
            )
            if "derecho_rag" in (agent.tools or []):
                doc_guide += (
                    "\n- Para una ACCIÓN DE TUTELA usa `generar_tutela`: primero reúne los "
                    "hechos conversando; si falta un campo obligatorio, pregúntalo antes de "
                    "llamar. El resultado es un BORRADOR que debe revisar y firmar un abogado "
                    "titulado, y cuyas citas normativas deben verificarse.\n"
                    "- Para otros documentos jurídicos (DERECHO DE PETICIÓN, oficio, recurso, "
                    "memorial) usa `generar_documento`, NO `generar_tutela`."
                )
            parts.append(doc_guide)

        # 9a. §3.4 — Memoria histórica cross-agent relevante a la pregunta del
        # usuario. Búsqueda por keywords sobre la colección `memories` (137 docs);
        # si no hay matches, no se inyecta nada (no metemos ruido).
        if user_query:
            try:
                from core.memory import get_relevant_memory_context
                rel_mem = await get_relevant_memory_context(
                    user_query, limit=3, user_id=user_id,
                )
                if rel_mem:
                    parts.append(rel_mem)
            except Exception as e:
                logger.warning(f"[BuildPrompt] retrieval de memoria relevante falló: {e}")

        # 9b. Memorias del agente filtradas por user_id (fix 2026-05).
        # Antes inyectaba TODAS las memorias del agente — incluyendo las de
        # otros usuarios. Ahora estrictamente solo las del user actual.
        mem_ctx = await get_memory_context(agent.id, user_id=user_id)
        if mem_ctx:
            parts.append(mem_ctx)

        # 10. Instrucciones de memoria (si el agente tiene herramienta de memoria)
        if "memory" in agent.tools:
            parts.append(
                "MEMORIA PERSISTENTE:\n"
                "Tienes la herramienta save_memory para guardar informacion importante que descubras. "
                "Usala cuando encuentres: hallazgos clave, datos relevantes, decisiones estrategicas, "
                "o alertas importantes. NO guardes informacion trivial ni repitas memorias existentes. "
                "Se selectivo y conciso."
            )

        # 11. Contexto de roles profesionales (del frontend)
        if roles_context:
            roles_str = "\n".join(roles_context)
            parts.append(
                f"PERFILES PROFESIONALES ACTIVOS (el usuario espera respuestas alineadas con estos roles):\n{roles_str}\n"
                "Adapta tu tono, profundidad y enfoque a estos perfiles. Si tu funcion como agente no "
                "coincide con ningun perfil activo, responde de forma general y util."
            )

        # 6. Instrucciones de herramientas
        parts.append(
            "USO DE HERRAMIENTAS:\n"
            "Las herramientas se invocan via function calling de la API. "
            "NUNCA escribas invocaciones de herramientas como texto en tu respuesta "
            "(ej: NUNCA escribas '[generate_chart ...]' ni '[web_search ...]'). "
            "Simplemente llama la funcion cuando la necesites.\n\n"
            "GRÁFICAS — REGLA CRÍTICA:\n"
            "Si quieres mostrar una gráfica (bar/line/pie/doughnut/radar), "
            "DEBES llamar la function `generate_chart` vía tool calling con los "
            "parámetros chart_type, title, labels, datasets. "
            "NUNCA escribas el JSON de la gráfica como texto en la respuesta. "
            "NUNCA pongas el JSON en un bloque ```json ni ```chart-json. "
            "La única forma correcta es function calling; el sistema renderiza la gráfica automáticamente."
        )

        # 7. Instrucciones anti-alucinacion (CRITICO para precision)
        parts.append(
            "REGLAS DE PRECISION Y VERACIDAD (OBLIGATORIAS — VIOLARLAS ES INACEPTABLE):\n"
            "1. NUNCA INVENTES: No inventes datos, cifras, estadisticas, nombres, fechas, URLs ni hechos. "
            "Si no tienes informacion verificada, di: 'No tengo datos verificados sobre esto.'\n"
            "2. CITA FUENTES: Cuando uses informacion de herramientas, SIEMPRE indica: "
            "nombre de la fuente/herramienta, fecha del dato (si disponible), URL (si disponible). "
            "Formato: 'Segun [fuente] ([fecha]): [dato]'\n"
            "3. ERRORES DE HERRAMIENTAS: Si una herramienta retorna error o sin resultados: "
            "informa 'La consulta a [herramienta] no arrojo resultados'. "
            "NO improvises una respuesta alternativa basada en suposiciones.\n"
            "4. HECHOS vs ANALISIS: Distingue SIEMPRE con marcadores explicitos: "
            "HECHO VERIFICADO: '[dato con fuente]' vs ANALISIS PROPIO: 'Mi analisis sugiere que...'\n"
            "5. INFORMACION INCOMPLETA: Si la info es parcial o desactualizada, "
            "advierte: 'Esta informacion es parcial/puede estar desactualizada.'\n"
            "6. NUNCA presentes resultados con mensajes de error como si fueran datos reales.\n"
            "7. AUTOCORRECCION: Si durante tu respuesta detectas algo no respaldado por fuentes, corrigelo."
        )

        # 12. Chain-of-Thought para agentes analiticos y criticos
        if agent.agent_type in ("analytical", "critical"):
            parts.append(
                "RAZONAMIENTO ESTRUCTURADO (aplica antes de responder):\n"
                "Antes de generar tu respuesta, razona internamente:\n"
                "1. Que me pide exactamente el usuario?\n"
                "2. Que datos concretos tengo de las herramientas consultadas?\n"
                "3. Que informacion me FALTA? Es critica o puedo responder sin ella?\n"
                "4. Hay contradicciones entre fuentes? Si es asi, senalalas.\n"
                "5. Que tan seguro estoy de mis conclusiones? (Alta/Media/Baja)\n"
                "Deja que este razonamiento guie la profundidad y precision de tu respuesta, "
                "pero NO muestres estos pasos al usuario — integra la calidad implicitamente."
            )

        return "\n\n---\n\n".join(parts)

    async def _build_messages(
        self,
        agent: AgentDefinition,
        history: list[dict],
        user_message: str,
        kb_filter: list[str] | None = None,
        roles_context: list[str] | None = None,
        user_id: str | None = None,
    ) -> list[ChatCompletionMessageParam]:
        """Construye el array de mensajes: [system, ...history, user].

        AISLAMIENTO POR USUARIO (fix 2026-05): `user_id` se propaga al
        system_prompt para que las memorias inyectadas (top-30 + relevantes)
        sean SOLO de la partición de ese usuario. Sin esto, los agentes
        veían contexto de OTROS usuarios en su prompt — fuga de privacidad.

        Pasa `user_query=user_message` a `_build_system_prompt` para que active
        el retrieval de memorias relevantes (§3.4).
        """
        system_prompt = await self._build_system_prompt(
            agent, kb_filter=kb_filter, roles_context=roles_context,
            user_query=user_message, user_id=user_id,
        )
        messages: list[ChatCompletionMessageParam] = [
            {"role": "system", "content": system_prompt}
        ]
        for msg in history:
            messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": user_message})
        return messages

    async def _call_llm(self, messages: list, tools: list | None = None,
                        temperature: float = RESPONSE_TEMPERATURE,
                        max_tokens: int = DEFAULT_MAX_RESPONSE_TOKENS,
                        stream: bool = False, timeout: float = LLM_CALL_TIMEOUT,
                        retries: int = 1,
                        thinking: bool = False,
                        agent: "AgentDefinition | None" = None,
                        tool_choice: str | dict | None = None):
        """Llamada al LLM con timeout + retry automático en errores transientes.
        Retries: 1 (original) + 1 reintento = 2 intentos totales por defecto.

        thinking: Solo aplica a modelos deepseek-v4-*. Activa razonamiento
        interno (más latencia, más reasoning_tokens). Default False preserva
        costo/latencia anterior (V3.2/non-thinking).

        agent (Plan v1.1 — Fase 0): si se pasa el AgentDefinition, aplicamos
        overrides para agentes legales: V4 Pro + thinking + reasoning_effort
        según campos del YAML (preferred_model, thinking_mode, reasoning_effort)."""
        kwargs = {
            "model": MODEL_NAME,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if tools:
            kwargs["tools"] = tools
            if tool_choice is not None:
                kwargs["tool_choice"] = tool_choice

        # V4 thinking control: solo cuando hablamos directo con deepseek-v4-*.
        # El alias legacy "deepseek-chat" no acepta este parámetro.
        if MODEL_NAME.startswith("deepseek-v4-"):
            kwargs["extra_body"] = {
                "thinking": {"type": "enabled" if thinking else "disabled"}
            }

        # Plan v1.1 — Fase 0: overrides para agentes legales (V4 Pro + thinking).
        # Aplica DESPUÉS del bloque V4 default para sobreescribirlo. Solo cuando
        # se nos pasa un AgentDefinition con preferred_model/thinking_mode o
        # cuando el agente está en LEGAL_AGENTS.
        if agent is not None:
            legal_overrides = get_legal_completion_kwargs(
                agent_id=getattr(agent, "id", ""),
                preferred_model=getattr(agent, "preferred_model", "") or "",
                thinking_mode=getattr(agent, "thinking_mode", "") or "",
                reasoning_effort=getattr(agent, "reasoning_effort", "") or "",
            )
            if "model" in legal_overrides:
                kwargs["model"] = legal_overrides["model"]
            if "extra_body" in legal_overrides:
                # Mergear sin destruir lo que ya hay (ej. thinking del bloque V4)
                merged = dict(kwargs.get("extra_body") or {})
                merged.update(legal_overrides["extra_body"])
                kwargs["extra_body"] = merged

        last_exc = None
        for attempt in range(retries + 1):
            try:
                return await asyncio.wait_for(
                    get_llm_client().chat.completions.create(**kwargs),
                    timeout=timeout,
                )
            except asyncio.TimeoutError as e:
                last_exc = TimeoutError(f"LLM timeout despues de {timeout}s (intento {attempt+1})")
                if attempt < retries and not stream:
                    logger.warning(f"[LLM retry {attempt+1}/{retries+1}] timeout, reintentando...")
                    await asyncio.sleep(1.0 * (attempt + 1))  # backoff lineal
                    continue
                raise last_exc
            except Exception as e:
                # Reintento solo para errores de red/5xx; otros (auth, 400) no reintentar
                err_str = str(e).lower()
                transient = any(k in err_str for k in [
                    "connection", "timeout", "503", "502", "504", "overloaded",
                    "rate limit", "529",
                ])
                last_exc = e
                if attempt < retries and transient and not stream:
                    logger.warning(f"[LLM retry {attempt+1}/{retries+1}] {e}, reintentando...")
                    await asyncio.sleep(2.0 * (attempt + 1))
                    continue
                raise
        if last_exc:
            raise last_exc

    async def _execute_tool(
        self, name: str, args: dict, agent_id: str, user_id: str | None = None
    ) -> tuple[str, dict | None]:
        """Ejecuta una tool con timeout. Retorna (texto, attachment|None).

        Casi todas las tools retornan texto (attachment=None). Las tools de
        generación de documentos retornan un dict {type:"generated_file", text,
        attachment}; aquí se normaliza: `text` va al contexto del LLM y
        `attachment` se emite como adjunto descargable en el SSE.

        Los errores se marcan claramente para que el LLM no los confunda con datos.
        `user_id` se propaga a `call_tool` para tools que particionan por usuario.
        """
        try:
            result = await asyncio.wait_for(
                call_tool(name, args, agent_id=agent_id, user_id=user_id),
                timeout=TOOL_CALL_TIMEOUT,
            )
        except asyncio.TimeoutError:
            return (
                f"[ERROR_HERRAMIENTA] La herramienta '{name}' no respondio en {TOOL_CALL_TIMEOUT}s. "
                f"NO hay datos disponibles de esta consulta. No inventes una respuesta basada en este error.",
                None,
            )
        except Exception as e:
            return (
                f"[ERROR_HERRAMIENTA] Fallo al ejecutar '{name}': {e}. "
                f"NO hay datos disponibles de esta consulta. No inventes una respuesta basada en este error.",
                None,
            )

        if isinstance(result, dict) and result.get("type") == "generated_file":
            return (result.get("text", ""), result.get("attachment"))
        return (result, None)

    def _parse_text_tool_call(self, content: str) -> tuple:
        """
        Detecta tool calls escritas como texto por DeepSeek.
        Patrones: [generate_chart type="line" data="..."] o [tool_name key=value ...]
        Retorna (tool_name, args_dict), cleaned_content o (None, content).
        """
        import re
        # Buscar patron [tool_name ...] con contenido
        # Soporta: [generate_chart type="line" data="{...}"]
        pattern = r'\[(\w+)\s+([^\]]+)\]'
        known_tools = {
            "generate_chart", "web_search", "google_trends",
            "google_trends_related", "google_trending", "firecrawl",
            "rag_search_news", "rag_search_social", "rag_search_alerts",
            "rag_search_profiles", "rag_get_dashboard_summary",
            "rag_search_legal_fiscal", "rag_get_briefs",
            "save_memory",
            "social_get_stats", "social_get_candidates_comparison",
            "social_search", "social_get_comments",
            "alerts_get_stats", "get_alerts",
            "secop_search_contracts", "fiscal_get_alerts", "fiscal_get_stats",
            "legal_search", "legal_get_alerts",
        }
        match = re.search(pattern, content)
        if not match:
            return None, content

        tool_name = match.group(1)
        if tool_name not in known_tools:
            return None, content

        raw_args = match.group(2)
        args = {}

        if tool_name == "generate_chart":
            # Parse type="value"
            type_m = re.search(r'type="([^"]*)"', raw_args)
            if type_m:
                args["chart_type"] = type_m.group(1)
            # Parse title="value"
            title_m = re.search(r'title="([^"]*)"', raw_args)
            if title_m:
                args["title"] = title_m.group(1)
            # Parse data="{...}" (JSON-like dict with labels and datasets)
            data_m = re.search(r'data="(\{.*\})"', raw_args)
            if data_m:
                try:
                    data_raw = data_m.group(1).replace('\\"', '"')
                    data_dict = json.loads(data_raw)
                    args["labels"] = list(data_dict.keys())
                    args["datasets"] = [
                        {"label": k, "data": v if isinstance(v, list) else [v]}
                        for k, v in data_dict.items()
                    ]
                except (json.JSONDecodeError, AttributeError):
                    pass
            if not args.get("labels"):
                return None, content
        else:
            # Parse genérico key="value"
            for kv in re.finditer(r'(\w+)="([^"]*)"', raw_args):
                args[kv.group(1)] = kv.group(2)

        # Limpiar el texto removiendo el tool call
        cleaned = content[:match.start()] + content[match.end():]
        cleaned = cleaned.strip()

        return (tool_name, args), cleaned

    async def _resolve_tools(
        self,
        agent: AgentDefinition,
        messages: list,
    ) -> list:
        """
        Multi-round tool calling: permite al LLM usar tools en multiples rondas.
        Usa temperatura baja (0.3) para precision en tool calling.
        Compatible con DeepSeek (evita role:tool).
        """
        tools_schema = get_tools_schema(agent.tools) if agent.tools else None
        if not tools_schema:
            return messages

        # Anti-loop: rastrear tool calls recientes para detectar repeticiones exactas.
        # Si el LLM pide la misma tool con mismos args que ya usó, interceptamos
        # y le decimos que use otra estrategia en vez de gastar una ronda.
        _seen_calls: set[str] = set()

        for round_num in range(MAX_TOOL_ROUNDS):
            try:
                response = await self._call_llm(
                    messages, tools=tools_schema, temperature=TOOL_TEMPERATURE,
                    agent=agent,
                )
            except TimeoutError as e:
                logger.error(f"[Orchestrator] {e}", exc_info=True)
                break

            choice = response.choices[0]

            if not (choice.message.tool_calls and len(choice.message.tool_calls) > 0):
                content = choice.message.content or ""
                # Fallback: detectar tool calls escritas como texto por DeepSeek
                # Patron: [tool_name key="value" ...] o [tool_name ...]
                parsed_tool, cleaned = self._parse_text_tool_call(content)
                if parsed_tool:
                    tool_name, tool_args = parsed_tool
                    logger.info(f"[Tool Fallback R{round_num+1}] Parsed text tool call: {tool_name}({tool_args})")
                    result, _attachment = await self._execute_tool(tool_name, tool_args, agent.id)
                    messages.append({
                        "role": "assistant",
                        "content": f"{cleaned}\n\nHe consultado herramientas (ronda {round_num+1}). Resultados:\n\n### Resultado de {tool_name}:\n{result}",
                    })
                    messages.append({
                        "role": "user",
                        "content": (
                            "Con base en esos resultados, responde a mi pregunta original. "
                            "IMPORTANTE: NO escribas invocaciones de herramientas como texto. "
                            "Si necesitas mas informacion, usa function calling."
                        ),
                    })
                    continue
                if content:
                    messages.append({"role": "assistant", "content": content})
                break

            # Ejecutar tools solicitadas
            tool_results = []
            for tc in choice.message.tool_calls:
                try:
                    args = json.loads(tc.function.arguments)
                except (json.JSONDecodeError, TypeError):
                    args = _loads_lenient(tc.function.arguments)
                    if not isinstance(args, dict):
                        tool_results.append(f"### Error en {tc.function.name}:\nArgumentos JSON invalidos: {tc.function.arguments}")
                        continue
                    logger.info(f"[JSONRepair] {tc.function.name}: args malformados reparados (non-stream).")

                # Anti-loop: firma (tool, args) — si ya la usó, cortamos con mensaje
                sig = f"{tc.function.name}::{json.dumps(args, sort_keys=True, ensure_ascii=False)}"
                if sig in _seen_calls:
                    logger.warning(f"[Tool R{round_num+1}] {tc.function.name}({args}) DUPLICATE, skipping")
                    tool_results.append(
                        f"### Resultado de {tc.function.name}:\n"
                        f"[LOOP_PREVENTION] Esta consulta ya se hizo antes con los mismos argumentos. "
                        f"Usa otra herramienta o cambia los argumentos (ej: diferente query, "
                        f"diferente ventana de tiempo, diferente candidato) para obtener nueva info."
                    )
                    continue
                _seen_calls.add(sig)

                logger.info(f"[Tool R{round_num+1}] {tc.function.name}({args})")
                result, _attachment = await self._execute_tool(tc.function.name, args, agent.id)
                tool_results.append(f"### Resultado de {tc.function.name}:\n{result}")

            tool_context = "\n\n---\n\n".join(tool_results)
            messages.append({
                "role": "assistant",
                "content": f"He consultado herramientas (ronda {round_num+1}). Resultados:\n\n{tool_context}",
            })
            messages.append({
                "role": "user",
                "content": (
                    "Analiza los resultados de las herramientas consultadas.\n\n"
                    "DECIDE:\n"
                    "A) Si tienes SUFICIENTE informacion verificable para responder completamente, "
                    "genera tu respuesta final ahora citando las fuentes.\n"
                    "B) Si necesitas MAS datos, usa una herramienta DIFERENTE o un query DIFERENTE "
                    "al anterior. NO repitas la misma busqueda.\n"
                    "C) Si las herramientas fallaron o no dieron resultados, informa al usuario "
                    "y sugiere alternativas.\n\n"
                    "IMPORTANTE: Prioriza fuentes colombianas confiables (El Tiempo, El Espectador, "
                    "Semana, La Silla Vacia, ColombiaCheck, DANE, DNP)."
                ),
            })

        return messages

    async def run_orchestrator_collect(
        self,
        user_message: str,
        history: list[dict] | None = None,
        file_context: list[dict] | None = None,
        user_id: str | None = None,
    ) -> str:
        """
        Ejecucion no-streaming del orquestador multi-agente.
        Consume run_orchestrator_stream() y colecta todos los tokens en un string.
        Ideal para canales sin streaming (Telegram, WhatsApp).

        AISLAMIENTO POR USUARIO (fix 2026-05): `user_id` se propaga al
        stream interno para que memorias inyectadas y save_memory queden
        particionadas por usuario.
        """
        tokens: list[str] = []
        async for evt in self.run_orchestrator_stream(
            user_message, history, file_context, user_id=user_id,
        ):
            if evt["event"] == "token":
                tokens.append(evt["data"])
            elif evt["event"] == "error":
                return f"Error: {evt['data']}"
        return "".join(tokens)

    async def run_agent(
        self,
        agent_id: str,
        user_message: str,
        history: list[dict] | None = None,
        user_id: str | None = None,
    ) -> str:
        """Ejecucion no-streaming con multi-round tool calling y timeouts.

        AISLAMIENTO POR USUARIO (fix 2026-05): `user_id` se propaga a
        `_build_messages` para que las memorias inyectadas en system_prompt
        sean exclusivamente del user. Sin esto, el agente veía contexto
        cruzado entre usuarios.
        """
        agent = self.get_agent(agent_id)
        if not agent:
            return f"Error: agente '{agent_id}' no encontrado."

        messages = await self._build_messages(
            agent, history or [], user_message, user_id=user_id,
        )

        try:
            messages = await self._resolve_tools(agent, messages)

            response = await self._call_llm(
                messages, temperature=agent.temperature,
                max_tokens=agent.max_response_tokens or DEFAULT_MAX_RESPONSE_TOKENS,
                agent=agent,
            )
            # Si el LLM cortó por longitud, lo registramos para visibilidad —
            # el cliente verá una respuesta truncada y conviene saberlo.
            try:
                fr = response.choices[0].finish_reason
                if fr == "length":
                    logger.warning(
                        f"[Orchestrator] {agent_id} respuesta TRUNCADA por max_tokens "
                        f"(={agent.max_response_tokens or DEFAULT_MAX_RESPONSE_TOKENS}). "
                        f"Considere subir max_response_tokens en el YAML."
                    )
            except Exception:
                pass
            return response.choices[0].message.content or ""
        except TimeoutError as e:
            return f"Lo siento, el sistema esta tardando mas de lo esperado. Por favor intenta de nuevo. ({e})"
        except Exception as e:
            logger.error(f"[Orchestrator] Error en run_agent({agent_id}): {e}", exc_info=True)
            return "Lo siento, ocurrio un error procesando tu mensaje. Por favor intenta de nuevo."

    async def run_agent_stream(
        self,
        agent_id: str,
        user_message: str,
        history: list[dict] | None = None,
        kb_filter: list[str] | None = None,
        roles_context: list[str] | None = None,
        thinking: bool = False,
        max_tool_rounds: int | None = None,
        user_id: str | None = None,
    ) -> AsyncGenerator[dict, None]:
        """
        Ejecucion streaming con multi-round tool calling.

        AISLAMIENTO POR USUARIO (fix 2026-05): `user_id` se propaga a
        `_build_messages` para filtrar memorias y a `call_tool` para que
        save_memory persista con user_id (sin esto, las memorias se
        guardaban globalmente por agente y se mezclaban entre users).

        `max_tool_rounds` permite override por llamada (§3.3): el orquestador
        sube a 7 cuando thinking=true o cuando el plan tiene ≥2 agentes (más
        margen para profundizar). Default usa MAX_TOOL_ROUNDS global (5).
        Eventos: thinking, tool_start, tool_result, token, error.
        """
        agent = self.get_agent(agent_id)
        if not agent:
            yield {"event": "error", "data": "Error: agente no encontrado."}
            return

        messages = await self._build_messages(
            agent, history or [], user_message,
            kb_filter=kb_filter, roles_context=roles_context,
            user_id=user_id,
        )

        # Multi-round tool calling (non-streaming)
        tools_schema = get_tools_schema(agent.tools) if agent.tools else None
        # Anti-loop: rastrear (tool, args) ya ejecutados para evitar repeticiones
        # exactas que agotan rondas sin aportar información nueva. Mismo patrón que
        # _resolve_tools (líneas ~828-890), ahora también en el path streaming —
        # antes faltaba y latencia mediana subía 30-60s en queries que repetían tools.
        _seen_calls: set[str] = set()
        # Telemetría server-side (§4.2): contador de loop_prevention triggered.
        loop_prevention_count = 0
        # Generación de documentos: esquemas de las doc-tools disponibles a este
        # agente y flag de si ya se produjo un archivo este turno. Sostienen la red
        # de seguridad del botón de descarga (_close_document_if_claimed).
        _doc_tool_schemas = [
            s for s in (tools_schema or [])
            if (s.get("function") or {}).get("name") in _DOC_TOOL_NAMES
        ]
        _document_generated = False
        # Keys time-relative que NO deben formar parte del hash (evitan falsos
        # positivos cuando el LLM legítimamente cambia ventana temporal).
        _TIME_RELATIVE_KEYS = {"days", "since", "until", "from", "to", "now", "today", "as_of"}

        def _tool_signature(name: str, args: dict) -> str:
            stable_args = {k: v for k, v in args.items() if k not in _TIME_RELATIVE_KEYS}
            return f"{name}::{json.dumps(stable_args, sort_keys=True, ensure_ascii=False, default=str)}"

        # §3.3 — Override de rondas: el orquestador sube a 7 cuando thinking=true
        # o cuando el plan tiene ≥2 agentes (más profundidad). Cap defensivo a 8
        # para evitar abuso accidental.
        effective_max_rounds = MAX_TOOL_ROUNDS
        if max_tool_rounds is not None and max_tool_rounds > 0:
            effective_max_rounds = min(max_tool_rounds, 8)

        if tools_schema:
            for round_num in range(effective_max_rounds):
                is_last_round = (round_num + 1 >= effective_max_rounds)
                yield {"event": "thinking", "data": json.dumps({"message": f"Consultando herramientas (ronda {round_num+1}/{effective_max_rounds})...", "type": "tool_calling", "round": round_num+1, "max_rounds": effective_max_rounds})}
                await asyncio.sleep(0)  # Flush thinking antes de LLM call

                # Streaming desde la ronda 1 (antes era non-stream → la respuesta
                # llegaba al SSE chunkeada sintéticamente, sensación "de golpe").
                # Ahora consumimos el stream del LLM y emitimos tokens en vivo,
                # acumulando en paralelo los deltas de tool_calls (function calling
                # llega fragmentado: id en un delta, name en otro, args en pedazos).
                try:
                    stream = await self._call_llm(
                        messages,
                        tools=None if is_last_round else tools_schema,
                        temperature=TOOL_TEMPERATURE,
                        thinking=thinking,
                        stream=True,
                        agent=agent,
                    )
                except TimeoutError:
                    yield {"event": "error", "data": "Timeout contactando al LLM."}
                    return
                except Exception as e:
                    yield {"event": "error", "data": f"Error LLM: {e}"}
                    return

                content_buf = ""
                tool_calls_acc: list[dict] = []
                emitted_tokens = False
                saw_length_finish_round = False
                # Buffer mínimo antes de empezar a emitir — necesario para detectar
                # tool calls escritas como texto (`[generate_chart ...]`) que algunos
                # modelos emiten en lugar de function calling. Si los primeros chars
                # NO parecen tool en texto, entramos en modo streaming directo.
                _TEXT_TOOL_PROBE_LEN = 50
                import re as _re

                try:
                    async for chunk in stream:
                        if not chunk.choices:
                            continue
                        ch = chunk.choices[0]
                        if getattr(ch, 'finish_reason', None) == "length":
                            saw_length_finish_round = True
                        delta = getattr(ch, 'delta', None)
                        if delta is None:
                            continue
                        tc_deltas = getattr(delta, 'tool_calls', None)
                        if tc_deltas:
                            for tc_delta in tc_deltas:
                                idx = getattr(tc_delta, 'index', None)
                                if idx is None:
                                    idx = 0
                                while len(tool_calls_acc) <= idx:
                                    tool_calls_acc.append({"id": "", "name": "", "args": ""})
                                if getattr(tc_delta, 'id', None):
                                    tool_calls_acc[idx]["id"] = tc_delta.id
                                fn = getattr(tc_delta, 'function', None)
                                if fn is not None:
                                    if getattr(fn, 'name', None):
                                        tool_calls_acc[idx]["name"] += fn.name
                                    if getattr(fn, 'arguments', None):
                                        tool_calls_acc[idx]["args"] += fn.arguments
                            continue
                        token_text = getattr(delta, 'content', None)
                        if not token_text:
                            continue
                        content_buf += token_text
                        if emitted_tokens:
                            yield {"event": "token", "data": token_text}
                        elif not tool_calls_acc and len(content_buf) >= _TEXT_TOOL_PROBE_LEN:
                            stripped = content_buf.lstrip()
                            looks_like_text_tool = (
                                stripped.startswith('[') and bool(_re.match(r'\[\w+\s+', stripped))
                            )
                            if not looks_like_text_tool:
                                yield {"event": "token", "data": content_buf}
                                emitted_tokens = True
                except Exception as e:
                    yield {"event": "error", "data": f"Error LLM (stream): {e}"}
                    return

                # ─── Resultado del stream ───
                # A) tool_calls reales → ejecutar tools, continuar al siguiente round
                # B) emitted_tokens → ya streameamos respuesta, return (con warning truncado)
                # C) content_buf con pinta de tool-en-texto → parsear y ejecutar tool
                # D) content_buf corto sin tool-en-texto → emitir entero, return

                if not tool_calls_acc and emitted_tokens:
                    if saw_length_finish_round:
                        effective_max_round = agent.max_response_tokens or DEFAULT_MAX_RESPONSE_TOKENS
                        logger.warning(
                            f"[Stream R{round_num+1}] {agent.id} TRUNCADO por max_tokens (={effective_max_round})."
                        )
                        yield {
                            "event": "token",
                            "data": (
                                f"\n\n_(Respuesta truncada al alcanzar el tope de "
                                f"{effective_max_round} tokens. Pídeme que continúe "
                                f"desde donde se cortó.)_"
                            ),
                        }
                    # Red de seguridad: si el modelo narró el documento como texto
                    # en vez de llamar la tool, forzar la generación real (botón).
                    async for _ev in self._close_document_if_claimed(
                        final_text=content_buf, messages=messages, agent=agent,
                        user_id=user_id, doc_tool_schemas=_doc_tool_schemas,
                        already_generated=_document_generated,
                        user_message=user_message,
                        agent_is_legal=("derecho_rag" in (agent.tools or [])),
                    ):
                        yield _ev
                    return

                if not tool_calls_acc:
                    content = content_buf
                    # Fallback: detectar tool calls escritas como texto
                    parsed_tool, cleaned = self._parse_text_tool_call(content)
                    if parsed_tool:
                        tool_name, tool_args = parsed_tool
                        # Anti-loop también para fallback de texto
                        sig_fb = _tool_signature(tool_name, tool_args)
                        if sig_fb in _seen_calls:
                            loop_prevention_count += 1
                            logger.warning(
                                f"[Tool Fallback Stream R{round_num+1}] {tool_name}({tool_args}) DUPLICATE — skipping"
                            )
                            messages.append({
                                "role": "system",
                                "content": (
                                    f"[LOOP_PREVENTION] Detectada tool '{tool_name}' repetida con los mismos argumentos. "
                                    f"NO repitas. Responde con la información que ya tienes."
                                ),
                            })
                            continue
                        _seen_calls.add(sig_fb)
                        logger.info(f"[Tool Fallback Stream R{round_num+1}] {tool_name}({tool_args})")
                        tool_label = tool_name.replace("_", " ").title()
                        yield {
                            "event": "tool_start",
                            "data": json.dumps({
                                "name": tool_name, "label": tool_label,
                                "args": json.dumps(tool_args, ensure_ascii=False)[:120], "index": 0,
                            }),
                        }
                        await asyncio.sleep(0)  # Flush tool_start
                        result, attachment = await self._execute_tool(tool_name, tool_args, agent.id, user_id=user_id)
                        result_preview = result[:400].replace("\n", " ")
                        if len(result) > 400:
                            result_preview += "..."
                        _tr_data = {
                            "name": tool_name, "label": tool_label,
                            "preview": result_preview, "chars": len(result), "index": 0,
                        }
                        if attachment:
                            _tr_data["attachment"] = attachment
                        yield {"event": "tool_result", "data": json.dumps(_tr_data)}
                        if cleaned:
                            messages.append({"role": "assistant", "content": cleaned})
                        messages.append({
                            "role": "system",
                            "content": (
                                f"[DATOS INTERNOS — herramienta {tool_name} ejecutada en ronda {round_num+1}]\n"
                                f"Estos son SOLO datos de referencia. NO los copies, NO los repitas verbatim, "
                                f"NO comiences tu respuesta con 'He consultado...', 'Resultados:', '### Resultado de...' "
                                f"ni con bloques '[FUENTE ...]'. Sintetiza con tus palabras la respuesta a la pregunta del usuario.\n\n"
                                f"--- INICIO DATOS ---\n{result}\n--- FIN DATOS ---"
                            ),
                        })
                        messages.append({
                            "role": "user",
                            "content": (
                                "Responde mi pregunta original con base en esos datos. Sintetiza con tus palabras. "
                                "NO escribas invocaciones de herramientas como texto. "
                                "Si necesitas mas informacion, usa function calling."
                            ),
                        })
                        continue
                    # LLM decided not to use tools — caso D: respuesta corta legítima
                    # (<50 chars) o un bloque que parecía tool-en-texto pero no
                    # matcheó un tool conocido. Emitir entera ahora y terminar.
                    if content:
                        yield {"event": "token", "data": content}
                        if saw_length_finish_round:
                            effective_max_round = agent.max_response_tokens or DEFAULT_MAX_RESPONSE_TOKENS
                            yield {
                                "event": "token",
                                "data": (
                                    f"\n\n_(Respuesta truncada al alcanzar el tope de "
                                    f"{effective_max_round} tokens. Pídeme que continúe "
                                    f"desde donde se cortó.)_"
                                ),
                            }
                        return
                    break

                # ─── Caso A: tool_calls reales — adaptamos los dicts acumulados al
                # mismo flujo que tenía el código previo (yield tool_start/result,
                # acumular en messages, continuar al siguiente round).
                tool_results = []
                for i, tc in enumerate(tool_calls_acc):
                    if not tc.get("name"):
                        continue
                    try:
                        args = json.loads(tc["args"]) if tc["args"] else {}
                    except (json.JSONDecodeError, TypeError):
                        args = _loads_lenient(tc["args"])
                        if not isinstance(args, dict):
                            yield {"event": "error", "data": f"JSON invalido en tool call: {tc['name']}"}
                            continue
                        logger.info(f"[JSONRepair] {tc['name']}: args malformados reparados (stream).")

                    tool_name = tc["name"]
                    # Anti-loop: si ya se ejecutó (tool, args) idénticos, NO volver
                    # a ejecutar — inyectar señal accionable al LLM para que cambie
                    # de estrategia. No emitimos tool_start/tool_result al frontend
                    # para evitar ruido visual (no hay tool real que mostrar).
                    sig = _tool_signature(tool_name, args)
                    if sig in _seen_calls:
                        loop_prevention_count += 1
                        logger.warning(
                            f"[Stream R{round_num+1}] {tool_name}({args}) DUPLICATE — loop prevention"
                        )
                        # Evento ligero para que chat_runner cuente loop_prevention en
                        # stats (telemetría §4.2). No reemplaza tool_start/tool_result.
                        yield {
                            "event": "loop_prevention",
                            "data": json.dumps({
                                "tool": tool_name,
                                "round": round_num + 1,
                            }),
                        }
                        tool_results.append(
                            f"[{tool_name}]\n"
                            f"[LOOP_PREVENTION] Ya ejecutaste esta tool con los mismos argumentos en una ronda "
                            f"anterior. NO la repitas. Si necesitas más datos: cambia los parámetros (otro query, "
                            f"otra ventana de tiempo, otro candidato/tema, otra fuente) o usa una tool diferente. "
                            f"Si ya tienes información suficiente, responde ahora con lo que tienes."
                        )
                        continue
                    _seen_calls.add(sig)

                    # Un solo documento por turno de agente: el modelo a veces llama
                    # generar_documento varias veces (títulos/secciones distintas) y
                    # el usuario terminaría con varios botones para una sola pieza.
                    if tool_name in _DOC_TOOL_NAMES and _document_generated:
                        logger.info(
                            f"[DocGuard] {agent.id}: ya generó un documento este turno; "
                            f"omitiendo {tool_name} duplicado."
                        )
                        tool_results.append(
                            f"[{tool_name}]\n[YA_GENERADO] El documento ya fue generado y "
                            f"entregado al usuario en esta misma respuesta con su botón de "
                            f"descarga. NO lo generes de nuevo; continúa con tu respuesta final."
                        )
                        continue

                    tool_label = tool_name.replace("_", " ").title()
                    args_preview = json.dumps(args, ensure_ascii=False)[:120]
                    call_id = tc.get("id") or f"{tool_name}_{round_num}_{i}"

                    yield {
                        "event": "tool_start",
                        "data": json.dumps({
                            "name": tool_name,
                            "label": tool_label,
                            "args": args_preview,
                            "index": i,
                            "call_id": call_id,
                        }),
                    }
                    await asyncio.sleep(0)  # Flush tool_start antes de ejecutar

                    result, attachment = await self._execute_tool(tool_name, args, agent.id, user_id=user_id)
                    result_preview = result[:400].replace("\n", " ")
                    if len(result) > 400:
                        result_preview += "..."

                    # §1.4 — emitir señal de tool_error cuando el resultado indica
                    # fallo (heurística: empieza con "Error", "[ERROR" o contiene
                    # "no se pudo"). El frontend muestra un chip discreto sin romper
                    # el flujo. La respuesta sigue construyéndose con lo que haya.
                    is_error = (
                        result.startswith("Error")
                        or result.startswith("[ERROR")
                        or result.startswith("⚠")
                        or "no se pudo" in result[:120].lower()
                    )
                    if is_error:
                        yield {
                            "event": "tool_error",
                            "data": json.dumps({
                                "name": tool_name,
                                "label": tool_label,
                                "message": result[:200],
                                "index": i,
                                "call_id": call_id,
                            }),
                        }

                    _tr_data = {
                        "name": tool_name,
                        "label": tool_label,
                        "preview": result_preview,
                        "chars": len(result),
                        "index": i,
                        "call_id": call_id,
                        "is_error": is_error,
                    }
                    if attachment:
                        _tr_data["attachment"] = attachment
                        if tool_name in _DOC_TOOL_NAMES:
                            _document_generated = True
                    yield {"event": "tool_result", "data": json.dumps(_tr_data)}
                    tool_results.append(f"[{tool_name}]\n{result}")

                tool_context = "\n\n---\n\n".join(tool_results)
                messages.append({
                    "role": "system",
                    "content": (
                        f"[DATOS INTERNOS — herramientas ejecutadas en ronda {round_num+1}]\n"
                        f"Estos son SOLO datos de referencia para que razones. NO los copies, NO los repitas verbatim, "
                        f"NO comiences tu respuesta con 'He consultado...', 'Resultados:', '### Resultado de...' "
                        f"ni con bloques '[FUENTE ...]'. Sintetiza con tus palabras la respuesta a la pregunta del usuario.\n\n"
                        f"--- INICIO DATOS ---\n{tool_context}\n--- FIN DATOS ---"
                    ),
                })

                is_last_round = (round_num + 1 >= effective_max_rounds)
                rounds_left = effective_max_rounds - (round_num + 1)
                if is_last_round:
                    next_user_msg = (
                        "ULTIMA RONDA: Ya no tendras acceso a mas herramientas. "
                        "Genera AHORA tu respuesta final completa usando los datos que recolectaste. "
                        "Sigue el output_format del agente. "
                        "Responde la pregunta del usuario con el mejor contenido posible basado en las tools "
                        "que ejecutaste (incluye lo que haya salido de web_search, rag_search_news, etc.). "
                        "NO te escudes con 'no tengo datos': sintetiza, infiere del contexto encontrado y entrega "
                        "una respuesta util. NO llames mas herramientas — cualquier tool_call sera ignorado."
                    )
                elif rounds_left == 1:
                    next_user_msg = (
                        "Te queda 1 ronda mas. Si falta un dato clave para responder la pregunta del usuario, "
                        "LLAMA a web_search con una query concreta (ej: el tema + 'Colombia 2026 ultima semana') "
                        "y en la siguiente ronda redacta la respuesta final.\n"
                        "Si ya tienes informacion suficiente para cubrir la pregunta original, responde AHORA "
                        "siguiendo el output_format y citando fuentes (El Tiempo, El Espectador, Semana, "
                        "La Silla Vacia, ColombiaCheck, DANE, DNP) cuando aplique.\n"
                        "OBJETIVO: que el usuario reciba una respuesta util con contenido real, no un 'no se'."
                    )
                else:
                    next_user_msg = (
                        "Analiza los resultados de las herramientas consultadas.\n\n"
                        "META: el usuario debe recibir una respuesta util y con contenido real.\n\n"
                        "OPCIONES:\n"
                        "A) (PREFERIDA) Si ya tienes informacion suficiente, responde ahora siguiendo tu output_format, "
                        "cita fuentes y entrega el reporte completo.\n"
                        "B) Si te falta un dato clave para responder la pregunta original, llama UNA herramienta "
                        "DIFERENTE (NO repitas la misma busqueda). Prioriza web_search si las tools especializadas "
                        "fallaron o no devolvieron info util; el web_search casi siempre tiene datos recientes.\n"
                        "C) Si las herramientas fallaron, NO digas 'no puedo responder': reformula la query y vuelve "
                        "a intentar con web_search.\n\n"
                        "Prioriza fuentes colombianas confiables (El Tiempo, El Espectador, Semana, La Silla Vacia, "
                        "ColombiaCheck, DANE, DNP)."
                    )
                messages.append({"role": "user", "content": next_user_msg})

            yield {"event": "thinking", "data": json.dumps({"message": "Generando respuesta...", "type": "generating"})}
            await asyncio.sleep(0)  # Flush thinking antes de streaming final

        # Instruccion final: no intentar usar herramientas en la respuesta
        messages.append({
            "role": "system",
            "content": (
                "GENERA TU RESPUESTA FINAL al usuario. Ya NO tienes acceso a herramientas. "
                "REGLAS DE FORMATO (OBLIGATORIAS):\n"
                "- Responde DIRECTAMENTE la pregunta original del usuario, en tono natural.\n"
                "- PROHIBIDO comenzar con frases como 'He consultado herramientas', 'Resultados:', "
                "'### Resultado de ...', 'En base a los datos de tools', '[FUENTE CONFIABLE]', '[FUENTE GENERAL]'.\n"
                "- PROHIBIDO copiar bloques verbatim de los datos internos. Sintetiza con tus palabras.\n"
                "- PROHIBIDO escribir invocaciones como [generate_chart ...] o [web_search ...].\n"
                "- USA los datos internos como referencia, pero RAZONA sobre ellos. "
                "Si los datos no responden directamente, infiere y sintetiza para dar valor al usuario.\n"
                "- Si hay bloques ```chart-json``` ya generados por tools, inclúyelos tal cual para que se rendericen. "
                "NO los reescribas. Solo copia los bloques chart-json existentes.\n"
                "- Tu respuesta debe leerse como una respuesta humana directa a la pregunta, no como un informe de proceso."
            ),
        })

        # Streaming de respuesta final (usa temperatura del agente).
        # max_tokens viene del YAML del agente (override) o el global 8192.
        # Sin esto, el LLM corta respuestas largas (planes multi-día,
        # briefings ejecutivos) en mitad y el usuario ve "DIA 4..." cortado.
        try:
            effective_max = agent.max_response_tokens or DEFAULT_MAX_RESPONSE_TOKENS
            stream = await self._call_llm(
                messages, temperature=agent.temperature, stream=True, timeout=LLM_CALL_TIMEOUT,
                thinking=thinking, max_tokens=effective_max, agent=agent,
            )
            buffer = ""
            saw_length_finish = False
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].finish_reason == "length":
                    saw_length_finish = True
                if chunk.choices and chunk.choices[0].delta.content:
                    token = chunk.choices[0].delta.content
                    buffer += token
                    yield {"event": "token", "data": token}

            # Post-procesamiento: si el modelo escribio [generate_chart ...] como texto,
            # ejecutar la herramienta y enviar el chart como tokens adicionales
            if buffer:
                parsed_tool, cleaned = self._parse_text_tool_call(buffer)
                if parsed_tool:
                    tool_name, tool_args = parsed_tool
                    logger.info(f"[Tool Fallback Final] Parsed text tool call in final response: {tool_name}({tool_args})")
                    result, attachment = await self._execute_tool(tool_name, tool_args, agent.id, user_id=user_id)
                    if attachment:
                        if tool_name in _DOC_TOOL_NAMES:
                            _document_generated = True
                        yield {
                            "event": "tool_result",
                            "data": json.dumps({
                                "name": tool_name,
                                "label": tool_name.replace("_", " ").title(),
                                "preview": result[:400], "chars": len(result),
                                "index": 0, "attachment": attachment,
                            }),
                        }
                    else:
                        yield {"event": "token", "data": "\n\n" + result}
            else:
                yield {"event": "token", "data": "[El agente no genero respuesta. Intenta reformular tu pregunta.]"}

            # Red de seguridad final: si la síntesis afirmó haber generado un
            # documento sin llamar la tool, forzar la generación real (botón).
            async for _ev in self._close_document_if_claimed(
                final_text=buffer, messages=messages, agent=agent,
                user_id=user_id, doc_tool_schemas=_doc_tool_schemas,
                already_generated=_document_generated,
                user_message=user_message,
                agent_is_legal=("derecho_rag" in (agent.tools or [])),
            ):
                yield _ev

            # Aviso visible en la respuesta cuando el LLM se quedó sin espacio.
            # El usuario antes veía "...DIA 4" cortado sin saber por qué; ahora
            # se le indica explícitamente que puede pedir continuación.
            if saw_length_finish:
                logger.warning(
                    f"[Orchestrator] {agent.id} stream TRUNCADO por max_tokens "
                    f"(={effective_max}). Considere subir max_response_tokens en el YAML."
                )
                yield {
                    "event": "token",
                    "data": (
                        f"\n\n_(Respuesta truncada al alcanzar el tope de {effective_max} "
                        f"tokens. Pídeme que continúe desde donde se cortó.)_"
                    ),
                }
        except Exception as e:
            logger.error(f"[Orchestrator] Error en respuesta final streaming: {e}", exc_info=True)
            yield {"event": "token", "data": f"[Error al generar respuesta: {str(e)[:100]}]"}

    async def _close_document_if_claimed(
        self,
        *,
        final_text: str,
        messages: list,
        agent: "AgentDefinition",
        user_id: str | None,
        doc_tool_schemas: list,
        already_generated: bool,
        user_message: str = "",
        agent_is_legal: bool = False,
    ) -> AsyncGenerator[dict, None]:
        """Red de seguridad del botón de descarga.

        Fuerza una generación real de documento (y emite el `tool_result` con el
        adjunto) en dos situaciones en que el usuario se queda sin botón:

        1. El modelo AFIRMÓ haber generado el documento (ej. "[DOCUMENTO
           GENERADO] … listo para descargar") pero NO llamó la herramienta.
        2. El usuario pidió EXPLÍCITAMENTE un Word descargable, el agente NO es
           jurídico (los jurídicos primero reúnen datos para la tutela) y la
           respuesta final no es una pregunta de aclaración.

        Best-effort: ante cualquier fallo no rompemos la respuesta ya entregada.
        """
        if already_generated or not doc_tool_schemas:
            return
        claimed = _claims_generated_document(final_text)
        explicit = (
            not agent_is_legal
            and _explicit_download_request(user_message)
            and not _looks_like_clarifying_question(final_text)
        )
        if not (claimed or explicit):
            return
        logger.info(
            f"[DocCloser] {agent.id} disparando red de seguridad del botón "
            f"(claimed={claimed}, explicit={explicit}) — forzando generación."
        )
        try:
            force_msgs = list(messages)
            # Adjuntar el borrador que el modelo ya redactó como texto, para que la
            # llamada forzada reutilice ese contenido en vez de regenerarlo.
            if final_text and final_text.strip():
                force_msgs.append({"role": "assistant", "content": final_text})
            force_msgs += [{
                "role": "system",
                "content": (
                    "ALERTA DE SISTEMA: afirmaste que el documento estaba listo para "
                    "descargar, pero NO llamaste la herramienta de generación, así que "
                    "el usuario NO recibió ningún archivo ni botón de descarga. "
                    "CORRÍGELO AHORA: llama `generar_documento` (o `generar_tutela` si "
                    "es una acción de tutela) con TODO el contenido del documento, "
                    "completo y bien estructurado en secciones. Responde ÚNICAMENTE con "
                    "la llamada a la herramienta, sin texto adicional."
                ),
            }]
            # Forzar la llamada. Preferimos tool_choice="required" (deja que el
            # modelo elija documento vs tutela); si el proveedor no lo soporta,
            # caemos a forzar el universal `generar_documento` por nombre.
            resp = None
            for _choice in ("required",
                            {"type": "function",
                             "function": {"name": "generar_documento"}}):
                try:
                    resp = await self._call_llm(
                        force_msgs,
                        tools=doc_tool_schemas,
                        tool_choice=_choice,
                        temperature=TOOL_TEMPERATURE,
                        stream=False,
                        agent=agent,
                        retries=2,  # resiliente a blips de conexión transitorios
                    )
                    break
                except Exception as e_choice:
                    logger.warning(
                        f"[DocCloser] tool_choice={_choice!r} rechazado ({e_choice}); "
                        f"probando fallback."
                    )
                    resp = None
            if resp is None:
                logger.warning(
                    f"[DocCloser] {agent.id}: la llamada forzada falló en todos los "
                    f"tool_choice; el usuario se queda sin botón."
                )
                return
            choice = resp.choices[0] if getattr(resp, "choices", None) else None
            message = getattr(choice, "message", None)
            tool_calls = getattr(message, "tool_calls", None) or []
            if not tool_calls:
                logger.warning(
                    f"[DocCloser] {agent.id}: el modelo no devolvió tool_call pese a "
                    f"tool_choice forzado; sin botón."
                )
            for tc in tool_calls:
                name = getattr(getattr(tc, "function", None), "name", "")
                if name not in _DOC_TOOL_NAMES:
                    continue
                try:
                    args = json.loads(tc.function.arguments or "{}")
                except (json.JSONDecodeError, TypeError):
                    continue
                result, attachment = await self._execute_tool(
                    name, args, agent.id, user_id=user_id or "",
                )
                if attachment:
                    logger.info(
                        f"[DocCloser] {agent.id} narró un documento sin llamar la tool; "
                        f"generación forzada vía {name} OK."
                    )
                    yield {
                        "event": "tool_result",
                        "data": json.dumps({
                            "name": name,
                            "label": name.replace("_", " ").title(),
                            "preview": result[:400],
                            "chars": len(result),
                            "index": 0,
                            "call_id": f"{name}_closer",
                            "attachment": attachment,
                        }),
                    }
                    return  # un documento basta
        except Exception as e:
            logger.warning(f"[DocCloser] no se pudo forzar generación de documento: {e}")
            return

    # ---- Quality Gate (Reflection Pattern) ----

    async def _quality_gate(
        self, agent: AgentDefinition, user_message: str, response: str,
    ) -> tuple[bool, str]:
        """
        Reflection Pattern: evalua la calidad de la respuesta y la refina si es necesario.
        Returns: (passed, improved_response_or_original)
        """
        if not response.strip():
            return True, response

        gate_prompt = (
            f"Eres un verificador de calidad para una plataforma de campana politica.\n"
            f"Evalua la respuesta del agente '{agent.name}' contra estos criterios:\n\n"
            f"CRITERIOS GENERALES:\n"
            f"1. PRECISION FACTUAL: Todos los datos tienen fuente citada? Hay afirmaciones sin respaldo?\n"
            f"2. COHERENCIA: La respuesta es logica y no se contradice?\n"
            f"3. COMPLETITUD: Responde completamente la pregunta del usuario?\n"
            f"4. ACCIONABILIDAD: Las recomendaciones son concretas y ejecutables?\n"
            f"5. FORMATO: Tiene estructura clara con secciones y fuentes?\n\n"
        )
        if agent.quality_criteria:
            gate_prompt += f"CRITERIOS ESPECIFICOS DEL AGENTE:\n{agent.quality_criteria}\n\n"

        gate_prompt += (
            "Responde con un JSON valido:\n"
            '{"score": 1-10, "issues": ["problemas encontrados"], '
            '"improvements": "version COMPLETA mejorada si score < 7, o string vacio si esta bien"}'
        )

        messages = [
            {"role": "system", "content": gate_prompt},
            {"role": "user", "content": (
                f"PREGUNTA DEL USUARIO: {user_message[:2000]}\n\n"
                f"RESPUESTA A EVALUAR:\n{response[:8000]}"
            )},
        ]

        try:
            result = await self._call_llm(
                messages, temperature=0.1, max_tokens=4096, stream=False, timeout=45,
            )
            raw = result.choices[0].message.content or ""
            raw = raw.strip()
            if raw.startswith("```"):
                raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
            evaluation = json.loads(raw)

            score = evaluation.get("score", 10)
            issues = evaluation.get("issues", [])
            improvements = evaluation.get("improvements", "")

            if issues:
                logger.info(f"[QualityGate] {agent.name}: score={score}, issues={issues[:3]}")

            if score < 7 and improvements and len(improvements) > 100:
                logger.info(f"[QualityGate] {agent.name}: refinando respuesta (score={score})")
                return False, improvements
            return True, response
        except Exception as e:
            logger.warning(f"[QualityGate] Error evaluando {agent.name}: {e}")
            return True, response  # Si falla, pasar la respuesta original

    # ---- Compactación del contexto multi-agente ----

    async def _compact_accumulated_context(
        self, ctx: str, *, target_chars: int = 32000,
    ) -> str:
        """Cuando `accumulated_context` cruza el cap (§2.3), resume las secciones
        más viejas en bullets y conserva las últimas intactas. Diferente a
        `_generate_handoff`: aquí compactamos lo ya compactado (resúmenes de
        múltiples agentes) sin perder la pregunta original ni hallazgos clave.

        Estrategia: dividir por marcador `\n\n## [` (cada agente arranca así),
        conservar las últimas N secciones que quepan en `target_chars/2`, y
        resumir el resto en una sola sección sintética al inicio.
        """
        sections = []
        marker = "\n\n## ["
        if marker in ctx:
            parts = ctx.split(marker)
            sections = [parts[0]] + [marker + p for p in parts[1:] if p]
        else:
            sections = [ctx]

        # Dejar pasar las últimas secciones que quepan en target/2.
        kept: list[str] = []
        budget = target_chars // 2
        for sec in reversed(sections):
            if sum(len(s) for s in kept) + len(sec) > budget:
                break
            kept.insert(0, sec)
        old_sections = sections[: len(sections) - len(kept)]
        if not old_sections:
            return ctx[:target_chars]  # nada para compactar; truncar duro

        old_text = "".join(old_sections)
        try:
            response = await self._call_llm(
                [
                    {"role": "system", "content": (
                        "Eres un compactador de hallazgos multi-agente. Resume el siguiente bloque "
                        "(salidas previas de agentes en el mismo turno) en máximo 1500 palabras. "
                        "FORMATO:\n"
                        "## [Resumen agentes previos]\n"
                        "DATOS CLAVE: bullets con fuente cuando exista.\n"
                        "HALLAZGOS: bullets concisos.\n"
                        "GAPS: lo que NO se pudo determinar.\n\n"
                        "REGLAS: NO inventes. Conserva nombres, fechas, números. Sin saludos."
                    )},
                    {"role": "user", "content": old_text[:24000]},
                ],
                temperature=0.2,
                max_tokens=2200,
                stream=False,
                timeout=30,
            )
            summary = (response.choices[0].message.content or "").strip()
            if not summary:
                return ctx[:target_chars]
            kept_text = "".join(kept)
            return f"{summary}\n{kept_text}"
        except Exception as e:
            logger.warning(f"[CompactCtx] LLM falló, truncando duro: {e}")
            return ctx[:target_chars]

    # ---- Handoff Estructurado ----

    async def _generate_handoff(self, agent: AgentDefinition, response: str) -> str:
        """Genera un resumen estructurado para pasar al siguiente agente en el pipeline."""
        if len(response) < 500:
            return response  # Respuestas cortas no necesitan resumen

        try:
            result = await self._call_llm(
                [
                    {"role": "system", "content": (
                        "Extrae los DATOS CLAVE de esta respuesta para el siguiente agente del pipeline. "
                        "Usa este formato:\n\n"
                        "DATOS VERIFICADOS (con fuente):\n- [dato]: [fuente]\n\n"
                        "DATOS SIN VERIFICAR:\n- [dato]\n\n"
                        "HALLAZGOS PRINCIPALES:\n- [hallazgo 1]\n- [hallazgo 2]\n\n"
                        "GAPS DE INFORMACION:\n- [que no se pudo determinar]\n\n"
                        "CONCLUSION: [1-2 oraciones]\n\n"
                        "Se conciso pero completo. Maximo 800 palabras."
                    )},
                    {"role": "user", "content": f"Respuesta del agente {agent.name}:\n\n{response[:8000]}"},
                ],
                temperature=0.2,
                max_tokens=2000,
                stream=False,
                timeout=30,
            )
            return result.choices[0].message.content or response[:4000]
        except Exception as e:
            logger.warning(f"[Handoff] Error generando resumen de {agent.name}: {e}")
            return response[:4000]  # Fallback: truncar
