"""
PalomaOS — Storage del registro dinámico de sujetos monitoreados.

JSON local (caché que lee el loader `core/monitoring_subjects.py`) como store de
trabajo + MongoDB best-effort para durabilidad/multi-instancia. Espejo del
patrón de `storage/social_media_storage.py` (JSON siempre, Mongo fire-and-forget).

Tras cada escritura se llama `core.monitoring_subjects.invalidate_cache()` para
que el pipeline recoja los cambios sin reiniciar.
"""
from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget

from core import monitoring_seed_data as seed
from core import monitoring_subjects as subjects_loader

SUBJECTS_PATH: Path = subjects_loader.SUBJECTS_PATH
OBJECTIVE_PATH: Path = subjects_loader.OBJECTIVE_PATH
ALERT_RULES_PATH: Path = subjects_loader.ALERT_RULES_PATH

SUBJECTS_COLLECTION = "monitoring_subjects"
OBJECTIVE_COLLECTION = "monitoring_objective"
ALERT_RULES_COLLECTION = "monitoring_alert_rules"

_VALID_TYPES = {"person", "brand", "topic", "institution", "party"}
_VALID_ACCOUNT_KEYS = {"twitter", "youtube_channel", "facebook_page", "instagram"}
_SLUG_RE = re.compile(r"^[a-z0-9_]+$")


# ---------------------------------------------------------------------------
# Helpers de archivo (atómicos)
# ---------------------------------------------------------------------------

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _save_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_path = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(tmp_fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, str(path))
        os.chmod(str(path), 0o644)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _load_json(path: Path, default):
    if path.exists():
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return default
    return default


# ---------------------------------------------------------------------------
# Store de trabajo (JSON) + invalidación de la caché del loader
# ---------------------------------------------------------------------------

def _read_subjects() -> list[dict]:
    data = _load_json(SUBJECTS_PATH, None)
    if isinstance(data, list):
        return data
    return seed.build_seed_docs()


def _write_subjects(items: list[dict]) -> None:
    _save_json(SUBJECTS_PATH, items)
    subjects_loader.invalidate_cache()


def _strip_id(doc: dict) -> dict:
    doc = dict(doc)
    doc.pop("_id", None)
    return doc


# ---------------------------------------------------------------------------
# Validación
# ---------------------------------------------------------------------------

def validate_subject(data: dict, *, partial: bool = False) -> None:
    """Lanza ValueError si el sujeto es inválido (los endpoints → 400)."""
    if not partial or "slug" in data:
        slug = data.get("slug", "")
        if not slug or not _SLUG_RE.match(slug):
            raise ValueError("slug inválido: usa minúsculas, números y guion_bajo")
    if not partial or "type" in data:
        if data.get("type") not in _VALID_TYPES:
            raise ValueError(f"type inválido: {sorted(_VALID_TYPES)}")
    if "priority" in data:
        try:
            p = int(data["priority"])
        except (TypeError, ValueError):
            raise ValueError("priority debe ser entero 1-5")
        if not 1 <= p <= 5:
            raise ValueError("priority fuera de rango (1-5)")
    if data.get("pattern_raw"):
        try:
            re.compile(data["pattern_raw"])
        except re.error as e:
            raise ValueError(f"pattern_raw no compila: {e}")
    accounts = data.get("official_accounts")
    if accounts is not None:
        if not isinstance(accounts, dict):
            raise ValueError("official_accounts debe ser objeto")
        bad = set(accounts) - _VALID_ACCOUNT_KEYS
        if bad:
            raise ValueError(f"official_accounts claves no válidas: {sorted(bad)}")


def _normalize_new(data: dict) -> dict:
    ts = _now_iso()
    doc = {
        "slug": data["slug"],
        "label": data.get("label") or data["slug"],
        "type": data.get("type", "person"),
        "aliases": list(data.get("aliases") or []),
        "keywords": list(data.get("keywords") or []),
        "pattern_raw": data.get("pattern_raw") or "",
        "search_terms": list(data.get("search_terms") or []),
        "official_accounts": dict(data.get("official_accounts") or {}),
        "priority": int(data.get("priority", 1)),
        "color": data.get("color") or "#4A7AE5",
        "is_primary": bool(data.get("is_primary", False)),
        "is_comparable": bool(data.get("is_comparable", True)),
        "is_active": bool(data.get("is_active", True)),
        "tags": list(data.get("tags") or []),
        "created_at": ts,
        "updated_at": ts,
    }
    return doc


