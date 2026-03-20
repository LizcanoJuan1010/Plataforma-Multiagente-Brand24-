"""
MCP Server: File Reader
Lee documentos locales de la campana (propuestas, normativas CNE, comunicados).
Ejecuta como subproceso via transporte stdio.
"""
from pathlib import Path

from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import Tool, TextContent

DOCS_DIR = Path(__file__).resolve().parent.parent / "docs"

app = Server("file-reader")


@app.list_tools()
async def list_tools() -> list[Tool]:
    return [
        Tool(
            name="read_file",
            description=(
                "Lee un documento de la campana. Proporciona la ruta relativa "
                "dentro de docs/ (ej: 'normativa_cne/ley_996.txt')."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "path": {
                        "type": "string",
                        "description": "Ruta relativa al archivo dentro de docs/",
                    }
                },
                "required": ["path"],
            },
        ),
        Tool(
            name="list_documents",
            description="Lista todos los documentos disponibles en la carpeta de campana.",
            inputSchema={
                "type": "object",
                "properties": {},
            },
        ),
    ]


@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[TextContent]:
    if name == "read_file":
        file_path = DOCS_DIR / arguments["path"]
        # Path traversal protection
        if not file_path.resolve().is_relative_to(DOCS_DIR.resolve()):
            return [TextContent(type="text", text="Error: ruta fuera del directorio permitido.")]
        if not file_path.exists():
            return [TextContent(type="text", text=f"Error: archivo no encontrado: {arguments['path']}")]
        content = file_path.read_text(encoding="utf-8", errors="replace")
        if len(content) > 20_000:
            content = content[:20_000] + "\n\n[...truncado a 20,000 caracteres...]"
        return [TextContent(type="text", text=content)]

    elif name == "list_documents":
        files = []
        for p in sorted(DOCS_DIR.rglob("*")):
            if p.is_file():
                files.append(str(p.relative_to(DOCS_DIR)))
        text = "\n".join(files) if files else "No hay documentos disponibles."
        return [TextContent(type="text", text=text)]

    return [TextContent(type="text", text=f"Herramienta desconocida: {name}")]


async def main():
    async with stdio_server() as (read, write):
        await app.run(read, write, app.create_initialization_options())


if __name__ == "__main__":
    import asyncio
    asyncio.run(main())
