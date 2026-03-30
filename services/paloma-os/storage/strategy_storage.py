"""
PalomaOS - Strategy Storage.
Almacenamiento basado en JSON para la estrategia diaria del Cerebro Central.
Patron identico a legal_storage.py.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR

STRATEGY_DATA_DIR = BASE_DIR / "strategy_data"
STRATEGY_DATA_DIR.mkdir(parents=True, exist_ok=True)

STRATEGIES_FILE = STRATEGY_DATA_DIR / "strategies.json"
DIRECTIVES_FILE = STRATEGY_DATA_DIR / "directives.json"


def _load_json(path: Path) -> list:
    if not path.exists():
        return []
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return []


def _save_json(path: Path, data: list):
    """Escritura atomica: temp file + fsync + rename."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(path))
        os.chmod(str(path), 0o644)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


# ---- Strategies ----

def save_strategy(strategy: dict) -> dict:
    strategies = _load_json(STRATEGIES_FILE)
    strategy.setdefault("id", str(uuid.uuid4())[:8])
    strategy.setdefault("fecha", datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    strategy.setdefault("semaforo", "verde")
    strategy.setdefault("temas_dia", [])
    strategy.setdefault("lineas_rojas", [])
    strategy.setdefault("agenda_publicacion", [])
    strategy.setdefault("directivas_agentes", {})
    strategy.setdefault("tono_general", "firme y propositivo")
    strategy.setdefault("content", "")
    strategy.setdefault("created_at", datetime.now(timezone.utc).isoformat())
    strategies.append(strategy)
    if len(strategies) > 60:
        strategies = strategies[-60:]
    _save_json(STRATEGIES_FILE, strategies)
    return strategy


def get_latest_strategy() -> dict | None:
    strategies = _load_json(STRATEGIES_FILE)
    if not strategies:
        return None
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    # Try today's strategy first
    for s in reversed(strategies):
        if s.get("fecha") == today:
            return s
    # Fall back to most recent
    return sorted(strategies, key=lambda x: x.get("created_at", ""), reverse=True)[0]


def get_strategies(limit: int = 10) -> list[dict]:
    strategies = _load_json(STRATEGIES_FILE)
    return sorted(strategies, key=lambda x: x.get("created_at", ""), reverse=True)[:limit]


def get_strategy_directives() -> str:
    strategies = _load_json(STRATEGIES_FILE)
    if not strategies:
        return "No hay estrategia definida para hoy."
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    # Find today's strategy
    today_strategy = None
    for s in reversed(strategies):
        if s.get("fecha") == today:
            today_strategy = s
            break
    if not today_strategy:
        return "No hay estrategia definida para hoy."
    # Format as readable text for agents
    lines = [
        f"=== ESTRATEGIA DEL DIA {today} ===",
        f"Semaforo: {today_strategy.get('semaforo', 'verde').upper()}",
        f"Tono general: {today_strategy.get('tono_general', 'N/A')}",
        "",
        "--- Temas del dia ---",
    ]
    for tema in today_strategy.get("temas_dia", []):
        lines.append(f"  - {tema}")
    lines.append("")
    lines.append("--- Lineas rojas (NO tocar) ---")
    for lr in today_strategy.get("lineas_rojas", []):
        lines.append(f"  - {lr}")
    lines.append("")
    lines.append("--- Agenda de publicacion ---")
    for item in today_strategy.get("agenda_publicacion", []):
        lines.append(f"  - {item}")
    lines.append("")
    lines.append("--- Directivas para agentes ---")
    directivas = today_strategy.get("directivas_agentes", {})
    if isinstance(directivas, dict):
        for agente, directiva in directivas.items():
            lines.append(f"  [{agente}]: {directiva}")
    lines.append("")
    if today_strategy.get("content"):
        lines.append("--- Contenido completo ---")
        lines.append(today_strategy["content"])
    return "\n".join(lines)


def publish_strategy(
    content: str, semaforo: str = "verde", temas: list[str] | None = None
) -> dict:
    now = datetime.now(timezone.utc)
    strategy = {
        "id": str(uuid.uuid4())[:8],
        "fecha": now.strftime("%Y-%m-%d"),
        "semaforo": semaforo,
        "temas_dia": temas or [],
        "lineas_rojas": [],
        "agenda_publicacion": [],
        "directivas_agentes": {},
        "tono_general": "firme y propositivo",
        "content": content,
        "created_at": now.isoformat(),
    }
    return save_strategy(strategy)
