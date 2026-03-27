"""
PalomaOS - File locks para escrituras concurrentes.
Previene race conditions en operaciones read-modify-write sobre JSON files.
"""
import asyncio
import threading
from pathlib import Path

_async_locks: dict[str, asyncio.Lock] = {}
_sync_lock = threading.Lock()  # Protects the dict itself


def get_file_lock(filepath: Path) -> asyncio.Lock:
    """Retorna un asyncio.Lock unico por filepath."""
    key = str(filepath.resolve())
    with _sync_lock:
        if key not in _async_locks:
            _async_locks[key] = asyncio.Lock()
        return _async_locks[key]
