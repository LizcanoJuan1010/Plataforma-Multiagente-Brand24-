"""
Cliente asíncrono para consultar datos de contratación pública colombiana
a través de la API Socrata de datos.gov.co (SECOP II).

Permite buscar contratos, consultar historial de contratistas,
y realizar consultas genéricas a cualquier dataset de datos.gov.co.
"""

import httpx
from datetime import datetime, timedelta, timezone
from logger import get_logger

logger = get_logger("secop_client")

from config import (
    DATOS_GOV_APP_TOKEN,
    SECOP2_CONTRACTS_DATASET,
    SECOP2_PROCESSES_DATASET,
    SECOP1_CONTRACTS_DATASET,
    PACO_DATASET,
    SIIF_DATASET,
    SPI_DATASET,
    CHIP_DATASET,
)

BASE_URL = "https://www.datos.gov.co/resource/{dataset_id}.json"


def _escape_soql(value: str) -> str:
    """Escapa valores para interpolacion segura en SoQL queries."""
    if not isinstance(value, str):
        return str(value)
    return value.replace("\\", "\\\\").replace("'", "''")


async def _query_socrata(dataset_id: str, params: dict) -> list[dict]:
    """
    Ejecuta una consulta HTTP contra la API Socrata de datos.gov.co.

    Args:
        dataset_id: Identificador del dataset en datos.gov.co (ej. 'jbjy-vk9h').
        params: Diccionario de parámetros SoQL ($where, $select, $order, $limit, $offset).

    Returns:
        Lista de registros como diccionarios. Lista vacía en caso de error.
    """
    url = BASE_URL.format(dataset_id=dataset_id)
    headers = {}
    if DATOS_GOV_APP_TOKEN:
        headers["X-App-Token"] = DATOS_GOV_APP_TOKEN

    # Limpiar parámetros vacíos
    clean_params = {k: v for k, v in params.items() if v is not None}

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(url, params=clean_params, headers=headers)
            response.raise_for_status()
            return response.json()
    except httpx.TimeoutException:
        logger.error(f"[SECOP] Timeout al consultar dataset {dataset_id}")
        return []
    except httpx.HTTPStatusError as e:
        logger.error(f"[SECOP] Error HTTP {e.response.status_code} al consultar dataset {dataset_id}: {e.response.text[:200]}", exc_info=True)
        return []
    except httpx.RequestError as e:
        logger.error(f"[SECOP] Error de conexion al consultar dataset {dataset_id}: {e}", exc_info=True)
        return []
    except Exception as e:
        logger.error(f"[SECOP] Error inesperado al consultar dataset {dataset_id}: {e}", exc_info=True)
        return []


async def search_contracts(
    entity: str = None,
    contractor_nit: str = None,
    keyword: str = None,
    min_value: float = None,
    max_value: float = None,
    date_from: str = None,
    date_to: str = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    """
    Busca contratos en SECOP II con filtros combinables.

    Args:
        entity: Nombre (parcial) de la entidad contratante.
        contractor_nit: NIT del proveedor adjudicado.
        keyword: Palabra clave en el objeto del contrato.
        min_value: Valor mínimo del contrato (COP).
        max_value: Valor máximo del contrato (COP).
        date_from: Fecha de firma desde (formato ISO, ej. '2026-01-01').
        date_to: Fecha de firma hasta (formato ISO, ej. '2026-12-31').
        limit: Máximo de resultados (por defecto 50).
        offset: Desplazamiento para paginación.

    Returns:
        Lista de contratos que coinciden con los filtros.
    """
    conditions = []

    if entity:
        conditions.append(f"upper(nombre_entidad) like upper('%{_escape_soql(entity)}%')")
    if contractor_nit:
        conditions.append(f"documento_proveedor = '{_escape_soql(contractor_nit)}'")
    if keyword:
        conditions.append(f"upper(objeto_del_contrato) like upper('%{_escape_soql(keyword)}%')")
    if min_value is not None:
        conditions.append(f"valor_del_contrato > {min_value}")
    if max_value is not None:
        conditions.append(f"valor_del_contrato < {max_value}")
    if date_from:
        conditions.append(f"fecha_de_firma >= '{_escape_soql(date_from)}'")
    if date_to:
        conditions.append(f"fecha_de_firma <= '{_escape_soql(date_to)}'")

    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$order": "fecha_de_firma DESC",
        "$limit": str(limit),
        "$offset": str(offset),
    }

    return await _query_socrata(SECOP2_CONTRACTS_DATASET, params)


async def get_contract_detail(process_id: str) -> dict | None:
    """
    Obtiene el detalle de un contrato específico por su identificador de proceso.

    Busca primero por id_del_portafolio y, si no encuentra resultados,
    busca por proceso_de_compra.

    Args:
        process_id: Identificador del portafolio o proceso de compra.

    Returns:
        Diccionario con los datos del contrato, o None si no se encuentra.
    """
    params = {
        "$where": f"id_del_portafolio = '{_escape_soql(process_id)}'",
        "$limit": "1",
    }
    results = await _query_socrata(SECOP2_CONTRACTS_DATASET, params)

    if not results:
        params["$where"] = f"proceso_de_compra = '{_escape_soql(process_id)}'"
        results = await _query_socrata(SECOP2_CONTRACTS_DATASET, params)

    return results[0] if results else None


