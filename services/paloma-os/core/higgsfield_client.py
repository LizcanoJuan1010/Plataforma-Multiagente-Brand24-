"""
PalomaOS - Cliente Higgsfield AI para generacion de video.
Genera videos, imagenes con consistencia de personaje (Soul ID),
voz sintetica y lip-sync via la API de Higgsfield.
"""
import asyncio
import logging
import json
import httpx
from pathlib import Path
from typing import Optional

from config import (
    HIGGSFIELD_API_KEY,
    HIGGSFIELD_API_SECRET,
    VIDEO_OUTPUT_DIR,
    REFERENCE_IMAGES_DIR,
)

logger = logging.getLogger("higgsfield_client")

VIDEO_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

HIGGSFIELD_BASE_URL = "https://platform.higgsfield.ai"

# Mapeo plataforma -> aspect ratio
PLATFORM_ASPECT_RATIO: dict[str, str] = {
    "tiktok": "9:16",
    "instagram": "9:16",
    "reels": "9:16",
    "shorts": "9:16",
    "youtube": "16:9",
    "youtube_shorts": "9:16",
    "facebook": "16:9",
}

# Presets de camara DoP disponibles
CAMERA_PRESETS: dict[str, dict] = {
    "static": {"name": "Estatica", "id": "static", "description": "Camara fija, ideal para discursos"},
    "zoom_in": {"name": "Zoom In", "id": "zoom-in", "description": "Acercamiento gradual, genera tension"},
    "zoom_out": {"name": "Zoom Out", "id": "zoom-out", "description": "Alejamiento, revela contexto"},
    "dolly_in": {"name": "Dolly In", "id": "dolly-in", "description": "Movimiento fisico hacia el sujeto"},
    "dolly_out": {"name": "Dolly Out", "id": "dolly-out", "description": "Movimiento fisico alejandose"},
    "pan_left": {"name": "Pan Izquierda", "id": "pan-left", "description": "Paneo horizontal izquierdo"},
    "pan_right": {"name": "Pan Derecha", "id": "pan-right", "description": "Paneo horizontal derecho"},
    "crane_up": {"name": "Crane Arriba", "id": "crane-up", "description": "Elevacion cinematica"},
    "crane_down": {"name": "Crane Abajo", "id": "crane-down", "description": "Descenso cinematico"},
    "arc_left": {"name": "Arco Izquierda", "id": "arc-left", "description": "Orbita parcial izquierda"},
    "arc_right": {"name": "Arco Derecha", "id": "arc-right", "description": "Orbita parcial derecha"},
    "orbit_360": {"name": "Orbita 360", "id": "360-orbit", "description": "Orbita completa"},
    "handheld": {"name": "Handheld", "id": "handheld", "description": "Movimiento natural de mano"},
    "crash_zoom_in": {"name": "Crash Zoom In", "id": "crash-zoom-in", "description": "Zoom rapido dramatico"},
    "dolly_zoom": {"name": "Dolly Zoom", "id": "dolly-zoom-in", "description": "Efecto Vertigo"},
    "fpv_drone": {"name": "FPV Drone", "id": "fpv-drone", "description": "Vista de drone primera persona"},
    "hyperlapse": {"name": "Hyperlapse", "id": "hyperlapse", "description": "Timelapse con movimiento"},
    "bullet_time": {"name": "Bullet Time", "id": "bullet-time", "description": "Efecto Matrix"},
    "head_tracking": {"name": "Head Tracking", "id": "head-tracking", "description": "Seguimiento de rostro"},
    "tilt_up": {"name": "Tilt Up", "id": "tilt-up", "description": "Inclinacion hacia arriba"},
    "tilt_down": {"name": "Tilt Down", "id": "tilt-down", "description": "Inclinacion hacia abajo"},
}

# Estilos visuales Soul
VISUAL_STYLES: dict[str, str] = {
    "realistic": "Realistic",
    "cinematic": "Cinematic",
    "documentary": "Documentary",
    "news_broadcast": "News Broadcast",
    "dramatic": "Dramatic Lighting",
    "warm_portrait": "Warm Portrait",
    "studio": "Studio Photography",
    "outdoor_natural": "Outdoor Natural",
    "urban": "Urban Street",
    "political_rally": "Political Rally",
    "formal_speech": "Formal Speech",
    "interview": "Interview Setup",
}

