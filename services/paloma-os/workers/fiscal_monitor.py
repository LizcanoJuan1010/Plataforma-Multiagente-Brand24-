"""
PipeOs — Monitor Fiscal Proactivo.

Pipeline: Recolección SECOP/SIIF/SPI/CHIP/PACO → pre-filtro anomalías (reglas
config-driven en `fiscal_rules.yaml`) → análisis LLM → alertas.

Corre como background task 24/7 y alimenta el panel de Agentes de Control.

Motor de detección v3: 13 heurísticas con scoring ponderado, índices
pre-computados O(1), Ley de Benford, análisis temporal, similitud Jaccard,
clustering de valores y detección de redes.

Notas de fuentes:
  - SECOP I/II + PACO traen NIT del proveedor → todas las heurísticas aplican.
  - SIIF (presupuesto), SPI (proyectos inversión) y CHIP (entidades) NO traen
    NIT de contratista; sus registros pasan por dedup + persistencia pero
    las heurísticas que dependen de NIT (R5, R6, R10) se saltan automáticamente.
"""
import asyncio
import json
import math
import re
import threading
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
from pathlib import Path

from config import BASE_DIR, FISCAL_MONITOR_INTERVAL, FISCAL_ALERT_WHATSAPP_PHONE
from core.fiscal_rules import (
    get_rules,
    get_smmlv,
    get_modalidad_limits_cop,
    get_rule_weights,
    get_severity_thresholds,
)
from features.activity_log import create_activity, complete_activity
from core.orchestrator_telemetry import emit_event
from logger import get_logger

logger = get_logger("fiscal_monitor")

FISCAL_MONITOR_DIR = BASE_DIR / "fiscal_data" / "monitor"
FISCAL_MONITOR_DIR.mkdir(parents=True, exist_ok=True)

# SSE subscribers for fiscal alerts
fiscal_alert_subscribers: list[asyncio.Queue] = []
# SSE subscribers for new contracts
fiscal_contract_subscribers: list[asyncio.Queue] = []

# In-memory state
_fiscal_state = {
    "total_contracts_collected": 0,
    "total_alerts": 0,
    "total_flagged": 0,
    "last_collection_run": None,
    "last_analysis_run": None,
    "running": False,
    "cycle_count": 0,
}

# Dedup cache: keep last N contract IDs seen (LRU, FIFO eviction).
from collections import OrderedDict
_seen_contracts: "OrderedDict[str, None]" = OrderedDict()

# Distribución esperada de primeros dígitos (Ley de Benford) — constante matemática
_BENFORD = {1: 0.301, 2: 0.176, 3: 0.125, 4: 0.097,
            5: 0.079, 6: 0.067, 7: 0.058, 8: 0.051, 9: 0.046}

# Stopwords para similitud textual de objetos contractuales
_STOPWORDS = frozenset(
    "de del la el los las en para por con a al un una que se y o su sus "
    "del contrato prestacion servicios apoyo gestion como dentro del marco "
    "municipio departamento entidad nacional".split()
)


def get_fiscal_monitor_status() -> dict:
    return dict(_fiscal_state)


_broadcast_lock = threading.Lock()


def _broadcast_alert(alert: dict):
    """Broadcast a fiscal alert via SSE (thread-safe)."""
    with _broadcast_lock:
        dead = []
        for queue in fiscal_alert_subscribers:
            try:
                queue.put_nowait(alert)
            except asyncio.QueueFull:
                dead.append(queue)
        for q in dead:
            if q in fiscal_alert_subscribers:
                fiscal_alert_subscribers.remove(q)


def _broadcast_contracts(contracts: list[dict]):
    """Broadcast new contracts via SSE (thread-safe)."""
    with _broadcast_lock:
        dead = []
        for queue in fiscal_contract_subscribers:
            try:
                queue.put_nowait(contracts)
            except asyncio.QueueFull:
                dead.append(queue)
        for q in dead:
            if q in fiscal_contract_subscribers:
                fiscal_contract_subscribers.remove(q)


# ---- Stage 1: Collection ----

def _normalize_secop2(raw: dict) -> dict:
    """Normaliza un contrato SECOP II (ya es el schema base, solo agrega source)."""
    raw["source"] = "secop"
    return raw


def _normalize_secop1(raw: dict) -> dict:
    """Normaliza un contrato SECOP I al schema comun.

    Campos reales SECOP I (dataset f789-7hwg):
      nombre_entidad, identificacion_del_contratista, nom_razon_social_contratista,
      cuantia_contrato, fecha_de_firma_del_contrato, detalle_del_objeto_a_contratar,
      plazo_de_ejec_del_contrato, numero_de_proceso, modalidad_de_contratacion,
      tipo_de_contrato, numero_de_contrato, uid.
    """
    # SECOP I: `numero_de_contrato` se repite entre entidades — combinar con entidad.
    secop1_base = (
        raw.get("uid", "")
        or f"{raw.get('nombre_entidad','')}-{raw.get('numero_de_contrato','')}-{raw.get('fecha_de_firma_del_contrato','')}"
    )
    secop1_id = f"secop1:{secop1_base}" if secop1_base.strip("-") else f"secop1:{uuid.uuid4().hex[:12]}"

    # URL oficial real del proceso. SECOP I la expone en `ruta_proceso_en_secop_i`
    # como objeto Socrata {"url": "https://www.contratos.gov.co/...numConstancia=..."}.
    # La guardamos como string plano (el frontend acepta ambas formas).
    ruta = raw.get("ruta_proceso_en_secop_i")
    url_secop1 = ""
    if isinstance(ruta, dict):
        url_secop1 = (ruta.get("url") or "").strip()
    elif isinstance(ruta, str):
        url_secop1 = ruta.strip()
    constancia = raw.get("numero_de_constancia", "")
    # Fallback: derivar la URL del numero_de_constancia si la fuente no trae ruta.
    if not url_secop1 and constancia:
        url_secop1 = f"https://www.contratos.gov.co/consultas/detalleProceso.do?numConstancia={constancia}"

    return {
        "source": "secop",
        "id": secop1_id,
        "nombre_entidad": raw.get("nombre_entidad", ""),
        "documento_proveedor": raw.get("identificacion_del_contratista", ""),
        "proveedor_adjudicado": raw.get("nom_razon_social_contratista", ""),
        "valor_del_contrato": raw.get("cuantia_contrato", 0),
        "modalidad_de_contratacion": raw.get("modalidad_de_contratacion", ""),
        "tipo_de_contrato": raw.get("tipo_de_contrato", ""),
        "fecha_de_firma": raw.get("fecha_de_firma_del_contrato", ""),
        "objeto_del_contrato": raw.get("detalle_del_objeto_a_contratar", raw.get("objeto_del_contrato_a_la", "")),
        "duraci_n_del_contrato": raw.get("plazo_de_ejec_del_contrato", ""),
        "proceso_de_compra": raw.get("numero_de_proceso", ""),
        "numero_de_constancia": constancia,
        "uid": raw.get("uid", ""),
        "urlproceso": url_secop1,
        "_raw_source": "secop1",
    }


