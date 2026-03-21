"""
PalomaOS - Campaign Countdown Scheduler.
Motor temporal central que ejecuta tareas programadas:
  - Daily Intelligence Brief (6 AM COT)
  - Calendar milestone checks (medianoche COT)
  - Compliance nightly audit (2 AM COT)
  - Monitor weight adjustment (lunes)
Usa APScheduler con AsyncIOScheduler (sin Redis, single-process).
"""
import traceback
from datetime import date, datetime, timezone
from pathlib import Path

import yaml
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from config import BASE_DIR, ELECTION_DATE
from activity_log import log_activity_start, log_activity_end
from alerts import create_alert
from event_bus import emit

# ---------------------------------------------------------------------------
# Campaign Calendar loader
# ---------------------------------------------------------------------------

_CALENDAR_PATH = BASE_DIR / "campaign_calendar.yaml"
_calendar_cache: dict | None = None
_calendar_mtime: float = 0


def _load_calendar() -> dict:
    """Load campaign_calendar.yaml with hot-reload on file change."""
    global _calendar_cache, _calendar_mtime
    try:
        mtime = _CALENDAR_PATH.stat().st_mtime
    except OSError:
        return _calendar_cache or {}
    if _calendar_cache is not None and mtime == _calendar_mtime:
        return _calendar_cache
    with open(_CALENDAR_PATH, "r", encoding="utf-8") as f:
        _calendar_cache = yaml.safe_load(f) or {}
    _calendar_mtime = mtime
    print("[Scheduler] campaign_calendar.yaml recargado")
    return _calendar_cache


def _parse_election_date() -> date:
    """Parse ELECTION_DATE env var or calendar yaml."""
    if ELECTION_DATE:
        return date.fromisoformat(ELECTION_DATE)
    cal = _load_calendar()
    return date.fromisoformat(cal.get("election_date", "2026-05-31"))


# ---------------------------------------------------------------------------
# Campaign phase logic
# ---------------------------------------------------------------------------

def get_current_phase(days_left: int, phases: list[dict]) -> dict | None:
    """Return current campaign phase based on days to election."""
    # Phases are sorted by until_days descending; pick the first one where
    # days_left <= until_days
    sorted_phases = sorted(phases, key=lambda p: p.get("until_days", 0))
    for phase in sorted_phases:
        if days_left <= phase.get("until_days", 0):
            return phase
    # If days_left > all thresholds, return the largest phase
    return sorted_phases[-1] if sorted_phases else None


def get_calendar_info() -> dict:
    """Public helper: returns calendar state for API endpoints."""
    cal = _load_calendar()
    election = _parse_election_date()
    today = date.today()
    days_left = (election - today).days

    phases = cal.get("phases", [])
    current_phase = get_current_phase(days_left, phases)

    milestones = cal.get("milestones", [])
    upcoming = []
    for m in milestones:
        m_date = date.fromisoformat(m["date"])
        m_days = (m_date - today).days
        if m_days >= 0:
            upcoming.append({
                "name": m["name"],
                "date": m["date"],
                "days_remaining": m_days,
                "severity": m.get("severity", "info"),
                "description": m.get("description", ""),
            })
    upcoming.sort(key=lambda x: x["days_remaining"])

    return {
        "election_date": election.isoformat(),
        "days_to_election": days_left,
        "current_phase": {
            "name": current_phase["name"],
            "monitor_weight_multiplier": current_phase.get("monitor_weight_multiplier", 1.0),
            "alert_threshold": current_phase.get("alert_threshold", "normal"),
        } if current_phase else None,
        "upcoming_milestones": upcoming[:10],
    }


# ---------------------------------------------------------------------------
# CampaignScheduler class
# ---------------------------------------------------------------------------

