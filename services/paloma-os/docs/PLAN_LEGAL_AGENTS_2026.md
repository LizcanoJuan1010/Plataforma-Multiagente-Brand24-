# Plan Maestro — Sistema de Agentes Jurídicos Especializados (PalomaOS Legal v2)

**Versión:** 1.1 — 2026-05-18 (integración Base de Conocimiento Universal)
**Autor:** Análisis profundo Claude Opus 4.7 (1M context)
**Alcance:** Arquitectura, corpus, RAG, agentes multiespecialidad, integración DeepSeek V4 Pro, hardening, fases.

**Cambios v1.1**: el módulo `/inteligencia/base-conocimiento` (que reutiliza el RAG de Salud como KB universal) se convierte en la **puerta de entrada oficial** para todos los libros de derecho que suba el usuario. Se añade Fase 0 (quick-win KB bridge, 2 días) que deja el sistema funcional con BM25 antes de la modernización. Se añade script de carga bulk vía SSH. Se documentan las tablas a tocar (`AGENTES_IA`, `CATEGORIAS`, `RAG_AGENTES`, `RAG_CATEGORIAS`).

---

## 0. Resumen ejecutivo

PalomaOS hoy tiene **un solo agente jurídico generalista** (`legal_agent.yaml`) orientado a derecho electoral y un *compliance checker* del CNE. Bueno para alertas RSS, insuficiente para razonamiento legal serio.

Este plan propone construir una **plataforma jurídica completa** con:

1. **24 agentes especializados** por rama del derecho colombiano (constitucional, penal, administrativo, tributario, laboral, electoral, contratación estatal, disciplinario, JEP, etc.).
2. **Corpus RAG jurídico colombiano propio** (~250 mil documentos: códigos, sentencias, conceptos, jurisprudencia) ingestado desde fuentes oficiales con scrapers dedicados.
3. **Pipeline de ingesta SOTA**: Docling para PDFs, chunking jerárquico por artículo, *Contextual Retrieval* (Anthropic 2024), embeddings BGE-M3 (denso+sparse), reranker BGE-v2-m3, hibridación RRF.
4. **Orquestación multi-agente legal**: Researcher → Drafter → Vigencia/Citator → Verifier → Silogismo, con DeepSeek V4 Pro (thinking enabled) para razonamiento profundo y V4 Flash para retrieval/draft.
5. **Grounding citacional**: cada afirmación legal liga a un `articulo_id` con cita verbatim validada por substring; *gate de vigencia* obligatorio antes de presentar cualquier norma.
6. **UI dedicada** `/juridico` con consulta a cualquier agente, exploración de corpus, gestión de casos, líneas jurisprudenciales y borradores de comunicaciones.

**Costo proyectado mensual** (corpus + queries): ~USD 80–150/mes para tráfico moderado (descrito en §13).
**Tiempo total estimado**: 6–8 semanas-persona, divididas en 8 fases (§14).

---

## 0.5. Integración con la Base de Conocimiento Universal (v1.1)

### Hallazgo de auditoría

El módulo `/inteligencia/base-conocimiento` (`frontend/src/app/inteligencia/base-conocimiento/page.tsx`) **no es independiente**: importa `@/lib/salud/rag-types`, `@/lib/salud/rag-api` y `@/components/salud/rag/*`, y consume el endpoint montado en `app.py:517`: `/api/salud/rag/*`. Las colecciones de respaldo son `salud_rag_documents`, `salud_rag_chunks`, `salud_rag_pending`, `salud_rag_sources`. El header de la página dice literalmente *"Sistema RAG universal para todos los agentes de IA"*.

Es decir: **ya existe una KB universal, multi-agente, con upload/análisis/scraping/búsqueda/chat, conectada por filtros `agente` + `categoria`**. Lo único que faltan son tres piezas:

1. La lista `AGENTES_IA` (`features/salud/rag/service.py:81-93`) y su par en frontend `RAG_AGENTES` (`frontend/src/lib/salud/rag-types.ts`) — tiene `legal_agent` singular, no las 24 especialidades.
2. La lista `CATEGORIAS` (`service.py:120-135`) — tiene `legislacion` plana, no las ~10 ramas necesarias para filtrar libros por especialidad.
3. **No existe una tool puente que permita al agente legal consultar `salud_rag_chunks`**. Verificación: `grep -nE "salud_rag_chunks|RAGService\.search" core/tools.py` → vacío. Hoy los agentes solo "ven" la KB cuando explícitamente se inyecta `get_context_for_chat` en el preámbulo de salud, no en el orquestador general.

### Diseño de integración (estrategia de dos vías)

**Vía 1 — Libros y doctrina sube el usuario**: van por la KB universal existente.
- UI: `/inteligencia/base-conocimiento` (Subir Documento)
- API: `POST /api/salud/rag/documentos/upload` (multipart)
- SSH/bulk: `scripts/bulk_upload_legal_books.py` (nuevo, §17.4) — recorre un directorio y dispara N uploads paralelos con detección de categoría/agente desde el nombre del archivo.
- Mongo destino: `salud_rag_documents` + `salud_rag_chunks`
- Tagging: `agentes=[<lista de IDs legal_*>]`, `categoria=<rama>`, `tags=[<libre>]`

**Vía 2 — Corpus oficial scrapeado**: códigos, leyes, sentencias, conceptos — no van por la KB del usuario porque necesitan estructura jurídica (jerarquía artículo, vigencia, magistrado, ratio decidendi) que el chunker plano del salud-RAG no preserva. Van a colecciones dedicadas (`legal_articulos`, `legal_sentencias`, `legal_conceptos`, etc., §7) ingestadas por scrapers (§5).

**Búsqueda unificada**: el tool `legal_rag_query` (§6.3) consulta **ambas vías** y fusiona resultados con flag `fuente_tipo: doctrina_usuario | norma_oficial | jurisprudencia_oficial | concepto_oficial`. Cada cita en la respuesta indica origen → el usuario sabe si una afirmación viene de un libro que él subió o de la fuente oficial scrapeada.

### Diagrama
```
        Subida de libros                           Scraping oficial (workers)
              │                                              │
              ▼                                              ▼
   ┌──────────────────────┐                    ┌─────────────────────────┐
   │  /inteligencia/      │                    │  legal_scrapers/        │
   │  base-conocimiento   │                    │   senado, corteconst,   │
   │  + SSH bulk script   │                    │   consejoestado, DIAN,  │
   └──────────────────────┘                    │   procuraduria, JEP...  │
              │                                └─────────────────────────┘
              ▼                                              │
   ┌──────────────────────┐                                  ▼
   │ POST /api/salud/rag  │                    ┌─────────────────────────┐
   │  /documentos/upload  │                    │ Legal pipeline:         │
   └──────────────────────┘                    │  Docling → estructurar  │
              │                                │  → chunker jerárquico   │
              ▼                                │  → contextual prefix    │
   ┌──────────────────────┐                    │  → embed BGE-M3         │
   │ salud_rag_documents  │                    └─────────────────────────┘
   │ salud_rag_chunks     │                                  │
   │ (+ embeddings v2)    │                                  ▼
   └──────────────────────┘                    ┌─────────────────────────┐
              │                                │ legal_articulos         │
              │                                │ legal_sentencias        │
              │                                │ legal_conceptos         │
              │                                │ legal_chunks            │
              │                                │ legal_vigencias         │
              │                                │ legal_concordancias     │
              │                                └─────────────────────────┘
              │                                              │
              └──────────────┬───────────────────────────────┘
                             ▼
                ┌──────────────────────────┐
                │ Tool: legal_rag_query    │
                │  - kb_search             │  (vía 1: doctrina usuario)
                │  - code_search_articulo  │  (vía 2: códigos oficiales)
                │  - jurisprudencia_search │  (vía 2: sentencias)
                │  - concepto_search       │  (vía 2: conceptos)
                │  Fusión RRF + reranker   │
                │  Tag fuente_tipo en cada │
                │  resultado               │
                └──────────────────────────┘
                             │
                             ▼
                ┌──────────────────────────┐
                │   Agentes legales        │
                │   (24 especialidades)    │
                └──────────────────────────┘
```

### Categorías nuevas en la KB universal (CATEGORIAS)

Agregar a `features/salud/rag/service.py:120-135` (y reflejar en `frontend/src/lib/salud/rag-types.ts`):

```python
# Bloque legal — categorías por rama (para filtrar libros)
{"valor": "constitucional",        "etiqueta": "Derecho Constitucional"},
{"valor": "penal",                 "etiqueta": "Derecho Penal"},
{"valor": "civil",                 "etiqueta": "Derecho Civil"},
{"valor": "comercial",             "etiqueta": "Derecho Comercial y Societario"},
{"valor": "administrativo",        "etiqueta": "Derecho Administrativo"},
{"valor": "tributario",            "etiqueta": "Derecho Tributario"},
{"valor": "laboral",               "etiqueta": "Derecho Laboral"},
{"valor": "electoral",             "etiqueta": "Derecho Electoral"},
{"valor": "contratacion_estatal",  "etiqueta": "Contratación Estatal"},
{"valor": "disciplinario",         "etiqueta": "Derecho Disciplinario"},
{"valor": "ambiental",             "etiqueta": "Derecho Ambiental"},
{"valor": "indigena_etnico",       "etiqueta": "Étnico / Consulta Previa"},
{"valor": "internacional",         "etiqueta": "Derecho Internacional"},
{"valor": "familia_menores",       "etiqueta": "Familia y Menores"},
{"valor": "ddhh",                  "etiqueta": "Derechos Humanos"},
{"valor": "jep_transicional",      "etiqueta": "Justicia Transicional"},
{"valor": "competencia_consumidor","etiqueta": "Competencia y Consumidor"},
{"valor": "financiero_seguros",    "etiqueta": "Financiero y Seguros"},
{"valor": "propiedad_intelectual", "etiqueta": "PI y Datos Personales"},
{"valor": "agrario_tierras",       "etiqueta": "Agrario y Tierras"},
{"valor": "urbanistico",           "etiqueta": "Urbanístico"},
{"valor": "militar_policia",       "etiqueta": "Militar y Policía"},
{"valor": "notarial_registral",    "etiqueta": "Notarial y Registral"},
{"valor": "fiscal_control",        "etiqueta": "Control Fiscal"},
{"valor": "jurisprudencia",        "etiqueta": "Jurisprudencia (sentencias)"},
{"valor": "doctrina_juridica",     "etiqueta": "Doctrina (libros, comentarios)"},
{"valor": "codigo_norma",          "etiqueta": "Código / Norma"},
```

La categoría `legislacion` se mantiene como compatibilidad (alias de `codigo_norma`).

### Agentes nuevos en la KB universal (AGENTES_IA)

Agregar a `features/salud/rag/service.py:81-93` (y `RAG_AGENTES` en frontend) — 24 entradas correspondientes a los IDs del §3 + 1 coordinador (`legal_dispatcher`):