# Voces predefinidas para TTS
VOICE_PRESETS: list[dict] = [
    {"id": "male_authoritative", "name": "Masculina Autoritativa", "gender": "male", "tone": "authoritative"},
    {"id": "male_warm", "name": "Masculina Calida", "gender": "male", "tone": "warm"},
    {"id": "male_news", "name": "Masculina Noticias", "gender": "male", "tone": "news_anchor"},
    {"id": "female_authoritative", "name": "Femenina Autoritativa", "gender": "female", "tone": "authoritative"},
    {"id": "female_warm", "name": "Femenina Calida", "gender": "female", "tone": "warm"},
    {"id": "female_inspirational", "name": "Femenina Inspiracional", "gender": "female", "tone": "inspirational"},
    {"id": "female_news", "name": "Femenina Noticias", "gender": "female", "tone": "news_anchor"},
    {"id": "narrator_epic", "name": "Narrador Epico", "gender": "male", "tone": "epic"},
    {"id": "narrator_documentary", "name": "Narrador Documental", "gender": "male", "tone": "documentary"},
]


def _auth_header() -> dict[str, str]:
    return {
        "Authorization": f"Key {HIGGSFIELD_API_KEY}:{HIGGSFIELD_API_SECRET}",
        "Content-Type": "application/json",
    }


def _auth_header_multipart() -> dict[str, str]:
    return {"Authorization": f"Key {HIGGSFIELD_API_KEY}:{HIGGSFIELD_API_SECRET}"}


# ---- File Upload ----

async def upload_file_to_higgsfield(file_path: str) -> str:
    file_path = Path(file_path)
    if not file_path.exists():
        raise FileNotFoundError(f"Archivo no encontrado: {file_path}")

    ext_map = {".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".mov": "video/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav"}
    content_type = ext_map.get(file_path.suffix.lower(), "image/jpeg")

    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            f"{HIGGSFIELD_BASE_URL}/files/generate-upload-url",
            headers=_auth_header(),
            json={"file_name": file_path.name, "content_type": content_type},
        )
        resp.raise_for_status()
        upload_data = resp.json()

        resp = await client.put(upload_data["upload_url"], content=file_path.read_bytes(), headers={"Content-Type": content_type})
        resp.raise_for_status()

    logger.info(f"Archivo subido a Higgsfield: {upload_data['public_url']}")
    return upload_data["public_url"]


async def upload_bytes_to_higgsfield(data: bytes, filename: str, content_type: str = "image/jpeg") -> str:
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            f"{HIGGSFIELD_BASE_URL}/files/generate-upload-url",
            headers=_auth_header(),
            json={"file_name": filename, "content_type": content_type},
        )
        resp.raise_for_status()
        upload_data = resp.json()
        resp = await client.put(upload_data["upload_url"], content=data, headers={"Content-Type": content_type})
        resp.raise_for_status()
    return upload_data["public_url"]


# ---- Character Management (Soul ID) ----

async def create_character(name: str, image_urls: list[str]) -> dict:
    if not image_urls:
        raise ValueError("Se requiere al menos 1 imagen de referencia")

    async with httpx.AsyncClient(timeout=120) as client:
        resp = await client.post(
            f"{HIGGSFIELD_BASE_URL}/characters",
            headers=_auth_header(),
            json={"name": name, "image_urls": image_urls[:20]},
        )
        resp.raise_for_status()
        result = resp.json()

    logger.info(f"Personaje creado: {name} -> {result.get('character_id', 'N/A')}")
    return result


async def list_characters() -> list[dict]:
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(f"{HIGGSFIELD_BASE_URL}/characters", headers=_auth_header())
        resp.raise_for_status()
        return resp.json().get("characters", [])


async def get_character(character_id: str) -> dict:
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(f"{HIGGSFIELD_BASE_URL}/characters/{character_id}", headers=_auth_header())
        resp.raise_for_status()
        return resp.json()


# ---- Image Generation (Soul) ----

async def generate_image(
    prompt: str,
    aspect_ratio: str = "16:9",
    style_id: str = "realistic",
    character_id: str = None,
    reference_image_url: str = None,
    on_progress: callable = None,
) -> dict:
    if not HIGGSFIELD_API_KEY:
        raise ValueError("HIGGSFIELD_API_KEY no configurada")

    # Platform endpoint solo acepta: prompt, aspect_ratio, resolution
    payload = {"prompt": prompt, "aspect_ratio": aspect_ratio, "resolution": "720p"}

    if on_progress:
        await on_progress({"stage": "submitting", "message": "Enviando solicitud de imagen a Higgsfield Soul..."})

    async with httpx.AsyncClient(timeout=300) as client:
        resp = await client.post(f"{HIGGSFIELD_BASE_URL}/higgsfield-ai/soul/standard", headers=_auth_header(), json=payload)
        if resp.status_code == 422:
            logger.error(f"Higgsfield Soul 422: {resp.text}")
        resp.raise_for_status()
        request_id = resp.json().get("request_id")

        if on_progress:
            await on_progress({"stage": "generating", "message": "Generando imagen..."})

        result = await _poll_request(client, request_id, on_progress, "imagen")
    return result


