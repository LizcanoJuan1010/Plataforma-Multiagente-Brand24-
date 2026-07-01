"""
PipeOs - Worker de recordatorios del calendario inteligente.

Hasta ahora NADA disparaba recordatorios: ni los eventos personalizados ni los
`alert_days_before` de campaign_calendar.yaml (config muerta). Este worker cierra
esa brecha.

Cada ciclo (~5 min) revisa:
  1. Eventos personalizados (Mongo `calendar_events`) con hora: por cada offset
     en `reminders` (24h/2h/30min por defecto) dispara un recordatorio cuando se
     alcanza el punto de aviso. Idempotente via `reminder_state` (clave por
     ocurrencia+offset). Soporta recurrencia (diaria/semanal/mensual).
  2. Hitos legales (campaign_calendar.yaml): si hoy == fecha_hito - N para algun
     N en `alert_days_before`. Idempotente via coleccion `calendar_reminder_log`.

Envio: `features.alerts.create_alert(category="agenda"|"hito")`, que ya persiste
en el dashboard, emite SSE y despacha a Telegram multi-tenant (los carve-outs en
alert_rules.should_dispatch y notifications._should_send_to_telegram garantizan
que estas categorias nunca se filtran).
"""
import asyncio
import calendar as _cal
import os
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from logger import get_logger

logger = get_logger("calendar_reminder")

_BOGOTA = ZoneInfo("America/Bogota")
CALENDAR_REMINDER_INTERVAL = int(os.getenv("CALENDAR_REMINDER_INTERVAL", "300"))
# Si un evento ya empezo hace mas de esto, no enviamos recordatorios atrasados.
_GRACE_MIN = 10

_PRIORITY_SEVERITY = {"critica": "critical", "alta": "warning", "normal": "info"}

_state = {
    "last_check_at": None,
    "running": False,
    "reminders_sent": 0,
    "errors": 0,
}


def get_reminder_status() -> dict:
    return dict(_state)


# ---- Helpers de fecha/recurrencia ----

def _add_month(d: date) -> date:
    y, mo = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    return date(y, mo, min(d.day, _cal.monthrange(y, mo)[1]))


def _parse_date(s: str) -> date | None:
    try:
        return date.fromisoformat((s or "").strip())
    except ValueError:
        return None


def _next_occurrence(event: dict, today: date) -> date | None:
    """Proxima fecha de ocurrencia (>= today para recurrentes). None si expiro."""
    base = _parse_date(event.get("date", ""))
    if base is None:
        return None
    rec = event.get("recurrence")
    until = _parse_date(event.get("recurrence_until", ""))

    if not rec:
        return base
    if base >= today:
        occ = base
    elif rec == "diaria":
        occ = today
    elif rec == "semanal":
        weeks = (today - base).days // 7
        occ = base + timedelta(weeks=weeks)
        while occ < today:
            occ += timedelta(weeks=1)
    elif rec == "mensual":
        occ = base
        while occ < today:
            occ = _add_month(occ)
    else:
        occ = base

    if until and occ > until:
        return None
    return occ


def _event_dt_utc(occ: date, time_str: str) -> datetime | None:
    """Combina fecha de ocurrencia + HH:MM (hora Colombia) -> datetime UTC."""
    try:
        h, m = time_str.split(":")
        local = datetime(occ.year, occ.month, occ.day, int(h), int(m), tzinfo=_BOGOTA)
        return local.astimezone(timezone.utc)
    except (ValueError, IndexError):
        return None


def _humanize(mins: float) -> str:
    mins = int(round(mins))
    if mins <= 0:
        return "ahora"
    if mins < 60:
        return f"en {mins} min"
    if mins < 60 * 24:
        h, m = divmod(mins, 60)
        return f"en {h}h" + (f" {m}min" if m else "")
    d = mins // (60 * 24)
    return f"en {d} dia" + ("s" if d != 1 else "")


# ---- Envio ----

async def _send(title: str, message: str, severity: str, category: str,
                entities: list[str] | None = None) -> None:
    from features.alerts import create_alert
    await create_alert(
        agent_id="calendar_reminder",
        agent_name="Recordatorio de Agenda",
        title=title,
        message=message,
        severity=severity,
        category=category,
        source_name="Calendario",
        entities=entities or [],
    )
    _state["reminders_sent"] += 1


# ---- Eventos personalizados ----

