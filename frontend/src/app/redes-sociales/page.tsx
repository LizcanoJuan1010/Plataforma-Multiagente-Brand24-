"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw, Users } from "lucide-react";
import {
  SentimentDonut, PlatformBar, PlatformRingsGrid,
} from "@/components/redes-sociales/SentimentChart";
import { PlatformFilterBar } from "@/components/redes-sociales/PlatformFilterBar";
import { SourceTypeFilter } from "@/components/redes-sociales/SourceTypeFilter";
import { CandidateSelector, ALL_CANDIDATE_IDS, CANDIDATE_LABELS } from "@/components/redes-sociales/CandidateSelector";
import { CandidateTrendChart } from "@/components/redes-sociales/CandidateTrendChart";
import { CandidateRankingGrid } from "@/components/redes-sociales/CandidateRankingGrid";
import { GoogleTrendsRanking } from "@/components/redes-sociales/GoogleTrendsRanking";
import { PartySentimentSection } from "@/components/redes-sociales/PartySentimentSection";
import { CommentCard } from "@/components/redes-sociales/CommentCard";
import { MentionsReachChart } from "@/components/redes-sociales/MentionsReachChart";
import { GoogleTrendsTimeline } from "@/components/redes-sociales/GoogleTrendsTimeline";
import { WordCloud } from "@/components/redes-sociales/WordCloud";
import { TrendingHashtags } from "@/components/redes-sociales/TrendingHashtags";
import { IntelligenceSection } from "@/components/redes-sociales/IntelligenceSection";
import { CandidateEngagementPanel } from "@/components/redes-sociales/CandidateEngagementPanel";
import { OverviewMetricsPanel } from "@/components/redes-sociales/OverviewMetricsPanel";
import { PresenceScoreGauge } from "@/components/redes-sociales/PresenceScoreGauge";
import { SentimentGauge } from "@/components/redes-sociales/SentimentGauge";
import { PopularMentions } from "@/components/redes-sociales/PopularMentions";
import { useSocialMediaStream } from "@/hooks/useSocialMediaStream";
import type {
  SocialComment, SocialSettings, CandidateSentimentPoint,
  MentionsReachPoint, WordCloudItem, HashtagTrend,
  OverviewMetrics, PresenceScorePoint, SocialStats,
} from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

// ALL_CANDIDATE_IDS imported from CandidateSelector

