"""
PalomaOS - Event Bus de Telemetría.
Bus fire-and-forget para observabilidad del orquestador de agentes.
Emite eventos SSE a clientes del Centro Neural sin impactar rendimiento.
"""
import asyncio
import json
import time
from collections import deque
from datetime import datetime, timezone

# ---- SSE subscribers (one asyncio.Queue per connected client) ----
orchestrator_subscribers: list[asyncio.Queue] = []

# Ring buffer: new clients receive recent history on connect
recent_events: deque = deque(maxlen=200)

# In-memory daily counters (reset on server restart)
daily_stats: dict = {
    "agent_calls": 0,
    "tool_executions": 0,
    "compliance_checks": 0,
    "alerts_generated": 0,
    "tokens_used": 0,
    "active_agents": set(),
}

# Track recently active agents (agent_id -> last_active_monotonic)
# Used to show "active in last N minutes" instead of "active right now"
_RECENT_WINDOW = 300  # 5 minutes
_recently_active: dict[str, float] = {}


def emit(event_type: str, data: dict) -> None:
    """
    Fire-and-forget event emission. Synchronous, non-blocking (~1μs).
    Never raises, never blocks, never uses tokens.
    """
    event = {
        "type": event_type,
        "ts": datetime.now(timezone.utc).isoformat(),
        **data,
    }
    recent_events.append(event)

    # Track recently active agents
    agent_id = data.get("agent_id", "")
    if agent_id and event_type in ("agent_start", "tool_start", "tool_end", "activity_update", "scheduler_task"):
        _recently_active[agent_id] = time.monotonic()

    # Update daily counters
    if event_type == "agent_start":
        daily_stats["agent_calls"] += 1
        daily_stats["active_agents"].add(agent_id)
    elif event_type == "agent_end":
        daily_stats["active_agents"].discard(agent_id)
        daily_stats["tokens_used"] += data.get("tokens", 0)
    elif event_type == "tool_end":
        daily_stats["tool_executions"] += 1
    elif event_type == "compliance_check":
        daily_stats["compliance_checks"] += 1
    elif event_type == "alert_created":
        daily_stats["alerts_generated"] += 1
    elif event_type == "activity_update":
        if data.get("status") == "running":
            daily_stats["agent_calls"] += 1
            daily_stats["active_agents"].add(agent_id)
        elif data.get("status") in ("success", "error"):
            daily_stats["active_agents"].discard(agent_id)
            daily_stats["tokens_used"] += data.get("tokens_used", 0)
    elif event_type == "scheduler_task":
        daily_stats["agent_calls"] += 1

    # Broadcast to all connected Neural Center clients
    payload = json.dumps(event, ensure_ascii=False, default=str)
    for q in list(orchestrator_subscribers):
        try:
            q.put_nowait(payload)
        except asyncio.QueueFull:
            pass


def get_recently_active_agents() -> list[str]:
    """Agents that had activity in the last _RECENT_WINDOW seconds."""
    now = time.monotonic()
    cutoff = now - _RECENT_WINDOW
    active = [aid for aid, ts in _recently_active.items() if ts >= cutoff and aid]
    # Clean up old entries
    for aid in list(_recently_active):
        if _recently_active[aid] < cutoff:
            del _recently_active[aid]
    return active


def get_daily_stats() -> dict:
    """Serializable snapshot of daily counters."""
    # Use recently active (last 5 min) as "active" — more useful than
    # strictly "running right now" which is almost always 0
    recently = get_recently_active_agents()
    strictly_active = list(daily_stats["active_agents"])
    # Merge: show strictly active + recently active
    active_set = set(strictly_active) | set(recently)
    return {
        "agent_calls": daily_stats["agent_calls"],
        "tool_executions": daily_stats["tool_executions"],
        "compliance_checks": daily_stats["compliance_checks"],
        "alerts_generated": daily_stats["alerts_generated"],
        "tokens_used": daily_stats["tokens_used"],
        "active_agents": list(active_set),
        "active_count": len(active_set),
    }
