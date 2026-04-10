"""
In-process pub/sub hub for the Salud wearables SSE stream.

Endpoint subscribers (one per browser tab) get an asyncio.Queue and receive
events tagged for them (their user_id) plus events for any group_id they're
listening to. Publishers (the Terra webhook handler and the rules engine) call
publish_user/publish_group to fan out events.

This is intentionally simple and in-process — fine for a single backend node.
If we ever scale horizontally, swap the backend for Redis pub/sub keeping
the same publish/subscribe API.
"""
from __future__ import annotations

import asyncio
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any


@dataclass
class _Subscriber:
    queue: asyncio.Queue
    user_id: str
    group_ids: set[str] = field(default_factory=set)


_user_subs: dict[str, set[_Subscriber]] = defaultdict(set)
_group_subs: dict[str, set[_Subscriber]] = defaultdict(set)


def subscribe(user_id: str, group_ids: list[str] | None = None) -> _Subscriber:
    """Registers a new subscriber. Returns the subscriber handle."""
    sub = _Subscriber(
        queue=asyncio.Queue(maxsize=256),
        user_id=user_id,
        group_ids=set(group_ids or []),
    )
    _user_subs[user_id].add(sub)
    for gid in sub.group_ids:
        _group_subs[gid].add(sub)
    return sub


def unsubscribe(sub: _Subscriber) -> None:
    """Removes a subscriber from all routing tables."""
    _user_subs.get(sub.user_id, set()).discard(sub)
    if not _user_subs.get(sub.user_id):
        _user_subs.pop(sub.user_id, None)
    for gid in list(sub.group_ids):
        _group_subs.get(gid, set()).discard(sub)
        if not _group_subs.get(gid):
            _group_subs.pop(gid, None)


async def publish_user(user_id: str, event_type: str, payload: dict[str, Any]) -> None:
    """Pushes an event to all subscribers of a given user_id."""
    msg = {"type": event_type, "data": payload}
    for sub in list(_user_subs.get(user_id, set())):
        try:
            sub.queue.put_nowait(msg)
        except asyncio.QueueFull:
            # drop oldest, push newest — health data is fine to lose-on-overflow
            try:
                sub.queue.get_nowait()
                sub.queue.put_nowait(msg)
            except Exception:
                pass


async def publish_group(group_id: str, event_type: str, payload: dict[str, Any]) -> None:
    """Pushes an event to all subscribers listening to a group_id."""
    msg = {"type": event_type, "data": payload}
    for sub in list(_group_subs.get(group_id, set())):
        try:
            sub.queue.put_nowait(msg)
        except asyncio.QueueFull:
            try:
                sub.queue.get_nowait()
                sub.queue.put_nowait(msg)
            except Exception:
                pass


def stats() -> dict[str, int]:
    return {
        "users": len(_user_subs),
        "groups": len(_group_subs),
        "total_subs": sum(len(s) for s in _user_subs.values()),
    }