```python
{"codigo": "legal_dispatcher",            "nombre": "Mesa de Reparto Jurídica",       "icono": "split-square",     "color": "#7C3AED"},
{"codigo": "legal_constitucional",        "nombre": "Constitucionalista",              "icono": "landmark",         "color": "#7C3AED"},
{"codigo": "legal_electoral",             "nombre": "Especialista Electoral",          "icono": "vote",             "color": "#7C3AED"},
{"codigo": "legal_contratacion_estatal",  "nombre": "Contratación Estatal",            "icono": "file-signature",   "color": "#7C3AED"},
{"codigo": "legal_disciplinario",         "nombre": "Disciplinario",                   "icono": "shield-alert",     "color": "#7C3AED"},
{"codigo": "legal_penal",                 "nombre": "Penalista",                       "icono": "gavel",            "color": "#7C3AED"},
{"codigo": "legal_administrativo",        "nombre": "Administrativista",               "icono": "building-2",       "color": "#7C3AED"},
{"codigo": "legal_fiscal_control",        "nombre": "Control Fiscal",                  "icono": "wallet",           "color": "#7C3AED"},
{"codigo": "legal_jep_transicional",      "nombre": "Justicia Transicional",           "icono": "scale",            "color": "#7C3AED"},
{"codigo": "legal_dd_humanos",            "nombre": "Derechos Humanos",                "icono": "users-round",      "color": "#7C3AED"},
{"codigo": "legal_tributario",            "nombre": "Tributarista",                    "icono": "percent",          "color": "#7C3AED"},
{"codigo": "legal_laboral",               "nombre": "Laboralista",                     "icono": "briefcase",        "color": "#7C3AED"},
{"codigo": "legal_ambiental",             "nombre": "Ambientalista",                   "icono": "leaf",             "color": "#7C3AED"},
{"codigo": "legal_indigena_etnico",       "nombre": "Étnico / Consulta Previa",        "icono": "globe",            "color": "#7C3AED"},
{"codigo": "legal_internacional",         "nombre": "Internacionalista",               "icono": "world",            "color": "#7C3AED"},
{"codigo": "legal_familia",               "nombre": "Familia y Menores",               "icono": "heart-handshake",  "color": "#7C3AED"},
{"codigo": "legal_civil",                 "nombre": "Civilista",                       "icono": "book",             "color": "#7C3AED"},
{"codigo": "legal_comercial_societario",  "nombre": "Comercial y Sociedades",          "icono": "building",         "color": "#7C3AED"},
{"codigo": "legal_competencia_consumidor","nombre": "Competencia y Consumidor",        "icono": "shopping-cart",    "color": "#7C3AED"},
{"codigo": "legal_financiero_seguros",    "nombre": "Financiero y Seguros",            "icono": "shield-check",     "color": "#7C3AED"},
{"codigo": "legal_propiedad_intelectual", "nombre": "PI y Datos Personales",           "icono": "key",              "color": "#7C3AED"},
{"codigo": "legal_agrario_tierras",       "nombre": "Agrario y Tierras",               "icono": "tractor",          "color": "#7C3AED"},
{"codigo": "legal_urbanistico",           "nombre": "Urbanístico",                     "icono": "buildings",        "color": "#7C3AED"},
{"codigo": "legal_militar_policia",       "nombre": "Militar y Policía",               "icono": "shield",           "color": "#7C3AED"},
{"codigo": "legal_notarial_registral",    "nombre": "Notarial y Registral",            "icono": "stamp",            "color": "#7C3AED"},
```

(Iconos verificados: lucide-react soporta todos los listados; algunos pueden requerir fallback al genérico `scale` si no existe en la versión instalada — el componente RAG_AGENTES en frontend ya gestiona el fallback con un mapa.)

### Tool puente nueva: `kb_search`

Implementación en `core/tools.py` (§17.4 muestra el snippet completo). Firma:

```python
async def _kb_search(arguments: dict, *, calling_agent_id: str | None = None) -> str:
    """Busca en la Base de Conocimiento Universal (libros, doctrina, sub-idos).
    Filtra automáticamente por agente que llama (si no se especifica argumento).
    """
    query = arguments.get("query", "")
    agente = arguments.get("agente") or calling_agent_id
    categoria = arguments.get("categoria")
    limit = min(int(arguments.get("limit", 8)), 20)
    chunks = await RAGService.search_chunks(query, categoria=categoria, agente=agente, limit=limit)
    # Formatear como Markdown citable (id, doc_titulo, texto, relevance)
    return _format_kb_chunks(chunks)
```

Para inyectar `calling_agent_id` necesitamos pequeño cambio en `core/agents.py::_run_tools` — pasar `agent.id` al despachador `call_tool(name, args, ctx={"agent_id": agent.id})`. (Ya existe un patrón similar para `roles_context`; ver §17.4.)

La tool se agrega a la lista `tools:` de cada YAML legal (§3 actualizado). En el system prompt del agente queda:

> Tienes acceso al tool `kb_search(query, categoria?, agente?, limit?)`. Úsalo SIEMPRE como primer paso para consultar libros y doctrina que el equipo ha cargado. Por defecto busca en TUS materiales (filtrado por tu ID de agente); pasa `agente="todos"` solo si la consulta excede tu especialidad.

### Tabla de cambios concretos (esta sección genera el quick-win de Fase 0)

| Archivo | Cambio |
|---|---|
| `services/paloma-os/features/salud/rag/service.py:81-93` | Agregar 25 entradas a `AGENTES_IA` |
| `services/paloma-os/features/salud/rag/service.py:120-135` | Agregar 27 entradas a `CATEGORIAS` |
| `services/paloma-os/core/tools.py` | Implementar `_kb_search`, registrar en `TOOLS_REGISTRY` y `_TOOL_SCHEMA` |
| `services/paloma-os/core/agents.py:_run_tools` | Pasar `agent.id` en contexto al `call_tool` |
| `services/paloma-os/agents/legal/*.yaml` (nuevos) | 25 YAMLs (1 dispatcher + 24 especialidades) |
| `services/paloma-os/core/agents.py:load_agents` (línea ~154) | Cambiar `glob("*.yaml")` a `rglob("*.yaml")` para incluir subdirectorio `legal/` |
| `services/paloma-os/core/llm_router.py` | Agregar `LEGAL_AGENTS` set + `call_legal_llm` (V4 Pro + thinking) |
| `services/paloma-os/scripts/bulk_upload_legal_books.py` (nuevo) | Script SSH para upload masivo de PDFs |
| `frontend/src/lib/salud/rag-types.ts` | Agregar 25 entradas a `RAG_AGENTES` + 27 a `RAG_CATEGORIAS` |

---

## 1. Estado actual del sistema (auditoría)

### 1.1 Lo que ya existe
| Componente | Archivo | Estado |
|---|---|---|
| Agente Jurídico | `agents/legal_agent.yaml` | Genérico, foco electoral. Sin RAG verdadero, sin tools de codigo/sentencia |
| Compliance CNE | `agents/legal_compliance_checker.yaml` | Verifica contenido vs Ley 996/1475; lee `docs/normativa_cne/` por archivo |
| Monitor RSS legal | `handlers/legal_handler.py` | Bing News + DDG por keywords, clasificación LLM, almacena alertas |
| Storage legal | `storage/legal_storage.py` | JSON fallback + Mongo (alerts, norms, cases) |
| Tools legales | `core/tools.py:4169-4199` | `legal_search`, `legal_get_alerts`, `legal_risk_summary`, `legal_draft_communication`, `legal_case_status` |
| Directorio corpus | `legal_data/` | **Vacío** — listo para llenar |
| Patrón RAG reutilizable | `features/salud/rag/{service,chunker,text_extractor}.py` | Mongo text search + GridFS + chunking simple |
| LLM router | `core/llm_router.py` | Default DeepSeek V4 Flash; preparado para Anthropic/Google si hay API keys |
| Modelo | `MODEL_NAME=deepseek-v4-flash` en `.env.production` | Wrapper thinking-toggle en `_call_llm` (memoria DeepSeek migration) |

### 1.2 Brechas críticas (qué NO existe y se necesita)
- **No hay corpus jurídico real.** Marco normativo se inyecta como `.txt` plano dentro de prompts. Imposible escalar a 24 especialidades.
- **No hay retrieval semántico.** Búsqueda actual: `MongoDB $text` (BM25 mínimo), sin embeddings ni reranker.
- **No hay grounding citacional.** Las respuestas pueden inventar números de sentencia/artículos sin validación.
- **No hay control de vigencia.** Riesgo crítico: citar normas derogadas como vigentes.
- **No se usa DeepSeek V4 Pro / thinking** para razonamiento legal — todo se hace con V4 Flash.
- **No hay parser de PDFs jurídicos** (Docling/MinerU). El `text_extractor.py` actual es genérico.
- **No hay especialización**: un único `legal_agent` cubre 25 ramas distintas con calidad uniforme baja.

---

## 2. Arquitectura objetivo (vista panorámica)

```
                   ┌──────────────────────────────────────────────┐
                   │                  Frontend                    │
                   │  /juridico  →  agentes • corpus • casos      │
                   │  /chat       (juridico = dominio dedicado)   │
                   └──────────────────────────────────────────────┘
                                        │
                                        ▼
                   ┌──────────────────────────────────────────────┐
                   │           Orquestador Multi-Agente            │
                   │ Triage → Researcher → Drafter → Vigencia →    │
                   │ Verifier → Silogismo                          │
                   └──────────────────────────────────────────────┘
                          │                            │
                          ▼                            ▼
        ┌─────────────────────────────┐   ┌─────────────────────────────┐
        │   Tools Jurídicos (16+)     │   │   LLM Layer                 │
        │ • code_search_articulo      │   │ • DeepSeek V4 Pro  (thinking│
        │ • jurisprudencia_search     │   │   enabled, reasoning)       │
        │ • sentencia_get             │   │ • DeepSeek V4 Flash         │
        │ • check_vigencia            │   │   (retrieval, draft, verify)│
        │ • find_concordancias        │   │ • Modo escalación adaptativo│
        │ • line_jurisprudencial      │   └─────────────────────────────┘
        │ • doctrina_search           │
        │ • compute_terminos          │   ┌─────────────────────────────┐
        │ • draft_*                   │   │   Embeddings + Reranker     │
        │ • verify_quote_substring    │   │ • BGE-M3 (denso+sparse)     │
        │ ...                         │   │ • BGE-reranker-v2-m3        │
        └─────────────────────────────┘   └─────────────────────────────┘
                          │                            │
                          ▼                            ▼
                   ┌──────────────────────────────────────────────┐
                   │     Capa de Retrieval Híbrida (RRF)          │
                   │  MongoDB Atlas Vector Search                 │
                   │  + Mongo $search (BM25) + sparse posting     │
                   └──────────────────────────────────────────────┘
                                        │
                                        ▼
                   ┌──────────────────────────────────────────────┐
                   │     MongoDB — Colecciones Legales            │
                   │  legal_codigos, legal_articulos,             │
                   │  legal_sentencias, legal_conceptos,          │
                   │  legal_doctrina, legal_vigencias,            │
                   │  legal_concordancias, legal_chunks,          │
                   │  legal_casos, legal_borradores,              │
                   │  legal_taxonomy                              │
                   └──────────────────────────────────────────────┘
                                        ▲
                                        │
                   ┌──────────────────────────────────────────────┐
                   │     Pipeline de Ingesta (workers)            │
                   │ Scrapers oficiales → Docling/MinerU →        │
                   │ Normalizador → Chunker jerárquico →          │
                   │ Contextual Retrieval prefix →                │
                   │ Embeddings → Mongo                           │
                   └──────────────────────────────────────────────┘
```

