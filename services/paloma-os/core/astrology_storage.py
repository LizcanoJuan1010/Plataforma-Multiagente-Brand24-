"""PalomaOS - Almacenamiento del módulo astrología (multi-sujeto).

Cada usuario puede tener N "sujetos" (yo, pareja, hija, etc.). Cada sujeto
tiene su propio birth_profile y horóscopos diarios cacheados. Sigue el
patrón del módulo salud (`salud_pacientes`) — Mongo primary + JSON fallback,
sin tablas extra ni dependencias nuevas.

Convenciones:
- Collection birth profiles: `astro_birth_profiles`.
- _id compuesto: `{user_id}__{subject_id}`. subject_id default = "self".
- Daily horoscope: 1 doc por (user_id, subject_id, day).
- Retrocompat: las funciones aceptan `subject_id` opcional; cuando se omite
  usan "self", lo que coincide con el comportamiento previo (1 perfil/user).
"""
import json
import re
import uuid
from datetime import datetime, date, timezone
from pathlib import Path

from config import BASE_DIR
from db import get_db
from logger import get_logger

logger = get_logger("astro_storage")

_FALLBACK_DIR = BASE_DIR / "astrology_data"
DEFAULT_SUBJECT_ID = "self"


def _ensure_dir() -> None:
    _FALLBACK_DIR.mkdir(exist_ok=True)


def _safe_id(s: str) -> str:
    """Sanitiza un string para usarlo como nombre de archivo."""
    return re.sub(r"[^A-Za-z0-9_-]", "_", s)[:64] or DEFAULT_SUBJECT_ID


def _profile_path(user_id: str, subject_id: str) -> Path:
    return _FALLBACK_DIR / f"profile_{_safe_id(user_id)}_{_safe_id(subject_id)}.json"


def _horoscope_path(user_id: str, subject_id: str, day: str) -> Path:
    return _FALLBACK_DIR / f"horoscope_{_safe_id(user_id)}_{_safe_id(subject_id)}_{day}.json"


def _composite(user_id: str, subject_id: str) -> str:
    return f"{user_id}__{subject_id}"


def _new_subject_id() -> str:
    """ID corto para nuevos sujetos. 'self' está reservado para el primero."""
    return uuid.uuid4().hex[:10]


# ─────────── Birth profiles (multi-subject por user) ───────────


async def save_birth_profile(
    user_id: str,
    profile: dict,
    subject_id: str | None = None,
) -> dict:
    """Upsert de un perfil natal. Si subject_id es None, usa "self" (perfil principal).

    El doc devuelto incluye subject_id efectivo y created_at original (preservado en upserts).
    """
    sid = subject_id or profile.get("subject_id") or DEFAULT_SUBJECT_ID
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        **profile,
        "user_id": user_id,
        "subject_id": sid,
        "updated_at": now,
    }
    db = get_db()
    if db is not None:
        cid = _composite(user_id, sid)
        await db["astro_birth_profiles"].update_one(
            {"_id": cid},
            {"$set": doc, "$setOnInsert": {"created_at": now}},
            upsert=True,
        )
        # Devolver el doc real (con created_at correcto si era insert).
        stored = await db["astro_birth_profiles"].find_one({"_id": cid})
        if stored:
            stored.pop("_id", None)
            return stored
        return {**doc, "created_at": now}
    # JSON fallback
    _ensure_dir()
    path = _profile_path(user_id, sid)
    created_at = now
    if path.exists():
        try:
            existing = json.loads(path.read_text(encoding="utf-8"))
            created_at = existing.get("created_at", now)
        except (json.JSONDecodeError, OSError):
            pass
    doc["created_at"] = created_at
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")
    return doc


