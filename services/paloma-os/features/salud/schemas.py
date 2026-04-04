"""
Salud 360 - Modelos Pydantic para validacion de datos del modulo de salud.
"""
from datetime import datetime, date
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, field_validator, model_validator

from .enums import (
    TipoDocumento, Sexo, Genero, Regimen, EstadoAfiliacion,
    EstadoPaciente, SeveridadAlergia, EstadoMedicamento,
    ViaAdministracion, TipoContacto, TipoAntecedente,
    TipoAdjunto, TipoConsentimiento, OrigenDato, Zona,
    EstadoCondicion, GrupoSanguineo, FactorRH,
)


# ---------------------------------------------------------------------------
# Inline models (lenient, for nested data in patient create wizard)
# ---------------------------------------------------------------------------

class AseguramientoInline(BaseModel):
    eps_codigo: str
    regimen: Optional[str] = "contributivo"
    ips_primaria: Optional[str] = None
    estado_afiliacion: Optional[str] = "activa"
    observaciones: Optional[str] = None


class AlergiaInline(BaseModel):
    tipo: Optional[str] = "medicamento"
    sustancia: str
    reaccion: Optional[str] = None
    severidad: Optional[str] = "leve"


class CondicionInline(BaseModel):
    nombre: str
    codigo_cie10: Optional[str] = None
    estado: Optional[str] = "activa"


class MedicamentoInline(BaseModel):
    nombre: str
    dosis: Optional[str] = None
    via_administracion: Optional[str] = "oral"
    frecuencia: Optional[str] = None
    fecha_inicio: Optional[str] = None
    fecha_fin: Optional[str] = None
    estado: Optional[str] = "activo"


class ContactoInline(BaseModel):
    nombre: Optional[str] = None
    nombre_completo: Optional[str] = None
    tipo: Optional[str] = None
    parentesco: Optional[str] = None
    celular: Optional[str] = None
    correo: Optional[str] = None
    es_acudiente_legal: Optional[bool] = False
    es_acudiente: Optional[bool] = None

    @model_validator(mode="before")
    @classmethod
    def map_fields(cls, data):
        """Frontend sends nombre_completo/es_acudiente, backend uses nombre/es_acudiente_legal."""
        if isinstance(data, dict):
            if not data.get("nombre") and data.get("nombre_completo"):
                data["nombre"] = data["nombre_completo"]
            if data.get("es_acudiente") is not None and data.get("es_acudiente_legal") is None:
                data["es_acudiente_legal"] = data["es_acudiente"]
        return data


class ConsentimientoInline(BaseModel):
    tipo_consentimiento: Optional[str] = None
    tipo: Optional[str] = None
    aceptado: bool = True
    fecha_aceptacion: Optional[str] = None
    medio_aceptacion: Optional[str] = "digital"

    @model_validator(mode="before")
    @classmethod
    def map_tipo_field(cls, data):
        """Frontend sends 'tipo', backend expects 'tipo_consentimiento'."""
        if isinstance(data, dict):
            if not data.get("tipo_consentimiento") and data.get("tipo"):
                data["tipo_consentimiento"] = data["tipo"]
        return data


# ---------------------------------------------------------------------------
# Paciente
# ---------------------------------------------------------------------------

