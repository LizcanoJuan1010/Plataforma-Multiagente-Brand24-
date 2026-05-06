"""
AI-powered exam document processing and interpretation.
Uses DeepSeek (via OpenAI SDK) to classify exams, extract parameters,
generate clinical interpretations, and detect alerts.
"""
import json

from openai import AsyncOpenAI

from config import OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME

# Timeout por llamada al LLM desde el módulo de exámenes. Debe ser menor que el
# timeout del proxy (nginx: 300s) para devolver error estructurado antes del 504.
EXAM_AI_TIMEOUT = 240.0
# Límite de caracteres del texto extraído que se envía al LLM. Evita que un PDF
# enorme dispare un timeout: el modelo tarda con contextos muy largos y casi
# siempre los datos relevantes están en las primeras páginas.
MAX_TEXT_CHARS_FOR_AI = 60_000


class ExamAIService:
    """Service for AI-powered exam document analysis."""

    @staticmethod
    async def process_exam_document(
        texto_extraido: str,
        paciente_info: dict | None = None,
    ) -> dict:
        """
        Send extracted text to DeepSeek to:
        1. Classify exam type
        2. Extract parameters with values, units, ranges
        3. Generate clinical interpretation
        4. Detect alerts

        Returns structured JSON with all extracted data.
        """
        # Build patient context
        paciente_context = ""
        if paciente_info:
            paciente_context = f"""
CONTEXTO DEL PACIENTE:
- Sexo: {paciente_info.get('sexo_biologico', 'No especificado')}
- Edad: {paciente_info.get('edad', 'No especificada')} años
- Condiciones: {', '.join(paciente_info.get('condiciones', [])) or 'Ninguna registrada'}
- Medicamentos: {', '.join(paciente_info.get('medicamentos', [])) or 'Ninguno registrado'}
- Alergias: {', '.join(paciente_info.get('alergias', [])) or 'Ninguna registrada'}
"""

        system_prompt = f"""Eres un analista de laboratorio clinico y radiologia experto. Analiza el siguiente texto extraido de un examen medico.

INSTRUCCIONES ESTRICTAS:
1. Identifica el tipo de examen (categoria y tipo especifico)
2. Extrae la fecha del examen si aparece
3. Extrae la institucion/laboratorio si aparece
4. Extrae CADA parametro/resultado con su valor numerico, unidad y rango de referencia
5. Genera un resumen clinico breve
6. Lista hallazgos relevantes (valores anormales)
7. Sugiere posibles diagnosticos asociados (NO definitivos)
8. Genera alertas para valores fuera de rango
9. Recomienda seguimiento si aplica

{paciente_context}

Responde EXCLUSIVAMENTE en formato JSON valido con esta estructura exacta:
{{
  "tipo_examen_detectado": "hemograma",
  "categoria_detectada": "laboratorio",
  "nombre_examen": "Hemograma Completo",
  "fecha_detectada": "2026-04-02",
  "institucion_detectada": "Laboratorio Colcan",
  "profesional_detectado": null,
  "parametros": [
    {{
      "nombre": "Hemoglobina",
      "codigo_sugerido": "hemoglobina",
      "valor": 11.2,
      "valor_texto": "11.2",
      "unidad": "g/dL",
      "rango_min": 12.0,
      "rango_max": 15.5,
      "estado": "bajo",
      "confianza": 0.95
    }}
  ],
  "resumen_clinico": "Hemograma con hallazgo de anemia leve...",
  "hallazgos": ["Hemoglobina por debajo del rango normal", "VCM bajo sugiere componente microcitico"],
  "diagnosticos_sugeridos": [
    {{"nombre": "Anemia ferropenica", "probabilidad": "alta", "cie10": "D50"}}
  ],
  "recomendaciones": ["Solicitar ferritina serica", "Control en 3 meses"],
  "alertas": [
    {{"nivel": "warning", "mensaje": "Hemoglobina baja: 11.2 g/dL"}}
  ],
  "confianza_general": 0.90
}}

Si no puedes extraer un campo, usa null. Si no hay parametros claros, devuelve lista vacia.
NO inventes datos. Solo extrae lo que esta en el texto."""

        client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
            timeout=EXAM_AI_TIMEOUT,
        )

        raw_text = ""
        try:
            texto_para_ia = texto_extraido
            if len(texto_para_ia) > MAX_TEXT_CHARS_FOR_AI:
                texto_para_ia = (
                    texto_para_ia[:MAX_TEXT_CHARS_FOR_AI]
                    + f"\n\n[... texto truncado: {len(texto_extraido) - MAX_TEXT_CHARS_FOR_AI} caracteres adicionales omitidos para la IA ...]"
                )

            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"TEXTO DEL EXAMEN:\n\n{texto_para_ia}"},
                ],
                temperature=0.1,
                max_tokens=4000,
            )

            raw_text = response.choices[0].message.content.strip()

            # Handle markdown code blocks wrapping JSON
            cleaned = raw_text
            if cleaned.startswith("```"):
                lines = cleaned.split("\n")
                json_lines = []
                in_block = False
                for line in lines:
                    if line.strip().startswith("```"):
                        in_block = not in_block
                        continue
                    json_lines.append(line)
                cleaned = "\n".join(json_lines)

            result = json.loads(cleaned)
            result["_raw_response"] = response.choices[0].message.content
            result["_tokens_used"] = (
                response.usage.total_tokens if response.usage else 0
            )
            return result

        except json.JSONDecodeError as e:
            return {
                "error": f"No se pudo parsear la respuesta de IA como JSON: {str(e)}",
                "raw_response": raw_text,
                "parametros": [],
                "confianza_general": 0,
            }
        except Exception as e:
            return {
                "error": f"Error al consultar IA: {str(e)}",
                "parametros": [],
                "confianza_general": 0,
            }

    @staticmethod
    async def interpret_results(
        resultados: list,
        paciente_info: dict | None = None,
    ) -> dict:
        """Generate clinical interpretation from structured results."""
        results_text = "\n".join(
            [
                f"- {r.get('parametro_nombre', r.get('nombre', '?'))}: "
                f"{r.get('valor', '?')} {r.get('unidad', '')} "
                f"(ref: {r.get('rango_min', '?')}-{r.get('rango_max', '?')}) "
                f"→ {r.get('estado_valor', r.get('estado', '?'))}"
                for r in resultados
            ]
        )

        paciente_context = ""
        if paciente_info:
            paciente_context = (
                f"Paciente: {paciente_info.get('sexo_biologico', '?')}, "
                f"{paciente_info.get('edad', '?')} años."
            )

        client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
            timeout=EXAM_AI_TIMEOUT,
        )

        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "Eres un medico internista experto. Interpreta estos "
                            "resultados de laboratorio de forma clara y profesional. "
                            f"{paciente_context} Responde en español colombiano "
                            "profesional. Sé conciso pero completo."
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"Resultados:\n{results_text}\n\n"
                            "Genera: 1) Resumen clinico 2) Hallazgos relevantes "
                            "3) Recomendaciones"
                        ),
                    },
                ],
                temperature=0.2,
                max_tokens=1500,
            )
            return {
                "interpretacion": response.choices[0].message.content,
                "modelo": MODEL_NAME,
            }
        except Exception as e:
            return {"interpretacion": f"Error: {str(e)}", "modelo": MODEL_NAME}

    # ==================================================================
    # Phase 4: Advanced AI Methods
    # ==================================================================

    @staticmethod
    def _clean_json_response(raw_text: str) -> str:
        """Strip markdown code-block wrappers from an LLM JSON response."""
        cleaned = raw_text.strip()
        if cleaned.startswith("```"):
            lines = cleaned.split("\n")
            json_lines = []
            in_block = False
            for line in lines:
                if line.strip().startswith("```"):
                    in_block = not in_block
                    continue
                json_lines.append(line)
            cleaned = "\n".join(json_lines)
        return cleaned

    @staticmethod
    async def generate_consolidated_summary(
        paciente_id: str,
        exams_data: list,
        paciente_info: dict | None = None,
    ) -> dict:
        """
        Generate a consolidated clinical summary from multiple exams.
        Used for patient overview and clinical reports.
        """
        if not exams_data:
            return {
                "resumen_general": "No hay examenes registrados para este paciente.",
                "hallazgos_clave": [],
                "tendencias": [],
                "factores_riesgo": [],
                "examenes_seguimiento": [],
                "areas_prioridad": [],
                "total_examenes_analizados": 0,
            }

        # Build text from all exams
        exams_text_parts = []
        for i, exam in enumerate(exams_data, 1):
            part = f"EXAMEN {i}: {exam.get('nombre_examen', 'Sin nombre')}\n"
            part += f"  Tipo: {exam.get('tipo_examen_codigo', '?')} | Categoria: {exam.get('categoria_codigo', '?')}\n"
            part += f"  Fecha: {exam.get('fecha_realizacion', exam.get('creado_en', '?'))}\n"
            part += f"  Estado: {exam.get('estado', '?')}\n"
            resultados = exam.get("resultados", [])
            if resultados:
                part += "  Resultados:\n"
                for r in resultados:
                    part += (
                        f"    - {r.get('parametro_nombre', '?')}: {r.get('valor', '?')} "
                        f"{r.get('unidad', '')} (ref: {r.get('rango_min', '?')}-{r.get('rango_max', '?')}) "
                        f"-> {r.get('estado_valor', '?')}\n"
                    )
            else:
                part += "  Sin resultados registrados.\n"
            exams_text_parts.append(part)

        exams_text = "\n".join(exams_text_parts)

        paciente_context = ""
        if paciente_info:
            paciente_context = f"""
CONTEXTO DEL PACIENTE:
- Sexo: {paciente_info.get('sexo_biologico', 'No especificado')}
- Edad: {paciente_info.get('edad', 'No especificada')} anos
- Condiciones: {', '.join(paciente_info.get('condiciones', [])) or 'Ninguna registrada'}
- Medicamentos: {', '.join(paciente_info.get('medicamentos', [])) or 'Ninguno registrado'}
- Alergias: {', '.join(paciente_info.get('alergias', [])) or 'Ninguna registrada'}
"""

        system_prompt = f"""Eres un medico internista experto. Analiza los siguientes examenes medicos de un paciente y genera un resumen clinico consolidado.

{paciente_context}

INSTRUCCIONES:
1. Evalua el estado de salud general basado en TODOS los examenes
2. Identifica hallazgos clave que cruzan multiples examenes
3. Detecta tendencias (mejoras o deterioros) entre examenes
4. Identifica factores de riesgo
5. Sugiere examenes de seguimiento necesarios
6. Prioriza areas de preocupacion

Responde EXCLUSIVAMENTE en JSON valido con esta estructura:
{{
  "resumen_general": "Evaluacion global del estado de salud...",
  "hallazgos_clave": [
    {{"hallazgo": "Descripcion", "severidad": "alta|media|baja", "examenes_relacionados": ["tipo1"]}}
  ],
  "tendencias": [
    {{"parametro": "nombre", "direccion": "mejorando|empeorando|estable", "detalle": "descripcion"}}
  ],
  "factores_riesgo": [
    {{"factor": "Descripcion", "nivel": "alto|medio|bajo", "evidencia": "datos que lo soportan"}}
  ],
  "examenes_seguimiento": [
    {{"nombre": "Nombre del examen", "razon": "Por que se recomienda", "urgencia": "urgente|pronto|rutina"}}
  ],
  "areas_prioridad": [
    {{"area": "Sistema o area clinica", "descripcion": "Por que es prioridad", "acciones_sugeridas": ["accion1"]}}
  ]
}}"""

        client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
            timeout=EXAM_AI_TIMEOUT,
        )
        raw_text = ""
        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"EXAMENES DEL PACIENTE ({len(exams_data)} examenes):\n\n{exams_text}"},
                ],
                temperature=0.2,
                max_tokens=4000,
            )
            raw_text = response.choices[0].message.content.strip()
            cleaned = ExamAIService._clean_json_response(raw_text)
            result = json.loads(cleaned)
            result["total_examenes_analizados"] = len(exams_data)
            result["_tokens_used"] = response.usage.total_tokens if response.usage else 0
            return result

        except json.JSONDecodeError as e:
            return {
                "error": f"No se pudo parsear la respuesta de IA: {str(e)}",
                "raw_response": raw_text,
                "resumen_general": "",
                "hallazgos_clave": [],
                "tendencias": [],
                "factores_riesgo": [],
                "examenes_seguimiento": [],
                "areas_prioridad": [],
                "total_examenes_analizados": len(exams_data),
            }
        except Exception as e:
            return {
                "error": f"Error al consultar IA: {str(e)}",
                "resumen_general": "",
                "hallazgos_clave": [],
                "total_examenes_analizados": len(exams_data),
            }

    @staticmethod
    async def suggest_missing_exams(
        paciente_info: dict,
        existing_exam_types: list,
        last_exam_dates: dict,
    ) -> list:
        """
        Based on patient profile (age, sex, conditions, medications),
        suggest exams that should be done but haven't been.
        Uses clinical guidelines.
        """
        paciente_context = f"""PERFIL DEL PACIENTE:
- Sexo biologico: {paciente_info.get('sexo_biologico', 'No especificado')}
- Edad: {paciente_info.get('edad', 'No especificada')} anos
- Condiciones activas: {', '.join(paciente_info.get('condiciones', [])) or 'Ninguna registrada'}
- Medicamentos actuales: {', '.join(paciente_info.get('medicamentos', [])) or 'Ninguno registrado'}
- Alergias: {', '.join(paciente_info.get('alergias', [])) or 'Ninguna registrada'}

EXAMENES YA REALIZADOS:
- Tipos: {', '.join(existing_exam_types) if existing_exam_types else 'Ninguno'}
- Ultimas fechas: {json.dumps(last_exam_dates, default=str) if last_exam_dates else 'Sin datos'}
"""

        system_prompt = f"""Eres un medico internista experto en medicina preventiva y tamizaje. Basandote en guias clinicas internacionales (USPSTF, ACS, AHA, ADA), sugiere examenes que el paciente deberia realizarse.

{paciente_context}

CONSIDERA:
1. Tamizaje rutinario por edad y sexo (ej: mamografia, PSA, colonoscopia, densitometria)
2. Monitoreo especifico por condiciones (ej: HbA1c para diabeticos, perfil lipidico para cardiovascular)
3. Monitoreo por medicamentos (ej: funcion hepatica con estatinas, funcion renal con IECA)
4. Examenes vencidos (mas de 1 ano desde el ultimo)
5. Examenes que nunca se han realizado pero deberian haberse hecho

Responde EXCLUSIVAMENTE en JSON valido con esta estructura:
[
  {{
    "tipo_examen": "codigo_tipo",
    "nombre": "Nombre del examen",
    "razon": "Razon clinica basada en guias",
    "prioridad": "alta|media|baja",
    "frecuencia_recomendada": "cada 6 meses|anual|cada 2 anos|unica vez",
    "guia_referencia": "USPSTF 2024, ADA 2025, etc.",
    "categoria": "tamizaje|monitoreo_condicion|monitoreo_medicamento|vencido"
  }}
]

Solo sugiere examenes clinicamente justificados. NO inventes guias. Si no hay sugerencias, devuelve lista vacia."""

        client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
            timeout=EXAM_AI_TIMEOUT,
        )
        raw_text = ""
        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": "Genera las sugerencias de examenes para este paciente."},
                ],
                temperature=0.2,
                max_tokens=3000,
            )
            raw_text = response.choices[0].message.content.strip()
            cleaned = ExamAIService._clean_json_response(raw_text)
            result = json.loads(cleaned)
            if not isinstance(result, list):
                result = result.get("sugerencias", []) if isinstance(result, dict) else []
            return result

        except json.JSONDecodeError as e:
            return [{"error": f"No se pudo parsear respuesta de IA: {str(e)}", "raw_response": raw_text}]
        except Exception as e:
            return [{"error": f"Error al consultar IA: {str(e)}"}]

    @staticmethod
    async def detect_longitudinal_patterns(
        paciente_id: str,
        trends_data: dict,
        paciente_info: dict | None = None,
    ) -> dict:
        """
        Analyze all parameter trends to detect concerning patterns.
        e.g., progressively rising creatinine, declining hemoglobin, etc.
        """
        if not trends_data:
            return {
                "patterns": [],
                "correlations": [],
                "warnings": [],
                "recommendations": [],
                "total_parametros_analizados": 0,
            }

        # Build text with all trend data
        trends_text_parts = []
        for codigo, trend_info in trends_data.items():
            part = f"PARAMETRO: {trend_info.get('parametro', codigo)} ({codigo})\n"
            part += f"  Total mediciones: {trend_info.get('total_mediciones', 0)}\n"
            puntos = trend_info.get("puntos", [])
            if puntos:
                part += "  Historial (cronologico):\n"
                for p in puntos:
                    part += f"    {p.get('fecha', '?')}: {p.get('valor', '?')} {p.get('unidad', '')} [{p.get('estado', '?')}]\n"
            trends_text_parts.append(part)

        trends_text = "\n".join(trends_text_parts)

        paciente_context = ""
        if paciente_info:
            paciente_context = f"""
CONTEXTO DEL PACIENTE:
- Sexo: {paciente_info.get('sexo_biologico', 'No especificado')}
- Edad: {paciente_info.get('edad', 'No especificada')} anos
- Condiciones: {', '.join(paciente_info.get('condiciones', [])) or 'Ninguna'}
- Medicamentos: {', '.join(paciente_info.get('medicamentos', [])) or 'Ninguno'}
"""

        system_prompt = f"""Eres un medico internista experto en analisis de tendencias clinicas. Analiza las tendencias longitudinales de los parametros de laboratorio de este paciente.

{paciente_context}

INSTRUCCIONES:
1. Identifica patrones preocupantes (ej: creatinina subiendo progresivamente)
2. Busca correlaciones entre parametros (ej: hemoglobina baja + ferritina baja = anemia ferropenica)
3. Detecta senales de alerta temprana antes de que valores se vuelvan criticos
4. Genera recomendaciones accionables

Responde EXCLUSIVAMENTE en JSON valido con esta estructura:
{{
  "patterns": [
    {{
      "parametro": "nombre",
      "tipo_patron": "ascendente|descendente|oscilante|deterioro_progresivo|mejoria",
      "descripcion": "Descripcion del patron",
      "severidad": "alta|media|baja",
      "velocidad_cambio": "rapido|gradual|lento"
    }}
  ],
  "correlations": [
    {{
      "parametros": ["param1", "param2"],
      "tipo_correlacion": "directa|inversa",
      "significado_clinico": "Que implica esta correlacion",
      "condicion_sugerida": "Posible condicion asociada"
    }}
  ],
  "warnings": [
    {{
      "titulo": "Titulo de la alerta",
      "descripcion": "Detalle",
      "urgencia": "inmediata|pronto|monitorear",
      "parametros_involucrados": ["param1"]
    }}
  ],
  "recommendations": [
    {{
      "accion": "Que hacer",
      "razon": "Por que",
      "prioridad": "alta|media|baja",
      "plazo": "inmediato|1_semana|1_mes|3_meses"
    }}
  ]
}}"""

        client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
            timeout=EXAM_AI_TIMEOUT,
        )
        raw_text = ""
        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"TENDENCIAS DE PARAMETROS ({len(trends_data)} parametros):\n\n{trends_text}"},
                ],
                temperature=0.2,
                max_tokens=4000,
            )
            raw_text = response.choices[0].message.content.strip()
            cleaned = ExamAIService._clean_json_response(raw_text)
            result = json.loads(cleaned)
            result["total_parametros_analizados"] = len(trends_data)
            result["_tokens_used"] = response.usage.total_tokens if response.usage else 0
            return result

        except json.JSONDecodeError as e:
            return {
                "error": f"No se pudo parsear respuesta de IA: {str(e)}",
                "raw_response": raw_text,
                "patterns": [],
                "correlations": [],
                "warnings": [],
                "recommendations": [],
                "total_parametros_analizados": len(trends_data),
            }
        except Exception as e:
            return {
                "error": f"Error al consultar IA: {str(e)}",
                "patterns": [],
                "correlations": [],
                "warnings": [],
                "recommendations": [],
                "total_parametros_analizados": len(trends_data),
            }

    @staticmethod
    async def compare_exams(
        exam_current: dict,
        exam_previous: dict,
        paciente_info: dict | None = None,
    ) -> dict:
        """
        Compare two exams of the same type and generate a comparative analysis.
        """
        def _format_exam(exam: dict, label: str) -> str:
            text = f"{label}: {exam.get('nombre_examen', 'Sin nombre')}\n"
            text += f"  Fecha: {exam.get('fecha_realizacion', exam.get('creado_en', '?'))}\n"
            text += f"  Institucion: {exam.get('institucion_realizacion', '?')}\n"
            resultados = exam.get("resultados", [])
            if resultados:
                text += "  Resultados:\n"
                for r in resultados:
                    text += (
                        f"    - {r.get('parametro_nombre', '?')}: {r.get('valor', '?')} "
                        f"{r.get('unidad', '')} (ref: {r.get('rango_min', '?')}-{r.get('rango_max', '?')}) "
                        f"-> {r.get('estado_valor', '?')}\n"
                    )
            else:
                text += "  Sin resultados registrados.\n"
            return text

        current_text = _format_exam(exam_current, "EXAMEN ACTUAL")
        previous_text = _format_exam(exam_previous, "EXAMEN ANTERIOR")

        paciente_context = ""
        if paciente_info:
            paciente_context = f"""
CONTEXTO DEL PACIENTE:
- Sexo: {paciente_info.get('sexo_biologico', 'No especificado')}
- Edad: {paciente_info.get('edad', 'No especificada')} anos
- Condiciones: {', '.join(paciente_info.get('condiciones', [])) or 'Ninguna'}
- Medicamentos: {', '.join(paciente_info.get('medicamentos', [])) or 'Ninguno'}
"""

        system_prompt = f"""Eres un medico internista experto. Compara estos dos examenes del mismo tipo y genera un analisis comparativo detallado.

{paciente_context}

INSTRUCCIONES:
1. Compara cada parametro entre ambos examenes
2. Evalua si hubo mejoria o deterioro
3. Determina la significancia clinica de los cambios
4. Genera insights accionables

Responde EXCLUSIVAMENTE en JSON valido con esta estructura:
{{
  "comparacion_parametros": [
    {{
      "parametro": "nombre",
      "valor_anterior": 0,
      "valor_actual": 0,
      "unidad": "",
      "cambio_absoluto": 0,
      "cambio_porcentual": 0,
      "direccion": "mejoria|deterioro|estable|sin_cambio",
      "significancia_clinica": "significativo|marginal|no_significativo",
      "comentario": "Interpretacion del cambio"
    }}
  ],
  "resumen_comparativo": "Resumen general de la comparacion",
  "mejoras": ["Parametros que mejoraron"],
  "deterioros": ["Parametros que empeoraron"],
  "sin_cambio": ["Parametros estables"],
  "evaluacion_global": "mejoria_general|deterioro_general|mixto|estable",
  "insights": ["Observaciones clinicas relevantes"],
  "recomendaciones": ["Acciones sugeridas basadas en la comparacion"]
}}"""

        client = AsyncOpenAI(
            api_key=OPENAI_API_KEY,
            base_url=OPENAI_API_BASE,
            timeout=EXAM_AI_TIMEOUT,
        )
        raw_text = ""
        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"{previous_text}\n\n{current_text}"},
                ],
                temperature=0.2,
                max_tokens=4000,
            )
            raw_text = response.choices[0].message.content.strip()
            cleaned = ExamAIService._clean_json_response(raw_text)
            result = json.loads(cleaned)
            result["_tokens_used"] = response.usage.total_tokens if response.usage else 0
            return result

        except json.JSONDecodeError as e:
            return {
                "error": f"No se pudo parsear respuesta de IA: {str(e)}",
                "raw_response": raw_text,
                "comparacion_parametros": [],
                "resumen_comparativo": "",
                "evaluacion_global": "error",
            }
        except Exception as e:
            return {
                "error": f"Error al consultar IA: {str(e)}",
                "comparacion_parametros": [],
                "resumen_comparativo": "",
                "evaluacion_global": "error",
            }
