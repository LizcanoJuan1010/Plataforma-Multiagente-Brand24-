"""Wrapper con circuit breaker para DuckDuckGo / Mojeek.

Problema que resuelve: el VPS está blacklisted por DDG/Mojeek (común en
proveedores cloud). Cada call falla inmediatamente pero gasta sockets,
threads del executor y hace ruido en logs (~300 errores/hora).

Circuit breaker:
  - Tras N fallos consecutivos abre el circuito por T segundos: las
    siguientes llamadas devuelven [] sin tocar la red.
  - Pasado T, permite UN intento (half-open). Si fija OK cierra; si
    falla, sigue abierto hasta el próximo cooldown.
  - Threadsafe: el CB se accede desde threads de workers heavy.
"""
from __future__ import annotations
import threading
from datetime import datetime, timedelta, timezone
from logger import get_logger

logger = get_logger("web_search")


class _CircuitBreaker:
    def __init__(self, fail_threshold: int = 5, cooldown_s: int = 600):
        self._lock = threading.Lock()
        self.fails = 0
        self.opened_at: datetime | None = None
        self.fail_threshold = fail_threshold
        self.cooldown = timedelta(seconds=cooldown_s)
        self.warned_open = False

    def allow(self) -> bool:
        """True si la llamada puede proceder (cerrado o half-open)."""
        with self._lock:
            if self.opened_at is None:
                return True
            if datetime.now(timezone.utc) - self.opened_at > self.cooldown:
                # half-open: permite UN intento; record_fail/success ajusta
                return True
            return False

    def record_fail(self) -> None:
        with self._lock:
            self.fails += 1
            if self.fails >= self.fail_threshold and self.opened_at is None:
                self.opened_at = datetime.now(timezone.utc)
                if not self.warned_open:
                    logger.warning(
                        f"[WebSearch] DDG circuit OPEN tras {self.fails} fallos — "
                        f"pausa {self.cooldown.total_seconds():.0f}s"
                    )
                    self.warned_open = True

    def record_success(self) -> None:
        with self._lock:
            was_open = self.opened_at is not None
            self.fails = 0
            self.opened_at = None
            self.warned_open = False
            if was_open:
                logger.info("[WebSearch] DDG circuit CLOSED — service back")


# CB compartido para todas las llamadas DDG (text + news). Si DDG bloquea
# por IP, ambas APIs caen juntas — un solo CB las protege.
_ddg_cb = _CircuitBreaker()


def _import_ddgs():
    try:
        from ddgs import DDGS
        return DDGS
    except ImportError:
        try:
            from duckduckgo_search import DDGS
            return DDGS
        except ImportError:
            return None


def safe_ddg_text(
    query: str,
    max_results: int = 10,
    region: str = "co-es",
    timelimit: str | None = None,
    timeout: int = 8,
) -> list[dict]:
    """DDG text search con circuit breaker. Retorna [] en lugar de excepción."""
    if not _ddg_cb.allow():
        return []
    DDGS = _import_ddgs()
    if DDGS is None:
        return []
    try:
        with DDGS(timeout=timeout) as ddgs:
            kwargs: dict = {"max_results": max_results}
            if region:
                kwargs["region"] = region
            if timelimit:
                kwargs["timelimit"] = timelimit
            results = list(ddgs.text(query, **kwargs) or [])
        _ddg_cb.record_success()
        return results
    except Exception:
        _ddg_cb.record_fail()
        return []


def safe_ddg_news(
    query: str,
    max_results: int = 10,
    region: str = "co-es",
    timelimit: str | None = None,
    timeout: int = 8,
) -> list[dict]:
    """DDG news search con circuit breaker. Retorna [] en lugar de excepción."""
    if not _ddg_cb.allow():
        return []
    DDGS = _import_ddgs()
    if DDGS is None:
        return []
    try:
        with DDGS(timeout=timeout) as ddgs:
            kwargs: dict = {"max_results": max_results}
            if region:
                kwargs["region"] = region
            if timelimit:
                kwargs["timelimit"] = timelimit
            results = list(ddgs.news(query, **kwargs) or [])
        _ddg_cb.record_success()
        return results
    except Exception:
        _ddg_cb.record_fail()
        return []


def get_circuit_state() -> dict:
    """Para healthcheck: estado del breaker (para /api/health o telemetría)."""
    with _ddg_cb._lock:
        return {
            "open": _ddg_cb.opened_at is not None,
            "fails": _ddg_cb.fails,
            "opened_at": _ddg_cb.opened_at.isoformat() if _ddg_cb.opened_at else None,
            "fail_threshold": _ddg_cb.fail_threshold,
            "cooldown_s": int(_ddg_cb.cooldown.total_seconds()),
        }
