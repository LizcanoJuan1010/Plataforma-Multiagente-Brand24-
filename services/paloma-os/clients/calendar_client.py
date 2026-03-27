"""
PalomaOS - Calendar Client.
Gestion de agenda politica. Almacenamiento local con opcion de sincronizar con Google Calendar.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR

CALENDAR_DATA_DIR = BASE_DIR / "calendar_data"
CALENDAR_DATA_DIR.mkdir(parents=True, exist_ok=True)

EVENTS_FILE = CALENDAR_DATA_DIR / "events.json"

VALID_EVENT_TYPES = {
    "debate", "session", "press", "rally", "visit",
    "recording", "interview", "meeting", "campaign",
    "deadline", "general",
}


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
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _parse_time(t: str) -> int:
    """Convierte HH:MM a minutos desde medianoche para comparaciones."""
    parts = t.strip().split(":")
    return int(parts[0]) * 60 + int(parts[1])


# ---- Events ----

def create_event(
    title: str,
    date: str,
    time_start: str,
    time_end: str = "",
    event_type: str = "general",
    location: str = "",
    description: str = "",
    attendees: str = "",
    preparation_notes: str = "",
) -> dict:
    """Crea un evento en la agenda. Valida conflictos de horario."""
    if event_type not in VALID_EVENT_TYPES:
        event_type = "general"

    # Default time_end to 1 hour after start if not provided
    if not time_end:
        start_mins = _parse_time(time_start)
        end_mins = start_mins + 60
        time_end = f"{end_mins // 60:02d}:{end_mins % 60:02d}"

    # Check for conflicts
    conflicts = check_conflicts(date, time_start, time_end)
    if conflicts:
        conflict_titles = ", ".join(c.get("title", "?") for c in conflicts)
        return {
            "error": True,
            "message": f"Conflicto de horario con: {conflict_titles}. "
                       f"Usa otra hora o elimina el evento conflictivo.",
            "conflicts": conflicts,
        }

    events = _load_json(EVENTS_FILE)
    event = {
        "id": str(uuid.uuid4())[:8],
        "title": title,
        "date": date,                  # YYYY-MM-DD
        "time_start": time_start,      # HH:MM
        "time_end": time_end,          # HH:MM
        "event_type": event_type,
        "location": location,
        "description": description,
        "attendees": attendees,
        "preparation_notes": preparation_notes,
        "status": "confirmed",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    events.append(event)
    _save_json(EVENTS_FILE, events)
    return event


def get_upcoming_events(days: int = 7) -> list[dict]:
    """Obtiene eventos en los proximos N dias, ordenados por fecha y hora."""
    events = _load_json(EVENTS_FILE)
    today = datetime.now(timezone.utc).date()
    end_date = today + timedelta(days=days)

    upcoming = []
    for e in events:
        try:
            event_date = datetime.strptime(e.get("date", ""), "%Y-%m-%d").date()
            if today <= event_date <= end_date and e.get("status") != "cancelled":
                upcoming.append(e)
        except ValueError:
            continue

    return sorted(upcoming, key=lambda x: (x.get("date", ""), x.get("time_start", "")))


def get_daily_agenda(date: str = None) -> str:
    """Genera la agenda del dia como texto formateado."""
    if not date:
        date = datetime.now(timezone.utc).date().isoformat()

    events = _load_json(EVENTS_FILE)
    day_events = [
        e for e in events
        if e.get("date") == date and e.get("status") != "cancelled"
    ]
    day_events.sort(key=lambda x: x.get("time_start", ""))

    if not day_events:
        return f"=== AGENDA {date} ===\n\nNo hay eventos programados para este dia."

    lines = [f"=== AGENDA {date} ===", f"Total de eventos: {len(day_events)}", ""]

    for e in day_events:
        time_block = f"{e.get('time_start', '??:??')} - {e.get('time_end', '??:??')}"
        etype = e.get("event_type", "general").upper()
        lines.append(f"[{time_block}] ({etype}) {e.get('title', 'Sin titulo')}")
        if e.get("location"):
            lines.append(f"  Lugar: {e['location']}")
        if e.get("attendees"):
            lines.append(f"  Asistentes: {e['attendees']}")
        if e.get("description"):
            lines.append(f"  Descripcion: {e['description']}")
        if e.get("preparation_notes"):
            lines.append(f"  >> PREPARACION: {e['preparation_notes']}")
        lines.append("")

    # Add travel considerations if multiple locations
    locations = [e.get("location") for e in day_events if e.get("location")]
    unique_locations = list(dict.fromkeys(locations))
    if len(unique_locations) > 1:
        lines.append("--- CONSIDERACIONES DE DESPLAZAMIENTO ---")
        for i in range(len(unique_locations) - 1):
            lines.append(f"  {unique_locations[i]} → {unique_locations[i + 1]}")
        lines.append("  * Verificar tiempos de desplazamiento entre sedes")
        lines.append("")

    return "\n".join(lines).strip()


def check_conflicts(date: str, time_start: str, time_end: str) -> list[dict]:
    """Verifica si hay conflictos de horario en el rango dado."""
    events = _load_json(EVENTS_FILE)
    new_start = _parse_time(time_start)
    new_end = _parse_time(time_end)

    conflicts = []
    for e in events:
        if e.get("date") != date or e.get("status") == "cancelled":
            continue
        try:
            e_start = _parse_time(e.get("time_start", "00:00"))
            e_end = _parse_time(e.get("time_end", "23:59"))
        except (ValueError, IndexError):
            continue

        # Two ranges overlap if one starts before the other ends
        if new_start < e_end and new_end > e_start:
            conflicts.append(e)

    return conflicts


def update_event(event_id: str, updates: dict) -> dict | None:
    """Actualiza un evento existente."""
    events = _load_json(EVENTS_FILE)
    for e in events:
        if e.get("id") == event_id:
            # If time is being changed, check conflicts (excluding this event)
            if "time_start" in updates or "time_end" in updates or "date" in updates:
                new_date = updates.get("date", e.get("date"))
                new_start = updates.get("time_start", e.get("time_start"))
                new_end = updates.get("time_end", e.get("time_end"))
                conflicts = [
                    c for c in check_conflicts(new_date, new_start, new_end)
                    if c.get("id") != event_id
                ]
                if conflicts:
                    return {
                        "error": True,
                        "message": "Conflicto de horario al mover el evento.",
                        "conflicts": conflicts,
                    }
            e.update(updates)
            _save_json(EVENTS_FILE, events)
            return e
    return None


def delete_event(event_id: str) -> bool:
    """Elimina un evento por ID."""
    events = _load_json(EVENTS_FILE)
    original_len = len(events)
    events = [e for e in events if e.get("id") != event_id]
    if len(events) < original_len:
        _save_json(EVENTS_FILE, events)
        return True
    return False


# ---- Electoral Calendar ----

def get_electoral_calendar() -> str:
    """Devuelve el calendario electoral de Colombia 2026 con fechas clave."""
    return """
