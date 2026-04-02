"""
Tests for monitor.py deduplication, response validation, date parsing,
and re-analysis protection.

These tests import the pure functions directly without needing
the full PalomaOS stack (no MongoDB, no LLM, no Telegram).
"""
import json
import hashlib
import sys
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path
from unittest.mock import patch, MagicMock
from calendar import timegm
from time import struct_time

import pytest

# Add project root to path so we can import modules
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

# Stub out heavy dependencies that monitor.py imports at module level
# so we can import the pure functions without the full stack.
_stubs = {
    "config": MagicMock(
        BASE_DIR=Path("/tmp/test_paloma_os"),
        SOCIAL_MEDIA_KEYWORDS=["Paloma Valencia", "PalomaValencia"],
    ),
    "features.activity_log": MagicMock(),
    "core.orchestrator_telemetry": MagicMock(),
    "handlers.social_media_handler": MagicMock(),
    "logger": MagicMock(get_logger=MagicMock(return_value=MagicMock())),
    "core.sentiment": MagicMock(),
    "db": MagicMock(get_db=MagicMock(return_value=None)),
    "event_bus": MagicMock(),
    "features.alert_dispatcher": MagicMock(),
}
for mod_name, stub in _stubs.items():
    sys.modules.setdefault(mod_name, stub)

# Now we can import the monitor functions
from workers.monitor import (
    _content_hash,
    _alert_title_hash,
    _is_alert_duplicate,
    _record_alert_sent,
    _is_response_usable,
    _save_item,
    _seen_item_hashes,
    _sent_alert_hashes,
    _ALERT_DEDUP_HOURS,
)


# ============================================================
# 1. Content hash tests
# ============================================================


class TestContentHash:
    def test_deterministic(self):
        """Same inputs produce same hash."""
        h1 = _content_hash("Paloma Valencia critica reforma", "https://example.com/1")
        h2 = _content_hash("Paloma Valencia critica reforma", "https://example.com/1")
        assert h1 == h2

    def test_case_insensitive_title(self):
        """Title is lowercased before hashing."""
        h1 = _content_hash("PALOMA Valencia", "https://x.com")
        h2 = _content_hash("paloma valencia", "https://x.com")
        assert h1 == h2

    def test_different_url_different_hash(self):
        """Same title, different URL -> different hash."""
        h1 = _content_hash("Noticia importante", "https://a.com/1")
        h2 = _content_hash("Noticia importante", "https://b.com/2")
        assert h1 != h2

    def test_different_title_different_hash(self):
        """Different title, same URL -> different hash."""
        h1 = _content_hash("Noticia A", "https://x.com/1")
        h2 = _content_hash("Noticia B", "https://x.com/1")
        assert h1 != h2

    def test_empty_inputs(self):
        """Empty strings don't crash and produce a valid hash."""
        h = _content_hash("", "")
        assert isinstance(h, str) and len(h) == 32

    def test_whitespace_normalization(self):
        """Leading/trailing whitespace is stripped."""
        h1 = _content_hash("  titulo  ", "  https://x.com  ")
        h2 = _content_hash("titulo", "https://x.com")
        assert h1 == h2

    def test_hash_format(self):
        """Hash is a 32-char hex string (MD5)."""
        h = _content_hash("test", "https://test.com")
        assert len(h) == 32
        assert all(c in "0123456789abcdef" for c in h)


# ============================================================
# 2. Alert dedup tests
# ============================================================


