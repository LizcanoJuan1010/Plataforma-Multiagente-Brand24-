"""
Radar de Normas Oficiales (SUIN-Juriscol).

A diferencia del radar legal antiguo (handlers/legal_handler.py), que scrapea
NOTICIAS de Bing/Google News y las guarda como "normas" (no verificadas), este
módulo descubre normas REALES y OFICIALES desde el Sistema Único de Información
Normativa (SUIN-Juriscol, MinJusticia), publicado como dataset abierto en
datos.gov.co (Socrata `fiev-nid6`, ~88k normas).

Garantías:
- NO hay alucinación: solo se guardan normas que existen en el registro oficial.
- Cada norma trae `fuente_oficial` (URL al registro oficial Socrata, verificable).
- Se clasifican por especialidad jurídica (`rama`/`categoria`) usando la `materia`
  oficial de SUIN, y se ingieren al RAG local (salud_rag_chunks) etiquetadas por
  especialidad para que cada agente jurídico recupere solo lo suyo (kb_search).
- Solo normas `Vigente`.
"""
import logging

import httpx

from storage.legal_storage import save_norm, get_db, _COLLECTIONS

logger = logging.getLogger("paloma.legal_norm_radar")

# Dataset oficial SUIN-Juriscol en datos.gov.co (Socrata)
SUIN_RESOURCE = "fiev-nid6"
SUIN_BASE = f"https://www.datos.gov.co/resource/{SUIN_RESOURCE}.json"

# Clasificación materia/sector -> (categoria_RAG, agent_id especialista).
# Las categorías deben existir en CATEGORIAS_VALORES (features/salud/rag/service.py)
# y los agent_id en agents/legal/*.yaml.
_RAMAS: list[tuple[str, str, tuple[str, ...]]] = [
    ("constitucional", "legal_constitucional", ("constituc", "derechos fundament", "tutela", "habeas")),
    ("penal", "legal_penal", ("penal", "delito", "punib")),
    ("laboral", "legal_laboral", ("laboral", "trabajo", "seguridad social", "pension")),
    ("tributario", "legal_tributario", ("tribut", "impuesto", "renta", "iva", "aduan", "fiscal nacional")),
    ("ambiental", "legal_ambiental", ("ambient", "recursos naturales", "ecolog", "agua", "minero")),
    ("agrario_tierras", "legal_agrario_tierras", ("agrari", "tierras", "rural", "baldío", "restitución")),
    ("comercial", "legal_comercial_societario", ("comercial", "sociedad", "mercantil", "empresa", "insolvencia")),
    ("contratacion_estatal", "legal_contratacion_estatal", ("contrataci", "secop", "pliego", "licitaci")),
    ("electoral", "legal_electoral", ("electoral", "votaci", "elecciones", "partidos polít")),
    ("familia_menores", "legal_familia", ("familia", "matrimonio", "menor", "niñez", "adolescen", "alimentos")),
    ("civil", "legal_civil", ("civil", "obligaciones", "bienes", "sucesi", "contratos")),
    ("disciplinario", "legal_disciplinario", ("disciplinar",)),
    ("financiero_seguros", "legal_financiero_seguros", ("financ", "seguros", "banca", "valores", "salud", "eps")),
    ("propiedad_intelectual", "legal_propiedad_intelectual", ("propiedad intelectual", "derecho de autor", "patente", "datos personales")),
    ("urbanistico", "legal_urbanistico", ("urban", "ordenamiento territorial", "vivienda", "pot")),
    ("internacional", "legal_internacional", ("internacional", "tratado", "asuntos exteriores")),
    ("indigena_etnico", "legal_indigena_etnico", ("indígena", "étnic", "afro", "consulta previa")),
    ("competencia_consumidor", "legal_competencia_consumidor", ("competencia", "consumidor", "protección al usuario")),
    ("ddhh", "legal_dd_humanos", ("derechos humanos", "víctimas", "desplaz")),
    ("jep_transicional", "legal_jep_transicional", ("transicional", "posconflicto", "acuerdo de paz", "jep")),
    ("militar_policia", "legal_militar_policia", ("militar", "policía", "fuerzas armadas", "defensa nacional")),
    ("notarial_registral", "legal_notarial_registral", ("notarial", "registro público", "notari")),
    ("fiscal_control_juridico", "legal_fiscal_control", ("control fiscal", "contraloría", "responsabilidad fiscal")),
]
_DEFAULT_RAMA = ("administrativo", "legal_administrativo")


def _clean(v) -> str:
    """SUIN devuelve el string literal 'NULL' para campos vacíos."""
    s = (v or "").strip()
    return "" if s.upper() == "NULL" else s


def _classify(materia: str, sector: str, entidad: str) -> tuple[str, str]:
    blob = f"{materia} {sector} {entidad}".lower()
    for categoria, agent_id, keys in _RAMAS:
        if any(k in blob for k in keys):
            return categoria, agent_id
    return _DEFAULT_RAMA


def _ui_tipo(tipo_oficial: str) -> str:
    """Normaliza el tipo oficial al vocabulario del frontend de normas."""
    t = (tipo_oficial or "").lower()
    if "decreto" in t:
        return "decreto"
    if "ley" in t or "acto legislativo" in t:
        return "ley"
    if "sentencia" in t or t.startswith("auto"):
        return "sentencia"
    if "resoluci" in t:
        return "resolucion"
    if "acuerdo" in t:
        return "acuerdo"
    if "circular" in t or "directiva" in t:
        return "circular"
    return "norma"


