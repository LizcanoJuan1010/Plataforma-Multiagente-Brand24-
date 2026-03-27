"""
PalomaOS - Legal Storage.
Almacenamiento basado en JSON para el modulo juridico.
Patron identico a social_media_storage.py.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path

from config import BASE_DIR

LEGAL_DATA_DIR = BASE_DIR / "legal_data"
LEGAL_DATA_DIR.mkdir(parents=True, exist_ok=True)

ALERTS_FILE = LEGAL_DATA_DIR / "alerts.json"
NORMS_FILE = LEGAL_DATA_DIR / "norms.json"
RISKS_FILE = LEGAL_DATA_DIR / "risks.json"
COMMUNICATIONS_FILE = LEGAL_DATA_DIR / "communications.json"
CASES_FILE = LEGAL_DATA_DIR / "cases.json"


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


# ---- Alerts ----

def save_alert(alert: dict) -> dict:
    alerts = _load_json(ALERTS_FILE)
    alert.setdefault("id", str(uuid.uuid4())[:8])
    alert.setdefault("fecha", datetime.now(timezone.utc).isoformat())
    alert.setdefault("leida", False)
    alerts.append(alert)
    if len(alerts) > 500:
        alerts = alerts[-500:]
    _save_json(ALERTS_FILE, alerts)
    return alert


def get_alerts(limit: int = 50, severity: str | None = None) -> list[dict]:
    alerts = _load_json(ALERTS_FILE)
    if severity:
        alerts = [a for a in alerts if a.get("tipo") == severity]
    return sorted(alerts, key=lambda x: x.get("fecha", ""), reverse=True)[:limit]


# ---- Norms ----

def save_norm(norm: dict) -> dict:
    norms = _load_json(NORMS_FILE)
    norm.setdefault("id", str(uuid.uuid4())[:8])
    norm.setdefault("fecha_registro", datetime.now(timezone.utc).isoformat())
    norms.append(norm)
    if len(norms) > 200:
        norms = norms[-200:]
    _save_json(NORMS_FILE, norms)
    return norm


def get_norms(limit: int = 50, status: str | None = None) -> list[dict]:
    norms = _load_json(NORMS_FILE)
    if status:
        norms = [n for n in norms if n.get("estado") == status]
    return sorted(norms, key=lambda x: x.get("fecha_registro", ""), reverse=True)[:limit]


# ---- Risks ----

def save_risk(risk: dict) -> dict:
    risks = _load_json(RISKS_FILE)
    risk.setdefault("id", str(uuid.uuid4())[:8])
    risk.setdefault("fecha_identificacion", datetime.now(timezone.utc).isoformat())
    risks.append(risk)
    _save_json(RISKS_FILE, risks)
    return risk


def get_risks(limit: int = 50, status: str | None = None) -> list[dict]:
    risks = _load_json(RISKS_FILE)
    if status:
        risks = [r for r in risks if r.get("estado") == status]
    return sorted(risks, key=lambda x: x.get("fecha_identificacion", ""), reverse=True)[:limit]


def update_risk(risk_id: str, updates: dict) -> dict | None:
    risks = _load_json(RISKS_FILE)
    for r in risks:
        if r.get("id") == risk_id:
            r.update(updates)
            _save_json(RISKS_FILE, risks)
            return r
    return None


# ---- Communications ----

def save_communication(comm: dict) -> dict:
    comms = _load_json(COMMUNICATIONS_FILE)
    comm.setdefault("id", str(uuid.uuid4())[:8])
    comm.setdefault("fecha_creacion", datetime.now(timezone.utc).isoformat())
    comm.setdefault("estado", "borrador_ia")
    comms.append(comm)
    _save_json(COMMUNICATIONS_FILE, comms)
    return comm


def get_communications(limit: int = 50, status: str | None = None) -> list[dict]:
    comms = _load_json(COMMUNICATIONS_FILE)
    if status:
        comms = [c for c in comms if c.get("estado") == status]
    return sorted(comms, key=lambda x: x.get("fecha_creacion", ""), reverse=True)[:limit]


def update_communication_status(
    comm_id: str, status: str, reviewer: str | None = None
) -> dict | None:
    comms = _load_json(COMMUNICATIONS_FILE)
    for c in comms:
        if c.get("id") == comm_id:
            c["estado"] = status
            if reviewer:
                c["abogado_revisor"] = reviewer
            if status == "aprobado":
                c["fecha_aprobacion"] = datetime.now(timezone.utc).isoformat()
            _save_json(COMMUNICATIONS_FILE, comms)
            return c
    return None


# ---- Cases ----

def save_case(case: dict) -> dict:
    cases = _load_json(CASES_FILE)
    case.setdefault("id", str(uuid.uuid4())[:8])
    case.setdefault("fecha_apertura", datetime.now(timezone.utc).isoformat())
    case.setdefault("estado", "activo")
    case.setdefault("documentos_count", 0)
    # Auto-generate reference
    count = len(cases) + 1
    case.setdefault("referencia", f"CAS-2026-{count:03d}")
    cases.append(case)
    _save_json(CASES_FILE, cases)
    return case


def get_cases(
    limit: int = 50, tipo: str | None = None, status: str | None = None
) -> list[dict]:
    cases = _load_json(CASES_FILE)
    if tipo:
        cases = [c for c in cases if c.get("tipo") == tipo]
    if status:
        cases = [c for c in cases if c.get("estado") == status]
    return sorted(cases, key=lambda x: x.get("fecha_apertura", ""), reverse=True)[:limit]


def update_case(case_id: str, updates: dict) -> dict | None:
    cases = _load_json(CASES_FILE)
    for c in cases:
        if c.get("id") == case_id:
            c.update(updates)
            _save_json(CASES_FILE, cases)
            return c
    return None


# ---- Stats ----

def get_legal_stats() -> dict:
    alerts = _load_json(ALERTS_FILE)
    norms = _load_json(NORMS_FILE)
    risks = _load_json(RISKS_FILE)
    comms = _load_json(COMMUNICATIONS_FILE)
    cases = _load_json(CASES_FILE)

    active_risks = [r for r in risks if r.get("estado") == "activo"]
    critical_alerts = [a for a in alerts if a.get("tipo") == "critica"]
    pending_comms = [c for c in comms if c.get("estado") in ("borrador_ia", "en_revision")]
    active_cases = [c for c in cases if c.get("estado") in ("activo", "en_espera")]

    return {
        "alertas_activas": len([a for a in alerts if not a.get("leida")]),
        "alertas_criticas": len(critical_alerts),
        "normas_monitoreadas": len(norms),
        "riesgos_activos": len(active_risks),
        "riesgos_criticos": len([r for r in active_risks if r.get("probabilidad") == "alta" and r.get("impacto") == "alto"]),
        "comunicaciones_pendientes": len(pending_comms),
        "comunicaciones_total": len(comms),
        "casos_activos": len(active_cases),
        "casos_defensa": len([c for c in active_cases if c.get("tipo") == "defensa"]),
        "casos_ofensivo": len([c for c in active_cases if c.get("tipo") == "ofensivo"]),
        "casos_preventivo": len([c for c in active_cases if c.get("tipo") == "preventivo"]),
    }
