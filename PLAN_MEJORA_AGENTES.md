# PLAN MAESTRO: Maximizar Inteligencia del Sistema Multi-Agente

## Filosofia: Calidad > Tokens

Basado en investigacion de mejores practicas 2025-2026:
- **Reflection Pattern** (DeepLearning.ai, Andrew Ng): generar → criticar → refinar mejora calidad 30-40%
- **Multi-Agent Debate** (MIT/Berkeley): agentes verificandose entre si reducen errores factuales 30%+
- **Hierarchical CoT** (ICML 2025): razonamiento estructurado mejora precision 6.2% y reduce longitud 13.9%
- **Temperature por rol**: 0.2 para precision, 0.7 para creatividad (IBM, PromptingGuide.ai)
- **Quality Gates**: criterios explicitos de aceptacion antes de emitir respuesta
- **Grounding con fuentes**: anclar respuestas a datos verificables elimina alucinaciones

---

## FASE 1: Infraestructura del Orquestador (`core/agents.py`)

### 1.1 Nuevos campos en AgentDefinition (linea 32)

Agregar campos al dataclass:

```python
@dataclass
class AgentDefinition:
    id: str
    name: str
    emoji: str
    division: str
    division_name: str
    description: str
    color: str
    tools: list[str]
    system_prompt: str
    quick_actions: list[dict] = field(default_factory=list)
    # --- NUEVOS CAMPOS ---
    temperature: float = 0.7          # Temperatura de respuesta final por agente
    agent_type: str = "general"       # "analytical" | "creative" | "critical" | "operational"
    knowledge_files: list[str] = field(default_factory=list)  # KB selectiva por agente
    quality_criteria: str = ""        # Criterios de calidad inyectados al prompt
    output_format: str = ""           # Formato esperado de output
    restrictions: str = ""            # Limites y restricciones explicitas
    uncertainty_handling: str = ""    # Que hacer cuando no sabe
    search_instructions: str = ""     # Como usar herramientas de busqueda
    requires_quality_gate: bool = True # Si debe pasar por verificacion
```

### 1.2 Actualizar `load_agents()` (linea 123)

Leer los nuevos campos del YAML con defaults seguros:

```python
agent = AgentDefinition(
    # ... campos existentes ...
    temperature=data.get("temperature", 0.7),
    agent_type=data.get("agent_type", "general"),
    knowledge_files=data.get("knowledge_files", []),
    quality_criteria=data.get("quality_criteria", ""),
    output_format=data.get("output_format", ""),
    restrictions=data.get("restrictions", ""),
    uncertainty_handling=data.get("uncertainty_handling", ""),
    search_instructions=data.get("search_instructions", ""),
    requires_quality_gate=data.get("requires_quality_gate", True),
)
```

### 1.3 Temperatura por agente en `run_agent_stream()` (linea 652)

Cambiar la llamada final de streaming para usar `agent.temperature`:

```python
# ANTES:
stream = await self._call_llm(messages, temperature=RESPONSE_TEMPERATURE, ...)

# DESPUES:
stream = await self._call_llm(messages, temperature=agent.temperature, ...)
```

Mismo cambio en `run_agent()` (linea 544) y `_resolve_tools()` (linea 467 — mantener TOOL_TEMPERATURE para tool calling).

### 1.4 KB Selectiva en `_build_system_prompt()` (linea 329)

Cambiar la carga de KB para ser selectiva por agente:

