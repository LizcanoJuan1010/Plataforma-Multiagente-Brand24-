"""
PipeOs - Video Storage.
MongoDB primary, JSON fallback si no hay conexion.
Libretos de video, planes semanales y tareas de generacion.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR
from db import get_db
from storage._mongo_helpers import mongo_fire_and_forget

VIDEO_DATA_DIR = BASE_DIR / "video_data"
VIDEO_DATA_DIR.mkdir(parents=True, exist_ok=True)

BRIEFS_FILE = VIDEO_DATA_DIR / "briefs.json"
WEEKLY_PLANS_FILE = VIDEO_DATA_DIR / "weekly_plans.json"
GENERATIONS_FILE = VIDEO_DATA_DIR / "video_generations.json"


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
        os.chmod(str(path), 0o644)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---- Video Briefs ----

def create_video_brief(
    platform: str,
    topic: str,
    format: str,
    duration: str,
    hook: str = "",
    script: str = "",
    shot_list: str = "",
    music_suggestions: str = "",
    visual_description: str = "",
    tone: str = "",
    cta: str = "",
    character_id: str = "",
    character_slug: str = "",
    camera_preset: str = "static",
    motion_strength: float = 0.7,
    style_id: str = "realistic",
    voice_id: str = "",
    reference_images: list = None,
    script_feedback: list = None,
) -> dict:
    """Crea un brief de video. MongoDB primary, JSON fallback."""
    brief = {
        "id": str(uuid.uuid4())[:8],
        "platform": platform,
        "topic": topic,
        "format": format,
        "duration": duration,
        "hook": hook,
        "script": script,
        "shot_list": shot_list,
        "music_suggestions": music_suggestions,
        "visual_description": visual_description,
        "tone": tone,
        "cta": cta,
        "character_id": character_id,
        "character_slug": character_slug,
        "camera_preset": camera_preset,
        "motion_strength": motion_strength,
        "style_id": style_id,
        "voice_id": voice_id,
        "reference_images": reference_images or [],
        "script_feedback": script_feedback or [],
        "status": "draft",
        "created_at": _now_iso(),
    }

    # JSON siempre
    briefs = _load_json(BRIEFS_FILE)
    briefs.append(brief)
    if len(briefs) > 500:
        briefs = briefs[-500:]
    _save_json(BRIEFS_FILE, briefs)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["video_briefs"].insert_one({**brief, "_id": brief["id"]})
        )

    return brief


def get_video_briefs(platform: str = None, limit: int = 20) -> list[dict]:
    """Obtiene briefs. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass  # fall through
            else:
                return asyncio.run(_get_video_briefs_mongo(platform, limit))
        except Exception:
            pass

    return _get_video_briefs_json(platform, limit)