async def get_birth_profile(
    user_id: str,
    subject_id: str | None = None,
) -> dict | None:
    """Devuelve el perfil del sujeto pedido. Si subject_id es None, intenta "self";
    si no existe, devuelve el primero disponible (compat con clientes viejos)."""
    sid = subject_id or DEFAULT_SUBJECT_ID
    db = get_db()
    if db is not None:
        doc = await db["astro_birth_profiles"].find_one({"_id": _composite(user_id, sid)})
        if doc:
            doc.pop("_id", None)
            return doc
        if subject_id is None:
            # fallback: primero disponible (caso de cliente legacy o subject renombrado)
            cursor = db["astro_birth_profiles"].find({"user_id": user_id}).limit(1)
            docs = await cursor.to_list(length=1)
            if docs:
                docs[0].pop("_id", None)
                return docs[0]
        return None
    path = _profile_path(user_id, sid)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


async def list_birth_profiles(user_id: str) -> list[dict]:
    """Lista todos los sujetos del usuario, ordenados por created_at asc."""
    db = get_db()
    if db is not None:
        cursor = db["astro_birth_profiles"].find({"user_id": user_id}).sort("created_at", 1)
        out = []
        async for d in cursor:
            d.pop("_id", None)
            out.append(d)
        return out
    if not _FALLBACK_DIR.exists():
        return []
    out = []
    prefix = f"profile_{_safe_id(user_id)}_"
    for p in _FALLBACK_DIR.glob(f"{prefix}*.json"):
        try:
            out.append(json.loads(p.read_text(encoding="utf-8")))
        except (json.JSONDecodeError, OSError):
            continue
    out.sort(key=lambda d: d.get("created_at", ""))
    return out


async def delete_birth_profile(user_id: str, subject_id: str) -> bool:
    """Elimina un sujeto y sus horóscopos cacheados."""
    db = get_db()
    if db is not None:
        result = await db["astro_birth_profiles"].delete_one(
            {"_id": _composite(user_id, subject_id)}
        )
        # Limpiar horóscopos cacheados de ese sujeto.
        await db["astro_daily_horoscopes"].delete_many(
            {"user_id": user_id, "subject_id": subject_id}
        )
        return result.deleted_count > 0
    path = _profile_path(user_id, subject_id)
    deleted = False
    if path.exists():
        path.unlink()
        deleted = True
    # Limpiar horoscopes JSON
    if _FALLBACK_DIR.exists():
        prefix = f"horoscope_{_safe_id(user_id)}_{_safe_id(subject_id)}_"
        for p in _FALLBACK_DIR.glob(f"{prefix}*.json"):
            try:
                p.unlink()
            except OSError:
                pass
    return deleted


def new_subject_id() -> str:
    """Helper público: ID nuevo para un sujeto adicional."""
    return _new_subject_id()


# ─────────── Daily horoscope (cache per subject) ───────────


async def get_daily_horoscope(
    user_id: str, day: str | None = None, subject_id: str | None = None,
) -> dict | None:
    """Horóscopo cacheado de un sujeto en un día. None si no existe."""
    day = day or date.today().isoformat()
    sid = subject_id or DEFAULT_SUBJECT_ID
    db = get_db()
    if db is not None:
        doc = await db["astro_daily_horoscopes"].find_one(
            {"user_id": user_id, "subject_id": sid, "day": day}
        )
        if doc:
            doc.pop("_id", None)
            return doc
        return None
    path = _horoscope_path(user_id, sid, day)
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


async def save_daily_horoscope(
    user_id: str, day: str, horoscope: dict, subject_id: str | None = None,
) -> dict:
    """Upsert del horóscopo del día (cache 24h natural por unicidad)."""
    sid = subject_id or DEFAULT_SUBJECT_ID
    now = datetime.now(timezone.utc).isoformat()
    doc = {
        **horoscope,
        "user_id": user_id,
        "subject_id": sid,
        "day": day,
        "generated_at": now,
    }
    db = get_db()
    if db is not None:
        await db["astro_daily_horoscopes"].update_one(
            {"user_id": user_id, "subject_id": sid, "day": day},
            {"$set": doc},
            upsert=True,
        )
        return doc
    _ensure_dir()
    _horoscope_path(user_id, sid, day).write_text(
        json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return doc