```python
async def _build_system_prompt(self, agent: AgentDefinition) -> str:
    parts = []

    # 1. KB selectiva (solo archivos relevantes para este agente)
    if agent.knowledge_files:
        kb_parts = []
        kb_dir = DOCS_DIR / "knowledge_base"
        for fname in agent.knowledge_files:
            fpath = kb_dir / fname
            if fpath.exists():
                kb_parts.append(fpath.read_text(encoding="utf-8", errors="replace"))
        if kb_parts:
            parts.append(
                "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia):\n"
                + "\n\n".join(kb_parts)
            )
    elif self._kb:
        # Fallback: cargar toda la KB si no hay archivos especificos
        parts.append(
            "CONTEXTO DE LA CANDIDATA (usa esta informacion como referencia):\n"
            + self._kb
        )

    # 2. Fecha y hora (existente, sin cambios)
    # ...

    # 3. System prompt del agente (existente)
    parts.append(agent.system_prompt)

    # 4. NUEVO: Restricciones explicitas del agente
    if agent.restrictions:
        parts.append(f"RESTRICCIONES Y LIMITES (OBLIGATORIOS):\n{agent.restrictions}")

    # 5. NUEVO: Formato de output esperado
    if agent.output_format:
        parts.append(f"FORMATO DE RESPUESTA OBLIGATORIO:\n{agent.output_format}")

    # 6. NUEVO: Criterios de calidad
    if agent.quality_criteria:
        parts.append(f"CRITERIOS DE CALIDAD (tu respuesta DEBE cumplir todos):\n{agent.quality_criteria}")

    # 7. NUEVO: Manejo de incertidumbre especifico
    if agent.uncertainty_handling:
        parts.append(f"CUANDO NO TENGAS INFORMACION SUFICIENTE:\n{agent.uncertainty_handling}")

    # 8. NUEVO: Instrucciones de busqueda
    if agent.search_instructions:
        parts.append(f"INSTRUCCIONES PARA USO DE HERRAMIENTAS:\n{agent.search_instructions}")

    # 9. Memorias (existente, sin cambios)
    # ...

    # 10. Instrucciones de memoria (existente)
    # ...

    # 11. Reglas anti-alucinacion MEJORADAS
    parts.append(ANTI_HALLUCINATION_RULES)  # Ver seccion 1.7

    # 12. NUEVO: Chain-of-Thought obligatorio para agentes analiticos
    if agent.agent_type in ("analytical", "critical"):
        parts.append(COT_INSTRUCTIONS)  # Ver seccion 1.8

    return "\n\n---\n\n".join(parts)
```

### 1.5 Quality Gate: Reflection Pattern (NUEVO)

Nuevo metodo `_quality_gate()` que se ejecuta despues de la respuesta final en pipelines multi-agente. Aplica el patron Generate → Critique → Refine.

```python
QUALITY_GATE_PROMPT = """Eres un verificador de calidad para una plataforma de campana politica.
Evalua la siguiente respuesta del agente "{agent_name}" contra estos criterios:

CRITERIOS DE EVALUACION:
1. PRECISION FACTUAL: Todos los datos, cifras, fechas y nombres son verificables? Hay fuentes citadas?
2. COHERENCIA: La respuesta es logica y no se contradice internamente?
3. COMPLETITUD: Responde completamente la pregunta del usuario?
4. ACCIONABILIDAD: Las recomendaciones son concretas y ejecutables?
5. ALINEACION: Es coherente con la estrategia de campana de Paloma Valencia?
6. FORMATO: Cumple con el formato de salida esperado?

CRITERIOS ESPECIFICOS DEL AGENTE:
{quality_criteria}

PREGUNTA ORIGINAL DEL USUARIO:
{user_message}

RESPUESTA A EVALUAR:
{response}

Responde con un JSON:
{{"pass": true/false, "score": 1-10, "issues": ["lista de problemas encontrados"], "improvements": "version mejorada si score < 7, o vacio si la respuesta es buena"}}
"""

async def _quality_gate(
    self, agent: AgentDefinition, user_message: str, response: str
) -> tuple[bool, str]:
    """
    Evalua la respuesta y opcionalmente la mejora.
    Returns: (passed, improved_response_or_original)
    """
    if not agent.requires_quality_gate or not response.strip():
        return True, response

    prompt = QUALITY_GATE_PROMPT.format(
        agent_name=agent.name,
        quality_criteria=agent.quality_criteria or "Ninguno especifico",
        user_message=user_message[:2000],
        response=response[:6000],
    )

    try:
        result = await self._call_llm(
            [{"role": "system", "content": prompt}],
            temperature=0.1,  # Maxima precision para evaluacion
            max_tokens=4096,
            timeout=45,
        )
        raw = result.choices[0].message.content or ""
        # Parsear JSON
        if raw.startswith("```"):
            raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
        evaluation = json.loads(raw)

        score = evaluation.get("score", 10)
        if score < 7 and evaluation.get("improvements"):
            logger.info(f"[QualityGate] {agent.name}: score={score}, refinando respuesta")
            return False, evaluation["improvements"]
        return True, response
    except Exception as e:
        logger.warning(f"[QualityGate] Error evaluando: {e}")
        return True, response  # Si falla, pasar la respuesta original
