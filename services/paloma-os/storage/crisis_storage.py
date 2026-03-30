"""
PalomaOS - Crisis Storage.
Almacenamiento basado en JSON para historial de crisis y post-mortems.
Patron identico a legal_storage.py.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR

CRISIS_DATA_DIR = BASE_DIR / "crisis_data"
CRISIS_DATA_DIR.mkdir(parents=True, exist_ok=True)

CRISES_FILE = CRISIS_DATA_DIR / "crises.json"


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


# ---- Crisis Events ----

def save_crisis(crisis: dict) -> dict:
    """Registra un evento de crisis con su contexto y respuesta."""
    crises = _load_json(CRISES_FILE)
    crisis.setdefault("id", str(uuid.uuid4())[:8])
    crisis.setdefault("fecha", datetime.now(timezone.utc).isoformat())
    crisis.setdefault("severity", "media")  # baja, media, alta, critica
    crisis.setdefault("titulo", "")
    crisis.setdefault("descripcion", "")
    crisis.setdefault("origen", "")  # twitter, instagram, medios, etc.
    crisis.setdefault("respuesta_elegida", "")
    crisis.setdefault("tono_respuesta", "")  # institucional, cercano, contundente
    crisis.setdefault("resultado", "")  # contenida, escalada, resuelta
    crisis.setdefault("post_mortem", "")
    crisis.setdefault("lecciones", [])
    crisis.setdefault("status", "activa")  # activa, contenida, resuelta
    crises.append(crisis)
    if len(crises) > 200:
        crises = crises[-200:]
    _save_json(CRISES_FILE, crises)
    return crisis


def get_crises(limit: int = 20, status: str | None = None, severity: str | None = None) -> list[dict]:
    """Obtiene historial de crisis."""
    crises = _load_json(CRISES_FILE)
    if status:
        crises = [c for c in crises if c.get("status") == status]
    if severity:
        crises = [c for c in crises if c.get("severity") == severity]
    return sorted(crises, key=lambda x: x.get("fecha", ""), reverse=True)[:limit]


def update_crisis(crisis_id: str, updates: dict) -> dict | None:
    """Actualiza una crisis (ej: agregar post-mortem, cambiar status)."""
    crises = _load_json(CRISES_FILE)
    for c in crises:
        if c.get("id") == crisis_id:
            c.update(updates)
            c["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(CRISES_FILE, crises)
            return c
    return None


def get_crisis_history_text() -> str:
    """Retorna historial de crisis como texto formateado para el agente."""
    crises = get_crises(limit=10)
    if not crises:
        return "No hay historial de crisis registrado."
    lines = ["## HISTORIAL DE CRISIS (ultimas 10)\n"]
    for c in crises:
        sev = c.get("severity", "media").upper()
        status = c.get("status", "N/A")
        lines.append(
            f"### [{sev}] {c.get('titulo', 'Sin titulo')} ({status})\n"
            f"- Fecha: {c.get('fecha', 'N/A')}\n"
            f"- Origen: {c.get('origen', 'N/A')}\n"
            f"- Respuesta: {c.get('tono_respuesta', 'N/A')}\n"
            f"- Resultado: {c.get('resultado', 'N/A')}\n"
        )
        if c.get("lecciones"):
            lines.append("- Lecciones: " + "; ".join(c["lecciones"]))
        lines.append("")
    return "\n".join(lines)
