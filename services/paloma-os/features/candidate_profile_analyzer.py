"""
PalomaOS — Análisis agregado por candidato (cross-entrevistas).

Toma todas las interview_analyses de un candidato + sus candidate_positions y
sintetiza un perfil con: fortalezas, debilidades, origen/influencia, y momentos
comprometedores con citas literales. Persistido en `candidate_profiles` para
no recomputar en cada visita al dashboard.

Diseño:
- Idempotente: regenerar sobreescribe el doc anterior (timestamp marca freshness).
- Background task: igual que `raw_interview_backfill`. Estado global en dict.
- LLM: DeepSeek V4 Flash sin thinking, prompt rico con TOP citas/contradicciones
  para que la síntesis sea concreta y citable, no abstracta.
"""
from __future__ import annotations

import asyncio
import json
import logging
from collections import Counter
from datetime import datetime, timezone
from typing import Any

from config import get_llm_client, MODEL_NAME
from db import get_db

logger = logging.getLogger("paloma.candidate_profile")

# Estado en proceso por candidato. Permite que la UI haga polling y muestre
# spinner sin que un click duplicado arranque dos jobs.
_in_flight: dict[str, dict[str, Any]] = {}
_lock = asyncio.Lock()


_SYSTEM_PROMPT = (
    "Eres un analista político senior. Recibes los HALLAZGOS DE ENTREVISTAS de un candidato "
    "presidencial colombiano (citas literales, posturas extraídas, ataques, contradicciones, "
    "promesas) y debes producir un PERFIL ANALÍTICO en JSON con estos bloques:\n\n"
    "{\n"
    '  "strengths": [          // 3-6 fortalezas concretas con evidencia\n'
    '    {"title": "...", "evidence": "...", "examples": ["cita 1", "cita 2"]}\n'
    "  ],\n"
    '  "weaknesses": [         // 3-6 debilidades concretas con evidencia\n'
    '    {"title": "...", "evidence": "...", "examples": ["cita 1"]}\n'
    "  ],\n"
    '  "origin_influence": {   // De dónde es y dónde tiene más tracción\n'
    '    "region": "...",      // Región/territorio principal\n'
    '    "base": "...",        // Base electoral / segmento\n'
    '    "narrative_anchors": ["..."]  // Temas eje que repite\n'
    "  },\n"
    '  "compromising_moments": [  // Citas literales donde el candidato quedó mal\n'
    '    {\n'
    '      "quote": "...",        // CITA LITERAL — no parafrasees\n'
    '      "context": "...",       // qué pregunta o tema\n'
    '      "why_problematic": "...",\n'
    '      "video_id": "...",      // del bloque de evidencia\n'
    '      "video_title": "...",\n'
    '      "severity": "leve|moderada|grave"\n'
    "    }\n"
    "  ],\n"
    '  "narrative_summary": "..."  // 2-3 oraciones tipo executive brief\n'
    "}\n\n"
    "REGLAS DURAS:\n"
    "- NO inventes citas. Si no hay momento comprometedor explícito, devuelve compromising_moments=[].\n"
    "- Las citas en `examples` y `quote` deben venir literales del input. Si son largas, recorta con […].\n"
    "- Equidad analítica: si el candidato tiene fortalezas claras, lístalas; no fuerces debilidades.\n"
    "- Output: SOLO el JSON. Sin markdown, sin explicación previa."
)


