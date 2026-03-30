"""
PalomaOS - Cliente Gemini Veo3 para generación de video.
Genera videos a partir de prompts de texto usando la API de Google Gemini.
"""
import asyncio
import logging
from pathlib import Path

try:
    from google import genai
    from google.genai import types as genai_types
except ImportError:
    genai = None  # type: ignore
    genai_types = None  # type: ignore
    logging.getLogger("veo3_client").warning("google-genai no instalado — Veo3 no disponible")

from config import GOOGLE_AI_KEY, VIDEO_OUTPUT_DIR, VEO3_MODEL_NAME

logger = logging.getLogger("veo3_client")

VIDEO_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Mapeo plataforma → aspect ratio
PLATFORM_ASPECT_RATIO: dict[str, str] = {
    "tiktok": "9:16",
    "instagram": "9:16",
    "reels": "9:16",
    "shorts": "9:16",
    "youtube": "16:9",
    "youtube_shorts": "9:16",
    "facebook": "16:9",
}


def build_video_prompt(brief: dict) -> str:
    """Construye un prompt optimizado para Veo3 a partir de un brief de video."""
    parts: list[str] = []

    if brief.get("hook"):
        parts.append(f"Opening hook: {brief['hook']}")

    if brief.get("script"):
        parts.append(f"Script/narration: {brief['script']}")

    if brief.get("shot_list"):
        shots = brief["shot_list"]
        if isinstance(shots, list):
            shots = "\n".join(f"- {s}" for s in shots)
        parts.append(f"Shot list:\n{shots}")

    if brief.get("music_suggestions"):
        music = brief["music_suggestions"]
        if isinstance(music, list):
            music = ", ".join(music)
        parts.append(f"Music style: {music}")

    if brief.get("topic"):
        parts.append(f"Topic: {brief['topic']}")

    if brief.get("platform"):
        parts.append(f"Platform: {brief['platform']}")

    if brief.get("duration"):
        parts.append(f"Target duration: {brief['duration']}")

    prompt = (
        "Create a professional political campaign video with the following details:\n\n"
        + "\n\n".join(parts)
    )
    return prompt


async def generate_video(
    brief: dict,
    on_progress: callable = None,
) -> dict:
    """
    Genera un video usando Gemini Veo3.

    Args:
        brief: dict con los datos del video brief (hook, script, shot_list, etc.)
        on_progress: callback async opcional para reportar progreso

    Returns:
        dict con {video_path, aspect_ratio, status}

    Raises:
        ValueError: si GOOGLE_AI_KEY no está configurado
        Exception: errores de la API de Gemini
    """
    if not GOOGLE_AI_KEY:
        raise ValueError("GOOGLE_AI_KEY no configurada. Se requiere para generar videos con Veo3.")

    prompt = build_video_prompt(brief)
    platform = brief.get("platform", "tiktok").lower()
    aspect_ratio = PLATFORM_ASPECT_RATIO.get(platform, "9:16")
    brief_id = brief.get("id", "unknown")

    logger.info(f"Iniciando generación de video para brief {brief_id} ({platform}, {aspect_ratio})")

    if on_progress:
        await on_progress({"stage": "starting", "message": "Conectando con Gemini Veo3..."})

    client = genai.Client(api_key=GOOGLE_AI_KEY)

    if on_progress:
        await on_progress({"stage": "generating", "message": "Generando video... esto puede tardar varios minutos."})

    # Lanzar generación de video
    operation = client.models.generate_videos(
        model=VEO3_MODEL_NAME,
        prompt=prompt,
        generate_video_config=genai_types.GenerateVideoConfig(
            person_generation="allow_all",
            aspect_ratio=aspect_ratio,
        ),
    )

    # Polling hasta que termine
    poll_count = 0
    while not operation.done:
        poll_count += 1
        if on_progress and poll_count % 3 == 0:
            await on_progress({
                "stage": "processing",
                "message": f"Procesando video... ({poll_count * 10}s transcurridos)",
            })
        await asyncio.sleep(10)
        operation = client.operations.get(operation)

    if on_progress:
        await on_progress({"stage": "downloading", "message": "Descargando video generado..."})

    # Descargar videos generados
    generated_videos = operation.response.generated_videos
    if not generated_videos:
        raise Exception("Veo3 no generó ningún video. Intenta con un prompt diferente.")

    video = generated_videos[0]
    video_data = client.files.download(file=video.video)

    output_path = VIDEO_OUTPUT_DIR / f"{brief_id}.mp4"
    output_path.write_bytes(video_data)

    logger.info(f"Video generado exitosamente: {output_path} ({output_path.stat().st_size} bytes)")

    if on_progress:
        await on_progress({"stage": "completed", "message": "Video generado exitosamente."})

    return {
        "video_path": str(output_path),
        "video_filename": f"{brief_id}.mp4",
        "aspect_ratio": aspect_ratio,
        "status": "completed",
    }