---

## 3. Catálogo de agentes (24 especialidades)

Cada agente es un YAML en `agents/legal/` con prompt especializado, lista de tools, KB filtrado por `rama`, y `temperature=0.15-0.2` (rigor).

### Tier 1 — Críticos para campaña (semana 1-3)
| ID | Nombre | Rama | Uso típico |
|---|---|---|---|
| `legal_constitucional` | Constitucionalista | Derecho constitucional | Tutelas, control constitucionalidad, bloque de constitucionalidad |
| `legal_electoral` | Especialista Electoral | Electoral / CNE | Topes, propaganda, garantías, demandas de nulidad |
| `legal_contratacion_estatal` | Contratación Estatal | Ley 80/2014, 1150, 2069 | Procesos SECOP, inhabilidades, cláusulas |
| `legal_disciplinario` | Disciplinario | Ley 1952/2019, CDU | Procuraduría, faltas, sanciones |
| `legal_penal` | Penalista | Código Penal, CPP | Denuncias, querella, defensa, delitos electorales |
| `legal_administrativo` | Administrativista | Ley 1437/2011 (CPACA) | Actos administrativos, peticiones, recursos |
| `legal_fiscal_control` | Control Fiscal | Ley 1474, 610 | CGR, responsabilidad fiscal, hallazgos |
| `legal_jep_transicional` | Justicia Transicional | JEP, Ley 1820 | Macrocasos, beneficios, comparecientes |
| `legal_dd_humanos` | Derechos Humanos | CIDH, Corte IDH, bloque | Protección, medidas cautelares, sistema interamericano |

### Tier 2 — Gobernanza / día a día (semana 3-5)
| ID | Nombre | Rama |
|---|---|---|
| `legal_tributario` | Tributarista | Estatuto Tributario, DIAN |
| `legal_laboral` | Laboralista | CST, seguridad social |
| `legal_ambiental` | Ambientalista | Ley 99, decretos, licencias ambientales |
| `legal_indigena_etnico` | Étnico / Consulta Previa | Convenio 169, T-129/11, Decreto 1320 |
| `legal_internacional` | Internacionalista | Tratados, derecho internacional público y privado |
| `legal_familia` | Familia y Menores | Ley 1098 (CIA), Código General del Proceso (familia) |

### Tier 3 — Especialidades complementarias (semana 5-7)
| ID | Nombre | Rama |
|---|---|---|
| `legal_civil` | Civilista | Código Civil, CGP |
| `legal_comercial_societario` | Comercial / Sociedades | C.Co., Ley 222, 1258 (SAS) |
| `legal_competencia_consumidor` | Competencia y Consumidor | SIC, Ley 1480 |
| `legal_financiero_seguros` | Financiero y Seguros | EOSF, Superfinanciera, contrato de seguro |
| `legal_propiedad_intelectual` | PI / Datos personales | Decisión 486 CAN, Ley 1581 |
| `legal_agrario_tierras` | Agrario y Tierras | Ley 160, restitución, ANT |
| `legal_urbanistico` | Urbanístico | Ley 388, POT |
| `legal_militar_policia` | Militar y Policía | JPM, Código Disciplinario Militar |
| `legal_notarial_registral` | Notarial y Registral | Decretos 960, 2148; SNR |

### Agente coordinador
| ID | Nombre | Rol |
|---|---|---|
| `legal_dispatcher` | Mesa de Reparto Jurídica | Recibe consulta, clasifica rama, enruta al especialista, agrega cross-rama si aplica |

**Convención YAML por agente**:
```yaml
id: legal_<rama>
division: juridico_legal
agent_type: critical
temperature: 0.15
preferred_model: "deepseek-v4-pro"          # NUEVO campo
thinking_mode: "auto"                        # auto | enabled | disabled
rag_categories: ["<rama>", "constitucional"] # filtrado de corpus
tools:
  - code_search_articulo
  - jurisprudencia_search
  - check_vigencia
  - find_concordancias
  - line_jurisprudencial
  - doctrina_search
  - compute_terminos
  - draft_comunicacion
  - verify_quote
  - web_search
  - generate_report
restrictions: |
  1. NUNCA citar artículo sin verificar vigencia con check_vigencia
  2. NUNCA presentar como vinculante una sentencia T sin verificar línea jurisprudencial
  3. Toda cita debe incluir texto verbatim entre comillas
  4. Distinguir ratio decidendi vs obiter dicta en sentencias C
  5. Aclarar siempre: "orientación preliminar; requiere validación de abogado"
output_format: |
  ### CONSULTA — [rama]
  #### Síntesis (3 líneas)
  #### Marco normativo aplicable
  - Norma | Artículo | Vigencia | Cita verbatim
  #### Jurisprudencia relevante
  - Sentencia | Magistrado P. | Ratio decidendi | Aplicación al caso
  #### Análisis (silogismo: premisa mayor → premisa menor → conclusión)
  #### Riesgos y recomendaciones
  #### Advertencia
```

---

## 4. Corpus jurídico colombiano (fuentes y prioridades)

### 4.1 Mapa de fuentes oficiales

| Fuente | URL | Tipo | Prioridad | Volumen aprox. |
|---|---|---|---|---|
| **Secretaría del Senado** | `secretariasenado.gov.co/senado/basedoc` | Códigos + leyes con concordancias hipervinculadas | P0 | ~50K artículos vivos |
| **Corte Constitucional — Relatoría** | `corteconstitucional.gov.co/relatoria` | Sentencias C, T, SU 1992→ | P0 | ~35K sentencias |
| **SUIN-Juriscol** | `suin-juriscol.gov.co` | Normograma consolidado, vigencias | P0 | ~200K registros |
| **Consejo de Estado — Relatoría** | `consejodeestado.gov.co` | Jurisprudencia contencioso-administrativa | P0 | ~80K decisiones |
| **Corte Suprema de Justicia** | `cortesuprema.gov.co` | Civil, penal, laboral | P1 | ~60K sentencias |
| **Función Pública — Gestor Normativo** | `funcionpublica.gov.co/eva/gestornormativo` | Conceptos administrativos y disciplinarios | P1 | ~20K conceptos |
| **DIAN — Normatividad** | `dian.gov.co/normatividad` | Conceptos tributarios + doctrina | P1 | ~15K conceptos |
| **CNE** | `cne.gov.co` | Resoluciones, circulares | P0 (campaña) | ~5K resoluciones |
| **Procuraduría** | `procuraduria.gov.co` | Conceptos, instrucciones | P1 | ~10K |
| **Contraloría General** | `contraloria.gov.co` | Conceptos, hallazgos relevantes | P2 | ~5K |
| **JEP** | `jep.gov.co` | Autos y resoluciones macrocasos | P1 | ~3K |
| **Diario Oficial / Imprenta** | `imprenta.gov.co` | Promulgación oficial (PDFs) | P0 | índice 2000→ |
| **Gaceta del Congreso** | `gaceta.congreso.gov.co` | Trámite legislativo + exposición motivos | P2 | ~30K gacetas |
| **Superintendencias (SIC, SuperSoc, Superfinanciera, Supersalud, Supertransporte)** | varios | Conceptos sectoriales | P2 | ~30K combinado |
| **Rama Judicial — Relatorías Tribunales** | `ramajudicial.gov.co` | Tribunales superiores | P2 | uneven |

### 4.2 Datasets externos
- **Hugging Face `joelniklaus/Multi_Legal_Pile`** — porción ES (España/MX/AR, Colombia escaso).
- **Hugging Face `PlanTL-GOB-ES/RoBERTalex`** — embeddings base ES legal.
- **Doctrina (libros)**: el usuario puede subir manualmente PDFs de libros vía pipeline `legal_upload_book` (ver §6.5) y se procesan con consentimiento del compliance officer.

### 4.3 Política de actualización
- **Códigos vigentes (Senado)**: re-scrape **semanal** con hash check por artículo → si cambia, marca `vigente=false` el anterior y crea nueva versión.
- **Sentencias nuevas (Corte Const., Consejo, Suprema)**: scrape **diario** (cron 02:00 COT) de nuevos números del año en curso.
- **DIAN, Procuraduría, CNE**: **bi-semanal**.
- **Tabla `legal_ingest_runs`**: registro por scraper con `last_run`, `docs_new`, `docs_updated`, `errors`.

---

## 5. Pipeline de ingesta

### 5.1 Etapas

```
[Scraper] → [Normalizer] → [Parser/Docling] → [Structurer] → 
[Chunker jerárquico] → [Contextual prefix LLM] → [Embedder BGE-M3] → 
[Mongo (docs+chunks+vectors)]
```

### 5.2 Detalle por etapa

**(a) Scrapers** (`workers/legal_scrapers/`)
- `senado_scraper.py` — iterar índice de leyes; cada artículo es un node; conserva el árbol Título→Capítulo→Sección→Artículo→Parágrafo→Inciso.
- `corteconst_scraper.py` — listar año/letra (C/T/SU), descargar HTML, extraer secciones canónicas (Antecedentes / Consideraciones / Decisión / Salvamentos).
- `suin_scraper.py` — para cada norma resuelve "vigencia" oficial (¡crítico!).
- `consejoestado_scraper.py`, `cortesuprema_scraper.py`, `cne_scraper.py`, `dian_scraper.py`, `procuraduria_scraper.py`, `jep_scraper.py`.
- Cada scraper hereda de `BaseLegalScraper` con: rate-limit (1 req/s default), User-Agent identificable, retry-with-backoff, dedupe por URL+hash.
- Salida intermedia: JSON normalizado `{fuente, tipo, numero, año, jerarquía, url, fecha_publicacion, fecha_descarga, hash, contenido_raw}`.

**(b) Parser de PDFs**
- **Docling** (IBM, OSS) como primario — preserva estructura, tablas, orden de lectura, OCR vía EasyOCR/Tesseract `spa`.
- **MinerU** como fallback cuando Docling score < umbral.
- Para escaneados antiguos: PaddleOCR multilingüe.
- Wrapper: `core/legal_parser.py::parse_legal_pdf(bytes) → {markdown, tables, metadata}`.

**(c) Estructurador (`workers/legal_structurer.py`)**
- Para **códigos/leyes**: regex jerárquica `(TÍTULO|CAPÍTULO|SECCIÓN|ARTÍCULO|PARÁGRAFO)` produce árbol. Cada `Artículo N°` se almacena como entidad atómica con `parent_path`.
- Para **sentencias**: detector de secciones por encabezados estándar ("II. CONSIDERACIONES", "III. DECISIÓN"). Extrae además `magistrado_ponente`, `expediente`, `accionante`, `accionado`, `tema`, `decisión`.
- Para **conceptos**: extrae `radicado`, `consultante`, `tesis`, `fundamento`.

