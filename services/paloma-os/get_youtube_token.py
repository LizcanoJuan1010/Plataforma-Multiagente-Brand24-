"""
Script para obtener YOUTUBE_REFRESH_TOKEN para uno o multiples canales.

Uso:
  # Token para canal principal:
  docker compose run --rm -p 9090:9090 paloma-os python get_youtube_token.py

  # Token para un canal especifico (inicia sesion con la cuenta de ESE canal):
  docker compose run --rm -p 9090:9090 paloma-os python get_youtube_token.py UC2d3cQi9QTF-in6AEtP2GFg

El token se genera para la cuenta de Google que autorice en el navegador.
Para responder comentarios en un canal, debes autorizar con la cuenta duena de ese canal.
"""

import os
import sys
from dotenv import load_dotenv

load_dotenv()

CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")

if not CLIENT_ID or not CLIENT_SECRET:
    print("Error: Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env primero.")
    exit(1)

channel_id = sys.argv[1] if len(sys.argv) > 1 else ""

from google_auth_oauthlib.flow import Flow

REDIRECT_URI = "http://localhost:9090/oauth/callback"

flow = Flow.from_client_config(
    {
        "installed": {
            "client_id": CLIENT_ID,
            "client_secret": CLIENT_SECRET,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": [REDIRECT_URI],
        }
    },
    scopes=["https://www.googleapis.com/auth/youtube.force-ssl"],
    redirect_uri=REDIRECT_URI,
)

auth_url, _ = flow.authorization_url(prompt="consent", access_type="offline")

print("\n" + "=" * 60)
if channel_id:
    print(f"Generando token para canal: {channel_id}")
    print("IMPORTANTE: Inicia sesion con la cuenta de Google")
    print("que es DUENA de este canal de YouTube.")
else:
    print("Generando token para canal principal.")
print("=" * 60)
print("\nAbre esta URL en tu navegador:\n")
print(auth_url)
print("\n" + "=" * 60)

# Servidor minimo para capturar el callback
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

auth_code = None


class CallbackHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        global auth_code
        query = parse_qs(urlparse(self.path).query)
        auth_code = query.get("code", [None])[0]
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.end_headers()
        self.wfile.write(b"<h1>Listo! Puedes cerrar esta ventana.</h1>")

    def log_message(self, format, *args):
        pass  # silenciar logs


server = HTTPServer(("0.0.0.0", 9090), CallbackHandler)
print("\nEsperando autorizacion...")
server.handle_request()

if not auth_code:
    print("Error: no se recibio codigo de autorizacion.")
    exit(1)

flow.fetch_token(code=auth_code)
creds = flow.credentials

print("\n" + "=" * 60)
print("TOKEN OBTENIDO!")
print("=" * 60)

if channel_id:
    print(f"\nCanal: {channel_id}")
    print(f"\nAgrega este par al YOUTUBE_CHANNEL_TOKENS en .env:")
    print(f"  {channel_id}:{creds.refresh_token}")
    print(f"\nEjemplo completo en .env:")

    # Leer tokens existentes
    existing = os.getenv("YOUTUBE_CHANNEL_TOKENS", "")
    if existing:
        # Reemplazar o agregar
        pairs = [p.strip() for p in existing.split(",") if p.strip()]
        updated = [p for p in pairs if not p.startswith(channel_id + ":")]
        updated.append(f"{channel_id}:{creds.refresh_token}")
        new_value = ",".join(updated)
    else:
        new_value = f"{channel_id}:{creds.refresh_token}"
    print(f'YOUTUBE_CHANNEL_TOKENS="{new_value}"')
else:
    print(f"\nPega esto en tu .env:\n")
    print(f'YOUTUBE_REFRESH_TOKEN="{creds.refresh_token}"')

print("\n" + "=" * 60)
