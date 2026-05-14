"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRight, Calendar, Siren, TrendingUp, TrendingDown,
  BarChart3, Globe, Users, Hash, MessageCircle, Radio, ChevronDown,
} from "lucide-react";

import { CANDIDATE_COLORS } from "@/components/redes-sociales/CandidateSelector";
import { SentimentDonut, PlatformBar } from "@/components/redes-sociales/SentimentChart";
import { SentimentGauge } from "@/components/redes-sociales/SentimentGauge";
import { MentionsReachChart } from "@/components/redes-sociales/MentionsReachChart";
import { PopularMentions } from "@/components/redes-sociales/PopularMentions";
import { TrendingHashtags } from "@/components/redes-sociales/TrendingHashtags";
import { WordCloud } from "@/components/redes-sociales/WordCloud";
import { TopInfluencers } from "@/components/redes-sociales/TopInfluencers";
import { OverviewMetricsPanel } from "@/components/redes-sociales/OverviewMetricsPanel";
import { PresenceScoreGauge } from "@/components/redes-sociales/PresenceScoreGauge";
import { DetailModal } from "@/components/dashboard/DetailModal";
import { CandidateMetricsTable, type CandidateRow } from "@/components/dashboard/CandidateMetricsTable";
import { BudgetExecutionPanel } from "@/components/inteligencia/BudgetExecutionPanel";

