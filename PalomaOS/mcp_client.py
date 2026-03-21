"""
PalomaOS - MCP Client Manager.
Gestiona conexiones a MCP servers (stdio transport), descubre herramientas
y provee una interfaz unificada para los agentes.
"""
import asyncio
from dataclasses import dataclass, field
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


@dataclass
class MCPServerConfig:
    """Configuracion de un MCP server."""
    name: str
    command: str
    args: list[str]
    env: dict[str, str] | None = None


@dataclass
class MCPTool:
    """Herramienta descubierta de un MCP server."""
    server_name: str
    name: str
    description: str
    input_schema: dict


class MCPManager:
    """
    Gestiona el ciclo de vida de conexiones a MCP servers.
    Descubre herramientas y las expone en formato OpenAI function-calling.
    """

    def __init__(self) -> None:
        self._server_configs: dict[str, MCPServerConfig] = {}
        self._sessions: dict[str, ClientSession] = {}
        self._tools: dict[str, MCPTool] = {}
        self._contexts: list[Any] = []

    def register_server(self, config: MCPServerConfig) -> None:
        """Registra la configuracion de un MCP server (llamar antes de connect_all)."""
        self._server_configs[config.name] = config

    async def connect_all(self, timeout: float = 15.0) -> None:
        """Conecta a todos los MCP servers registrados y descubre sus herramientas."""
        for name, config in self._server_configs.items():
            try:
                await asyncio.wait_for(
                    self._connect_server(name, config),
                    timeout=timeout,
                )
                print(f"[MCP] Servidor '{name}' conectado correctamente.")
            except asyncio.TimeoutError:
                print(f"[MCP] Timeout conectando servidor '{name}' ({timeout}s)")
            except Exception as e:
                print(f"[MCP] Error conectando servidor '{name}': {e}")

    async def _connect_server(self, name: str, config: MCPServerConfig) -> None:
        """Conecta a un MCP server via stdio, inicializa sesion y descubre tools."""
        server_params = StdioServerParameters(
            command=config.command,
            args=config.args,
            env=config.env,
        )
        stdio_ctx = stdio_client(server_params)
        read_stream, write_stream = await stdio_ctx.__aenter__()
        self._contexts.append(stdio_ctx)

        session = ClientSession(read_stream, write_stream)
        await session.initialize()
        self._sessions[name] = session

        # Descubrir herramientas
        tools_result = await session.list_tools()
        for tool in tools_result.tools:
            mcp_tool = MCPTool(
                server_name=name,
                name=tool.name,
                description=tool.description or "",
                input_schema=tool.inputSchema if hasattr(tool, "inputSchema") else {},
            )
            self._tools[tool.name] = mcp_tool

    def get_tools_for_agent(self, tool_server_names: list[str]) -> list[MCPTool]:
        """Retorna las herramientas MCP que pertenecen a los servidores especificados."""
        return [
            tool for tool in self._tools.values()
            if tool.server_name in tool_server_names
        ]

    def get_openai_tools_schema(self, tool_server_names: list[str]) -> list[dict]:
        """Convierte herramientas MCP al formato OpenAI function-calling."""
        tools = self.get_tools_for_agent(tool_server_names)
        return [
            {
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.input_schema,
                },
            }
            for tool in tools
        ]

    async def call_tool(self, tool_name: str, arguments: dict) -> str:
        """Invoca una herramienta en el MCP server correspondiente."""
        tool = self._tools.get(tool_name)
        if not tool:
            return f"Error: herramienta '{tool_name}' no encontrada."
        session = self._sessions.get(tool.server_name)
        if not session:
            return f"Error: servidor MCP '{tool.server_name}' no conectado."
        result = await session.call_tool(tool_name, arguments=arguments)
        texts = []
        for block in result.content:
            if hasattr(block, "text"):
                texts.append(block.text)
        return "\n".join(texts) if texts else str(result)

    async def shutdown(self) -> None:
        """Cierra todas las conexiones MCP."""
        for ctx in self._contexts:
            try:
                await ctx.__aexit__(None, None, None)
            except Exception:
                pass
        self._sessions.clear()
        self._tools.clear()
        self._contexts.clear()