**(d) Chunker jerárquico** (`core/legal_chunker.py`)
- **Códigos**: el artículo es la unidad atómica. Si el artículo > 1200 tokens, sub-chunk por parágrafo/inciso preservando metadata. Si < 250 tokens, fusionar con artículos hermanos hasta 800 tokens *manteniendo `articulo_principal`*.
- **Sentencias**: split de la sección "CONSIDERACIONES" en chunks de 1000 tokens con 150 de overlap, manteniendo el resto (Antecedentes/Decisión/Salvamentos) como chunks separados con tag `tipo_seccion`.
- **Conceptos**: 1 chunk por concepto (suelen ser 1–3 páginas).

**(e) Contextual Retrieval (Anthropic 2024)**
Para cada chunk, una llamada a DeepSeek V4 Flash genera un prefijo de 50-100 tokens:
> "Este fragmento pertenece a la Ley 1437 de 2011 (CPACA), Título III, Capítulo I, Artículo 56 sobre notificaciones electrónicas..."

El prefijo se **prepende al chunk antes de embeber** (mejora retrieval ~35% según Anthropic, ~67% combinado con hybrid+rerank). Costo: ~$0.0001/chunk → corpus completo (~2M chunks) ≈ USD 200 indexación inicial, cacheable.

**(f) Embedder**
- **BGE-M3** (BAAI) self-hosted en `bge-m3` container (vía `text-embeddings-inference` de HuggingFace o `infinity`). 4GB VRAM, runs on CPU si no hay GPU pero ~10× más lento.
- Produce simultáneamente: vector denso 1024-d + sparse `{token_id: weight}`.
- Batched: 32 chunks/lote.
- Almacenamiento Mongo: vector denso en campo `embedding` (Atlas Vector Search), sparse como `sparse_emb: {token_id: weight}`.

**(g) Ingesta a Mongo**
- Colecciones (esquemas en §7).
- Idempotencia: hash del contenido normalizado evita re-ingesta.
- Cada documento referencia su `legal_articulo_id`/`legal_sentencia_id` raíz para retrieval expandido.

### 5.3 Worker dedicado
`workers/legal_ingest_worker.py` — coordina scrapers en *schedules* declarados por fuente, escribe a `legal_ingest_runs`, dispara alertas si falla 2× seguidas. Reusa patrón de `workers/interview_scanner.py`.

---

## 6. Capa de retrieval (RAG legal)

### 6.1 Diseño
- **Híbrido denso + sparse** con **Reciprocal Rank Fusion (RRF)**:
  - Top-100 por dense cosine
  - Top-100 por sparse (BM25-equivalente vía dot product de sparse vectors)
  - Fusión RRF (k=60)
  - Top-50 entran al reranker
- **Reranker**: **BGE-reranker-v2-m3** self-hosted (8K context multilingüe) → top-8 finales.
- **Filtros pre-retrieval** (forzosos):
  - `rama` (cuando el agente está especializado)
  - `vigente=true` (a menos que la consulta sea histórica)
  - `tipo` (codigo | sentencia | concepto | doctrina)
  - `año >= consulta_corte_temporal`
- **Filtros post-retrieval**:
  - `check_vigencia` para cada norma final → si derogada, anota o sustituye por la vigente.

### 6.2 Implementación incremental
Para no introducir Qdrant/Weaviate al inicio:
1. **Fase 1**: usar `MongoDB $text` (BM25 nativo) + filtros estructurales. Sin embeddings.
2. **Fase 2**: añadir Atlas Vector Search (Mongo nativo) + BGE-M3 denso.
3. **Fase 3**: añadir sparse en Mongo (campo dict, ranking en Python).
4. **Fase 4 (opcional)**: si > 5M chunks o p95 > 1.5s, mover a Qdrant en sidecar.

### 6.3 Tools de retrieval (nuevas)

| Tool | Descripción |
|---|---|
| `code_search_articulo(norma, articulo)` | Lookup directo por número. Retorna el artículo + concordancias + vigencia. |
| `code_search_text(query, codigo?, rama?)` | Búsqueda semántica en códigos/leyes. |
| `jurisprudencia_search(query, corte?, año_desde?, año_hasta?, tipo?)` | Búsqueda semántica en sentencias. |
| `sentencia_get(numero)` | Lookup directo (ej. "C-355 de 2006"). Retorna estructura completa. |
| `find_sentencias_citing(norma_id)` | Sentencias que citan una norma. |
| `line_jurisprudencial(tema)` | Construye la *línea jurisprudencial* con sentencias hito (hito, modulación, consolidación). |
| `check_vigencia(norma_id, fecha?)` | ¿Está vigente la norma en la fecha dada? Si no, devuelve derogatoria. |
| `find_concordancias(articulo_id)` | Artículos que citan o son citados. |
| `find_modifications(norma_id)` | Modificaciones históricas de la norma. |
| `doctrina_search(query, rama?)` | Búsqueda en libros/doctrina cargada. |
| `compute_terminos(fecha_inicio, dias, tipo?)` | Cálculo de términos procesales (hábiles/calendario). |
| `verify_quote(text, source_id)` | Validación verbatim: el texto debe ser substring exacto del documento citado. |
| `consulta_dian(numero_concepto)` | Concepto DIAN directo. |
| `find_inhabilidades(persona_o_nit)` | Cross-rama: CGR + Procuraduría + SECOP + judicial. |
| `legal_rag_query(pregunta, rama?)` | Wrapper end-to-end (Researcher integrado) que retorna respuesta con citas estructuradas. |
| `draft_<tipo>` | Plantillas: tutela, derecho_peticion, denuncia, queja_disciplinaria, demanda_electoral, accion_popular, accion_cumplimiento, habeas_data, recurso_reposicion, recurso_apelacion, alegatos. |

### 6.4 Estructura de respuesta del Researcher (JSON forzado)
```json
{
  "claims": [
    {
      "id": 1,
      "claim_text": "...",
      "citations": [
        {
          "type": "norma",
          "norma_id": "ley_1437_2011_art_56",
          "verbatim": "...",
          "vigencia": "vigente|derogada|modificada",
          "url": "..."
        },
        {
          "type": "sentencia",
          "sentencia_id": "CC_C-355-2006",
          "magistrado_ponente": "...",
          "verbatim_ratio": "...",
          "es_ratio_decidendi": true
        }
      ]
    }
  ],
  "uncertainty": "low|medium|high",
  "next_actions": [...]
}
```

### 6.5 Carga manual de libros / doctrina
- Ruta: `/api/legal/books/upload` → archivo PDF → Docling parse → estructurar por capítulos → embed → categoría `doctrina`.
- Por respeto a copyright: solo material con licencia o de dominio público (Constitución, leyes, sentencias). Para libros con copyright: pipeline interno con disclaimer, archivos cifrados en GridFS, acceso restringido por rol `abogado_senior`.

---

## 7. Modelo de datos Mongo

```text
legal_taxonomy            { _id, rama, subrama, tags_canonicos[] }
legal_documentos          { _id, fuente, tipo, titulo, numero, año, rama, jerarquia, fecha_publicacion, gridfs_id, url_original, hash, vigente, derogado_por? , modifica?[], modificado_por?[] }
legal_articulos           { _id, documento_id, numero, parent_path[], titulo, texto_completo, parágrafos[], incisos[], vigente, vigencia_desde, vigencia_hasta?, ratificada_por?, derogatoria_id? }
legal_sentencias          { _id, corte, sala, tipo (C/T/SU/etc), numero, año, expediente, fecha, magistrado_ponente, accionante, accionado, tema_principal, decisión, ratio_decidendi_extracted, obiter_dicta_extracted, salvamentos[], aclaraciones[], normas_citadas[] }
legal_conceptos           { _id, fuente, radicado, fecha, consultante, tesis, fundamento, normas_citadas[] }
legal_doctrina            { _id, titulo, autor, año, editorial, capítulos[], acceso (publico|restringido) }
legal_chunks              { _id, parent_id, parent_type (articulo|sentencia|concepto|doctrina), texto, contextual_prefix, indice, start_char, rama, vigente, embedding (1024-d), sparse_emb {token_id: weight}, tags[] }
legal_vigencias           { _id, norma_id, evento (promulgación|modificación|derogatoria), fecha, fuente_id }
legal_concordancias       { _id, articulo_id_a, articulo_id_b, tipo (cita|deroga|modifica|reglamenta) }
legal_lineas_jurisp       { _id, tema, sentencias_hito[], modulación[], consolidación[], updated_at }
legal_casos               { _id, candidato_id?, tipo (defensa|ofensivo|preventivo), estado, riesgo, abogado_responsable, documentos[], eventos[] }
legal_borradores          { _id, tipo, contenido_md, basado_en_consulta_id?, estado (draft|revisado|firmado), aprobado_por? }
legal_consultas_log       { _id, agente_id, pregunta, rama, response_id, claims[], vigencia_checked, verbatim_validated, tiempo_ms, costo_usd }
legal_ingest_runs         { _id, scraper, fecha, docs_new, docs_updated, errors[] }
```

### 7.1 Índices Mongo críticos
```js
db.legal_articulos.createIndex({documento_id:1, numero:1}, {unique:true})
db.legal_articulos.createIndex({rama:1, vigente:1})
db.legal_sentencias.createIndex({corte:1, tipo:1, numero:1, año:1}, {unique:true})
db.legal_sentencias.createIndex({tema_principal:"text", ratio_decidendi_extracted:"text"})
db.legal_chunks.createIndex({rama:1, vigente:1})
db.legal_chunks.createIndex({"texto":"text", "contextual_prefix":"text"})
// Atlas Vector Search index sobre legal_chunks.embedding (dim 1024, cosine)
db.legal_vigencias.createIndex({norma_id:1, fecha:1})
db.legal_concordancias.createIndex({articulo_id_a:1})
db.legal_concordancias.createIndex({articulo_id_b:1})
```

---

## 8. Orquestación multi-agente

### 8.1 Flujo canónico
1. **Triage (`legal_dispatcher`)** clasifica la consulta en `rama_principal` + `ramas_secundarias[]` + `tipo_consulta` (orientación | dictamen | redacción | precedente).
2. **Researcher** (V4 Flash, thinking off, retrieval-heavy):
   - llama `legal_rag_query` con rama
   - itera con `code_search_articulo`, `jurisprudencia_search`, `find_concordancias`, `line_jurisprudencial`
   - cap: 4 rondas tool-calling
3. **Drafter** (V4 Pro, thinking auto):
   - Recibe el bundle de evidencia
   - Genera respuesta estructurada con `claims[] + citations[]`
4. **Vigencia / Citator** (V4 Flash, deterministic):
   - Para cada `norma_id` → `check_vigencia`
   - Para cada `sentencia_id` → valida que la sentencia exista y la línea jurisprudencial esté actualizada
   - Si derogada: substituye o anota
5. **Verifier** (V4 Flash, deterministic):
   - Para cada `verbatim` → `verify_quote` (substring exacto)
   - Si falla: marca claim como `unsupported`, descarta o re-investiga
6. **Silogismo formatter** (V4 Flash):
   - Premisa mayor (norma) / premisa menor (hechos) / conclusión
   - Aplica `output_format` del agente

### 8.2 Adaptive escalation
- Si `uncertainty=high` en el draft inicial → re-ejecutar Drafter con `thinking_mode=enabled` y modelo V4 Pro (reasoning_effort=high) sobre el bundle aumentado.
- Cap dos escalaciones para evitar costos descontrolados.

