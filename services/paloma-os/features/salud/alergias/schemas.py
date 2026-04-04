"""
Alergias - Modelos Pydantic para validacion de datos del subsistema de alergias.
"""
from datetime import datetime, date
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Patient Allergy CRUD
# ---------------------------------------------------------------------------

class ReaccionRegistrada(BaseModel):
    """Reaccion observada en el paciente."""
    tipo_reaccion: str = Field(..., description="Codigo del tipo de reaccion (e.g. urticaria, anafilaxia)")
    descripcion: Optional[str] = None
    fecha_ocurrencia: Optional[str] = None
    requirio_hospitalizacion: bool = False


class PatientAllergyCreate(BaseModel):
    """Crear una alergia para un paciente."""
    sustancia_codigo: str = Field(..., description="Codigo de la sustancia (SUST-XXXX)")
    sustancia_nombre: str = Field(..., description="Nombre de la sustancia al momento del registro")
    tipo_alergia: str = Field(..., description="Tipo de alergia (medicamento, alimento, ambiental, etc.)")
    severidad: str = Field("leve", description="Severidad: leve, moderada, severa, anafilaxia")
    estado: str = Field("activa", description="Estado: activa, inactiva, resuelta, descartada")
    fecha_diagnostico: Optional[str] = None
    diagnosticado_por: Optional[str] = None
    fuente_informacion: str = Field("autoreporte", description="Fuente: autoreporte, clinica, laboratorio, historia_clinica")
    reacciones: List[ReaccionRegistrada] = Field(default_factory=list)
    notas_clinicas: Optional[str] = None
    verificada: bool = False
    requiere_epipen: bool = False
    registrado_por: str = Field("api_user")


class PatientAllergyUpdate(BaseModel):
    """Actualizar una alergia de un paciente."""
    severidad: Optional[str] = None
    estado: Optional[str] = None
    fecha_diagnostico: Optional[str] = None
    diagnosticado_por: Optional[str] = None
    fuente_informacion: Optional[str] = None
    reacciones: Optional[List[ReaccionRegistrada]] = None
    notas_clinicas: Optional[str] = None
    verificada: Optional[bool] = None
    requiere_epipen: Optional[bool] = None
    actualizado_por: str = Field("api_user")


class EstadoPatchBody(BaseModel):
    """Cambiar solo el estado de una alergia."""
    estado: str = Field(..., description="Nuevo estado: activa, inactiva, resuelta, descartada")
    motivo: Optional[str] = None
    actualizado_por: str = Field("api_user")


# ---------------------------------------------------------------------------
# Responses
# ---------------------------------------------------------------------------

class PatientAllergyResponse(BaseModel):
    """Respuesta completa de una alergia de paciente."""
    id: str
    paciente_id: str
    sustancia_codigo: str
    sustancia_nombre: str
    tipo_alergia: str
    severidad: str
    estado: str
    fecha_diagnostico: Optional[str] = None
    diagnosticado_por: Optional[str] = None
    fuente_informacion: str = "autoreporte"
    reacciones: List[Dict[str, Any]] = Field(default_factory=list)
    notas_clinicas: Optional[str] = None
    verificada: bool = False
    requiere_epipen: bool = False
    reactividad_cruzada: List[Dict[str, Any]] = Field(default_factory=list)
    registrado_por: Optional[str] = None
    actualizado_por: Optional[str] = None
    creado_en: Optional[str] = None
    actualizado_en: Optional[str] = None
    eliminado: bool = False

    class Config:
        from_attributes = True


class SubstanceSearchResult(BaseModel):
    """Resultado de busqueda de sustancia para autocompletado."""
    codigo: str
    nombre_principal: str
    nombre_cientifico: Optional[str] = None
    tipo_alergia: str
    grupo: str
    nivel_riesgo_base: str
    puede_causar_anafilaxia: bool = False
    match_tipo: str = Field("nombre", description="Tipo de match: nombre, alias, cientifico")
    match_texto: Optional[str] = Field(None, description="Texto que hizo match (util para aliases)")


class SubstanceResponse(BaseModel):
    """Detalle completo de una sustancia del catalogo."""
    id: Optional[str] = None
    codigo: str
    nombre_principal: str
    nombre_cientifico: Optional[str] = None
    tipo_alergia: str
    grupo: str
    subgrupo: Optional[str] = None
    codigo_atc: Optional[str] = None
    nivel_riesgo_base: str
    puede_causar_anafilaxia: bool = False
    reactividad_cruzada: List[Dict[str, Any]] = Field(default_factory=list)
    aliases: List[Dict[str, Any]] = Field(default_factory=list)
    componentes: List[Dict[str, Any]] = Field(default_factory=list)


class AliasResponse(BaseModel):
    """Alias de una sustancia."""
    sustancia_codigo: str
    alias: str
    idioma: str = "es"
    tipo_alias: str = "nombre_comun"
    region: Optional[str] = None


class ComponentResponse(BaseModel):
    """Componente/derivado de una sustancia."""
    sustancia_codigo: str
    nombre: str
    nombre_en: Optional[str] = None
    tipo_componente: str
    causa_reaccion: bool = True
    nivel_riesgo: str = "medio"
    palabras_clave_etiqueta: List[str] = Field(default_factory=list)


class AllergyAlertEvent(BaseModel):
    """Alerta de alergia activa para un paciente."""
    paciente_id: str
    sustancia_codigo: str
    sustancia_nombre: str
    tipo_alergia: str
    severidad: str
    requiere_epipen: bool = False
    puede_causar_anafilaxia: bool = False
    reactividad_cruzada: List[Dict[str, Any]] = Field(default_factory=list)
    nivel_alerta: str = Field("info", description="info, warning, critical")


class DetectionRequest(BaseModel):
    """Solicitud de deteccion de alergias."""
    paciente_id: str
    texto_entrada: Optional[str] = Field(None, description="Texto libre a analizar (nombre medicamento, ingrediente, etc.)")
    sustancia_codigos: List[str] = Field(default_factory=list, description="Codigos de sustancias a verificar")


class DetectionMatch(BaseModel):
    """Un match individual de deteccion."""
    sustancia_codigo: str
    sustancia_nombre: str
    tipo_match: str = Field(..., description="exacto, alias, componente, reactividad_cruzada")
    confianza: float = Field(..., ge=0, le=1, description="Nivel de confianza del match")
    detalle: Optional[str] = None
    alergia_paciente_id: Optional[str] = None
    severidad: Optional[str] = None


class DetectionResult(BaseModel):
    """Resultado del motor de deteccion."""
    paciente_id: str
    tiene_alertas: bool = False
    nivel_maximo: str = "ninguno"
    matches: List[DetectionMatch] = Field(default_factory=list)
    sustancias_seguras: List[str] = Field(default_factory=list, description="Codigos de sustancias sin alerta")
    timestamp: Optional[str] = None