# ---- Video Generation (DoP) ----

def build_video_prompt(brief: dict) -> str:
    parts: list[str] = []
    if brief.get("hook"):
        parts.append(f"Opening scene: {brief['hook']}")
    if brief.get("script"):
        parts.append(f"Script/narration: {brief['script']}")
    if brief.get("visual_description"):
        parts.append(f"Visual description: {brief['visual_description']}")
    if brief.get("shot_list"):
        shots = brief["shot_list"]
        if isinstance(shots, list):
            shots = "\n".join(f"- {s}" for s in shots)
        parts.append(f"Shot list:\n{shots}")
    if brief.get("music_suggestions"):
        music = brief["music_suggestions"]
        if isinstance(music, list):
            music = ", ".join(music)
        parts.append(f"Music/audio style: {music}")
    if brief.get("topic"):
        parts.append(f"Topic: {brief['topic']}")
    if brief.get("platform"):
        parts.append(f"Target platform: {brief['platform']}")
    if brief.get("duration"):
        parts.append(f"Target duration: {brief['duration']}")
    if brief.get("tone"):
        parts.append(f"Tone: {brief['tone']}")
    if brief.get("cta"):
        parts.append(f"Call to action: {brief['cta']}")

    return "Professional political campaign video for Colombian presidential candidate. " + " | ".join(parts)