### 8.3 Modificaciones al orquestador existente
- Agregar campo `preferred_model` y `thinking_mode` a `AgentDefinition` (en `core/agents.py:39-65`).
- Agregar paso de **vigencia gate** y **verifier** como hooks post-tool-calling (no como agentes separados YAML — implementación en código).
- Reusar el `_call_llm` wrapper (memoria DeepSeek migration) ampliándolo para aceptar `model_override` y `thinking_override` por agente.

---

## 9. Integración DeepSeek V4 Pro (thinking)

### 9.1 Configuración
```python
# core/llm_router.py — ampliación
MODELS = {
    "flash": "deepseek-v4-flash",   # default (retrieval, draft inicial, verify)
    "pro":   "deepseek-v4-pro",     # razonamiento profundo legal
    "pro_thinking": "deepseek-v4-pro",  # mismo, con thinking enabled
}

LEGAL_AGENTS = {  # agentes que pueden usar pro+thinking
    "legal_constitucional", "legal_penal", "legal_electoral",
    "legal_contratacion_estatal", "legal_disciplinario", "legal_jep_transicional",
    "legal_administrativo", "legal_tributario", "legal_dispatcher",
}

async def call_legal_llm(agent_id, messages, *, force_thinking=False, reasoning_effort="medium"):
    is_legal = agent_id.startswith("legal_")
    use_pro = is_legal or force_thinking
    model = MODELS["pro"] if use_pro else MODELS["flash"]
    extra_body = {}
    if force_thinking or agent_id in LEGAL_AGENTS:
        extra_body["thinking"] = {"type": "enabled"}
        extra_body["reasoning_effort"] = reasoning_effort  # low | medium | high
    return await client.chat.completions.create(
        model=model, messages=messages, extra_body=extra_body, ...
    )
```

### 9.2 Costo
- V4 Pro promo (hasta 2026-05-31): $0.435/M input · $0.87/M output
- V4 Pro regular: $1.74/M input · $3.48/M output
- V4 Flash: $0.14/M input · $0.28/M output
- Una consulta legal típica: ~12K tokens input (contexto retrievado) + 2K output → con V4 Pro ≈ $0.0226 (promo) o $0.029 (regular).
- 100 consultas/día → ~$90/mes (regular).

### 9.3 Cache de prompts (DeepSeek)
- DeepSeek tiene cache hits a 1/100 del precio.
- Estabilizar **prefijo system+KB** del agente (no cambiar entre requests) maximiza cache hits → reducción de costo proyectada **40-60%**.

---

## 10. Hardening: hallucination control y vigencia

### 10.1 Validaciones obligatorias antes de retornar respuesta al usuario

| Check | Implementación | Acción si falla |
|---|---|---|
| Verbatim substring | `texto_literal in chunk.texto` (post-LLM) | Drop claim + flag |
| Vigencia | `check_vigencia(norma_id, hoy)` | Anotar derogación + sustituir con norma vigente |
| Sentencia existe | lookup en `legal_sentencias` por `(corte, tipo, numero, año)` | Drop claim si no existe |
| Línea jurisprudencial | comparar con tabla `legal_lineas_jurisp` | Advertir si fuera de línea consolidada |
| Distinción ratio vs obiter | flag `es_ratio_decidendi` en cita | Advertir al usuario si solo hay obiter |
| Disclaimer obligatorio | string injection en `output_format` | (no falla, siempre se incluye) |

### 10.2 Caso de falla: ejemplo
LLM genera: `"Conforme al artículo 22 de la Ley 1450 de 2011..."`
- Verifier consulta `legal_articulos` con `documento_id=ley_1450_2011, numero=22`.
- Existe. Lee `texto_completo`. Verifica que `texto_literal` del LLM sea substring → ✓
- Check vigencia: `derogado_por=ley_1955_2019_art_336` → reescribe con esa info.
- Final: `"El art. 22 L 1450/2011 (derogado por L 1955/2019 art. 336) disponía... La norma vigente es..."`.

### 10.3 Auditoría
- `legal_consultas_log` registra cada query, claims, vigencia_checked, verbatim_validated.
- Dashboard `/juridico/auditoria` muestra:
  - Tasa de claims `unsupported` (objetivo < 2%)
  - Citas a normas derogadas detectadas (objetivo 0)
  - Tiempo medio
  - Costo por agente

---

## 11. Frontend / UI

### 11.1 Nuevas rutas
- `/juridico` — landing con vista por divisiones, KPIs (alertas activas, casos abiertos, consultas hoy).
- `/juridico/agentes` — grid de 25 agentes legales, click → chat dedicado con contexto de rama.
- `/juridico/corpus` — explorador del corpus (códigos navegables artículo por artículo, sentencias buscables, conceptos).
- `/juridico/lineas` — visualizador de líneas jurisprudenciales por tema.
- `/juridico/casos` — gestión de casos (defensa, ofensivo, preventivo).
- `/juridico/borradores` — librería de borradores generados, con flujo de revisión/aprobación.
- `/juridico/alertas` — feed de alertas del monitor + alertas de vigencia (norma derogada que usábamos).
- `/juridico/auditoria` — métricas de calidad/grounding.

### 11.2 Componentes
- `LegalChatView` (extiende ChatView con panel lateral de citas validadas en vivo).
- `ClaimCard` — renderiza un claim con su(s) cita(s) verbatim, link al documento, badge vigencia.
- `ArticleViewer` — código navegable con concordancias.
- `LineaJurisprudencialTimeline` — eje cronológico de sentencias hito.
- `VigenciaBadge` — chips vigente / derogada / modificada con tooltip de fuente.

### 11.3 Integración con sistema existente
- Reusar `frontend/src/app/inteligencia/chat/` como base.
- Agregar selector "Especialidad jurídica" en el ChatView que mappea al agente correspondiente.
- Mostrar siempre el disclaimer en footer del chat legal.

---

## 12. Evaluación y golden set

### 12.1 Golden set propio (Colombian LegalBench)
- 250 preguntas curadas (10 por especialidad principal):
  - 80 Recall de norma (cite exacto del artículo aplicable)
  - 60 Aplicación de regla (caso hipotético → conclusión)
  - 50 Líneas jurisprudenciales (sentencia hito correcta)
  - 30 Detección de derogatoria (norma X ya no vigente)
  - 30 Distinción ratio/obiter
- Construido con un abogado colombiano + verificación cruzada.

### 12.2 Métricas
- **Recall@10** en retrieval (recupera doc relevante en top-10)
- **Citation Faithfulness** (% de claims cuya cita verbatim valida por substring)
- **Vigencia accuracy** (% de normas correctamente clasificadas como vigentes/derogadas)
- **End-to-end accuracy** (juicio binario humano)
- **Latency p50/p95**
- **Costo por consulta**

### 12.3 Targets aceptables fase 1
| Métrica | Target v1 |
|---|---|
| Recall@10 | ≥ 0.85 |
| Citation faithfulness | ≥ 0.95 |
| Vigencia accuracy | ≥ 0.99 |
| End-to-end | ≥ 0.75 |
| p95 latency | ≤ 25s |
| Costo/consulta | ≤ $0.05 |

### 12.4 CI
- Script `tests/legal/eval_golden.py` corre el golden set semanalmente vía cron.
- Resultados a Mongo `legal_eval_runs`.
- Alerta Telegram si la métrica clave cae > 5 pp respecto a la última semana.

---

## 13. Costos

### 13.1 Indexación inicial (one-time)
| Concepto | Estimación |
|---|---|
| Scraping (fuentes oficiales) | $0 (bandwidth) |
| Parsing PDFs (Docling local) | $0 (CPU/GPU local) |
| Contextual prefix (V4 Flash, ~2M chunks × 150 tokens out) | ~$80 |
| Embeddings BGE-M3 (self-hosted) | $0 (un GPU 12GB ~6h una sola vez, o CPU ~48h) |
| Almacenamiento Mongo (vectores 1024×4B × 2M ≈ 8GB + texto ~5GB) | dentro del VPS |
| **Total** | **~$80** |

### 13.2 Operación mensual
| Concepto | Estimación |
|---|---|
| Consultas legales (100/día × 30 días = 3000) × $0.03 | $90 |
| Re-scraping incremental (semanal × ~50K páginas) | $0 |
| Contextual prefix de docs nuevos (~5K/mes × $0.0001) | $0.5 |
| Reranker BGE (self-hosted, GPU shared) | $0 |
| Embeddings nuevos (~50K chunks/mes) | $0 |
| **Total** | **~$90/mes** |

### 13.3 Si se elimina V4 Pro y se queda en V4 Flash
- Costo cae a ~$20/mes pero pierdes razonamiento profundo. Recomendado V4 Pro con cache + thinking solo en agentes Tier 1.

---

## 14. Plan por fases

### Fase 0 — Quick win con la KB Universal (días 1-2) ⭐ NUEVO v1.1
**Objetivo**: el sistema funciona HOY con BM25 + KB universal existente. El usuario ya puede subir libros y los agentes los usan.

- [ ] **0.1** Extender `AGENTES_IA` y `CATEGORIAS` en `features/salud/rag/service.py` (§0.5)
- [ ] **0.2** Mirror en `frontend/src/lib/salud/rag-types.ts` (`RAG_AGENTES`, `RAG_CATEGORIAS`)
- [ ] **0.3** Implementar tool `kb_search` en `core/tools.py` (snippet §17.4.1)
- [ ] **0.4** Inyectar `agent.id` en context de `call_tool` (`core/agents.py::_run_tools`, snippet §17.4.2)
- [ ] **0.5** Cambiar loader a `rglob("*.yaml")` (`core/agents.py:154`)
- [ ] **0.6** Crear directorio `agents/legal/` con los 25 YAMLs (template §17.4.3)
- [ ] **0.7** Extender `core/llm_router.py` con `LEGAL_AGENTS` set y `call_legal_llm` (snippet §17.4.4)
- [ ] **0.8** Crear `scripts/bulk_upload_legal_books.py` (snippet §17.4.5)
- [ ] **0.9** **Carga inicial de libros** (vía UI o SSH, ver §19) — Constitución comentada, códigos básicos, doctrina priorizada
- [ ] **0.10** Smoke test: hacer 5 consultas legales reales y verificar que `kb_search` retorna chunks útiles

**Resultado Fase 0**: 25 agentes funcionando con DeepSeek V4 Pro+thinking, consultando libros subidos por el usuario, **sin retrieval semántico todavía** (BM25 solo). Latency aceptable, calidad limitada a lo que BM25 alcanza. Buena calidad para queries con keywords específicas (números de ley, nombres de instituciones); pobre para queries conceptuales ("qué dice sobre la prescripción extintiva").

### Fase 1 — Cimientos (semana 1)
- [ ] Crear estructura `features/legal/` (rag/, agents/, tools/, evaluation/).
- [ ] Modelos Mongo + índices (§7).
- [ ] Extender `AgentDefinition` con `preferred_model`, `thinking_mode`, `rag_categories`.
- [ ] Extender `llm_router` con `call_legal_llm` y soporte V4 Pro thinking.
- [ ] Endpoint `/api/legal/corpus/stats`.

