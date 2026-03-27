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
) -> dict:
    """Crea un brief de video para produccion."""
    briefs = _load_json(BRIEFS_FILE)
    brief = {
        "id": str(uuid.uuid4())[:8],
        "platform": platform,          # tiktok / youtube / instagram / youtube_shorts
        "topic": topic,
        "format": format,              # short / long / reel / live
        "duration": duration,
        "hook": hook,
        "script": script,
        "shot_list": shot_list,
        "music_suggestions": music_suggestions,
        "status": "draft",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    briefs.append(brief)
    if len(briefs) > 500:
        briefs = briefs[-500:]
    _save_json(BRIEFS_FILE, briefs)
    return brief


def get_video_briefs(platform: str = None, limit: int = 20) -> list[dict]:
    """Obtiene briefs filtrados opcionalmente por plataforma."""
    briefs = _load_json(BRIEFS_FILE)
    if platform:
        briefs = [b for b in briefs if b.get("platform") == platform]
    return sorted(briefs, key=lambda x: x.get("created_at", ""), reverse=True)[:limit]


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