def _normalize_paco(raw: dict) -> dict:
    """Normaliza un registro de Ordenes de Compra (CCE/PACO).

    Campos reales dataset rgxm-mmea:
      entidad, proveedor, nit_proveedor, total, fecha, fecha_vence,
      solicitud, items, estado, a_o, identificador_de_la_orden.
    """
    # PACO: identificador_de_la_orden es único. Si no viene, compuesto.
    paco_base = (
        raw.get("identificador_de_la_orden", "")
        or raw.get("solicitud", "")
        or f"{raw.get('entidad','')}-{raw.get('nit_proveedor','')}-{raw.get('fecha','')}"
    )
    paco_id = f"paco:{paco_base}" if paco_base else f"paco:{uuid.uuid4().hex[:12]}"
    return {
        "source": "paco",
        "id": paco_id,
        "nombre_entidad": raw.get("entidad", ""),
        "documento_proveedor": raw.get("nit_proveedor", ""),
        "proveedor_adjudicado": raw.get("proveedor", ""),
        "valor_del_contrato": raw.get("total", 0),
        "modalidad_de_contratacion": "orden_compra",
        "tipo_de_contrato": "orden_compra",
        "fecha_de_firma": raw.get("fecha", ""),
        "objeto_del_contrato": raw.get("items", raw.get("solicitud", "")),
        "duraci_n_del_contrato": "",
        "proceso_de_compra": raw.get("solicitud", ""),
        "_raw_source": "paco",
    }


def _normalize_siif(raw: dict) -> dict:
    """Normaliza un registro de ejecucion presupuestal SIIF Nacion.

    Campos reales dataset f85n-h38d:
      vigencia_id, periodo_id, sector, entidad_id, unidad_ejecutora,
      tipo_presupuesto_id, bpin, tipo_gasto, programa_id, nombre,
      apropiacion_inicial, apropiacion_vigente, compromiso, obligacion, pago, rubro.
    """
    # Valores vienen como strings (".00", "10416844.67") - parsear a float
    def _parse_money(val):
        try:
            return float(val) if val else 0
        except (ValueError, TypeError):
            return 0

    # ID compuesto único: SIIF tiene una fila por (entidad, vigencia, periodo, rubro)
    # — usar solo `entidad_id` daba 4,661 duplicados por NIT entidad.
    siif_id_parts = [
        raw.get("entidad_id", ""), raw.get("vigencia_id", ""),
        raw.get("periodo_id", ""), raw.get("rubro", ""),
        raw.get("bpin", ""),
    ]
    siif_id = "siif:" + ":".join(str(p) for p in siif_id_parts if p) or str(uuid.uuid4())[:12]
    return {
        "source": "siif",
        "id": siif_id,
        "nombre_entidad": raw.get("unidad_ejecutora", raw.get("entidad_id", "")),
        "documento_proveedor": None,
        "proveedor_adjudicado": None,
        "valor_del_contrato": _parse_money(raw.get("apropiacion_vigente")) or _parse_money(raw.get("obligacion")) or _parse_money(raw.get("compromiso")),
        "modalidad_de_contratacion": raw.get("sector", "presupuesto"),
        "tipo_de_contrato": "ejecucion_presupuestal",
        "fecha_de_firma": raw.get("vigencia_id", ""),
        "objeto_del_contrato": raw.get("nombre", raw.get("rubro", "")),
        "duraci_n_del_contrato": "",
        "proceso_de_compra": raw.get("bpin", ""),
        "_raw_source": "siif",
    }


def _normalize_spi(raw: dict) -> dict:
    """Normaliza un proyecto de inversion SGR (SPI).

    Campos reales dataset mzgh-shtp:
      codigobpin, nombre, estado, valortotal, sector,
      codejecutor, entidadejecutora, departamento,
      ejecucionfisica, ejecucionfinanciera, nomocad.
    """
    # SPI: el `codigobpin` SÍ es único por proyecto, pero un proyecto puede
    # tener múltiples filas por revisión. Compuesto con entidad ejecutora.
    spi_id_parts = [raw.get("codigobpin", ""), raw.get("codejecutor", "")]
    spi_id = "spi:" + ":".join(str(p) for p in spi_id_parts if p) or str(uuid.uuid4())[:12]
    return {
        "source": "spi",
        "id": spi_id,
        "nombre_entidad": raw.get("entidadejecutora", ""),
        "documento_proveedor": None,
        "proveedor_adjudicado": None,
        "valor_del_contrato": raw.get("valortotal", 0),
        "modalidad_de_contratacion": "inversion_sgr",
        "tipo_de_contrato": "proyecto_inversion",
        "fecha_de_firma": "",
        "objeto_del_contrato": raw.get("nombre", ""),
        "duraci_n_del_contrato": "",
        "proceso_de_compra": raw.get("codigobpin", ""),
        "estado_proyecto": raw.get("estado", ""),
        "departamento": raw.get("departamento", ""),
        "_raw_source": "spi",
    }


