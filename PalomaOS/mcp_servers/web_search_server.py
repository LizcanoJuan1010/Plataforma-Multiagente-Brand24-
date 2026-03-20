"""
MCP Server: Web Search
Busqueda web via DuckDuckGo (no requiere API key).
Ejecuta como subproceso via transporte stdio.
"""
from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import Tool, TextContent

app = Server("web-search")


@app.list_tools()
async def list_tools() -> list[Tool]:
    return [
        Tool(
            name="web_search",
            description=(
                "Busca en internet usando DuckDuckGo. Util para tendencias, "
                "noticias, verificacion de hechos y analisis de opinion publica."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "La consulta de busqueda",
                    },
                    "max_results": {
                        "type": "integer",
                        "description": "Numero maximo de resultados (default: 5)",
                        "default": 5,
                    },
                },
                "required": ["query"],
            },
        ),
    ]


@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[TextContent]:
    if name == "web_search":
        query = arguments["query"]
        max_results = arguments.get("max_results", 5)
        try:
            from duckduckgo_search import DDGS
            with DDGS() as ddgs:
                results = list(ddgs.text(query, max_results=max_results))
            if not results:
                return [TextContent(type="text", text="No se encontraron resultados.")]
            formatted = []
            for r in results:
                formatted.append(
                    f"**{r['title']}**\n{r['body']}\nURL: {r['href']}\n"
                )
            return [TextContent(type="text", text="\n---\n".join(formatted))]
        except ImportError:
            return [TextContent(
                type="text",
                text="Error: paquete 'duckduckgo-search' no instalado. Ejecuta: pip install duckduckgo-search",
            )]
        except Exception as e:
            return [TextContent(type="text", text=f"Error en busqueda: {str(e)}")]

    return [TextContent(type="text", text=f"Herramienta desconocida: {name}")]


async def main():
    async with stdio_server() as (read, write):
        await app.run(read, write, app.create_initialization_options())


if __name__ == "__main__":
    import asyncio
    asyncio.run(main())