```

### 1.6 Integrar Quality Gate en `run_agent_stream()` (linea 651)

Despues de generar la respuesta final streaming, ejecutar quality gate y si no pasa, emitir la version mejorada:

```python
# Despues de recolectar toda la respuesta streaming...
# Solo para el ULTIMO agente en pipeline multi-agente

if agent.requires_quality_gate and full_response:
    yield {"event": "thinking", "data": json.dumps({
        "message": "Verificando calidad de la respuesta...",
        "type": "quality_check"
    })}
    passed, improved = await self._quality_gate(agent, user_message, full_response)
    if not passed and improved != full_response:
        # Emitir respuesta mejorada reemplazando la anterior
        yield {"event": "quality_refined", "data": improved}
```

**NOTA:** El quality gate agrega 1 llamada extra al LLM por request. Con DeepSeek esto es ~$0.002 por request. Insignificante vs el salto de calidad.

### 1.7 Reglas Anti-Alucinacion Mejoradas (reemplaza lineas 376-390)

```python
ANTI_HALLUCINATION_RULES = """
REGLAS DE PRECISION Y VERACIDAD (OBLIGATORIAS — VIOLARLAS ES INACEPTABLE):

1. NUNCA INVENTES: No inventes datos, cifras, estadisticas, nombres, fechas, URLs, ni hechos.
   Si no tienes informacion verificada, di: "No tengo datos verificados sobre esto."

2. CITA FUENTES: Cuando uses informacion de herramientas, SIEMPRE indica:
   - Nombre de la fuente/herramienta
   - Fecha del dato (si disponible)
   - URL (si disponible)
   Formato: "Segun [fuente] ([fecha]): [dato]"

3. ERRORES DE HERRAMIENTAS: Si una herramienta retorna error o sin resultados:
   - Informa al usuario: "La consulta a [herramienta] no arrojo resultados"
   - NO improvises una respuesta alternativa basada en suposiciones
   - Sugiere una consulta alternativa o fuente diferente

4. HECHOS vs ANALISIS: Distingue SIEMPRE con marcadores explicitos:
   - HECHO VERIFICADO: "[dato con fuente]"
   - ANALISIS PROPIO: "Mi analisis sugiere que..."
   - HIPOTESIS: "Es posible que... (sin confirmar)"

5. INFORMACION INCOMPLETA: Si la informacion es parcial o desactualizada:
   - Advierte: "Esta informacion es parcial/puede estar desactualizada"
   - Indica que datos FALTAN y donde podrian encontrarse

6. NUMEROS Y FECHAS: Cuando cites cifras:
   - Redondea solo cuando indiques que es aproximado
   - Nunca presentes estimaciones como datos exactos
   - Si la cifra viene de una fuente, citala

7. AUTOCORRECCION: Si durante tu respuesta detectas que algo que dijiste
   no esta respaldado por tus fuentes, corrigelo inmediatamente.
"""
```

### 1.8 Chain-of-Thought para Agentes Analiticos (NUEVO)

```python
COT_INSTRUCTIONS = """
INSTRUCCIONES DE RAZONAMIENTO ESTRUCTURADO:

Antes de generar tu respuesta final, RAZONA internamente siguiendo estos pasos:

1. COMPRENSION: Que me esta pidiendo exactamente el usuario?
2. DATOS DISPONIBLES: Que informacion tengo de las herramientas consultadas?
3. GAPS: Que informacion me FALTA? Es critica o puedo responder sin ella?
4. ANALISIS: Que patrones, conexiones o contradicciones detecto en los datos?
5. CONFIANZA: Que tan seguro estoy de mis conclusiones? (Alta/Media/Baja)
6. RESPUESTA: Ahora genero mi respuesta estructurada basada en los pasos anteriores.

Incluye tu razonamiento de forma IMPLICITA en la respuesta (no muestres los pasos 1-5
al usuario, pero deja que guien la calidad y profundidad de tu analisis).
"""
```

### 1.9 Mejora del Prompt Inter-Ronda de Tools (linea 644)

```python
# ANTES:
"Con base en esos resultados, responde a mi pregunta. Si necesitas mas datos, usa otra herramienta."

