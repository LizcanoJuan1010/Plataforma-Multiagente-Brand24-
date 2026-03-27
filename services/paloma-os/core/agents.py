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


class AgentOrchestrator:
    """
    Orquestador central: carga agentes, construye prompts con KB + memoria,
    llama al LLM, maneja tool-call loops y streaming.
    """

    def __init__(self) -> None:
        self._agents: dict[str, AgentDefinition] = {}
        self._client: AsyncOpenAI = get_llm_client()
        self._kb: str = ""

    def load_agents(self) -> None:
        """Carga todos los archivos YAML de agentes y la KB."""
        self._kb = _load_knowledge_base()
        for yaml_path in sorted(AGENTS_DIR.glob("*.yaml")):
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

        # 2. System prompt especifico del agente
        parts.append(agent.system_prompt)

        # 3. Memorias persistentes del agente
        mem_ctx = await get_memory_context(agent.id)
        if mem_ctx:
            parts.append(mem_ctx)

        # 4. Instrucciones de memoria (si el agente tiene herramienta de memoria)
        if "memory" in agent.tools:
            parts.append(
                "MEMORIA PERSISTENTE:\n"
                "Tienes la herramienta save_memory para guardar informacion importante que descubras. "
                "Usala cuando encuentres: hallazgos clave, datos relevantes, decisiones estrategicas, "
                "o alertas importantes. NO guardes informacion trivial ni repitas memorias existentes. "
                "Se selectivo y conciso."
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
                        stream: bool = False, timeout: float = LLM_CALL_TIMEOUT):
        """Llamada al LLM con timeout y retry."""
        kwargs = {
            "model": MODEL_NAME,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": 4096,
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
        """Ejecuta una tool con timeout."""
        try:
            return await asyncio.wait_for(
                call_tool(name, args, agent_id=agent_id),
                timeout=TOOL_CALL_TIMEOUT,
            )
        except asyncio.TimeoutError:
            return f"Error: timeout ejecutando {name} ({TOOL_CALL_TIMEOUT}s)"
        except Exception as e:
            return f"Error ejecutando {name}: {e}"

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
                if choice.message.content:
                    messages.append({"role": "assistant", "content": choice.message.content})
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
                    if choice.message.content:
                        messages.append({"role": "assistant", "content": choice.message.content})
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
                    result_preview = result[:200].replace("\n", " ")
                    if len(result) > 200:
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

        # Streaming de respuesta final
        try:
            stream = await self._call_llm(
                messages, temperature=RESPONSE_TEMPERATURE, stream=True, timeout=LLM_CALL_TIMEOUT,
            )
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield {"event": "token", "data": chunk.choices[0].delta.content}
        except Exception as e:
            yield {"event": "error", "data": f"Error generando respuesta: {e}"}
