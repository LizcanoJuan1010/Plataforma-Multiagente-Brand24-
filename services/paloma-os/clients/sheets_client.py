"""
PalomaOS - Cliente Google Sheets.
Acceso directo a los datos de la campana (actores politicos, territorios, votos).
Reutiliza la misma service account que la plataforma Next.js.
"""
import json
import os
from pathlib import Path
from functools import lru_cache
from datetime import datetime, timezone

from dotenv import load_dotenv

# Load platform .env (two levels up: services/paloma-os -> platform root)
_PLATFORM_ENV = Path(__file__).resolve().parent.parent.parent / ".env"
if _PLATFORM_ENV.exists():
    load_dotenv(_PLATFORM_ENV)

# ---- Config ----

GOOGLE_SHEET_ID_MAIN: str = os.getenv(
    "GOOGLE_SHEET_ID_MAIN", "1ExQIKrvfi8jyL4heBQJbRh_JOl5KZz5nnnq2W8TO1Bs"
)
SERVICE_ACCOUNT_EMAIL: str = os.getenv("PALOMA_MAIL", "")
SERVICE_ACCOUNT_KEY: str = os.getenv("PALOMA_KEY", "")

# Sheet tab names
MODULES = ["SENADO", "CAMARA", "DIPUTADOS", "CONCEJALES", "EDILES"]

# Structure A (SENADO, CAMARA): more columns including photo, status marks, review
STRUCTURE_A_MODULES = {"SENADO", "CAMARA"}
# Structure B (rest): simpler columns
STRUCTURE_B_MODULES = {"DIPUTADOS", "CONCEJALES", "EDILES"}

# ---- Cache ----

_cache: dict[str, dict] = {}
_CACHE_TTL_SECONDS = 300  # 5 minutes


def _is_cache_valid(key: str) -> bool:
    if key not in _cache:
        return False
    ts = _cache[key].get("timestamp", 0)
    return (datetime.now(timezone.utc).timestamp() - ts) < _CACHE_TTL_SECONDS


# ---- Google Sheets Client ----

def _get_sheets_service():
    """Creates an authenticated Google Sheets API client."""
    from google.oauth2.service_account import Credentials
    from googleapiclient.discovery import build

    if not SERVICE_ACCOUNT_EMAIL or not SERVICE_ACCOUNT_KEY:
        raise RuntimeError(
            "Google Sheets credentials not configured. "
            "Set PALOMA_MAIL and PALOMA_KEY in the platform .env file."
        )

    key = SERVICE_ACCOUNT_KEY.replace("\\n", "\n").strip('"')

    creds = Credentials.from_service_account_info(
        {
            "type": "service_account",
            "client_email": SERVICE_ACCOUNT_EMAIL,
            "private_key": key,
            "token_uri": "https://oauth2.googleapis.com/token",
        },
        scopes=["https://www.googleapis.com/auth/spreadsheets.readonly"],
    )
    return build("sheets", "v4", credentials=creds, cache_discovery=False)


def _fetch_sheet_data(module: str) -> list[list[str]]:
    """Fetches raw rows from a Google Sheets tab."""
    cache_key = f"sheet_{module}"
    if _is_cache_valid(cache_key):
        return _cache[cache_key]["data"]

    service = _get_sheets_service()
    result = (
        service.spreadsheets()
        .values()
        .get(spreadsheetId=GOOGLE_SHEET_ID_MAIN, range=f"{module}!A:Z")
        .execute()
    )
    rows = result.get("values", [])

    _cache[cache_key] = {
        "data": rows,
        "timestamp": datetime.now(timezone.utc).timestamp(),
    }
    return rows


# ---- Data Parsing ----

def _parse_structure_a(row: list[str]) -> dict | None:
    """Parse Structure A row (SENADO, CAMARA)."""
    if len(row) < 4 or not row[3].strip():
        return None

    def col(i: int) -> str:
        return row[i].strip() if i < len(row) and row[i] else ""

    status = ""
    if col(8).upper() == "X":
        status = "Electo"
    elif col(9).upper() == "X":
        status = "No Electo"
    elif col(10).upper() == "X":
        status = "Actual"

    votes_raw = col(5)
    try:
        numeric_votes = int("".join(c for c in votes_raw if c.isdigit()) or "0")
    except ValueError:
        numeric_votes = 0

    return {
        "id": col(0),
        "department": col(1),
        "photo": col(2),
        "name": col(3),
        "party": col(4),
        "votes": votes_raw,
        "numeric_votes": numeric_votes,
        "status": status or "Pendiente",
        "facebook": col(11),
        "x": col(12),
        "instagram": col(13),
        "phone": col(14),
        "email": col(15) if len(row) > 15 else "",
        "review": col(16) if len(row) > 16 else "",
    }


def _parse_structure_b(row: list[str]) -> dict | None:
    """Parse Structure B row (DIPUTADOS, CONCEJALES, EDILES)."""
    if len(row) < 3 or not row[2].strip():
        return None

    def col(i: int) -> str:
        return row[i].strip() if i < len(row) and row[i] else ""

    votes_raw = col(4)
    try:
        numeric_votes = int("".join(c for c in votes_raw if c.isdigit()) or "0")
    except ValueError:
        numeric_votes = 0

    return {
        "id": col(0),
        "department": col(1),
        "name": col(2),
        "party": col(3),
        "votes": votes_raw,
        "numeric_votes": numeric_votes,
        "status": "Actual",
        "facebook": col(5),
        "x": col(6),
        "instagram": col(7),
        "phone": col(8),
        "email": col(9) if len(row) > 9 else "",
    }


