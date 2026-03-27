"""
Script para obtener el YOUTUBE_REFRESH_TOKEN.

Uso:
  docker compose run --rm -p 9090:9090 paloma-os python get_youtube_token.py
"""

import os
from dotenv import load_dotenv

load_dotenv()

CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")

if not CLIENT_ID or not CLIENT_SECRET:
    print("Error: Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env primero.")
    exit(1)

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
print("Abre esta URL en tu navegador:\n")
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
print("YOUTUBE_REFRESH_TOKEN obtenido!")
print("=" * 60)
print(f"\nPega esto en tu .env:\n")
print(f'YOUTUBE_REFRESH_TOKEN="{creds.refresh_token}"')
print("=" * 60)