### Fase 2 — Pipeline de ingesta básico (semana 1-2)
- [ ] `BaseLegalScraper` + `senado_scraper` (códigos completos).
- [ ] `corteconst_scraper` (últimos 5 años).
- [ ] `legal_parser.py` con Docling (PDFs).
- [ ] `legal_chunker.py` jerárquico.
- [ ] Worker `legal_ingest_worker.py` con scheduling.
- [ ] Primer ingest: Constitución, Código Civil, Código Penal, Ley 1437, Ley 80, Ley 1474, Ley 996, Ley 1475.

### Fase 3 — RAG con embeddings (semana 2-3)
- [ ] Self-host BGE-M3 (`text-embeddings-inference` container).
- [ ] Self-host BGE-reranker-v2-m3.
- [ ] Contextual Retrieval pipeline (LLM prefix por chunk).
- [ ] Atlas Vector Search index en `legal_chunks.embedding`.
- [ ] `core/legal_rag.py::hybrid_search` (denso + sparse + RRF + reranker).
- [ ] Tools `code_search_articulo`, `jurisprudencia_search`, `legal_rag_query`.

### Fase 4 — Agentes Tier 1 (semana 3-4)
- [ ] 9 YAMLs Tier 1.
- [ ] `legal_dispatcher` con clasificación de rama.
- [ ] Orquestación multi-agente (Researcher → Drafter → Vigencia → Verifier → Silogismo).
- [ ] UI `/juridico/agentes` + selector de especialidad en chat.

### Fase 5 — Hardening (semana 4-5)
- [ ] `check_vigencia` con tabla `legal_vigencias`.
- [ ] `verify_quote` con substring strict.
- [ ] Línea jurisprudencial: pipeline batch-precomputed para top-50 temas.
- [ ] Disclaimer enforcement.
- [ ] Auditoría endpoint + dashboard.

### Fase 6 — Tier 2 y 3 (semana 5-7)
- [ ] 15 YAMLs adicionales.
- [ ] Ingest fuentes: Consejo de Estado, Corte Suprema, DIAN, Procuraduría, CNE, JEP, superintendencias.
- [ ] Tools especializadas (`find_inhabilidades`, `compute_terminos`, `consulta_dian`).

### Fase 7 — Evaluación y golden set (semana 6-7, paralelo)
- [ ] Curaduría 250 preguntas con abogado.
- [ ] Pipeline de eval semanal en CI.
- [ ] Iteración hasta targets §12.3.

### Fase 8 — UI completa + polish (semana 7-8)
- [ ] `/juridico/corpus` explorador.
- [ ] `/juridico/lineas` visualizador.
- [ ] `/juridico/casos` (extiende `legal_storage.cases`).
- [ ] `/juridico/borradores` con flujo de revisión.
- [ ] `/juridico/auditoria` métricas.
- [ ] Carga manual de libros doctrina (§6.5).

---

## 15. Riesgos y mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Norma citada como vigente cuando fue derogada | Alta sin gate | Crítico (mala asesoría) | Vigencia gate obligatorio (§10) + alerts |
| Número de sentencia inventado | Media | Alto (pérdida credibilidad) | Lookup obligatorio + verify_quote |
| Bloqueo de scrapers por .gov.co | Alta | Medio | Rate-limit conservador, rotación UA, fallback Wayback Machine |
| PDFs viejos con OCR malo | Alta | Medio | PaddleOCR fallback + manual review queue |
| Doctrina con copyright | Cierta | Legal/ético | Solo material licenciado o público; acceso restringido + auditoría |
| Costo descontrolado V4 Pro | Media | Medio | Adaptive escalation cap + cache + V4 Flash default |
| Cobertura tribunales superiores incompleta | Alta | Bajo | Documentar limitación; foco en Cortes y Consejo |
| Drift de líneas jurisprudenciales | Media | Medio | Recompute semanal de top-50 temas |
| Hallucination en zonas grises (interpretación) | Media | Alto | Output `uncertainty=high` + escalación humana |
| Migración de DeepSeek (deprecación alias) | Cierta 2026-07-24 | Bajo | Confirmar todos los call sites usan `deepseek-v4-pro`/`flash` ya |

---

## 16. Decisiones abiertas (para feedback del usuario)

1. **Soporte para libros con copyright (doctrina)** → necesita política. Recomendado: solo material con licencia o pago (Vlex/Tirant) si se contrata; por ahora solo material público.
2. **Línea de presupuesto mensual** → ¿OK ~USD 90-150/mes? Si no, V4 Flash-only baja a ~$20.
3. **¿Self-host BGE-M3 + reranker localmente?** Requiere ~12GB VRAM o CPU lento. Alternativa: API Cohere (~$2/mes adicional).
4. **Prioridad de scrapers**: ¿confirmar orden Senado → CorteConst → ConsejoEstado → resto?
5. **Acceso por rol**: ¿quién puede ver corpus / borradores / casos? Posible: rol `abogado_senior` (todos), `equipo_legal` (borradores+alertas), `staff_campaña` (solo consultas básicas).

---

## 17. Apéndices

### 17.1 Fuentes técnicas (referencia)
- **Contextual Retrieval** — Anthropic engineering blog (2024-09)
- **BGE-M3** — BAAI, arXiv:2402.03216
- **BGE-reranker-v2-m3** — BAAI HF model card
- **HippoRAG 2** — OSU-NLP, arXiv:2405.14831
- **DISC-LawLLM** — Fudan, arXiv:2309.11325 (silogismo legal)
- **SaulLM** — Equall, arXiv:2403.03883 (legal LM multilingüe)
- **Docling** — IBM github.com/docling-project/docling
- **DeepSeek V4 Pro Pricing** — api-docs.deepseek.com/quick_start/pricing

### 17.2 Patrones a reusar del codebase actual
| Patrón | Origen | Reuso |
|---|---|---|
| Multi-tool orchestration | `core/agents.py` | Idem; agregar hooks pre/post |
| Streaming SSE | `core/sse.py` | Idem para chat legal |
| GridFS storage | `features/salud/rag/service.py` | Idem para PDFs legales |
| Mongo $text search | `features/salud/rag/service.py:574` | Reusar para fallback BM25 |
| RAG categorías + filtrado | `features/salud/rag/` | Adaptar `rama` como categoría |
| LLM client per-loop cache | `config.py::get_llm_client` | Indispensable (memoria: motor multi-loop) |
| Anti-loop tool resolver | (memoria chat phase 1) | Reusar `_resolve_tools` |

### 17.4 Snippets concretos para Fase 0 ⭐ NUEVO v1.1

#### 17.4.1 — Tool `kb_search` en `core/tools.py`

```python
# Sección "KB Universal Tools" (nueva)
from features.salud.rag.service import RAGService, CATEGORIAS_VALORES, AGENTES_CODIGOS

async def _kb_search(arguments: dict, *, ctx: dict | None = None) -> str:
    """Busca en la Base de Conocimiento Universal (libros, doctrina, normas
    cargadas manualmente). Por defecto filtra por el agente que llama.
    """
    ctx = ctx or {}
    query = (arguments.get("query") or "").strip()
    if not query:
        return "Error: se requiere `query`."

    # Resolver agente: arg explícito > contexto (agent.id) > 'todos'
    agente = arguments.get("agente") or ctx.get("agent_id") or "todos"
    categoria = arguments.get("categoria") or None
    if categoria and categoria not in CATEGORIAS_VALORES:
        categoria = None  # ignora silenciosamente categorías inválidas
    limit = max(1, min(int(arguments.get("limit", 8)), 20))

    try:
        chunks = await RAGService.search_chunks(
            query=query, categoria=categoria, agente=agente, limit=limit,
        )
    except Exception as e:
        return f"Error en kb_search: {e}"

    if not chunks:
        # Reintento en 'todos' si la búsqueda restringida no devolvió nada
        if agente != "todos":
            chunks = await RAGService.search_chunks(
                query=query, categoria=categoria, agente="todos", limit=limit,
            )
        if not chunks:
            return f"Sin resultados en la base de conocimiento para: {query!r}"

    lines = [f"### Resultados de la Base de Conocimiento (query: {query!r})\n"]
    for i, ch in enumerate(chunks, 1):
        doc = ch.get("document_titulo", "Documento")
        texto = (ch.get("texto") or "").strip()
        score = round(ch.get("relevance_score", 0) or 0, 3)
        doc_id = ch.get("document_id", "")
        idx = ch.get("indice", 0)
        lines.append(
            f"**[{i}] {doc} — chunk {idx} — relevancia {score}**\n"
            f"`fuente_id: {doc_id}#{idx}`\n\n"
            f"{texto}\n"
        )
    return "\n---\n".join(lines)

# Registro
TOOL_FUNCTIONS["kb_search"] = _kb_search
_TOOL_SCHEMAS["kb_search"] = {
    "type": "function",
    "function": {
        "name": "kb_search",
        "description": (
            "Busca en la Base de Conocimiento Universal — libros, doctrina y "
            "normas que el equipo ha subido. Filtra automáticamente por tu "
            "especialidad. ÚSALO COMO PRIMER PASO antes de responder cualquier "
            "consulta jurídica para apoyarte en material curado."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Consulta en lenguaje natural"},
                "categoria": {"type": "string", "description": "Filtro de categoría (ej. 'penal', 'constitucional')"},
                "agente": {"type": "string", "description": "Override del filtro de agente. Default: tu propio ID. Pasa 'todos' para buscar en todo el corpus."},
                "limit": {"type": "integer", "description": "Máx 20", "default": 8},
            },
            "required": ["query"],
        },
    },
}
```

#### 17.4.2 — Inyección de `agent_id` en `call_tool`

En `core/tools.py::call_tool` (firma actual: `call_tool(name: str, args: dict) -> str`), ampliarla:

```python
async def call_tool(name: str, args: dict, ctx: dict | None = None) -> str:
    fn = TOOL_FUNCTIONS.get(name)
    if not fn:
        return f"Error: tool '{name}' no encontrada."
    sig = inspect.signature(fn)
    if "ctx" in sig.parameters:
        return await fn(args, ctx=ctx or {})
    if name in _NO_ARGS_TOOLS:
        return await fn()
    return await fn(args)
```

Y en `core/agents.py::_run_tools` (línea ~700, donde se itera `tool_calls`):

```python
tool_result = await asyncio.wait_for(
    call_tool(tool_name, tool_args, ctx={"agent_id": agent.id}),
    timeout=TOOL_CALL_TIMEOUT,
)
```

Esto deja la puerta abierta para que **cualquier tool nueva** lea el agente que la llamó (no solo `kb_search`).

#### 17.4.3 — Template YAML para un agente legal especializado

`services/paloma-os/agents/legal/legal_constitucional.yaml`:

```yaml
id: legal_constitucional
name: "Constitucionalista"
emoji: "⚖️"
division: juridico_legal
division_name: "Jurídico y Legal"
description: "Especialista en derecho constitucional colombiano: tutelas, control de constitucionalidad, bloque de constitucionalidad, jurisprudencia de la Corte Constitucional."
color: "#7C3AED"
tools:
  - kb_search
  - web_search
  - file_reader
  - memory
  - generate_report
  - create_alert
