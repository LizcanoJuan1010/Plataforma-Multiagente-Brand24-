"""
AI-powered exam document processing and interpretation.
Uses DeepSeek (via OpenAI SDK) to classify exams, extract parameters,
generate clinical interpretations, and detect alerts.
"""
import json

from openai import AsyncOpenAI

from config import OPENAI_API_KEY, OPENAI_API_BASE, MODEL_NAME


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

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_API_BASE)

        raw_text = ""
        try:
            response = await client.chat.completions.create(
                model=MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"TEXTO DEL EXAMEN:\n\n{texto_extraido}"},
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

        client = AsyncOpenAI(api_key=OPENAI_API_KEY, base_url=OPENAI_API_BASE)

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
