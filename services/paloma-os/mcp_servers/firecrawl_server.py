"""
MCP Server: Firecrawl
Web scraping avanzado via Firecrawl API (https://docs.firecrawl.dev).
Expone 4 herramientas: scrape, search, extract, map.
Ejecuta como subproceso via transporte stdio.
"""
import asyncio
import json
import os
import sys
from pathlib import Path

# Add parent dir to path for config access
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import Tool, TextContent

import httpx

app = Server("firecrawl")

# Soporta self-hosted (sin key) y cloud (con key)
FIRECRAWL_BASE_URL = os.getenv("FIRECRAWL_URL", "http://localhost:3002/v1")
FIRECRAWL_API_KEY = os.getenv("FIRECRAWL_API_KEY", "")
MAX_RESPONSE_CHARS = 4000


def _get_headers() -> dict:
    """Headers para Firecrawl (self-hosted o cloud)."""
    headers = {"Content-Type": "application/json"}
    if FIRECRAWL_API_KEY:
        headers["Authorization"] = f"Bearer {FIRECRAWL_API_KEY}"
    return headers


def _truncate(text: str, max_chars: int = MAX_RESPONSE_CHARS) -> str:
    """Trunca texto largo para caber en contexto del LLM."""
    if len(text) <= max_chars:
        return text
    return text[:max_chars] + f"\n\n... [truncado, {len(text)} chars totales]"


# ---- Tool definitions ----

@app.list_tools()
async def list_tools() -> list[Tool]:
    return [
        Tool(
            name="firecrawl_scrape",
            description=(
                "Scrapea una URL y retorna el contenido limpio en markdown. "
                "Util para leer articulos, paginas gubernamentales, portales de noticias."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "URL a scrapear",
                    },
                    "formats": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Formatos deseados: markdown, html, links",
                        "default": ["markdown"],
                    },
                },
                "required": ["url"],
            },
        ),
        Tool(
            name="firecrawl_search",
            description=(
                "Busca en la web y retorna contenido completo de las paginas encontradas. "
                "Mas potente que DuckDuckGo porque retorna el texto completo, no solo snippets."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Consulta de busqueda",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero de resultados (default: 5)",
                        "default": 5,
                    },
                },
                "required": ["query"],
            },
        ),
        Tool(
            name="firecrawl_extract",
            description=(
                "Extrae datos estructurados de una pagina web usando un schema. "
                "Util para extraer datos de portales gubernamentales, tablas de contratos, etc."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "URL de la pagina",
                    },
                    "prompt": {
                        "type": "string",
                        "description": "Instruccion de que datos extraer",
                    },
                },
                "required": ["url", "prompt"],
            },
        ),
        Tool(
            name="firecrawl_map",
            description=(
                "Obtiene todas las URLs de un sitio web. "
                "Util para descubrir contenido en portales gubernamentales o sitios de noticias."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "URL base del sitio",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Maximo de URLs a retornar",
                        "default": 50,
                    },
                },
                "required": ["url"],
            },
        ),
    ]


# ---- Tool implementations ----

@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[TextContent]:

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:

            if name == "firecrawl_scrape":
                url = arguments["url"]
                formats = arguments.get("formats", ["markdown"])
                resp = await client.post(
                    f"{FIRECRAWL_BASE_URL}/scrape",
                    headers=_get_headers(),
                    json={"url": url, "formats": formats},
                )
                resp.raise_for_status()
                data = resp.json()

                # Extract content from response
                result_data = data.get("data", {})
                content_parts = []
                if result_data.get("markdown"):
                    content_parts.append(result_data["markdown"])
                elif result_data.get("html"):
                    content_parts.append(result_data["html"])
                if result_data.get("metadata", {}).get("title"):
                    content_parts.insert(0, f"# {result_data['metadata']['title']}\n")
                if result_data.get("metadata", {}).get("sourceURL"):
                    content_parts.insert(0, f"Fuente: {result_data['metadata']['sourceURL']}\n")

                text = "\n".join(content_parts) if content_parts else json.dumps(data, ensure_ascii=False, indent=2)
                return [TextContent(type="text", text=_truncate(text))]

            elif name == "firecrawl_search":
                query = arguments["query"]
                limit = arguments.get("limit", 5)
                resp = await client.post(
                    f"{FIRECRAWL_BASE_URL}/search",
                    headers=_get_headers(),
                    json={"query": query, "limit": limit},
                )
                resp.raise_for_status()
                data = resp.json()

                results = data.get("data", [])
                if not results:
                    return [TextContent(type="text", text=f"Sin resultados para: '{query}'")]

                parts = [f"## Busqueda Firecrawl: '{query}' ({len(results)} resultados)\n"]
                for i, item in enumerate(results, 1):
                    title = item.get("metadata", {}).get("title", "Sin titulo")
                    url = item.get("metadata", {}).get("sourceURL", item.get("url", ""))
                    markdown = item.get("markdown", "")[:800]
                    parts.append(f"### {i}. {title}\nURL: {url}\n{markdown}")

                text = "\n\n---\n\n".join(parts)
                return [TextContent(type="text", text=_truncate(text))]

            elif name == "firecrawl_extract":
                url = arguments["url"]
                prompt = arguments["prompt"]
                resp = await client.post(
                    f"{FIRECRAWL_BASE_URL}/extract",
                    headers=_get_headers(),
                    json={"url": url, "prompt": prompt},
                )
                resp.raise_for_status()
                data = resp.json()

                result_data = data.get("data", {})
                text = json.dumps(result_data, ensure_ascii=False, indent=2) if result_data else json.dumps(data, ensure_ascii=False, indent=2)
                return [TextContent(type="text", text=_truncate(f"## Datos extraidos de {url}\n\n{text}"))]

            elif name == "firecrawl_map":
                url = arguments["url"]
                limit = arguments.get("limit", 50)
                resp = await client.post(
                    f"{FIRECRAWL_BASE_URL}/map",
                    headers=_get_headers(),
                    json={"url": url, "limit": limit},
                )
                resp.raise_for_status()
                data = resp.json()

                links = data.get("links", data.get("data", []))
                if not links:
                    return [TextContent(type="text", text=f"No se encontraron URLs en: {url}")]

                parts = [f"## Mapa del sitio: {url} ({len(links)} URLs)\n"]
                for link in links:
                    if isinstance(link, str):
                        parts.append(f"- {link}")
                    elif isinstance(link, dict):
                        parts.append(f"- {link.get('url', str(link))}")

                text = "\n".join(parts)
                return [TextContent(type="text", text=_truncate(text))]

            else:
                return [TextContent(type="text", text=f"Herramienta desconocida: {name}")]

    except httpx.HTTPStatusError as e:
        error_body = e.response.text[:500] if e.response else ""
        return [TextContent(type="text", text=f"Error Firecrawl API ({e.response.status_code}): {error_body}")]
    except httpx.TimeoutException:
        return [TextContent(type="text", text="Error: timeout conectando a Firecrawl API. Intenta de nuevo.")]
    except Exception as e:
        return [TextContent(type="text", text=f"Error inesperado en firecrawl_{name}: {e}")]


async def main():
    async with stdio_server() as (read, write):
        await app.run(read, write, app.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(main())