# ---------------------------------------------------------------------------
# CRUD de sujetos
# ---------------------------------------------------------------------------

async def list_subjects(active_only: bool = False, type_: str | None = None) -> list[dict]:
    items = [_strip_id(s) for s in _read_subjects()]
    if active_only:
        items = [s for s in items if s.get("is_active")]
    if type_:
        items = [s for s in items if s.get("type") == type_]
    return items


async def get_subject(slug: str) -> dict | None:
    for s in _read_subjects():
        if s.get("slug") == slug:
            return _strip_id(s)
    return None


async def create_subject(data: dict) -> dict:
    validate_subject(data)
    items = _read_subjects()
    if any(s.get("slug") == data["slug"] for s in items):
        raise FileExistsError(f"slug ya existe: {data['slug']}")
    doc = _normalize_new(data)
    if doc["is_primary"]:
        for s in items:
            s["is_primary"] = False
    items.append(doc)
    _write_subjects(items)
    _mirror_mongo_upsert(doc)
    return _strip_id(doc)


async def update_subject(slug: str, patch: dict) -> dict:
    validate_subject(patch, partial=True)
    items = _read_subjects()
    target = next((s for s in items if s.get("slug") == slug), None)
    if target is None:
        raise KeyError(slug)
    # slug es inmutable
    patch = {k: v for k, v in patch.items() if k != "slug"}
    if patch.get("is_primary"):
        for s in items:
            s["is_primary"] = False
    target.update(patch)
    target["updated_at"] = _now_iso()
    _write_subjects(items)
    _mirror_mongo_upsert(target)
    return _strip_id(target)


async def delete_subject(slug: str) -> bool:
    """Soft-delete: is_active=False (preserva históricos)."""
    items = _read_subjects()
    target = next((s for s in items if s.get("slug") == slug), None)
    if target is None:
        return False
    target["is_active"] = False
    target["is_primary"] = False
    target["updated_at"] = _now_iso()
    _write_subjects(items)
    _mirror_mongo_upsert(target)
    return True


async def set_primary(slug: str) -> dict:
    items = _read_subjects()
    target = next((s for s in items if s.get("slug") == slug), None)
    if target is None:
        raise KeyError(slug)
    for s in items:
        s["is_primary"] = (s.get("slug") == slug)
    target["is_active"] = True
    target["updated_at"] = _now_iso()
    _write_subjects(items)
    for s in items:
        _mirror_mongo_upsert(s)
    return _strip_id(target)


async def toggle_active(slug: str, active: bool | None = None) -> dict:
    items = _read_subjects()
    target = next((s for s in items if s.get("slug") == slug), None)
    if target is None:
        raise KeyError(slug)
    target["is_active"] = (not target.get("is_active")) if active is None else bool(active)
    if not target["is_active"]:
        target["is_primary"] = False
    target["updated_at"] = _now_iso()
    _write_subjects(items)
    _mirror_mongo_upsert(target)
    return _strip_id(target)


# ---------------------------------------------------------------------------
# Objetivo / evento configurable
# ---------------------------------------------------------------------------

async def get_objective() -> dict:
    obj = _load_json(OBJECTIVE_PATH, None)
    if isinstance(obj, dict):
        return obj
    return seed.default_objective()


async def set_objective(data: dict) -> dict:
    current = await get_objective()
    current.update({k: v for k, v in data.items() if k in ("name", "target_date", "is_active")})
    current["_id"] = "active"
    current["updated_at"] = _now_iso()
    _save_json(OBJECTIVE_PATH, current)
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db[OBJECTIVE_COLLECTION].update_one({"_id": "active"}, {"$set": current}, upsert=True)
        )
    return current


# ---------------------------------------------------------------------------
# Reglas de alerta
# ---------------------------------------------------------------------------

async def get_alert_rules() -> list[dict]:
    rules = _load_json(ALERT_RULES_PATH, None)
    if isinstance(rules, list):
        return rules
    return seed.default_alert_rules()


