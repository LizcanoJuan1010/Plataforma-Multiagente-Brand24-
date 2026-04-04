"""
Tickets de Soporte - Schemas Pydantic.
"""
from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class TicketSeverity(str, Enum):
    BAJA = "baja"
    MEDIA = "media"
    ALTA = "alta"
    CRITICA = "critica"


class TicketUrgency(str, Enum):
    BAJA = "baja"
    MEDIA = "media"
    ALTA = "alta"


class TicketStatus(str, Enum):
    ABIERTO = "abierto"
    EN_REVISION = "en_revision"
    EN_PROCESO = "en_proceso"
    RESUELTO = "resuelto"
    CERRADO = "cerrado"


class EnvironmentInfo(BaseModel):
    browser: str = ""
    screen_size: str = ""
    os: str = ""
    user_agent: str = ""


class TicketComment(BaseModel):
    id: str
    author: str
    content: str
    created_at: datetime


class StatusChange(BaseModel):
    from_status: str
    to_status: str
    changed_by: str
    changed_at: datetime


class TicketCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5)
    severity: TicketSeverity = TicketSeverity.MEDIA
    urgency: TicketUrgency = TicketUrgency.MEDIA
    current_route: str = ""
    screenshot_base64: str = ""
    extra_image_base64: str = ""
    environment: Optional[EnvironmentInfo] = None


class TicketCommentCreate(BaseModel):
    content: str = Field(..., min_length=1)


class TicketStatusUpdate(BaseModel):
    status: TicketStatus