=== CALENDARIO ELECTORAL COLOMBIA 2026 ===

--- ELECCIONES PRESIDENCIALES ---

2025-12-13  Fecha limite inscripcion de candidatos ante CNE
2026-01-15  Inicio oficial de campanas presidenciales
2026-01-26  Cierre plazo inscripcion cedulas (para votar)
2026-02-01  Inicio de propaganda electoral en medios
2026-03-13  Elecciones legislativas (Senado y Camara)
2026-04-15  Inicio de periodo de silencio electoral pre-debates
2026-04-20  Primer debate presidencial oficial (tentativo)
2026-05-01  Cierre de campana en medios (veda publicitaria)
2026-05-24  Ultimo dia de propaganda electoral
2026-05-28  Veda electoral (silencio 48 horas antes)
2026-05-31  PRIMERA VUELTA PRESIDENCIAL
2026-06-01  Escrutinio oficial primera vuelta
2026-06-14  Inicio campana segunda vuelta (si aplica)
2026-06-21  SEGUNDA VUELTA PRESIDENCIAL (si aplica)
2026-08-07  Posesion del nuevo presidente

--- FECHAS CLAVE DE CAMPANA ---

Semanal      Publicacion de encuestas (viernes)
Mensual      Rendicion de cuentas de gastos de campana ante CNE
2026-03-01   Limite para alianzas y coaliciones
2026-04-30   Cierre de inscripcion de testigos electorales
2026-05-15   Sorteo de ubicacion en tarjeton electoral

--- RECORDATORIOS LEGALES ---

- Topes de gasto de campana: verificar monto actualizado con CNE
- Reportes financieros: cada 15 dias ante CNE
- Encuestas: prohibidas 1 semana antes de elecciones
- Propaganda: prohibida 48 horas antes de elecciones
- Resultados: prohibido difundir antes de cierre de votacion (4:00 PM)

--- CONSIDERACIONES OPERATIVAS ---

- Garantizar representacion en todas las mesas de votacion
- Coordinar logistica de testigos electorales a nivel nacional
- Plan de comunicacion para dia de elecciones
- Protocolo de impugnacion y recuentos
""".strip()
