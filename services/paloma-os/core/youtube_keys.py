"""
PalomaOS - YouTube API Key Rotation Manager.

Gestiona multiples YouTube Data API v3 keys con rotacion automatica ante
quotaExceeded + circuit breaker hasta el reset UTC diario.

Uso tipico:
    from core.youtube_keys import execute_with_rotation

    response = execute_with_rotation(
        lambda yt: yt.search().list(q="foo", ...).execute()
    )
    if response is None:
        # Todas las keys agotadas hasta el reset
        return []

Comportamiento:
- Lee lista de keys de env YOUTUBE_API_KEYS (coma-separada) o fallback
  a YOUTUBE_API_KEY singular.
- Al recibir 403 + quotaExceeded: marca la key actual como exhausted
  y reintenta con la siguiente.
- Una key marcada exhausted se recupera automaticamente al pasar el
  reset UTC de cuota (~08:00 UTC, midnight Pacific).
- Estado se persiste en /app/cache/youtube_keys_state.json para
  sobrevivir restarts del container.
"""
import json
import os
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, List, Optional, TypeVar

from logger import get_logger

logger = get_logger("youtube_keys")

_STATE_FILE = Path("/app/cache/youtube_keys_state.json")

T = TypeVar("T")


def _load_keys_from_env() -> List[str]:
    """Lee keys: YOUTUBE_API_KEYS (plural, coma-separado) > YOUTUBE_API_KEY."""
    raw = os.getenv("YOUTUBE_API_KEYS", "").strip()
    if raw:
        keys = [k.strip() for k in raw.split(",") if k.strip()]
    else:
        single = os.getenv("YOUTUBE_API_KEY", "").strip()
        keys = [single] if single else []
    # Filtrar duplicados preservando orden
    seen = set()
    unique = []
    for k in keys:
        if k and k not in seen:
            seen.add(k)
            unique.append(k)
    return unique


def _next_quota_reset_utc() -> datetime:
    """YouTube reset de cuota: medianoche Pacific (07:00 UTC PDT / 08:00 UTC PST).
    Retornamos 08:00 UTC del siguiente dia como cota segura (vuelve "activa"
    unos minutos tarde, aceptable).
    """
    now = datetime.now(timezone.utc)
    reset = now.replace(hour=8, minute=0, second=0, microsecond=0)
    if now >= reset:
        reset += timedelta(days=1)
    return reset


class YouTubeKeyManager:
    """Stateful manager con thread-safety para acceso desde workers multi-loop."""

    def __init__(self):
        self._keys: List[str] = _load_keys_from_env()
        self._state: dict = self._load_state()
        self._lock = threading.Lock()
        if self._keys:
            logger.info(f"[YouTubeKeys] Cargadas {len(self._keys)} key(s)")
        else:
            logger.warning("[YouTubeKeys] Ninguna key configurada (YOUTUBE_API_KEYS / YOUTUBE_API_KEY)")

    def _load_state(self) -> dict:
        if _STATE_FILE.exists():
            try:
                data = json.loads(_STATE_FILE.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    return data
            except (json.JSONDecodeError, OSError) as e:
                logger.warning(f"[YouTubeKeys] Estado corrupto, reiniciando: {e}")
        return {}

    def _save_state(self) -> None:
        try:
            _STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
            tmp = _STATE_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(self._state, indent=2), encoding="utf-8")
            tmp.replace(_STATE_FILE)
        except OSError as e:
            logger.warning(f"[YouTubeKeys] No se pudo persistir estado: {e}")

    def _gc_expired(self) -> None:
        """Elimina entradas exhausted cuyo tiempo de reset ya paso."""
        now_iso = datetime.now(timezone.utc).isoformat()
        to_remove = [
            k for k, v in self._state.items()
            if v.get("exhausted_until", "") < now_iso
        ]
        for k in to_remove:
            logger.info(f"[YouTubeKeys] Key #{k} recuperada (paso reset UTC)")
            del self._state[k]
        if to_remove:
            self._save_state()

    def get_active_key(self) -> Optional[str]:
        """Retorna la primera key que no este exhausted, o None si todas lo estan."""
        with self._lock:
            self._gc_expired()
            for i, key in enumerate(self._keys):
                if str(i) not in self._state:
                    return key
        return None

    def mark_exhausted(self, key: str) -> None:
        """Marca una key como agotada hasta el proximo reset UTC."""
        with self._lock:
            try:
                idx = self._keys.index(key)
            except ValueError:
                logger.warning("[YouTubeKeys] mark_exhausted con key desconocida")
                return
            reset_at = _next_quota_reset_utc()
            self._state[str(idx)] = {
                "exhausted_until": reset_at.isoformat(),
                "marked_at": datetime.now(timezone.utc).isoformat(),
            }
            self._save_state()
            logger.warning(
                f"[YouTubeKeys] Key #{idx} AGOTADA, "
                f"reintentar despues de {reset_at.isoformat()}"
            )

    def status(self) -> dict:
        """Estado agregado para endpoints de diagnostico."""
        with self._lock:
            self._gc_expired()
            exhausted = [
                {
                    "index": int(k),
                    "exhausted_until": v.get("exhausted_until"),
                    "marked_at": v.get("marked_at"),
                }
                for k, v in self._state.items()
            ]
            active_count = len(self._keys) - len(exhausted)
            return {
                "total_keys": len(self._keys),
                "active": active_count,
                "exhausted": exhausted,
                "next_reset_utc": _next_quota_reset_utc().isoformat(),
            }


