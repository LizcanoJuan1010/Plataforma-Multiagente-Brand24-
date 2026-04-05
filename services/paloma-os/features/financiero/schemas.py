"""
Modulo Financiero - Pydantic schemas para validacion de request/response.
"""
from typing import Optional
from pydantic import BaseModel, Field

from .enums import TipoMovimiento, MetodoPago, EstadoRegistro, TipoRecurrencia


class RegistroCreate(BaseModel):
    tipo: TipoMovimiento
    categoria: str = Field(..., min_length=1, max_length=60)
    descripcion: str = Field(..., min_length=1, max_length=500)
    monto: float = Field(..., gt=0)
    metodo_pago: MetodoPago
    fecha: str = Field(..., min_length=10, max_length=10, description="YYYY-MM-DD")
    recurrencia: TipoRecurrencia = TipoRecurrencia.UNICO
    plataforma_servicio: Optional[str] = Field(None, max_length=200, description="Ej: OpenAI, AWS, Vercel, Anthropic")
    referencia: Optional[str] = Field(None, max_length=100)
    proveedor_beneficiario: Optional[str] = Field(None, max_length=200)
    notas: Optional[str] = Field(None, max_length=1000)


class RegistroUpdate(BaseModel):
    tipo: Optional[TipoMovimiento] = None
    categoria: Optional[str] = Field(None, max_length=60)
    descripcion: Optional[str] = Field(None, max_length=500)
    monto: Optional[float] = Field(None, gt=0)
    metodo_pago: Optional[MetodoPago] = None
    fecha: Optional[str] = Field(None, max_length=10)
    recurrencia: Optional[TipoRecurrencia] = None
    plataforma_servicio: Optional[str] = Field(None, max_length=200)
    referencia: Optional[str] = Field(None, max_length=100)
    proveedor_beneficiario: Optional[str] = Field(None, max_length=200)
    notas: Optional[str] = Field(None, max_length=1000)


class EstadoPatch(BaseModel):
    estado: EstadoRegistro


# ================================================================
#  Plan de Compras / Adquisiciones
# ================================================================

class SolicitudCompraCreate(BaseModel):
    titulo: str = Field(..., min_length=1, max_length=200)
    descripcion: str = Field(..., min_length=1, max_length=1000)
    categoria: str = Field(..., min_length=1, max_length=60)
    monto_estimado: float = Field(..., gt=0)
    prioridad: str = Field("media", pattern=r"^(baja|media|alta|urgente)$")
    justificacion: str = Field(..., min_length=1, max_length=1000)
    proveedor_sugerido: Optional[str] = Field(None, max_length=200)
    url_referencia: Optional[str] = Field(None, max_length=500)
    fecha_necesidad: Optional[str] = Field(None, max_length=10)


class SolicitudCompraUpdate(BaseModel):
    titulo: Optional[str] = Field(None, max_length=200)
    descripcion: Optional[str] = Field(None, max_length=1000)
    categoria: Optional[str] = Field(None, max_length=60)
    monto_estimado: Optional[float] = Field(None, gt=0)
    prioridad: Optional[str] = Field(None, pattern=r"^(baja|media|alta|urgente)$")
    justificacion: Optional[str] = Field(None, max_length=1000)
    proveedor_sugerido: Optional[str] = Field(None, max_length=200)
    url_referencia: Optional[str] = Field(None, max_length=500)
    fecha_necesidad: Optional[str] = Field(None, max_length=10)


class SolicitudEstadoPatch(BaseModel):
    estado: str = Field(..., pattern=r"^(borrador|pendiente|aprobado|rechazado|comprado|cancelado)$")
    notas_aprobacion: Optional[str] = Field(None, max_length=500)