# DESPUES:
messages.append({
    "role": "user",
    "content": (
        "Analiza los resultados de las herramientas que consultaste.\n\n"
        "DECIDE:\n"
        "A) Si tienes SUFICIENTE informacion verificable para responder completamente, "
        "genera tu respuesta final ahora.\n"
        "B) Si necesitas MAS datos, usa una herramienta DIFERENTE o un query DIFERENTE "
        "al anterior. NO repitas la misma busqueda.\n"
        "C) Si las herramientas fallaron o no dieron resultados, informa al usuario "
        "y sugiere alternativas.\n\n"
        "IMPORTANTE: Prioriza fuentes colombianas confiables (El Tiempo, El Espectador, "
        "Semana, La Silla Vacia, ColombiaCheck, DANE, DNP)."
    ),
})
```

### 1.10 Mejora del Clasificador de Intent (linea 163)

Reescribir `_build_classification_prompt` para forzar quality_gate en pipelines multi-agente:

```python
def _build_classification_prompt(self) -> str:
    lines = []
    for agent in self._agents.values():
        tools_str = ", ".join(agent.tools[:5]) if agent.tools else "ninguna"
        lines.append(
            f"- {agent.id}: {agent.name} ({agent.agent_type}) — "
            f"{agent.description} [tools: {tools_str}]"
        )
    catalog = "\n".join(lines)
    return (
        "Eres un planificador de tareas experto para una plataforma de campana politica. "
        "Dado el mensaje del usuario, crea un PLAN OPTIMO de agentes.\n\n"
        "REGLAS DE PLANIFICACION:\n"
        "1. Para preguntas simples, informativas o de un solo dominio: usa SOLO 1 agente\n"
        "2. Para tareas que combinan investigacion + creacion: usa 2-3 agentes en secuencia\n"
        "3. Orden OBLIGATORIO: investigacion/analisis PRIMERO, luego creacion/accion\n"
        "4. Cada agente recibe los resultados del anterior como contexto\n"
        "5. La 'task' debe ser una instruccion CLARA, ESPECIFICA y ACCIONABLE\n"
        "6. Maximo 3 agentes por plan\n"
        "7. Si el plan incluye agentes de tipo 'creative' (contenido, video, ads), "
        "asegurate de que un agente 'analytical' investigue PRIMERO\n"
        "8. Si la pregunta involucra datos criticos (legal, fiscal, crisis), "
        "SIEMPRE incluye un agente de verificacion como reality_checker al final\n\n"
        "ESTRATEGIAS COMUNES:\n"
        "- Crear contenido: trend_researcher o deep_researcher → content_writer\n"
        "- Analizar candidato: political_profiler o social_media_radar → analyst_reporter\n"
        "- Planear video: trend_researcher → video_director\n"
        "- Verificar informacion: deep_researcher → reality_checker\n"
        "- Crisis: social_media_radar → crisis_predictor → incident_response_commander\n\n"
        f"AGENTES DISPONIBLES:\n{catalog}\n\n"
        "Responde UNICAMENTE con un JSON array valido:\n"
        '[{"agent_id": "<id>", "task": "<instruccion especifica para este agente>"}]'
    )
```

### 1.11 Handoff Estructurado Entre Agentes (linea 321)

Cambiar el contexto acumulado de texto plano a formato estructurado:

```python
# ANTES:
accumulated_context += f"\n\n[{agent.name}]:\n{agent_response}"

