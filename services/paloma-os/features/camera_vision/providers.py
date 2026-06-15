"""
Camera Vision - Plantillas RTSP por fabricante + builder de URL.

El dropdown "Provider" del formulario usa PROVIDERS para auto-rellenar la ruta
RTSP segun la marca. ONVIF descubre la URI automaticamente (lo resuelve el
servicio cv-inference que esta dentro del tunel). "manual" usa stream_path tal cual.

NOTA: el builder de URL con credenciales se usa SOLO server-side / dentro del
tunel. Nunca se expone al frontend con la clave embebida.
"""
from typing import Optional
from urllib.parse import quote

PROVIDERS: dict[str, dict] = {
    "hikvision": {
        "label": "Hikvision / Hilook",
        "default_port": 554,
        "main": "/Streaming/Channels/{ch}01",
        "sub": "/Streaming/Channels/{ch}02",
    },
    "dahua": {
        "label": "Dahua / Imou",
        "default_port": 554,
        "main": "/cam/realmonitor?channel={ch}&subtype=0",
        "sub": "/cam/realmonitor?channel={ch}&subtype=1",
    },
    "axis": {
        "label": "Axis",
        "default_port": 554,
        "main": "/axis-media/media.amp?camera={ch}",
        "sub": "/axis-media/media.amp?camera={ch}&resolution=640x480",
    },
    "onvif": {
        "label": "ONVIF (auto-descubrimiento)",
        "default_port": 80,
        "main": "",   # lo resuelve cv-inference via GetStreamUri
        "sub": "",
    },
    "manual": {
        "label": "RTSP manual",
        "default_port": 554,
        "main": "",   # se usa stream_path tal cual
        "sub": "",
    },
}


def list_providers() -> list[dict]:
    """Lista para el dropdown del frontend (sin exponer credenciales)."""
    return [
        {"value": key, "label": cfg["label"], "default_port": cfg["default_port"]}
        for key, cfg in PROVIDERS.items()
    ]


def _path_for(provider: str, channel: str, substream: bool, manual_path: str) -> str:
    cfg = PROVIDERS.get(provider, PROVIDERS["manual"])
    if provider in ("manual", "onvif") or not cfg["main"]:
        return manual_path or ""
    template = cfg["sub"] if substream else cfg["main"]
    return template.replace("{ch}", str(channel or "1"))


def build_rtsp_url(
    provider: str,
    host: str,
    port: Optional[int],
    channel: str,
    username: str = "",
    password: str = "",
    manual_path: str = "",
    substream: bool = False,
) -> str:
    """Construye la URL RTSP completa (con credenciales si las hay)."""
    cfg = PROVIDERS.get(provider, PROVIDERS["manual"])
    p = port or cfg["default_port"] or 554
    path = _path_for(provider, channel, substream, manual_path)
    if path and not path.startswith("/"):
        path = "/" + path
    auth = ""
    if username:
        auth = f"{quote(username, safe='')}:{quote(password, safe='')}@"
    return f"rtsp://{auth}{host}:{p}{path}"
