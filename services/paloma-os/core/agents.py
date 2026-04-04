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
MAX_TOOL_ROUNDS = 3        # Maximo de rondas de tool calling por peticion
TOOL_CALL_TIMEOUT = 30     # Timeout por tool call individual (segundos)
LLM_CALL_TIMEOUT = 120     # Timeout por llamada al LLM (segundos)
TOOL_TEMPERATURE = 0.3     # Baja temperatura para tool calling (precision)
RESPONSE_TEMPERATURE = 0.7 # Temperatura normal para respuestas (creatividad)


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
CLASSIFICATION_MAX_TOKENS = 300   # JSON array con plan de agentes
DEFAULT_FALLBACK_AGENT = "cerebro_central"


class AgentOrchestrator:
    """
    Orquestador central: carga agentes, construye prompts con KB + memoria,
    llama al LLM, maneja tool-call loops y streaming.
    """

    def __init__(self, fallback_agent: str | None = None) -> None:
        self._agents: dict[str, AgentDefinition] = {}
        self._client: AsyncOpenAI = get_llm_client()
        self._kb: str = ""
        self._classification_prompt: str = ""
        self._fallback_agent: str = fallback_agent or DEFAULT_FALLBACK_AGENT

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

    def _build_classification_prompt(self) -> str:
        """Construye el prompt de clasificacion multi-agente (cacheado)."""
        lines = []
        for agent in self._agents.values():
            tools_str = ", ".join(agent.tools[:5]) if agent.tools else "ninguna"
            lines.append(f"- {agent.id}: {agent.name} — {agent.description} [tools: {tools_str}]")
        catalog = "\n".join(lines)
        return (
            "Eres un planificador de tareas para una plataforma de campana politica. "
            "Dado el mensaje del usuario, crea un PLAN de agentes que deben ejecutarse EN SECUENCIA.\n\n"
            "REGLAS:\n"
            "- Para preguntas simples o directas, usa SOLO 1 agente\n"
            "- Para tareas complejas que combinan investigacion + creacion/accion, usa 2-3 agentes\n"
            "- Orden: primero investigacion/analisis, luego creacion/accion\n"
            "- Cada agente recibe los resultados del anterior como contexto\n"
            "- La 'task' debe ser una instruccion clara y especifica para ese agente\n"
            "- Maximo 3 agentes por plan\n\n"
            f"AGENTES DISPONIBLES:\n{catalog}\n\n"
            "Responde UNICAMENTE con un JSON array valido, sin texto adicional:\n"
            '[{"agent_id": "<id>", "task": "<instruccion especifica>"}]'
        )

    async def classify_intent(
        self, user_message: str, history: list[dict] | None = None,
    ) -> list[dict]:
        """Clasifica el intent y retorna un plan de agentes [{agent_id, task}]."""
        messages = [
            {"role": "system", "content": self._classification_prompt},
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
                timeout=30,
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
    ) -> AsyncGenerator[dict, None]:
        """
        Chat unificado con pipeline multi-agente.
        Clasifica el intent, crea un plan de 1-3 agentes,
        y los ejecuta en secuencia pasando contexto acumulado.
        Soporta archivos adjuntos via file_context.
        """
        yield {"event": "thinking", "data": "Analizando tu mensaje..."}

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

        plan = await self.classify_intent(classification_message, history)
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

        accumulated_context = ""
        _MAX_CONTEXT_CHARS = 24000  # Limite para evitar exceder context window del LLM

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

            # Construir mensaje con contexto acumulado + archivos adjuntos
            parts = []
            if file_preamble:
                parts.append(file_preamble)
            if accumulated_context:
                # Truncar contexto si excede el limite, preservando secciones de cada agente
                if len(accumulated_context) > _MAX_CONTEXT_CHARS:
                    ctx = accumulated_context[-_MAX_CONTEXT_CHARS:]
                    # Intentar cortar en un limite de seccion de agente para no partir respuestas
                    section_start = ctx.find("\n\n[")
                    if section_start > 0 and section_start < 500:
                        ctx = ctx[section_start:]
                    ctx = "[NOTA: Contexto parcial — respuestas de agentes anteriores fueron resumidas por limite de espacio.]\n" + ctx
                else:
                    ctx = accumulated_context
                parts.append(f"CONTEXTO DE AGENTES ANTERIORES:\n{ctx}")
            parts.append(f"MENSAJE ORIGINAL DEL USUARIO: {user_message}")
            if total_steps > 1 or accumulated_context:
                parts.append(f"TU TAREA ESPECIFICA: {step['task']}")
            task_message = "\n\n".join(parts)

            # Ejecutar agente y colectar respuesta
            agent_response = ""
            async for evt in self.run_agent_stream(agent.id, task_message, history):
                if evt["event"] == "token":
                    agent_response += evt["data"]
                yield evt

            accumulated_context += f"\n\n[{agent.name}]:\n{agent_response}"

            if not is_last:
                yield {"event": "agent_completed", "data": json.dumps({
                    "agent_id": agent.id,
                    "agent_name": agent.name,
                })}

    async def _build_system_prompt(self, agent: AgentDefinition) -> str:
        """
        Construye el system prompt completo:
        KB de Paloma Valencia + prompt del agente + memorias del agente.
        """
        parts = []

        # 1. Knowledge base (contexto global sobre la candidata)
        if self._kb:
            parts.append(
                "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia):\n"
                + self._kb
            )

        # 2. Fecha y hora actual (critico para agentes astrologicos)
        from datetime import datetime
        import locale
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

        # 4. Memorias persistentes del agente
        mem_ctx = await get_memory_context(agent.id)
        if mem_ctx:
            parts.append(mem_ctx)

        # 5. Instrucciones de memoria (si el agente tiene herramienta de memoria)
        if "memory" in agent.tools:
            parts.append(
                "MEMORIA PERSISTENTE:\n"
                "Tienes la herramienta save_memory para guardar informacion importante que descubras. "
                "Usala cuando encuentres: hallazgos clave, datos relevantes, decisiones estrategicas, "
                "o alertas importantes. NO guardes informacion trivial ni repitas memorias existentes. "
                "Se selectivo y conciso."
            )

        # 6. Instrucciones de herramientas
        parts.append(
            "USO DE HERRAMIENTAS:\n"
            "Las herramientas se invocan via function calling de la API. "
            "NUNCA escribas invocaciones de herramientas como texto en tu respuesta "
            "(ej: NUNCA escribas '[generate_chart ...]' ni '[web_search ...]'). "
            "Simplemente llama la funcion cuando la necesites."
        )

        # 7. Instrucciones anti-alucinacion (CRITICO para precision)
        parts.append(
            "REGLAS DE PRECISION Y VERACIDAD (OBLIGATORIAS):\n"
            "1. NUNCA inventes datos, cifras, estadisticas, nombres, fechas o hechos. "
            "Si no tienes informacion verificada, di explicitamente: 'No tengo datos verificados sobre esto.'\n"
            "2. Cuando uses informacion de herramientas, CITA LA FUENTE: menciona el nombre de la herramienta "
            "y la fecha del dato (ej: 'Segun el monitor de noticias del 2026-03-28...').\n"
            "3. Si una herramienta retorna un error o no encuentra resultados, NO improvises una respuesta. "
            "Informa al usuario: 'La consulta no arrojo resultados' o 'Hubo un error al consultar [fuente].'\n"
            "4. Distingue claramente entre HECHOS verificados y OPINIONES o ANALISIS propios. "
            "Usa frases como 'Los datos muestran...' vs 'Mi analisis sugiere...'\n"
            "5. Si la informacion disponible es incompleta o desactualizada, advierte al usuario.\n"
            "6. NUNCA presentes resultados de herramientas que contengan mensajes de error "
            "(como 'timeout', 'Error ejecutando') como si fueran datos reales."
        )

        return "\n\n---\n\n".join(parts)

    async def _build_messages(
        self,
        agent: AgentDefinition,
        history: list[dict],
        user_message: str,
    ) -> list[ChatCompletionMessageParam]:
        """Construye el array de mensajes: [system, ...history, user]."""
        system_prompt = await self._build_system_prompt(agent)
        messages: list[ChatCompletionMessageParam] = [
            {"role": "system", "content": system_prompt}
        ]
        for msg in history:
            messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": user_message})
        return messages

    async def _call_llm(self, messages: list, tools: list | None = None,
                        temperature: float = RESPONSE_TEMPERATURE,
                        max_tokens: int = 4096,
                        stream: bool = False, timeout: float = LLM_CALL_TIMEOUT):
        """Llamada al LLM con timeout y retry."""
        kwargs = {
            "model": MODEL_NAME,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "stream": stream,
        }
        if tools:
            kwargs["tools"] = tools
        try:
            return await asyncio.wait_for(
                self._client.chat.completions.create(**kwargs),
                timeout=timeout,
            )
        except asyncio.TimeoutError:
            raise TimeoutError(f"LLM timeout despues de {timeout}s")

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
            "rag_search_news", "save_memory",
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
                    "Con base en esos resultados, responde a mi pregunta original. "
                    "Si necesitas mas informacion, usa otra herramienta."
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

            response = await self._call_llm(messages, temperature=RESPONSE_TEMPERATURE)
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
    ) -> AsyncGenerator[dict, None]:
        """
        Ejecucion streaming con multi-round tool calling.
        Eventos: thinking, tool_start, tool_result, token, error.
        """
        agent = self.get_agent(agent_id)
        if not agent:
            yield {"event": "error", "data": "Error: agente no encontrado."}
            return

        messages = await self._build_messages(agent, history or [], user_message)

        # Multi-round tool calling (non-streaming)
        tools_schema = get_tools_schema(agent.tools) if agent.tools else None
        if tools_schema:
            for round_num in range(MAX_TOOL_ROUNDS):
                yield {"event": "thinking", "data": f"Analizando y decidiendo herramientas (ronda {round_num+1})..."}

                try:
                    response = await self._call_llm(
                        messages, tools=tools_schema, temperature=TOOL_TEMPERATURE,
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

                tool_results = []
                for i, tc in enumerate(choice.message.tool_calls):
                    try:
                        args = json.loads(tc.function.arguments)
                    except (json.JSONDecodeError, TypeError):
                        yield {"event": "error", "data": f"JSON invalido en tool call: {tc.function.name}"}
                        continue

                    tool_label = tc.function.name.replace("_", " ").title()
                    args_preview = json.dumps(args, ensure_ascii=False)[:120]

                    yield {
                        "event": "tool_start",
                        "data": json.dumps({
                            "name": tc.function.name,
                            "label": tool_label,
                            "args": args_preview,
                            "index": i,
                        }),
                    }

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
                        }),
                    }
                    tool_results.append(f"### Resultado de {tc.function.name}:\n{result}")

                tool_context = "\n\n---\n\n".join(tool_results)
                messages.append({
                    "role": "assistant",
                    "content": f"He consultado herramientas (ronda {round_num+1}). Resultados:\n\n{tool_context}",
                })
                messages.append({
                    "role": "user",
                    "content": "Con base en esos resultados, responde a mi pregunta. Si necesitas mas datos, usa otra herramienta.",
                })

            yield {"event": "thinking", "data": "Generando respuesta final..."}

        # Instruccion final: no intentar usar herramientas en la respuesta
        # porque la respuesta final se genera SIN tools habilitadas
        messages.append({
            "role": "system",
            "content": (
                "GENERA TU RESPUESTA FINAL. Ya NO tienes acceso a herramientas. "
                "PROHIBIDO escribir invocaciones como [generate_chart ...] o [web_search ...]. "
                "Si las herramientas ya generaron graficas (bloques ```chart-json```), "
                "INCLUYE esos bloques tal cual en tu respuesta para que se rendericen. "
                "NO los reescribas ni crees nuevos. Solo copia los bloques chart-json existentes."
            ),
        })

        # Streaming de respuesta final
        try:
            stream = await self._call_llm(
                messages, temperature=RESPONSE_TEMPERATURE, stream=True, timeout=LLM_CALL_TIMEOUT,
            )
            buffer = ""
            async for chunk in stream:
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
                    # Enviar el resultado del chart como tokens adicionales
                    yield {"event": "token", "data": "\n\n" + result}
        except Exception as e:
            yield {"event": "error", "data": f"Error generando respuesta: {e}"}
