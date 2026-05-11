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
        # Fallback legacy: doc con _id == user_id (schema viejo, antes de multi-sujeto).
        # Solo aplica cuando se busca el perfil principal "self": esos docs son por
        # definición el sujeto principal del usuario. Si se encuentra, se auto-migra
        # in-place al schema nuevo para que la próxima lectura sea directa.
        if sid == DEFAULT_SUBJECT_ID:
            legacy = await db["astro_birth_profiles"].find_one({"_id": user_id})
            if legacy:
                migrated = {
                    **{k: v for k, v in legacy.items() if k != "_id"},
                    "subject_id": DEFAULT_SUBJECT_ID,
                    "relationship": legacy.get("relationship") or "self",
                }
                new_id = _composite(user_id, DEFAULT_SUBJECT_ID)
                # Si por alguna razón ya existe el doc nuevo (no debería), abortamos
                # la migración para no perder datos — devolvemos el legacy sin tocar.
                exists_new = await db["astro_birth_profiles"].find_one({"_id": new_id})
                if not exists_new:
                    try:
                        await db["astro_birth_profiles"].insert_one({"_id": new_id, **migrated})
                        await db["astro_birth_profiles"].delete_one({"_id": user_id})
                        logger.info(f"[Astro] Auto-migrado legacy birth_profile user_id={user_id} → _id={new_id}")
                    except Exception as e:
                        logger.warning(f"[Astro] Auto-migración legacy falló para {user_id}: {e}")
                return migrated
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
    """Lista todos los sujetos del usuario, ordenados por created_at asc.

    Defensivo: rellena `subject_id` y `relationship` para docs legacy que no
    los tienen, derivando de `_id`. Esto evita que el frontend coerza varios
    sujetos al mismo "self" cuando coexisten schemas viejos y nuevos.
    """
    db = get_db()
    if db is not None:
        cursor = db["astro_birth_profiles"].find({"user_id": user_id}).sort("created_at", 1)
        out = []
        async for d in cursor:
            doc_id = d.pop("_id", None)
            # Derivar subject_id si falta:
            #   - _id == "{user}__{sid}" → sid
            #   - _id == user_id (legacy) → "self"
            if not d.get("subject_id"):
                if isinstance(doc_id, str) and doc_id.startswith(f"{user_id}__"):
                    d["subject_id"] = doc_id.split("__", 1)[1] or DEFAULT_SUBJECT_ID
                else:
                    d["subject_id"] = DEFAULT_SUBJECT_ID
            if not d.get("relationship"):
                d["relationship"] = "self" if d["subject_id"] == DEFAULT_SUBJECT_ID else "other"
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


async def delete_birth_profile(user_id: str, subject_id: str) -> dict:
    """Elimina un sujeto y sus horóscopos cacheados.

    Si se elimina el perfil principal (`self`) y existen otros perfiles, el
    más antiguo se promueve a `self` automáticamente para preservar la
    invariante "siempre hay un self mientras haya al menos 1 perfil". Antes
    el delete dejaba al usuario sin self, lo que rompía endpoints legacy
    como `GET /api/astrology/birth-profile`.

    Retorna `{deleted: bool, rebound_self_to: str | None}` para que el caller
    sepa si tiene que refrescar el active_subject_id en la UI.
    """
    rebound_to: str | None = None
    db = get_db()
    if db is not None:
        result = await db["astro_birth_profiles"].delete_one(
            {"_id": _composite(user_id, subject_id)}
        )
        # Limpiar horóscopos cacheados de ese sujeto.
        await db["astro_daily_horoscopes"].delete_many(
            {"user_id": user_id, "subject_id": subject_id}
        )
        # Rebind self si era el principal y aún quedan perfiles.
        if subject_id == DEFAULT_SUBJECT_ID and result.deleted_count > 0:
            survivor = await db["astro_birth_profiles"].find_one(
                {"user_id": user_id}, sort=[("created_at", 1)]
            )
            if survivor:
                old_id = survivor["_id"]
                old_sid = survivor.get("subject_id") or (
                    old_id.split("__", 1)[1] if isinstance(old_id, str) and "__" in old_id else old_id
                )
                new_id = _composite(user_id, DEFAULT_SUBJECT_ID)
                if old_id != new_id:
                    survivor.pop("_id", None)
                    survivor["subject_id"] = DEFAULT_SUBJECT_ID
                    survivor["relationship"] = "self"
                    try:
                        await db["astro_birth_profiles"].insert_one({"_id": new_id, **survivor})
                        await db["astro_birth_profiles"].delete_one({"_id": old_id})
                        # Migrar horóscopos cacheados al nuevo subject_id.
                        await db["astro_daily_horoscopes"].update_many(
                            {"user_id": user_id, "subject_id": old_sid},
                            {"$set": {"subject_id": DEFAULT_SUBJECT_ID}},
                        )
                        rebound_to = old_sid
                        logger.info(
                            f"[Astro] Rebind self: user={user_id} promoted {old_sid} → self"
                        )
                    except Exception as e:
                        logger.warning(f"[Astro] Rebind self falló para {user_id}: {e}")
        return {"deleted": result.deleted_count > 0, "rebound_self_to": rebound_to}

    # JSON fallback
    path = _profile_path(user_id, subject_id)
    deleted = False
    if path.exists():
        path.unlink()
        deleted = True
    if _FALLBACK_DIR.exists():
        prefix = f"horoscope_{_safe_id(user_id)}_{_safe_id(subject_id)}_"
        for p in _FALLBACK_DIR.glob(f"{prefix}*.json"):
            try:
                p.unlink()
            except OSError:
                pass
    # Rebind self en JSON: tomar el archivo de profile más antiguo y renombrarlo.
    if deleted and subject_id == DEFAULT_SUBJECT_ID and _FALLBACK_DIR.exists():
        candidates = sorted(
            _FALLBACK_DIR.glob(f"profile_{_safe_id(user_id)}_*.json"),
            key=lambda p: p.stat().st_mtime,
        )
        if candidates:
            survivor_path = candidates[0]
            try:
                data = json.loads(survivor_path.read_text(encoding="utf-8"))
                old_sid = data.get("subject_id") or DEFAULT_SUBJECT_ID
                data["subject_id"] = DEFAULT_SUBJECT_ID
                data["relationship"] = "self"
                target = _profile_path(user_id, DEFAULT_SUBJECT_ID)
                target.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
                if survivor_path != target:
                    survivor_path.unlink()
                rebound_to = old_sid
            except (OSError, json.JSONDecodeError) as e:
                logger.warning(f"[Astro] Rebind self JSON falló: {e}")
    return {"deleted": deleted, "rebound_self_to": rebound_to}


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