class TestAlertDedup:
    def setup_method(self):
        """Clear dedup state between tests."""
        _sent_alert_hashes.clear()

    def test_first_alert_not_duplicate(self):
        """A brand new alert title is not a duplicate."""
        assert _is_alert_duplicate("Crisis en campaña de Valencia") is False

    def test_recorded_alert_is_duplicate(self):
        """After recording, same title is detected as duplicate."""
        title = "Petro critica a Paloma Valencia"
        _record_alert_sent(title)
        assert _is_alert_duplicate(title) is True

    def test_different_title_not_duplicate(self):
        """Different title is not a duplicate."""
        _record_alert_sent("Alerta A")
        assert _is_alert_duplicate("Alerta B") is False

    def test_case_insensitive(self):
        """Dedup is case-insensitive."""
        _record_alert_sent("CRISIS EN BOGOTA")
        assert _is_alert_duplicate("crisis en bogota") is True

    def test_expired_alert_not_duplicate(self):
        """Alert older than dedup window is not a duplicate."""
        h = _alert_title_hash("Alerta vieja")
        expired = (datetime.now(timezone.utc) - timedelta(hours=_ALERT_DEDUP_HOURS + 1)).isoformat()
        _sent_alert_hashes[h] = expired
        assert _is_alert_duplicate("Alerta vieja") is False

    def test_prune_stale_entries(self):
        """_record_alert_sent prunes entries older than 24h."""
        old_hash = _alert_title_hash("old alert")
        _sent_alert_hashes[old_hash] = (
            datetime.now(timezone.utc) - timedelta(hours=_ALERT_DEDUP_HOURS + 2)
        ).isoformat()

        _record_alert_sent("new alert")
        assert old_hash not in _sent_alert_hashes

    def test_recent_entry_not_pruned(self):
        """_record_alert_sent does NOT prune recent entries."""
        recent_title = "recent alert"
        _record_alert_sent(recent_title)
        _record_alert_sent("another alert")
        assert _alert_title_hash(recent_title) in _sent_alert_hashes


# ============================================================
# 3. Response validation tests
# ============================================================


class TestResponseValidation:
    def test_empty_string(self):
        assert _is_response_usable("") is False

    def test_none(self):
        assert _is_response_usable(None) is False

    def test_too_short(self):
        assert _is_response_usable("Respuesta corta") is False

    def test_short_under_150(self):
        assert _is_response_usable("x" * 149) is False

    def test_valid_long_response(self):
        analysis = (
            "## NOTICIA 1: Paloma Valencia presenta propuesta económica\n"
            "La senadora Paloma Valencia del Centro Democrático presentó hoy "
            "su propuesta económica para el 2026. La propuesta incluye reformas "
            "tributarias y un plan de empleo para jóvenes.\n"
            "Clasificación: OPORTUNIDAD\n"
            "Severidad: ALTO\n"
        )
        assert _is_response_usable(analysis) is True

    def test_timeout_error_message(self):
        msg = "Lo siento, el sistema esta tardando mas de lo esperado. (LLM timeout despues de 120s)"
        assert _is_response_usable(msg) is False

    def test_generic_error_message(self):
        msg = "Lo siento, ocurrio un error procesando tu mensaje. Por favor intenta de nuevo."
        assert _is_response_usable(msg) is False

    def test_legitimate_lo_siento_in_analysis(self):
        """'lo siento' as part of news content should NOT be flagged."""
        analysis = (
            "## NOTICIA 1: Declaraciones de Petro\n"
            "El presidente dijo 'lo siento mucho por las victimas' durante el acto "
            "conmemorativo. Esta declaración abre una oportunidad para Paloma Valencia "
            "de posicionarse como una voz compasiva y firme.\n"
            "Clasificación: OPORTUNIDAD | Severidad: MEDIO\n"
        )
        assert _is_response_usable(analysis) is True

    def test_no_results_short(self):
        """Short 'no results' message rejected."""
        msg = "No se encontraron noticias para: Paloma Valencia reforma."
        assert _is_response_usable(msg) is False

    def test_no_results_in_long_valid_analysis(self):
        """'no se encontraron noticias' embedded in long analysis is OK."""
        analysis = (
            "## ANALISIS\n"
            "En la búsqueda inicial no se encontraron noticias directas sobre "
            "el tema, sin embargo al ampliar la consulta se identificaron 3 "
            "menciones relevantes que permiten construir un análisis completo "
            "de la situación política actual. " + ("x " * 50) + "\n"
        )
        assert _is_response_usable(analysis) is True

    def test_intenta_de_nuevo(self):
        msg = "Error en la consulta. Por favor intenta de nuevo."
        assert _is_response_usable(msg) is False


# ============================================================
# 4. Date parsing (timegm vs mktime)
# ============================================================