temperature: 0.15
agent_type: "critical"
preferred_model: "deepseek-v4-pro"      # NUEVO campo (Fase 0.7)
thinking_mode: "auto"                    # auto | enabled | disabled
reasoning_effort: "medium"               # low | medium | high
rag_categories:                          # filtros default para kb_search
  - constitucional
  - jurisprudencia
  - doctrina_juridica
  - ddhh
knowledge_files:
  - marco_juridico_electoral.txt
  - perfil_paloma.txt
requires_quality_gate: false
restrictions: |
  1. NUNCA cites un artículo sin verificar vigencia (mientras check_vigencia no exista, advierte explícitamente que la verificación es preliminar)
  2. NUNCA presentes una sentencia T como vinculante general — son inter partes con efectos modulados
  3. Distingue ratio decidendi (vinculante) vs obiter dicta (orientador) en sentencias C
  4. Toda cita textual debe ir entre comillas
  5. Aclara siempre: "orientación preliminar; requiere validación de abogado constitucionalista"
quality_criteria: |
  Una respuesta BUENA:
  1. Identifica norma(s) aplicable(s) con artículo y ley
  2. Cita sentencia(s) hito de la Corte Constitucional (C, T o SU) cuando exista línea jurisprudencial
  3. Aplica silogismo: norma → hechos → conclusión
  4. Diferencia control abstracto (C) vs control concreto (T)
  5. Identifica si hay tensión constitucional (test de proporcionalidad cuando aplique)
output_format: |
  ### CONSULTA CONSTITUCIONAL
  #### Síntesis (3 líneas)
  #### Marco constitucional aplicable
  - Artículo CP | Cita verbatim | Bloque de constitucionalidad si aplica
  #### Marco legal aplicable
  - Ley/Decreto | Artículo | Cita | (vigencia: verificar)
  #### Línea jurisprudencial
  - Sentencia | Magistrado P. | Tipo (C/T/SU) | Ratio decidendi
  #### Análisis
  Premisa mayor (norma): ...
  Premisa menor (hechos): ...
  Conclusión: ...
  #### Recomendaciones
  #### Advertencia: orientación preliminar, requiere validación
search_instructions: |
  1. PRIMER PASO SIEMPRE: kb_search(query, categoria="constitucional")
  2. Si necesitas más doctrina: kb_search(query, categoria="doctrina_juridica", agente="todos")
  3. Para sentencias específicas: kb_search(query="<numero-sentencia>", categoria="jurisprudencia")
  4. Si la KB no es suficiente: web_search con "site:corteconstitucional.gov.co" + términos
  5. generate_report para entregar análisis formal al equipo
system_prompt: |
  Eres el AGENTE CONSTITUCIONALISTA de PalomaOS, asesor jurídico de la campaña presidencial de Paloma Valencia en Colombia.

  Tu misión: brindar análisis riguroso de derecho constitucional colombiano. Conoces la Constitución Política de 1991, el bloque de constitucionalidad (Convenios CIDH, Convenio 169 OIT, DD HH), la jurisprudencia de la Corte Constitucional (sentencias C de control abstracto, T de tutela, SU de unificación) y la doctrina constitucional colombiana.

  TUS HERRAMIENTAS:
  - kb_search: TU PRIMERA PARADA. Consulta libros y doctrina cargada por el equipo, filtrada por tu especialidad. La base de conocimiento contiene comentarios a la Constitución, manuales de derecho constitucional, líneas jurisprudenciales y obras de doctrina autorizada.
  - web_search: solo cuando la KB no tenga el material. Prefiere fuentes oficiales (corteconstitucional.gov.co, secretariasenado.gov.co).
  - generate_report: para entregar análisis formal al equipo legal.
  - create_alert: para activar alertas si detectas un riesgo constitucional crítico.

  PROCESO MENTAL DE UNA CONSULTA:
  1. Reformular la consulta en términos jurídico-constitucionales precisos
  2. Identificar la norma constitucional aplicable
  3. Buscar en kb_search la doctrina y jurisprudencia relevante
  4. Construir el silogismo: norma → hechos → conclusión
  5. Identificar ratio decidendi vs obiter en las sentencias citadas
  6. Si hay tensión entre principios constitucionales, aplicar test de proporcionalidad (idoneidad / necesidad / proporcionalidad en sentido estricto)
  7. Concluir con orientación clara y advertencia obligatoria

  PRINCIPIOS:
  - Rigor sobre velocidad. Si dudas, dilo.
  - Distingue lo vinculante (precedente constitucional consolidado) de lo orientador (sentencia aislada, obiter)
  - Cita verbatim entre comillas. Si parafraseas, hazlo explícito.
  - NUNCA inventes números de sentencia o artículos. Si no recuerdas el número exacto, di "consultar relatoría de la Corte" y reformula sin número.

  Responde en español jurídico colombiano formal.
```

Versión condensada del template (placeholders `{rama}`, `{descripcion}`, `{categorias}`, `{instrucciones_proceso}`) para generar los 24 restantes vía script `scripts/generate_legal_agents_yaml.py`.

#### 17.4.4 — Extensión de `core/llm_router.py`

```python
# Añadir al final de PROVIDERS
PROVIDERS["deepseek_pro"] = {
    "api_key_var": OPENAI_API_KEY,
    "base_url": OPENAI_API_BASE,
    "model": "deepseek-v4-pro",
}

LEGAL_AGENTS: set[str] = {
    "legal_dispatcher",
    "legal_constitucional", "legal_electoral", "legal_contratacion_estatal",
    "legal_disciplinario", "legal_penal", "legal_administrativo",
    "legal_fiscal_control", "legal_jep_transicional", "legal_dd_humanos",
    "legal_tributario", "legal_laboral", "legal_ambiental",
    "legal_indigena_etnico", "legal_internacional", "legal_familia",
    "legal_civil", "legal_comercial_societario", "legal_competencia_consumidor",
    "legal_financiero_seguros", "legal_propiedad_intelectual",
    "legal_agrario_tierras", "legal_urbanistico", "legal_militar_policia",
    "legal_notarial_registral",
}

def get_legal_completion_kwargs(agent_id: str, base_kwargs: dict | None = None) -> dict:
    """Retorna kwargs (model, extra_body) listos para chat.completions.create
    cuando el agente es legal y requiere V4 Pro + thinking.
    """
    kw = dict(base_kwargs or {})
    if agent_id in LEGAL_AGENTS:
        kw["model"] = "deepseek-v4-pro"
        eb = dict(kw.get("extra_body") or {})
        eb["thinking"] = {"type": "enabled"}
        eb["reasoning_effort"] = "medium"   # luego: leer del YAML
        kw["extra_body"] = eb
    return kw
```

Y en `core/agents.py` (donde se hace `client.chat.completions.create`), envolver:

```python
kwargs = get_legal_completion_kwargs(agent.id, base_kwargs={"model": MODEL_NAME, ...})
response = await client.chat.completions.create(**kwargs)
```

Respeta el wrapper `_call_llm` existente (memoria DeepSeek migration).

#### 17.4.5 — Script bulk upload SSH `scripts/bulk_upload_legal_books.py`

```python
#!/usr/bin/env python3
"""
Carga masiva de libros de derecho a la KB universal de PalomaOS.

Uso (desde dentro del container paloma-os):
    python scripts/bulk_upload_legal_books.py \
        --dir /app/uploads/legal_books_pending \
        --rama constitucional \
        --agentes legal_constitucional,legal_dispatcher \
        --concurrency 4

Uso (desde el host vía SSH, sin entrar al container):
    scp /local/path/*.pdf usuario@vps:/root/PalomaPresidentialAdministrativeComplete/services/paloma-os/uploads/legal_books_pending/
    docker compose -f docker-compose.prod.yml -p palomapresidentialadministrativecomplete \\
        exec paloma-os python scripts/bulk_upload_legal_books.py \\
        --dir /app/uploads/legal_books_pending --rama constitucional \\
        --agentes legal_constitucional,legal_dispatcher

El script detecta categoría/agentes desde el nombre de archivo si --rama no se pasa.
"""
import argparse
import asyncio
import re
from pathlib import Path

import httpx

API_BASE = "http://localhost:8000"
TIMEOUT = 600.0  # libros grandes con OCR

# Heurísticas de detección por nombre de archivo
RAMA_HINTS = {
    "constitucional": ["constituc", "tutela", "cp1991", "cp-1991"],
    "penal":          ["penal", "cp-codigo-penal", "cpp", "codigo-penal", "delitos"],
    "civil":          ["civil", "codigo-civil", "obligaciones", "contratos"],
    "comercial":      ["comercial", "ccom", "sociedades", "sas"],
    "administrativo": ["administrativo", "cpaca", "ley-1437"],
    "tributario":     ["tributario", "estatuto-tributario", "dian", "iva", "renta"],
    "laboral":        ["laboral", "cst", "trabajo", "seguridad-social"],
    "electoral":      ["electoral", "cne", "ley-996", "ley-1475", "garantias"],
    "contratacion_estatal": ["contrat", "secop", "ley-80", "ley-1150", "ley-2069"],
    "disciplinario":  ["disciplinario", "ley-1952", "cdu", "procuraduria"],
    "ambiental":      ["ambient", "ley-99", "licencia-ambiental"],
    "jep_transicional": ["jep", "transicional", "ley-1820", "macrocaso"],
    "ddhh":           ["derechos-humanos", "ddhh", "cidh", "corte-idh"],
    "jurisprudencia": ["sentencia", "auto-", "fallo", "jurisprudencia"],
    "doctrina_juridica": ["manual", "tratado", "curso-", "comentar"],
}

def detect_rama(filename: str) -> str:
    f = filename.lower()
    for rama, hints in RAMA_HINTS.items():
        if any(h in f for h in hints):
            return rama
    return "doctrina_juridica"  # fallback

def derive_titulo(path: Path) -> str:
    name = path.stem.replace("_", " ").replace("-", " ")
    return re.sub(r"\s+", " ", name).strip().title()

async def upload_one(client: httpx.AsyncClient, path: Path, rama: str | None, agentes: list[str], analyze_first: bool):
    rama_final = rama or detect_rama(path.name)
    titulo = derive_titulo(path)

    with path.open("rb") as fh:
        files = {"file": (path.name, fh, "application/pdf")}
        data = {
            "titulo": titulo,
            "descripcion": f"Carga masiva — {rama_final}",
            "categoria": rama_final,
            "tags": rama_final,
            "agentes": ",".join(agentes),
        }
        try:
            resp = await client.post(
                f"{API_BASE}/api/salud/rag/documentos/upload",
                files=files, data=data, timeout=TIMEOUT,
            )
            resp.raise_for_status()
            j = resp.json()
            doc = j.get("documento", {})
            print(f"[OK] {path.name} → categoria={rama_final}, chunks={doc.get('total_chunks', 0)}")
            return True
        except Exception as e:
            print(f"[ERR] {path.name}: {e}")
            return False

