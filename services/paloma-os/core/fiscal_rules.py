"""
PalomaOS — Loader hot-reload de fiscal_rules.yaml.

Carga las reglas/umbrales desde `<BASE_DIR>/fiscal_rules.yaml`. El worker
fiscal llama a `get_rules()` en cada ciclo: si el mtime del YAML cambió,
se recarga sin reiniciar el proceso. Si el archivo no existe o falla el
parse, se devuelven los defaults (idénticos a los valores históricos
hard-codeados en `workers/fiscal_monitor.py`).

Defaults conservan la calibración 2026-05-08 (flag=7.0, critical=12.0).
"""
from __future__ import annotations

import logging
import threading
from pathlib import Path
from typing import Any

import yaml

from config import BASE_DIR


logger = logging.getLogger("paloma.fiscal_rules")


# Ruta del YAML que admin/operations puede editar en caliente.
RULES_PATH: Path = BASE_DIR / "fiscal_rules.yaml"


_DEFAULTS: dict[str, Any] = {
    "smmlv": {"year": 2026, "value_cop": 1_423_500},
    "modalidad_thresholds_smmlv": {
        "minima_cuantia": 10,
        "contratacion_directa": 88,
        "seleccion_abreviada": 280,
        "licitacion_publica": 850,
    },
    "rule_weights": {
        "FRACCIONAMIENTO_OBJETO":    5.0,
        "FRACCIONAMIENTO_VALOR":     4.0,
        "VALOR_JUSTO_BAJO_UMBRAL":   3.5,
        "BENFORD_ANOMALO":           1.0,
        "CONTRATISTA_PULPO":         3.0,
        "CONTRATISTA_RECURRENTE":    1.0,
        "ENTIDAD_DIRECTA_EXCESIVA":  1.5,
        "VALOR_ATIPICO":             2.0,
        "DURACION_ANOMALA":          2.0,
        "PROVEEDOR_FANTASMA":        3.5,
        "CLUSTER_VALORES":           1.0,
        "CONCENTRACION_PROVEEDORES": 1.0,
        "CONTRATO_ESPEJO":           4.5,
    },
    "severity": {"flag_threshold": 7.0, "critical_threshold": 12.0},
    "date_validation": {"max_future_days": 30, "reject_pre_year": 2010},
    "heuristics": {
        "fraccionamiento_objeto": {"jaccard_min": 0.55},
        "fraccionamiento_valor": {
            "min_directas_count": 2,
            "total_pct_of_limit_min": 0.70,
        },
        "valor_justo_bajo_umbral": {"band_min": 0.85, "band_max": 1.00},
        "contratista_pulpo": {"min_distinct_entities": 4},
        "contratista_recurrente": {"min_contracts_per_pair": 3},
        "entidad_directa_excesiva": {
            "min_contracts_per_entity": 4,
            "directa_ratio_min": 0.50,
        },
        "duracion_anomala": {
            "high_value_threshold_cop": 100_000_000,
            "short_duration_days": 15,
            "prestacion_max_days": 330,
        },
        "proveedor_fantasma": {
            "value_threshold_cop": 50_000_000,
            "min_missing_fields": 2,
        },
        "cluster_valores": {
            "min_value_cop": 1_000_000,
            "value_tolerance_pct": 0.02,
            "min_similar_count": 2,
        },
        "concentracion_proveedores": {
            "small_entity_min_contracts": 5,
            "small_entity_max_proveedores": 2,
            "big_entity_min_contracts": 8,
            "big_entity_max_proveedores": 3,
        },
        "contrato_espejo": {"jaccard_min": 0.70, "min_tokens": 4},
        "benford": {"min_contracts_per_entity": 20, "chi2_threshold": 0.10},
    },
    "monitor": {
        "collect_window_hours": 96,
        "rolling_window_size": 2000,
        "dedup_cache_size": 5000,
        "analysis_every_n_cycles": 2,
        "max_critical_alerts_per_cycle": 5,
        "max_medium_alerts_per_cycle": 2,
    },
}


_lock = threading.Lock()
_cache: dict[str, Any] = {}
_last_mtime: float = 0.0


def _deep_merge(base: dict, override: dict) -> dict:
    """Merge profundo: `override` pisa, pero claves faltantes heredan de base."""
    out = dict(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def _load_from_disk() -> dict[str, Any]:
    if not RULES_PATH.exists():
        logger.info(
            "[fiscal_rules] %s no existe — usando defaults", RULES_PATH
        )
        return dict(_DEFAULTS)
    try:
        with open(RULES_PATH, "r", encoding="utf-8") as f:
            user = yaml.safe_load(f) or {}
        merged = _deep_merge(_DEFAULTS, user)
        return merged
    except Exception:
        logger.exception(
            "[fiscal_rules] Falló parse de %s, usando defaults", RULES_PATH
        )
        return dict(_DEFAULTS)


def get_rules() -> dict[str, Any]:
    """
    Devuelve las reglas vigentes. Hot-reload si el YAML cambió desde la
    última lectura. Thread-safe.
    """
    global _cache, _last_mtime
    with _lock:
        try:
            mtime = RULES_PATH.stat().st_mtime if RULES_PATH.exists() else 0.0
        except OSError:
            mtime = 0.0

        if not _cache or mtime != _last_mtime:
            _cache = _load_from_disk()
            _last_mtime = mtime
            logger.info(
                "[fiscal_rules] Reglas cargadas (smmlv=%s, flag_threshold=%s)",
                _cache["smmlv"]["value_cop"],
                _cache["severity"]["flag_threshold"],
            )
        return _cache


def get_smmlv() -> int:
    return int(get_rules()["smmlv"]["value_cop"])


def get_modalidad_limits_cop() -> dict[str, int]:
    """Devuelve los límites en COP (SMMLV × multiplicador)."""
    rules = get_rules()
    smmlv = rules["smmlv"]["value_cop"]
    return {
        k: int(v) * int(smmlv)
        for k, v in rules["modalidad_thresholds_smmlv"].items()
    }


def get_rule_weights() -> dict[str, float]:
    return dict(get_rules()["rule_weights"])


def get_severity_thresholds() -> tuple[float, float]:
    sev = get_rules()["severity"]
    return float(sev["flag_threshold"]), float(sev["critical_threshold"])