class PacienteCreate(BaseModel):
    """Datos minimos para crear un paciente (Paso 1)."""
    tipo_documento: TipoDocumento = Field(..., description="Tipo de documento de identidad")
    numero_documento: str = Field(..., min_length=3, max_length=20, description="Numero de documento")
    primer_nombre: str = Field(..., min_length=1, max_length=60, description="Primer nombre")
    segundo_nombre: Optional[str] = Field(None, max_length=60, description="Segundo nombre")
    primer_apellido: str = Field(..., min_length=1, max_length=60, description="Primer apellido")
    segundo_apellido: Optional[str] = Field(None, max_length=60, description="Segundo apellido")
    fecha_nacimiento: date = Field(..., description="Fecha de nacimiento (YYYY-MM-DD)")
    sexo_biologico: Sexo = Field(..., description="Sexo biologico")

    # Campos opcionales que se pueden llenar en el paso 1 o despues
    genero: Optional[Genero] = None
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    rh: Optional[FactorRH] = None
    celular_principal: Optional[str] = Field(None, max_length=15, description="Numero de celular principal")
    celular_secundario: Optional[str] = Field(None, max_length=15, description="Numero de celular secundario")
    correo: Optional[str] = Field(None, max_length=120, description="Correo electronico")
    direccion: Optional[str] = Field(None, max_length=200, description="Direccion de residencia")
    departamento: Optional[str] = Field(None, max_length=60)
    municipio: Optional[str] = Field(None, max_length=60)
    zona: Optional[Zona] = None
    etnia: Optional[str] = Field(None, max_length=60)
    discapacidad: Optional[str] = Field(None, max_length=200)
    peso_kg: Optional[float] = Field(None, ge=0.1, le=500, description="Peso en kg")
    estatura_cm: Optional[float] = Field(None, ge=20, le=300, description="Estatura en cm")
    ocupacion: Optional[str] = Field(None, max_length=100)
    estado_civil: Optional[str] = Field(None, max_length=30)
    notas: Optional[str] = Field(None, max_length=2000)

    # Inline sub-entities (from patient wizard)
    aseguramiento: Optional[AseguramientoInline] = None
    alergias: Optional[List[AlergiaInline]] = None
    condiciones: Optional[List[CondicionInline]] = None
    medicamentos: Optional[List[MedicamentoInline]] = None
    contactos: Optional[List[ContactoInline]] = None
    consentimientos: Optional[List[ConsentimientoInline]] = None
    origen_dato: Optional[str] = None

    @field_validator("numero_documento")
    @classmethod
    def strip_numero(cls, v: str) -> str:
        return v.strip()

    @field_validator("primer_nombre", "primer_apellido")
    @classmethod
    def capitalize_name(cls, v: str) -> str:
        return v.strip().title()


class PacienteUpdate(BaseModel):
    """Todos los campos opcionales para actualizar un paciente."""
    primer_nombre: Optional[str] = Field(None, min_length=1, max_length=60)
    segundo_nombre: Optional[str] = Field(None, max_length=60)
    primer_apellido: Optional[str] = Field(None, min_length=1, max_length=60)
    segundo_apellido: Optional[str] = Field(None, max_length=60)
    fecha_nacimiento: Optional[date] = None
    sexo_biologico: Optional[Sexo] = None
    genero: Optional[Genero] = None
    grupo_sanguineo: Optional[GrupoSanguineo] = None
    rh: Optional[FactorRH] = None
    celular_principal: Optional[str] = Field(None, max_length=15)
    celular_secundario: Optional[str] = Field(None, max_length=15)
    correo: Optional[str] = Field(None, max_length=120)
    direccion: Optional[str] = Field(None, max_length=200)
    departamento: Optional[str] = Field(None, max_length=60)
    municipio: Optional[str] = Field(None, max_length=60)
    zona: Optional[Zona] = None
    etnia: Optional[str] = Field(None, max_length=60)
    discapacidad: Optional[str] = Field(None, max_length=200)
    peso_kg: Optional[float] = Field(None, ge=0.1, le=500)
    estatura_cm: Optional[float] = Field(None, ge=20, le=300)
    ocupacion: Optional[str] = Field(None, max_length=100)
    estado_civil: Optional[str] = Field(None, max_length=30)
    notas: Optional[str] = Field(None, max_length=2000)
    foto_url: Optional[str] = Field(None, description="Foto del paciente en base64 o URL")


class PacienteResponse(BaseModel):
    """Respuesta completa de un paciente con campos computados."""
    id: str
    tipo_documento: str
    numero_documento: str
    primer_nombre: str
    segundo_nombre: Optional[str] = None
    primer_apellido: str
    segundo_apellido: Optional[str] = None
    nombre_completo: str
    fecha_nacimiento: str
    sexo_biologico: str
    genero: Optional[str] = None
    grupo_sanguineo: Optional[str] = None
    rh: Optional[str] = None
    edad: Optional[int] = None
    celular_principal: Optional[str] = None
    celular_secundario: Optional[str] = None
    correo: Optional[str] = None
    direccion: Optional[str] = None
    departamento: Optional[str] = None
    municipio: Optional[str] = None
    zona: Optional[str] = None
    etnia: Optional[str] = None
    discapacidad: Optional[str] = None
    peso_kg: Optional[float] = None
    estatura_cm: Optional[float] = None
    imc: Optional[float] = None
    ocupacion: Optional[str] = None
    estado_civil: Optional[str] = None
    notas: Optional[str] = None
    estado: str
    completitud: Dict[str, bool] = {}
    alertas: List[Dict[str, Any]] = []
    creado_en: str
    actualizado_en: str
    creado_por: Optional[str] = None