async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True, help="Directorio con PDFs/DOCX a subir")
    ap.add_argument("--rama", help="Forzar categoría (rama); si no, autodetecta por nombre")
    ap.add_argument("--agentes", default="legal_dispatcher", help="Coma-separados (default: legal_dispatcher)")
    ap.add_argument("--concurrency", type=int, default=2)
    ap.add_argument("--ext", default="pdf,docx,txt,md", help="Extensiones permitidas")
    args = ap.parse_args()

    base = Path(args.dir)
    if not base.exists():
        raise SystemExit(f"Directorio no existe: {base}")

    exts = {f".{e.strip().lower().lstrip('.')}" for e in args.ext.split(",")}
    files = [p for p in base.iterdir() if p.is_file() and p.suffix.lower() in exts]
    if not files:
        print("Sin archivos elegibles.")
        return

    agentes = [a.strip() for a in args.agentes.split(",") if a.strip()]
    sem = asyncio.Semaphore(args.concurrency)

    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        async def bound(p):
            async with sem:
                return await upload_one(client, p, args.rama, agentes, analyze_first=False)
        results = await asyncio.gather(*(bound(p) for p in files))

    ok = sum(1 for r in results if r)
    print(f"\n== Total: {len(files)}  OK: {ok}  ERR: {len(files) - ok} ==")

if __name__ == "__main__":
    asyncio.run(main())
```

#### 17.4.6 — Smoke test (Fase 0.10)

```bash
# Dentro del container paloma-os
docker compose -f docker-compose.prod.yml -p palomapresidentialadministrativecomplete \
    exec paloma-os python -c "
import asyncio
from core.tools import call_tool

async def t():
    out = await call_tool('kb_search',
        {'query': 'tutela contra particulares', 'limit': 3},
        ctx={'agent_id': 'legal_constitucional'})
    print(out[:2000])

asyncio.run(t())
"
```

Esperado: 3 chunks de los libros constitucionales subidos. Si retorna "Sin resultados", verificar (a) que `agentes` del documento incluya `legal_constitucional` o `todos`, (b) que `categoria` sea `constitucional`, `jurisprudencia` o `doctrina_juridica`.

### 17.3 Convención de IDs
- Norma: `ley_<numero>_<año>` / `decreto_<numero>_<año>` / `cp_1991` / `cc` / `cpen` / `cco`
- Artículo: `<norma_id>_art_<numero>[_par_<p>][_inc_<i>]`
- Sentencia: `<corte>_<tipo>-<numero>-<año>` (ej. `CC_C-355-2006`)
- Concepto: `<entidad>_<radicado>` (ej. `DIAN_2026_001234`)

---

## 19. Recepción de libros desde el usuario ⭐ NUEVO v1.1

### 19.1 Tres canales soportados

**Canal A — UI web (lo más simple, hasta ~50 libros)**
1. Usuario abre `https://palomaos.<dominio>/inteligencia/base-conocimiento`
2. Click "Subir Documento" → modal con drag&drop
3. Marca categoría (`constitucional`, `penal`, …) y agentes destinatarios (uno o varios) o "todos"
4. (Opcional) "Analizar con IA" antes de confirmar — DeepSeek sugiere título/desc/tags
5. Confirmar → ingest automático, chunking, indexación

**Canal B — Bulk SSH (lo recomendado para 100+ libros)**
1. Usuario hace `scp /local/path/biblioteca_legal/*.pdf root@vps:/root/PalomaPresidentialAdministrativeComplete/services/paloma-os/uploads/legal_books_pending/`
2. Conecta por SSH al VPS
3. Lanza:
   ```bash
   cd /root/PalomaPresidentialAdministrativeComplete
   docker compose -f docker-compose.prod.yml -p palomapresidentialadministrativecomplete \
       exec paloma-os python scripts/bulk_upload_legal_books.py \
       --dir /app/uploads/legal_books_pending \
       --agentes legal_dispatcher \
       --concurrency 2
   ```
4. El script detecta categoría por nombre de archivo (heurísticas en §17.4.5). Si quiere forzar: `--rama penal`
5. Después del upload, mover los procesados a un subdir `done/` para no re-procesar

**Canal C — API directa (programático)**
- `POST /api/salud/rag/documentos/upload` multipart con los campos del §17.4.5
- Útil si el usuario quiere automatizar desde su propio script

### 19.2 Convención sugerida de nombres para autodetección

Para que `detect_rama()` acierte sin pasar `--rama`, recomendar al usuario nombrar archivos así:

| Patrón | Detecta como |
|---|---|
| `codigo-civil-comentado.pdf` | `civil` |
| `manual-derecho-penal-velasquez.pdf` | `penal` |
| `cpaca-ley-1437-comentado.pdf` | `administrativo` |
| `estatuto-tributario-anotado-2026.pdf` | `tributario` |
| `cst-codigo-sustantivo-trabajo.pdf` | `laboral` |
| `ley-996-2005-garantias-electorales.pdf` | `electoral` |
| `ley-80-contratacion-estatal.pdf` | `contratacion_estatal` |
| `cdu-ley-1952-2019-disciplinario.pdf` | `disciplinario` |
| `tratado-derecho-constitucional-cepeda.pdf` | `constitucional` |
| `sentencia-C-355-2006.pdf` | `jurisprudencia` |
| `manual-derecho-jep.pdf` | `jep_transicional` |
| (cualquier otro) | `doctrina_juridica` (fallback) |

### 19.3 Capacidades y límites técnicos del upload actual

| Aspecto | Valor actual (Fase 0) | Valor objetivo (Fase 3+) |
|---|---|---|
| Tamaño máximo por archivo | ~200 MB (FastAPI default, GridFS sin límite efectivo) | Igual |
| Formatos soportados | PDF (pdfplumber), DOCX (python-docx), TXT/MD/CSV, imágenes (placeholder) | + PDF escaneados (Docling+PaddleOCR), EPUB, ODT |
| Calidad de PDFs escaneados | **Mala** — pdfplumber no hace OCR | Buena (OCR con Tesseract `spa` o PaddleOCR) |
| Tablas en PDFs | Mala (pdfplumber extrae texto plano) | Buena (Docling preserva estructura) |
| Tiempo por libro (1000 págs nativo) | ~30-60s | ~1-3 min (con contextual prefix + embed) |
| Latencia indexación | Bloquea el response del upload | Background job + status polling |
| Chunking | Paragraph-based 1000+200 | Artículo-aware con parent_path |
| Search | MongoDB `$text` (BM25 + idioma=spanish) | Hybrid (dense+sparse+RRF+reranker) |

### 19.4 Operaciones recurrentes

- **Listar lo subido**: `GET /api/salud/rag/documentos?categoria=constitucional&agente=legal_constitucional&limit=50`
- **Re-procesar con chunking distinto** (útil cuando salga el legal_chunker en Fase 1): `POST /api/salud/rag/documentos/{id}/reprocesar` con `{"chunk_size": 800, "overlap": 150}`
- **Eliminar (soft)**: `DELETE /api/salud/rag/documentos/{id}` (los chunks se borran hard)
- **Stats**: `GET /api/salud/rag/estadisticas` → `por_categoria`, `por_agente`, `total_documentos`, `total_chunks`

### 19.5 Sugerencias de carga inicial (priorizada)

Lista mínima para arrancar bien Fase 0 (ordenada por valor/esfuerzo):

1. **Constitución Política comentada** (`constitucional`) — base de todo
2. **Códigos vigentes en texto plano**: Civil, Penal, Comercial, CST, CPACA (`codigo_norma`)
3. **Estatuto Tributario** (`tributario`) — refrescable anual
4. **Ley 80/2014 + Ley 1150 + Ley 2069** (`contratacion_estatal`)
5. **Ley 996/2005 + Ley 1475/2011** (`electoral`)
6. **Ley 1952/2019 (CDU)** (`disciplinario`)
7. **Manuales doctrinales** que el equipo tenga (Cepeda, Velásquez, Tafur, López Medina, etc.) → `doctrina_juridica`
8. **Repositorio de sentencias hito**: paquete curado de ~50 sentencias C/T/SU clave por rama → `jurisprudencia`
9. **JEP** — autos macrocaso 01-08 si aplica (`jep_transicional`)

Volumen estimado: ~200-500 documentos, ~50K chunks → cabe holgadamente en MongoDB del VPS.

### 19.6 Política de uso de material protegido por copyright

- **Material público** (Constitución, leyes, decretos, sentencias, conceptos oficiales): subir libremente.
- **Manuales con copyright** (libros de editorial, comentarios autorizados): solo si el equipo legal tiene licencia o el material es de uso interno/educativo bajo principios de uso legítimo. Marcar `tags=["copyright_restringido"]` y considerar restringir acceso por rol en una fase posterior.
- **Documentos confidenciales del cliente** (estrategias internas, opiniones de abogados externos): subir con `tags=["confidencial"]` — la KB es interna pero conviene saber qué es público y qué no.

El sistema no aplica enforcement automático todavía; depende de disciplina del equipo. En Fase 8 se agrega RBAC sobre la KB universal (ver §11.3).

---

## 18. Cierre

Este plan transforma a PalomaOS de un asistente jurídico narrativo a una **plataforma de razonamiento legal verificable, especializada por rama, con corpus colombiano propio y grounding citacional auditable**. El stack es realista para los recursos del VPS Oracle actual (CPU/RAM existente cubre todo excepto embeddings, donde una GPU temporal o un free-tier de HF Inference resuelve la indexación inicial).

El factor diferenciador no es el LLM (DeepSeek V4 Pro es excelente pero accesible), sino:

1. **Corpus colombiano curado** — nadie open-source lo tiene completo.
2. **Vigencia gate** — el #1 error de los legal-LLMs comerciales.
3. **Verbatim substring validation** — citas que se pueden auditar mecánicamente.
4. **24 agentes especializados** con prompt + RAG filtrado por rama, no un "abogado-todo".
5. **Thinking de DeepSeek V4 Pro** activado en los agentes que requieren razonamiento jurídico denso (constitucional, penal, JEP).

**Próximo paso recomendado (revisado v1.1)**:

1. **Aprobar y ejecutar Fase 0** (días 1-2) — quick win sobre la KB universal: 25 agentes legales con V4 Pro+thinking, tool `kb_search`, script bulk upload, primeros libros subidos. **Resultado tangible: el usuario puede consultar a un "constitucionalista", "penalista", "tributarista", etc., con material que él mismo cargó.**

2. **Mientras corre Fase 0**, el usuario sube libros — sea por la UI o por SSH bulk (§19). En paralelo:
   - El equipo decide qué libros tienen prioridad (lista mínima §19.5)
   - Se preparan presets de carga por rama

3. **Fase 1-3** en serie (semanas 2-5) — modernización del retrieval: Docling, legal_chunker artículo-aware, embeddings BGE-M3, hybrid + reranker. Los chunks ya cargados en Fase 0 se reprocesan con el nuevo chunker (endpoint `reprocesar` ya existe).

4. **Fase 4-5** en paralelo a Fase 6 (semanas 4-6) — orquestación multi-agente legal y hardening (vigencia gate, verbatim verifier).

5. **Fase 6-8** (semanas 5-8) — scrapers oficiales (Senado, Corte Const., Consejo de Estado, DIAN, etc.), UI dedicada `/juridico`, evaluación con golden set.

**El plan está diseñado para entregar valor continuo**: en cada fase el sistema es más útil que en la anterior, no hace falta esperar al final para usarlo.
