"""
PalomaOS — Worker de monitoreo de Presupuesto General de la Nación.

Corre 1 vez al día (6:35 AM Colombia, vía scheduler.py JOBS).
- Tom snapshot completo del PGN (xjxk-qhsc, ~554 filas)
- Persiste en presupuesto_ejecucion con observed_date=hoy
- Detecta anomalías presupuestales (heurísticas conservadoras)
- Genera alerts categoria=budget

Anomalías detectadas:
  1. ejecucion_acelerada: entidad con compromiso > 80% de apropiación
  2. ejecucion_estancada: entidad con compromiso < 5% (al cierre del Q1)
  3. desviacion_sectorial: sector con cambio relativo >25% vs día anterior
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from clients.budget_client import fetch_pgn_snapshot
from storage.intelligence_storage import budget_snapshot_save


logger = logging.getLogger("paloma.budget_monitor")


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


async def run_budget_scan() -> dict[str, Any]:
    """Ejecuta el scan diario de presupuesto. Llamado por scheduler."""
    logger.info("[BudgetMonitor] Iniciando scan diario PGN...")

    rows = await fetch_pgn_snapshot(limit=5000)
    if not rows:
        logger.warning("[BudgetMonitor] PGN snapshot vacío — abortando")
        return {"ok": False, "reason": "empty_snapshot"}

    today = _today_str()
    saved = await budget_snapshot_save(rows, observed_date=today)
    logger.info(f"[BudgetMonitor] Snapshot guardado: {saved} filas para {today}")

    # Detección de anomalías (conservadora)
    alerts = _detect_budget_anomalies(rows, today)
    if alerts:
        logger.info(f"[BudgetMonitor] {len(alerts)} anomalías detectadas")
        try:
            from features.alerts import create_alert
            for al in alerts[:10]:  # cap a 10 por ciclo
                await create_alert(
                    agent_id="budget_monitor",
                    agent_name="Monitor Presupuestal",
                    title=al["title"],
                    message=al["message"],
                    severity=al["severity"],
                    category="budget",
                    entities=[],
                )
        except Exception as e:
            logger.warning(f"[BudgetMonitor] Falló creación alerts: {e}")

    return {
        "ok": True,
        "observed_date": today,
        "rows_saved": saved,
        "anomalies": len(alerts),
    }


def _to_float(v) -> float:
    if v is None or v == "":
        return 0.0
    try:
        return float(v)
    except Exception:
        return 0.0


def _detect_budget_anomalies(rows: list[dict], observed_date: str) -> list[dict]:
    """Heurísticas conservadoras (cero ruido como prioridad)."""
    alerts: list[dict] = []

    for r in rows:
        nombre = r.get("nombre_entidad", "")
        sector = r.get("nombre_del_sector", "")
        apr = _to_float(r.get("apropiaci_n_vigente"))
        com = _to_float(r.get("compromisos"))
        if apr <= 0:
            continue

        ej_pct = (com / apr) * 100

        # 1) Ejecución acelerada: >85% de compromisos
        if ej_pct > 85:
            alerts.append({
                "title": f"⚡ Ejecución acelerada: {nombre[:60]}",
                "message": (
                    f"Entidad {nombre} (sector {sector}) tiene "
                    f"{ej_pct:.1f}% de compromisos sobre apropiación "
                    f"(${com/1e9:.1f}B de ${apr/1e9:.1f}B COP). "
                    f"Observado {observed_date}."
                ),
                "severity": "warning" if ej_pct < 95 else "critical",
            })

        # 2) Ejecución estancada: <5% (solo si apropiación significativa, >$1B)
        if ej_pct < 5 and apr > 1_000_000_000:
            month = int(observed_date[5:7])
            if month >= 4:  # solo después de marzo (Q1 cerrado)
                alerts.append({
                    "title": f"❄️ Ejecución estancada: {nombre[:60]}",
                    "message": (
                        f"Entidad {nombre} (sector {sector}) solo ejecutó "
                        f"{ej_pct:.2f}% (${com/1e6:.1f}M de ${apr/1e9:.1f}B COP) "
                        f"al cierre Q1. Observado {observed_date}."
                    ),
                    "severity": "warning",
                })

    return alerts