class PacienteListItem(BaseModel):
    """Version resumida para listados."""
    id: str
    tipo_documento: str
    numero_documento: str
    nombre_completo: str
    edad: Optional[int] = None
    sexo_biologico: str
    celular_principal: Optional[str] = None
    grupo_sanguineo: Optional[str] = None
    rh: Optional[str] = None
    eps: Optional[str] = None
    estado: str
    creado_en: str


class PacienteListResponse(BaseModel):
    """Respuesta paginada de listado de pacientes."""
    items: List[PacienteListItem]
    total: int
    page: int
    limit: int
    pages: int


class DuplicadoResponse(BaseModel):
    """Posible duplicado encontrado."""
    id: str
    tipo_documento: str
    numero_documento: str
    nombre_completo: str
    fecha_nacimiento: str
    coincidencia: str = Field(..., description="Razon de la posible duplicidad")


# ---------------------------------------------------------------------------
# Contactos
# ---------------------------------------------------------------------------

class ContactoCreate(BaseModel):
    """Contacto de emergencia o acudiente."""
    nombre_completo: str = Field(..., min_length=2, max_length=120)
    tipo: TipoContacto = Field(..., description="Tipo de contacto")
    parentesco: Optional[str] = Field(None, max_length=60)
    celular: str = Field(..., min_length=7, max_length=15)
    correo: Optional[str] = Field(None, max_length=120)
    direccion: Optional[str] = Field(None, max_length=200)
    es_acudiente_legal: bool = Field(False, description="Es acudiente legal (requerido para menores)")
    notas: Optional[str] = Field(None, max_length=500)


class ContactoUpdate(BaseModel):
    nombre_completo: Optional[str] = Field(None, min_length=2, max_length=120)
    tipo: Optional[TipoContacto] = None
    parentesco: Optional[str] = Field(None, max_length=60)
    celular: Optional[str] = Field(None, min_length=7, max_length=15)
    correo: Optional[str] = Field(None, max_length=120)
    direccion: Optional[str] = Field(None, max_length=200)
    es_acudiente_legal: Optional[bool] = None
    notas: Optional[str] = Field(None, max_length=500)


# ---------------------------------------------------------------------------
# Aseguramiento
# ---------------------------------------------------------------------------

class AseguramientoCreate(BaseModel):
    """Datos de afiliacion a EPS."""
    eps_codigo: str = Field(..., max_length=20)
    eps_nombre: str = Field(..., max_length=120)
    regimen: Regimen
    ips_primaria: Optional[str] = Field(None, max_length=200, description="IPS de atencion primaria")
    estado_afiliacion: EstadoAfiliacion = Field(EstadoAfiliacion.ACTIVA)
    numero_afiliacion: Optional[str] = Field(None, max_length=30)
    fecha_afiliacion: Optional[date] = None
    nivel_sisben: Optional[str] = Field(None, max_length=10)
    notas: Optional[str] = Field(None, max_length=500)


# ---------------------------------------------------------------------------
# Alergias
# ---------------------------------------------------------------------------

class AlergiaCreate(BaseModel):
    sustancia: str = Field(..., min_length=1, max_length=200, description="Sustancia o agente")
    reaccion: Optional[str] = Field(None, max_length=300, description="Descripcion de la reaccion")
    severidad: SeveridadAlergia = Field(SeveridadAlergia.LEVE)
    confirmada: bool = Field(False, description="Si ha sido confirmada por profesional de salud")
    origen_dato: OrigenDato = Field(OrigenDato.MANUAL)
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1, description="0.0 a 1.0")


class AlergiaUpdate(BaseModel):
    sustancia: Optional[str] = Field(None, min_length=1, max_length=200)
    reaccion: Optional[str] = Field(None, max_length=300)
    severidad: Optional[SeveridadAlergia] = None
    confirmada: Optional[bool] = None
    origen_dato: Optional[OrigenDato] = None
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1)


# ---------------------------------------------------------------------------
# Condiciones
# ---------------------------------------------------------------------------

class CondicionCreate(BaseModel):
    nombre_condicion: str = Field(..., min_length=1, max_length=200)
    codigo_cie10: Optional[str] = Field(None, max_length=10, description="Codigo CIE-10")
    fecha_diagnostico: Optional[date] = None
    estado: EstadoCondicion = Field(EstadoCondicion.ACTIVA)
    origen_dato: OrigenDato = Field(OrigenDato.MANUAL)
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1)
    notas: Optional[str] = Field(None, max_length=500)