import type {
  SocialComment, SocialStats,
  MentionsReachPoint, WordCloudItem, HashtagTrend,
  OverviewMetrics, PresenceScorePoint, TopInfluencer,
} from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function ChangeBadge({ value }: { value: number }) {
  if (value === 0) return null;
  const positive = value > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${positive ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
      {positive ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
      {positive ? "+" : ""}{Math.round(value)}%
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Site data type                                                     */
/* ------------------------------------------------------------------ */

interface SiteData {
  platform: string;
  count: number;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function CentroDeComando() {
  const router = useRouter();
  // ---- Filters ----
  const [candidateFilter, setCandidateFilter] = useState<string[]>([]);
  const [showCandidateFilter, setShowCandidateFilter] = useState(false);
  const [days, setDays] = useState(14);
  const [selectedPlatform] = useState("all");

  // ---- Drill-down helper: navega a /redes-sociales/menciones con params ----
  const drillToMenciones = useCallback(
    (params: Record<string, string | undefined>) => {
      const usp = new URLSearchParams();
      usp.set("days", String(days));
      if (candidateFilter.length === 1) usp.set("candidate", candidateFilter[0]);
      for (const [k, v] of Object.entries(params)) {
        if (v) usp.set(k, v);
      }
      router.push(`/redes-sociales/menciones?${usp.toString()}`);
    },
    [router, days, candidateFilter]
  );

  // ---- Smooth-scroll a la sección de sentimiento de la misma página ----
  const scrollToSection = useCallback((id: string) => {
    if (typeof window === "undefined") return;
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    // pequeño flash para llamar la atención
    el.classList.add("ring-2", "ring-[#4A7AE5]/60", "ring-offset-2", "ring-offset-[#0a1024]");
    window.setTimeout(() => {
      el.classList.remove("ring-2", "ring-[#4A7AE5]/60", "ring-offset-2", "ring-offset-[#0a1024]");
    }, 1600);
  }, []);

  // ---- Drill-down desde Vision General (OverviewMetricsPanel) ----
  const handleOverviewCardClick = useCallback(
    (filter: import("@/components/redes-sociales/OverviewMetricsPanel").OverviewCardFilter) => {
      if (filter.kind === "all") {
        drillToMenciones({});
      } else if (filter.kind === "sentiment") {
        drillToMenciones({ sentiment: filter.sentiment });
      } else if (filter.kind === "source") {
        // "social" → excluir prensa; "news" → solo prensa
        if (filter.sourceType === "news") {
          drillToMenciones({ platform: "news" });
        } else {
          drillToMenciones({ source_type: "social" });
        }
      } else if (filter.kind === "engagement") {
        drillToMenciones({ sort: "engagement" });
      }
    },
    [drillToMenciones]
  );

  // ---- Data state ----
  const [comments, setComments] = useState<SocialComment[]>([]);
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [mentionsReach, setMentionsReach] = useState<MentionsReachPoint[]>([]);
  const [wordCloudData, setWordCloudData] = useState<WordCloudItem[]>([]);
  const [hashtagsData, setHashtagsData] = useState<HashtagTrend[]>([]);
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [presenceHistory, setPresenceHistory] = useState<PresenceScorePoint[]>([]);
  const [topMentions, setTopMentions] = useState<SocialComment[]>([]);
  const [influencers, setInfluencers] = useState<TopInfluencer[]>([]);
  const [influencerPages, setInfluencerPages] = useState(1);
  const [influencerPage, setInfluencerPage] = useState(1);
  const [influencerTotal, setInfluencerTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // ---- Alerts & election (quick stats) ----
  const [allAlerts, setAllAlerts] = useState<any[]>([]);
  const [alertCount, setAlertCount] = useState(0);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [globalAlertStats, setGlobalAlertStats] = useState<{ total: number; unread: number } | null>(null);
  const [daysToElection, setDaysToElection] = useState(0);

  // ---- Stats del UNIVERSO (sin cap 1000) y tabla por candidato ----
  const [universeStats, setUniverseStats] = useState<SocialStats | null>(null);
  const [candidateRows, setCandidateRows] = useState<CandidateRow[]>([]);

  // ---- Modals (sentiment ya no abre modal, hace scroll a la sección de abajo) ----
  const [modalOpen, setModalOpen] = useState<null | "mentions" | "alerts">(null);

  // ---- Refresh status ----
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [refreshing, setRefreshing] = useState(false);

  // ---- Auto-refresh ----
  const [autoTick, setAutoTick] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setAutoTick((t) => t + 1), 60_000);
    return () => clearInterval(iv);
  }, []);

  // ---- Calculate days to election ----
  useEffect(() => {
    const election = new Date("2026-05-31");
    const now = new Date();
    setDaysToElection(Math.max(0, Math.ceil((election.getTime() - now.getTime()) / 86_400_000)));
  }, []);

  // ---- Fetch alerts ----
  // Lista detallada para el modal y para filtrar por candidato (limit alto para
  // que el filtro client-side no quede capeado a 50 docs).
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/alerts?limit=50000&days=365`)
      .then((r) => r.json())
      .then((data) => {
        // Backend nuevo devuelve {items, total, offset, limit, has_more}
        // Fallback a array directo por compatibilidad.
        const arr = Array.isArray(data) ? data : (data?.items || []);
        setAllAlerts(arr);
      })
      .catch(() => {});
  }, [autoTick]);

  // Contadores globales (sin cap) para el card cuando no hay filtro de candidato.
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/alerts/stats?days=365`)
      .then((r) => r.json())
      .then((s) => setGlobalAlertStats({ total: Number(s?.total || 0), unread: Number(s?.unread || 0) }))
      .catch(() => {});
  }, [autoTick]);

  // Filter alerts by candidate
  useEffect(() => {
    if (candidateFilter.length === 0) {
      // Sin filtro: usar contadores globales del backend (no capeados).
      if (globalAlertStats) {
        setAlertCount(globalAlertStats.total);
        setUnreadAlerts(globalAlertStats.unread);
      }
    } else {
      const filtered = allAlerts.filter((a) => {
        const entities: string[] = a.entities || a.monitor_keywords || [];
        const text = `${a.title || ""} ${a.message || ""} ${a.source_name || ""}`.toLowerCase();
        return candidateFilter.some((c) => {
          const label = (candidates[c] || c).toLowerCase();
          const parts = label.split(" ");
          return entities.some((e: string) => e.toLowerCase().includes(c.replace(/_/g, " ")) || c.includes(e.toLowerCase()))
            || parts.some((p) => p.length > 3 && text.includes(p));
        });
      });
      setAlertCount(filtered.length);
      setUnreadAlerts(filtered.filter((a) => !a.read).length);
    }
  }, [allAlerts, candidateFilter, candidates, globalAlertStats]);

  // ---- Fetch comments ----
  const retryRef = useRef(0);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    // Stats del universo (no capeado) — alimenta stat cards y sentiment breakdown
    const sParams = new URLSearchParams({ days: String(days) });
    if (candidateFilter.length === 1) sParams.set("candidate", candidateFilter[0]);
    fetch(`${PALOMA_OS_URL}/api/social/stats?${sParams}`)
      .then((r) => r.json())
      .then((s: SocialStats) => setUniverseStats(s))
      .catch(() => {});

    // Tabla comparativa por candidato
    fetch(`${PALOMA_OS_URL}/api/social/stats/by-candidate?days=${days}`)
      .then((r) => r.json())
      .then((d) => {
        const rows = Array.isArray(d.candidates) ? d.candidates : [];
        // Filtrar solo candidatos (excluir temas como "Seguridad", "Paz Total")
        const KNOWN = new Set([
          "clara_lopez", "oscar_lizcano", "raul_botero", "miguel_uribe",
          "sondra_macollins", "ivan_cepeda", "abelardo_espriella",
          "claudia_lopez", "paloma_valencia", "sergio_fajardo",
          "roy_barreras", "pipe_cordoba",
        ]);
        setCandidateRows(rows.filter((r: any) => KNOWN.has(r.candidate_id)));
      })
      .catch(() => {});

    // Comments para feed visual — reducido a 200 (menciones populares sale de otro endpoint)
    const params = new URLSearchParams({
      days: String(days),
      platform: selectedPlatform,
      limit: "200",
      sort_by: "relevance",
    });
    fetch(`${PALOMA_OS_URL}/api/social/comments?${params}`)
      .then((r) => r.json())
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
  }, [selectedPlatform, days, candidateFilter, retryTick, autoTick]);

  // ---- Fetch candidate timelines ----
  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/sentiment/candidates?days=${days}`)
      .then((r) => r.json())
      .then((data) => {
        setCandidates(data.candidates || {});
      })
      .catch(() => {});
  }, [days, autoTick]);

  // ---- Fetch Brand24-style data ----
  useEffect(() => {
    const candidateParam = candidateFilter.length === 1 ? candidateFilter[0] : "all";
    setLoading(true);
    Promise.allSettled([
      fetch(`${PALOMA_OS_URL}/api/social/mentions-reach?days=${days}&candidate=${candidateParam}`).then((r) => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/wordcloud?days=${days}&candidate=${candidateParam}&limit=40`).then((r) => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/hashtags?days=${days}&candidate=${candidateParam}&limit=10`).then((r) => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/overview?days=${days}&candidate=${candidateParam}`).then((r) => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/presence-score?candidate=${candidateParam}&days=30`).then((r) => r.json()),
      fetch(`${PALOMA_OS_URL}/api/social/top-mentions?days=${days}&candidate=${candidateParam}&limit=10`).then((r) => r.json()),
    ]).then(([mr, wc, ht, ov, ps, tm]) => {
      if (mr.status === "fulfilled") setMentionsReach(Array.isArray(mr.value) ? mr.value : []);
      if (wc.status === "fulfilled") setWordCloudData(Array.isArray(wc.value) ? wc.value : []);
      if (ht.status === "fulfilled") setHashtagsData(Array.isArray(ht.value) ? ht.value : []);
      if (ov.status === "fulfilled") setOverview(ov.value);
      if (ps.status === "fulfilled") setPresenceHistory(Array.isArray(ps.value) ? ps.value : []);
      if (tm.status === "fulfilled") setTopMentions(Array.isArray(tm.value) ? tm.value : []);
      setLoading(false);
    });
  }, [days, candidateFilter, retryTick, autoTick]);

  // ---- Fetch influencers ----
  useEffect(() => {
    const candidateParam = candidateFilter.length === 1 ? candidateFilter[0] : "all";
    fetch(`${PALOMA_OS_URL}/api/social/influencer-scores?candidate=${candidateParam}&days=${days}&limit=10&page=${influencerPage}&sort_by=reach`)
      .then((r) => r.json())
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
  }, [days, candidateFilter, influencerPage, autoTick]);

  // ---- Derive filtered comments ----
  const filteredComments = useMemo(() => {
    if (candidateFilter.length === 0) return comments;
    return comments.filter((c) => c.entities?.some((e) => candidateFilter.includes(e)));
  }, [comments, candidateFilter]);

  // ---- Sentiment del UNIVERSO (del backend, no del array capado) ----
  const sentiment = useMemo(() => {
    if (universeStats) {
      return {
        positive: universeStats.positive,
        negative: universeStats.negative,
        neutral: universeStats.neutral,
        total: universeStats.total,
      };
    }
    // Fallback al array si aún no llegó el stats
    let pos = 0, neg = 0, neu = 0;
    for (const c of filteredComments) {
      if (c.sentiment === "positive") pos++;
      else if (c.sentiment === "negative") neg++;
      else neu++;
    }
    return { positive: pos, negative: neg, neutral: neu, total: pos + neg + neu };
  }, [universeStats, filteredComments]);

  // ---- Platform counts del UNIVERSO ----
  const platformCounts = useMemo(() => {
    return universeStats?.by_platform ?? {};
  }, [universeStats]);

  // ---- Sites desde el universo ----
  const derivedSites = useMemo(() => {
    return Object.entries(platformCounts)
      .map(([platform, count]) => ({ platform, count: count as number }))
      .sort((a, b) => b.count - a.count);
  }, [platformCounts]);

  // ---- Candidate toggle ----
  const handleCandidateToggle = useCallback((id: string) => {
    setCandidateFilter((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const sentimentPct = {
    pos: sentiment.total > 0 ? Math.round((sentiment.positive / sentiment.total) * 100) : 0,
    neg: sentiment.total > 0 ? Math.round((sentiment.negative / sentiment.total) * 100) : 0,
    neu: sentiment.total > 0 ? Math.round((sentiment.neutral / sentiment.total) * 100) : 0,
  };

  // ---- Platform sentiment breakdown ----
  // Escala el breakdown sentimental global a cada plataforma basado en sus
  // counts reales. Es una aproximación, pero refleja la proporción real
  // del universo (no de los 200 comments del feed).
  const platformSentiment = useMemo(() => {
    if (!universeStats || universeStats.total === 0) return [];
    const posRatio = universeStats.positive / universeStats.total;
    const negRatio = universeStats.negative / universeStats.total;
    const neuRatio = universeStats.neutral / universeStats.total;
    return Object.entries(universeStats.by_platform || {})
      .map(([platform, count]) => {
        const t = count as number;
        return {
          platform,
          positive: Math.round(t * posRatio),
          negative: Math.round(t * negRatio),
          neutral: Math.round(t * neuRatio),
          total: t,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [universeStats]);

  return (
    <div className="space-y-6 pb-12 font-sans px-2">

      {/* ============ HEADER ============ */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
              </span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-emerald-400">En Vivo</span>
              <span className="text-[10px] font-bold text-slate-500">
                Actualizado hace <RefreshBadge since={lastRefresh} />
              </span>
            </div>
            <h1 className="text-3xl md:text-4xl font-black tracking-tight">
              <span className="bg-clip-text text-transparent bg-gradient-to-r from-[#4A7AE5] via-[#7C9EF5] to-[#F2C94C]">
                Centro de Comando
              </span>
            </h1>
            <p className="text-sm text-slate-400 dark:text-slate-400 mt-1 font-medium">
              Condor AI — Vision consolidada de todos los modulos de la plataforma
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="px-4 py-2 rounded-2xl bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 text-xs font-bold text-slate-400">
              <Activity size={14} className="inline mr-2 text-[#4A7AE5]" />
              {new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </div>
          </div>
        </div>

        {/* ---- Candidate Filter (collapsible dropdown with checkboxes) ---- */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowCandidateFilter((v) => !v)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#162036] border border-[#1e3054] text-sm font-bold text-slate-300 hover:border-[#4A7AE5]/50 transition-colors w-full sm:w-auto"
          >
            <Users size={14} className="text-[#4A7AE5]" />
            <span>
              {candidateFilter.length === 0
                ? "Todos los candidatos"
                : candidateFilter.length === 1
                ? (candidates[candidateFilter[0]] || candidateFilter[0])
                : `${candidateFilter.length} seleccionados`}
            </span>
            <ChevronDown size={14} className={`ml-auto text-slate-500 transition-transform ${showCandidateFilter ? "rotate-180" : ""}`} />
          </button>

          {showCandidateFilter && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowCandidateFilter(false)} />
              <div className="absolute left-0 top-full mt-1 z-50 w-full sm:w-80 bg-[#162036] border border-[#1e3054] rounded-xl shadow-2xl shadow-black/40 overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-3 py-2 border-b border-[#1e3054]">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Candidatos</span>
                  <button
                    onClick={() => setCandidateFilter([])}
                    className="text-[10px] font-bold text-[#4A7AE5] hover:underline"
                  >
                    {candidateFilter.length > 0 ? "Limpiar" : "Todos"}
                  </button>
                </div>
                {/* List */}
                <div className="max-h-64 overflow-y-auto py-1">
                  {Object.entries(candidates).map(([id, label]) => {
                    const isChecked = candidateFilter.includes(id);
                    const color = CANDIDATE_COLORS[id] || "#6B7280";
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleCandidateToggle(id)}
                        className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/5 transition-colors"
                      >
                        <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked ? "border-transparent" : "border-slate-600"
                        }`} style={isChecked ? { backgroundColor: color } : undefined}>
                          {isChecked && (
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                              <path d="M2 5L4 7L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                          )}
                        </div>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                        <span className={`text-xs font-semibold ${isChecked ? "text-slate-200" : "text-slate-400"}`}>
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* ---- Time Range + Platform Filter ---- */}
        <div className="flex flex-wrap items-center gap-3">
          {[1, 7, 14, 30].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                days === d
                  ? "bg-[#4A7AE5] text-white shadow-lg shadow-[#4A7AE5]/30"
                  : "bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 text-slate-400 hover:text-white dark:hover:text-white hover:text-slate-800 hover:border-[#4A7AE5]/50"
              }`}
            >
              {d === 1 ? "24h" : `${d} dias`}
            </button>
          ))}
        </div>
      </div>

      {/* ============ TOP STATS ROW ============ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">

        {/* Alertas Activas — clickeable abre modal con detalles */}
        <button onClick={() => setModalOpen("alerts")} className="text-left w-full">
          <div className="relative bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-5 overflow-hidden group hover:shadow-lg hover:shadow-red-500/10 transition-all cursor-pointer hover:scale-[1.02]">
            <div className="flex justify-between items-start mb-3">
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">Alertas Activas</p>
              <div className="p-2 rounded-xl bg-red-500/10 text-red-400 border border-red-500/20">
                <Siren size={16} />
              </div>
            </div>
            <h3 className="text-3xl font-black tracking-tighter text-white dark:text-white text-slate-900">{alertCount}</h3>
            <span className="text-xs font-bold text-slate-500">{unreadAlerts} sin leer</span>
            <span className="mt-2 flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.15em] text-red-400">Ver detalle <ArrowRight size={10} /></span>
          </div>
        </button>

        {/* Sentimiento — click hace scroll suave a la sección de sentimiento abajo */}
        <button
          onClick={() => scrollToSection("sentimiento-en-redes")}
          className="text-left w-full"
          title="Ver desglose completo de sentimiento más abajo"
        >
          <div className="relative bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-5 overflow-hidden group hover:shadow-lg hover:shadow-emerald-500/10 transition-all cursor-pointer hover:scale-[1.02]">
            <div className="flex justify-between items-start mb-3">
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">Sentimiento Redes</p>
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <TrendingUp size={16} />
              </div>
            </div>
            <h3 className="text-3xl font-black tracking-tighter text-white dark:text-white text-slate-900">{sentimentPct.pos}%</h3>
            <div className="flex-1 h-2 rounded-full bg-[#0f1729] dark:bg-[#0f1729] bg-slate-100 overflow-hidden flex mt-2">
              <div className="h-full bg-emerald-500 rounded-l-full transition-all duration-700" style={{ width: `${sentimentPct.pos}%` }} />
              <div className="h-full bg-slate-500 transition-all duration-700" style={{ width: `${sentimentPct.neu}%` }} />
              <div className="h-full bg-red-500 rounded-r-full transition-all duration-700" style={{ width: `${sentimentPct.neg}%` }} />
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-[10px] font-bold text-emerald-400">{sentimentPct.pos}% pos</span>
              <span className="text-[10px] font-bold text-slate-500">{sentimentPct.neu}% neu</span>
              <span className="text-[10px] font-bold text-red-400">{sentimentPct.neg}% neg</span>
            </div>
            <span className="mt-2 flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.15em] text-emerald-400">Ver desglose abajo <ArrowRight size={10} /></span>
          </div>
        </button>

        {/* Dias para Eleccion */}
        <Link href="/calendario" className="block">
          <div className="relative bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-5 overflow-hidden group hover:shadow-lg hover:shadow-yellow-500/10 transition-all cursor-pointer hover:scale-[1.02]">
            <div className="flex justify-between items-start mb-3">
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">Dias para Eleccion</p>
              <div className="p-2 rounded-xl bg-[#F2C94C]/10 text-[#F2C94C] border border-[#F2C94C]/20">
                <Calendar size={16} />
              </div>
            </div>
            <h3 className="text-3xl font-black tracking-tighter text-white dark:text-white text-slate-900">{daysToElection}</h3>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full border bg-[#4A7AE5]/20 text-[#4A7AE5] border-[#4A7AE5]/30">
              {daysToElection <= 14 ? "Recta Final" : daysToElection <= 45 ? "Fase Intensiva" : daysToElection <= 90 ? "Fase Intensiva" : "Fase Temprana"}
            </span>
          </div>
        </Link>

        {/* Total Menciones — click abre modal con desglose por candidato */}
        <button onClick={() => setModalOpen("mentions")} className="text-left w-full">
          <div className="relative bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-5 overflow-hidden group hover:shadow-lg hover:shadow-[#4A7AE5]/10 transition-all cursor-pointer hover:scale-[1.02]">
            <div className="flex justify-between items-start mb-3">
              <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">Menciones Totales</p>
              <div className="p-2 rounded-xl bg-[#4A7AE5]/10 text-[#4A7AE5] border border-[#4A7AE5]/20">
                <MessageCircle size={16} />
              </div>
            </div>
            <h3 className="text-3xl font-black tracking-tighter text-white dark:text-white text-slate-900">
              {fmt(universeStats?.total ?? overview?.total_mentions ?? sentiment.total)}
            </h3>
            {overview && <ChangeBadge value={overview.mentions_change_pct} />}
            <span className="mt-2 flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.15em] text-[#4A7AE5]">Ver por candidato <ArrowRight size={10} /></span>
          </div>
        </button>
      </div>

      {/* ============ OVERVIEW METRICS ============ */}
      <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6 space-y-6">
        <div>
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4 flex items-center gap-2">
            <BarChart3 size={20} className="text-[#4A7AE5]" />
            Vision General
          </h2>
          <OverviewMetricsPanel data={overview} loading={loading} onCardClick={handleOverviewCardClick} />
          <p className="text-[10px] text-slate-500 mt-2">
            Click una métrica para abrir Menciones con el filtro aplicado{candidateFilter.length === 1 ? ` y filtrada por ${candidates[candidateFilter[0]] || candidateFilter[0]}` : ""}.
          </p>
        </div>

        {/* Presupuesto Nacional 2026 — Fase 3 */}
        <BudgetExecutionPanel />

        {/* Tabla comparativa por candidato */}
        <div>
          <h3 className="text-sm font-black text-white tracking-tight mb-3 flex items-center gap-2">
            <Users size={14} className="text-violet-400" />
            Comparativa por Candidato
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              ({candidateRows.length} candidatos · últimos {days} días)
            </span>
          </h3>
          <CandidateMetricsTable
            rows={candidateRows}
            loading={loading && candidateRows.length === 0}
            selectedCandidates={candidateFilter}
            onCandidateClick={handleCandidateToggle}
          />
          <p className="text-[10px] text-slate-500 mt-2">
            Click en una fila para filtrar todo el dashboard por ese candidato. Click en encabezado para ordenar.
          </p>
        </div>
      </div>

      {/* ============ MENTIONS & REACH CHART ============ */}
      <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
        <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
          Menciones y Alcance
          <span className="ml-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Click un día para ver menciones</span>
        </h2>
        <MentionsReachChart
          data={mentionsReach}
          loading={loading}
          onPointClick={(pt) => drillToMenciones({ date: pt.date?.slice(0, 10) })}
        />
      </div>

      {/* ============ SENTIMENT ROW ============ */}
      <section
        id="sentimiento-en-redes"
        className="space-y-4 scroll-mt-24 rounded-2xl transition-shadow"
        aria-label="Desglose de sentimiento en redes"
      >
        {/* Header de la sección + banner de contexto del candidato */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <TrendingUp size={14} />
            </div>
            <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight">
              Sentimiento en Redes
            </h2>
          </div>
          {candidateFilter.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-500/10 text-slate-400 border border-slate-500/20">
              <Users size={10} /> Todos los candidatos
            </span>
          ) : candidateFilter.length === 1 ? (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border"
              style={{
                backgroundColor: `${CANDIDATE_COLORS[candidateFilter[0]] || "#4A7AE5"}1A`,
                color: CANDIDATE_COLORS[candidateFilter[0]] || "#4A7AE5",
                borderColor: `${CANDIDATE_COLORS[candidateFilter[0]] || "#4A7AE5"}55`,
              }}
            >
              <Users size={10} /> Mostrando: {candidates[candidateFilter[0]] || candidateFilter[0]}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-violet-500/10 text-violet-300 border border-violet-500/30">
              <Users size={10} /> {candidateFilter.length} candidatos seleccionados
            </span>
          )}
        </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Sentiment by Platform (bar chart) */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
            Sentimiento por Categorias
            <span className="ml-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Click para filtrar</span>
          </h2>
          <PlatformBar
            data={platformSentiment}
            onBarClick={(platform, sent) =>
              drillToMenciones({
                platform: platform.toLowerCase(),
                sentiment: sent,
              })
            }
          />
        </div>

        {/* Sentiment Donut (mentions by category) */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
            Menciones por Categorias
            <span className="ml-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Click una categoría</span>
          </h2>
          <SentimentDonut
            positive={sentiment.positive}
            negative={sentiment.negative}
            neutral={sentiment.neutral}
            onSliceClick={(sent) => drillToMenciones({ sentiment: sent })}
          />
        </div>
      </div>
      </section>

      {/* ============ POPULAR MENTIONS ============ */}
      <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
        <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
          Menciones mas Populares
        </h2>
        <PopularMentions mentions={topMentions} loading={loading} />
      </div>

      {/* ============ GAUGE + HASHTAGS + SITES ROW ============ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

        {/* Sentiment Gauge */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
            Desglose del Sentimiento
          </h2>
          <SentimentGauge
            positive={sentiment.positive}
            negative={sentiment.negative}
            neutral={sentiment.neutral}
          />
        </div>

        {/* Trending Hashtags */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4 flex items-center gap-2">
            <Hash size={18} className="text-[#4A7AE5]" />
            Hashtags de Tendencia
          </h2>
          <TrendingHashtags
            hashtags={hashtagsData}
            loading={loading}
            onHashtagClick={(h) => drillToMenciones({ hashtag: h.replace(/^#/, "") })}
          />
        </div>

        {/* Most Active Sites */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4 flex items-center gap-2">
            <Globe size={18} className="text-[#4A7AE5]" />
            Sitios mas Activos
          </h2>
          <SitesTable
            sites={derivedSites}
            onSiteClick={(platform) => drillToMenciones({ platform })}
          />
        </div>
      </div>

      {/* ============ INFLUENCERS ============ */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Share of Voice */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
            Mayor Share of Voice
          </h2>
          <TopInfluencers
            influencers={influencers}
            total={influencerTotal}
            page={influencerPage}
            pages={influencerPages}
            onPageChange={setInfluencerPage}
            loading={loading}
            onInfluencerClick={(inf) =>
              drillToMenciones({ author: inf.author, platform: inf.platform })
            }
          />
        </div>

        {/* Presence Score */}
        <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
            Presence Score
          </h2>
          <PresenceScoreGauge
            score={presenceHistory.length > 0 ? presenceHistory[0].score : (overview?.presence_score ?? 0)}
            history={presenceHistory}
            loading={loading}
          />
        </div>
      </div>

      {/* ============ WORD CLOUD ============ */}
      <div className="bg-[#162036] dark:bg-[#162036] bg-white border border-[#1e3054] dark:border-[#1e3054] border-slate-200 rounded-2xl p-6">
        <h2 className="text-lg font-black text-white dark:text-white text-slate-900 tracking-tight mb-4">
          Contexto de Discusion
          <span className="ml-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider">Click una palabra para ver menciones</span>
        </h2>
        <WordCloud
          words={wordCloudData}
          onWordClick={(word) => drillToMenciones({ q: word })}
        />
      </div>

      {/* ============ QUICK NAVIGATION ============ */}
      <div className="flex flex-wrap gap-3">
        <QuickNav href="/alertas" icon={<Siren size={14} />} label="Centro de Alertas" color="text-red-400" />
        <QuickNav href="/paloma-os" icon={<Radio size={14} />} label="Chat con Agentes" color="text-cyan-400" />
        <QuickNav href="/redes-sociales" icon={<Globe size={14} />} label="Redes Sociales" color="text-[#4A7AE5]" />
        <QuickNav href="/politico" icon={<Users size={14} />} label="Dashboard Politico" color="text-purple-400" />
      </div>

      {/* ============ MODALES DE DRILL-DOWN ============ */}

      {/* Modal: Menciones por candidato */}
      <DetailModal
        open={modalOpen === "mentions"}
        onClose={() => setModalOpen(null)}
        title="Menciones Totales — Desglose"
        subtitle={`${candidateFilter.length > 0 ? `${candidateFilter.length} candidato(s) seleccionado(s)` : "Todos los candidatos"} · últimos ${days} días · ${fmt(universeStats?.total || 0)} menciones`}
        icon={<MessageCircle size={18} />}
        maxWidth="max-w-5xl"
      >
        <div className="space-y-5">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Por Candidato</h4>
            <CandidateMetricsTable
              rows={candidateRows}
              selectedCandidates={candidateFilter}
              onCandidateClick={(id) => { handleCandidateToggle(id); setModalOpen(null); }}
            />
          </div>
          {universeStats && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Por Plataforma</h4>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                {Object.entries(universeStats.by_platform || {})
                  .sort(([, a], [, b]) => (b as number) - (a as number))
                  .map(([plat, n]) => (
                    <div key={plat} className="bg-[#162036] rounded-lg p-3 border border-[#1e3054]">
                      <p className="text-[9px] uppercase tracking-wider text-slate-500 font-bold">{plat}</p>
                      <p className="text-lg font-black text-white">{fmt(n as number)}</p>
                    </div>
                  ))}
              </div>
            </div>
          )}
          {universeStats && universeStats.by_source_type && (
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Por Tipo de Fuente</h4>
              <div className="flex gap-3">
                {Object.entries(universeStats.by_source_type).map(([t, n]) => (
                  <div key={t} className="flex-1 bg-[#162036] rounded-lg p-3 border border-[#1e3054]">
                    <p className="text-[9px] uppercase tracking-wider text-slate-500 font-bold">{t}</p>
                    <p className="text-lg font-black text-white">{fmt(n as number)}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DetailModal>

      {/* Modal: Alertas */}
      <DetailModal
        open={modalOpen === "alerts"}
        onClose={() => setModalOpen(null)}
        title="Alertas Activas — Últimas 20"
        subtitle={`${alertCount} alertas · ${unreadAlerts} sin leer`}
        icon={<Siren size={18} />}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-2 max-h-[60vh] overflow-y-auto">
          {allAlerts.slice(0, 20).map((a, i) => {
            const sev = a.severity || 2;
            const sevColor = sev >= 4 ? "border-red-500/40 bg-red-500/5 hover:bg-red-500/10" : sev === 3 ? "border-orange-500/40 bg-orange-500/5 hover:bg-orange-500/10" : "border-slate-500/30 bg-slate-500/5 hover:bg-slate-500/10";
            const sevLabel = sev >= 4 ? "CRÍTICA" : sev === 3 ? "ALTA" : sev === 2 ? "MEDIA" : "INFO";
            return (
              <Link
                key={a.id || i}
                href={`/alertas${a.id ? `?id=${encodeURIComponent(String(a.id))}` : ""}`}
                onClick={() => setModalOpen(null)}
                className={`block rounded-lg border ${sevColor} p-3 transition-colors cursor-pointer`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-white flex-1">{a.title || "(sin título)"}</p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full ${sev >= 4 ? "bg-red-500/30 text-red-300" : sev === 3 ? "bg-orange-500/30 text-orange-300" : "bg-slate-500/30 text-slate-300"}`}>{sevLabel}</span>
                    <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-black/30 text-slate-400">{a._source || a.category}</span>
                  </div>
                </div>
                {a.message && <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{a.message}</p>}
                <div className="flex items-center gap-2 mt-1.5 text-[9px] text-slate-500">
                  <span>{(a.timestamp || "").slice(0, 16).replace("T", " ")}</span>
                  {a.entities && a.entities.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
                      {a.entities.slice(0, 3).join(", ")}
                    </span>
                  )}
                  <span className="ml-auto text-[9px] text-campaign-primary font-bold">Ver detalle →</span>
                </div>
              </Link>
            );
          })}
          {allAlerts.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-6">Sin alertas activas.</p>
          )}
        </div>
        <div className="mt-3 pt-3 border-t border-[#1e3054]">
          <Link href="/alertas" className="text-xs font-bold text-red-400 hover:underline flex items-center gap-1">
            Ver centro completo de alertas <ArrowRight size={12} />
          </Link>
        </div>
      </DetailModal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Micro Components                                                   */