# ---- Public API ----

def read_module(
    module: str,
    department: str = "",
    party: str = "",
    limit: int = 20,
) -> str:
    """
    Reads political records from a campaign Google Sheet module.
    Returns formatted text suitable for LLM consumption.
    """
    module = module.upper()
    if module not in MODULES:
        return f"Error: modulo '{module}' no valido. Opciones: {', '.join(MODULES)}"

    try:
        rows = _fetch_sheet_data(module)
    except Exception as e:
        return f"Error al acceder a Google Sheets: {e}"

    if len(rows) < 2:
        return f"No hay datos en el modulo {module}."

    header_row = rows[0]
    data_rows = rows[1:]

    # Parse rows based on structure
    parser = _parse_structure_a if module in STRUCTURE_A_MODULES else _parse_structure_b
    records = []
    for row in data_rows:
        parsed = parser(row)
        if parsed:
            records.append(parsed)

    # Apply filters
    if department:
        dept_lower = department.lower()
        records = [r for r in records if dept_lower in r["department"].lower()]
    if party:
        party_lower = party.lower()
        records = [r for r in records if party_lower in r["party"].lower()]

    if not records:
        filters = []
        if department:
            filters.append(f"departamento='{department}'")
        if party:
            filters.append(f"partido='{party}'")
        filter_str = " con " + ", ".join(filters) if filters else ""
        return f"No se encontraron registros en {module}{filter_str}."

    total = len(records)
    records = records[:limit]

    # Format output
    lines = [f"## {module} — {total} registros encontrados"]
    if department:
        lines.append(f"Filtro departamento: {department}")
    if party:
        lines.append(f"Filtro partido: {party}")
    if total > limit:
        lines.append(f"Mostrando primeros {limit} de {total}")
    lines.append("")

    for i, r in enumerate(records, 1):
        parts = [f"**{i}. {r['name']}**"]
        parts.append(f"   Departamento: {r['department']}")
        parts.append(f"   Partido: {r['party']}")
        parts.append(f"   Votos: {r['votes']}")
        if r.get("status"):
            parts.append(f"   Estado: {r['status']}")
        socials = []
        if r.get("facebook"):
            socials.append("Facebook")
        if r.get("x"):
            socials.append("X/Twitter")
        if r.get("instagram"):
            socials.append("Instagram")
        if socials:
            parts.append(f"   Redes: {', '.join(socials)}")
        if r.get("phone"):
            parts.append(f"   Telefono: {r['phone']}")
        if r.get("email"):
            parts.append(f"   Email: {r['email']}")
        if r.get("review"):
            parts.append(f"   Resena: {r['review'][:200]}")
        lines.append("\n".join(parts))

    return "\n\n".join(lines)


def search_actor(name: str) -> str:
    """
    Search for a political actor by name across all modules.
    Returns detailed profile information.
    """
    name_lower = name.lower()
    results = []

    for module in MODULES:
        try:
            rows = _fetch_sheet_data(module)
        except Exception:
            continue

        if len(rows) < 2:
            continue

        parser = _parse_structure_a if module in STRUCTURE_A_MODULES else _parse_structure_b
        for row in rows[1:]:
            parsed = parser(row)
            if parsed and name_lower in parsed["name"].lower():
                parsed["module"] = module
                results.append(parsed)

    if not results:
        return f"No se encontro ningun actor con nombre similar a '{name}'."

    lines = [f"## Resultados para: '{name}' ({len(results)} encontrados)\n"]
    for r in results:
        lines.append(f"### {r['name']} — {r['module']}")
        lines.append(f"- Departamento: {r['department']}")
        lines.append(f"- Partido: {r['party']}")
        lines.append(f"- Votos: {r['votes']}")
        if r.get("status"):
            lines.append(f"- Estado: {r['status']}")

        # Social networks
        socials = []
        if r.get("facebook"):
            socials.append(f"Facebook: {r['facebook']}")
        if r.get("x"):
            socials.append(f"X: {r['x']}")
        if r.get("instagram"):
            socials.append(f"Instagram: {r['instagram']}")
        if socials:
            lines.append(f"- Redes sociales: {', '.join(socials)}")

        # Contact
        if r.get("phone"):
            lines.append(f"- Telefono: {r['phone']}")
        if r.get("email"):
            lines.append(f"- Email: {r['email']}")

        # Review
        if r.get("review"):
            lines.append(f"- Resena estrategica: {r['review']}")

        lines.append("")

    return "\n".join(lines)


def get_module_stats(module: str) -> dict:
    """Get basic statistics for a module (used by analyze_actor)."""
    module = module.upper()
    try:
        rows = _fetch_sheet_data(module)
    except Exception:
        return {}

    if len(rows) < 2:
        return {}

    parser = _parse_structure_a if module in STRUCTURE_A_MODULES else _parse_structure_b
    records = [parser(row) for row in rows[1:]]
    records = [r for r in records if r]

    # Count by party
    parties: dict[str, int] = {}
    departments: dict[str, int] = {}
    total_votes = 0

    for r in records:
        p = r.get("party", "Sin partido")
        parties[p] = parties.get(p, 0) + 1
        d = r.get("department", "Sin departamento")
        departments[d] = departments.get(d, 0) + 1
        total_votes += r.get("numeric_votes", 0)

    return {
        "module": module,
        "total_records": len(records),
        "total_votes": total_votes,
        "top_parties": sorted(parties.items(), key=lambda x: x[1], reverse=True)[:10],
        "top_departments": sorted(departments.items(), key=lambda x: x[1], reverse=True)[:10],
    }
