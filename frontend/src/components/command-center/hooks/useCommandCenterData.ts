"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiBase";
import type {
  SocialComment, SocialStats, MentionsReachPoint, WordCloudItem,
  HashtagTrend, OverviewMetrics, PresenceScorePoint, TopInfluencer,
} from "@/types/social-media";
import type { CandidateRow } from "@/components/dashboard/CandidateMetricsTable";

interface Params {
  subjectSlug: string;       // slug del sujeto principal, o "all"
  days: number;
  platform: string;
  tick: number;              // auto-refresh tick
  comparableSlugs: string[]; // para filtrar la tabla comparativa a personas
}

/** fetch con timeout duro: en un backend lento, nunca colgar > `ms`. */
async function getJson(path: string, ms = 22000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await apiFetch(path, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Hook central del Command Center. Reencauzado al SUJETO PRINCIPAL.
 *
 * Principios (para que NO se sienta "pegado" en un backend lento):
 *  - Al cambiar de sujeto/rango se LIMPIA la data vieja => skeletons, nunca stale.
 *  - Timeout duro por request (no cuelga indefinidamente).
 *  - Fan-out reducido y alertas con query liviana (no 50k docs).
 *  - `loading` por sección refleja el estado real.
 */
export function useCommandCenterData({ subjectSlug, days, platform, tick, comparableSlugs }: Params) {
  const candidate = subjectSlug || "all";

  const [comments, setComments] = useState<SocialComment[]>([]);
  const [universeStats, setUniverseStats] = useState<SocialStats | null>(null);
  const [candidateRows, setCandidateRows] = useState<CandidateRow[]>([]);
  const [mentionsReach, setMentionsReach] = useState<MentionsReachPoint[]>([]);
  const [wordCloud, setWordCloud] = useState<WordCloudItem[]>([]);
  const [hashtags, setHashtags] = useState<HashtagTrend[]>([]);
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [presenceHistory, setPresenceHistory] = useState<PresenceScorePoint[]>([]);
  const [topMentions, setTopMentions] = useState<SocialComment[]>([]);
  const [influencers, setInfluencers] = useState<TopInfluencer[]>([]);
  const [influencerPage, setInfluencerPage] = useState(1);
  const [influencerPages, setInfluencerPages] = useState(1);
  const [influencerTotal, setInfluencerTotal] = useState(0);
  const [allAlerts, setAllAlerts] = useState<any[]>([]);
  const [globalAlertStats, setGlobalAlertStats] = useState<{ total: number; unread: number } | null>(null);

  const [loading, setLoading] = useState(true);     // bloque principal (stats/overview)
  const [error, setError] = useState(false);        // falló el core (timeout/backend)
  const [lastRefresh, setLastRefresh] = useState<Date>(() => new Date());
  const [manualTick, setManualTick] = useState(0);

  // Reset de paginación al cambiar sujeto/rango.
  useEffect(() => { setInfluencerPage(1); }, [candidate, days]);

  // ---- Alertas: query LIVIANA (no 50k). Counts globales aparte. ----
  useEffect(() => {
    getJson("/api/alerts?limit=2000&days=90").then((data) => {
      setAllAlerts(Array.isArray(data) ? data : (data?.items || []));
    }).catch(() => {});
    getJson("/api/alerts/stats?days=30").then((s) => {
      setGlobalAlertStats({ total: Number(s?.total || 0), unread: Number(s?.unread || 0) });
    }).catch(() => {});
  }, [tick, manualTick]);

  // ---- CORE en 2 OLAS (clave en backend lento/CPU-bound): primero los KPIs
  //      críticos (stats+overview) para que aparezcan rápido; luego el resto.
  //      Reduce la concurrencia pico (menos agregaciones simultáneas compitiendo
  //      por CPU => cada una responde más rápido). Se LIMPIA al cambiar sujeto. ----
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    // limpiar data vieja => la UI muestra skeletons, nunca números "pegados"
    setUniverseStats(null);
    setOverview(null);
    setMentionsReach([]);
    setWordCloud([]);
    setHashtags([]);
    setPresenceHistory([]);
    setTopMentions([]);
    setComments([]);

    const subjQ = candidate !== "all" ? `&subject=${candidate}` : "";
    const candQ = `&candidate=${candidate}`;

    (async () => {
      // OLA 1a — STATS (fuente principal de KPIs: sentimiento, menciones).
      // Cacheado en backend => rápido en refresh/re-visita. NO esperamos a
      // overview: en cuanto llega stats, los KPIs se pintan.
      let ok = false;
      try {
        const v = await getJson(`/api/social/stats?days=${days}${subjQ}`);
        if (!cancelled) { setUniverseStats(v); ok = true; }
      } catch { /* timeout/backend lento */ }
      if (cancelled) return;
      setError(!ok);
      setLoading(false);
      setLastRefresh(new Date());

      // OLA 1b — OVERVIEW (deltas/tendencia): no bloquea los KPIs.
      getJson(`/api/social/overview?days=${days}${candQ}`)
        .then((v) => { if (!cancelled) setOverview(v); })
        .catch(() => {});

      // OLA 2 — series/narrativa (no bloquean los KPIs).
      const [mr, ht, ps, tm, wc, cm] = await Promise.allSettled([
        getJson(`/api/social/mentions-reach?days=${days}${candQ}`),
        getJson(`/api/social/hashtags?days=${days}${candQ}&limit=10`),
        getJson(`/api/social/presence-score?candidate=${candidate}&days=30`),
        getJson(`/api/social/top-mentions?days=${days}${candQ}&limit=10`),
        getJson(`/api/social/wordcloud?days=${days}${candQ}&limit=40`),
        getJson(`/api/social/comments?days=${days}&platform=${platform}${subjQ}&limit=120&sort_by=relevance`),
      ]);
      if (cancelled) return;
      if (mr.status === "fulfilled") setMentionsReach(Array.isArray(mr.value) ? mr.value : []);
      if (ht.status === "fulfilled") setHashtags(Array.isArray(ht.value) ? ht.value : []);
      if (ps.status === "fulfilled") setPresenceHistory(Array.isArray(ps.value) ? ps.value : []);
      if (tm.status === "fulfilled") setTopMentions(Array.isArray(tm.value) ? tm.value : []);
      if (wc.status === "fulfilled") setWordCloud(Array.isArray(wc.value) ? wc.value : []);
      if (cm.status === "fulfilled") setComments(Array.isArray(cm.value) ? cm.value : []);
    })();

    return () => { cancelled = true; };
  }, [candidate, days, platform, manualTick, tick]);

  // ---- Comparativa por sujeto (independiente del sujeto principal) ----
  useEffect(() => {
    let cancelled = false;
    getJson(`/api/social/stats/by-candidate?days=${days}`)
      .then((d) => {
        if (cancelled) return;
        const rows: CandidateRow[] = Array.isArray(d.candidates) ? d.candidates : [];
        const allow = comparableSlugs.length ? new Set(comparableSlugs) : null;
        setCandidateRows(allow ? rows.filter((r) => allow.has(r.candidate_id)) : rows);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [days, comparableSlugs, manualTick, tick]);

  // ---- Influencers (paginado, ligero) ----
  useEffect(() => {
    let cancelled = false;
    getJson(`/api/social/influencer-scores?candidate=${candidate}&days=${days}&limit=10&page=${influencerPage}&sort_by=reach`)
      .then((data: any) => {
        if (cancelled) return;
        setInfluencers(Array.isArray(data.influencers) ? data.influencers.map((i: any) => ({
          author: i.author,
          platform: i.primary_platform || "unknown",
          mention_count: i.mention_count || 0,
          reach: i.total_reach || 0,
          follower_count: i.follower_count || 0,
        })) : []);
        setInfluencerPages(data.pages || 1);
        setInfluencerTotal(data.total || 0);
      })
      .catch(() => { if (!cancelled) setInfluencers([]); });
    return () => { cancelled = true; };
  }, [candidate, days, influencerPage, manualTick, tick]);

  const refetch = useCallback(() => setManualTick((t) => t + 1), []);

  // ---- Derivados ----
  const sentiment = useMemo(() => {
    if (universeStats) {
      return {
        positive: universeStats.positive, negative: universeStats.negative,
        neutral: universeStats.neutral, total: universeStats.total,
      };
    }
    return { positive: 0, negative: 0, neutral: 0, total: 0 };
  }, [universeStats]);

  const platformSentiment = useMemo(() => {
    if (!universeStats || universeStats.total === 0) return [];
    const pos = universeStats.positive / universeStats.total;
    const neg = universeStats.negative / universeStats.total;
    const neu = universeStats.neutral / universeStats.total;
    return Object.entries(universeStats.by_platform || {})
      .map(([p, c]) => {
        const t = c as number;
        return { platform: p, positive: Math.round(t * pos), negative: Math.round(t * neg), neutral: Math.round(t * neu), total: t };
      })
      .sort((a, b) => b.total - a.total);
  }, [universeStats]);

  const sites = useMemo(
    () => Object.entries(universeStats?.by_platform ?? {})
      .map(([p, c]) => ({ platform: p, count: c as number }))
      .sort((a, b) => b.count - a.count),
    [universeStats]
  );

  return {
    comments, universeStats, candidateRows, mentionsReach, wordCloud, hashtags,
    overview, presenceHistory, topMentions,
    influencers, influencerPage, setInfluencerPage, influencerPages, influencerTotal,
    allAlerts, globalAlertStats,
    sentiment, platformSentiment, sites,
    loading, error, lastRefresh, refetch,
  };
}
