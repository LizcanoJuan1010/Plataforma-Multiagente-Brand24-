"""
Salud 360 - Enums, constantes y datos de catalogo para el modulo de salud.
"""
from enum import Enum


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class TipoDocumento(str, Enum):
    CC = "CC"
    TI = "TI"
    RC = "RC"
    CE = "CE"
    PA = "PA"
    PE = "PE"
    NIT = "NIT"
    AS_ = "AS"
    MS = "MS"


class Sexo(str, Enum):
    MASCULINO = "masculino"
    FEMENINO = "femenino"
    INDETERMINADO = "indeterminado"
    INTERSEXUAL = "intersexual"
    NO_ESPECIFICADO = "no_especificado"


class Genero(str, Enum):
    MASCULINO = "masculino"
    FEMENINO = "femenino"
    NO_BINARIO = "no_binario"
    OTRO = "otro"
    PREFIERE_NO_DECIR = "prefiere_no_decir"


class Regimen(str, Enum):
    CONTRIBUTIVO = "contributivo"
    SUBSIDIADO = "subsidiado"
    ESPECIAL = "especial"
    NO_AFILIADO = "no_afiliado"
    VINCULADO = "vinculado"


class EstadoAfiliacion(str, Enum):
    ACTIVA = "activa"
    SUSPENDIDA = "suspendida"
    INACTIVA = "inactiva"
    EN_MORA = "en_mora"


class EstadoPaciente(str, Enum):
    BORRADOR = "borrador"
    BASICO_COMPLETO = "basico_completo"
    PERFIL_COMPLETO = "perfil_completo"
    VERIFICADO = "verificado"
    INACTIVO = "inactivo"


class SeveridadAlergia(str, Enum):
    LEVE = "leve"
    MODERADA = "moderada"
    SEVERA = "severa"
    ANAFILAXIA = "anafilaxia"


class EstadoMedicamento(str, Enum):
    ACTIVO = "activo"
    SUSPENDIDO = "suspendido"
    FINALIZADO = "finalizado"


class ViaAdministracion(str, Enum):
    ORAL = "oral"
    INTRAVENOSA = "intravenosa"
    INTRAMUSCULAR = "intramuscular"
    SUBCUTANEA = "subcutanea"
    TOPICA = "topica"
    INHALATORIA = "inhalatoria"
    RECTAL = "rectal"
    SUBLINGUAL = "sublingual"
    OFTALMICA = "oftalmica"
    OTICA = "otica"
    NASAL = "nasal"
    OTRA = "otra"


class TipoContacto(str, Enum):
    ACUDIENTE = "acudiente"
    EMERGENCIA = "emergencia"
    FAMILIAR = "familiar"
    CUIDADOR = "cuidador"
    REPRESENTANTE_LEGAL = "representante_legal"


class TipoAntecedente(str, Enum):
    HOSPITALIZACION = "hospitalizacion"
    CIRUGIA = "cirugia"
    PROCEDIMIENTO = "procedimiento"
    VACUNA = "vacuna"
    FAMILIAR = "familiar"
    TOXICO = "toxico"
    GINECO_OBSTETRICO = "gineco_obstetrico"
    OTRO = "otro"


class TipoAdjunto(str, Enum):
    DOCUMENTO_IDENTIDAD = "documento_identidad"
    ORDEN_MEDICA = "orden_medica"
    RESULTADO_LABORATORIO = "resultado_laboratorio"
    IMAGEN_DIAGNOSTICA = "imagen_diagnostica"
    HISTORIA_CLINICA = "historia_clinica"
    FORMULA_MEDICA = "formula_medica"
    CONSENTIMIENTO = "consentimiento"
    OTRO = "otro"


class TipoConsentimiento(str, Enum):
    TRATAMIENTO_DATOS = "tratamiento_datos"
    TELEMEDICINA = "telemedicina"
    PROCEDIMIENTO = "procedimiento"
    COMPARTIR_DATOS = "compartir_datos"
    INVESTIGACION = "investigacion"


class OrigenDato(str, Enum):
    MANUAL = "manual"
    OCR = "ocr"
    IA = "ia"
    INTEGRACION = "integracion"
    AUTOREPORTE = "autoreporte"


class Zona(str, Enum):
    URBANA = "urbana"
    RURAL = "rural"


class EstadoCondicion(str, Enum):
    ACTIVA = "activa"
    RESUELTA = "resuelta"
    EN_SEGUIMIENTO = "en_seguimiento"
    CRONICA = "cronica"


class GrupoSanguineo(str, Enum):
    A = "A"
    B = "B"
    AB = "AB"
    O = "O"


class FactorRH(str, Enum):
    POSITIVO = "+"
    NEGATIVO = "-"


# ---------------------------------------------------------------------------
# Datos de catalogo para seeding
# ---------------------------------------------------------------------------

tipos_documento_data = [
    {"codigo": "CC", "nombre": "Cedula de Ciudadania", "pais": "CO"},
    {"codigo": "TI", "nombre": "Tarjeta de Identidad", "pais": "CO"},
    {"codigo": "RC", "nombre": "Registro Civil", "pais": "CO"},
    {"codigo": "CE", "nombre": "Cedula de Extranjeria", "pais": "CO"},
    {"codigo": "PA", "nombre": "Pasaporte", "pais": "INT"},
    {"codigo": "PE", "nombre": "Permiso Especial de Permanencia", "pais": "CO"},
    {"codigo": "NIT", "nombre": "NIT", "pais": "CO"},
    {"codigo": "AS", "nombre": "Adulto sin Identificacion", "pais": "CO"},
    {"codigo": "MS", "nombre": "Menor sin Identificacion", "pais": "CO"},
]

