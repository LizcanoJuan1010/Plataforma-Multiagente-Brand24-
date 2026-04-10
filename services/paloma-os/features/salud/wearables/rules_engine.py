"""
Health-data rules engine.

Receives normalized samples after each Terra webhook, evaluates each one
against threshold rules, and when a rule fires asks Claude (via the
existing llm_router) to enrich the alert with a human-friendly summary
and recommendation.

Rule philosophy: keep rules simple and explicit here. Claude provides the
contextual narrative — not the trigger logic. This keeps alerts predictable
and auditable.
"""
from __future__ import annotations

import json
import logging
from typing import Any

from core.llm_router import get_client_for_agent
from .service import AlertService, SampleService
from .sse_hub import publish_user

log = logging.getLogger("health_rules")


# Each rule: {metric, condition(value, baseline) -> bool, severity, label}
def _critical_high(threshold):
    return lambda v, b: v is not None and v > threshold


def _critical_low(threshold):
    return lambda v, b: v is not None and v < threshold


def _drop_vs_baseline(pct):
    def fn(v, b):
        if v is None or not b:
            return False
        return v < b * (1 - pct)
    return fn


RULES: list[dict[str, Any]] = [
    {
        "metric": "heart_rate_resting",
        "check": _critical_high(100),
        "severity": "warning",
        "label": "FC en reposo elevada",
    },
    {
        "metric": "heart_rate_resting",
        "check": _critical_low(40),
        "severity": "critical",
        "label": "FC en reposo muy baja (bradicardia)",
    },
    {
        "metric": "heart_rate",
        "check": _critical_high(180),
        "severity": "warning",
        "label": "FC pico extremadamente alta",
    },
    {
        "metric": "spo2",
        "check": _critical_low(92),
        "severity": "critical",
        "label": "Saturacion de oxigeno baja",
    },
    {
        "metric": "sleep_duration_min",
        "check": _critical_low(300),  # < 5h
        "severity": "warning",
        "label": "Sueno insuficiente (< 5h)",
    },
    {
        "metric": "recovery_score",
        "check": _critical_low(30),
        "severity": "warning",
        "label": "Recuperacion baja (Whoop)",
    },
    {
        "metric": "hrv",
        "check": _drop_vs_baseline(0.30),
        "severity": "warning",
        "label": "HRV en caida vs baseline 7d",
    },
    {
        "metric": "blood_pressure_systolic",
        "check": _critical_high(160),
        "severity": "critical",
        "label": "Presion sistolica muy alta",
    },
    {
        "metric": "blood_pressure_diastolic",
        "check": _critical_high(100),
        "severity": "critical",
        "label": "Presion diastolica muy alta",
    },
]


async def _ai_enrich(metric: str, value: Any, baseline: float | None, label: str, severity: str) -> dict:
    """Asks Claude for {summary, recommendation}. Falls back gracefully on failure."""
    try:
        client, model = get_client_for_agent("salud_ai_alerts")
        prompt = f"""Eres un asistente medico (no diagnostico, solo orientacion).
Acabas de recibir una alerta de salud:
- Metrica: {metric}
- Valor actual: {value}
- Baseline 7 dias: {baseline if baseline is not None else 'no disponible'}
- Severidad: {severity}
- Regla: {label}

Devuelve JSON estricto con esta forma exacta:
{{"summary": "<2 frases en espanol explicando que significa>", "recommendation": "<1-2 acciones concretas y seguras; si severidad es critical, recomienda contactar a un profesional de salud>"}}
No agregues texto fuera del JSON."""
        resp = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3,
            max_tokens=400,
        )
        raw = resp.choices[0].message.content or "{}"
        # Strip code fences if Claude adds them
        raw = raw.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        data = json.loads(raw)
        return {
            "summary": str(data.get("summary", "")),
            "recommendation": str(data.get("recommendation", "")),
        }
    except Exception as e:
        log.warning("AI enrichment failed for %s: %s", metric, e)
        return {
            "summary": f"{label}: valor {value}.",
            "recommendation": "Consulta a un profesional de salud si los valores persisten.",
        }


async def evaluate_samples(user_id: str, samples: list[dict]) -> list[dict]:
    """
    Iterates samples, fires rules, persists alerts, pushes them via SSE.
    Returns the list of created alerts.
    """
    created: list[dict] = []
    # Group samples by metric → keep only latest value per metric for rule eval
    latest_per_metric: dict[str, dict] = {}
    for s in samples:
        m = s.get("metric")
        if not m:
            continue
        prev = latest_per_metric.get(m)
        if not prev or s.get("ts") > prev.get("ts"):
            latest_per_metric[m] = s

    for rule in RULES:
        metric = rule["metric"]
        sample = latest_per_metric.get(metric)
        if not sample:
            continue
        value = sample.get("value")
        baseline = await SampleService.baseline(user_id, metric, days=7)
        try:
            triggered = rule["check"](value, baseline)
        except Exception:
            triggered = False
        if not triggered:
            continue
        ai = await _ai_enrich(metric, value, baseline, rule["label"], rule["severity"])
        alert = await AlertService.create(
            user_id=user_id,
            metric=metric,
            value=value,
            severity=rule["severity"],
            rule_type=rule["label"],
            ai_summary=ai["summary"],
            ai_recommendation=ai["recommendation"],
        )
        created.append(alert)
        await publish_user(user_id, "alert", alert)

    return created
