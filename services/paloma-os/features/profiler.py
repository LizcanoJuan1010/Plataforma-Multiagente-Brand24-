"""
PalomaOS - Servicio de perfilamiento politico con IA.
Pipeline: OSINT (web search + noticias RSS + Wikipedia) → Analisis LLM (DeepSeek) → Cache (MongoDB/JSON).
"""
import asyncio
import json
from datetime import datetime, timezone, timedelta
from pathlib import Path

import logging
import yaml

from features.activity_log import log_activity_start, log_activity_end
from config import get_llm_client, MODEL_NAME, AGENTS_DIR
from db import get_db

logger = logging.getLogger("paloma.profiler")

try:
    from core.tools import _web_search
except ImportError:
    _web_search = None

try:
    from features.news_feeds import search_news
except ImportError:
    search_news = None

try:
    import wikipediaapi
except ImportError:
    wikipediaapi = None


# ---- Constants ----

PROFILES_DIR = Path(__file__).resolve().parent / "profiles"
CACHE_MAX_AGE_DAYS = 7


def _sanitize_value(val):
    """Ensure a value is JSON-serializable."""
    if val is None:
        return val
    if isinstance(val, float):
        if val != val or val == float("inf") or val == float("-inf"):
            return 0
        return val
    if isinstance(val, (int, bool, str)):
        return val
    if isinstance(val, dict):
        return {str(k): _sanitize_value(v) for k, v in val.items()}
    if isinstance(val, (list, tuple)):
        return [_sanitize_value(v) for v in val]
    return str(val)


def _sanitize_profile(profile: dict) -> dict:
    """Ensure all profile values are JSON-serializable."""
    return {str(k): _sanitize_value(v) for k, v in profile.items()}


# Default profile structure for missing/failed fields
_DEFAULT_PROFILE = {
    "score_influencia": 50,
    "gremio_principal": "Sin informacion",
    "tendencia_politica": "Sin informacion",
    "viabilidad_contacto": False,
    "razon_viabilidad": "Sin informacion suficiente para evaluar.",
    "riesgo_reputacional": "medio",
    "temas_clave": [],
    "noticias_recopiladas": [],
    "conexiones_detectadas": [],
    "recomendacion_acercamiento": "Sin informacion suficiente para generar recomendacion.",
}


def _load_system_prompt() -> str:
    """System prompt for JSON-mode profile generation (used by ProfileCard API)."""
    return """Eres un analista de inteligencia politica OSINT especializado en politica colombiana.
Analiza al actor politico proporcionado y genera un perfil estructurado basado en evidencia.

DEBES responder EXCLUSIVAMENTE con un JSON valido con esta estructura exacta:
{
  "score_influencia": <int 0-100>,
  "gremio_principal": "<sector o gremio de influencia principal>",
  "tendencia_politica": "<ubicacion en el espectro politico>",
  "viabilidad_contacto": <true|false>,
  "razon_viabilidad": "<explicacion de por que es o no viable establecer contacto>",
  "riesgo_reputacional": "<bajo|medio|alto>",
  "temas_clave": ["<tema1>", "<tema2>", "<tema3>"],
  "noticias_recopiladas": [
    {
      "titulo": "<titulo de la noticia>",
      "link": "<URL de la noticia>",
      "fuente": "<medio de comunicacion>",
      "sentimiento": "<positivo|neutro|negativo>",
      "fecha": "<YYYY-MM-DD>"
    }
  ],
  "conexiones_detectadas": ["<conexion o aliado politico 1>", "<conexion 2>"],
  "recomendacion_acercamiento": "<estrategia concreta para establecer contacto o relacion con este actor politico>"
}

CRITERIOS:
- score_influencia (0-100): Presencia mediatica, trayectoria, cargos, votacion, reconocimiento.
- gremio_principal: Sector de influencia (Salud, Agricultura, Mineria, Educacion, etc.).
- tendencia_politica: Centro-Derecha, Derecha, Centro, Centro-Izquierda, Izquierda, Independiente.
- viabilidad_contacto: true si tiene canales accesibles y posiciones compatibles. false si acceso restringido o investigaciones activas.
- riesgo_reputacional: Basado en investigaciones judiciales, escandalos, controversias.
- recomendacion_acercamiento: Estrategia accionable con temas de interes comun, canales y timing.

REGLAS:
- Se objetivo y factual. Basa todo en la evidencia proporcionada.
- Las noticias deben ser reales con URLs verificables.
- NO inventes datos. Si no hay evidencia, indica "Sin informacion suficiente".
- Responde SOLO con JSON, sin texto antes o despues."""