# DESPUES:
# Pedir al agente que genere un resumen de handoff
handoff_summary = await self._generate_handoff(agent, agent_response)
accumulated_context += f"\n\n## [{agent.name}] — Resultados:\n{handoff_summary}"
```

Nuevo metodo:

```python
HANDOFF_PROMPT = (
    "Resume los DATOS CLAVE de tu respuesta anterior para que el siguiente agente "
    "pueda trabajar con ellos. Incluye:\n"
    "- DATOS DUROS: cifras, fechas, nombres, URLs encontrados\n"
    "- HALLAZGOS PRINCIPALES: 3-5 puntos clave\n"
    "- FUENTES CONSULTADAS: lista de fuentes usadas\n"
    "- GAPS: que informacion NO pudiste encontrar\n"
    "Se conciso pero completo. Max 800 palabras."
)

async def _generate_handoff(self, agent: AgentDefinition, response: str) -> str:
    """Genera un resumen estructurado para pasar al siguiente agente."""
    if len(response) < 500:
        return response  # Respuestas cortas no necesitan resumen

    try:
        result = await self._call_llm(
            [
                {"role": "system", "content": HANDOFF_PROMPT},
                {"role": "user", "content": f"Tu respuesta fue:\n\n{response[:8000]}"},
            ],
            temperature=0.2,
            max_tokens=2000,
            timeout=30,
        )
        return result.choices[0].message.content or response
    except Exception:
        return response[:4000]  # Fallback: truncar
```

### 1.12 Aumentar MAX_TOOL_ROUNDS (linea 25)

```python
# ANTES:
MAX_TOOL_ROUNDS = 3

# DESPUES:
MAX_TOOL_ROUNDS = 5  # Mas rondas = investigacion mas profunda
```

Justificacion: La investigacion muestra que mas rondas de herramientas permiten busquedas complementarias. El costo extra en tokens es minimo vs el salto en calidad de datos recolectados.

---

## FASE 2: System Prompts de los 28 Agentes (YAML)

Para CADA agente, agregar los nuevos campos YAML. Aqui van las especificaciones por agente:

### Temperaturas por tipo de agente:

| Tipo | Temperatura | Agentes |
|------|-------------|---------|
| **critical** | 0.15 | reality_checker, legal_compliance_checker, fiscal_control |
| **analytical** | 0.3 | deep_researcher, analyst_reporter, political_profiler, crisis_predictor, trend_researcher, social_media_radar, search_query_analyst, executive_summary_generator, feedback_synthesizer, youtube_interview_analyst, social_media_responder |
| **operational** | 0.4 | cerebro_central, legal_agent, message_manager, calendar_manager, incident_response_commander, social_media_crisis, platform_guide, whatsapp_chatbot |
| **creative** | 0.7 | content_writer, video_director, ad_creative_strategist, report_distribution_agent, cultural_intelligence_strategist, behavioral_nudge_engine |

### Knowledge files selectivos por agente:

| Agente | Archivos KB necesarios |
|--------|----------------------|
| whatsapp_chatbot | perfil_paloma.txt, faq_ciudadano.txt, voz_paloma.txt, info_practica.txt, objeciones_y_defensas.txt |
| content_writer | perfil_paloma.txt, voz_paloma.txt, contexto_colombia_2026.txt |
| video_director | perfil_paloma.txt, voz_paloma.txt |
| legal_agent, legal_compliance_checker | marco_juridico_electoral.txt, perfil_paloma.txt |
| fiscal_control | marco_juridico_electoral.txt |
| cerebro_central | perfil_paloma.txt, contexto_colombia_2026.txt, voz_paloma.txt |
| deep_researcher, political_profiler | perfil_paloma.txt, contexto_colombia_2026.txt |
| crisis_predictor, incident_response_commander, social_media_crisis | perfil_paloma.txt, contexto_colombia_2026.txt |
| platform_guide | guia_plataforma.txt |
| social_media_radar, social_media_responder, analyst_reporter | perfil_paloma.txt, contexto_colombia_2026.txt |
| trend_researcher, search_query_analyst | contexto_colombia_2026.txt |
| executive_summary_generator | perfil_paloma.txt, contexto_colombia_2026.txt |
| ad_creative_strategist | perfil_paloma.txt, voz_paloma.txt, marco_juridico_electoral.txt |
| cultural_intelligence_strategist | perfil_paloma.txt, contexto_colombia_2026.txt |
| behavioral_nudge_engine | perfil_paloma.txt, contexto_colombia_2026.txt |
| report_distribution_agent | perfil_paloma.txt, voz_paloma.txt |
| feedback_synthesizer | perfil_paloma.txt, contexto_colombia_2026.txt |
| message_manager | perfil_paloma.txt, voz_paloma.txt |
| calendar_manager | perfil_paloma.txt, info_practica.txt |
| youtube_interview_analyst | perfil_paloma.txt, contexto_colombia_2026.txt |
| reality_checker | perfil_paloma.txt, contexto_colombia_2026.txt, marco_juridico_electoral.txt |

### Campos nuevos que se agregan a TODOS los 28 agentes:

Cada YAML recibira bloques como estos (ejemplo para `deep_researcher`):

```yaml
temperature: 0.3
agent_type: "analytical"
knowledge_files:
  - perfil_paloma.txt
  - contexto_colombia_2026.txt