async def set_alert_rules(rules: list[dict]) -> list[dict]:
    if not isinstance(rules, list):
        raise ValueError("alert_rules debe ser una lista")
    _save_json(ALERT_RULES_PATH, rules)
    db = get_db()
    if db is not None:
        async def _replace():
            await db[ALERT_RULES_COLLECTION].delete_many({})
            if rules:
                await db[ALERT_RULES_COLLECTION].insert_many([dict(r) for r in rules])
        mongo_fire_and_forget(_replace())
    return rules


# ---------------------------------------------------------------------------
# Mirror a MongoDB (best-effort)
# ---------------------------------------------------------------------------

def _mirror_mongo_upsert(doc: dict) -> None:
    db = get_db()
    if db is None:
        return
    payload = _strip_id(doc)
    mongo_fire_and_forget(
        db[SUBJECTS_COLLECTION].update_one(
            {"slug": payload["slug"]}, {"$set": payload}, upsert=True
        )
    )


# ---------------------------------------------------------------------------
# Seed / sincronización en arranque
# ---------------------------------------------------------------------------

async def seed_if_empty() -> dict:
    """
    Idempotente. Reconcilia Mongo ⇄ JSON ⇄ defaults para que el loader y los
    demás consumidores tengan datos consistentes. Llamado desde el lifespan.
    """
    db = get_db()
    json_subjects = _load_json(SUBJECTS_PATH, None)
    has_json = isinstance(json_subjects, list) and len(json_subjects) > 0

    mongo_subjects: list[dict] = []
    if db is not None:
        try:
            cursor = db[SUBJECTS_COLLECTION].find({}, {"_id": 0})
            mongo_subjects = [d async for d in cursor]
        except Exception:
            mongo_subjects = []
    has_mongo = len(mongo_subjects) > 0

    # 1) Mongo tiene datos y el JSON no → poblar JSON desde Mongo.
    if has_mongo and not has_json:
        _write_subjects(mongo_subjects)
        await _sync_aux_from_mongo(db)
        return {"seeded": 0, "synced_from": "mongo", "count": len(mongo_subjects)}

    # 2) JSON tiene datos y Mongo no → poblar Mongo desde JSON.
    if has_json and not has_mongo and db is not None:
        try:
            await db[SUBJECTS_COLLECTION].insert_many([_strip_id(s) for s in json_subjects])
        except Exception:
            pass
        subjects_loader.invalidate_cache()
        return {"seeded": 0, "synced_from": "json", "count": len(json_subjects)}

    # 3) Ambos vacíos → sembrar defaults (Segunda Vuelta) en JSON + Mongo.
    if not has_json and not has_mongo:
        docs = seed.build_seed_docs()
        _write_subjects(docs)
        if db is not None:
            try:
                await db[SUBJECTS_COLLECTION].insert_many([_strip_id(s) for s in docs])
            except Exception:
                pass
        # objetivo + reglas por defecto
        if not OBJECTIVE_PATH.exists():
            await set_objective(seed.default_objective())
        if not ALERT_RULES_PATH.exists():
            await set_alert_rules(seed.default_alert_rules())
        return {"seeded": len(docs), "synced_from": "seed", "count": len(docs)}

    # 4) JSON ya presente (caso normal): asegurar aux y refrescar caché.
    if not OBJECTIVE_PATH.exists():
        await set_objective(seed.default_objective())
    if not ALERT_RULES_PATH.exists():
        await set_alert_rules(seed.default_alert_rules())
    subjects_loader.invalidate_cache()
    return {"seeded": 0, "synced_from": "json_present", "count": len(json_subjects or [])}


async def _sync_aux_from_mongo(db) -> None:
    """Trae objective y alert_rules de Mongo al JSON si existen."""
    if db is None:
        return
    try:
        obj = await db[OBJECTIVE_COLLECTION].find_one({"_id": "active"})
        if obj:
            _save_json(OBJECTIVE_PATH, obj)
        elif not OBJECTIVE_PATH.exists():
            await set_objective(seed.default_objective())
    except Exception:
        pass
    try:
        cursor = db[ALERT_RULES_COLLECTION].find({}, {"_id": 0})
        rules = [d async for d in cursor]
        if rules:
            _save_json(ALERT_RULES_PATH, rules)
        elif not ALERT_RULES_PATH.exists():
            await set_alert_rules(seed.default_alert_rules())
    except Exception:
        pass
