"""
Camera Vision - Schemas Pydantic (requests/responses).
"""
from typing import Optional, List, Any
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Camaras
# ---------------------------------------------------------------------------

class AnalyticsConfig(BaseModel):
    """Que se analiza en esta camara."""
    detect: List[str] = Field(default_factory=lambda: ["person", "vehicle"])
    rules_enabled: bool = True
    lpr_enabled: bool = False        # placas (Fase 2)
    face_enabled: bool = False       # rostros (Fase 2, gate legal)


class CameraCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    location: Optional[str] = Field(default="", max_length=200)
    provider: str = Field(default="manual")        # hikvision|dahua|axis|onvif|manual
    host: str = Field(..., min_length=1, max_length=200)
    port: Optional[int] = Field(default=554, ge=1, le=65535)
    channel: str = Field(default="1", max_length=16)
    # Para provider=manual: ruta RTSP completa opcional (sin credenciales).
    stream_path: Optional[str] = Field(default="", max_length=300)
    substream_path: Optional[str] = Field(default="", max_length=300)
    username: Optional[str] = Field(default="", max_length=120)
    password: Optional[str] = Field(default="", max_length=200)
    analytics: AnalyticsConfig = Field(default_factory=AnalyticsConfig)


class CameraUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=200)
    provider: Optional[str] = None
    host: Optional[str] = None
    port: Optional[int] = Field(default=None, ge=1, le=65535)
    channel: Optional[str] = None
    stream_path: Optional[str] = None
    substream_path: Optional[str] = None
    username: Optional[str] = None
    password: Optional[str] = None
    analytics: Optional[AnalyticsConfig] = None


class ProbeRequest(BaseModel):
    """Datos minimos para 'probar conexion' (ONVIF discover + snapshot)."""
    provider: str = "manual"
    host: str
    port: Optional[int] = 554
    channel: str = "1"
    stream_path: Optional[str] = ""
    username: Optional[str] = ""
    password: Optional[str] = ""


# ---------------------------------------------------------------------------
# Zonas / reglas
# ---------------------------------------------------------------------------

class ZoneCreate(BaseModel):
    name: str = Field(..., max_length=120)
    type: str = Field(default="polygon")               # polygon | line
    points: List[List[float]] = Field(default_factory=list)  # normalizado 0..1
    rule: str = Field(default="intrusion")             # intrusion|linecross|dwell|count
    params: dict = Field(default_factory=dict)
    enabled: bool = True


# ---------------------------------------------------------------------------
# Eventos (entrada del cv-inference via /ingest)
# ---------------------------------------------------------------------------

class IngestDetection(BaseModel):
    label: str
    confidence: float = 0.0
    bbox: List[float] = Field(default_factory=list)    # [x,y,w,h] normalizado
    track_id: Optional[int] = None


class IngestEvent(BaseModel):
    camera_id: str
    kind: str = "detection"                            # detection | event
    type: Optional[str] = None                         # intrusion|linecross|...
    label: Optional[str] = None
    severity: str = "info"                             # info|warn|critical
    ts: Optional[str] = None
    track_id: Optional[int] = None
    snapshot_url: Optional[str] = None
    detections: List[IngestDetection] = Field(default_factory=list)
    meta: dict = Field(default_factory=dict)
    watchlist_hit: Optional[dict] = None


class IngestBatch(BaseModel):
    events: List[IngestEvent] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Watchlist (Fase 2)
# ---------------------------------------------------------------------------

class WatchlistItemCreate(BaseModel):
    kind: str = Field(default="plate")                 # plate | face
    label: str = Field(..., max_length=160)
    plate_text: Optional[str] = None
    face_image_url: Optional[str] = None
    legal_consent_ref: Optional[str] = None
    active: bool = True
