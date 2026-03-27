"""
PalomaOS - Storage JSON para datos fiscales y de contratacion.
Almacena contratos de SECOP, alertas fiscales, perfiles de contratistas,
analisis diarios y reportes de denuncia.
Mismo patron que social_media_storage.py (archivos JSON en disco).
"""
import json
import os
import tempfile
import uuid
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import FISCAL_DATA_DIR


# ---- Helpers ----

def _ensure_dir(subdir: str) -> Path:
    path = FISCAL_DATA_DIR / subdir
    path.mkdir(parents=True, exist_ok=True)
    return path


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _load_json(filepath: Path) -> list:
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    return []


def _load_json_dict(filepath: Path) -> dict:
    if filepath.exists():
        with open(filepath, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def _save_json(filepath: Path, data):
    """Escritura atomica: temp file + fsync + rename."""
    filepath.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=filepath.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(filepath))
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _append_json(filepath: Path, entry: dict, max_entries: int = 0):
    data = _load_json(filepath)
    data.append(entry)
    if max_entries > 0 and len(data) > max_entries:
        data = data[-max_entries:]
    _save_json(filepath, data)


# ---- Contracts ----

def save_contract(contract: dict):
    """Guarda un contrato recopilado de SECOP en archivo diario."""
    directory = _ensure_dir("contracts")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in contract:
        contract["id"] = str(uuid.uuid4())[:12]
    if "collected_at" not in contract:
        contract["collected_at"] = _now_iso()
    _append_json(filepath, contract, max_entries=1000)


def update_contract_flags(flagged_contract: dict):
    """Actualiza un contrato existente con sus anomaly_flags/score/severity."""
    update_contract_flags_batch([flagged_contract])


def update_contract_flags_batch(flagged_contracts: list[dict]):
    """Batch update: persiste anomaly_flags/score/severity para multiples contratos."""
    if not flagged_contracts:
        return
    # Build lookup by id
    flags_by_id: dict[str, dict] = {}
    for c in flagged_contracts:
        cid = c.get("id")
        if cid:
            flags_by_id[cid] = {
                "anomaly_flags": c.get("anomaly_flags", []),
                "anomaly_score": c.get("anomaly_score", 0),
                "anomaly_severity": c.get("anomaly_severity", "media"),
            }
    if not flags_by_id:
        return

    directory = _ensure_dir("contracts")
    today = datetime.now(timezone.utc).date()
    for i in range(14):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        if not filepath.exists():
            continue
        contracts = _load_json(filepath)
        modified = False
        for c in contracts:
            cid = c.get("id")
            if cid in flags_by_id:
                c.update(flags_by_id[cid])
                modified = True
        if modified:
            _save_json(filepath, contracts)


def get_contracts(
    days: int = 7,
    entity: str | None = None,
    contractor_nit: str | None = None,
    min_value: float | None = None,
    limit: int = 50,
) -> list[dict]:
    """Obtiene contratos filtrados de los ultimos N dias."""
    directory = _ensure_dir("contracts")
    all_contracts = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        all_contracts.extend(_load_json(filepath))

    # Filtros
    if entity is not None:
        all_contracts = [
            c for c in all_contracts
            if entity.lower() in c.get("nombre_entidad", "").lower()
        ]
    if contractor_nit is not None:
        all_contracts = [
            c for c in all_contracts
            if c.get("documento_proveedor") == contractor_nit
        ]
    if min_value is not None:
        all_contracts = [
            c for c in all_contracts
            if float(c.get("valor_del_contrato") or 0) >= min_value
        ]

    # Ordenar por fecha_de_firma descendente
    all_contracts.sort(key=lambda c: c.get("fecha_de_firma", ""), reverse=True)
    return all_contracts[:limit]


# ---- Alerts ----

def save_fiscal_alert(alert: dict):
    """Guarda una alerta fiscal en archivo diario por severidad."""
    directory = _ensure_dir("alerts")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in alert:
        alert["id"] = str(uuid.uuid4())[:12]
    if "created_at" not in alert:
        alert["created_at"] = _now_iso()
    # Validar campos requeridos
    alert.setdefault("severity", "info")
    alert.setdefault("title", "")
    alert.setdefault("description", "")
    alert.setdefault("contracts", [])
    _append_json(filepath, alert)


def get_fiscal_alerts(
    days: int = 7,
    severity: str | None = None,
    limit: int = 50,
) -> list[dict]:
    """Obtiene alertas fiscales filtradas de los ultimos N dias."""
    directory = _ensure_dir("alerts")
    all_alerts = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        all_alerts.extend(_load_json(filepath))

    # Filtros
    if severity is not None:
        all_alerts = [a for a in all_alerts if a.get("severity") == severity]

    # Ordenar por created_at descendente
    all_alerts.sort(key=lambda a: a.get("created_at", ""), reverse=True)
    return all_alerts[:limit]


# ---- Contractors ----

def save_contractor_profile(nit: str, data: dict):
    """Guarda o actualiza el perfil/dossier de un contratista por NIT."""
    directory = _ensure_dir("contractors")
    filepath = directory / f"{nit}.json"
    existing = _load_json_dict(filepath)
    existing.update(data)
    existing["nit"] = nit
    existing["updated_at"] = _now_iso()
    _save_json(filepath, existing)