def _normalize_chip(raw: dict) -> dict:
    """Normaliza un registro de entidad CHIP.

    Campos reales dataset 5c7g-ptic:
      a_o, periodo, id_entidad, nit, razon_social,
      ciudad, departamento, direcci_n, tel_fono, e_mail.
    """
    razon = raw.get("razon_social", "") or raw.get("raz_n_social", "")
    # CHIP: un NIT aparece en múltiples periodos. Compuesto con periodo/año.
    chip_id_parts = [
        raw.get("nit", "") or raw.get("id_entidad", ""),
        raw.get("a_o", "") or raw.get("periodo", ""),
    ]
    chip_id = "chip:" + ":".join(str(p) for p in chip_id_parts if p) or str(uuid.uuid4())[:12]
    return {
        "source": "chip",
        "id": chip_id,
        "nombre_entidad": razon,
        "documento_proveedor": raw.get("nit", ""),
        "proveedor_adjudicado": None,
        "valor_del_contrato": 0,
        "modalidad_de_contratacion": "registro_contable",
        "tipo_de_contrato": "entidad_chip",
        "fecha_de_firma": raw.get("a_o", raw.get("periodo", "")),
        "objeto_del_contrato": f"Entidad CHIP: {razon} - {raw.get('departamento', '')}",
        "duraci_n_del_contrato": "",
        "proceso_de_compra": "",
        "_raw_source": "chip",
    }


async def _fetch_source(name: str, coro, normalizer) -> list[dict]:
    """Wrapper seguro para recolectar una fuente individual."""
    try:
        raw_records = await coro
        return [normalizer(r) for r in (raw_records or [])]
    except Exception as e:
        logger.warning(f"[FiscalMonitor] Error recolectando {name}: {e}")
        return []


async def _collect_recent_contracts() -> list[dict]:
    """Recolecta contratos/registros de todas las fuentes fiscales en paralelo."""
    try:
        from clients.secop_client import (
            get_recent_contracts,
            search_secop1_contracts,
            search_paco,
            get_recent_siif,
            get_recent_spi,
            search_chip,
        )
        from datetime import datetime, timezone, timedelta
        window_h = get_rules()["monitor"]["collect_window_hours"]
        date_from = (datetime.now(timezone.utc) - timedelta(hours=window_h)).strftime("%Y-%m-%d")
        year = datetime.now().year

        # Fetch all sources in parallel
        results = await asyncio.gather(
            _fetch_source("SECOP II", get_recent_contracts(hours=window_h, limit=1000), _normalize_secop2),
            _fetch_source("SECOP I", search_secop1_contracts(date_from=date_from, limit=1000), _normalize_secop1),
            _fetch_source("PACO", search_paco(year=year, limit=1000), _normalize_paco),
            _fetch_source("SIIF", get_recent_siif(hours=window_h, limit=1000), _normalize_siif),
            _fetch_source("SPI", get_recent_spi(hours=window_h, limit=1000), _normalize_spi),
            _fetch_source("CHIP", search_chip(year=year, limit=500), _normalize_chip),
        )

        all_records = []
        source_counts = {}
        for batch in results:
            for c in batch:
                src = c.get("_raw_source", c.get("source", "unknown"))
                source_counts[src] = source_counts.get(src, 0) + 1
            all_records.extend(batch)

        if source_counts:
            logger.info(f"[FiscalMonitor] Recolectados por fuente: {source_counts}")

        if not all_records:
            return []

        # Dedup
        new_contracts = []
        for c in all_records:
            cid = (
                c.get("id_del_portafolio", "")
                or c.get("proceso_de_compra", "")
                or c.get("id", "")
                or str(c)[:100]
            )
            if cid not in _seen_contracts:
                _seen_contracts[cid] = None  # OrderedDict preserva insertion order
                new_contracts.append(c)
            else:
                _seen_contracts.move_to_end(cid)  # refresh LRU

        # Trim dedup cache con eviction FIFO (el más viejo primero).
        # Tamaño leído de fiscal_rules.yaml (hot-reload).
        max_seen = get_rules()["monitor"]["dedup_cache_size"]
        while len(_seen_contracts) > max_seen:
            _seen_contracts.popitem(last=False)

        return new_contracts
    except Exception as e:
        logger.error(f"[FiscalMonitor] Error recolectando fuentes fiscales: {e}", exc_info=True)
        return []


# ---- Helpers para deteccion ----

def _val(c: dict) -> float:
    """Extrae valor numerico seguro de un contrato."""
    try:
        return float(c.get("valor_del_contrato", 0) or 0)
    except (ValueError, TypeError):
        return 0.0


def _mod(c: dict) -> str:
    """Extrae modalidad normalizada."""
    return (c.get("modalidad_de_contratacion", "") or "").lower().strip()


def _is_directa(mod: str) -> bool:
    return "directa" in mod


def _parse_date(s: str | None) -> datetime | None:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00").split(".")[0])
    except (ValueError, AttributeError):
        return None


def _is_valid_signing_date(date_str: str | None, max_future_days: int, reject_pre_year: int) -> bool:
    """Valida que la fecha de firma sea plausible.

    Rechaza:
      - fechas vacías o no parseables (no las descarta, pero retorna False)
      - fechas > N días en el futuro (errores de digitación SECOP)
      - fechas anteriores al año mínimo configurable
    """
    if not date_str:
        # Sin fecha no podemos validar; tratamos como aceptable (no fallar
        # análisis de duración por ausencia de fecha — la heurística R9 ya
        # gestiona el caso `dur_days is None`).
        return True
    parsed = _parse_date(date_str)
    if parsed is None:
        return True  # idem: no la rechazamos, solo no es validable
    now = datetime.now(timezone.utc)
    # Normaliza naive → aware
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    if parsed.year < reject_pre_year:
        return False
    if parsed > now + timedelta(days=max_future_days):
        return False
    return True


def _filter_invalid_dates(contracts: list[dict]) -> tuple[list[dict], int]:
    """Filtra contratos con fechas inválidas. Retorna (limpios, descartados)."""
    rules = get_rules()
    max_future = rules["date_validation"]["max_future_days"]
    reject_pre = rules["date_validation"]["reject_pre_year"]
    clean: list[dict] = []
    dropped = 0
    for c in contracts:
        if _is_valid_signing_date(c.get("fecha_de_firma"), max_future, reject_pre):
            clean.append(c)
        else:
            dropped += 1
    return clean, dropped


def _parse_duration_days(dur_str: str | None) -> int | None:
    """Parsea '9 Mes(es)', '42 Dia(s)', '1 Año(s)' a dias."""
    if not dur_str:
        return None
    dur_str = dur_str.strip().lower()
    m = re.match(r"(\d+)\s*(mes|dia|año)", dur_str)
    if not m:
        return None
    n = int(m.group(1))
    unit = m.group(2)
    if "dia" in unit:
        return n
    if "mes" in unit:
        return n * 30
    if "año" in unit:
        return n * 365
    return None