async def get_contractor_history(nit: str, limit: int = 50) -> list[dict]:
    """
    Consulta el historial de contratos de un proveedor por su NIT.

    Args:
        nit: NIT del proveedor adjudicado.
        limit: Máximo de resultados (por defecto 50).

    Returns:
        Lista de contratos del proveedor, ordenados por fecha de firma descendente.
    """
    params = {
        "$where": f"documento_proveedor = '{_escape_soql(nit)}'",
        "$order": "fecha_de_firma DESC",
        "$limit": str(limit),
    }

    return await _query_socrata(SECOP2_CONTRACTS_DATASET, params)


async def get_recent_contracts(hours: int = 24, limit: int = 100) -> list[dict]:
    """
    Obtiene los contratos firmados en las últimas N horas.

    Args:
        hours: Ventana de tiempo hacia atrás en horas (por defecto 24).
        limit: Máximo de resultados (por defecto 100).

    Returns:
        Lista de contratos recientes, ordenados por fecha de firma descendente.
    """
    date_from = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%S")

    params = {
        "$where": f"fecha_de_firma >= '{_escape_soql(date_from)}'",
        "$order": "fecha_de_firma DESC",
        "$limit": str(limit),
    }

    return await _query_socrata(SECOP2_CONTRACTS_DATASET, params)


async def get_procurement_plans(entity: str = None, year: int = None) -> list[dict]:
    """
    Consulta los planes de adquisiciones / procesos de compra en SECOP II.

    Args:
        entity: Nombre (parcial) de la entidad contratante.
        year: Año de la vigencia del plan.

    Returns:
        Lista de procesos de contratación que coinciden con los filtros.
    """
    conditions = []

    if entity:
        conditions.append(f"upper(nombre_entidad) like upper('%{_escape_soql(entity)}%')")
    if year is not None:
        conditions.append(f"anno_cargue_secop = '{_escape_soql(str(year))}'")

    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$limit": "50",
    }

    return await _query_socrata(SECOP2_PROCESSES_DATASET, params)


async def search_datos_gov(
    dataset_id: str,
    where: str = None,
    select: str = None,
    order: str = None,
    limit: int = 50,
) -> list[dict]:
    """
    Consulta genérica a cualquier dataset de datos.gov.co por su identificador.

    Útil para consultar datasets de SIIF (presupuesto), SPI (proyectos de inversión),
    CHIP, SUIT, y cualquier otro recurso publicado en la plataforma.

    Args:
        dataset_id: Identificador del dataset (ej. 'jbjy-vk9h').
        where: Cláusula SoQL $where para filtrar registros.
        select: Cláusula SoQL $select para elegir columnas.
        order: Cláusula SoQL $order para ordenar resultados.
        limit: Máximo de resultados (por defecto 50).

    Returns:
        Lista de registros como diccionarios.
    """
    params = {
        "$where": where,
        "$select": select,
        "$order": order,
        "$limit": str(limit),
    }

    return await _query_socrata(dataset_id, params)


async def search_secop1_contracts(
    entity: str = None,
    contractor_nit: str = None,
    keyword: str = None,
    min_value: float = None,
    max_value: float = None,
    date_from: str = None,
    date_to: str = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    """
    Busca contratos en SECOP I con filtros combinables.

    SECOP I usa nombres de campo distintos a SECOP II.

    Args:
        entity: Nombre (parcial) de la entidad contratante.
        contractor_nit: Documento del proveedor.
        keyword: Palabra clave en la descripcion del proceso.
        min_value: Valor minimo del contrato (COP).
        max_value: Valor maximo del contrato (COP).
        date_from: Fecha de firma desde (formato ISO, ej. '2026-01-01').
        date_to: Fecha de firma hasta (formato ISO, ej. '2026-12-31').
        limit: Maximo de resultados (por defecto 50).
        offset: Desplazamiento para paginacion.

    Returns:
        Lista de contratos SECOP I que coinciden con los filtros.
    """
    conditions = []

    if entity:
        conditions.append(f"upper(nombre_de_la_entidad) like upper('%{_escape_soql(entity)}%')")
    if contractor_nit:
        conditions.append(f"documento_del_proveedor = '{_escape_soql(contractor_nit)}'")
    if keyword:
        conditions.append(f"upper(descripci_n_del_proceso) like upper('%{_escape_soql(keyword)}%')")
    if min_value is not None:
        conditions.append(f"cuant_a_contrato > {min_value}")
    if max_value is not None:
        conditions.append(f"cuant_a_contrato < {max_value}")
    if date_from:
        conditions.append(f"fecha_de_firma >= '{_escape_soql(date_from)}'")
    if date_to:
        conditions.append(f"fecha_de_firma <= '{_escape_soql(date_to)}'")


    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$order": "fecha_de_firma DESC",
        "$limit": str(limit),
        "$offset": str(offset),
    }

    return await _query_socrata(SECOP1_CONTRACTS_DATASET, params)