async def _gather_candidate_data(candidate_id: str) -> dict[str, Any]:
    """Lee de Mongo todo lo relevante del candidato y arma estadísticas."""
    db = get_db()
    if db is None:
        raise RuntimeError("Mongo no disponible")

    cursor = db["interview_analyses"].find(
        {"candidate_id": candidate_id},
        {"_id": 0},
    ).sort("published_at", -1)
    interviews = await cursor.to_list(length=500)

    positions_cursor = db["candidate_positions"].find(
        {"candidate_id": candidate_id}, {"_id": 0},
    )
    positions = await positions_cursor.to_list(length=200)

    # Stats agregados
    total_views = sum(int(iv.get("views") or 0) for iv in interviews)
    total_aggr = [iv.get("summary", {}).get("aggressiveness") for iv in interviews]
    aggr_values = [a for a in total_aggr if isinstance(a, (int, float))]
    avg_aggr = round(sum(aggr_values) / len(aggr_values), 2) if aggr_values else None

    tone_counter: Counter[str] = Counter()
    topic_counter: Counter[str] = Counter()
    contradictions: list[dict] = []
    attacks: list[dict] = []
    promises: list[dict] = []
    key_quotes: list[dict] = []  # quote + source para alimentar al LLM

    for iv in interviews:
        tone = iv.get("tone")
        if tone:
            tone_counter[tone] += 1
        for pos in iv.get("positions") or []:
            topic = (pos.get("topic") or "").strip().lower()
            if topic:
                topic_counter[topic] += 1
            q = (pos.get("quote") or "").strip()
            if q:
                key_quotes.append({
                    "quote": q,
                    "topic": pos.get("topic"),
                    "stance": pos.get("stance"),
                    "video_id": iv.get("video_id"),
                    "video_title": iv.get("video_title"),
                })
        for c in iv.get("contradictions") or []:
            contradictions.append({**c, "video_id": iv.get("video_id"), "video_title": iv.get("video_title")})
        for a in iv.get("opponent_attacks") or []:
            attacks.append({**a, "video_id": iv.get("video_id"), "video_title": iv.get("video_title")})
        for pr in iv.get("promises") or []:
            promises.append({**pr, "video_id": iv.get("video_id"), "video_title": iv.get("video_title")})

    return {
        "interviews_count": len(interviews),
        "total_views": total_views,
        "avg_aggressiveness": avg_aggr,
        "tone_distribution": dict(tone_counter.most_common()),
        "main_topics": [{"topic": t, "count": c} for t, c in topic_counter.most_common(10)],
        "interviews_meta": [
            {
                "video_id": iv.get("video_id"),
                "video_title": iv.get("video_title"),
                "channel": iv.get("channel"),
                "published_at": iv.get("published_at"),
                "tone": iv.get("tone"),
                "key_points": (iv.get("summary") or {}).get("key_points") or [],
            }
            for iv in interviews[:30]  # cap para no inflar el doc final
        ],
        "key_quotes": key_quotes[:60],
        "contradictions": contradictions[:30],
        "attacks": attacks[:30],
        "promises": promises[:30],
        "positions": positions,
    }


def _build_llm_input(data: dict[str, Any], candidate_label: str) -> str:
    """Serializa los hallazgos en un input legible para el LLM. Cap a ~14k chars
    para dejar espacio al output sin reventar context window."""
    lines = [f"# Candidato: {candidate_label}"]
    lines.append(f"Total entrevistas analizadas: {data['interviews_count']}")
    lines.append(f"Visualizaciones totales: {data['total_views']:,}")
    if data["avg_aggressiveness"] is not None:
        lines.append(f"Agresividad promedio (1-10): {data['avg_aggressiveness']}")
    if data["tone_distribution"]:
        td = ", ".join(f"{t}:{c}" for t, c in data["tone_distribution"].items())
        lines.append(f"Distribución de tono: {td}")
    if data["main_topics"]:
        mt = ", ".join(f"{t['topic']} ({t['count']})" for t in data["main_topics"][:8])
        lines.append(f"Temas más recurrentes: {mt}")

    if data["positions"]:
        lines.append("\n## Posturas consolidadas")
        for p in data["positions"][:20]:
            cur = (p.get("current_stance") or "")[:200]
            lines.append(f"- [{p.get('topic')}] {cur}")

    if data["contradictions"]:
        lines.append("\n## Contradicciones detectadas (críticas para detectar momentos débiles)")
        for c in data["contradictions"][:15]:
            level = c.get("level", "")
            lines.append(
                f"- [{level}] {c.get('topic')}: antes \"{(c.get('previous_stance') or '')[:160]}\" "
                f"vs ahora \"{(c.get('current_stance') or '')[:160]}\" (video: {c.get('video_id')})"
            )

    if data["attacks"]:
        lines.append("\n## Ataques a oponentes (estilo y tono)")
        for a in data["attacks"][:12]:
            quote = (a.get("quote") or "")[:240]
            lines.append(f"- contra {a.get('opponent')}: \"{quote}\" (video: {a.get('video_id')})")

    if data["promises"]:
        lines.append("\n## Promesas de campaña")
        for pr in data["promises"][:15]:
            lines.append(f"- {pr.get('promise')}")

    if data["key_quotes"]:
        lines.append("\n## Citas literales clave (FUENTE para evidence/examples)")
        for q in data["key_quotes"][:30]:
            quote = (q.get("quote") or "")[:300]
            lines.append(
                f"- \"{quote}\" — tema: {q.get('topic')} | video: {q.get('video_id')} ({q.get('video_title')})"
            )

    blob = "\n".join(lines)
    # Cap protectivo
    if len(blob) > 14000:
        blob = blob[:14000] + "\n\n[…truncado…]"
    return blob