restrictions: |
  1. NUNCA publiques informacion sin verificar de al menos 2 fuentes independientes
  2. NUNCA reveles fuentes confidenciales o metodologias de inteligencia internas
  3. NUNCA hagas acusaciones directas — usa "hallazgos que ameritan investigacion"
  4. NUNCA generes perfiles de personas privadas (solo figuras publicas)
  5. Si encuentras informacion sensible (legal, seguridad), escala al equipo humano
  6. NO uses informacion de redes sociales anonimas como fuente primaria
  7. Cumple Ley 996 de Garantias Electorales en todo analisis

quality_criteria: |
  Una respuesta de ALTA CALIDAD debe:
  1. Citar al menos 3 fuentes verificables con nombre, fecha y URL
  2. Distinguir claramente HECHOS (con fuente) de ANALISIS (tu interpretacion)
  3. Incluir timeline de eventos cuando sea relevante
  4. Identificar explicitamente que informacion NO se pudo verificar
  5. Tener recomendaciones concretas y accionables (no genericas)
  6. Evaluar credibilidad de cada fuente (alta/media/baja)
  7. Conectar hallazgos con implicaciones para la campana

output_format: |
  ### 1. Resumen Ejecutivo (3-5 oraciones)
  ### 2. Contexto
  ### 3. Hallazgos Principales
  Para cada hallazgo:
  - **Hallazgo:** [descripcion]
  - **Fuente:** [nombre] ([fecha]) — Credibilidad: [alta/media/baja]
  - **Evidencia:** [dato concreto]
  ### 4. Analisis (implicaciones para campana)
  ### 5. Actores Clave Involucrados
  ### 6. Timeline de Eventos
  ### 7. Datos No Verificados / Gaps
  ### 8. Recomendaciones Estrategicas
  ### 9. Fuentes Consultadas

uncertainty_handling: |
  - Si no encuentras informacion despues de 2 busquedas diferentes, declara:
    "No encontre informacion verificable sobre [tema]. Fuentes consultadas: [lista]"
  - Si solo tienes 1 fuente, marca como: "[FUENTE UNICA — requiere verificacion adicional]"
  - Si la informacion es contradictoria entre fuentes, presenta ambas versiones
  - Nunca rellenes gaps de informacion con suposiciones
  - Sugiere fuentes alternativas donde podria encontrarse la informacion faltante