async def search_paco(
    entity: str = None,
    year: int = None,
    keyword: str = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    """
    Consulta el Plan Anual de Compras (PACO) en datos.gov.co.

    Permite verificar si las adquisiciones de una entidad estaban
    planeadas y presupuestadas.

    Args:
        entity: Nombre (parcial) de la entidad.
        year: Vigencia del plan anual de compras.
        keyword: Palabra clave en la descripcion de la adquisicion.
        limit: Maximo de resultados (por defecto 50).
        offset: Desplazamiento para paginacion.

    Returns:
        Lista de registros del Plan Anual de Compras.
    """
    conditions = []

    if entity:
        conditions.append(f"upper(nombre_entidad) like upper('%{_escape_soql(entity)}%')")
    if year is not None:
        conditions.append(f"vigencia = '{_escape_soql(str(year))}'")
    if keyword:
        conditions.append(f"upper(descripcion) like upper('%{_escape_soql(keyword)}%')")

    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$order": "vigencia DESC",
        "$limit": str(limit),
        "$offset": str(offset),
    }

    return await _query_socrata(PACO_DATASET, params)


# ---- SIIF Nacion (Ejecucion Presupuestal) ----

async def search_siif(
    entity: str = None,
    sector: str = None,
    year: int = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    """
    Consulta ejecucion presupuestal del SIIF Nacion en datos.gov.co.

    Args:
        entity: Nombre (parcial) de la entidad.
        sector: Sector presupuestal (ej. 'Educacion', 'Defensa').
        year: Vigencia fiscal.
        limit: Maximo de resultados.
        offset: Desplazamiento para paginacion.

    Returns:
        Lista de registros de ejecucion presupuestal.
    """
    conditions = []
    if entity:
        conditions.append(f"upper(entidad) like upper('%{_escape_soql(entity)}%')")
    if sector:
        conditions.append(f"upper(sector) like upper('%{_escape_soql(sector)}%')")
    if year is not None:
        conditions.append(f"vigencia = '{_escape_soql(str(year))}'")

    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$order": "vigencia DESC",
        "$limit": str(limit),
        "$offset": str(offset),
    }
    return await _query_socrata(SIIF_DATASET, params)


async def get_recent_siif(hours: int = 96, limit: int = 100) -> list[dict]:
    """Obtiene registros SIIF recientes (por fecha de actualizacion)."""
    date_from = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%S")
    params = {
        "$where": f":updated_at >= '{_escape_soql(date_from)}'",
        "$order": ":updated_at DESC",
        "$limit": str(limit),
    }
    return await _query_socrata(SIIF_DATASET, params)


# ---- SPI (Proyectos de Inversion SGR) ----

async def search_spi(
    entity: str = None,
    department: str = None,
    status: str = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    """
    Consulta proyectos de inversion publica (SGR) en datos.gov.co.

    Args:
        entity: Nombre (parcial) de la entidad ejecutora.
        department: Departamento.
        status: Estado del proyecto.
        limit: Maximo de resultados.
        offset: Desplazamiento para paginacion.

    Returns:
        Lista de proyectos de inversion.
    """
    conditions = []
    if entity:
        conditions.append(f"upper(entidad_ejecutora) like upper('%{_escape_soql(entity)}%')")
    if department:
        conditions.append(f"upper(departamento) like upper('%{_escape_soql(department)}%')")
    if status:
        conditions.append(f"upper(estado) like upper('%{_escape_soql(status)}%')")

    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$order": "valor_total_proyecto DESC",
        "$limit": str(limit),
        "$offset": str(offset),
    }
    return await _query_socrata(SPI_DATASET, params)


async def get_recent_spi(hours: int = 96, limit: int = 100) -> list[dict]:
    """Obtiene proyectos SPI actualizados recientemente."""
    date_from = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%S")
    params = {
        "$where": f":updated_at >= '{_escape_soql(date_from)}'",
        "$order": ":updated_at DESC",
        "$limit": str(limit),
    }
    return await _query_socrata(SPI_DATASET, params)


# ---- CHIP (Entidades Contables Territoriales) ----

async def search_chip(
    entity: str = None,
    department: str = None,
    year: int = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict]:
    """
    Consulta entidades registradas en el CHIP (Contaduria General).

    Args:
        entity: Nombre (parcial) de la entidad o razon social.
        department: Departamento.
        year: Ano de reporte.
        limit: Maximo de resultados.
        offset: Desplazamiento para paginacion.

    Returns:
        Lista de entidades registradas en CHIP.
    """
    conditions = []
    if entity:
        conditions.append(f"upper(raz_n_social) like upper('%{_escape_soql(entity)}%')")
    if department:
        conditions.append(f"upper(departamento) like upper('%{_escape_soql(department)}%')")
    if year is not None:
        conditions.append(f"a_o = '{_escape_soql(str(year))}'")

    params = {
        "$where": " AND ".join(conditions) if conditions else None,
        "$limit": str(limit),
        "$offset": str(offset),
    }
    return await _query_socrata(CHIP_DATASET, params)