/* ------------------------------------------------------------------ */

const PLATFORM_ICONS: Record<string, { label: string; color: string }> = {
  twitter: { label: "X (Twitter)", color: "text-cyan-400" },
  tiktok: { label: "TikTok", color: "text-pink-400" },
  instagram: { label: "Instagram", color: "text-pink-500" },
  facebook: { label: "Facebook", color: "text-blue-500" },
  youtube: { label: "YouTube", color: "text-red-500" },
  linkedin: { label: "LinkedIn", color: "text-blue-400" },
  news: { label: "Noticias", color: "text-amber-400" },
  blog: { label: "Blog", color: "text-purple-400" },
  forum: { label: "Foros", color: "text-slate-400" },
  web: { label: "Web", color: "text-slate-300" },
  unknown: { label: "Otros", color: "text-slate-500" },
};

function SitesTable({ sites, onSiteClick }: { sites: SiteData[]; onSiteClick?: (platform: string) => void }) {
  if (sites.length === 0) {
    return <p className="text-sm text-slate-500 text-center py-8">Sin datos de sitios</p>;
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between px-2 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-[#1e3054] dark:border-[#1e3054] border-slate-200">
        <span>Fuente</span>
        <span>Menciones</span>
      </div>
      {sites.slice(0, 8).map((s) => {
        const info = PLATFORM_ICONS[s.platform] || PLATFORM_ICONS.unknown;
        const clickable = Boolean(onSiteClick);
        const RowTag = clickable ? "button" : "div";
        return (
          <RowTag
            key={s.platform}
            onClick={clickable ? () => onSiteClick?.(s.platform) : undefined}
            className={`w-full flex items-center justify-between px-2 py-2.5 rounded-lg transition-colors text-left ${
              clickable
                ? "cursor-pointer hover:bg-[#4A7AE5]/10"
                : "hover:bg-white/5 dark:hover:bg-white/5 hover:bg-slate-50"
            }`}
            title={clickable ? `Ver menciones de ${info.label}` : undefined}
          >
            <div className="flex items-center gap-2">
              <span className={`text-sm font-bold ${info.color}`}>{info.label}</span>
            </div>
            <span className="text-sm font-black text-white dark:text-white text-slate-900">{fmt(s.count)}</span>
          </RowTag>
        );
      })}
    </div>
  );
}

function QuickNav({ href, icon, label, color }: { href: string; icon: React.ReactNode; label: string; color: string }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/5 dark:bg-white/5 bg-slate-50 border border-white/10 dark:border-white/10 border-slate-200 hover:bg-white/10 dark:hover:bg-white/10 hover:bg-slate-100 transition-all group ${color}`}
    >
      <span className="group-hover:scale-110 transition-transform">{icon}</span>
      <span className="text-xs font-black text-slate-300 dark:text-slate-300 text-slate-700 uppercase tracking-widest">{label}</span>
    </Link>
  );
}

function RefreshBadge({ since }: { since: Date }) {
  const [label, setLabel] = useState("hace un momento");
  useEffect(() => {
    const update = () => {
      const sec = Math.floor((Date.now() - since.getTime()) / 1000);
      if (sec < 5) setLabel("ahora mismo");
      else if (sec < 60) setLabel(`${sec}s`);
      else if (sec < 3600) setLabel(`${Math.floor(sec / 60)}m`);
      else setLabel(`${Math.floor(sec / 3600)}h`);
    };
    update();
    const iv = setInterval(update, 5_000);
    return () => clearInterval(iv);
  }, [since]);
  return <span className="text-emerald-400 font-bold">{label}</span>;
}