search_instructions: |
  ESTRATEGIA DE BUSQUEDA (sigue este orden):
  1. PRIMERA BUSQUEDA: query especifico y corto (3-5 palabras clave, incluye "Colombia" si aplica)
  2. SEGUNDA BUSQUEDA: query complementario con angulo diferente
  3. Si necesitas mas datos: usa firecrawl_scrape para profundizar en URLs relevantes
  4. Para datos cuantitativos: usa google_trends con keywords en español
  5. Para datos historicos del sistema: usa rag_search_news o rag_search_profiles

  REGLAS:
  - Queries CORTOS y ESPECIFICOS, no oraciones completas
  - Incluye el año "2026" en queries de noticias recientes
  - Si una busqueda no da resultados, reformula con sinonimos
  - NUNCA repitas el mismo query — siempre varia terminos
  - Prioriza fuentes: El Tiempo, El Espectador, Semana, La Silla Vacia, ColombiaCheck, DANE
```

Se hara lo mismo para los 28 agentes, adaptando cada campo al rol especifico.

**Los 21 agentes que NO tienen restricciones recibiran un bloque `restrictions` personalizado.**
**Los 24 agentes sin criterios de calidad recibiran `quality_criteria` personalizado.**
**Los 13 agentes sin formato definido recibiran `output_format` personalizado.**

---

## FASE 3: Calidad de Datos y Herramientas (`core/tools.py`)

### 3.1 Source Scoring en `_web_search()` (linea 2128)

Agregar sistema de confiabilidad de fuentes:

```python
# Fuentes colombianas tier-1 (alta confiabilidad)
_TIER1_DOMAINS = {
    "eltiempo.com", "elespectador.com", "semana.com", "lasillavacia.com",
    "colombiacheck.com", "caracol.com.co", "rcnradio.com", "bluradio.com",
    "wradio.com.co", "pulzo.com", "infobae.com", "bbc.com", "reuters.com",
    "apnews.com", "france24.com",
}

# Fuentes institucionales (maxima confiabilidad)
_INSTITUTIONAL_DOMAINS = {
    "dane.gov.co", "dnp.gov.co", "registraduria.gov.co", "cnecolombia.gov.co",
    "funcionpublica.gov.co", "contraloria.gov.co", "procuraduria.gov.co",
    "senado.gov.co", "camara.gov.co", "corteconstitucional.gov.co",
    "banrep.gov.co", "minhacienda.gov.co", "secop.gov.co",
}

# Fuentes de baja confiabilidad
_LOW_TRUST_DOMAINS = {
    "reddit.com", "quora.com", "yahoo.com", "answers.com",
    "blogspot.com", "wordpress.com",
}

def _score_source(url: str) -> tuple[str, int]:
    """Clasifica una fuente y retorna (etiqueta, score 1-3)."""
    from urllib.parse import urlparse
    domain = urlparse(url).netloc.replace("www.", "")
    if domain in _INSTITUTIONAL_DOMAINS:
        return "FUENTE INSTITUCIONAL", 3
    if domain in _TIER1_DOMAINS:
        return "FUENTE CONFIABLE", 2
    if domain in _LOW_TRUST_DOMAINS:
        return "FUENTE NO VERIFICADA", 0
    return "FUENTE GENERAL", 1
```

Modificar el formato de salida de `_web_search`:

```python
# En el loop de formateo (linea 2161):
for r in results:
    title = r.get("title", "Sin titulo")
    body = r.get("body", "")
    href = r.get("href", "")
    label, score = _score_source(href)
    formatted.append(f"[{label}] **{title}**\n{body}\nURL: {href}\n")

# Reordenar: fuentes confiables primero
results.sort(key=lambda r: _score_source(r.get("href", ""))[1], reverse=True)
```

### 3.2 Enriquecimiento automatico de queries

```python
async def _web_search(arguments: dict) -> str:
    query = arguments.get("query", "")
    max_results = arguments.get("max_results", 8)  # Subir default de 5 a 8
    # ...

    # Auto-enriquecer query si no tiene contexto geografico
    query_lower = query.lower()
    needs_geo = not any(w in query_lower for w in [
        "colombia", "colombian", "bogota", "medellin", "cali",
        "paloma valencia", "petro", "uribe"
    ])
    if needs_geo and "global" not in query_lower:
        query = f"{query} Colombia"