def _official_url(tipo: str, numero: str, anio: str) -> str:
    """URL al registro OFICIAL (Socrata/MinJusticia) de la norma exacta. Verificable."""
    from urllib.parse import quote
    return (
        f"{SUIN_BASE}?tipo={quote(tipo)}&n_mero={quote(numero)}&a_o={quote(anio)}"
    )


async def _fetch_suin(year_from: int, limit: int) -> list[dict]:
    """Trae normas Vigentes desde SUIN, de los años más recientes hacia atrás."""
    params = {
        "$where": f"a_o >= '{year_from}' AND a_o != 'NULL' AND vigencia = 'Vigente'",
        "$order": "a_o DESC, n_mero DESC",
        "$limit": str(limit),
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.get(SUIN_BASE, params=params)
        r.raise_for_status()
        return r.json()


async def _ingest_to_rag(norm: dict, categoria: str, agent_id: str) -> None:
    """Ingiere la norma al RAG local clasificada por especialidad."""
    from features.salud.rag.service import RAGService

    titulo = norm["titulo"]
    texto = (
        f"{titulo}.\n"
        f"Tipo: {norm.get('tipo_norma')}. Número: {norm.get('numero')}. Año: {norm.get('anio')}.\n"
        f"Entidad expedidora: {norm.get('entidad')}.\n"
        f"Materia: {norm.get('materia')}.\n"
        f"Vigencia: {norm.get('vigencia')}.\n"
        f"Fuente oficial (SUIN-Juriscol): {norm.get('fuente_oficial')}\n"
    )
    await RAGService.upload_document(
        file_bytes=texto.encode("utf-8"),
        filename=f"{norm.get('tipo_norma','norma')}_{norm.get('numero')}_{norm.get('anio')}.txt".replace(" ", "_"),
        content_type="text/plain",
        titulo=titulo,
        descripcion=f"Norma oficial SUIN-Juriscol — {norm.get('materia','')}",
        categoria=categoria,
        tags=["norma_oficial", "suin", norm.get("tipo", "norma")],
        agentes=[agent_id, "legal_dispatcher"],
        subido_por="legal_norm_radar",
    )


async def sync_official_norms(year_from: int = 2024, limit: int = 50, ingest_rag: bool = True) -> dict:
    """
    Descubre normas oficiales nuevas (SUIN), las clasifica, las guarda como normas
    VERIFICADAS y las ingiere al RAG por especialidad. Idempotente: dedup por
    (tipo_norma, numero, anio).
    """
    try:
        raw = await _fetch_suin(year_from, limit)
    except Exception as e:
        logger.error(f"[NormRadar] fetch SUIN falló: {e}")
        return {"error": str(e), "fetched": 0, "saved": 0}

    db = get_db()
    coll = db[_COLLECTIONS["norms"]] if db is not None else None

    saved = rag_ok = skipped = 0
    seen: set[tuple] = set()

    for n in raw:
        tipo_of = _clean(n.get("tipo"))
        numero = _clean(n.get("n_mero"))
        anio = _clean(n.get("a_o"))
        # exige año numérico real (SUIN deja pasar filas con a_o='NULL' por el
        # comparador lexicográfico de Socrata).
        if not (tipo_of and numero and anio and anio.isdigit()):
            continue
        key = (tipo_of, numero, anio)
        if key in seen:
            continue
        seen.add(key)

        # Dedup contra lo ya guardado (no colisiona con las noticias legacy,
        # que no tienen tipo_norma/numero/anio).
        if coll is not None:
            try:
                if await coll.find_one({"tipo_norma": tipo_of, "numero": numero, "anio": anio}):
                    skipped += 1
                    continue
            except Exception:
                pass

        materia = _clean(n.get("materia")).replace("|", ", ").strip()
        sector = _clean(n.get("sector")).strip()
        entidad = _clean(n.get("entidad")).strip() or "Estado colombiano"
        categoria, agent_id = _classify(materia, sector, entidad)
        titulo_base = f"{tipo_of} {numero} de {anio}"
        fuente = _official_url(tipo_of, numero, anio)

        norm_doc = {
            "tipo": _ui_tipo(tipo_of),
            "tipo_norma": tipo_of,
            "numero": numero,
            "anio": anio,
            "titulo": f"{titulo_base}" + (f" — {materia[:90]}" if materia else ""),
            "entidad": entidad,
            "estado": "vigente",
            "vigencia": n.get("vigencia", "Vigente"),
            "materia": materia,
            "sector": sector,
            "rama": categoria,
            "relevancia": "media",
            "resumen_ia": (
                f"{titulo_base}. Expedida por {entidad}. "
                f"Materia: {materia or 'general'}. Estado: vigente (SUIN-Juriscol)."
            ),
            "impacto_campana": "",
            "enlace": fuente,
            "fuente_oficial": fuente,
            "verificado": True,
            "fuente": "SUIN-Juriscol (oficial)",
        }
        save_norm(norm_doc)
        saved += 1

        if ingest_rag:
            try:
                await _ingest_to_rag(norm_doc, categoria, agent_id)
                rag_ok += 1
            except Exception as e:
                logger.warning(f"[NormRadar] RAG ingest falló para {titulo_base}: {e}")

    result = {
        "fetched": len(raw),
        "saved": saved,
        "skipped_existing": skipped,
        "rag_ingested": rag_ok,
        "year_from": year_from,
    }
    logger.info(f"[NormRadar] sync oficial: {result}")
    return result
