"""
PipeOs - Export iCalendar (.ics) del calendario.

Genera un feed RFC 5545 a mano (sin dependencias nuevas, evita rebuild del
contenedor) para suscribir/importar en Google Calendar, Apple Calendar, etc.
"""
from datetime import datetime, timezone, timedelta

_PRODID = "-//PalomaOS//Calendario Inteligente//ES"
_TZID = "America/Bogota"
_CATEGORY_LABEL = {
    "reunion": "Reunion", "tarea": "Tarea", "hito": "Hito", "otro": "Otro",
}


def _escape(text: str) -> str:
    """Escapa texto segun RFC 5545 (orden importa: backslash primero)."""
    return (
        (text or "")
        .replace("\\", "\\\\")
        .replace(";", "\\;")
        .replace(",", "\\,")
        .replace("\n", "\\n")
    )


def _fold(line: str) -> str:
    """Plega lineas a <=75 octets con continuacion (espacio inicial)."""
    if len(line) <= 75:
        return line
    out, chunk = [], line
    out.append(chunk[:75])
    chunk = chunk[75:]
    while chunk:
        out.append(" " + chunk[:74])
        chunk = chunk[74:]
    return "\r\n".join(out)


def _add_minutes(date: str, time: str, minutes: int) -> tuple[str, str]:
    """Suma minutos a (YYYY-MM-DD, HH:MM) -> (YYYY-MM-DD, HH:MM)."""
    dt = datetime.fromisoformat(f"{date}T{time}") + timedelta(minutes=minutes)
    return dt.date().isoformat(), dt.strftime("%H:%M")


def _event_to_vevent(e: dict, dtstamp: str) -> list[str]:
    date = e.get("date", "")
    if not date:
        return []
    try:
        datetime.fromisoformat(date)
    except ValueError:
        return []

    uid = f"{e.get('id', 'evt')}@paloma-os"
    lines = ["BEGIN:VEVENT", f"UID:{uid}", f"DTSTAMP:{dtstamp}"]

    time = (e.get("time") or "").strip()
    if time:
        end_time = (e.get("end_time") or "").strip()
        end_date = date
        if not end_time:
            end_date, end_time = _add_minutes(date, time, 60)
        d = date.replace("-", "")
        lines.append(f"DTSTART;TZID={_TZID}:{d}T{time.replace(':', '')}00")
        lines.append(f"DTEND;TZID={_TZID}:{end_date.replace('-', '')}T{end_time.replace(':', '')}00")
    else:
        # Evento de dia completo (DATE), DTEND exclusivo = dia siguiente.
        start = datetime.fromisoformat(date).date()
        end = start + timedelta(days=1)
        lines.append(f"DTSTART;VALUE=DATE:{start.isoformat().replace('-', '')}")
        lines.append(f"DTEND;VALUE=DATE:{end.isoformat().replace('-', '')}")

    cat = _CATEGORY_LABEL.get(e.get("category", ""), "Evento")
    pri = e.get("priority", "normal")
    summary = e.get("title", "Evento")
    if pri == "critica":
        summary = f"[CRITICO] {summary}"
    elif pri == "alta":
        summary = f"[ALTA] {summary}"
    lines.append(f"SUMMARY:{_escape(summary)}")

    desc_parts = []
    if e.get("description"):
        desc_parts.append(e["description"])
    if e.get("attendees"):
        desc_parts.append(f"Asistentes: {e['attendees']}")
    if e.get("link"):
        desc_parts.append(f"Link: {e['link']}")
    desc_parts.append(f"Categoria: {cat} | Estado: {e.get('status', 'pendiente')}")
    lines.append(f"DESCRIPTION:{_escape(' \\n '.join(desc_parts))}")

    if e.get("location"):
        lines.append(f"LOCATION:{_escape(e['location'])}")
    if e.get("link"):
        lines.append(f"URL:{_escape(e['link'])}")
    # Prioridad iCal: 1 (alta) .. 9 (baja).
    lines.append(f"PRIORITY:{1 if pri == 'critica' else 3 if pri == 'alta' else 5}")

    # VALARM por cada recordatorio configurado (offset en minutos antes).
    for off in e.get("reminders", []) or []:
        try:
            off = int(off)
        except (TypeError, ValueError):
            continue
        if off <= 0:
            continue
        lines += [
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            f"DESCRIPTION:{_escape('Recordatorio: ' + summary)}",
            f"TRIGGER:-PT{off}M",
            "END:VALARM",
        ]

    lines.append("END:VEVENT")
    return lines


def events_to_ics(events: list[dict]) -> str:
    """Serializa eventos a un documento VCALENDAR completo."""
    dtstamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        f"PRODID:{_PRODID}",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Calendario Paloma",
        f"X-WR-TIMEZONE:{_TZID}",
    ]
    for e in events:
        out += _event_to_vevent(e, dtstamp)
    out.append("END:VCALENDAR")
    return "\r\n".join(_fold(line) for line in out) + "\r\n"