_manager: Optional[YouTubeKeyManager] = None


def get_manager() -> YouTubeKeyManager:
    """Singleton thread-safe del manager."""
    global _manager
    if _manager is None:
        _manager = YouTubeKeyManager()
    return _manager


def get_active_youtube_key() -> Optional[str]:
    """Helper publico — retorna la key activa, o None si todas agotadas."""
    return get_manager().get_active_key()


def mark_youtube_key_exhausted(key: str) -> None:
    """Helper publico — marca una key como quotaExceeded."""
    get_manager().mark_exhausted(key)


def _is_quota_exceeded(exc: Exception) -> bool:
    """Detecta si una excepcion de googleapiclient es quotaExceeded."""
    msg = str(exc).lower()
    return "quotaexceeded" in msg or ("403" in msg and "quota" in msg)


def build_youtube_client(key: Optional[str] = None):
    """Construye un cliente youtube v3 con la key dada (o la activa)."""
    try:
        from googleapiclient.discovery import build
    except ImportError as e:
        raise RuntimeError("google-api-python-client no instalado") from e
    k = key or get_active_youtube_key()
    if not k:
        raise RuntimeError("Sin YouTube API keys activas")
    return build("youtube", "v3", developerKey=k, cache_discovery=False)


def execute_with_rotation(
    request_fn: Callable[[object], T],
    *,
    reset_client_between_keys: bool = True,
) -> Optional[T]:
    """
    Ejecuta `request_fn(youtube_client)` probando cada key disponible.

    - request_fn recibe el cliente youtube (ya construido con la key activa)
      y debe retornar el resultado de `.execute()`.
    - Si recibe quotaExceeded: marca la key y reintenta con la siguiente.
    - Si todas las keys estan agotadas: retorna None (caller decide fallback).
    - Otras HttpError: re-lanza (no son cuota, el caller maneja).
    """
    try:
        from googleapiclient.errors import HttpError
    except ImportError:
        HttpError = Exception  # type: ignore

    mgr = get_manager()
    tried: set[str] = set()
    while True:
        key = mgr.get_active_key()
        if not key or key in tried:
            if not mgr._keys:
                logger.error("[YouTubeKeys] Sin keys configuradas")
            else:
                logger.warning("[YouTubeKeys] Todas las keys agotadas, skip call")
            return None
        tried.add(key)
        try:
            yt = build_youtube_client(key=key)
        except Exception:
            logger.exception("[YouTubeKeys] No se pudo construir client")
            return None
        try:
            return request_fn(yt)
        except HttpError as e:
            if _is_quota_exceeded(e):
                mgr.mark_exhausted(key)
                continue
            raise
        except Exception as e:
            if _is_quota_exceeded(e):
                mgr.mark_exhausted(key)
                continue
            raise