class PoliticalProfiler:
    """Pipeline de perfilamiento politico: OSINT + LLM + Cache."""

    def __init__(self):
        self._client = get_llm_client()
        self._system_prompt = _load_system_prompt()

    # ---- OSINT Sources ----

    async def search_wikipedia(self, name: str) -> str:
        """Fetch Wikipedia summary for a politician (Spanish edition)."""
        if wikipediaapi is None:
            return ""
        try:
            wiki = wikipediaapi.Wikipedia(
                user_agent="PalomaOS/1.0 (political-profiler)",
                language="es",
            )
            page = wiki.page(name)
            if not page.exists():
                return ""
            summary = page.summary
            if len(summary) > 1500:
                summary = summary[:1500] + "..."
            return summary
        except Exception:
            return ""

    async def search_osint(
        self, name: str, role: str, department: str, party: str
    ) -> dict:
        """
        Gather OSINT from all available sources.
        Returns dict with web_results, news_results, wikipedia_summary.
        """
        results = {
            "web_results": [],
            "news_results": "",
            "wikipedia_summary": "",
        }

        # Build search queries
        queries = [
            f"{name} {party} Colombia politica",
            f"{name} {department} {role}",
            f"{name} escandalo controversia investigacion",
        ]

        # Run all searches in parallel
        tasks = []

        # Async no-op for missing tools
        async def _noop():
            return ""

        # Web searches (via DuckDuckGo)
        if _web_search is not None:
            for q in queries:
                tasks.append(
                    _web_search({"query": q, "max_results": 5})
                )
        else:
            tasks.extend([_noop() for _ in queries])

        # News search (via RSS feeds)
        if search_news is not None:
            # search_news is sync, run in executor
            loop = asyncio.get_running_loop()
            news_task = loop.run_in_executor(
                None, search_news, f"{name} {department}", "all", 30
            )
            tasks.append(news_task)
        else:
            tasks.append(_noop())

        # Wikipedia
        tasks.append(self.search_wikipedia(name))

        gathered = await asyncio.gather(*tasks, return_exceptions=True)

        # Log any OSINT errors
        for i, r in enumerate(gathered):
            if isinstance(r, Exception):
                logger.warning(f"[Profiler] OSINT task {i} failed for '{name}': {r}")

        # Parse results
        web_parts = []
        num_web = 3 if _web_search is not None else 0
        for i in range(num_web):
            r = gathered[i]
            if isinstance(r, str) and r and not r.startswith("Error"):
                web_parts.append(r)
        results["web_results"] = "\n\n".join(web_parts)

        # News
        news_idx = num_web
        news_r = gathered[news_idx]
        if isinstance(news_r, str):
            results["news_results"] = news_r

        # Wikipedia
        wiki_idx = num_web + 1
        wiki_r = gathered[wiki_idx]
        if isinstance(wiki_r, str):
            results["wikipedia_summary"] = wiki_r

        return results

    # ---- LLM Analysis ----

    async def analyze_with_llm(
        self, osint_data: dict, politician_data: dict
    ) -> dict:
        """Send aggregated OSINT to DeepSeek with JSON mode."""
        # Build context for the LLM
        context_parts = [
            f"## Datos del Politico",
            f"- Nombre: {politician_data.get('name', 'Desconocido')}",
            f"- Cargo/Modulo: {politician_data.get('module', 'N/A')}",
            f"- Departamento: {politician_data.get('department', 'N/A')}",
            f"- Partido: {politician_data.get('party', 'N/A')}",
            f"- Votos: {politician_data.get('votes', 'N/A')}",
            f"- Estado: {politician_data.get('status', 'N/A')}",
        ]

        review = politician_data.get("review", "")
        if review:
            context_parts.append(f"- Resena existente: {review}")

        context_parts.append("")

        # Add OSINT data
        wiki = osint_data.get("wikipedia_summary", "")
        if wiki:
            context_parts.append(f"## Biografia (Wikipedia)")
            context_parts.append(wiki)
            context_parts.append("")

        web = osint_data.get("web_results", "")
        if web:
            context_parts.append(f"## Resultados de Busqueda Web")
            context_parts.append(web)
            context_parts.append("")

        news = osint_data.get("news_results", "")
        if news:
            context_parts.append(f"## Noticias Recientes")
            context_parts.append(news)
            context_parts.append("")

        user_message = "\n".join(context_parts)

        # Call LLM with JSON mode
        for attempt in range(2):
            try:
                response = await self._client.chat.completions.create(
                    model=MODEL_NAME,
                    messages=[
                        {"role": "system", "content": self._system_prompt},
                        {"role": "user", "content": user_message},
                    ],
                    response_format={"type": "json_object"},
                    temperature=0.3,
                    max_tokens=2000,
                )
                content = response.choices[0].message.content or "{}"
                profile = json.loads(content)

                # Validate and fill missing fields with defaults
                for key, default_val in _DEFAULT_PROFILE.items():
                    if key not in profile:
                        profile[key] = default_val

                # Normalize riesgo_reputacional
                if profile["riesgo_reputacional"] not in ("bajo", "medio", "alto"):
                    profile["riesgo_reputacional"] = "medio"

                # Ensure types
                if not isinstance(profile["viabilidad_contacto"], bool):
                    val = profile["viabilidad_contacto"]
                    profile["viabilidad_contacto"] = str(val).lower() in ("true", "1", "yes", "si")
                if not isinstance(profile["temas_clave"], list):
                    profile["temas_clave"] = []
                if not isinstance(profile["noticias_recopiladas"], list):
                    profile["noticias_recopiladas"] = []
                if not isinstance(profile["conexiones_detectadas"], list):
                    profile["conexiones_detectadas"] = []
                if not isinstance(profile["score_influencia"], (int, float)):
                    profile["score_influencia"] = 50
                profile["score_influencia"] = max(0, min(100, int(profile["score_influencia"])))

                return _sanitize_profile(profile)

            except (json.JSONDecodeError, KeyError) as e:
                logger.warning(f"[Profiler] JSON parse error (attempt {attempt+1}): {e}")
                if attempt == 0:
                    # Retry with more explicit instruction (use local var, don't mutate instance prompt)
                    user_message += "\n\nIMPORTANTE: Responde UNICAMENTE con JSON valido. Sin texto antes o despues del JSON."
                    continue
                # Return defaults on second failure
                logger.error(f"[Profiler] LLM JSON failed after 2 attempts for {politician_data.get('name', '?')}")
                return dict(_DEFAULT_PROFILE)
            except Exception as e:
                logger.error(f"[Profiler] LLM call failed for {politician_data.get('name', '?')}: {e}", exc_info=True)
                return dict(_DEFAULT_PROFILE)

    # ---- Cache (MongoDB primary, JSON fallback) ----

    async def get_profile(self, record_id: str) -> dict | None:
        """Fetch cached profile from MongoDB/JSON."""
        db = get_db()
        if db is not None:
            doc = await db["profiles"].find_one(
                {"record_id": record_id}, {"_id": 0}
            )
            return doc

        # JSON fallback
        path = PROFILES_DIR / f"{record_id}.json"
        if not path.exists():
            return None
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            return None

    async def save_profile(self, record_id: str, profile: dict) -> None:
        """Upsert profile to MongoDB/JSON."""
        now = datetime.now(timezone.utc).isoformat()
        profile["record_id"] = record_id
        profile["updated_at"] = now

        db = get_db()
        if db is not None:
            # Remove created_at from $set to avoid conflict with $setOnInsert
            set_data = {k: v for k, v in profile.items() if k != "created_at"}
            await db["profiles"].update_one(
                {"record_id": record_id},
                {"$set": set_data, "$setOnInsert": {"created_at": now}},
                upsert=True,
            )
            return

        if "created_at" not in profile:
            profile["created_at"] = now

        # JSON fallback
        PROFILES_DIR.mkdir(exist_ok=True)
        path = PROFILES_DIR / f"{record_id}.json"
        path.write_text(
            json.dumps(profile, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    async def get_or_create_profile(
        self, record_id: str, politician_data: dict
    ) -> dict:
        """Main entry point: check cache, run pipeline if missing or stale."""
        # Check cache
        cached = await self.get_profile(record_id)
        if cached:
            updated = cached.get("updated_at", "")
            if updated:
                try:
                    updated_dt = datetime.fromisoformat(updated)
                    age = datetime.now(timezone.utc) - updated_dt
                    if age < timedelta(days=CACHE_MAX_AGE_DAYS):
                        cached["_cached"] = True
                        return cached
                except (ValueError, TypeError):
                    pass

        # Run the pipeline
        name = politician_data.get("name", "unknown")
        logger.info(f"[Profiler] Generating profile for '{name}' (record_id={record_id})")
        aid = await log_activity_start(
            "profiler", "Political Profiler", "profile_generate",
            {"record_id": record_id, "name": name},
        )
        try:
            osint_data = await self.search_osint(
                name=name,
                role=politician_data.get("module", ""),
                department=politician_data.get("department", ""),
                party=politician_data.get("party", ""),
            )
            profile = await self.analyze_with_llm(osint_data, politician_data)
            try:
                await self.save_profile(record_id, profile)
            except Exception as save_err:
                logger.error(f"[Profiler] Failed to save profile for '{name}': {save_err}")
            profile["record_id"] = record_id
            profile["_cached"] = False
            await log_activity_end(aid, "success", {
                "record_id": record_id, "name": name,
                "score_influencia": profile.get("score_influencia"),
            })
            return profile
        except Exception as e:
            logger.error(f"[Profiler] Pipeline failed for '{name}': {e}", exc_info=True)
            await log_activity_end(aid, "error", error=str(e))
            return {
                **_DEFAULT_PROFILE,
                "record_id": record_id,
                "_error": str(e),
                "_cached": False,
            }

    async def refresh_profile(
        self, record_id: str, politician_data: dict
    ) -> dict:
        """Force-regenerate a profile (bypass cache)."""
        name = politician_data.get("name", "unknown")
        aid = await log_activity_start(
            "profiler", "Political Profiler", "profile_refresh",
            {"record_id": record_id, "name": name},
        )
        try:
            osint_data = await self.search_osint(
                name=name,
                role=politician_data.get("module", ""),
                department=politician_data.get("department", ""),
                party=politician_data.get("party", ""),
            )
            profile = await self.analyze_with_llm(osint_data, politician_data)
            try:
                await self.save_profile(record_id, profile)
            except Exception as save_err:
                logger.error(f"[Profiler] Failed to save profile for '{name}': {save_err}")
            profile["record_id"] = record_id
            profile["_cached"] = False
            await log_activity_end(aid, "success", {
                "record_id": record_id, "name": name,
                "score_influencia": profile.get("score_influencia"),
            })
            return profile
        except Exception as e:
            logger.error(f"[Profiler] Pipeline failed for '{name}': {e}", exc_info=True)
            await log_activity_end(aid, "error", error=str(e))
            return {
                **_DEFAULT_PROFILE,
                "record_id": record_id,
                "_error": str(e),
                "_cached": False,
            }

    async def batch_get_profiles(
        self, record_ids: list[str]
    ) -> dict[str, dict | None]:
        """Batch fetch cached profiles (no generation). For table view."""
        result: dict[str, dict | None] = {}

        db = get_db()
        if db is not None:
            cursor = db["profiles"].find(
                {"record_id": {"$in": record_ids}},
                {"_id": 0},
            )
            docs = await cursor.to_list(length=len(record_ids))
            found = {d["record_id"]: d for d in docs}
            for rid in record_ids:
                result[rid] = found.get(rid)
            return result

        # JSON fallback
        for rid in record_ids:
            path = PROFILES_DIR / f"{rid}.json"
            if path.exists():
                try:
                    result[rid] = json.loads(path.read_text(encoding="utf-8"))
                except (json.JSONDecodeError, OSError):
                    result[rid] = None
            else:
                result[rid] = None
        return result

    async def enrich_with_social_data(
        self, profile: dict, candidate_id: str
    ) -> dict:
        """Enrich a profile with social media metrics from collected comments."""
        try:
            from storage.social_media_storage import get_comments_async
            from handlers.social_media_handler import extract_word_frequencies

            # Get 7-day and 30-day comments
            comments_7d = await get_comments_async(days=7, candidate=candidate_id, limit=10000)
            comments_30d = await get_comments_async(days=30, candidate=candidate_id, limit=10000)

            def _social_stats(comments):
                total = len(comments)
                pos = sum(1 for c in comments if c.get("sentiment") == "positive")
                neg = sum(1 for c in comments if c.get("sentiment") == "negative")
                reach = sum(c.get("reach_estimate", 0) for c in comments)
                engagement = sum(c.get("engagement_score", 0) for c in comments)
                return {
                    "mention_count": total,
                    "positive_count": pos,
                    "negative_count": neg,
                    "avg_sentiment": round(pos / total, 3) if total else 0,
                    "total_reach": reach,
                    "total_engagement": engagement,
                }

            # Top supporters (most positive mentions)
            pos_by_author: dict[str, int] = {}
            neg_by_author: dict[str, int] = {}
            for c in comments_30d:
                author = c.get("author", "?")
                if author in ("?", "desconocido"):
                    continue
                if c.get("sentiment") == "positive":
                    pos_by_author[author] = pos_by_author.get(author, 0) + 1
                elif c.get("sentiment") == "negative":
                    neg_by_author[author] = neg_by_author.get(author, 0) + 1

            top_supporters = sorted(pos_by_author.items(), key=lambda x: x[1], reverse=True)[:5]
            top_detractors = sorted(neg_by_author.items(), key=lambda x: x[1], reverse=True)[:5]

            # Key themes
            themes = extract_word_frequencies(comments_30d, limit=15)

            # Presence score
            presence_score = 0
            try:
                db = get_db()
                if db is not None:
                    doc = await db["presence_scores"].find_one(
                        {"candidate_id": candidate_id},
                        sort=[("date", -1)],
                    )
                    if doc:
                        presence_score = doc.get("score", 0)
            except Exception:
                pass

            profile["social_metrics"] = {
                "stats_7d": _social_stats(comments_7d),
                "stats_30d": _social_stats(comments_30d),
                "top_supporters": [{"author": a, "count": c} for a, c in top_supporters],
                "top_detractors": [{"author": a, "count": c} for a, c in top_detractors],
                "key_themes": themes,
                "presence_score": presence_score,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        except Exception as e:
            profile["social_metrics"] = {"error": str(e)}

        return profile