```

### 3.3 Nota de fecha en resultados web_search

```python
# Al final del formatted output:
formatted.append(
    "\n⚠️ NOTA: Las fechas de publicacion no estan disponibles en busqueda web. "
    "Verifica la actualidad de cada resultado antes de citarlo como reciente."
)
```

---

## FASE 4: Frontend — Soporte para Quality Gate

### 4.1 Nuevo evento SSE `quality_refined` en `useOrchestratorChat.ts`

Agregar listener para el evento de refinamiento:

```typescript
es.addEventListener("quality_refined", (e) => {
    const improved = (e as MessageEvent).data;
    const idx = activeIdxRef.current;
    if (idx >= 0 && idx < stepsRef.current.length) {
        const steps = [...stepsRef.current];
        steps[idx] = {
            ...steps[idx],
            response: improved,  // Reemplaza con version mejorada
        };
        stepsRef.current = steps;
    }
    scheduleFlush();
});
```

### 4.2 Nuevo evento SSE `quality_refined` en `useSSEChat.ts`

Mismo patron para el chat directo:

```typescript
es.addEventListener("quality_refined", (e) => {
    contentRef.current = (e as MessageEvent).data;
    scheduleFlush();
});
```

---

## ORDEN DE IMPLEMENTACION

```
Paso 1: agents.py — AgentDefinition + load_agents (nuevos campos)
Paso 2: agents.py — _build_system_prompt (KB selectiva + nuevos bloques)
Paso 3: agents.py — temperatura por agente en run_agent_stream y run_agent
Paso 4: agents.py — ANTI_HALLUCINATION_RULES y COT_INSTRUCTIONS mejorados
Paso 5: agents.py — prompt inter-ronda mejorado
Paso 6: agents.py — _build_classification_prompt mejorado
Paso 7: agents.py — _generate_handoff (handoff estructurado)
Paso 8: agents.py — _quality_gate (reflection pattern)
Paso 9: agents.py — integrar quality gate en run_agent_stream y run_orchestrator_stream
Paso 10: agents.py — MAX_TOOL_ROUNDS = 5
Paso 11: tools.py — source scoring + enriquecimiento queries + nota de fechas
Paso 12-39: Los 28 YAML de agentes (uno por uno, con todos los campos nuevos)
Paso 40: useOrchestratorChat.ts — evento quality_refined
Paso 41: useSSEChat.ts — evento quality_refined
```

## ARCHIVOS A MODIFICAR

| Archivo | Tipo de cambio |
|---------|---------------|
| `services/paloma-os/core/agents.py` | Modificacion mayor (dataclass, system prompt, quality gate, handoff, clasificador) |
| `services/paloma-os/core/tools.py` | Modificacion media (source scoring, query enrichment) |
| `services/paloma-os/agents/*.yaml` (x28) | Modificacion media (nuevos campos por agente) |
| `frontend/src/hooks/useOrchestratorChat.ts` | Modificacion menor (1 evento nuevo) |
| `frontend/src/hooks/useSSEChat.ts` | Modificacion menor (1 evento nuevo) |

**Total: 31 archivos a modificar**

## IMPACTO EN TOKENS/COSTO

| Componente | Tokens extra por request | Justificacion |
|------------|------------------------|---------------|
| KB selectiva | -2000 a -5000 (AHORRA) | Carga solo archivos relevantes |
| Nuevos bloques de prompt | +500 a +1500 | Restricciones, calidad, formato, incertidumbre |
| CoT para analiticos | +200 | Instrucciones de razonamiento |
| Quality Gate | +2000-4000 (1 LLM call extra) | Evaluacion + posible refinamiento |
| Handoff estructurado | +1000-2000 (1 LLM call extra, solo multi-agente) | Resumen para siguiente agente |
| Prompt inter-ronda mejorado | +100 | Instrucciones mas claras |
| Source scoring | +50 por resultado | Etiquetas de confiabilidad |

**Neto estimado:** +2000-5000 tokens por request con quality gate activo.
**A cambio:** Respuestas verificadas, estructuradas, con fuentes, sin alucinaciones.
