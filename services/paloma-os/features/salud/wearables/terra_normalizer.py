"""
Normalizes Terra webhook payloads into our internal `samples` shape.

Terra webhooks deliver several "types" with different schemas:
  - body         → heart rate, HRV, SpO2, blood pressure, temperature
  - daily        → steps, calories, distance
  - sleep        → duration, sleep score
  - activity     → exercise sessions
  - athlete      → recovery score, strain (Whoop)

We extract a flat list of {user_id, provider, metric, value, unit, ts}.
Where Terra exposes time-series samples (e.g. heart_rate_samples), we emit one
sample per data point. Where it exposes daily summaries, we emit one sample for
the day.

This module is intentionally permissive: unknown fields are ignored, missing
fields are skipped. Terra's schemas evolve frequently — new metrics can be
added by extending _METRIC_EXTRACTORS.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Iterable


def _parse_ts(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except Exception:
            pass
    return datetime.now(timezone.utc)


def normalize_payload(
    payload: dict, user_id: str, provider: str
) -> list[dict]:
    """
    payload: a single Terra webhook event with a `data` array (or `data` object).
    Returns a list of samples ready for SampleService.insert_samples.
    """
    out: list[dict] = []
    payload_type = (payload.get("type") or "").lower()
    data = payload.get("data") or []
    if isinstance(data, dict):
        data = [data]

    for item in data:
        if payload_type == "body":
            out.extend(_extract_body(item, user_id, provider))
        elif payload_type == "daily":
            out.extend(_extract_daily(item, user_id, provider))
        elif payload_type == "sleep":
            out.extend(_extract_sleep(item, user_id, provider))
        elif payload_type == "activity":
            out.extend(_extract_activity(item, user_id, provider))
        elif payload_type == "athlete":
            out.extend(_extract_athlete(item, user_id, provider))
    return out


def _make(user_id: str, provider: str, metric: str, value: Any, unit: str, ts: Any) -> dict:
    return {
        "user_id": user_id,
        "provider": provider,
        "metric": metric,
        "value": value,
        "unit": unit,
        "ts": _parse_ts(ts),
    }


def _samples_array(item: dict, key: str) -> Iterable[dict]:
    arr = item.get(key) or []
    return arr if isinstance(arr, list) else []


def _extract_body(item: dict, user_id: str, provider: str) -> list[dict]:
    out: list[dict] = []
    hr = item.get("heart_data") or {}

    # Time-series HR samples
    for s in _samples_array(hr, "heart_rate_samples"):
        bpm = s.get("bpm")
        if bpm is not None:
            out.append(_make(user_id, provider, "heart_rate", bpm, "bpm", s.get("timestamp")))

    # Resting HR (summary)
    summary = hr.get("heart_rate_data") or hr.get("summary") or {}
    rhr = summary.get("resting_hr_bpm")
    if rhr is not None:
        out.append(_make(user_id, provider, "heart_rate_resting", rhr, "bpm", item.get("metadata", {}).get("end_time")))

    # HRV
    hrv = summary.get("hrv_rmssd") or summary.get("avg_hrv_rmssd")
    if hrv is not None:
        out.append(_make(user_id, provider, "hrv", hrv, "ms", item.get("metadata", {}).get("end_time")))

    # SpO2
    oxygen = item.get("oxygen_data") or {}
    for s in _samples_array(oxygen, "saturation_samples"):
        pct = s.get("percentage")
        if pct is not None:
            out.append(_make(user_id, provider, "spo2", pct, "%", s.get("timestamp")))

    # Blood pressure
    bp = item.get("blood_pressure_data") or {}
    for s in _samples_array(bp, "blood_pressure_samples"):
        sys_v = s.get("systolic_bp")
        dia_v = s.get("diastolic_bp")
        ts = s.get("timestamp")
        if sys_v is not None:
            out.append(_make(user_id, provider, "blood_pressure_systolic", sys_v, "mmHg", ts))
        if dia_v is not None:
            out.append(_make(user_id, provider, "blood_pressure_diastolic", dia_v, "mmHg", ts))

    # Temperature
    temp = item.get("temperature_data") or {}
    for s in _samples_array(temp, "body_temperature_samples"):
        t = s.get("temperature_celsius")
        if t is not None:
            out.append(_make(user_id, provider, "temperature", t, "C", s.get("timestamp")))

    return out


def _extract_daily(item: dict, user_id: str, provider: str) -> list[dict]:
    out: list[dict] = []
    end_ts = item.get("metadata", {}).get("end_time")
    distance = (item.get("distance_data") or {}).get("distance_metres")
    steps = (item.get("distance_data") or {}).get("steps")
    calories = (item.get("calories_data") or {}).get("total_burned_calories")

    if steps is not None:
        out.append(_make(user_id, provider, "steps", steps, "steps", end_ts))
    if distance is not None:
        out.append(_make(user_id, provider, "distance_m", distance, "m", end_ts))
    if calories is not None:
        out.append(_make(user_id, provider, "calories", calories, "kcal", end_ts))
    return out


def _extract_sleep(item: dict, user_id: str, provider: str) -> list[dict]:
    out: list[dict] = []
    end_ts = item.get("metadata", {}).get("end_time")
    sleep_durations = item.get("sleep_durations_data") or {}
    asleep = (sleep_durations.get("asleep") or {}).get("duration_asleep_state_seconds")
    if asleep is not None:
        out.append(_make(user_id, provider, "sleep_duration_min", round(asleep / 60), "min", end_ts))

    score = (item.get("scores") or {}).get("sleep_score")
    if score is not None:
        out.append(_make(user_id, provider, "sleep_score", score, "score", end_ts))
    return out


def _extract_activity(item: dict, user_id: str, provider: str) -> list[dict]:
    # Per-activity HR is already covered by `body` type; we only emit summary
    # calories here to avoid double-counting.
    out: list[dict] = []
    end_ts = item.get("metadata", {}).get("end_time")
    cals = (item.get("calories_data") or {}).get("total_burned_calories")
    if cals is not None:
        out.append(_make(user_id, provider, "calories", cals, "kcal", end_ts))
    return out


def _extract_athlete(item: dict, user_id: str, provider: str) -> list[dict]:
    """Whoop-specific recovery + strain scores."""
    out: list[dict] = []
    end_ts = item.get("metadata", {}).get("end_time") or item.get("created_at")
    scores = item.get("scores") or {}
    recovery = scores.get("recovery_score") or item.get("recovery_score")
    strain = scores.get("strain_score") or item.get("strain_score")
    if recovery is not None:
        out.append(_make(user_id, provider, "recovery_score", recovery, "score", end_ts))
    if strain is not None:
        out.append(_make(user_id, provider, "strain", strain, "score", end_ts))
    return out
