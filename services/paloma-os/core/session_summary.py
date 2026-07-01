"""
PipeOs - Compactación rolling de historial de conversación.

Sin compactación, una sesión larga (10+ turnos) genera dos problemas:
  1. El classifier (last 3 msgs) pierde el hilo del turno 7 que referencia el turno 2.
  2. El context window del LLM se llena con conversación previa que no aporta.

`compact_history` resume los mensajes más viejos en bullet points y conserva los
últimos N raw para que el modelo tenga matiz reciente Y memoria larga sin gastar
tokens linealmente.

El resumen se genera con un LLM call corto (~150 tokens output, sin tools, sin
thinking) y se inyecta como mensaje de role `system` antes del tail raw.
"""
from __future__ import annotations

import logging
from typing import Any

from config import get_llm_client, MODEL_NAME

logger = logging.getLogger("paloma_os.session_summary")

# Umbral conservador: por debajo de 10 turnos, ~3-5k tokens raw caben sin
# problema en el context window de DeepSeek V4. Compactar antes introduce
# trabajo y riesgo de perder matiz. 10 es el punto donde realmente hace falta.
DEFAULT_MAX_TURNS = 10

# Tope blando del summary. ~150 tokens output ≈ 600 chars.
SUMMARY_MAX_TOKENS = 250
SUMMARY_TEMPERATURE = 0.2


_SUMMARY_SYSTEM_PROMPT = (
    "Eres un compactador de conversaciones para un asistente de análisis e información política. "
    "Recibirás los mensajes más viejos de un chat y debes producir un resumen "
    "ULTRA conciso en bullet points (máx 8 bullets) que capture:\n"
    "- Qué pidió el usuario y qué se le respondió en cada bloque relevante.\n"
    "- Decisiones tomadas, datos clave citados, candidatos/temas mencionados.\n"
    "- Pendientes o promesas explícitas (ej: 'usuario pedirá luego X').\n\n"
    "REGLAS:\n"
    "- NO inventes. Si no hay info en un punto, omítelo.\n"
    "- Conserva nombres propios, fechas, números literales.\n"
    "- Sin saludos ni meta-comentarios. Empieza directo con los bullets.\n"
    "- Output EXCLUSIVAMENTE el resumen — el receptor lo usará como contexto."
)


async def compact_history(
    history: list[dict[str, Any]],
    *,
    max_turns: int = DEFAULT_MAX_TURNS,
) -> tuple[str, list[dict[str, Any]]]:
    """Compacta `history` si supera `max_turns`.

    Args:
        history: Lista de mensajes [{role, content}, ...] en orden cronológico.
        max_turns: Cuántos mensajes raw conservar al final.

    Returns:
        (summary_text, tail_messages). Si no hace falta compactar, summary_text
        es "" y tail_messages == history.
    """
    if not history or len(history) <= max_turns:
        return "", history or []

    older = history[:-max_turns]
    tail = history[-max_turns:]

    # Construir transcript plano de los mensajes viejos
    lines = []
    for msg in older:
        role = msg.get("role", "user")
        content = (msg.get("content") or "").strip()
        if not content:
            continue
        # Cap por mensaje para evitar prompts gigantes (un assistant verboso
        # de 8k tokens no debería dominar el resumen).
        if len(content) > 1500:
            content = content[:1500] + " […truncado…]"
        lines.append(f"[{role}] {content}")

    if not lines:
        return "", tail

    transcript = "\n\n".join(lines)

    try:
        client = get_llm_client()
        response = await client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {"role": "system", "content": _SUMMARY_SYSTEM_PROMPT},
                {"role": "user", "content": transcript},
            ],
            temperature=SUMMARY_TEMPERATURE,
            max_tokens=SUMMARY_MAX_TOKENS,
            timeout=30,
        )
        summary = (response.choices[0].message.content or "").strip()
        if summary:
            logger.info(
                f"[session_summary] compactados {len(older)} msgs → {len(summary)} chars"
            )
        return summary, tail
    except Exception as e:
        # No-fail: si falla el resumen, devolvemos el history completo. El
        # caller decide si truncar duro o aceptar el costo. La conversación
        # nunca se rompe por un fallo aquí.
        logger.warning(f"[session_summary] resumen falló: {e}")
        return "", history


def inject_summary_message(
    summary: str,
    tail: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Devuelve `[system: summary] + tail` si hay summary, si no `tail` tal cual.

    El mensaje de resumen se etiqueta como `[RESUMEN DE SESIÓN PREVIA]` para que
    el modelo sepa distinguirlo de instrucciones del agente.
    """
    if not summary:
        return tail
    return [
        {
            "role": "system",
            "content": f"[RESUMEN DE SESIÓN PREVIA]\n{summary}\n[FIN RESUMEN]",
        },
        *tail,
    ]