eps_data = [
    {"codigo": "EPS001", "nombre": "Nueva EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS002", "nombre": "Sura EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS003", "nombre": "Sanitas EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS005", "nombre": "Salud Total EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS008", "nombre": "Compensar EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS010", "nombre": "Coosalud EPS", "regimen": "subsidiado", "activa": True},
    {"codigo": "EPS016", "nombre": "Mutual Ser EPS", "regimen": "subsidiado", "activa": True},
    {"codigo": "EPS017", "nombre": "Aliansalud EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS018", "nombre": "Famisanar EPS", "regimen": "contributivo", "activa": True},
    {"codigo": "EPS023", "nombre": "Capital Salud EPS", "regimen": "subsidiado", "activa": True},
    {"codigo": "EPS037", "nombre": "SAVIA Salud EPS", "regimen": "subsidiado", "activa": True},
    {"codigo": "EPS044", "nombre": "Emssanar EPS", "regimen": "subsidiado", "activa": True},
]

departamentos_data = [
    {"codigo": "05", "nombre": "Antioquia"},
    {"codigo": "08", "nombre": "Atlantico"},
    {"codigo": "11", "nombre": "Bogota D.C."},
    {"codigo": "13", "nombre": "Bolivar"},
    {"codigo": "15", "nombre": "Boyaca"},
    {"codigo": "17", "nombre": "Caldas"},
    {"codigo": "18", "nombre": "Caqueta"},
    {"codigo": "19", "nombre": "Cauca"},
    {"codigo": "20", "nombre": "Cesar"},
    {"codigo": "23", "nombre": "Cordoba"},
    {"codigo": "25", "nombre": "Cundinamarca"},
    {"codigo": "27", "nombre": "Choco"},
    {"codigo": "41", "nombre": "Huila"},
    {"codigo": "44", "nombre": "La Guajira"},
    {"codigo": "47", "nombre": "Magdalena"},
    {"codigo": "50", "nombre": "Meta"},
    {"codigo": "52", "nombre": "Narino"},
    {"codigo": "54", "nombre": "Norte de Santander"},
    {"codigo": "63", "nombre": "Quindio"},
    {"codigo": "66", "nombre": "Risaralda"},
    {"codigo": "68", "nombre": "Santander"},
    {"codigo": "70", "nombre": "Sucre"},
    {"codigo": "73", "nombre": "Tolima"},
    {"codigo": "76", "nombre": "Valle del Cauca"},
]

parentescos_data = [
    {"codigo": "padre", "nombre": "Padre"},
    {"codigo": "madre", "nombre": "Madre"},
    {"codigo": "hijo", "nombre": "Hijo/a"},
    {"codigo": "hermano", "nombre": "Hermano/a"},
    {"codigo": "esposo", "nombre": "Esposo/a"},
    {"codigo": "companero", "nombre": "Companero/a permanente"},
    {"codigo": "abuelo", "nombre": "Abuelo/a"},
    {"codigo": "tio", "nombre": "Tio/a"},
    {"codigo": "sobrino", "nombre": "Sobrino/a"},
    {"codigo": "primo", "nombre": "Primo/a"},
    {"codigo": "otro", "nombre": "Otro"},
]

etnias_data = [
    {"codigo": "ninguna", "nombre": "Ninguna"},
    {"codigo": "indigena", "nombre": "Indigena"},
    {"codigo": "afrocolombiano", "nombre": "Afrocolombiano"},
    {"codigo": "raizal", "nombre": "Raizal"},
    {"codigo": "palenquero", "nombre": "Palenquero"},
    {"codigo": "rom", "nombre": "Rom / Gitano"},
]

# Map of catalog type to data
CATALOGOS = {
    "tipos_documento": tipos_documento_data,
    "eps": eps_data,
    "departamentos": departamentos_data,
    "parentescos": parentescos_data,
    "etnias": etnias_data,
    "sexos": [{"codigo": e.value, "nombre": e.value.capitalize()} for e in Sexo],
    "generos": [{"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()} for e in Genero],
    "regimenes": [{"codigo": e.value, "nombre": e.value.capitalize()} for e in Regimen],
    "severidades_alergia": [{"codigo": e.value, "nombre": e.value.capitalize()} for e in SeveridadAlergia],
    "vias_administracion": [{"codigo": e.value, "nombre": e.value.capitalize()} for e in ViaAdministracion],
    "tipos_contacto": [{"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()} for e in TipoContacto],
    "tipos_antecedente": [{"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()} for e in TipoAntecedente],
    "tipos_adjunto": [{"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()} for e in TipoAdjunto],
    "tipos_consentimiento": [{"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()} for e in TipoConsentimiento],
    "grupos_sanguineos": [{"codigo": e.value, "nombre": e.value} for e in GrupoSanguineo],
    "factores_rh": [{"codigo": e.value, "nombre": e.name.capitalize()} for e in FactorRH],
    "zonas": [{"codigo": e.value, "nombre": e.value.capitalize()} for e in Zona],
    "estados_paciente": [{"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()} for e in EstadoPaciente],
    "origenes_dato": [{"codigo": e.value, "nombre": e.value.capitalize()} for e in OrigenDato],
}