class TestDateParsing:
    def test_timegm_utc_correctness(self):
        """timegm correctly interprets struct_time as UTC."""
        # 2026-03-15 12:00:00 UTC
        st = struct_time((2026, 3, 15, 12, 0, 0, 6, 74, 0))
        ts = timegm(st)
        dt = datetime.fromtimestamp(ts, tz=timezone.utc)
        assert dt.year == 2026
        assert dt.month == 3
        assert dt.day == 15
        assert dt.hour == 12
        assert dt.minute == 0

    def test_age_filter_48h(self):
        """Articles older than 48h should be filtered."""
        now = datetime.now(timezone.utc)
        max_age = timedelta(hours=48)

        # 3 days ago
        old = now - timedelta(days=3)
        st_old = struct_time(old.timetuple()[:9])
        pub_dt_old = datetime.fromtimestamp(timegm(st_old), tz=timezone.utc)
        assert (now - pub_dt_old) > max_age

        # 1 hour ago
        recent = now - timedelta(hours=1)
        st_recent = struct_time(recent.timetuple()[:9])
        pub_dt_recent = datetime.fromtimestamp(timegm(st_recent), tz=timezone.utc)
        assert (now - pub_dt_recent) < max_age

    def test_ddg_iso_date_parsing(self):
        """DuckDuckGo ISO date strings parse correctly."""
        ddg_date = "2026-03-30T14:30:00+00:00"
        pub_dt = datetime.fromisoformat(ddg_date.replace("Z", "+00:00"))
        assert pub_dt.year == 2026
        assert pub_dt.month == 3
        assert pub_dt.day == 30

    def test_ddg_z_terminated_date(self):
        """Z-terminated dates parse correctly."""
        ddg_date = "2026-03-30T14:30:00Z"
        pub_dt = datetime.fromisoformat(ddg_date.replace("Z", "+00:00"))
        assert pub_dt.tzinfo is not None


# ============================================================
# 5. Item dedup via _save_item (integration-ish)
# ============================================================


class TestSaveItemDedup:
    def setup_method(self):
        """Set up a temp directory and clear caches."""
        import tempfile
        self.tmpdir = Path(tempfile.mkdtemp())
        self.items_file = self.tmpdir / "items.json"
        self.items_file.write_text("[]")
        _seen_item_hashes.clear()

    def teardown_method(self):
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def test_save_new_item(self):
        """New item is saved and returns True."""
        from workers.monitor import _save_item, _save_json, _load_json, ITEMS_FILE

        # Monkey-patch file paths for this test
        import workers.monitor as mod
        original = mod.ITEMS_FILE
        mod.ITEMS_FILE = self.items_file
        try:
            item = {
                "id": "abc123",
                "title": "Test Noticia",
                "url": "https://test.com/1",
                "content_hash": _content_hash("Test Noticia", "https://test.com/1"),
                "analyzed": False,
            }
            result = _save_item(item)
            assert result is True

            saved = json.loads(self.items_file.read_text())
            assert len(saved) == 1
            assert saved[0]["title"] == "Test Noticia"
        finally:
            mod.ITEMS_FILE = original

    def test_save_duplicate_item(self):
        """Duplicate item is rejected and returns False."""
        import workers.monitor as mod
        original = mod.ITEMS_FILE
        mod.ITEMS_FILE = self.items_file
        try:
            item = {
                "id": "abc123",
                "title": "Noticia Duplicada",
                "url": "https://test.com/dup",
                "content_hash": _content_hash("Noticia Duplicada", "https://test.com/dup"),
                "analyzed": False,
            }
            assert _save_item(item) is True

            # Same content, different id
            item2 = {
                "id": "def456",
                "title": "Noticia Duplicada",
                "url": "https://test.com/dup",
                "content_hash": _content_hash("Noticia Duplicada", "https://test.com/dup"),
                "analyzed": False,
            }
            assert _save_item(item2) is False

            saved = json.loads(self.items_file.read_text())
            assert len(saved) == 1
        finally:
            mod.ITEMS_FILE = original

    def test_save_different_items(self):
        """Items with different content are both saved."""
        import workers.monitor as mod
        original = mod.ITEMS_FILE
        mod.ITEMS_FILE = self.items_file
        try:
            item1 = {
                "id": "a1",
                "title": "Noticia Uno",
                "url": "https://test.com/1",
                "content_hash": _content_hash("Noticia Uno", "https://test.com/1"),
            }
            item2 = {
                "id": "a2",
                "title": "Noticia Dos",
                "url": "https://test.com/2",
                "content_hash": _content_hash("Noticia Dos", "https://test.com/2"),
            }
            assert _save_item(item1) is True
            assert _save_item(item2) is True

            saved = json.loads(self.items_file.read_text())
            assert len(saved) == 2
        finally:
            mod.ITEMS_FILE = original


