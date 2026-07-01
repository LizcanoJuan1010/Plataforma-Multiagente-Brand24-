"""
MCP Server: Twitter/X
Lectura via twscrape (multiples cuentas, rotacion automatica).
Escritura via tweepy (X API Free tier, OAuth 1.0a).
Ejecuta como subproceso via transporte stdio.
"""
import asyncio
import json
import os
import sys
from pathlib import Path
from datetime import datetime, timezone

# Add parent dir to path for config access
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mcp.server import Server
from mcp.server.stdio import stdio_server
from mcp.types import Tool, TextContent

app = Server("twitter")

# ---- twscrape pool (lectura) ----

_pool = None
_pool_ready = False


async def _get_pool():
    """Lazy-init del pool de cuentas twscrape."""
    global _pool, _pool_ready
    if _pool_ready:
        return _pool
    try:
        from twscrape import API
        proxy = os.getenv("TWSCRAPE_PROXY", "")
        _pool = API(proxy=proxy if proxy else None)
        if proxy:
            print(f"[Twitter MCP] Proxy configurado: {proxy.split('@')[-1] if '@' in proxy else proxy}")

        # Cargar cuentas desde archivo si existe
        accounts_file = os.getenv("TWSCRAPE_ACCOUNTS_FILE", "")
        if accounts_file and Path(accounts_file).exists():
            count = 0
            with open(accounts_file, "r") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#"):
                        continue
                    parts = line.split("\t") if "\t" in line else line.split(":")
                    if len(parts) >= 4:
                        username = parts[0]
                        try:
                            await _pool.pool.add_account(parts[0], parts[1], parts[2], parts[3])
                            count += 1
                            print(f"[Twitter MCP] Cuenta '{username}' agregada al pool")
                        except Exception as e:
                            print(f"[Twitter MCP] Error agregando cuenta '{username}': {e}")

            if count > 0:
                print(f"[Twitter MCP] Intentando login de {count} cuentas...")
                try:
                    await _pool.pool.login_all()
                    stats = await _pool.pool.stats()
                    print(f"[Twitter MCP] Login completado. Stats: {stats}")
                except Exception as e:
                    print(f"[Twitter MCP] Error en login_all (algunas cuentas pueden funcionar): {e}")
            else:
                print("[Twitter MCP] No se cargaron cuentas validas del archivo")
        else:
            print(f"[Twitter MCP] Archivo de cuentas no encontrado: {accounts_file}")

        _pool_ready = True
        return _pool
    except ImportError:
        print("[Twitter MCP] twscrape no instalado")
        _pool_ready = True
        return None
    except Exception as e:
        print(f"[Twitter MCP] Error inicializando twscrape: {e}")
        _pool_ready = True
        return None


# ---- tweepy client (escritura) ----

_tweepy_client = None


def _get_tweepy_client():
    """Lazy-init del cliente tweepy para escritura."""
    global _tweepy_client
    if _tweepy_client is not None:
        return _tweepy_client
    try:
        import tweepy
        api_key = os.getenv("TWITTER_API_KEY", "")
        api_secret = os.getenv("TWITTER_API_SECRET", "")
        access_token = os.getenv("TWITTER_ACCESS_TOKEN", "")
        access_secret = os.getenv("TWITTER_ACCESS_TOKEN_SECRET", "")

        if not all([api_key, api_secret, access_token, access_secret]):
            print("[Twitter MCP] Credenciales tweepy incompletas. Escritura no disponible.")
            return None

        _tweepy_client = tweepy.Client(
            consumer_key=api_key,
            consumer_secret=api_secret,
            access_token=access_token,
            access_token_secret=access_secret,
        )
        print("[Twitter MCP] Cliente tweepy inicializado (escritura)")
        return _tweepy_client
    except ImportError:
        print("[Twitter MCP] tweepy no instalado")
        return None
    except Exception as e:
        print(f"[Twitter MCP] Error inicializando tweepy: {e}")
        return None


# ---- Tool definitions ----