class CondicionUpdate(BaseModel):
    nombre_condicion: Optional[str] = Field(None, min_length=1, max_length=200)
    codigo_cie10: Optional[str] = Field(None, max_length=10)
    fecha_diagnostico: Optional[date] = None
    estado: Optional[EstadoCondicion] = None
    origen_dato: Optional[OrigenDato] = None
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1)
    notas: Optional[str] = Field(None, max_length=500)


# ---------------------------------------------------------------------------
# Medicamentos
# ---------------------------------------------------------------------------

class MedicamentoCreate(BaseModel):
    nombre_medicamento: str = Field(..., min_length=1, max_length=200)
    principio_activo: Optional[str] = Field(None, max_length=200)
    dosis: Optional[str] = Field(None, max_length=100, description="Ej: 500mg")
    frecuencia: Optional[str] = Field(None, max_length=100, description="Ej: cada 8 horas")
    via_administracion: Optional[ViaAdministracion] = None
    fecha_inicio: Optional[date] = None
    fecha_fin: Optional[date] = None
    estado: EstadoMedicamento = Field(EstadoMedicamento.ACTIVO)
    origen_dato: OrigenDato = Field(OrigenDato.MANUAL)
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1)
    notas: Optional[str] = Field(None, max_length=500)


class MedicamentoUpdate(BaseModel):
    nombre_medicamento: Optional[str] = Field(None, min_length=1, max_length=200)
    principio_activo: Optional[str] = Field(None, max_length=200)
    dosis: Optional[str] = Field(None, max_length=100)
    frecuencia: Optional[str] = Field(None, max_length=100)
    via_administracion: Optional[ViaAdministracion] = None
    fecha_inicio: Optional[date] = None
    fecha_fin: Optional[date] = None
    estado: Optional[EstadoMedicamento] = None
    origen_dato: Optional[OrigenDato] = None
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1)
    notas: Optional[str] = Field(None, max_length=500)


# ---------------------------------------------------------------------------
# Antecedentes
# ---------------------------------------------------------------------------

class AntecedenteCreate(BaseModel):
    tipo: TipoAntecedente
    descripcion: str = Field(..., min_length=1, max_length=500)
    fecha: Optional[date] = None
    institucion: Optional[str] = Field(None, max_length=200)
    observaciones: Optional[str] = Field(None, max_length=500)
    origen_dato: OrigenDato = Field(OrigenDato.MANUAL)
    nivel_confianza: Optional[float] = Field(None, ge=0, le=1)


# ---------------------------------------------------------------------------
# Consentimientos
# ---------------------------------------------------------------------------

class ConsentimientoCreate(BaseModel):
    tipo_consentimiento: TipoConsentimiento
    aceptado: bool = Field(..., description="Si se acepta el consentimiento")
    medio_aceptacion: str = Field(..., max_length=60, description="Ej: firma_digital, verbal, papel")
    responsable_firma: Optional[str] = Field(None, max_length=120, description="Quien firma si es menor o incapaz")
    version_consentimiento: Optional[str] = Field(None, max_length=20, description="Version del documento de consentimiento")


# ---------------------------------------------------------------------------
# Adjuntos
# ---------------------------------------------------------------------------

class AdjuntoCreate(BaseModel):
    tipo_adjunto: TipoAdjunto
    nombre_archivo: str = Field(..., min_length=1, max_length=255)
    descripcion: Optional[str] = Field(None, max_length=300)
    mime_type: str = Field(..., max_length=100)
    tamano_bytes: int = Field(..., ge=0)
    url_almacenamiento: str = Field(..., max_length=500)


# ---------------------------------------------------------------------------
# Auditoria y Timeline
# ---------------------------------------------------------------------------

class AuditoriaEntry(BaseModel):
    """Entrada de auditoria (solo lectura)."""
    id: str
    paciente_id: str
    accion: str
    entidad: str
    entidad_id: Optional[str] = None
    campo: Optional[str] = None
    valor_anterior: Optional[Any] = None
    valor_nuevo: Optional[Any] = None
    descripcion: Optional[str] = None
    realizado_por: str
    fecha: str


class TimelineEntry(BaseModel):
    """Entrada de linea de tiempo del paciente."""
    id: str
    paciente_id: str
    tipo: str
    titulo: str
    descripcion: Optional[str] = None
    fecha: str
    entidad: Optional[str] = None
    entidad_id: Optional[str] = None
    icono: Optional[str] = None


# ---------------------------------------------------------------------------
# Estado PATCH
# ---------------------------------------------------------------------------

class EstadoPatch(BaseModel):
    estado: EstadoPaciente