class CampaignScheduler:
    """Orchestrates all scheduled campaign tasks via APScheduler."""

    def __init__(self):
        self._scheduler = AsyncIOScheduler()
        self._election_date = _parse_election_date()
        self._last_phase_name: str | None = None
        # References set after init by app.py lifespan
        self._brief_generator = None
        self._compliance_engine = None

    def set_brief_generator(self, gen):
        self._brief_generator = gen

    def set_compliance_engine(self, engine):
        self._compliance_engine = engine

    @property
    def days_to_election(self) -> int:
        return (self._election_date - date.today()).days

    async def start(self) -> None:
        """Register and start all scheduled jobs."""

        # 1. Daily Brief — 6:00 AM COT = 11:00 UTC
        self._scheduler.add_job(
            self._run_daily_brief,
            CronTrigger(hour=11, minute=0),
            id="daily_brief",
            replace_existing=True,
        )

        # 2. Calendar milestone check — medianoche COT = 05:00 UTC
        self._scheduler.add_job(
            self._run_calendar_check,
            CronTrigger(hour=5, minute=0),
            id="calendar_check",
            replace_existing=True,
        )

        # 3. Compliance nightly audit — 2:00 AM COT = 07:00 UTC
        self._scheduler.add_job(
            self._run_compliance_audit,
            CronTrigger(hour=7, minute=0),
            id="compliance_audit",
            replace_existing=True,
        )

        # 4. Monitor weight adjustment — every Monday 00:30 COT = 05:30 UTC
        self._scheduler.add_job(
            self._adjust_monitor_weights,
            CronTrigger(day_of_week="mon", hour=5, minute=30),
            id="weight_adjustment",
            replace_existing=True,
        )

        self._scheduler.start()
        print(f"[Scheduler] Iniciado — {self.days_to_election} dias para la eleccion")

    async def stop(self) -> None:
        """Gracefully shutdown scheduler."""
        self._scheduler.shutdown(wait=False)
        print("[Scheduler] Detenido")

    # ------------------------------------------------------------------
    # Job: Daily Brief
    # ------------------------------------------------------------------

    async def _run_daily_brief(self) -> None:
        """Generate and distribute the daily intelligence briefing."""
        emit("scheduler_task", {"task_name": "daily_brief"})
        if not self._brief_generator:
            print("[Scheduler] brief_generator no configurado, saltando daily brief")
            return
        aid = await log_activity_start("scheduler", "Campaign Scheduler", "daily_brief_trigger")
        try:
            print("[Scheduler] Generando briefing diario...")
            result = await self._brief_generator.generate_and_distribute()
            print(f"[Scheduler] Briefing generado: {result.get('id', 'unknown')}")
            await log_activity_end(aid, "success", result)
        except Exception as e:
            print(f"[Scheduler] Error en daily brief: {e}")
            traceback.print_exc()
            await log_activity_end(aid, "error", error=str(e))
            await create_alert(
                agent_id="scheduler",
                agent_name="Campaign Scheduler",
                title="Error generando briefing diario",
                message=str(e)[:300],
                severity="warning",
                category="system",
            )

    # ------------------------------------------------------------------
    # Job: Calendar Check
    # ------------------------------------------------------------------

    async def _run_calendar_check(self) -> None:
        """Check milestones and phase transitions."""
        emit("scheduler_task", {"task_name": "calendar_check"})
        aid = await log_activity_start("scheduler", "Campaign Scheduler", "calendar_check")
        try:
            cal = _load_calendar()
            today = date.today()
            days_left = self.days_to_election
            alerts_created = 0

            # Check milestones
            for milestone in cal.get("milestones", []):
                m_date = date.fromisoformat(milestone["date"])
                days_remaining = (m_date - today).days

                alert_days = milestone.get("alert_days_before", [])
                if isinstance(alert_days, int):
                    alert_days = [alert_days]

                if days_remaining in alert_days:
                    await create_alert(
                        agent_id="scheduler",
                        agent_name="Campaign Scheduler",
                        title=f"{'ALERTA' if days_remaining <= 3 else 'Recordatorio'}: {milestone['name']}",
                        message=(
                            f"{milestone.get('description', milestone['name'])}\n\n"
                            f"Faltan {days_remaining} dia(s) — Fecha: {milestone['date']}"
                        ),
                        severity=milestone.get("severity", "info"),
                        category="calendar",
                    )
                    alerts_created += 1
                    print(f"[Scheduler] Alerta calendario: {milestone['name']} en {days_remaining} dias")

            # Check phase transition
            phases = cal.get("phases", [])
            current = get_current_phase(days_left, phases)
            if current and current["name"] != self._last_phase_name:
                if self._last_phase_name is not None:
                    await create_alert(
                        agent_id="scheduler",
                        agent_name="Campaign Scheduler",
                        title=f"Cambio de fase: {current['name']}",
                        message=(
                            f"La campana entra en fase '{current['name']}'. "
                            f"Multiplicador de monitor: {current.get('monitor_weight_multiplier', 1.0)}x. "
                            f"Umbral de alertas: {current.get('alert_threshold', 'normal')}. "
                            f"Faltan {days_left} dias para la eleccion."
                        ),
                        severity="warning",
                        category="calendar",
                    )
                    alerts_created += 1
                self._last_phase_name = current["name"]

            await log_activity_end(aid, "success", {
                "days_to_election": days_left,
                "phase": current["name"] if current else None,
                "alerts_created": alerts_created,
            })
        except Exception as e:
            print(f"[Scheduler] Error en calendar check: {e}")
            traceback.print_exc()
            await log_activity_end(aid, "error", error=str(e))

    # ------------------------------------------------------------------
    # Job: Compliance Audit
    # ------------------------------------------------------------------

    async def _run_compliance_audit(self) -> None:
        """Run nightly compliance audit on sent messages."""
        emit("scheduler_task", {"task_name": "compliance_audit"})
        if not self._compliance_engine:
            print("[Scheduler] compliance_engine no configurado, saltando auditoria")
            return
        aid = await log_activity_start("scheduler", "Campaign Scheduler", "compliance_audit_trigger")
        try:
            from compliance_audit import run_nightly_audit
            print("[Scheduler] Ejecutando auditoria de compliance nocturna...")
            result = await run_nightly_audit(self._compliance_engine)
            print(f"[Scheduler] Auditoria completada: {result.get('violations_found', 0)} violaciones")
            await log_activity_end(aid, "success", {
                "messages_checked": result.get("messages_checked", 0),
                "violations_found": result.get("violations_found", 0),
            })
        except Exception as e:
            print(f"[Scheduler] Error en compliance audit: {e}")
            traceback.print_exc()
            await log_activity_end(aid, "error", error=str(e))

    # ------------------------------------------------------------------
    # Job: Monitor Weight Adjustment
    # ------------------------------------------------------------------

    async def _adjust_monitor_weights(self) -> None:
        """Adjust monitor watchlist weights based on campaign phase."""
        emit("scheduler_task", {"task_name": "weight_adjustment"})
        aid = await log_activity_start("scheduler", "Campaign Scheduler", "weight_adjustment")
        try:
            cal = _load_calendar()
            days_left = self.days_to_election
            phases = cal.get("phases", [])
            current = get_current_phase(days_left, phases)

            if not current:
                await log_activity_end(aid, "success", {"skipped": "no_phase"})
                return

            multiplier = current.get("monitor_weight_multiplier", 1.0)
            if multiplier == 1.0:
                await log_activity_end(aid, "success", {"skipped": "multiplier_1.0"})
                return  # No adjustment needed

            print(f"[Scheduler] Ajustando pesos del monitor: x{multiplier} (fase: {current['name']})")

            # We don't overwrite the YAML — instead we set a runtime multiplier
            # that the MonitorConfig can read. Store it in a lightweight file.
            runtime_path = BASE_DIR / "monitor_data" / "phase_multiplier.yaml"
            runtime_path.parent.mkdir(exist_ok=True)
            with open(runtime_path, "w", encoding="utf-8") as f:
                yaml.dump({
                    "multiplier": multiplier,
                    "phase": current["name"],
                    "days_to_election": days_left,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }, f)

            print(f"[Scheduler] Multiplicador de fase guardado: {multiplier}x")
            await log_activity_end(aid, "success", {
                "phase": current["name"], "multiplier": multiplier,
            })
        except Exception as e:
            print(f"[Scheduler] Error en weight adjustment: {e}")
            traceback.print_exc()
            await log_activity_end(aid, "error", error=str(e))
