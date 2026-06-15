"""
Camera Vision - Bus de eventos en vivo (SSE).

Mismo patron thread-safe que event_bus.py: los eventos pueden emitirse desde el
worker (otro event loop) y deben entregarse a las Queue de los clientes SSE que
viven en el loop principal. Usamos event_bus.get_main_loop() +
call_soon_threadsafe para brincar al loop principal sin romper el SSE.
"""
import asyncio
import json

import event_bus

# Una Queue por cliente SSE conectado al Video Wall.
camera_event_subscribers: list[asyncio.Queue] = []


def emit_camera_event(payload: dict) -> None:
    """Fire-and-forget: difunde un evento/deteccion a los clientes del muro.
    Nunca lanza, nunca bloquea."""
    data = json.dumps(payload, ensure_ascii=False, default=str)
    main_loop = event_bus.get_main_loop()
    current = None
    try:
        current = asyncio.get_running_loop()
    except RuntimeError:
        pass
    for q in list(camera_event_subscribers):
        try:
            if main_loop is not None and current is not main_loop and main_loop.is_running():
                main_loop.call_soon_threadsafe(q.put_nowait, data)
            else:
                q.put_nowait(data)
        except (asyncio.QueueFull, RuntimeError):
            pass
