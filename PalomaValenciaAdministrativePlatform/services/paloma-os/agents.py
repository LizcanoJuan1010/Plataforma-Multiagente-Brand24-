"""
PalomaOS - Orquestador de Agentes.
Carga definiciones de agentes desde YAML, construye prompts con KB + memoria,
enruta tool calls y gestiona el flujo de conversacion.
"""
import json
import yaml
from dataclasses import dataclass
from typing import AsyncGenerator

from openai import AsyncOpenAI
from openai.types.chat import ChatCompletionMessageParam

from config import AGENTS_DIR, DOCS_DIR, MODEL_NAME, get_llm_client
from tools import get_tools_schema, call_tool
from memory import get_memory_context
from event_bus import emit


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
    quick_actions: list[dict]
    system_prompt: str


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
        print(f"[KB] Base de conocimiento cargada ({len(_knowledge_base)} chars)")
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
                quick_actions=data.get("quick_actions", []),
                system_prompt=data.get("system_prompt", ""),
            )
            self._agents[agent.id] = agent
            print(f"[Agente] {agent.name} cargado ({len(agent.tools)} tools)")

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

    async def _resolve_tools(
        self,
        agent: AgentDefinition,
        messages: list,
        max_rounds: int = 3,
    ) -> list:
        """
        Resuelve tool calls en multiples rondas: pregunta al LLM si necesita
        herramientas, ejecuta las que pida, y repite hasta max_rounds.
        Compatible con DeepSeek (evita role:tool que DeepSeek no maneja bien).
        """
        tools_schema = get_tools_schema(agent.tools) if agent.tools else None
        if not tools_schema:
            return messages

        for round_num in range(max_rounds):
            response = await self._client.chat.completions.create(
                model=MODEL_NAME,
                messages=messages,
                tools=tools_schema,
                temperature=0.7,
                max_tokens=4096,
            )
            choice = response.choices[0]

            if not (choice.message.tool_calls and len(choice.message.tool_calls) > 0):
                # No quiso usar tools, devolver mensajes + su respuesta
                if choice.message.content:
                    messages.append({"role": "assistant", "content": choice.message.content})
                return messages

            # Ejecutar todas las tools solicitadas en esta ronda
            tool_results = []
            for tc in choice.message.tool_calls:
                args = json.loads(tc.function.arguments)
                print(f"[Tool R{round_num+1}] {tc.function.name}({args})")
                emit("tool_start", {"agent_id": agent.id, "tool_name": tc.function.name, "args_preview": json.dumps(args, ensure_ascii=False)[:120]})
                result = await call_tool(tc.function.name, args, agent_id=agent.id)
                emit("tool_end", {"agent_id": agent.id, "tool_name": tc.function.name, "result_len": len(result)})
                tool_results.append(f"### Resultado de {tc.function.name}:\n{result}")

            tool_context = "\n\n---\n\n".join(tool_results)
            messages.append({
                "role": "assistant",
                "content": f"He consultado las herramientas. Resultados:\n\n{tool_context}",
            })

            if round_num < max_rounds - 1:
                # Intermediate round: let the model decide if it needs more tools
                messages.append({
                    "role": "user",
                    "content": "Con base en esos resultados, decide si necesitas consultar mas herramientas o si ya tienes suficiente informacion para responder.",
                })
            else:
                # Final round: ask for the answer
                messages.append({
                    "role": "user",
                    "content": "Con base en toda la informacion recopilada, responde de forma completa y estructurada a mi pregunta original.",
                })

        return messages

    async def run_agent(
        self,
        agent_id: str,
        user_message: str,
        history: list[dict] | None = None,
    ) -> str:
        """Ejecucion no-streaming: llama al LLM, maneja tool calls."""
        agent = self.get_agent(agent_id)
        if not agent:
            return f"Error: agente '{agent_id}' no encontrado."

        emit("agent_start", {"agent_id": agent_id, "agent_name": agent.name, "division": agent.division})
        messages = await self._build_messages(agent, history or [], user_message)

        # Resolver tools si el agente las tiene
        messages = await self._resolve_tools(agent, messages)

        # Respuesta final (sin tools)
        response = await self._client.chat.completions.create(
            model=MODEL_NAME,
            messages=messages,
            temperature=0.7,
            max_tokens=4096,
        )
        content = response.choices[0].message.content or ""
        emit("agent_end", {"agent_id": agent_id, "agent_name": agent.name, "tokens": len(content)})
        return content

    async def run_agent_stream(
        self,
        agent_id: str,
        user_message: str,
        history: list[dict] | None = None,
    ) -> AsyncGenerator[dict, None]:
        """
        Ejecucion streaming: yield dicts con tipo de evento.
        Eventos: thinking, tool_start, tool_result, token, error.
        """
        agent = self.get_agent(agent_id)
        if not agent:
            yield {"event": "token", "data": "Error: agente no encontrado."}
            return

        emit("agent_start", {"agent_id": agent_id, "agent_name": agent.name, "division": agent.division})
        messages = await self._build_messages(agent, history or [], user_message)

        # Resolver tools (non-streaming, up to 3 rounds)
        tools_schema = get_tools_schema(agent.tools) if agent.tools else None
        max_tool_rounds = 3
        tool_index_counter = 0

        if tools_schema:
            for round_num in range(max_tool_rounds):
                yield {"event": "thinking", "data": f"Analizando consulta y decidiendo herramientas..."}

                response = await self._client.chat.completions.create(
                    model=MODEL_NAME,
                    messages=messages,
                    tools=tools_schema,
                    temperature=0.7,
                    max_tokens=4096,
                )
                choice = response.choices[0]

                if not (choice.message.tool_calls and len(choice.message.tool_calls) > 0):
                    # No more tools needed
                    if choice.message.content:
                        messages.append({"role": "assistant", "content": choice.message.content})
                    break

                tool_results = []
                for tc in choice.message.tool_calls:
                    args = json.loads(tc.function.arguments)
                    tool_label = tc.function.name.replace("_", " ").title()
                    args_preview = json.dumps(args, ensure_ascii=False)[:120]

                    yield {
                        "event": "tool_start",
                        "data": json.dumps({
                            "name": tc.function.name,
                            "label": tool_label,
                            "args": args_preview,
                            "index": tool_index_counter,
                        }),
                    }

                    print(f"[Tool R{round_num+1}] {tc.function.name}({args})")
                    emit("tool_start", {"agent_id": agent.id, "tool_name": tc.function.name, "args_preview": args_preview})
                    result = await call_tool(tc.function.name, args, agent_id=agent.id)
                    emit("tool_end", {"agent_id": agent.id, "tool_name": tc.function.name, "result_len": len(result)})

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
                            "index": tool_index_counter,
                        }),
                    }

                    tool_results.append(f"### Resultado de {tc.function.name}:\n{result}")
                    tool_index_counter += 1

                tool_context = "\n\n---\n\n".join(tool_results)
                messages.append({
                    "role": "assistant",
                    "content": f"He consultado las herramientas. Resultados:\n\n{tool_context}",
                })

                if round_num < max_tool_rounds - 1:
                    messages.append({
                        "role": "user",
                        "content": "Con base en esos resultados, decide si necesitas consultar mas herramientas o si ya tienes suficiente informacion para responder.",
                    })
                else:
                    messages.append({
                        "role": "user",
                        "content": "Con base en toda la informacion recopilada, responde de forma completa a mi pregunta original.",
                    })

            yield {"event": "thinking", "data": "Generando respuesta con la informacion obtenida..."}

        # Streaming final (sin tools)
        stream = await self._client.chat.completions.create(
            model=MODEL_NAME,
            messages=messages,
            temperature=0.7,
            max_tokens=4096,
            stream=True,
        )
        async for chunk in stream:
            if chunk.choices and chunk.choices[0].delta.content:
                yield {"event": "token", "data": chunk.choices[0].delta.content}
        emit("agent_end", {"agent_id": agent_id, "agent_name": agent.name})