def get_contractor_profile(nit: str) -> dict | None:
    """Obtiene el perfil de un contratista por NIT. Retorna None si no existe."""
    directory = _ensure_dir("contractors")
    filepath = directory / f"{nit}.json"
    if not filepath.exists():
        return None
    data = _load_json_dict(filepath)
    return data if data else None


# ---- Analysis ----

def save_analysis(analysis: dict):
    """Guarda un analisis diario de contratacion."""
    directory = _ensure_dir("analysis")
    filepath = directory / f"{_today_str()}.json"
    if "id" not in analysis:
        analysis["id"] = str(uuid.uuid4())[:12]
    if "analyzed_at" not in analysis:
        analysis["analyzed_at"] = _now_iso()
    _append_json(filepath, analysis, max_entries=50)


# ---- Reports ----

def save_report(report: dict) -> str:
    """Guarda un reporte de denuncia. Retorna el report_id."""
    directory = _ensure_dir("reports")
    report_id = report.get("id", str(uuid.uuid4())[:12])
    report["id"] = report_id
    report["created_at"] = _now_iso()
    report["status"] = "draft"
    filepath = directory / f"{report_id}.json"
    _save_json(filepath, report)
    return report_id


def get_fiscal_reports(limit: int = 20) -> list[dict]:
    """Lista todos los reportes de denuncia, ordenados por fecha descendente."""
    directory = _ensure_dir("reports")
    reports = []
    for filepath in sorted(directory.glob("*.json")):
        data = _load_json_dict(filepath)
        if data:
            reports.append(data)
    reports.sort(key=lambda r: r.get("created_at", ""), reverse=True)
    return reports[:limit]


def get_report(report_id: str) -> dict | None:
    """Obtiene un reporte de denuncia por ID. Retorna None si no existe."""
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    if not filepath.exists():
        return None
    data = _load_json_dict(filepath)
    return data if data else None


def update_report_status(
    report_id: str,
    status: str,
    notes: str = "",
) -> dict | None:
    """Actualiza el estado de un reporte (draft -> reviewed -> submitted)."""
    directory = _ensure_dir("reports")
    filepath = directory / f"{report_id}.json"
    if not filepath.exists():
        return None

    data = _load_json_dict(filepath)
    data["status"] = status
    data["updated_at"] = _now_iso()
    if notes:
        data["status_notes"] = notes

    # Guardar historial de cambios de estado
    history = data.get("status_history", [])
    history.append({
        "status": status,
        "notes": notes,
        "changed_at": _now_iso(),
    })
    data["status_history"] = history

    _save_json(filepath, data)
    return data


# ---- Stats ----

def get_fiscal_stats(hours: int = 24) -> dict:
    """Obtiene estadisticas agregadas de contratacion fiscal."""
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    cutoff_iso = cutoff.isoformat()

    # Calcular dias a recorrer basado en horas
    days = (hours // 24) + 2  # +2 para cubrir bordes de zona horaria

    # Recopilar contratos del periodo
    directory = _ensure_dir("contracts")
    contracts = []
    today = datetime.now(timezone.utc).date()

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = directory / f"{date.isoformat()}.json"
        contracts.extend(_load_json(filepath))

    # Filtrar por periodo
    contracts = [
        c for c in contracts
        if c.get("collected_at", "") >= cutoff_iso
    ]

    # Recopilar alertas del periodo
    alert_dir = _ensure_dir("alerts")
    alerts = []

    for i in range(days):
        date = today - timedelta(days=i)
        filepath = alert_dir / f"{date.isoformat()}.json"
        alerts.extend(_load_json(filepath))

    alerts = [
        a for a in alerts
        if a.get("created_at", "") >= cutoff_iso
    ]

    # Conteo de alertas por severidad
    severity_counter = Counter(a.get("severity", "info") for a in alerts)

    # Valor total de contratos
    total_value = sum(float(c.get("valor_del_contrato", 0) or 0) for c in contracts)

    # Top entidades
    entity_counter = Counter(c.get("nombre_entidad", "desconocida") for c in contracts)
    top_entities = [
        {"name": name, "count": count}
        for name, count in entity_counter.most_common(10)
    ]

    # Top contratistas
    contractor_counter = Counter()
    contractor_names = {}
    for c in contracts:
        nit = c.get("documento_proveedor", "")
        if nit:
            contractor_counter[nit] += 1
            contractor_names[nit] = c.get("proveedor_adjudicado", nit)

    top_contractors = [
        {"nit": nit, "name": contractor_names.get(nit, nit), "count": count}
        for nit, count in contractor_counter.most_common(10)
    ]

    return {
        "total_contracts": len(contracts),
        "total_alerts": len(alerts),
        "alerts_by_severity": {
            "critica": severity_counter.get("critica", 0),
            "media": severity_counter.get("media", 0),
            "info": severity_counter.get("info", 0),
        },
        "total_value": total_value,
        "top_entities": top_entities,
        "top_contractors": top_contractors,
        "period_hours": hours,
    }