# ============================================================
# 6. _extract_and_save_alerts dedup & empty filter
# ============================================================


class TestExtractAlerts:
    def setup_method(self):
        _sent_alert_hashes.clear()

    @patch("workers.monitor._save_alert")
    @patch("workers.monitor._save_content_from_analysis")
    def test_individual_alerts_extracted(self, mock_content, mock_save):
        """Response with NOTICIA pattern generates individual alerts."""
        from workers.monitor import _extract_and_save_alerts

        response = (
            "## NOTICIA 1: Paloma presenta propuesta económica\n"
            "Resumen ejecutivo de la primera noticia con detalles "
            "relevantes sobre la campaña.\n"
            "Clasificación: OPORTUNIDAD\n\n"
            "## NOTICIA 2: Petro critica oposición\n"
            "Resumen de la segunda noticia con análisis "
            "detallado del conflicto.\n"
            "Clasificación: MENCION\n"
        )
        items = [
            {"title": "Propuesta", "url": "https://a.com", "feed": "test", "source": "rss"},
            {"title": "Crítica", "url": "https://b.com", "feed": "test", "source": "rss"},
        ]
        _extract_and_save_alerts(response, items, "agent1", "Radar")
        assert mock_save.call_count == 2

    @patch("workers.monitor._save_alert")
    @patch("workers.monitor._save_content_from_analysis")
    def test_duplicate_alert_skipped(self, mock_content, mock_save):
        """Same alert title sent twice -> second time skipped."""
        from workers.monitor import _extract_and_save_alerts

        response = (
            "## NOTICIA 1: Valencia firma alianza\n"
            "Detalles completos del acuerdo político firmado "
            "por la senadora Valencia con las demás fuerzas.\n"
            "Clasificación: OPORTUNIDAD\n"
        )
        items = [{"title": "Alianza", "url": "https://a.com", "feed": "test", "source": "rss"}]

        _extract_and_save_alerts(response, items, "agent1", "Radar")
        assert mock_save.call_count == 1

        mock_save.reset_mock()
        _extract_and_save_alerts(response, items, "agent1", "Radar")
        assert mock_save.call_count == 0  # Blocked by dedup

    @patch("workers.monitor._save_alert")
    @patch("workers.monitor._save_content_from_analysis")
    def test_empty_fallback_blocked(self, mock_content, mock_save):
        """Response with 'no se encontraron' and short length -> no alert."""
        from workers.monitor import _extract_and_save_alerts

        response = (
            "No se encontraron noticias relevantes para los términos buscados. "
            "Se recomienda ampliar la búsqueda."
        )
        items = [{"title": "X", "url": "https://x.com", "feed": "test", "source": "rss"}]
        _extract_and_save_alerts(response, items, "agent1", "Radar")
        assert mock_save.call_count == 0

    @patch("workers.monitor._save_alert")
    @patch("workers.monitor._save_content_from_analysis")
    def test_valid_fallback_allowed(self, mock_content, mock_save):
        """Long valid response without NOTICIA pattern -> single fallback alert."""
        from workers.monitor import _extract_and_save_alerts

        response = (
            "Análisis completo de la situación política actual\n\n"
            "Tras revisar múltiples fuentes de noticias y redes sociales, "
            "se identifican las siguientes tendencias clave para la campaña "
            "de Paloma Valencia. El panorama muestra una OPORTUNIDAD clara "
            "en el posicionamiento sobre seguridad ciudadana. Los votantes "
            "expresan preocupación por el aumento de inseguridad y Paloma "
            "puede capitalizar esto con sus propuestas de mano firme. "
            "Se recomienda una estrategia de comunicación enfocada en "
            "resultados concretos y testimonios de víctimas. " + ("x " * 100)
        )
        items = [{"title": "X", "url": "https://x.com", "feed": "test", "source": "rss"}]
        _extract_and_save_alerts(response, items, "agent1", "Radar")
        assert mock_save.call_count == 1


