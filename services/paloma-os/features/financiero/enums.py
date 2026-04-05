"""
Modulo Financiero - Enums y constantes.
Categorias orientadas a plataforma/app de tecnologia e IA.
"""
from enum import Enum


class TipoMovimiento(str, Enum):
    INGRESO = "ingreso"
    GASTO = "gasto"
    PASIVO = "pasivo"


class CategoriaIngreso(str, Enum):
    SUSCRIPCION = "suscripcion"
    VENTA_SERVICIOS = "venta_servicios"
    CONSULTORIA = "consultoria"
    DONACION = "donacion"
    PATROCINIO = "patrocinio"
    REEMBOLSO = "reembolso"
    TRANSFERENCIA = "transferencia"
    OTRO_INGRESO = "otro_ingreso"


class CategoriaGasto(str, Enum):
    TOKEN_IA = "token_ia"
    SUSCRIPCION_SERVICIO = "suscripcion_servicio"
    HOSTING_SERVIDOR = "hosting_servidor"
    DOMINIO_SSL = "dominio_ssl"
    API_EXTERNA = "api_externa"
    CLOUD_STORAGE = "cloud_storage"
    NOMINA = "nomina"
    HONORARIOS = "honorarios"
    PUBLICIDAD = "publicidad"
    LICENCIA_SOFTWARE = "licencia_software"
    HARDWARE = "hardware"
    SERVICIOS_PUBLICOS = "servicios_publicos"
    ARRIENDO = "arriendo"
    TRANSPORTE = "transporte"
    ALIMENTACION = "alimentacion"
    EVENTOS = "eventos"
    IMPUESTOS = "impuestos"
    MANTENIMIENTO = "mantenimiento"
    OTRO_GASTO = "otro_gasto"


class CategoriaPasivo(str, Enum):
    PRESTAMO = "prestamo"
    CUENTA_POR_PAGAR = "cuenta_por_pagar"
    DEUDA_PROVEEDOR = "deuda_proveedor"
    OBLIGACION_FISCAL = "obligacion_fiscal"
    OTRO_PASIVO = "otro_pasivo"


class MetodoPago(str, Enum):
    EFECTIVO = "efectivo"
    TRANSFERENCIA = "transferencia"
    TARJETA_DEBITO = "tarjeta_debito"
    TARJETA_CREDITO = "tarjeta_credito"
    NEQUI = "nequi"
    DAVIPLATA = "daviplata"
    PSE = "pse"
    PAYPAL = "paypal"
    STRIPE = "stripe"
    CRIPTO = "cripto"
    CHEQUE = "cheque"
    OTRO = "otro"


class EstadoRegistro(str, Enum):
    PENDIENTE = "pendiente"
    APROBADO = "aprobado"
    RECHAZADO = "rechazado"
    ANULADO = "anulado"


class TipoRecurrencia(str, Enum):
    UNICO = "unico"
    MENSUAL = "mensual"
    ANUAL = "anual"
    TRIMESTRAL = "trimestral"
    SEMANAL = "semanal"


CATEGORIAS_MAP = {
    "ingreso": [
        {"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()}
        for e in CategoriaIngreso
    ],
    "gasto": [
        {"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()}
        for e in CategoriaGasto
    ],
    "pasivo": [
        {"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()}
        for e in CategoriaPasivo
    ],
}

CATALOGOS_FINANCIERO = {
    "tipos_movimiento": [
        {"codigo": e.value, "nombre": e.value.capitalize()}
        for e in TipoMovimiento
    ],
    "categorias_ingreso": CATEGORIAS_MAP["ingreso"],
    "categorias_gasto": CATEGORIAS_MAP["gasto"],
    "categorias_pasivo": CATEGORIAS_MAP["pasivo"],
    "metodos_pago": [
        {"codigo": e.value, "nombre": e.value.replace("_", " ").capitalize()}
        for e in MetodoPago
    ],
    "estados": [
        {"codigo": e.value, "nombre": e.value.capitalize()}
        for e in EstadoRegistro
    ],
    "tipos_recurrencia": [
        {"codigo": e.value, "nombre": e.value.capitalize()}
        for e in TipoRecurrencia
    ],
}
