"""
PalomaOS - Video Storage.
Almacenamiento basado en JSON para libretos de video y plan semanal.
Patron identico a content_storage.py.
"""
import json
import os
import tempfile
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR

VIDEO_DATA_DIR = BASE_DIR / "video_data"
VIDEO_DATA_DIR.mkdir(parents=True, exist_ok=True)

BRIEFS_FILE = VIDEO_DATA_DIR / "briefs.json"
WEEKLY_PLANS_FILE = VIDEO_DATA_DIR / "weekly_plans.json"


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
    # Higgsfield-specific fields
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
    """Crea un brief de video para produccion con Higgsfield."""
    briefs = _load_json(BRIEFS_FILE)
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
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    briefs.append(brief)
    if len(briefs) > 500:
        briefs = briefs[-500:]
    _save_json(BRIEFS_FILE, briefs)
    return brief


def get_video_briefs(platform: str = None, limit: int = 20) -> list[dict]:
    """Obtiene briefs filtrados opcionalmente por plataforma.
    Single-pass: filtra durante iteracion, usa heapq para top-N sin sort completo."""
    import heapq
    briefs = _load_json(BRIEFS_FILE)
    if not briefs:
        return []
    # Single-pass filter + heapq nlargest para O(n + limit*log(limit)) vs O(n*log(n))
    filtered = (b for b in briefs if not platform or b.get("platform") == platform)
    return heapq.nlargest(limit, filtered, key=lambda x: x.get("created_at", ""))


def get_video_brief_by_id(brief_id: str) -> dict | None:
    """Obtiene un brief por su ID."""
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            return b
    return None


