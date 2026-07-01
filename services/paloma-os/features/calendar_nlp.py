"""
PipeOs - Calendario inteligente: lenguaje natural + briefing IA.

- parse_event_text(): texto libre -> borrador de evento estructurado (quick-add
  estilo Fantastical/Reclaim). NO persiste; el usuario confirma en la UI.
- generate_event_brief(): brief de preparacion por evento (estilo Fellow/Gong):
  objetivo, asistentes, talking points, riesgos, logistica.

Usa el cliente LLM compartido (DeepSeek v4-flash) via config.get_llm_client.
"""
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from config import get_llm_client, MODEL_NAME
from core.agents import _loads_lenient
from logger import get_logger

logger = get_logger("calendar_nlp")

_BOGOTA = ZoneInfo("America/Bogota")
_DOW_ES = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"]

VALID_CATEGORIES = {"reunion", "tarea", "hito", "otro"}
VALID_PRIORITIES = {"normal", "alta", "critica"}


def _now_bogota() -> datetime:
    return datetime.now(timezone.utc).astimezone(_BOGOTA)


_PARSE_SYSTEM = """Eres un parser de eventos de calendario para una campana politica en Colombia.
Conviertes una instruccion en lenguaje natural (espanol) en UN objeto JSON.

Devuelve EXCLUSIVAMENTE el JSON, sin texto antes ni despues, sin ```.

Campos del JSON:
- "title": string corto y claro (obligatorio).
- "date": "YYYY-MM-DD". Resuelve fechas relativas ("hoy", "manana", "el martes",
  "proximo lunes", "en 3 dias") contra la fecha actual dada. Si no se menciona
  fecha, usa hoy.
- "time": "HH:MM" 24h, o "" si no se menciona. Interpreta "3pm"->"15:00",
  "9 de la manana"->"09:00", "medio dia"->"12:00".
- "end_time": "HH:MM" si se menciona duracion/fin, si no "".
- "category": uno de ["reunion","tarea","hito","otro"]. Reuniones/llamadas/
  entrevistas/debates="reunion"; pendientes/entregables="tarea"; fechas clave/
  limites="hito"; resto="otro".
- "priority": uno de ["normal","alta","critica"]. Eleva a "alta" si dice
  "importante"/"prioritario"; "critica" si dice "urgente"/"critico"/"clave".
- "location": lugar si se menciona, si no "".
- "attendees": personas/equipos mencionados separados por coma, si no "".
- "description": detalle adicional util, si no "".

Responde solo con el JSON."""


async def parse_event_text(text: str) -> dict:
    """Texto libre -> borrador de evento. Devuelve dict con los campos del form;
    nunca lanza al caller con basura (sanitiza la salida del modelo)."""
    now = _now_bogota()
    ctx = (
        f"Fecha actual: {now.date().isoformat()} ({_DOW_ES[now.weekday()]}), "
        f"hora {now.strftime('%H:%M')} (Colombia). "
        f"Instruccion del usuario: {text}"
    )
    client = get_llm_client()
    resp = await client.chat.completions.create(
        model=MODEL_NAME,
        messages=[
            {"role": "system", "content": _PARSE_SYSTEM},
            {"role": "user", "content": ctx},
        ],
        temperature=0.1,
        max_tokens=600,
        timeout=60,
    )
    raw = (resp.choices[0].message.content or "").strip()
    data = _loads_lenient(raw)
    if not isinstance(data, dict):
        logger.warning(f"[CalendarNLP] salida no-dict: {raw[:200]}")
        data = {}
    return _sanitize_draft(data, now)


def _sanitize_draft(d: dict, now: datetime) -> dict:
    """Valida/normaliza el borrador del LLM a la forma exacta del form."""
    def _s(key: str) -> str:
        v = d.get(key, "")
        return v.strip() if isinstance(v, str) else ""

    # date
    date = _s("date")
    try:
        datetime.fromisoformat(date)
    except ValueError:
        date = now.date().isoformat()

    # time / end_time -> validar HH:MM
    def _time(key: str) -> str:
        t = _s(key)
        try:
            h, m = t.split(":")
            if 0 <= int(h) <= 23 and 0 <= int(m) <= 59:
                return f"{int(h):02d}:{int(m):02d}"
        except (ValueError, IndexError):
            pass
        return ""

    cat = _s("category")
    pri = _s("priority")
    return {
        "title": _s("title") or "Evento",
        "date": date,
        "time": _time("time"),
        "end_time": _time("end_time"),
        "category": cat if cat in VALID_CATEGORIES else "reunion",
        "priority": pri if pri in VALID_PRIORITIES else "normal",
        "location": _s("location"),
        "attendees": _s("attendees"),
        "description": _s("description"),
    }


_BRIEF_SYSTEM = """Eres el Gestor de Agenda de una campana presidencial en Colombia (2026).
Generas un BRIEF DE PREPARACION conciso y accionable para un evento de agenda.

Estructura (markdown, sin preambulos):
## Objetivo
1-2 frases: por que importa este evento para la campana.
## Quien asiste / contraparte
Que sabemos de los asistentes y como tratarlos. Si no hay datos, dilo.
## Puntos clave / talking points
3-5 vinetas accionables.
## Riesgos y como mitigarlos
2-3 vinetas (preguntas incomodas, sensibilidades, prensa).
## Logistica y preparacion
Documentos, vestuario, tiempos, material a llevar.

Se especifico y breve. No inventes datos duros; si faltan, marca [verificar]."""


async def generate_event_brief(event: dict) -> str:
    """Brief de preparacion para un evento (markdown)."""
    detail = "\n".join(filter(None, [
        f"Titulo: {event.get('title', '')}",
        f"Tipo: {event.get('category', '')}",
        f"Prioridad: {event.get('priority', 'normal')}",
        f"Fecha: {event.get('date', '')} {event.get('time', '')}".strip(),
        f"Lugar: {event.get('location', '')}" if event.get("location") else "",
        f"Asistentes: {event.get('attendees', '')}" if event.get("attendees") else "",
        f"Descripcion: {event.get('description', '')}" if event.get("description") else "",
    ]))
    client = get_llm_client()
    resp = await client.chat.completions.create(
        model=MODEL_NAME,
        messages=[
            {"role": "system", "content": _BRIEF_SYSTEM},
            {"role": "user", "content": f"Evento a preparar:\n{detail}"},
        ],
        temperature=0.4,
        max_tokens=1200,
        timeout=120,
    )
    return (resp.choices[0].message.content or "").strip()
