"""
Examenes Medicos - Modelos Pydantic para validacion de datos.
"""
from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Examen
# ---------------------------------------------------------------------------

class ExamCreate(BaseModel):
    paciente_id: str
    categoria_codigo: str
    tipo_examen_codigo: str
    nombre_examen: Optional[str] = None
    fecha_solicitud: Optional[str] = None
    fecha_realizacion: Optional[str] = None
    fecha_resultado: Optional[str] = None
    profesional_solicitante: Optional[str] = None
    institucion_realizacion: Optional[str] = None
    observaciones_medico: Optional[str] = None
    cita_origen_id: Optional[str] = None


class ExamUpdate(BaseModel):
    categoria_codigo: Optional[str] = None
    tipo_examen_codigo: Optional[str] = None
    nombre_examen: Optional[str] = None
    fecha_solicitud: Optional[str] = None
    fecha_realizacion: Optional[str] = None
    fecha_resultado: Optional[str] = None
    profesional_solicitante: Optional[str] = None
    institucion_realizacion: Optional[str] = None
    observaciones_medico: Optional[str] = None
    cita_origen_id: Optional[str] = None


class EstadoPatch(BaseModel):
    estado: str = Field(..., description="solicitado|programado|en_proceso|completado|cancelado")
    motivo: Optional[str] = None


# ---------------------------------------------------------------------------
# Resultados
# ---------------------------------------------------------------------------

class ExamResultCreate(BaseModel):
    parametro_codigo: str
    parametro_nombre: Optional[str] = None
    valor: Optional[float] = None
    valor_texto: Optional[str] = None
    unidad: Optional[str] = None
    rango_min: Optional[float] = None
    rango_max: Optional[float] = None


class ExamResultUpdate(BaseModel):
    parametro_codigo: Optional[str] = None
    parametro_nombre: Optional[str] = None
    valor: Optional[float] = None
    valor_texto: Optional[str] = None
    unidad: Optional[str] = None
    rango_min: Optional[float] = None
    rango_max: Optional[float] = None


# ---------------------------------------------------------------------------
# Archivos
# ---------------------------------------------------------------------------

class ExamFileUpload(BaseModel):
    """Metadata para archivo subido (los bytes vienen por UploadFile)."""
    descripcion: Optional[str] = None
    tipo_archivo: Optional[str] = None


# ---------------------------------------------------------------------------
# Respuestas
# ---------------------------------------------------------------------------

class ExamResultResponse(BaseModel):
    id: str
    parametro_codigo: str
    parametro_nombre: Optional[str] = None
    valor: Optional[float] = None
    valor_texto: Optional[str] = None
    unidad: Optional[str] = None
    rango_min: Optional[float] = None
    rango_max: Optional[float] = None
    estado_valor: Optional[str] = None
    color_estado: Optional[str] = None
    valor_previo: Optional[float] = None
    tendencia: Optional[str] = None
    validado: bool = False
    validado_por: Optional[str] = None
    validado_en: Optional[str] = None
    creado_en: Optional[str] = None


class ExamAlertResponse(BaseModel):
    id: str
    examen_id: str
    parametro_codigo: str
    parametro_nombre: Optional[str] = None
    tipo_alerta: str
    severidad: str
    mensaje: str
    valor: Optional[float] = None
    rango_min: Optional[float] = None
    rango_max: Optional[float] = None
    valor_critico: Optional[float] = None
    resuelta: bool = False
    creado_en: Optional[str] = None


class ExamFileResponse(BaseModel):
    id: str
    examen_id: str
    nombre_archivo: str
    content_type: Optional[str] = None
    tamano_bytes: Optional[int] = None
    descripcion: Optional[str] = None
    texto_extraido: Optional[str] = None
    creado_en: Optional[str] = None


class ExamResponse(BaseModel):
    id: str
    paciente_id: str
    categoria_codigo: str
    tipo_examen_codigo: str
    nombre_examen: Optional[str] = None
    estado: str = "solicitado"
    fecha_solicitud: Optional[str] = None
    fecha_realizacion: Optional[str] = None
    fecha_resultado: Optional[str] = None
    profesional_solicitante: Optional[str] = None
    institucion_realizacion: Optional[str] = None
    observaciones_medico: Optional[str] = None
    cita_origen_id: Optional[str] = None
    resultados: List[ExamResultResponse] = []
    archivos: List[ExamFileResponse] = []
    alertas: List[ExamAlertResponse] = []
    creado_por: Optional[str] = None
    creado_en: Optional[str] = None
    actualizado_en: Optional[str] = None


class ExamListItem(BaseModel):
    id: str
    paciente_id: str
    categoria_codigo: str
    tipo_examen_codigo: str
    nombre_examen: Optional[str] = None
    estado: str = "solicitado"
    fecha_solicitud: Optional[str] = None
    fecha_realizacion: Optional[str] = None
    fecha_resultado: Optional[str] = None
    profesional_solicitante: Optional[str] = None
    total_resultados: int = 0
    total_alertas: int = 0
    creado_en: Optional[str] = None