def update_video_brief_status(brief_id: str, status: str) -> dict | None:
    """Actualiza el status de un brief (draft → approved / rejected)."""
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            b["status"] = status
            b["status_updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def approve_video_brief(brief_id: str) -> dict | None:
    return update_video_brief_status(brief_id, "approved")


def reject_video_brief(brief_id: str) -> dict | None:
    return update_video_brief_status(brief_id, "rejected")


def update_video_brief(brief_id: str, updates: dict) -> dict | None:
    """Actualiza campos arbitrarios de un brief."""
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            for key, value in updates.items():
                if key != "id":
                    b[key] = value
            b["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def add_script_feedback(brief_id: str, feedback: str, author: str = "usuario") -> dict | None:
    """Agrega feedback al guion de un brief."""
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            if "script_feedback" not in b:
                b["script_feedback"] = []
            b["script_feedback"].append({
                "id": str(uuid.uuid4())[:8],
                "feedback": feedback,
                "author": author,
                "created_at": datetime.now(timezone.utc).isoformat(),
            })
            b["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def add_reference_image(brief_id: str, image_path: str) -> dict | None:
    """Agrega una imagen de referencia a un brief."""
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            if "reference_images" not in b:
                b["reference_images"] = []
            b["reference_images"].append(image_path)
            b["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


def remove_reference_image(brief_id: str, image_path: str) -> dict | None:
    """Elimina una imagen de referencia de un brief."""
    briefs = _load_json(BRIEFS_FILE)
    for b in briefs:
        if b.get("id") == brief_id:
            if "reference_images" in b:
                b["reference_images"] = [i for i in b["reference_images"] if i != image_path]
            b["updated_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(BRIEFS_FILE, briefs)
            return b
    return None


# ---- Video Generation Tasks ----

GENERATIONS_FILE = VIDEO_DATA_DIR / "video_generations.json"


def create_video_generation_task(brief_id: str, prompt: str) -> dict:
    """Crea una tarea de generación de video."""
    tasks = _load_json(GENERATIONS_FILE)
    task = {
        "id": str(uuid.uuid4())[:8],
        "brief_id": brief_id,
        "prompt": prompt,
        "status": "pending",  # pending → processing → completed → error
        "video_path": None,
        "video_filename": None,
        "aspect_ratio": None,
        "error_message": None,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": None,
    }
    tasks.append(task)
    if len(tasks) > 200:
        tasks = tasks[-200:]
    _save_json(GENERATIONS_FILE, tasks)
    return task


def update_video_generation_task(
    task_id: str,
    status: str,
    video_path: str = None,
    video_filename: str = None,
    aspect_ratio: str = None,
    error_message: str = None,
) -> dict | None:
    """Actualiza una tarea de generación."""
    tasks = _load_json(GENERATIONS_FILE)
    for t in tasks:
        if t.get("id") == task_id:
            t["status"] = status
            if video_path:
                t["video_path"] = video_path
            if video_filename:
                t["video_filename"] = video_filename
            if aspect_ratio:
                t["aspect_ratio"] = aspect_ratio
            if error_message:
                t["error_message"] = error_message
            if status in ("completed", "error"):
                t["completed_at"] = datetime.now(timezone.utc).isoformat()
            _save_json(GENERATIONS_FILE, tasks)
            return t
    return None


def get_video_generation_task(task_id: str) -> dict | None:
    """Obtiene una tarea por ID."""
    tasks = _load_json(GENERATIONS_FILE)
    for t in tasks:
        if t.get("id") == task_id:
            return t
    return None


def get_video_generation_tasks_for_brief(brief_id: str) -> list[dict]:
    """Obtiene todas las tareas de generación para un brief."""
    tasks = _load_json(GENERATIONS_FILE)
    return sorted(
        [t for t in tasks if t.get("brief_id") == brief_id],
        key=lambda x: x.get("created_at", ""),
        reverse=True,
    )


def get_all_video_generations(limit: int = 50) -> list[dict]:
    """Obtiene todas las tareas de generación, con datos del brief asociado.
    Lazy: solo carga briefs si hay tasks, y usa set para saber cuales briefs necesita."""
    tasks = _load_json(GENERATIONS_FILE)
    if not tasks:
        return []

    # Solo cargar briefs si tenemos tasks y necesitamos enriquecerlos
    needed_brief_ids = {t.get("brief_id", "") for t in tasks} - {""}
    briefs_map: dict[str, dict] = {}
    if needed_brief_ids:
        for b in _load_json(BRIEFS_FILE):
            bid = b.get("id", "")
            if bid in needed_brief_ids:
                briefs_map[bid] = b

    import heapq
    def enrich(t: dict) -> dict:
        entry = {**t}
        brief = briefs_map.get(t.get("brief_id", ""))
        if brief:
            entry["brief_topic"] = brief.get("topic", "")
            entry["brief_platform"] = brief.get("platform", "")
            entry["brief_duration"] = brief.get("duration", "")
        return entry

    return [enrich(t) for t in heapq.nlargest(limit, tasks, key=lambda x: x.get("created_at", ""))]


def delete_video_brief(brief_id: str) -> bool:
    """Elimina un brief por ID."""
    briefs = _load_json(BRIEFS_FILE)
    original_len = len(briefs)
    briefs = [b for b in briefs if b.get("id") != brief_id]
    if len(briefs) < original_len:
        _save_json(BRIEFS_FILE, briefs)
        return True
    return False


def get_video_stats() -> dict:
    """Estadisticas de briefs y generaciones. Single-pass por cada coleccion."""
    briefs = _load_json(BRIEFS_FILE)
    tasks = _load_json(GENERATIONS_FILE)

    # Single-pass conteo de briefs
    brief_counts: dict[str, int] = {"draft": 0, "approved": 0, "rejected": 0}
    for b in briefs:
        s = b.get("status", "")
        if s in brief_counts:
            brief_counts[s] += 1

    # Single-pass conteo de tasks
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
    """Guarda un plan semanal de videos. week_start = YYYY-MM-DD del lunes."""
    plans = _load_json(WEEKLY_PLANS_FILE)
    plan = {
        "id": str(uuid.uuid4())[:8],
        "week_start": week_start,
        "plan_content": plan_content,
        "videos": videos or [],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    plans.append(plan)
    if len(plans) > 100:
        plans = plans[-100:]
    _save_json(WEEKLY_PLANS_FILE, plans)
    return plan


def get_weekly_plan(week_start: str = None) -> dict | None:
    """Obtiene el plan de una semana. Por defecto la semana actual (lunes)."""
    plans = _load_json(WEEKLY_PLANS_FILE)
    if not week_start:
        today = datetime.now(timezone.utc).date()
        monday = today - timedelta(days=today.weekday())
        week_start = monday.isoformat()
    matching = [p for p in plans if p.get("week_start") == week_start]
    if not matching:
        return None
    # Return the most recent plan for that week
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
    Empezar con clip del oponente, cortar a Paloma con expresion y respuesta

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