async def get_video_briefs_async(platform: str = None, limit: int = 20) -> list[dict]:
    """Async version. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        try:
            return await _get_video_briefs_mongo(platform, limit)
        except Exception:
            pass
    return _get_video_briefs_json(platform, limit)


async def _get_video_briefs_mongo(platform, limit) -> list[dict]:
    db = get_db()
    query = {}
    if platform:
        query["platform"] = platform
    cursor = db["video_briefs"].find(query, {"_id": 0}).sort("created_at", -1).limit(limit)
    return await cursor.to_list(length=limit)


def _get_video_briefs_json(platform, limit) -> list[dict]:
    import heapq
    briefs = _load_json(BRIEFS_FILE)
    if not briefs:
        return []
    filtered = (b for b in briefs if not platform or b.get("platform") == platform)
    return heapq.nlargest(limit, filtered, key=lambda x: x.get("created_at", ""))


def get_video_brief_by_id(brief_id: str) -> dict | None:
    """Obtiene un brief por ID. MongoDB primary, JSON fallback.

    ATENCIÓN: si te llaman desde un handler async, NO uses esta función —
    cae silenciosamente al JSON file (que puede estar desactualizado vs Mongo).
    Usa `get_video_brief_by_id_async` en código async.
    """
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                # Llamada inválida desde código async. Loggear ruidoso y
                # devolver None inmediatamente — el caller debe migrar a la
                # versión async, no caer al JSON desincronizado.
                import logging
                logging.getLogger("paloma.video_storage").error(
                    "[video_storage] get_video_brief_by_id() llamado desde event loop activo "
                    "para brief_id=%s. Migrar a get_video_brief_by_id_async() — sin migración, "
                    "MongoDB no se consulta.", brief_id,
                )
                return None
            return asyncio.run(
                db["video_briefs"].find_one({"id": brief_id}, {"_id": 0})
            )
        except Exception:
            pass

    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            return b
    return None


async def get_video_brief_by_id_async(brief_id: str) -> dict | None:
    db = get_db()
    if db is not None:
        try:
            return await db["video_briefs"].find_one({"id": brief_id}, {"_id": 0})
        except Exception:
            pass
    briefs = _load_json(BRIEFS_FILE)
    return next((b for b in briefs if b.get("id") == brief_id), None)


def update_video_brief_status(brief_id: str, status: str) -> dict | None:
    """Actualiza el status de un brief. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument
                return asyncio.run(
                    db["video_briefs"].find_one_and_update(
                        {"id": brief_id},
                        {"$set": {"status": status, "status_updated_at": _now_iso()}},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                )
        except Exception:
            pass

    # JSON fallback
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            b["status"] = status
            b["status_updated_at"] = _now_iso()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def approve_video_brief(brief_id: str) -> dict | None:
    return update_video_brief_status(brief_id, "approved")


def reject_video_brief(brief_id: str) -> dict | None:
    return update_video_brief_status(brief_id, "rejected")


def update_video_brief(brief_id: str, updates: dict) -> dict | None:
    """Actualiza campos de un brief. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument
                clean_updates = {k: v for k, v in updates.items() if k != "id"}
                clean_updates["updated_at"] = _now_iso()
                return asyncio.run(
                    db["video_briefs"].find_one_and_update(
                        {"id": brief_id},
                        {"$set": clean_updates},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                )
        except Exception:
            pass

    # JSON fallback
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            for key, value in updates.items():
                if key != "id":
                    b[key] = value
            b["updated_at"] = _now_iso()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def add_script_feedback(brief_id: str, feedback: str, author: str = "usuario") -> dict | None:
    """Agrega feedback al guion. MongoDB primary, JSON fallback."""
    feedback_entry = {
        "id": str(uuid.uuid4())[:8],
        "feedback": feedback,
        "author": author,
        "created_at": _now_iso(),
    }

    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument
                return asyncio.run(
                    db["video_briefs"].find_one_and_update(
                        {"id": brief_id},
                        {"$push": {"script_feedback": feedback_entry},
                         "$set": {"updated_at": _now_iso()}},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                )
        except Exception:
            pass

    # JSON fallback
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            if "script_feedback" not in b:
                b["script_feedback"] = []
            b["script_feedback"].append(feedback_entry)
            b["updated_at"] = _now_iso()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def add_reference_image(brief_id: str, image_path: str) -> dict | None:
    """Agrega imagen de referencia. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument
                return asyncio.run(
                    db["video_briefs"].find_one_and_update(
                        {"id": brief_id},
                        {"$push": {"reference_images": image_path},
                         "$set": {"updated_at": _now_iso()}},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                )
        except Exception:
            pass

    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            if "reference_images" not in b:
                b["reference_images"] = []
            b["reference_images"].append(image_path)
            b["updated_at"] = _now_iso()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def remove_reference_image(brief_id: str, image_path: str) -> dict | None:
    """Elimina imagen de referencia. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                from pymongo import ReturnDocument
                return asyncio.run(
                    db["video_briefs"].find_one_and_update(
                        {"id": brief_id},
                        {"$pull": {"reference_images": image_path},
                         "$set": {"updated_at": _now_iso()}},
                        return_document=ReturnDocument.AFTER,
                        projection={"_id": 0},
                    )
                )
        except Exception:
            pass

    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            if "reference_images" in b:
                b["reference_images"] = [i for i in b["reference_images"] if i != image_path]
            b["updated_at"] = _now_iso()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def delete_video_brief(brief_id: str) -> bool:
    """Elimina un brief. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                result = asyncio.run(
                    db["video_briefs"].delete_one({"id": brief_id})
                )
                return result.deleted_count > 0
        except Exception:
            pass

    briefs = _load_json(BRIEFS_FILE)
    original_len = len(briefs)
    briefs = [b for b in briefs if b.get("id") != brief_id]
    if len(briefs) < original_len:
        _save_json(BRIEFS_FILE, briefs)
        return True
    return False


# ---- Video Generation Tasks ----

def create_video_generation_task(brief_id: str, prompt: str) -> dict:
    """Crea tarea de generacion. MongoDB primary, JSON fallback."""
    task = {
        "id": str(uuid.uuid4())[:8],
        "brief_id": brief_id,
        "prompt": prompt,
        "status": "pending",
        "video_path": None,
        "video_filename": None,
        "aspect_ratio": None,
        "error_message": None,
        "created_at": _now_iso(),
        "completed_at": None,
    }

    # JSON siempre
    tasks = _load_json(GENERATIONS_FILE)
    tasks.append(task)
    if len(tasks) > 200:
        tasks = tasks[-200:]
    _save_json(GENERATIONS_FILE, tasks)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["video_generations"].insert_one({**task, "_id": task["id"]})
        )

    return task


def update_video_generation_task(
    task_id: str,
    status: str,
    video_path: str = None,
    video_filename: str = None,
    aspect_ratio: str = None,
    error_message: str = None,
) -> dict | None:
    """Actualiza tarea de generacion. JSON sync siempre + Mongo fire-and-forget.

    Esta función se llama desde código async (handlers FastAPI). Antes el path
    Mongo se descartaba silenciosamente cuando el event loop estaba corriendo,
    dejando Mongo desactualizada respecto a JSON. Ahora: escribimos JSON sync
    (fuente de verdad para reads sync) y lanzamos el update a Mongo via
    `mongo_fire_and_forget` (no espera, pero loggea fallos).
    """
    updates: dict = {"status": status}
    if video_path:
        updates["video_path"] = video_path
    if video_filename:
        updates["video_filename"] = video_filename
    if aspect_ratio:
        updates["aspect_ratio"] = aspect_ratio
    if error_message:
        updates["error_message"] = error_message
    if status in ("completed", "error"):
        updates["completed_at"] = _now_iso()

    # JSON: source of truth para reads sync. Siempre.
    tasks = _load_json(GENERATIONS_FILE)
    updated_task: dict | None = None
    for t in tasks:
        if t.get("id") == task_id:
            t.update(updates)
            updated_task = t
            break
    if updated_task is not None:
        _save_json(GENERATIONS_FILE, tasks)

    # Mongo: best-effort, programado en el loop actual sin bloquear.
    db = get_db()
    if db is not None:
        try:
            mongo_fire_and_forget(
                db["video_generations"].update_one(
                    {"id": task_id}, {"$set": updates},
                )
            )
        except Exception:
            pass
    return updated_task


def get_video_generation_task(task_id: str) -> dict | None:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(
                    db["video_generations"].find_one({"id": task_id}, {"_id": 0})
                )
        except Exception:
            pass

    tasks = _load_json(GENERATIONS_FILE)
    for t in tasks:
        if t.get("id") == task_id:
            return t
    return None


def get_video_generation_tasks_for_brief(brief_id: str) -> list[dict]:
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                async def _query():
                    cursor = db["video_generations"].find(
                        {"brief_id": brief_id}, {"_id": 0}
                    ).sort("created_at", -1)
                    return await cursor.to_list(length=100)
                return asyncio.run(_query())
        except Exception:
            pass

    tasks = _load_json(GENERATIONS_FILE)
    return sorted(
        [t for t in tasks if t.get("brief_id") == brief_id],
        key=lambda x: x.get("created_at", ""),
        reverse=True,
    )


def get_all_video_generations(limit: int = 50) -> list[dict]:
    """Obtiene todas las generaciones con datos de brief. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(_get_all_video_generations_mongo(limit))
        except Exception:
            pass

    return _get_all_video_generations_json(limit)


async def get_all_video_generations_async(limit: int = 50) -> list[dict]:
    db = get_db()
    if db is not None:
        try:
            return await _get_all_video_generations_mongo(limit)
        except Exception:
            pass
    return _get_all_video_generations_json(limit)


async def _get_all_video_generations_mongo(limit: int) -> list[dict]:
    db = get_db()
    cursor = db["video_generations"].find({}, {"_id": 0}).sort("created_at", -1).limit(limit)
    tasks = await cursor.to_list(length=limit)
    if not tasks:
        return []
    # Enrich with brief data
    needed_brief_ids = {t.get("brief_id", "") for t in tasks} - {""}
    briefs_map: dict[str, dict] = {}
    if needed_brief_ids:
        brief_cursor = db["video_briefs"].find(
            {"id": {"$in": list(needed_brief_ids)}}, {"_id": 0}
        )
        briefs = await brief_cursor.to_list(length=len(needed_brief_ids))
        briefs_map = {b["id"]: b for b in briefs}
    for t in tasks:
        brief = briefs_map.get(t.get("brief_id", ""))
        if brief:
            t["brief_topic"] = brief.get("topic", "")
            t["brief_platform"] = brief.get("platform", "")
            t["brief_duration"] = brief.get("duration", "")
    return tasks


def _get_all_video_generations_json(limit: int) -> list[dict]:
    import heapq
    tasks = _load_json(GENERATIONS_FILE)
    if not tasks:
        return []
    needed_brief_ids = {t.get("brief_id", "") for t in tasks} - {""}
    briefs_map: dict[str, dict] = {}
    if needed_brief_ids:
        for b in _load_json(BRIEFS_FILE):
            bid = b.get("id", "")
            if bid in needed_brief_ids:
                briefs_map[bid] = b

    def enrich(t: dict) -> dict:
        entry = {**t}
        brief = briefs_map.get(t.get("brief_id", ""))
        if brief:
            entry["brief_topic"] = brief.get("topic", "")
            entry["brief_platform"] = brief.get("platform", "")
            entry["brief_duration"] = brief.get("duration", "")
        return entry

    return [enrich(t) for t in heapq.nlargest(limit, tasks, key=lambda x: x.get("created_at", ""))]


def get_video_stats() -> dict:
    """Estadisticas. MongoDB primary, JSON fallback."""
    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                return asyncio.run(_get_video_stats_mongo())
        except Exception:
            pass

    return _get_video_stats_json()


async def get_video_stats_async() -> dict:
    db = get_db()
    if db is not None:
        try:
            return await _get_video_stats_mongo()
        except Exception:
            pass
    return _get_video_stats_json()


async def _get_video_stats_mongo() -> dict:
    db = get_db()
    # Brief counts
    total_briefs = await db["video_briefs"].count_documents({})
    drafts = await db["video_briefs"].count_documents({"status": "draft"})
    approved = await db["video_briefs"].count_documents({"status": "approved"})
    rejected = await db["video_briefs"].count_documents({"status": "rejected"})
    # Generation counts
    total_gen = await db["video_generations"].count_documents({})
    completed = await db["video_generations"].count_documents({"status": "completed"})
    processing = await db["video_generations"].count_documents(
        {"status": {"$in": ["pending", "processing"]}}
    )
    errors = await db["video_generations"].count_documents({"status": "error"})
    return {
        "total_briefs": total_briefs,
        "drafts": drafts,
        "approved": approved,
        "rejected": rejected,
        "total_generations": total_gen,
        "completed_videos": completed,
        "processing": processing,
        "errors": errors,
    }


def _get_video_stats_json() -> dict:
    briefs = _load_json(BRIEFS_FILE)
    tasks = _load_json(GENERATIONS_FILE)
    brief_counts: dict[str, int] = {"draft": 0, "approved": 0, "rejected": 0}
    for b in briefs:
        s = b.get("status", "")
        if s in brief_counts:
            brief_counts[s] += 1
    completed = 0
    processing = 0
    for t in tasks:
        s = t.get("status", "")
        if s == "completed":
            completed += 1
        elif s in ("pending", "processing"):
            processing += 1
    return {
        "total_briefs": len(briefs),
        "drafts": brief_counts["draft"],
        "approved": brief_counts["approved"],
        "rejected": brief_counts["rejected"],
        "total_generations": len(tasks),
        "completed_videos": completed,
        "processing": processing,
        "errors": sum(1 for t in tasks if t.get("status") == "error"),
    }


# ---- Weekly Plans ----

def save_weekly_plan(
    week_start: str,
    plan_content: str,
    videos: list[dict] = None,
) -> dict:
    """Guarda plan semanal. MongoDB primary, JSON fallback."""
    plan = {
        "id": str(uuid.uuid4())[:8],
        "week_start": week_start,
        "plan_content": plan_content,
        "videos": videos or [],
        "created_at": _now_iso(),
    }

    # JSON siempre
    plans = _load_json(WEEKLY_PLANS_FILE)
    plans.append(plan)
    if len(plans) > 100:
        plans = plans[-100:]
    _save_json(WEEKLY_PLANS_FILE, plans)

    # MongoDB best-effort
    db = get_db()
    if db is not None:
        mongo_fire_and_forget(
            db["video_weekly_plans"].insert_one({**plan, "_id": plan["id"]})
        )

    return plan


def get_weekly_plan(week_start: str = None) -> dict | None:
    """Obtiene plan semanal. MongoDB primary, JSON fallback."""
    if not week_start:
        today = datetime.now(timezone.utc).date()
        monday = today - timedelta(days=today.weekday())
        week_start = monday.isoformat()

    db = get_db()
    if db is not None:
        import asyncio
        try:
            loop = asyncio.get_event_loop()
            if loop.is_running():
                pass
            else:
                async def _query():
                    cursor = db["video_weekly_plans"].find(
                        {"week_start": week_start}, {"_id": 0}
                    ).sort("created_at", -1).limit(1)
                    results = await cursor.to_list(length=1)
                    return results[0] if results else None
                return asyncio.run(_query())
        except Exception:
            pass

    plans = _load_json(WEEKLY_PLANS_FILE)
    matching = [p for p in plans if p.get("week_start") == week_start]
    if not matching:
        return None
    return sorted(matching, key=lambda x: x.get("created_at", ""), reverse=True)[0]


# ---- Trending Hooks ----

def get_trending_hooks() -> str:
    """Devuelve formulas de hooks virales curadas para video politico."""
    return """
=== FORMULAS DE HOOKS VIRALES - VIDEO POLITICO ===

--- HOOKS DE APERTURA (primeros 3 segundos) ---

1. PREGUNTA PROVOCADORA
   "¿Sabias que Colombia gasta $X millones en [cosa absurda] mientras [problema real]?"
   "¿Por que nadie habla de esto?"

2. DATO IMPACTANTE
   "En los ultimos 5 anos, [estadistica impactante]..."
   "El 73% de los colombianos no sabe que..."

3. CONTRASTE VISUAL
   Mostrar dos realidades lado a lado (sin hablar los primeros 2 seg)
   "Esto es lo que prometen vs esto es lo que entregan"

4. DECLARACION CONTROVERSIAL
   "Voy a decir algo que muchos politicos no se atreven..."
   "Esto me puede traer problemas, pero..."

5. HISTORIA PERSONAL
   "Ayer conoci a una madre en [lugar] que me dijo algo que no puedo olvidar..."
   "Cuando era [edad/momento], vi algo que cambio mi forma de pensar..."

6. DESAFIO DIRECTO
   "Reto a cualquier candidato a explicar por que..."
   "Si no estas de acuerdo, mira esto hasta el final"

7. URGENCIA
   "Esto esta pasando AHORA y nadie esta prestando atencion"
   "Tenemos [X dias] para evitar que..."

8. BEHIND THE SCENES
   "Lo que NO te muestran de la politica colombiana..."
   "Asi se ve un dia real de campana (sin filtros)"

--- HOOKS PARA YOUTUBE (primeros 30 segundos) ---

9. MINI-DOCUMENTAL
   Empezar con la escena mas dramatica, luego "Pero antes de llegar ahi..."

10. TUTORIAL CIVICO
    "En 5 minutos vas a entender [tema complejo] mejor que el 90% de Colombia"

--- HOOKS PARA RESPUESTA RAPIDA ---

11. REACTION
    "Acabo de ver lo que dijo [politico] sobre [tema] y necesito responder..."

12. STITCH / DUET
    Empezar con clip del oponente, cortar al vocero del sujeto con expresion y respuesta

--- ESTRUCTURA RECOMENDADA ---

TikTok/Reels (15-60s): Hook (3s) → Problema (10s) → Solucion (15s) → CTA (5s)
YouTube Shorts (30-60s): Hook (3s) → Contexto (10s) → Argumento (25s) → CTA (5s)
YouTube largo (8-15min): Hook (30s) → Agenda (30s) → Contenido (7-12min) → CTA (1min)

--- CALLS TO ACTION ---

- "Comparte si estas de acuerdo"
- "Comenta tu municipio para llevar esta propuesta alla"
- "Sigueme para mas verdades incomodas"
- "Etiqueta a alguien que necesita ver esto"
- "Link en bio para conocer el plan completo"
""".strip()