async def generate_video(
    brief: dict,
    on_progress: callable = None,
) -> dict:
    if not HIGGSFIELD_API_KEY:
        raise ValueError("HIGGSFIELD_API_KEY no configurada. Se requiere para generar videos con Higgsfield.")

    platform = brief.get("platform", "tiktok").lower()
    aspect_ratio = PLATFORM_ASPECT_RATIO.get(platform, "9:16")
    brief_id = brief.get("id", "unknown")
    character_id = brief.get("character_id")
    camera_preset = brief.get("camera_preset", "static")
    motion_strength = brief.get("motion_strength", 0.7)
    style_id = brief.get("style_id", "realistic")
    reference_images = brief.get("reference_images", [])

    logger.info(f"Iniciando generacion Higgsfield para brief {brief_id} ({platform}, {aspect_ratio})")

    if on_progress:
        await on_progress({"stage": "starting", "message": "Conectando con Higgsfield AI..."})

    async with httpx.AsyncClient(timeout=600) as client:
        # Paso 1: Subir imagenes de referencia
        uploaded_image_urls = []
        if reference_images:
            if on_progress:
                await on_progress({"stage": "uploading", "message": f"Subiendo {len(reference_images)} imagenes de referencia..."})
            for img_path in reference_images:
                try:
                    img_url = await upload_file_to_higgsfield(img_path)
                    uploaded_image_urls.append(img_url)
                except Exception as e:
                    logger.warning(f"Error subiendo imagen {img_path}: {e}")

        # Paso 2: Generar imagen base con Soul
        if on_progress:
            await on_progress({"stage": "generating_image", "message": "Generando imagen base con Soul AI..."})

        prompt = build_video_prompt(brief)
        # Platform endpoint solo acepta: prompt, aspect_ratio, resolution
        image_payload = {
            "prompt": prompt,
            "aspect_ratio": aspect_ratio,
            "resolution": "720p",
        }

        resp = await client.post(f"{HIGGSFIELD_BASE_URL}/higgsfield-ai/soul/standard", headers=_auth_header(), json=image_payload)
        if resp.status_code == 422:
            logger.error(f"Higgsfield Soul 422: {resp.text}")
        resp.raise_for_status()
        soul_request_id = resp.json().get("request_id")

        image_result = await _poll_request(client, soul_request_id, on_progress, "imagen base")
        base_image_url = None
        if image_result.get("images"):
            base_image_url = image_result["images"][0].get("url")
        elif image_result.get("image", {}).get("url"):
            base_image_url = image_result["image"]["url"]

        if not base_image_url:
            raise Exception("Higgsfield no genero la imagen base. Intenta con un prompt diferente.")

        # Paso 3: Generar video con DoP
        if on_progress:
            await on_progress({"stage": "generating_video", "message": "Animando imagen con DoP... esto puede tardar 1-2 minutos."})

        # DoP platform endpoint — payload minimo seguro
        video_payload = {
            "prompt": prompt,
            "image_url": base_image_url,
        }

        resp = await client.post(f"{HIGGSFIELD_BASE_URL}/higgsfield-ai/dop/standard", headers=_auth_header(), json=video_payload)
        if resp.status_code == 422:
            logger.error(f"Higgsfield DoP 422: {resp.text}")
        resp.raise_for_status()
        dop_request_id = resp.json().get("request_id")

        video_result = await _poll_request(client, dop_request_id, on_progress, "video")
        logger.info(f"DoP result keys: {list(video_result.keys())}")
        video_url = None
        if video_result.get("videos"):
            video_url = video_result["videos"][0].get("url")
        elif video_result.get("video", {}).get("url"):
            video_url = video_result["video"]["url"]

        if not video_url:
            logger.error(f"No se encontro video URL en resultado: {str(video_result)[:500]}")
            raise Exception("Higgsfield no genero el video. Intenta con parametros diferentes.")

        # Paso 4: Descargar video
        if on_progress:
            await on_progress({"stage": "downloading", "message": "Descargando video generado..."})

        resp = await client.get(video_url)
        resp.raise_for_status()
        output_path = VIDEO_OUTPUT_DIR / f"{brief_id}.mp4"
        output_path.write_bytes(resp.content)

        # Descargar thumbnail
        thumbnail_path = VIDEO_OUTPUT_DIR / f"{brief_id}_thumb.jpg"
        try:
            if base_image_url:
                thumb_resp = await client.get(base_image_url)
                if thumb_resp.status_code == 200:
                    thumbnail_path.write_bytes(thumb_resp.content)
        except Exception:
            pass

    logger.info(f"Video generado: {output_path} ({output_path.stat().st_size} bytes)")

    if on_progress:
        await on_progress({"stage": "completed", "message": "Video generado exitosamente con Higgsfield AI."})

    return {
        "video_path": str(output_path),
        "video_filename": f"{brief_id}.mp4",
        "aspect_ratio": aspect_ratio,
        "status": "completed",
        "thumbnail_url": str(thumbnail_path) if thumbnail_path.exists() else None,
        "base_image_url": base_image_url,
    }


# ---- Text-to-Speech (Speak 2.0) ----

async def generate_speech(text: str, voice_id: str = "female_authoritative", speed: float = 1.0, on_progress: callable = None) -> dict:
    if on_progress:
        await on_progress({"stage": "generating_speech", "message": "Generando voz con Higgsfield Speak..."})

    async with httpx.AsyncClient(timeout=120) as client:
        resp = await client.post(
            f"{HIGGSFIELD_BASE_URL}/higgsfield-ai/speak/v2",
            headers=_auth_header(),
            json={"text": text, "voice_id": voice_id, "speed": speed},
        )
        resp.raise_for_status()
        request_id = resp.json().get("request_id")
        result = await _poll_request(client, request_id, on_progress, "audio")
    return result


# ---- Lip Sync ----

async def generate_lipsync(video_url: str, audio_url: str = None, script: str = None, voice_id: str = None, on_progress: callable = None) -> dict:
    if on_progress:
        await on_progress({"stage": "generating_lipsync", "message": "Aplicando lip-sync al video..."})

    payload = {"video_url": video_url}
    if audio_url:
        payload["audio_url"] = audio_url
    elif script and voice_id:
        payload["script"] = script
        payload["voice_id"] = voice_id

    async with httpx.AsyncClient(timeout=300) as client:
        resp = await client.post(f"{HIGGSFIELD_BASE_URL}/higgsfield-ai/lipsync/studio", headers=_auth_header(), json=payload)
        resp.raise_for_status()
        request_id = resp.json().get("request_id")
        result = await _poll_request(client, request_id, on_progress, "lip-sync")
    return result


# ---- Polling Helper ----