@app.list_tools()
async def list_tools() -> list[Tool]:
    return [
        Tool(
            name="twitter_search",
            description=(
                "Busca tweets recientes sobre un tema, hashtag o usuario en Twitter/X. "
                "Usa multiples cuentas para evitar rate limits. "
                "Retorna texto, autor, metricas de engagement y tweet ID."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Consulta de busqueda (soporta operadores: from:, to:, #hashtag, @mencion)",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero maximo de tweets (default: 20, max: 100)",
                        "default": 20,
                    },
                },
                "required": ["query"],
            },
        ),
        Tool(
            name="twitter_user_tweets",
            description="Obtiene los tweets recientes de un usuario de Twitter/X.",
            inputSchema={
                "type": "object",
                "properties": {
                    "username": {
                        "type": "string",
                        "description": "Nombre de usuario sin @ (ej: nombre_de_usuario)",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero de tweets (default: 20)",
                        "default": 20,
                    },
                },
                "required": ["username"],
            },
        ),
        Tool(
            name="twitter_tweet_replies",
            description="Obtiene las respuestas/replies a un tweet especifico.",
            inputSchema={
                "type": "object",
                "properties": {
                    "tweet_id": {
                        "type": "string",
                        "description": "ID numerico del tweet",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Numero de replies (default: 30)",
                        "default": 30,
                    },
                },
                "required": ["tweet_id"],
            },
        ),
        Tool(
            name="twitter_tweet_detail",
            description="Obtiene un tweet completo con todas sus metricas (likes, RT, replies, views).",
            inputSchema={
                "type": "object",
                "properties": {
                    "tweet_id": {
                        "type": "string",
                        "description": "ID numerico del tweet",
                    },
                },
                "required": ["tweet_id"],
            },
        ),
        Tool(
            name="twitter_user_info",
            description="Obtiene informacion de un perfil de Twitter/X (bio, seguidores, etc).",
            inputSchema={
                "type": "object",
                "properties": {
                    "username": {
                        "type": "string",
                        "description": "Nombre de usuario sin @",
                    },
                },
                "required": ["username"],
            },
        ),
        Tool(
            name="twitter_post_reply",
            description=(
                "Publica una respuesta a un tweet via la API oficial de X. "
                "REQUIERE credenciales OAuth. El tweet se publica inmediatamente."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "tweet_id": {
                        "type": "string",
                        "description": "ID del tweet al que se responde",
                    },
                    "text": {
                        "type": "string",
                        "description": "Texto de la respuesta (max 280 caracteres)",
                    },
                },
                "required": ["tweet_id", "text"],
            },
        ),
        Tool(
            name="twitter_post_tweet",
            description=(
                "Publica un tweet nuevo via la API oficial de X. "
                "REQUIERE credenciales OAuth."
            ),
            inputSchema={
                "type": "object",
                "properties": {
                    "text": {
                        "type": "string",
                        "description": "Texto del tweet (max 280 caracteres)",
                    },
                },
                "required": ["text"],
            },
        ),
    ]


# ---- Helpers ----

def _format_tweet(tweet) -> str:
    """Formatea un tweet de twscrape a texto legible."""
    try:
        username = tweet.user.username if tweet.user else "desconocido"
        display = tweet.user.displayname if tweet.user else ""
        text = tweet.rawContent if hasattr(tweet, "rawContent") else str(tweet)
        likes = tweet.likeCount if hasattr(tweet, "likeCount") else 0
        rts = tweet.retweetCount if hasattr(tweet, "retweetCount") else 0
        replies = tweet.replyCount if hasattr(tweet, "replyCount") else 0
        views = tweet.viewCount if hasattr(tweet, "viewCount") else 0
        date = tweet.date.strftime("%Y-%m-%d %H:%M") if hasattr(tweet, "date") and tweet.date else ""
        tid = tweet.id if hasattr(tweet, "id") else ""

        return (
            f"@{username} ({display}) [{date}]\n"
            f"{text}\n"
            f"ID: {tid} | Likes: {likes} | RT: {rts} | Replies: {replies} | Views: {views}\n"
            f"URL: https://x.com/{username}/status/{tid}"
        )
    except Exception as e:
        return f"[Error formateando tweet: {e}]"


def _format_user(user) -> str:
    """Formatea info de usuario de twscrape."""
    try:
        return (
            f"@{user.username} ({user.displayname})\n"
            f"Bio: {user.rawDescription or 'Sin bio'}\n"
            f"Seguidores: {user.followersCount:,} | Siguiendo: {user.friendsCount:,}\n"
            f"Tweets: {user.statusesCount:,}\n"
            f"Verificado: {'Si' if user.verified else 'No'}\n"
            f"Creado: {user.created.strftime('%Y-%m-%d') if user.created else '?'}\n"
            f"URL: https://x.com/{user.username}"
        )
    except Exception as e:
        return f"[Error formateando usuario: {e}]"


# ---- Tool implementations ----

