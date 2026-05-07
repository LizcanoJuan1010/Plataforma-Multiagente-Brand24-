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
        for yaml_path in sorted(target_dir.glob("*.yaml")):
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
        for msg in (history or [])[-3:]:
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
        _MAX_CONTEXT_CHARS = 48000  # Limite aumentado para mas contexto entre agentes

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
                # Truncar contexto si excede el limite, preservando secciones de cada agente
                if len(accumulated_context) > _MAX_CONTEXT_CHARS:
                    ctx = accumulated_context[-_MAX_CONTEXT_CHARS:]
                    section_start = ctx.find("\n\n## [")
                    if section_start > 0 and section_start < 500:
                        ctx = ctx[section_start:]
                    ctx = "[NOTA: Contexto parcial — respuestas de agentes anteriores fueron resumidas.]\n" + ctx
                else:
                    ctx = accumulated_context
                parts.append(f"CONTEXTO DE AGENTES ANTERIORES:\n{ctx}")
            parts.append(f"MENSAJE ORIGINAL DEL USUARIO: {user_message}")
            if total_steps > 1 or accumulated_context:
                parts.append(f"TU TAREA ESPECIFICA: {step['task']}")
            task_message = "\n\n".join(parts)

            # Ejecutar agente y colectar respuesta
            agent_response = ""
            async for evt in self.run_agent_stream(
                agent.id, task_message, history,
                kb_filter=kb_filter,
                roles_context=roles_context,
                thinking=thinking,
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
    ) -> str:
        """
        Construye el system prompt completo:
        KB selectiva + prompt del agente + bloques de calidad + memorias.
        """
        parts = []

        # 1. Knowledge base SELECTIVA (solo archivos relevantes para este agente)
        # Aplicar filtro de KB del usuario si existe (pasado por request, no state global)
        if agent.knowledge_files:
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
                    "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia):\n"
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
                        "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia):\n"
                        + "\n\n".join(kb_parts)
                    )
            else:
                parts.append(
                    "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia):\n"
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

        # 9. Memorias persistentes del agente
        mem_ctx = await get_memory_context(agent.id)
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
    ) -> list[ChatCompletionMessageParam]:
        """Construye el array de mensajes: [system, ...history, user]."""
        system_prompt = await self._build_system_prompt(
            agent, kb_filter=kb_filter, roles_context=roles_context,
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
                        thinking: bool = False):
        """Llamada al LLM con timeout + retry automático en errores transientes.
        Retries: 1 (original) + 1 reintento = 2 intentos totales por defecto.

        thinking: Solo aplica a modelos deepseek-v4-*. Activa razonamiento
        interno (más latencia, más reasoning_tokens). Default False preserva
        costo/latencia anterior (V3.2/non-thinking)."""
        kwargs = {
            "model": MODEL_NAME,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if tools:
            kwargs["tools"] = tools

        # V4 thinking control: solo cuando hablamos directo con deepseek-v4-*.
        # El alias legacy "deepseek-chat" no acepta este parámetro.
        if MODEL_NAME.startswith("deepseek-v4-"):
            kwargs["extra_body"] = {
                "thinking": {"type": "enabled" if thinking else "disabled"}
            }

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

    async def _execute_tool(self, name: str, args: dict, agent_id: str) -> str:
        """Ejecuta una tool con timeout. Los errores se marcan claramente para que el LLM no los confunda con datos."""
        try:
            result = await asyncio.wait_for(
                call_tool(name, args, agent_id=agent_id),
                timeout=TOOL_CALL_TIMEOUT,
            )
            return result
        except asyncio.TimeoutError:
            return (
                f"[ERROR_HERRAMIENTA] La herramienta '{name}' no respondio en {TOOL_CALL_TIMEOUT}s. "
                f"NO hay datos disponibles de esta consulta. No inventes una respuesta basada en este error."
            )
        except Exception as e:
            return (
                f"[ERROR_HERRAMIENTA] Fallo al ejecutar '{name}': {e}. "
                f"NO hay datos disponibles de esta consulta. No inventes una respuesta basada en este error."
            )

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
                    result = await self._execute_tool(tool_name, tool_args, agent.id)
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
                    tool_results.append(f"### Error en {tc.function.name}:\nArgumentos JSON invalidos: {tc.function.arguments}")
                    continue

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
                result = await self._execute_tool(tc.function.name, args, agent.id)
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
    ) -> str:
        """
        Ejecucion no-streaming del orquestador multi-agente.
        Consume run_orchestrator_stream() y colecta todos los tokens en un string.
        Ideal para canales sin streaming (Telegram, WhatsApp).
        """
        tokens: list[str] = []
        async for evt in self.run_orchestrator_stream(user_message, history, file_context):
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
    ) -> str:
        """Ejecucion no-streaming con multi-round tool calling y timeouts."""
        agent = self.get_agent(agent_id)
        if not agent:
            return f"Error: agente '{agent_id}' no encontrado."

        messages = await self._build_messages(agent, history or [], user_message)

        try:
            messages = await self._resolve_tools(agent, messages)

            response = await self._call_llm(
                messages, temperature=agent.temperature,
                max_tokens=agent.max_response_tokens or DEFAULT_MAX_RESPONSE_TOKENS,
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
    ) -> AsyncGenerator[dict, None]:
        """
        Ejecucion streaming con multi-round tool calling.
        Eventos: thinking, tool_start, tool_result, token, error.
        """
        agent = self.get_agent(agent_id)
        if not agent:
            yield {"event": "error", "data": "Error: agente no encontrado."}
            return

        messages = await self._build_messages(
            agent, history or [], user_message,
            kb_filter=kb_filter, roles_context=roles_context,
        )

        # Multi-round tool calling (non-streaming)
        tools_schema = get_tools_schema(agent.tools) if agent.tools else None
        if tools_schema:
            for round_num in range(MAX_TOOL_ROUNDS):
                is_last_round = (round_num + 1 >= MAX_TOOL_ROUNDS)
                yield {"event": "thinking", "data": json.dumps({"message": f"Consultando herramientas (ronda {round_num+1}/{MAX_TOOL_ROUNDS})...", "type": "tool_calling", "round": round_num+1, "max_rounds": MAX_TOOL_ROUNDS})}
                await asyncio.sleep(0)  # Flush thinking antes de LLM call

                try:
                    # En la ULTIMA ronda no exponer tools al LLM: forzar respuesta de texto
                    response = await self._call_llm(
                        messages,
                        tools=None if is_last_round else tools_schema,
                        temperature=TOOL_TEMPERATURE,
                        thinking=thinking,
                    )
                except TimeoutError:
                    yield {"event": "error", "data": "Timeout contactando al LLM."}
                    return
                except Exception as e:
                    yield {"event": "error", "data": f"Error LLM: {e}"}
                    return

                choice = response.choices[0]
                if not (choice.message.tool_calls and len(choice.message.tool_calls) > 0):
                    content = choice.message.content or ""
                    # Fallback: detectar tool calls escritas como texto
                    parsed_tool, cleaned = self._parse_text_tool_call(content)
                    if parsed_tool:
                        tool_name, tool_args = parsed_tool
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
                        result = await self._execute_tool(tool_name, tool_args, agent.id)
                        result_preview = result[:400].replace("\n", " ")
                        if len(result) > 400:
                            result_preview += "..."
                        yield {
                            "event": "tool_result",
                            "data": json.dumps({
                                "name": tool_name, "label": tool_label,
                                "preview": result_preview, "chars": len(result), "index": 0,
                            }),
                        }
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
                    # LLM decided not to use tools — emit content directly
                    if content:
                        chunk_size = 12
                        for i in range(0, len(content), chunk_size):
                            yield {"event": "token", "data": content[i:i + chunk_size]}
                            await asyncio.sleep(0)  # Flush SSE para que el frontend reciba tokens progresivamente
                        return  # Skip the separate final streaming call
                    break

                tool_results = []
                for i, tc in enumerate(choice.message.tool_calls):
                    try:
                        args = json.loads(tc.function.arguments)
                    except (json.JSONDecodeError, TypeError):
                        yield {"event": "error", "data": f"JSON invalido en tool call: {tc.function.name}"}
                        continue

                    tool_label = tc.function.name.replace("_", " ").title()
                    args_preview = json.dumps(args, ensure_ascii=False)[:120]
                    call_id = getattr(tc, 'id', None) or f"{tc.function.name}_{round_num}_{i}"

                    yield {
                        "event": "tool_start",
                        "data": json.dumps({
                            "name": tc.function.name,
                            "label": tool_label,
                            "args": args_preview,
                            "index": i,
                            "call_id": call_id,
                        }),
                    }
                    await asyncio.sleep(0)  # Flush tool_start antes de ejecutar

                    result = await self._execute_tool(tc.function.name, args, agent.id)
                    result_preview = result[:400].replace("\n", " ")
                    if len(result) > 400:
                        result_preview += "..."

                    yield {
                        "event": "tool_result",
                        "data": json.dumps({
                            "name": tc.function.name,
                            "label": tool_label,
                            "preview": result_preview,
                            "chars": len(result),
                            "index": i,
                            "call_id": call_id,
                        }),
                    }
                    tool_results.append(f"[{tc.function.name}]\n{result}")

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

                is_last_round = (round_num + 1 >= MAX_TOOL_ROUNDS)
                rounds_left = MAX_TOOL_ROUNDS - (round_num + 1)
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
                thinking=thinking, max_tokens=effective_max,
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
                    result = await self._execute_tool(tool_name, tool_args, agent.id)
                    yield {"event": "token", "data": "\n\n" + result}
            else:
                yield {"event": "token", "data": "[El agente no genero respuesta. Intenta reformular tu pregunta.]"}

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