def _text_tokens(text: str | None) -> set[str]:
    """Tokeniza texto a set de palabras significativas (sin stopwords)."""
    if not text:
        return set()
    words = re.findall(r"[a-záéíóúñü]{3,}", text.lower())
    return {w for w in words if w not in _STOPWORDS}


def _jaccard(a: set, b: set) -> float:
    """Similitud Jaccard entre dos sets."""
    if not a or not b:
        return 0.0
    inter = len(a & b)
    union = len(a | b)
    return inter / union if union > 0 else 0.0


def _benford_deviation(values: list[float]) -> float:
    """Calcula desviacion de Benford (chi-squared simplificado) para una lista de valores."""
    if len(values) < 20:
        return 0.0
    first_digits = Counter()
    for v in values:
        if v > 0:
            d = int(str(int(v))[0])
            if 1 <= d <= 9:
                first_digits[d] += 1
    total = sum(first_digits.values())
    if total < 15:
        return 0.0
    chi2 = 0.0
    for digit in range(1, 10):
        observed = first_digits.get(digit, 0) / total
        expected = _BENFORD[digit]
        chi2 += (observed - expected) ** 2 / expected
    return chi2


def _iqr_outlier_threshold(values: list[float]) -> float | None:
    """Calcula umbral de outlier via IQR (1.5x). Retorna None si datos insuficientes."""
    if len(values) < 10:
        return None
    sv = sorted(values)
    q1 = sv[len(sv) // 4]
    q3 = sv[3 * len(sv) // 4]
    iqr = q3 - q1
    return q3 + 1.5 * iqr if iqr > 0 else None


# ---- Stage 2: Motor de deteccion de anomalias ----

def _build_indexes(all_contracts: list[dict], benford_min: int = 20) -> dict:
    """
    Construye indices invertidos O(n) para consultas O(1) por contrato.
    Se ejecuta una sola vez por ciclo sobre todo el corpus.
    """
    # Indice: documento_proveedor -> [contratos]
    by_nit: dict[str, list[dict]] = defaultdict(list)
    # Indice: nombre_entidad -> [contratos]
    by_entity: dict[str, list[dict]] = defaultdict(list)
    # Indice: (entidad, nit) -> [contratos]
    by_pair: dict[tuple[str, str], list[dict]] = defaultdict(list)
    # Indice: entidad -> Counter(modalidad)
    entity_mod: dict[str, Counter] = defaultdict(Counter)
    # Indice: entidad -> set(nit)
    entity_nits: dict[str, set[str]] = defaultdict(set)
    # Indice: nit -> set(entidad)
    nit_entities: dict[str, set[str]] = defaultdict(set)
    # Valores por modalidad para outlier detection
    values_by_mod: dict[str, list[float]] = defaultdict(list)
    # Todos los valores para Benford
    all_values: list[float] = []
    # Tokens de objeto por (entidad, modalidad) para detectar objetos similares
    obj_tokens_by_entity: dict[str, list[tuple[dict, set[str]]]] = defaultdict(list)

    for c in all_contracts:
        nit = c.get("documento_proveedor", "") or ""
        ent = c.get("nombre_entidad", "") or ""
        mod = _mod(c)
        val = _val(c)

        if nit and nit != "No Definido":
            by_nit[nit].append(c)
            nit_entities[nit].add(ent)
        if ent:
            by_entity[ent].append(c)
            entity_mod[ent][mod] += 1
            if nit and nit != "No Definido":
                entity_nits[ent].add(nit)
        if ent and nit:
            by_pair[(ent, nit)].append(c)

        if val > 0:
            values_by_mod[mod].append(val)
            all_values.append(val)

        obj_text = c.get("objeto_del_contrato", "") or c.get("descripcion_del_proceso", "")
        if ent and obj_text:
            tokens = _text_tokens(obj_text)
            if tokens:
                obj_tokens_by_entity[ent].append((c, tokens))

    # Pre-computar umbrales de outlier por modalidad
    outlier_thresholds = {}
    for mod_key, vals in values_by_mod.items():
        outlier_thresholds[mod_key] = _iqr_outlier_threshold(vals)

    # Benford por entidad (solo entidades con suficientes contratos)
    benford_by_entity = {}
    for ent, contracts in by_entity.items():
        ent_values = [_val(c) for c in contracts if _val(c) > 0]
        if len(ent_values) >= benford_min:
            benford_by_entity[ent] = _benford_deviation(ent_values)

    return {
        "by_nit": dict(by_nit),
        "by_entity": dict(by_entity),
        "by_pair": dict(by_pair),
        "entity_mod": dict(entity_mod),
        "entity_nits": dict(entity_nits),
        "nit_entities": dict(nit_entities),
        "values_by_mod": dict(values_by_mod),
        "outlier_thresholds": outlier_thresholds,
        "benford_by_entity": benford_by_entity,
        "obj_tokens_by_entity": dict(obj_tokens_by_entity),
        "all_values": all_values,
    }


def _detect_anomalies(contracts: list[dict], all_recent: list[dict]) -> list[dict]:
    """
    Motor de deteccion de anomalias v2.

    13 heuristicas con scoring ponderado. Cada contrato acumula puntos
    segun las reglas que activa. Solo se flaggean contratos que superan
    _FLAG_THRESHOLD (3.0 puntos).

    Heuristicas:
     1. FRACCIONAMIENTO_OBJETO    - Objetos contractuales similares fraccionados
     2. FRACCIONAMIENTO_VALOR     - Valores que suman sobre umbral de directa
     3. VALOR_JUSTO_BAJO_UMBRAL   - Valor sospechosamente cerca del limite
     4. BENFORD_ANOMALO           - Distribucion de digitos anomala en entidad
     5. CONTRATISTA_PULPO         - NIT presente en muchas entidades distintas
     6. CONTRATISTA_RECURRENTE    - Mismo NIT con multiples contratos en misma entidad
     7. ENTIDAD_DIRECTA_EXCESIVA  - Entidad abusando de contratacion directa
     8. VALOR_ATIPICO             - Outlier estadistico (IQR) dentro de su modalidad
     9. DURACION_ANOMALA          - Duracion incoherente con valor/tipo
    10. PROVEEDOR_FANTASMA        - Datos de proveedor incompletos en contrato alto valor
    11. CLUSTER_VALORES           - Multiples contratos con valor identico o casi identico
    12. CONCENTRACION_PROVEEDORES - Entidad contratando siempre con mismos 2-3 proveedores
    13. CONTRATO_ESPEJO           - Dos contratos casi identicos (mismo objeto+entidad, proveedor distinto)
    """
    if not all_recent:
        return []

    rules = get_rules()
    weights = rules["rule_weights"]
    h = rules["heuristics"]
    flag_threshold = rules["severity"]["flag_threshold"]
    critical_threshold = rules["severity"]["critical_threshold"]

    limits_cop = get_modalidad_limits_cop()
    minima_cuantia_limit = limits_cop["minima_cuantia"]
    contratacion_directa_limit = limits_cop["contratacion_directa"]
    seleccion_abreviada_limit = limits_cop["seleccion_abreviada"]

    idx = _build_indexes(all_recent, benford_min=h["benford"]["min_contracts_per_entity"])
    flagged = []

    for c in contracts:
        flags: list[str] = []
        score = 0.0

        nit = c.get("documento_proveedor", "") or ""
        ent = c.get("nombre_entidad", "") or ""
        val = _val(c)
        mod = _mod(c)
        es_directa = _is_directa(mod)
        obj_text = c.get("objeto_del_contrato", "") or c.get("descripcion_del_proceso", "") or ""
        obj_tokens = _text_tokens(obj_text)
        dur_days = _parse_duration_days(c.get("duraci_n_del_contrato"))
        raw_source = c.get("_raw_source", c.get("source", ""))

        # ── R1: FRACCIONAMIENTO_OBJETO ──
        if ent and obj_tokens and es_directa:
            jac_min = h["fraccionamiento_objeto"]["jaccard_min"]
            similar_objects = []
            for other_c, other_tokens in idx["obj_tokens_by_entity"].get(ent, []):
                if other_c is c:
                    continue
                if other_c.get("proceso_de_compra", "") == c.get("proceso_de_compra", ""):
                    continue
                sim = _jaccard(obj_tokens, other_tokens)
                if sim >= jac_min:
                    similar_objects.append((sim, other_c))
            if similar_objects:
                total_similar = val + sum(_val(s[1]) for s in similar_objects)
                best_sim = max(s[0] for s in similar_objects)
                count = len(similar_objects) + 1
                flags.append(
                    f"FRACCIONAMIENTO_OBJETO:{count}_contratos_similares,"
                    f"sim={best_sim:.0%},total=${total_similar:,.0f}"
                )
                bonus = 1.5 if total_similar > contratacion_directa_limit else 1.0
                score += weights["FRACCIONAMIENTO_OBJETO"] * bonus

        # ── R2: FRACCIONAMIENTO_VALOR ──
        if es_directa and nit and nit != "No Definido" and ent:
            cfg = h["fraccionamiento_valor"]
            pair_contracts = idx["by_pair"].get((ent, nit), [])
            directas_pair = [cc for cc in pair_contracts if _is_directa(_mod(cc))]
            if len(directas_pair) >= cfg["min_directas_count"]:
                total = sum(_val(cc) for cc in directas_pair)
                if total > contratacion_directa_limit * cfg["total_pct_of_limit_min"]:
                    severity = "ALTO" if total > contratacion_directa_limit else "MEDIO"
                    flags.append(
                        f"FRACCIONAMIENTO_VALOR:{len(directas_pair)}_directas,"
                        f"total=${total:,.0f},{severity}"
                    )
                    score += weights["FRACCIONAMIENTO_VALOR"] * (1.5 if severity == "ALTO" else 1.0)

        # ── R3: VALOR_JUSTO_BAJO_UMBRAL ──
        if val > 0:
            cfg = h["valor_justo_bajo_umbral"]
            band_min = cfg["band_min"]
            band_max = cfg["band_max"]
            for tname, tlimit in (
                ("minima_cuantia", minima_cuantia_limit),
                ("directa", contratacion_directa_limit),
                ("abreviada", seleccion_abreviada_limit),
            ):
                ratio = val / tlimit
                if band_min <= ratio <= band_max:
                    flags.append(
                        f"VALOR_JUSTO_BAJO_UMBRAL:{tname},{ratio*100:.1f}%_del_limite"
                    )
                    closeness = (ratio - band_min) / max(band_max - band_min, 1e-9)
                    score += weights["VALOR_JUSTO_BAJO_UMBRAL"] * (0.5 + closeness * 0.5)

        # ── R4: BENFORD_ANOMALO ──
        if ent and ent in idx["benford_by_entity"]:
            chi2_th = h["benford"]["chi2_threshold"]
            chi2 = idx["benford_by_entity"][ent]
            if chi2 > chi2_th:
                flags.append(f"BENFORD_ANOMALO:chi2={chi2:.3f}")
                score += weights["BENFORD_ANOMALO"] * min(chi2 / chi2_th, 2.0)

        # ── R5: CONTRATISTA_PULPO ──
        # No aplica a PACO/órdenes de compra (acuerdos marco).
        if nit and nit not in ("No Definido", "No Aplica") and raw_source != "paco":
            min_ents = h["contratista_pulpo"]["min_distinct_entities"]
            n_entities = len(idx["nit_entities"].get(nit, set()))
            if n_entities >= min_ents:
                total_nit_val = sum(_val(cc) for cc in idx["by_nit"].get(nit, []))
                flags.append(
                    f"CONTRATISTA_PULPO:{n_entities}_entidades,${total_nit_val:,.0f}_total"
                )
                score += weights["CONTRATISTA_PULPO"] * min(n_entities / min_ents, 2.5)

        # ── R6: CONTRATISTA_RECURRENTE ──
        if nit and nit != "No Definido" and ent:
            min_count = h["contratista_recurrente"]["min_contracts_per_pair"]
            pair_count = len(idx["by_pair"].get((ent, nit), []))
            if pair_count >= min_count:
                total_pair = sum(_val(cc) for cc in idx["by_pair"][(ent, nit)])
                flags.append(
                    f"CONTRATISTA_RECURRENTE:{pair_count}_contratos_misma_entidad,"
                    f"${total_pair:,.0f}"
                )
                score += weights["CONTRATISTA_RECURRENTE"] * min(pair_count / min_count, 2.0)

        # ── R7: ENTIDAD_DIRECTA_EXCESIVA ──
        if ent and ent in idx["entity_mod"]:
            cfg = h["entidad_directa_excesiva"]
            mod_counts = idx["entity_mod"][ent]
            total_ent = sum(mod_counts.values())
            directas_ent = sum(v for k, v in mod_counts.items() if "directa" in k)
            if (
                total_ent >= cfg["min_contracts_per_entity"]
                and directas_ent / total_ent > cfg["directa_ratio_min"]
            ):
                pct = directas_ent / total_ent * 100
                flags.append(f"ENTIDAD_DIRECTA_EXCESIVA:{directas_ent}/{total_ent}={pct:.0f}%")
                excess = (directas_ent / total_ent - cfg["directa_ratio_min"]) / (1 - cfg["directa_ratio_min"])
                score += weights["ENTIDAD_DIRECTA_EXCESIVA"] * (0.5 + max(0, excess) * 0.5)

        # ── R8: VALOR_ATIPICO ──
        if val > 0 and mod in idx["outlier_thresholds"]:
            threshold = idx["outlier_thresholds"][mod]
            if threshold and val > threshold:
                ratio = val / threshold
                flags.append(f"VALOR_ATIPICO:{ratio:.1f}x_sobre_IQR_de_{mod[:30]}")
                score += weights["VALOR_ATIPICO"] * min(ratio - 1, 2.0)

        # ── R9: DURACION_ANOMALA ──
        if dur_days is not None and val > 0:
            cfg = h["duracion_anomala"]
            if val > cfg["high_value_threshold_cop"] and dur_days < cfg["short_duration_days"]:
                flags.append(f"DURACION_ANOMALA:${val:,.0f}_en_{dur_days}_dias")
                score += weights["DURACION_ANOMALA"]
            tipo = (c.get("tipo_de_contrato", "") or "").lower()
            if "prestaci" in tipo and "servicio" in tipo and dur_days > cfg["prestacion_max_days"]:
                flags.append(f"DURACION_ANOMALA:prestacion_servicios_{dur_days}_dias")
                score += weights["DURACION_ANOMALA"] * 0.7

        # ── R10: PROVEEDOR_FANTASMA ──
        if (
            val > h["proveedor_fantasma"]["value_threshold_cop"]
            and raw_source in ("secop", "secop1", "secop2", "paco")
        ):
            nit_raw = c.get("documento_proveedor", "") or ""
            nombre_raw = c.get("proveedor_adjudicado", "") or ""
            tipodoc = c.get("tipodocproveedor", "") or ""
            missing = []
            if not nit_raw or nit_raw == "No Definido":
                missing.append("NIT")
            if not nombre_raw or nombre_raw.lower() in ("no definido", "por definir"):
                missing.append("nombre")
            if not tipodoc or tipodoc == "No Definido":
                missing.append("tipo_doc")
            if len(missing) >= h["proveedor_fantasma"]["min_missing_fields"]:
                flags.append(f"PROVEEDOR_FANTASMA:faltan_{'+'.join(missing)},val=${val:,.0f}")
                score += weights["PROVEEDOR_FANTASMA"] * len(missing) / 2

        # ── R11: CLUSTER_VALORES ──
        cfg = h["cluster_valores"]
        if val > cfg["min_value_cop"] and ent:
            tol = cfg["value_tolerance_pct"]
            ent_contracts = idx["by_entity"].get(ent, [])
            similar_val_count = sum(
                1 for cc in ent_contracts
                if cc is not c and abs(_val(cc) - val) < val * tol and _val(cc) > 0
            )
            if similar_val_count >= cfg["min_similar_count"]:
                flags.append(
                    f"CLUSTER_VALORES:{similar_val_count+1}_contratos_${val:,.0f}_en_{ent[:30]}"
                )
                score += weights["CLUSTER_VALORES"] * min(similar_val_count / cfg["min_similar_count"], 2.0)

        # ── R12: CONCENTRACION_PROVEEDORES ──
        if ent and ent in idx["entity_nits"] and ent in idx["by_entity"]:
            cfg = h["concentracion_proveedores"]
            n_proveedores = len(idx["entity_nits"][ent])
            n_contratos_ent = len(idx["by_entity"][ent])
            if (
                n_contratos_ent >= cfg["small_entity_min_contracts"]
                and n_proveedores <= cfg["small_entity_max_proveedores"]
            ):
                flags.append(
                    f"CONCENTRACION_PROVEEDORES:{n_contratos_ent}_contratos_solo_"
                    f"{n_proveedores}_proveedores"
                )
                score += weights["CONCENTRACION_PROVEEDORES"]
            elif (
                n_contratos_ent >= cfg["big_entity_min_contracts"]
                and n_proveedores <= cfg["big_entity_max_proveedores"]
            ):
                flags.append(
                    f"CONCENTRACION_PROVEEDORES:{n_contratos_ent}_contratos_solo_"
                    f"{n_proveedores}_proveedores"
                )
                score += weights["CONCENTRACION_PROVEEDORES"] * 0.7

        # ── R13: CONTRATO_ESPEJO ──
        cfg = h["contrato_espejo"]
        if ent and obj_tokens and len(obj_tokens) >= cfg["min_tokens"]:
            jac_min = cfg["jaccard_min"]
            for other_c, other_tokens in idx["obj_tokens_by_entity"].get(ent, []):
                if other_c is c:
                    continue
                other_nit = other_c.get("documento_proveedor", "")
                if other_nit == nit:
                    continue
                sim = _jaccard(obj_tokens, other_tokens)
                if sim >= jac_min:
                    other_val = _val(other_c)
                    val_diff = abs(val - other_val) / max(val, other_val, 1) * 100
                    flags.append(
                        f"CONTRATO_ESPEJO:sim={sim:.0%},otro_NIT={other_nit},"
                        f"val_diff={val_diff:.0f}%"
                    )
                    score += weights["CONTRATO_ESPEJO"]
                    break

        # ── Evaluación final ──
        if score >= flag_threshold:
            c["anomaly_flags"] = flags
            c["anomaly_score"] = round(score, 2)
            c["anomaly_severity"] = (
                "critica" if score >= critical_threshold else "media"
            )
            flagged.append(c)

    # Ordenar por score descendente (los mas sospechosos primero)
    flagged.sort(key=lambda x: x.get("anomaly_score", 0), reverse=True)

    if flagged:
        logger.info(
            f"[FiscalMonitor] Anomalias: {len(flagged)} flaggeados | "
            f"Top score: {flagged[0].get('anomaly_score', 0)} | "
            f"Criticos: {sum(1 for f in flagged if f.get('anomaly_severity') == 'critica')}"
        )

    return flagged


# ---- Stage 3: LLM Analysis ----

async def _analyze_flagged(flagged: list[dict], orchestrator) -> list[dict]:
    """Analiza contratos sospechosos con el agente fiscal_control."""
    if not flagged:
        return []

    agent = orchestrator.get_agent("fiscal_control")
    if not agent:
        logger.warning("[FiscalMonitor] Agente fiscal_control no encontrado, saltando analisis LLM")
        return []

    # Build summary - top flagged ordered by score
    criticos = [c for c in flagged if c.get("anomaly_severity") == "critica"]
    medios = [c for c in flagged if c.get("anomaly_severity") == "media"]

    items_text = "\n".join(
        f"- [{i+1}] ⚠️ SCORE {c.get('anomaly_score', 0)} ({c.get('anomaly_severity', '?').upper()})\n"
        f"  Entidad: {c.get('nombre_entidad', 'N/A')}\n"
        f"  Proveedor: {c.get('proveedor_adjudicado', 'N/A')} (NIT: {c.get('documento_proveedor', 'N/A')})\n"
        f"  Valor: ${_val(c):,.0f} COP | Modalidad: {c.get('modalidad_de_contratacion', 'N/A')}\n"
        f"  Objeto: {(c.get('objeto_del_contrato', '') or '')[:200]}\n"
        f"  Duracion: {c.get('duraci_n_del_contrato', 'N/A')} | Tipo: {c.get('tipo_de_contrato', 'N/A')}\n"
        f"  FLAGS DETECTADOS:\n" +
        "\n".join(f"    • {flag}" for flag in c.get("anomaly_flags", []))
        for i, c in enumerate(flagged[:15])
    )

    flag_th, crit_th = get_severity_thresholds()
    prompt = (
        f"TAREA PROACTIVA - ANALISIS DE CONTRATOS SOSPECHOSOS\n\n"
        f"El monitor fiscal ha detectado {len(flagged)} contratos con anomalias.\n"
        f"  - Criticos (score >= {crit_th}): {len(criticos)}\n"
        f"  - Medios (score >= {flag_th}): {len(medios)}\n"
        f"Fecha: {datetime.now().strftime('%d/%m/%Y %H:%M')}\n\n"
        f"CONTRATOS FLAGGEADOS (ordenados por score):\n{items_text}\n\n"
        f"INSTRUCCIONES:\n"
        f"1. Analiza cada contrato partiendo de sus flags y score de anomalia\n"
        f"2. Para hallazgos CRITICOS, usa fiscal_alert_create con severidad 'critica'\n"
        f"3. Para hallazgos MEDIOS, usa fiscal_alert_create con severidad 'media'\n"
        f"4. Usa fiscal_cross_reference para investigar los NITs de los contratos con score mas alto\n"
        f"5. Presta atencion especial a FRACCIONAMIENTO_OBJETO y CONTRATO_ESPEJO\n"
        f"6. Da un resumen ejecutivo con los hallazgos mas graves\n"
    )

    activity = create_activity(
        agent_id=agent.id,
        agent_name=agent.name,
        action="fiscal_monitor_analysis",
        metadata={"flagged_count": len(flagged)},
    )

    emit_event({
        "type": "activity_update",
        "agent_id": agent.id,
        "agent_name": agent.name,
        "activity_id": activity["id"],
        "action": "Analisis fiscal proactivo",
        "status": "running",
    })

    alerts_created = []
    try:
        response = await orchestrator.run_agent(
            agent_id=agent.id,
            user_message=prompt,
            # Worker fiscal monitor — partición system (fix 2026-05).
            user_id="__system_fiscal_monitor__",
        )

        tokens_est = len(prompt) // 4 + len(response) // 4
        completed = complete_activity(
            activity["id"],
            status="success",
            result={"response_length": len(response), "preview": response[:500]},
            tokens_used=tokens_est,
        )

        emit_event({
            "type": "activity_update",
            "agent_id": agent.id,
            "agent_name": agent.name,
            "activity_id": activity["id"],
            "action": "Analisis fiscal proactivo",
            "status": "success",
            "duration_ms": completed["duration_ms"] if completed else None,
            "tokens_used": tokens_est,
        })

        # Check if critical alerts were generated
        crisis_keywords = ["CRITICA", "FRACCIONAMIENTO", "INHABILITADO", "PECULADO"]
        if any(kw in response.upper() for kw in crisis_keywords):
            alert = {
                "id": uuid.uuid4().hex[:12],
                "severity": "critica",
                "title": "Hallazgo critico detectado por Monitor Fiscal",
                "description": response[:500],
                "created_at": datetime.now(timezone.utc).isoformat(),
                "source": "fiscal_monitor",
                "contracts": [c.get("id_del_portafolio", "") for c in flagged[:10]],
            }
            alerts_created.append(alert)
            _broadcast_alert(alert)

            # Persist alert to storage so /api/fiscal/alerts returns it
            try:
                from storage.fiscal_storage import save_fiscal_alert_async
                await save_fiscal_alert_async(alert)
            except Exception as e:
                logger.error(f"[FiscalMonitor] Error guardando alerta: {e}")

            emit_event({
                "type": "alert_created",
                "agent_id": "fiscal_monitor",
                "agent_name": "Monitor Fiscal",
                "context": "fiscal_critica",
            })

            # Send WhatsApp alert if configured
            if FISCAL_ALERT_WHATSAPP_PHONE:
                try:
                    from clients.evolution_client import evolution_client
                    await evolution_client.send_text(
                        FISCAL_ALERT_WHATSAPP_PHONE,
                        f"🔴 ALERTA FISCAL CRITICA\n\n{alert['title']}\n\n{alert['description'][:300]}"
                    )
                except Exception as e:
                    logger.error(f"[FiscalMonitor] Error enviando WhatsApp: {e}", exc_info=True)

    except Exception as e:
        error_msg = str(e)
        complete_activity(activity["id"], status="error", error=error_msg)
        emit_event({
            "type": "activity_update",
            "agent_id": agent.id if agent else "fiscal_control",
            "agent_name": "Control Fiscal",
            "activity_id": activity["id"],
            "action": "Analisis fiscal proactivo",
            "status": "error",
            "error": error_msg,
        })

    return alerts_created


# ---- Monitor Loop ----

async def fiscal_monitor_loop(orchestrator):
    """
    Background task: pipeline fiscal proactivo.
    Ciclo: Recolectar SECOP -> Pre-filtro reglas -> Analisis LLM -> Alertas
    Intervalo: 30 minutos (configurable via FISCAL_MONITOR_INTERVAL)
    """
    logger.info("[FiscalMonitor] Pipeline fiscal iniciado")
    await asyncio.sleep(60)  # Espera inicial para que otros servicios arranquen
    _fiscal_state["running"] = True

    # Keep a rolling window of recent contracts for cross-referencing
    recent_window: list[dict] = []

    # Backoff exponencial ante fallos consecutivos.
    consecutive_errors = 0
    MAX_BACKOFF = 3600  # 1 hora tope

    while True:
        try:
            # Carga reglas vigentes (hot-reload si fiscal_rules.yaml cambió)
            rules = get_rules()
            monitor_cfg = rules["monitor"]
            max_window = monitor_cfg["rolling_window_size"]
            max_seen = monitor_cfg["dedup_cache_size"]
            analysis_every = monitor_cfg["analysis_every_n_cycles"]
            max_crit_alerts = monitor_cfg["max_critical_alerts_per_cycle"]
            max_med_alerts = monitor_cfg["max_medium_alerts_per_cycle"]

            _fiscal_state["cycle_count"] += 1
            cycle = _fiscal_state["cycle_count"]
            now = datetime.now(timezone.utc).isoformat()

            # Stage 1: Collect from all fiscal sources (SECOP I/II, PACO, SIIF, SPI, CHIP)
            new_contracts = await _collect_recent_contracts()
            new_contracts, dropped_dates = _filter_invalid_dates(new_contracts)
            if dropped_dates:
                logger.warning(
                    "[FiscalMonitor] Descartados %d contratos por fecha inválida "
                    "(futura >max_future_days o anterior a reject_pre_year)",
                    dropped_dates,
                )
            _fiscal_state["last_collection_run"] = now
            _fiscal_state["total_contracts_collected"] += len(new_contracts)

            # Save to storage (async variant — safe for background thread's own event loop)
            if new_contracts:
                try:
                    from storage.fiscal_storage import save_contracts_batch
                    await save_contracts_batch(new_contracts)
                except ImportError:
                    pass

                # Add to rolling window
                recent_window.extend(new_contracts)
                if len(recent_window) > max_window:
                    recent_window = recent_window[-max_window:]

                # Broadcast new contracts via SSE
                _broadcast_contracts(new_contracts)

            # Stage 2: Rule-based anomaly pre-filter
            flagged = _detect_anomalies(new_contracts, recent_window)
            _fiscal_state["total_flagged"] += len(flagged)

            # Persist anomaly flags back to storage
            if flagged:
                try:
                    from storage.fiscal_storage import update_contract_flags_batch_async
                    await update_contract_flags_batch_async(flagged)
                except (ImportError, Exception) as e:
                    logger.warning(f"[FiscalMonitor] No se pudieron persistir flags: {e}")

            # Generate alerts from rule-based flagged contracts.
            # Críticas: hasta 5 por ciclo. Medias: top 2 por ciclo (evita ruido
            # pero garantiza que fiscal_alerts no queda vacío en días normales).
            if flagged:
                try:
                    from storage.fiscal_storage import save_fiscal_alert_async
                    critical_flagged = [c for c in flagged if c.get("anomaly_severity") == "critica"]
                    medium_flagged = [c for c in flagged if c.get("anomaly_severity") == "media"]

                    targets = [(c, "critica") for c in critical_flagged[:max_crit_alerts]]
                    targets += [(c, "media") for c in medium_flagged[:max_med_alerts]]

                    for cf, sev in targets:
                        rule_alert = {
                            "id": uuid.uuid4().hex[:12],
                            "severity": sev,
                            "title": f"Anomalia {sev}: {cf.get('nombre_entidad', 'Entidad desconocida')}",
                            "description": f"Score {cf.get('anomaly_score', 0):.1f} — Flags: {', '.join(cf.get('anomaly_flags', [])[:4])}. Proveedor: {cf.get('proveedor_adjudicado', 'N/A')}. Valor: {cf.get('valor_del_contrato', 0)}",
                            "created_at": datetime.now(timezone.utc).isoformat(),
                            "source": "fiscal_rules",
                            "contracts": [cf.get("id_del_portafolio", cf.get("id", ""))],
                        }
                        await save_fiscal_alert_async(rule_alert)
                        _broadcast_alert(rule_alert)
                except Exception as e:
                    logger.error(f"[FiscalMonitor] Error generando alertas de reglas: {e}")

            logger.info(
                f"[FiscalMonitor] Ciclo {cycle}: "
                f"{len(new_contracts)} nuevos contratos, "
                f"{len(flagged)} sospechosos"
            )

            # Stage 3: LLM Analysis (every N cycles, only if flagged contracts exist)
            if cycle % analysis_every == 0 and flagged:
                _fiscal_state["last_analysis_run"] = now
                alerts = await _analyze_flagged(flagged, orchestrator)
                _fiscal_state["total_alerts"] += len(alerts)

            consecutive_errors = 0  # Ciclo exitoso: reset backoff
            sleep_time = FISCAL_MONITOR_INTERVAL

        except Exception as e:
            consecutive_errors += 1
            # Backoff exponencial: INTERVAL * 2^(errors-1), cap 1h
            sleep_time = min(MAX_BACKOFF, FISCAL_MONITOR_INTERVAL * (2 ** (consecutive_errors - 1)))
            logger.error(
                f"[FiscalMonitor] Error ciclo {_fiscal_state['cycle_count']} "
                f"(#{consecutive_errors} consecutivo, backoff={sleep_time}s): {e}",
                exc_info=True,
            )

        await asyncio.sleep(sleep_time)