async def _call_llm_for_profile(blob: str) -> dict[str, Any]:
    """Llama al LLM con el blob agregado y parsea el JSON resultante.
    Si el parsing falla, devuelve un perfil mínimo con error registrado.
    """
    client = get_llm_client()
    response = await client.chat.completions.create(
        model=MODEL_NAME,
        messages=[
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": blob},
        ],
        temperature=0.2,
        max_tokens=4500,
        timeout=120,
    )
    raw = (response.choices[0].message.content or "").strip()
    # DeepSeek a veces envuelve en ```json ... ```; limpiar.
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
    try:
        return json.loads(raw)
    except Exception as e:
        logger.warning(f"[CandidateProfile] JSON parse falló: {e}; raw[:300]={raw[:300]}")
        return {
            "strengths": [],
            "weaknesses": [],
            "origin_influence": {"region": "", "base": "", "narrative_anchors": []},
            "compromising_moments": [],
            "narrative_summary": raw[:1500],  # al menos guardamos el texto crudo
            "_parse_error": str(e),
        }


async def analyze_candidate(
    candidate_id: str,
    candidate_label: str | None = None,
) -> dict[str, Any]:
    """Genera o regenera el perfil de un candidato. Persistencia en
    `candidate_profiles` (upsert por candidate_id).
    """
    async with _lock:
        # Marcar in-flight
        if candidate_id in _in_flight and _in_flight[candidate_id].get("running"):
            return {"status": "already_running", **_in_flight[candidate_id]}
        _in_flight[candidate_id] = {
            "running": True,
            "started_at": datetime.now(timezone.utc).isoformat(),
            "candidate_id": candidate_id,
        }

    try:
        data = await _gather_candidate_data(candidate_id)
        if data["interviews_count"] == 0:
            result = {
                "status": "no_interviews",
                "candidate_id": candidate_id,
                "interviews_count": 0,
            }
            _in_flight[candidate_id] = {"running": False, "finished_at": datetime.now(timezone.utc).isoformat(), **result}
            return result

        blob = _build_llm_input(data, candidate_label or candidate_id)
        llm_profile = await _call_llm_for_profile(blob)

        now = datetime.now(timezone.utc)
        doc = {
            "_id": candidate_id,
            "candidate_id": candidate_id,
            "candidate_name": candidate_label or candidate_id,
            "interviews_count": data["interviews_count"],
            "total_views": data["total_views"],
            "avg_aggressiveness": data["avg_aggressiveness"],
            "tone_distribution": data["tone_distribution"],
            "main_topics": data["main_topics"],
            "contradictions_count": len(data["contradictions"]),
            "attacks_count": len(data["attacks"]),
            "promises_count": len(data["promises"]),
            "based_on_video_ids": [iv["video_id"] for iv in data["interviews_meta"]],
            "interviews_meta": data["interviews_meta"],
            # Bloques sintéticos del LLM
            "strengths": llm_profile.get("strengths") or [],
            "weaknesses": llm_profile.get("weaknesses") or [],
            "origin_influence": llm_profile.get("origin_influence") or {},
            "compromising_moments": llm_profile.get("compromising_moments") or [],
            "narrative_summary": llm_profile.get("narrative_summary") or "",
            "generated_at": now,
            "_parse_error": llm_profile.get("_parse_error"),
        }
        db = get_db()
        if db is not None:
            await db["candidate_profiles"].update_one(
                {"_id": candidate_id},
                {"$set": doc},
                upsert=True,
            )

        result = {
            "status": "done",
            "candidate_id": candidate_id,
            "interviews_count": data["interviews_count"],
            "generated_at": now.isoformat(),
        }
        _in_flight[candidate_id] = {
            "running": False,
            "finished_at": now.isoformat(),
            **result,
        }
        return result
    except Exception as e:
        logger.exception(f"[CandidateProfile] error en analyze_candidate({candidate_id}): {e}")
        _in_flight[candidate_id] = {
            "running": False,
            "error": str(e)[:300],
            "finished_at": datetime.now(timezone.utc).isoformat(),
        }
        raise


async def get_candidate_profile(candidate_id: str) -> dict[str, Any] | None:
    """Lee el perfil cacheado. None si nunca se generó."""
    db = get_db()
    if db is None:
        return None
    doc = await db["candidate_profiles"].find_one({"_id": candidate_id})
    if not doc:
        return None
    # Serialize datetimes y ObjectIds
    if isinstance(doc.get("generated_at"), datetime):
        doc["generated_at"] = doc["generated_at"].isoformat()
    return doc


def get_in_flight(candidate_id: str) -> dict[str, Any] | None:
    return _in_flight.get(candidate_id)