@app.call_tool()
async def call_tool(name: str, arguments: dict) -> list[TextContent]:

    # ---- LECTURA (twscrape) ----

    if name == "twitter_search":
        query = arguments["query"]
        limit = min(arguments.get("limit", 20), 100)
        pool = await _get_pool()
        if pool is None:
            return [TextContent(type="text", text="Error: twscrape no disponible. Configura cuentas en twscrape_accounts.txt")]
        try:
            tweets = []
            async for tweet in pool.search(query, limit=limit):
                tweets.append(tweet)
            if not tweets:
                return [TextContent(type="text", text=f"No se encontraron tweets para: '{query}'")]
            formatted = [f"## Busqueda Twitter: '{query}' ({len(tweets)} resultados)\n"]
            for t in tweets:
                formatted.append(_format_tweet(t))
            return [TextContent(type="text", text="\n\n---\n\n".join(formatted))]
        except Exception as e:
            return [TextContent(type="text", text=f"Error buscando tweets: {e}")]

    elif name == "twitter_user_tweets":
        username = arguments["username"].lstrip("@")
        limit = min(arguments.get("limit", 20), 100)
        pool = await _get_pool()
        if pool is None:
            return [TextContent(type="text", text="Error: twscrape no disponible.")]
        try:
            user = await pool.user_by_login(username)
            if not user:
                return [TextContent(type="text", text=f"Usuario @{username} no encontrado.")]
            tweets = []
            async for tweet in pool.user_tweets(user.id, limit=limit):
                tweets.append(tweet)
            if not tweets:
                return [TextContent(type="text", text=f"No se encontraron tweets de @{username}")]
            formatted = [f"## Tweets de @{username} ({len(tweets)} resultados)\n"]
            for t in tweets:
                formatted.append(_format_tweet(t))
            return [TextContent(type="text", text="\n\n---\n\n".join(formatted))]
        except Exception as e:
            return [TextContent(type="text", text=f"Error obteniendo tweets: {e}")]

    elif name == "twitter_tweet_replies":
        tweet_id = arguments["tweet_id"]
        limit = min(arguments.get("limit", 30), 100)
        pool = await _get_pool()
        if pool is None:
            return [TextContent(type="text", text="Error: twscrape no disponible.")]
        try:
            tweet_id_int = int(tweet_id)
            replies = []
            async for reply in pool.search(f"conversation_id:{tweet_id_int}", limit=limit):
                if str(reply.id) != str(tweet_id_int):
                    replies.append(reply)
            if not replies:
                return [TextContent(type="text", text=f"No se encontraron replies al tweet {tweet_id}")]
            formatted = [f"## Replies al tweet {tweet_id} ({len(replies)} encontrados)\n"]
            for r in replies:
                formatted.append(_format_tweet(r))
            return [TextContent(type="text", text="\n\n---\n\n".join(formatted))]
        except Exception as e:
            return [TextContent(type="text", text=f"Error obteniendo replies: {e}")]

    elif name == "twitter_tweet_detail":
        tweet_id = arguments["tweet_id"]
        pool = await _get_pool()
        if pool is None:
            return [TextContent(type="text", text="Error: twscrape no disponible.")]
        try:
            tweet = await pool.tweet_by_id(int(tweet_id))
            if not tweet:
                return [TextContent(type="text", text=f"Tweet {tweet_id} no encontrado.")]
            return [TextContent(type="text", text=_format_tweet(tweet))]
        except Exception as e:
            return [TextContent(type="text", text=f"Error obteniendo tweet: {e}")]

    elif name == "twitter_user_info":
        username = arguments["username"].lstrip("@")
        pool = await _get_pool()
        if pool is None:
            return [TextContent(type="text", text="Error: twscrape no disponible.")]
        try:
            user = await pool.user_by_login(username)
            if not user:
                return [TextContent(type="text", text=f"Usuario @{username} no encontrado.")]
            return [TextContent(type="text", text=_format_user(user))]
        except Exception as e:
            return [TextContent(type="text", text=f"Error obteniendo usuario: {e}")]

    # ---- ESCRITURA (tweepy) ----

    elif name == "twitter_post_reply":
        tweet_id = arguments["tweet_id"]
        text = arguments["text"]
        if len(text) > 280:
            return [TextContent(type="text", text=f"Error: texto excede 280 caracteres ({len(text)}).")]
        client = _get_tweepy_client()
        if client is None:
            return [TextContent(type="text", text="Error: credenciales tweepy no configuradas. Configura TWITTER_API_KEY, TWITTER_API_SECRET, TWITTER_ACCESS_TOKEN, TWITTER_ACCESS_TOKEN_SECRET.")]
        try:
            result = client.create_tweet(text=text, in_reply_to_tweet_id=int(tweet_id))
            new_id = result.data["id"] if result.data else "?"
            return [TextContent(type="text", text=f"Reply publicado exitosamente.\nTweet ID: {new_id}\nTexto: {text}\nEn respuesta a: {tweet_id}")]
        except Exception as e:
            return [TextContent(type="text", text=f"Error publicando reply: {e}")]

    elif name == "twitter_post_tweet":
        text = arguments["text"]
        if len(text) > 280:
            return [TextContent(type="text", text=f"Error: texto excede 280 caracteres ({len(text)}).")]
        client = _get_tweepy_client()
        if client is None:
            return [TextContent(type="text", text="Error: credenciales tweepy no configuradas.")]
        try:
            result = client.create_tweet(text=text)
            new_id = result.data["id"] if result.data else "?"
            return [TextContent(type="text", text=f"Tweet publicado exitosamente.\nTweet ID: {new_id}\nTexto: {text}")]
        except Exception as e:
            return [TextContent(type="text", text=f"Error publicando tweet: {e}")]

    return [TextContent(type="text", text=f"Herramienta desconocida: {name}")]


async def main():
    async with stdio_server() as (read, write):
        await app.run(read, write, app.create_initialization_options())


if __name__ == "__main__":
    asyncio.run(main())
