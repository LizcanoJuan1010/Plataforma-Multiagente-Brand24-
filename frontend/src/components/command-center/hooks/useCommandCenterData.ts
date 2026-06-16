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

async function getJson(path: string): Promise<any> {
  const r = await apiFetch(path);
  return r.json();
}

/**
 * Hook central del Command Center. Reemplaza los ~6 useEffect dispersos del
 * dashboard viejo, usa `apiFetch` (auth + Capacitor), conserva Promise.allSettled
 * + retry/backoff, y se reencauza al SUJETO PRINCIPAL (param `subject`/`candidate`).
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
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(() => new Date());

  const retryRef = useRef(0);
  const [retryTick, setRetryTick] = useState(0);

  // Reset de paginación de influencers al cambiar sujeto/rango.
  useEffect(() => { setInfluencerPage(1); }, [candidate, days]);

  // ---- Alertas ----
  useEffect(() => {
    getJson("/api/alerts?limit=50000&days=365")
      .then((data) => setAllAlerts(Array.isArray(data) ? data : (data?.items || [])))
      .catch(() => {});
    getJson("/api/alerts/stats?days=365")
      .then((s) => setGlobalAlertStats({ total: Number(s?.total || 0), unread: Number(s?.unread || 0) }))
      .catch(() => {});
  }, [tick]);

  // ---- Stats del universo + comparativa + comments ----
  useEffect(() => {
    const sp = new URLSearchParams({ days: String(days) });
    if (candidate !== "all") sp.set("subject", candidate);
    getJson(`/api/social/stats?${sp}`).then(setUniverseStats).catch(() => {});

    getJson(`/api/social/stats/by-candidate?days=${days}`)
      .then((d) => {
        const rows: CandidateRow[] = Array.isArray(d.candidates) ? d.candidates : [];
        const allow = comparableSlugs.length ? new Set(comparableSlugs) : null;
        setCandidateRows(allow ? rows.filter((r) => allow.has(r.candidate_id)) : rows);
      })
      .catch(() => {});

    const cp = new URLSearchParams({
      days: String(days), platform, limit: "200", sort_by: "relevance",
    });
    if (candidate !== "all") cp.set("subject", candidate);
    getJson(`/api/social/comments?${cp}`)
      .then((data) => {
        const arr = Array.isArray(data) ? data : [];
        setComments(arr);
        if (arr.length === 0 && retryRef.current < 5) {
          const delay = 3000 * Math.pow(2, retryRef.current);
          retryRef.current += 1;
          setTimeout(() => setRetryTick((t) => t + 1), delay);
        } else if (arr.length > 0) {
          retryRef.current = 0;
        }
        setLastRefresh(new Date());
      })
      .catch(() => {});
  }, [candidate, days, platform, comparableSlugs, retryTick, tick]);

  // ---- Brand24-style data ----
  useEffect(() => {
    setLoading(true);
    Promise.allSettled([
      getJson(`/api/social/mentions-reach?days=${days}&candidate=${candidate}`),
      getJson(`/api/social/wordcloud?days=${days}&candidate=${candidate}&limit=40`),
      getJson(`/api/social/hashtags?days=${days}&candidate=${candidate}&limit=10`),
      getJson(`/api/social/overview?days=${days}&candidate=${candidate}`),
      getJson(`/api/social/presence-score?candidate=${candidate}&days=30`),
      getJson(`/api/social/top-mentions?days=${days}&candidate=${candidate}&limit=10`),
    ]).then(([mr, wc, ht, ov, ps, tm]) => {
      if (mr.status === "fulfilled") setMentionsReach(Array.isArray(mr.value) ? mr.value : []);
      if (wc.status === "fulfilled") setWordCloud(Array.isArray(wc.value) ? wc.value : []);
      if (ht.status === "fulfilled") setHashtags(Array.isArray(ht.value) ? ht.value : []);
      if (ov.status === "fulfilled") setOverview(ov.value);
      if (ps.status === "fulfilled") setPresenceHistory(Array.isArray(ps.value) ? ps.value : []);
      if (tm.status === "fulfilled") setTopMentions(Array.isArray(tm.value) ? tm.value : []);
      setLoading(false);
    });
  }, [candidate, days, retryTick, tick]);

  // ---- Influencers (paginado) ----
  useEffect(() => {
    getJson(`/api/social/influencer-scores?candidate=${candidate}&days=${days}&limit=10&page=${influencerPage}&sort_by=reach`)
      .then((data: any) => {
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
      .catch(() => {});
  }, [candidate, days, influencerPage, tick]);

  const refetch = useCallback(() => setRetryTick((t) => t + 1), []);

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
    loading, lastRefresh, refetch,
  };
}
