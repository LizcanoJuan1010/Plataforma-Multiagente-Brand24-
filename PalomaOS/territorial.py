"""
PalomaOS - Modulo de Analisis Territorial
Consume datos de puestos de votacion desde Google Sheets API v4.
Usa service account de Google para autenticacion.
"""
import os
import time
from pathlib import Path

from dotenv import load_dotenv
import httpx
from google.oauth2.service_account import Credentials

# Cargar .env de PalomaValencia (donde estan las credenciales de Google Sheets)
_VALENCIA_ENV = Path(__file__).resolve().parent.parent / "PalomaValenciaAdministrativePlatform" / ".env"
if _VALENCIA_ENV.exists():
    load_dotenv(_VALENCIA_ENV, override=False)

DEFAULT_SHEETS_ID = os.getenv("TERRITORIAL_SHEETS_ID", "")
DEFAULT_SHEET_GID = os.getenv("TERRITORIAL_SHEET_GID", "")

_cache: dict = {"data": None, "ts": 0}
CACHE_TTL = 300  # 5 minutos

SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"]


# ---- Google Auth helpers ----

class _AuthResponse:
    def __init__(self, status, headers, data):
        self.status = status
        self.headers = dict(headers)
        self.data = data


class _AuthRequest:
    def __call__(self, url, method="GET", body=None, headers=None, **kwargs):
        resp = httpx.request(method, url, content=body, headers=headers, timeout=30)
        return _AuthResponse(resp.status_code, resp.headers, resp.content)


def _get_access_token() -> str | None:
    key_raw = os.getenv("PALOMA_KEY", "")
    email = os.getenv("PALOMA_MAIL", "")
    if not key_raw or not email:
        return None
    info = {
        "type": "service_account",
        "project_id": "palomavalencia",
        "private_key": key_raw.replace("\\n", "\n"),
        "client_email": email,
        "token_uri": "https://oauth2.googleapis.com/token",
    }
    creds = Credentials.from_service_account_info(info, scopes=SCOPES)
    creds.refresh(_AuthRequest())
    return creds.token


# ---- Parsing helpers ----

def _int(val: str) -> int:
    try:
        return int(float(val))
    except (ValueError, TypeError):
        return 0


def _float(val: str) -> float:
    try:
        return float(val)
    except (ValueError, TypeError):
        return 0.0


def _get(row: list, idx: int) -> str:
    return row[idx] if idx < len(row) else ""


# ---- Main fetch ----

async def fetch_territorial_data(
    sheets_id: str | None = None,
    gid: str | None = None,
    force: bool = False,
) -> list[dict]:
    """Descarga datos via Google Sheets API v4 y devuelve lista de puestos."""
    now = time.time()
    if not force and _cache["data"] and (now - _cache["ts"]) < CACHE_TTL:
        return _cache["data"]

    sid = sheets_id or DEFAULT_SHEETS_ID
    g = gid or DEFAULT_SHEET_GID
    token = _get_access_token()
    if not token:
        raise RuntimeError("No se encontraron credenciales de Google (PALOMA_KEY/PALOMA_MAIL)")

    headers = {"Authorization": f"Bearer {token}"}

    async with httpx.AsyncClient(timeout=30) as client:
        # Obtener nombre de la hoja desde el GID
        meta_url = f"https://sheets.googleapis.com/v4/spreadsheets/{sid}?fields=sheets.properties"
        meta_resp = await client.get(meta_url, headers=headers)
        meta_resp.raise_for_status()
        sheets = meta_resp.json().get("sheets", [])

        sheet_name = None
        for s in sheets:
            if str(s["properties"]["sheetId"]) == str(g):
                sheet_name = s["properties"]["title"]
                break
        if not sheet_name and sheets:
            sheet_name = sheets[0]["properties"]["title"]
        if not sheet_name:
            raise RuntimeError(f"No se encontro hoja con gid={g}")

        # Obtener datos
        values_url = f"https://sheets.googleapis.com/v4/spreadsheets/{sid}/values/{sheet_name}"
        values_resp = await client.get(values_url, headers=headers)
        values_resp.raise_for_status()

    rows = values_resp.json().get("values", [])
    if len(rows) < 2:
        return []

    # Mapear headers a indices
    header = [h.strip().lower() for h in rows[0]]
    col = {}
    for i, h in enumerate(header):
        col[h] = i

    data = []
    for row in rows[1:]:
        lat = _float(_get(row, col.get("latitud", -1)))
        lon = _float(_get(row, col.get("longitud", -1)))
        if lat == 0 and lon == 0:
            continue
        data.append({
            "id": _int(_get(row, col.get("divipole_id", -1))),
            "departamento": _get(row, col.get("nom_departamento", -1)).strip(),
            "municipio": _get(row, col.get("nom_municipio", -1)).strip(),
            "nombre": _get(row, col.get("nombre_puesto", -1)).strip(),
            "direccion": _get(row, col.get("direccion_puesto", -1)).strip(),
            "tipo_zona": _get(row, col.get("tipo_zona", -1)).strip(),
            "mesas": _int(_get(row, col.get("mesa", -1))),
            "lat": lat,
            "lon": lon,
            "mujeres": _int(_get(row, col.get("mujeres", -1))),
            "hombres": _int(_get(row, col.get("hombres", -1))),
            "total": _int(_get(row, col.get("total_puesto", -1))),
        })

    _cache["data"] = data
    _cache["ts"] = now
    return data