async def _check_events(db, now: datetime) -> None:
    today = now.astimezone(_BOGOTA).date()
    cursor = db["calendar_events"].find(
        {"status": {"$ne": "finalizado"}},
        {"_id": 0},
    )
    events = await cursor.to_list(length=2000)

    for ev in events:
        time_str = (ev.get("time") or "").strip()
        if not time_str:
            continue  # eventos de dia completo no llevan recordatorio por offset
        occ = _next_occurrence(ev, today)
        if occ is None:
            continue
        event_dt = _event_dt_utc(occ, time_str)
        if event_dt is None:
            continue

        mins_until = (event_dt - now).total_seconds() / 60.0
        state = ev.get("reminder_state") or {}
        occ_iso = occ.isoformat()

        # Offsets cuyo punto de aviso ya se alcanzo y aun no se han manejado.
        due = []
        for off in ev.get("reminders", []) or []:
            try:
                off = int(off)
            except (TypeError, ValueError):
                continue
            key = f"{occ_iso}:{off}"
            if key in state:
                continue
            if mins_until <= off:
                due.append(off)
        if not due:
            continue

        sets: dict[str, str] = {}
        if mins_until < -_GRACE_MIN:
            # Evento ya paso: marcar como omitidos, no enviar atrasados.
            for off in due:
                sets[f"reminder_state.{occ_iso}:{off}"] = "skipped_past"
        else:
            chosen = min(due)  # el aviso mas cercano al evento
            human = _humanize(mins_until)
            pri = ev.get("priority", "normal")
            sev = _PRIORITY_SEVERITY.get(pri, "info")
            flag = "🔴 " if pri == "critica" else "🟠 " if pri == "alta" else ""
            title = f"🗓️ {flag}{ev.get('title', 'Evento')} — {human}"
            parts = [f"📅 {occ_iso}" + (f" a las {time_str}" if time_str else "")]
            if ev.get("location"):
                parts.append(f"📍 {ev['location']}")
            if ev.get("attendees"):
                parts.append(f"👥 {ev['attendees']}")
            if ev.get("description"):
                parts.append(ev["description"])
            if ev.get("link"):
                parts.append(f"🔗 {ev['link']}")
            await _send(title, "\n".join(parts), sev, "agenda")
            nowiso = now.isoformat()
            for off in due:
                sets[f"reminder_state.{occ_iso}:{off}"] = nowiso if off == chosen else "skipped"

        if sets:
            await db["calendar_events"].update_one({"id": ev["id"]}, {"$set": sets})


# ---- Hitos legales (campaign_calendar.yaml) ----

async def _check_milestones(db, now: datetime) -> None:
    from features.campaign_calendar import get_milestones

    for m in get_milestones(now):
        dr = m.get("days_remaining")
        for n in m.get("alert_days_before", []) or []:
            try:
                n = int(n)
            except (TypeError, ValueError):
                continue
            if dr != n:
                continue
            doc_id = f"ms:{m['date']}:{n}"
            res = await db["calendar_reminder_log"].update_one(
                {"_id": doc_id},
                {"$setOnInsert": {"fired_at": now.isoformat(), "milestone": m["name"]}},
                upsert=True,
            )
            if res.upserted_id is None:
                continue  # ya disparado
            sev = m.get("severity", "info")
            when = "hoy" if n == 0 else f"en {n} dia" + ("s" if n != 1 else "")
            title = f"⚖️ Hito electoral {when}: {m['name']}"
            msg = (m.get("description") or "") + f"\n\n📅 Fecha: {m['date']}"
            await _send(title, msg.strip(), sev, "hito")


# ---- Loop ----

async def _run_cycle() -> None:
    from db import get_db
    db = get_db()
    if db is None:
        logger.warning("[CalendarReminder] sin conexion Mongo, ciclo omitido")
        return
    now = datetime.now(timezone.utc)
    await _check_events(db, now)
    await _check_milestones(db, now)
    _state["last_check_at"] = now.isoformat()


async def calendar_reminder_loop() -> None:
    """Background task supervisado: dispara recordatorios de agenda e hitos."""
    logger.info(f"[CalendarReminder] Loop iniciado (cada {CALENDAR_REMINDER_INTERVAL}s)")
    await asyncio.sleep(60)  # esperar warmup de DB/servicios
    consecutive_errors = 0

    while True:
        try:
            _state["running"] = True
            await _run_cycle()
            consecutive_errors = 0
        except asyncio.CancelledError:
            logger.info("[CalendarReminder] Cancelado")
            break
        except Exception as e:  # noqa: BLE001
            consecutive_errors += 1
            _state["errors"] += 1
            backoff = min(60 * (2 ** consecutive_errors), 3600)
            logger.error(
                f"[CalendarReminder] Error (#{consecutive_errors}, backoff {backoff}s): {e}",
                exc_info=True,
            )
            await asyncio.sleep(backoff)
            continue
        finally:
            _state["running"] = False

        await asyncio.sleep(CALENDAR_REMINDER_INTERVAL)
