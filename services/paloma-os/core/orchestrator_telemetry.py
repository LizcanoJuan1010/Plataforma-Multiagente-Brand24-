"""
PalomaOS - Orchestrator Telemetry.
SSE broadcasting de eventos de telemetria en tiempo real para el Centro Neural.
Emite: agent_start/end, tool_start/end, activity_update, scheduler_task, alert_created.
"""
import asyncio
import json
from collections import deque
from datetime import datetime, timezone

from core.agents import AgentOrchestrator, DIVISIONS


# ---- SSE Subscribers ----

telemetry_subscribers: list[asyncio.Queue] = []
recent_telemetry: deque = deque(maxlen=200)

# Cumulative stats (reset when server restarts)
_stats = {
    "agent_calls": 0,
    "tool_executions": 0,
    "compliance_checks": 0,
    "alerts_generated": 0,
    "tokens_used": 0,
    "active_agents": [],
    "active_count": 0,
}
_active_agents: set[str] = set()


def emit_event(event: dict):
    """Emite un evento de telemetria a todos los subscribers SSE."""
    event.setdefault("ts", datetime.now(timezone.utc).isoformat())
    recent_telemetry.append(event)

    # Update cumulative stats
    etype = event.get("type", "")
    if etype == "agent_start":
        _stats["agent_calls"] += 1
        if event.get("agent_id"):
            _active_agents.add(event["agent_id"])
    elif etype == "agent_end":
        if event.get("agent_id"):
            _active_agents.discard(event["agent_id"])
    elif etype in ("tool_end", "tool_start"):
        if etype == "tool_end":
            _stats["tool_executions"] += 1
    elif etype == "compliance_check":
        _stats["compliance_checks"] += 1
    elif etype in ("alert_created", "legal_alert"):
        _stats["alerts_generated"] += 1
    elif etype == "activity_update":
        if event.get("status") == "running" and event.get("agent_id"):
            _active_agents.add(event["agent_id"])
        elif event.get("status") in ("success", "error") and event.get("agent_id"):
            _active_agents.discard(event["agent_id"])
        if event.get("tokens_used"):
            _stats["tokens_used"] += event["tokens_used"]
    elif etype == "scheduler_task":
        pass

    _stats["active_agents"] = list(_active_agents)
    _stats["active_count"] = len(_active_agents)

    # Broadcast to SSE subscribers
    dead = []
    for queue in telemetry_subscribers:
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            dead.append(queue)
    for q in dead:
        if q in telemetry_subscribers:
            telemetry_subscribers.remove(q)


def get_stats() -> dict:
    """Retorna las estadisticas acumuladas del orquestador."""
    return dict(_stats)


def get_stats_with_divisions(orchestrator: AgentOrchestrator | None) -> dict:
    """Retorna stats + divisiones formateadas para el frontend."""
    divisions = []
    if orchestrator:
        grouped = orchestrator.get_agents_by_division()
        for div_id, agents in grouped.items():
            div_meta = DIVISIONS.get(div_id, {})
            divisions.append({
                "id": div_id,
                "name": div_meta.get("name", div_id),
                "color": div_meta.get("color", "#6B7280"),
                "agent_count": len(agents),
                "agents": [
                    {
                        "id": a.id,
                        "name": a.name,
                        "emoji": a.emoji,
                        "color": a.color,
                    }
                    for a in agents
                ],
            })

    return {
        "stats": get_stats(),
        "divisions": divisions,
    }