# ============================================================
# 7. RAG published_at filter (JSON fallback path)
# ============================================================


class TestRagPublishedAt:
    def setup_method(self):
        import tempfile
        self.tmpdir = Path(tempfile.mkdtemp())
        self.items_file = self.tmpdir / "items.json"

    def teardown_method(self):
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    @pytest.mark.asyncio
    async def test_filters_by_published_at(self):
        """Items with old published_at are filtered out, even if collected_at is recent."""
        now = datetime.now(timezone.utc)
        old_published = (now - timedelta(days=10)).isoformat()
        recent_published = (now - timedelta(hours=2)).isoformat()

        items = [
            {
                "title": "Old News",
                "text": "This is old",
                "url": "https://old.com",
                "source": "rss",
                "collected_at": now.isoformat(),
                "published_at": old_published,
            },
            {
                "title": "Fresh News",
                "text": "This is new",
                "url": "https://new.com",
                "source": "rss",
                "collected_at": now.isoformat(),
                "published_at": recent_published,
            },
        ]
        self.items_file.write_text(json.dumps(items))

        import core.rag_tools as rag
        original_dir = rag._MONITOR_DIR
        rag._MONITOR_DIR = self.tmpdir
        try:
            result = await rag.rag_search_news(query="", days=7, limit=10)
            assert "Fresh News" in result
            assert "Old News" not in result
        finally:
            rag._MONITOR_DIR = original_dir

    @pytest.mark.asyncio
    async def test_fallback_to_collected_at(self):
        """Legacy items without published_at use collected_at."""
        now = datetime.now(timezone.utc)
        recent = (now - timedelta(hours=1)).isoformat()

        items = [
            {
                "title": "Legacy Item",
                "text": "No published_at field",
                "url": "https://legacy.com",
                "source": "rss",
                "collected_at": recent,
                # no published_at
            },
        ]
        self.items_file.write_text(json.dumps(items))

        import core.rag_tools as rag
        original_dir = rag._MONITOR_DIR
        rag._MONITOR_DIR = self.tmpdir
        try:
            result = await rag.rag_search_news(query="", days=7, limit=10)
            assert "Legacy Item" in result
        finally:
            rag._MONITOR_DIR = original_dir

    @pytest.mark.asyncio
    async def test_displays_published_at_date(self):
        """Results show published_at date, not collected_at."""
        now = datetime.now(timezone.utc)
        items = [
            {
                "title": "Dated News",
                "text": "Some content",
                "url": "https://x.com",
                "source": "rss",
                "collected_at": now.isoformat(),
                "published_at": "2026-03-28T10:00:00+00:00",
            },
        ]
        self.items_file.write_text(json.dumps(items))

        import core.rag_tools as rag
        original_dir = rag._MONITOR_DIR
        rag._MONITOR_DIR = self.tmpdir
        try:
            result = await rag.rag_search_news(query="Dated", days=30, limit=10)
            assert "2026-03-28" in result
        finally:
            rag._MONITOR_DIR = original_dir


# ============================================================
# 8. Monitor loop re-analysis protection
# ============================================================


class TestReanalysisProtection:
    def test_pending_filter_excludes_exhausted_retries(self):
        """Items that exceeded max retries are excluded from pending."""
        items = [
            {"id": "a", "analyzed": False, "analysis_retries": 0},
            {"id": "b", "analyzed": False, "analysis_retries": 1},
            {"id": "c", "analyzed": False, "analysis_retries": 2},  # exceeded
            {"id": "d", "analyzed": True},
        ]
        from workers.monitor import _MAX_ANALYSIS_RETRIES
        pending = [
            i for i in items
            if not i.get("analyzed", True)
            and i.get("analysis_retries", 0) <= _MAX_ANALYSIS_RETRIES
        ]
        ids = [i["id"] for i in pending]
        assert "a" in ids
        assert "b" in ids
        assert "c" not in ids  # retries > _MAX_ANALYSIS_RETRIES (1)
        assert "d" not in ids  # already analyzed