async def _poll_request(client: httpx.AsyncClient, request_id: str, on_progress: callable = None, asset_type: str = "recurso", max_wait: int = 600) -> dict:
    poll_count = 0
    elapsed = 0
    poll_interval = 5

    while elapsed < max_wait:
        poll_count += 1
        resp = await client.get(f"{HIGGSFIELD_BASE_URL}/requests/{request_id}/status", headers=_auth_header())
        resp.raise_for_status()
        status_data = resp.json()
        status = status_data.get("status", "unknown")

        if status == "completed":
            # El resultado viene incluido en la respuesta del status
            return status_data

        if status == "failed":
            # Loggear el response COMPLETO antes de levantar la excepción —
            # Higgsfield a veces pone el motivo en `error_message`, `error.code`,
            # `error.message`, o un campo top-level. Sin esto, el operador solo
            # veía "Generation failed" sin pista del motivo (quota, NSFW de
            # imagen base, prompt rechazado, etc.).
            err_obj = status_data.get("error")
            err_code = ""
            err_msg = ""
            if isinstance(err_obj, dict):
                err_code = str(err_obj.get("code") or "")
                err_msg = str(err_obj.get("message") or err_obj.get("detail") or "")
            elif isinstance(err_obj, str):
                err_msg = err_obj
            err_msg = err_msg or status_data.get("error_message") or status_data.get("detail") or "sin detalle"
            logger.error(
                "[Higgsfield] %s FAILED — request_id=%s code=%s msg=%s full=%s",
                asset_type, request_id, err_code, err_msg[:300], json.dumps(status_data)[:800],
            )
            raise Exception(
                f"Higgsfield falló al generar {asset_type}: "
                f"{err_code + ' — ' if err_code else ''}{err_msg}"
            )
        if status == "nsfw":
            logger.warning("[Higgsfield] %s NSFW — request_id=%s data=%s", asset_type, request_id, json.dumps(status_data)[:400])
            raise Exception(f"Contenido marcado como NSFW por Higgsfield al generar {asset_type}")
        if status == "cancelled":
            logger.warning("[Higgsfield] %s CANCELLED — request_id=%s", asset_type, request_id)
            raise Exception(f"Generacion de {asset_type} cancelada")

        if on_progress and poll_count % 2 == 0:
            await on_progress({"stage": "processing", "message": f"Procesando {asset_type}... ({elapsed}s transcurridos, estado: {status})"})

        await asyncio.sleep(poll_interval)
        elapsed += poll_interval

    logger.error("[Higgsfield] TIMEOUT %s tras %ss — request_id=%s", asset_type, max_wait, request_id)
    raise Exception(f"Timeout al generar {asset_type} despues de {max_wait}s")


# ---- Reference Images Management ----

def get_available_characters() -> list[dict]:
    """Lista todos los personajes (folders) en REFERENCE_IMAGES_DIR.
    Incluye los que no tienen imágenes aún (UX para 'crear nuevo'),
    excepto si no tienen metadata.json (carpetas huérfanas de tests).
    """
    characters = []
    if not REFERENCE_IMAGES_DIR.exists():
        return characters

    for person_dir in sorted(REFERENCE_IMAGES_DIR.iterdir()):
        if not person_dir.is_dir():
            continue
        images = sorted([str(f) for f in person_dir.iterdir() if f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".gif")])
        meta_file = person_dir / "metadata.json"
        metadata = {}
        if meta_file.exists():
            try:
                metadata = json.loads(meta_file.read_text(encoding="utf-8"))
            except Exception:
                pass

        # Incluir si tiene al menos 1 imagen O si tiene metadata (creado via API).
        # Los dirs huérfanos sin imágenes ni metadata los ignoramos.
        if images or metadata:
            characters.append({
                "name": metadata.get("display_name", person_dir.name.replace("_", " ").title()),
                "slug": person_dir.name,
                "image_count": len(images),
                "images": images,
                "character_id": metadata.get("higgsfield_character_id"),
                "voice_id": metadata.get("voice_id"),
                "description": metadata.get("description", ""),
                "party": metadata.get("party", ""),
            })
    return characters


def get_character_images(slug: str) -> list[str]:
    person_dir = REFERENCE_IMAGES_DIR / slug
    if not person_dir.exists():
        return []
    return sorted([str(f) for f in person_dir.iterdir() if f.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")])


def get_camera_presets() -> list[dict]:
    return [{"id": k, **v} for k, v in CAMERA_PRESETS.items()]


def get_visual_styles() -> list[dict]:
    return [{"id": k, "name": v} for k, v in VISUAL_STYLES.items()]


def get_voice_presets() -> list[dict]:
    return list(VOICE_PRESETS)