export default function RedesSocialesDashboard() {
  const router = useRouter();
  const { comments: streamComments, connected } = useSocialMediaStream();
  const [storedComments, setStoredComments] = useState<SocialComment[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [settings, setSettings] = useState<SocialSettings | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [selectedPlatform, setSelectedPlatform] = useState("all");
  const [days, setDays] = useState(1);

  // Source type / news filtering
  const [sourceType, setSourceType] = useState<"all" | "social" | "news">("all");
  const [selectedNewspaper, setSelectedNewspaper] = useState("all");
  const [newspapers, setNewspapers] = useState<Record<string, number>>({});

  // Multi-candidate timelines
  const [candidateTimeline, setCandidateTimeline] = useState<CandidateSentimentPoint[]>([]);
  const [candidates, setCandidates] = useState<Record<string, string>>({});

  // CANDIDATE FILTER — filtro principal de candidatos arriba de todo
  // Vacio = sin filtro (muestra todo). Con IDs = filtra solo esos candidatos.
  const [candidateFilter, setCandidateFilter] = useState<string[]>([]);

  // Brand24-style widgets data
  const [mentionsReach, setMentionsReach] = useState<MentionsReachPoint[]>([]);
  const [wordCloudData, setWordCloudData] = useState<WordCloudItem[]>([]);
  const [hashtagsData, setHashtagsData] = useState<HashtagTrend[]>([]);

  // Overview metrics (from vision-general)
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [presenceHistory, setPresenceHistory] = useState<PresenceScorePoint[]>([]);
  const [topMentions, setTopMentions] = useState<SocialComment[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // Stats agregados del UNIVERSO (no del array truncado)
  const [universeStats, setUniverseStats] = useState<SocialStats | null>(null);
  const [totalInWindow, setTotalInWindow] = useState(0);


  // Derived effective source type
  const effectiveSourceType = selectedPlatform === "news" ? "news"
    : selectedPlatform !== "all" ? "social"
    : sourceType;

  // ---- Auto-refresh: refresca datos cada 60 segundos ----
  const [autoRefreshTick, setAutoRefreshTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setAutoRefreshTick((t) => t + 1);
    }, 60_000); // Cada 60 segundos
    return () => clearInterval(interval);
  }, []);

  // ---- Data fetching (with auto-retry on empty) ----

  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  // Stats agregados del universo (no del array). Alimenta las stat cards
  // y el contador "X de Y" del feed. NO depende de selectedPlatform para
  // poder mostrar el universo global tambien cuando hay filtro de plataforma.
  useEffect(() => {
    const sParams = new URLSearchParams({ days: String(days) });
    if (selectedPlatform !== "all") sParams.set("platform", selectedPlatform);
    if (effectiveSourceType !== "all") sParams.set("source_type", effectiveSourceType);
    if (effectiveSourceType === "news" && selectedNewspaper !== "all") {
      sParams.set("news_source", selectedNewspaper);
    }
    if (candidateFilter.length === 1) sParams.set("candidate", candidateFilter[0]);
    fetch(`${PALOMA_OS_URL}/api/social/stats?${sParams}`)
      .then((r) => r.json())
      .then((s: SocialStats) => {
        setUniverseStats(s);
        setTotalInWindow(s.total || 0);
      })
      .catch(() => {});
  }, [selectedPlatform, days, effectiveSourceType, selectedNewspaper, candidateFilter, autoRefreshTick, retryTick]);

  // Comments (reactive to all filters). Trae hasta 2000 para renderizar
  // menciones + cálculos derivados; el total real viene de /api/social/stats.
  useEffect(() => {
    const params = new URLSearchParams({
      days: String(days),
      platform: selectedPlatform,
      limit: "2000",
      sort_by: "relevance",
    });
    if (effectiveSourceType !== "all") params.set("source_type", effectiveSourceType);
    if (effectiveSourceType === "news" && selectedNewspaper !== "all") {
      params.set("news_source", selectedNewspaper);
    }
    fetch(`${PALOMA_OS_URL}/api/social/comments?${params}`)
      .then(async (r) => {
        // Solo reintentar en 5xx o fallos de red. 200 con array vacío es
        // resultado legítimo — mostrar 0 en vez de quedarse en cascada 3+6+12s.
        // 4xx tampoco: reintentar un 422 de validación nunca lo arregla.
        if (!r.ok) {
          if (r.status >= 500 && retryCountRef.current < 5) {
            const delay = 3000 * Math.pow(2, retryCountRef.current);
            retryCountRef.current += 1;
            retryTimerRef.current = setTimeout(() => setRetryTick((t) => t + 1), delay);
          }
          setStoredComments([]);
          return;
        }
        const data = await r.json();
        const arr = Array.isArray(data) ? data : [];
        setStoredComments(arr);
        if (arr.length > 0) retryCountRef.current = 0;
      })
      .catch(() => {
        if (retryCountRef.current < 5) {
          const delay = 3000 * Math.pow(2, retryCountRef.current);
          retryCountRef.current += 1;
          retryTimerRef.current = setTimeout(() => setRetryTick((t) => t + 1), delay);
        }
      });
    return () => { if (retryTimerRef.current) clearTimeout(retryTimerRef.current); };
  }, [selectedPlatform, days, effectiveSourceType, selectedNewspaper, retryTick, autoRefreshTick]);

  // Candidate timelines
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/sentiment/candidates?days=${days}`)
      .then((r) => r.json())
      .then((data) => {
        setCandidates(data.candidates || {});
        setCandidateTimeline(Array.isArray(data.timeline) ? data.timeline : []);
      })
      .catch(() => {});
  }, [days, retryTick, autoRefreshTick]);

  // Brand24-style widgets (mentions-reach, word cloud, hashtags) + overview metrics
  useEffect(() => {
    const candidateParam = candidateFilter.length === 1 ? candidateFilter[0] : "all";
    setOverviewLoading(true);
    Promise.allSettled([
      fetch(`${PALOMA_OS_URL}/api/social/mentions-reach?days=${days}&candidate=${candidateParam}`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/wordcloud?days=${days}&candidate=${candidateParam}&limit=30`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/hashtags?days=${days}&candidate=${candidateParam}&limit=10`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/overview?days=${days}&candidate=${candidateParam}`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/presence-score?candidate=${candidateParam}&days=30`).then(r => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/top-mentions?days=${days}&candidate=${candidateParam}&limit=10`).then(r => r.json()),
    ]).then(([mr, wc, ht, ov, ps, tm]) => {
      if (mr.status === "fulfilled") setMentionsReach(Array.isArray(mr.value) ? mr.value : []);
      if (wc.status === "fulfilled") setWordCloudData(Array.isArray(wc.value) ? wc.value : []);
      if (ht.status === "fulfilled") setHashtagsData(Array.isArray(ht.value) ? ht.value : []);
      if (ov.status === "fulfilled") setOverview(ov.value);
      if (ps.status === "fulfilled") setPresenceHistory(Array.isArray(ps.value) ? ps.value : []);
      if (tm.status === "fulfilled") setTopMentions(Array.isArray(tm.value) ? tm.value : []);
      setOverviewLoading(false);
    });
  }, [days, candidateFilter, retryTick, autoRefreshTick]);

  // News sources
  useEffect(() => {
    if (effectiveSourceType !== "news") return;
    fetch(`${PALOMA_OS_URL}/api/social/news-sources?days=${days}`)
      .then((r) => r.json())
      .then((data) => setNewspapers(typeof data === "object" && data ? data : {}))
      .catch(() => {});
  }, [days, effectiveSourceType, autoRefreshTick]);

  // Pending + settings
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/pending`)
      .then((r) => r.json())
      .then((data) => setPendingCount(Array.isArray(data) ? data.length : 0))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/social/settings`)
      .then((r) => r.json())
      .then(setSettings)
      .catch(() => {});
  }, [autoRefreshTick]);

  // ---- Derived data ----

  // Merge streamed + stored
  const filteredStream =
    selectedPlatform === "all"
      ? streamComments
      : streamComments.filter((c) => c.platform === selectedPlatform);
  const allCommentsRaw = [...filteredStream, ...storedComments];

  // FILTRO DE CANDIDATOS + ORDENAR POR RELEVANCIA (engagement + recencia)
  const allComments = useMemo(() => {
    let filtered = candidateFilter.length === 0
      ? allCommentsRaw
      : allCommentsRaw.filter((c) =>
          c.entities?.some((e) => candidateFilter.includes(e))
        );
    // Ordenar: primero por relevance_score (engagement + recencia), luego por timestamp
    filtered.sort((a, b) => {
      const scoreA = a.relevance_score ?? 0;
      const scoreB = b.relevance_score ?? 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return (b.timestamp || "").localeCompare(a.timestamp || "");
    });
    return filtered;
  }, [allCommentsRaw, candidateFilter]);

  // Single-pass: count sentiment + group by platform
  let pos = 0, neg = 0, neu = 0, crisisCount = 0;
  const byPlatform: Record<string, { positive: number; negative: number; neutral: number }> = {};
  const platformCounts: Record<string, number> = {};
  for (const c of allComments) {
    if (c.sentiment === "positive") pos++;
    else if (c.sentiment === "negative") neg++;
    else if (c.sentiment === "neutral") neu++;
    if (c.is_crisis) crisisCount++;
    const p = c.platform;
    if (!byPlatform[p]) byPlatform[p] = { positive: 0, negative: 0, neutral: 0 };
    byPlatform[p][c.sentiment]++;
    platformCounts[p] = (platformCounts[p] || 0) + 1;
  }
  const total = allComments.length;
  const pct = (n: number) => (total > 0 ? ((n / total) * 100).toFixed(0) : "0");
  const platformData = Object.entries(byPlatform).map(([platform, counts]) => ({
    platform: platform.charAt(0).toUpperCase() + platform.slice(1),
    ...counts,
  }));

  // Filtered candidate timeline
  const filteredCandidateTimeline = useMemo<CandidateSentimentPoint[]>(() => {
    if (selectedPlatform === "all" && effectiveSourceType === "all" && candidateFilter.length === 0) return candidateTimeline;
    const byDateEntity: Record<string, Record<string, { pos: number; neg: number; neu: number }>> = {};
    for (const c of allComments) {
      const dateStr = (c.timestamp || c.collected_at || "").slice(0, 10);
      if (!dateStr || !c.entities?.length) continue;
      if (!byDateEntity[dateStr]) byDateEntity[dateStr] = {};
      for (const eid of c.entities) {
        if (!byDateEntity[dateStr][eid]) byDateEntity[dateStr][eid] = { pos: 0, neg: 0, neu: 0 };
        if (c.sentiment === "positive") byDateEntity[dateStr][eid].pos++;
        else if (c.sentiment === "negative") byDateEntity[dateStr][eid].neg++;
        else byDateEntity[dateStr][eid].neu++;
      }
    }
    const timeline: CandidateSentimentPoint[] = [];
    for (const dateStr of Object.keys(byDateEntity).sort()) {
      for (const [eid, counts] of Object.entries(byDateEntity[dateStr])) {
        const t = counts.pos + counts.neg + counts.neu;
        if (t === 0) continue;
        timeline.push({
          date: dateStr, entity_id: eid,
          label: candidates[eid] || eid,
          positive_pct: Math.round((counts.pos / t) * 1000) / 10,
          negative_pct: Math.round((counts.neg / t) * 1000) / 10,
          neutral_pct: Math.round((counts.neu / t) * 1000) / 10,
          total: t,
        });
      }
    }
    return timeline;
  }, [allComments, candidateTimeline, selectedPlatform, effectiveSourceType, candidates, candidateFilter]);

  // Top comments
  const topPositive = allComments
    .filter((c) => c.sentiment === "positive")
    .sort((a, b) => b.sentiment_score - a.sentiment_score)
    .slice(0, 5);
  const topNegative = allComments
    .filter((c) => c.sentiment === "negative")
    .sort((a, b) => b.sentiment_score - a.sentiment_score)
    .slice(0, 5);

  // ---- Handlers ----

  const handlePlatformChange = useCallback((p: string) => {
    setSelectedPlatform(p);
    if (p !== "all") {
      setSourceType("all");
      setSelectedNewspaper("all");
    }
  }, []);

  const handleSourceTypeChange = useCallback((st: "all" | "social" | "news") => {
    setSourceType(st);
    setSelectedNewspaper("all");
  }, []);

  const handleCandidateFilterToggle = useCallback((entityId: string) => {
    setCandidateFilter((prev) =>
      prev.includes(entityId)
        ? prev.filter((id) => id !== entityId)
        : [...prev, entityId]
    );
  }, []);

  // ---- Drill-down helper → /redes-sociales/menciones ----
  const drillToMenciones = useCallback(
    (extras: Record<string, string | undefined>) => {
      const usp = new URLSearchParams();
      usp.set("days", String(days));
      if (selectedPlatform !== "all") usp.set("platform", selectedPlatform);
      if (candidateFilter.length === 1) usp.set("candidate", candidateFilter[0]);
      if (effectiveSourceType === "news" && selectedNewspaper !== "all") {
        usp.set("news_source", selectedNewspaper);
      }
      for (const [k, v] of Object.entries(extras)) {
        if (v) usp.set(k, v);
      }
      router.push(`/redes-sociales/menciones?${usp.toString()}`);
    },
    [router, days, selectedPlatform, candidateFilter, effectiveSourceType, selectedNewspaper]
  );


  const handleCollect = async () => {
    setCollecting(true);
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/social/collect?query=candidatos+presidenciales+Colombia+2026`, { method: "POST" });
      const data = await res.json();
      if (data.comments) {
        setStoredComments((prev) => [...data.comments, ...prev].slice(0, 500));
      }
    } catch {}
    setCollecting(false);
  };

  // ---- Visibility flags ----
  const showSourceTypeFilter = selectedPlatform === "all";
  const showPlatformRings = effectiveSourceType !== "news" && selectedPlatform === "all" && Object.keys(byPlatform).length > 0;

  // Build candidate options for the filter (only actual candidates)
  const candidateFilterOptions = useMemo(() => {
    const opts: Record<string, string> = {};
    for (const id of ALL_CANDIDATE_IDS) {
      if (candidates[id]) opts[id] = candidates[id];
    }
    for (const id of ALL_CANDIDATE_IDS) {
      if (!opts[id]) opts[id] = CANDIDATE_LABELS[id] || id;
    }
    return opts;
  }, [candidates]);

  // Stat cards: cuando existe el snapshot del universo, usarlo. Así el
  // "Total" refleja TODAS las menciones recolectadas en la ventana, no
  // solo las que cupieron en el array traído al cliente.
  const u = universeStats;
  const totalDisplay = u?.total ?? total;
  const posDisplay = u?.positive ?? pos;
  const negDisplay = u?.negative ?? neg;
  const neuDisplay = u?.neutral ?? neu;
  const crisisDisplay = u?.crisis ?? crisisCount;
  const pctU = (n: number) => (totalDisplay > 0 ? ((n / totalDisplay) * 100).toFixed(0) : "0");

  const stats = [
    { label: "Total", value: totalDisplay, color: "#3B82F6", showPct: false },
    { label: "Positivos", value: posDisplay, color: "#10B981", showPct: true },
    { label: "Negativos", value: negDisplay, color: "#EF4444", showPct: true },
    { label: "Neutros", value: neuDisplay, color: "#6B7280", showPct: true },
    { label: "Crisis", value: crisisDisplay, color: "#F59E0B", showPct: false },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
            Redes Sociales
          </h1>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
            Monitoreo, sentimiento y tendencias de candidatos presidenciales 2026
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-400" : "bg-red-400"}`} />
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
            {connected ? "Conectado" : "Desconectado"}
          </span>
          <button
            onClick={handleCollect}
            disabled={collecting}
            className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-campaign-primary/10 text-campaign-primary hover:bg-campaign-primary/20 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={14} className={collecting ? "animate-spin" : ""} />
            {collecting ? "Recolectando..." : "Recolectar"}
          </button>
        </div>
      </div>

      {/* Approval mode indicator */}
      {settings && !settings.human_approval_enabled && (
        <div className="flex items-center gap-2 px-4 py-2 bg-yellow-500/10 border border-yellow-500/20 rounded-xl">
          <AlertTriangle size={14} className="text-yellow-500" />
          <span className="text-xs text-yellow-500 font-bold">
            Modo automatico activo — las respuestas se publican sin aprobacion humana
          </span>
        </div>
      )}

      {/* ========== FILTRO DE CANDIDATOS (ARRIBA DE TODO) ========== */}
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Users size={14} className="text-violet-500" />
            <span className="text-[10px] font-black uppercase tracking-[0.15em] text-campaign-text-sec dark:text-slate-500">
              Filtrar por Candidato
            </span>
            {candidateFilter.length > 0 && (
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-500 border border-violet-500/20">
                {candidateFilter.length} activo{candidateFilter.length > 1 ? "s" : ""}
              </span>
            )}
          </div>
          {candidateFilter.length > 0 && (
            <button
              onClick={() => setCandidateFilter([])}
              className="text-[10px] font-bold text-campaign-primary hover:underline"
            >
              Mostrar todos
            </button>
          )}
        </div>
        <CandidateSelector
          candidates={candidateFilterOptions}
          selected={candidateFilter}
          onToggle={handleCandidateFilterToggle}
        />
        {candidateFilter.length === 0 && (
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-2">
            Selecciona un candidato para filtrar todos los datos de sentimiento
          </p>
        )}
      </div>

      {/* Filter bar (plataformas) */}
      <PlatformFilterBar
        selectedPlatform={selectedPlatform}
        onPlatformChange={handlePlatformChange}
        selectedDays={days}
        onDaysChange={setDays}
        platformCounts={u?.by_platform ?? platformCounts}
      />

      {/* Source type filter (only when platform is "all") */}
      {showSourceTypeFilter && (
        <SourceTypeFilter
          sourceType={sourceType}
          onSourceTypeChange={handleSourceTypeChange}
          selectedNewspaper={selectedNewspaper}
          onNewspaperChange={setSelectedNewspaper}
          newspapers={newspapers}
        />
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 relative overflow-hidden"
          >
            <div
              className="absolute left-0 top-0 bottom-0 w-1 rounded-l-2xl"
              style={{ backgroundColor: stat.color }}
            />
            <span className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
              {stat.label}
            </span>
            <p className="text-2xl font-black mt-1" style={{ color: stat.color }}>
              {stat.value}
            </p>
            {stat.showPct && (
              <span className="text-[10px] font-semibold text-campaign-text-sec dark:text-slate-500">
                {pctU(stat.value)}% del total
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Overview Metrics Panel (Brand24-style) */}
      <OverviewMetricsPanel data={overview} loading={overviewLoading} />

      {/* Presence Score + Sentiment Gauge */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <SentimentGauge positive={posDisplay} negative={negDisplay} neutral={neuDisplay} />
        <PresenceScoreGauge
          score={presenceHistory.length > 0 ? presenceHistory[0].score : (overview?.presence_score ?? 0)}
          history={presenceHistory}
          loading={overviewLoading}
        />
      </div>

      {/* Sentiment Donut + Platform Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-0.5 h-4 bg-campaign-primary rounded-full" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
              {candidateFilter.length > 0
                ? `Sentimiento — ${candidateFilter.map(id => candidateFilterOptions[id] || id).join(", ")}`
                : "Distribucion General"
              }
            </h3>
          </div>
          <SentimentDonut
            positive={posDisplay}
            negative={negDisplay}
            neutral={neuDisplay}
            onSliceClick={(sent) => drillToMenciones({ sentiment: sent })}
          />
          <div className="grid grid-cols-3 gap-2 mt-4">
            {[
              { label: "Positivo", value: posDisplay, color: "#10B981" },
              { label: "Negativo", value: negDisplay, color: "#EF4444" },
              { label: "Neutro", value: neuDisplay, color: "#6B7280" },
            ].map((item) => (
              <div key={item.label} className="text-center">
                <div className="flex items-center justify-center gap-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-lg font-black" style={{ color: item.color }}>
                    {item.value}
                  </span>
                </div>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  {item.label} · {pctU(item.value)}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-0.5 h-4 bg-campaign-primary rounded-full" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
              Por Plataforma
            </h3>
          </div>
          <PlatformBar
            data={platformData}
            onBarClick={(platform, sent) =>
              drillToMenciones({ platform: platform.toLowerCase(), sentiment: sent })
            }
          />
        </div>
      </div>

      {/* Platform Rings */}
      {showPlatformRings && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-0.5 h-4 bg-campaign-primary rounded-full" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
              Sentimiento por Plataforma
            </h3>
          </div>
          <PlatformRingsGrid data={byPlatform} />
        </div>
      )}

      {/* Ranking del Dia + Google Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <CandidateRankingGrid
          comments={allCommentsRaw}
          candidates={candidates}
          onCandidateClick={(id) => setCandidateFilter([id])}
        />
        <GoogleTrendsRanking />
      </div>

      {/* Candidate Sentiment Trend */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="flex items-center gap-2 mb-4">
          <div className="w-0.5 h-4 bg-violet-500 rounded-full" />
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
            Tendencia por Candidato ({days === 1 ? "24h" : `${days} dias`})
          </h3>
        </div>
        <CandidateTrendChart
          timeline={filteredCandidateTimeline}
          candidates={candidates}
          selectedCandidates={candidateFilter.length > 0 ? candidateFilter : ALL_CANDIDATE_IDS}
        />
      </div>

      {/* Google Trends — Timeline Diaria */}
      <GoogleTrendsTimeline />

      {/* Engagement de Cuentas Oficiales */}
      <CandidateEngagementPanel
        days={days === 1 ? 7 : days}
        selectedCandidate={candidateFilter.length === 1 ? candidateFilter[0] : undefined}
      />

      {/* ========== INTELIGENCIA AVANZADA ========== */}
      <IntelligenceSection palomaUrl={PALOMA_OS_URL} hours={days * 24} />

      {/* Sentimiento por Partido / Movimiento */}
      <PartySentimentSection comments={allCommentsRaw} />

      {/* Mentions & Reach chart (Brand24 style) */}
      <MentionsReachChart
        data={mentionsReach}
        onPointClick={(pt) => drillToMenciones({ date: pt.date?.slice(0, 10) })}
      />

      {/* Word Cloud + Trending Hashtags */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <WordCloud
          words={wordCloudData}
          onWordClick={(word) => drillToMenciones({ q: word })}
        />
        <TrendingHashtags
          hashtags={hashtagsData}
          onHashtagClick={(h) => drillToMenciones({ hashtag: h.replace(/^#/, "") })}
        />
      </div>

      {/* Top Positive / Negative comments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-0.5 h-4 bg-emerald-400 rounded-full" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-emerald-400/60">
              Top Comentarios Positivos
            </h3>
          </div>
          {topPositive.length === 0 ? (
            <p className="text-xs text-campaign-text-sec dark:text-slate-500">Sin datos</p>
          ) : (
            <div className="space-y-3">
              {topPositive.map((c, idx) => (
                <div key={`pos-${c.id}-${idx}`} className="text-xs">
                  <span className="font-bold text-campaign-text dark:text-slate-300">@{c.author}</span>
                  <span className="text-campaign-text-sec dark:text-slate-500 ml-2">
                    [{c.platform === "news" ? (c.news_source || "Noticias") : c.platform}]
                  </span>
                  <p className="text-campaign-text dark:text-slate-400 mt-0.5 line-clamp-2">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-0.5 h-4 bg-red-400 rounded-full" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-red-400/60">
              Top Comentarios Negativos
            </h3>
          </div>
          {topNegative.length === 0 ? (
            <p className="text-xs text-campaign-text-sec dark:text-slate-500">Sin datos</p>
          ) : (
            <div className="space-y-3">
              {topNegative.map((c, idx) => (
                <div key={`neg-${c.id}-${idx}`} className="text-xs">
                  <span className="font-bold text-campaign-text dark:text-slate-300">@{c.author}</span>
                  <span className="text-campaign-text-sec dark:text-slate-500 ml-2">
                    [{c.platform === "news" ? (c.news_source || "Noticias") : c.platform}]
                  </span>
                  <p className="text-campaign-text dark:text-slate-400 mt-0.5 line-clamp-2">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Popular Mentions (top engagement) */}
      <PopularMentions mentions={topMentions} loading={overviewLoading} />

      {/* Recent comments feed */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className="w-0.5 h-4 bg-campaign-primary rounded-full" />
            <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
              Menciones Recientes
            </h3>
            {totalDisplay > 0 && (
              <span className="text-[10px] font-semibold text-campaign-text-sec dark:text-slate-500 bg-gray-100 dark:bg-[#1e3054] px-2 py-0.5 rounded-full">
                {Math.min(10, allComments.length)} de {totalDisplay}
              </span>
            )}
          </div>
          {totalDisplay > 10 && (
            <Link
              href="/redes-sociales/menciones"
              className="text-xs font-bold text-campaign-primary hover:underline"
            >
              Ver todas
            </Link>
          )}
        </div>
        {allComments.length === 0 ? (
          <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
            <p className="text-sm text-campaign-text-sec dark:text-slate-500">
              No hay menciones aun. Haz clic en &quot;Recolectar&quot; para buscar menciones.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {allComments.slice(0, 10).map((comment) => (
              <CommentCard key={comment.id} comment={comment} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
