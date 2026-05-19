"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InterviewAnalysis, CandidatePosition } from "@/types/social-media";
import {
  Mic, Play, ChevronDown, ChevronUp, AlertTriangle, Eye, Clock,
  Loader2, Search, SlidersHorizontal, X, ThumbsUp, BarChart3, Target,
  UserCheck, Brain, Sparkles, Swords, ArrowRight, Quote, TrendingUp,
  ShieldAlert,
} from "lucide-react";
import { useRouter } from "next/navigation";

import { CANDIDATE_COLORS } from "@/components/redes-sociales/CandidateSelector";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const TONE_OPTIONS = [
  { value: "agresivo", label: "Agresivo", color: "bg-red-500/10 text-red-500" },
  { value: "conciliador", label: "Conciliador", color: "bg-green-500/10 text-green-500" },
  { value: "técnico", label: "Técnico", color: "bg-blue-500/10 text-blue-500" },
  { value: "populista", label: "Populista", color: "bg-orange-500/10 text-orange-500" },
  { value: "defensivo", label: "Defensivo", color: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400" },
];

const TONE_MAP = Object.fromEntries(TONE_OPTIONS.map((t) => [t.value, t]));

const SORT_OPTIONS = [
  { value: "recent", label: "Más recientes" },
  { value: "views", label: "Más vistas" },
  { value: "published", label: "Fecha publicación" },
  { value: "relevance", label: "Más relevantes" },
];

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

function fmtDuration(iso: string, seconds?: number) {
  if (seconds && seconds > 0) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }
  const match = iso?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return iso || "";
  const [, hh, mm] = match;
  const h = parseInt(hh || "0");
  const m = parseInt(mm || "0");
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function contradictionBadge(level: string) {
  switch (level) {
    case "grave": return "bg-red-500/10 text-red-500";
    case "moderada": return "bg-orange-500/10 text-orange-500";
    default: return "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400";
  }
}

// ---- Hook: debounce ----
function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function EntrevistasPage() {
  const router = useRouter();
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [showCandidatePicker, setShowCandidatePicker] = useState(false);
  const [interviews, setInterviews] = useState<InterviewAnalysis[]>([]);
  const [positions, setPositions] = useState<CandidatePosition[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [expandedInterview, setExpandedInterview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // Backfill progress (populates from /backfill-raw/status)
  type BackfillStatus = {
    running: boolean;
    processed: number;
    analyzed: number;
    skipped_existing: number;
    skipped_no_transcript: number;
    errors: number;
    last_candidate: string | null;
    scope: string | null;
    raw?: { raw_total?: number; raw_with_transcript?: number; raw_analyzed?: number; raw_pending?: number };
  };
  const [backfill, setBackfill] = useState<BackfillStatus | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState("");
  const searchQuery = useDebounce(searchInput, 400);
  const [sortBy, setSortBy] = useState("recent");
  const [toneFilter, setToneFilter] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Track active filter count for badge
  const activeFilterCount = [searchQuery, toneFilter].filter(Boolean).length
    + (sortBy !== "recent" ? 1 : 0);

  // Fetch candidate names on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${PALOMA_OS_URL}/api/social/sentiment/candidates?days=30`);
        const data = await res.json();
        if (data.candidates) setCandidates(data.candidates);
      } catch (e) {
        console.error("Error fetching candidates:", e);
      }
    })();
  }, []);

  // Fetch interviews and positions when filters change (debounced search)
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const candidateParam = selectedCandidates.length > 0
        ? selectedCandidates.join(",")
        : "all";

      const params = new URLSearchParams({
        candidate: candidateParam,
        days: "180",
        limit: "50",
        sort: sortBy,
      });
      if (searchQuery) params.set("search", searchQuery);
      if (toneFilter) params.set("tone", toneFilter);

      const [intRes, posRes] = await Promise.all([
        fetch(`${PALOMA_OS_URL}/api/social/interviews?${params}`),
        fetch(`${PALOMA_OS_URL}/api/social/candidate-positions?candidate=${candidateParam}`),
      ]);

      const intJson = await intRes.json();
      const posJson = await posRes.json();
      setInterviews(intJson.interviews || []);
      setTotal(intJson.total || intJson.interviews?.length || 0);
      setPositions(Array.isArray(posJson) ? posJson : posJson.positions || []);
    } catch (e) {
      console.error("Error fetching interview data:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedCandidates, sortBy, searchQuery, toneFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Poll backfill status; while running, also re-fetch interview data every 30s
  useEffect(() => {
    let cancelled = false;
    const pollStatus = async () => {
      try {
        const res = await fetch(`${PALOMA_OS_URL}/api/social/interviews/backfill-raw/status`);
        const data: BackfillStatus = await res.json();
        if (!cancelled) setBackfill(data);
        return data;
      } catch {
        return null;
      }
    };
    pollStatus();
    const interval = setInterval(async () => {
      const data = await pollStatus();
      if (data?.running) fetchData();
    }, 30000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [fetchData]);

  // ---- Computed stats (dynamic, react to current interviews) ----
  const stats = useMemo(() => {
    if (interviews.length === 0) return null;

    const totalPositions = interviews.reduce((s, iv) => s + (iv.positions?.length || 0), 0);
    const totalPromises = interviews.reduce((s, iv) => s + (iv.promises?.length || 0), 0);
    const totalAttacks = interviews.reduce((s, iv) => s + (iv.opponent_attacks?.length || 0), 0);
    const totalContradictions = interviews.reduce((s, iv) => s + (iv.contradictions?.length || 0), 0);
    const totalViews = interviews.reduce((s, iv) => s + (iv.views || 0), 0);

    // Tone distribution
    const toneCount: Record<string, number> = {};
    interviews.forEach((iv) => {
      if (iv.tone) toneCount[iv.tone] = (toneCount[iv.tone] || 0) + 1;
    });

    // Avg aggressiveness
    const aggrScores = interviews
      .map((iv) => iv.summary?.aggressiveness)
      .filter((a): a is number => a != null && a > 0);
    const avgAggr = aggrScores.length > 0
      ? Math.round(aggrScores.reduce((s, a) => s + a, 0) / aggrScores.length * 10) / 10
      : 0;

    // Top topics (from positions across all interviews)
    const topicCount: Record<string, number> = {};
    interviews.forEach((iv) =>
      iv.positions?.forEach((p) => {
        const t = p.topic?.toLowerCase().trim();
        if (t) topicCount[t] = (topicCount[t] || 0) + 1;
      })
    );
    const topTopics = Object.entries(topicCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    // Candidates in current results
    const candidatesInResults = new Set(interviews.map((iv) => iv.candidate_id));

    return {
      totalPositions, totalPromises, totalAttacks, totalContradictions,
      totalViews, toneCount, avgAggr, topTopics, candidatesInResults,
    };
  }, [interviews]);

  // Filter positions to only show candidates present in current interview results
  const filteredPositions = useMemo(() => {
    if (!stats?.candidatesInResults || stats.candidatesInResults.size === 0) return positions;
    return positions.filter((p) => stats.candidatesInResults.has(p.candidate_id));
  }, [positions, stats]);

  // ──────────────────────────────────────────────────────────────────
  //  Perfilamiento IA: trae los perfiles agregados cacheados por
  //  candidato para mostrarlos en una card resumen en esta misma vista.
  // ──────────────────────────────────────────────────────────────────
  type CandidateAIProfile = {
    candidate_id: string;
    candidate_name: string;
    interviews_count: number;
    total_views?: number;
    avg_aggressiveness?: number | null;
    strengths: { title: string; evidence: string }[];
    weaknesses: { title: string; evidence: string }[];
    compromising_moments: {
      quote: string;
      severity?: string;
      video_title?: string;
      why_problematic?: string;
    }[];
    narrative_summary: string;
    generated_at?: string;
  };
  const [aiProfiles, setAiProfiles] = useState<Record<string, CandidateAIProfile | null>>({});
  const [aiProfileLoading, setAiProfileLoading] = useState(false);
  const [aiGenerating, setAiGenerating] = useState<Record<string, boolean>>({});

  // Lista derivada de candidatos presentes en los resultados (o seleccionados)
  const candidatesForAI = useMemo(() => {
    if (selectedCandidates.length > 0) return selectedCandidates;
    if (stats?.candidatesInResults) return Array.from(stats.candidatesInResults);
    return [];
  }, [selectedCandidates, stats]);

  // Carga perfiles cacheados al cambiar la lista de candidatos visibles
  useEffect(() => {
    if (candidatesForAI.length === 0) return;
    let cancelled = false;
    (async () => {
      setAiProfileLoading(true);
      try {
        const results = await Promise.all(
          candidatesForAI.map(async (cid) => {
            try {
              const res = await fetch(
                `${PALOMA_OS_URL}/api/social/interviews/candidate-analysis/${encodeURIComponent(cid)}`,
              );
              if (!res.ok) return [cid, null] as const;
              const data = await res.json();
              return [cid, (data?.profile as CandidateAIProfile) || null] as const;
            } catch {
              return [cid, null] as const;
            }
          }),
        );
        if (cancelled) return;
        setAiProfiles((prev) => {
          const next = { ...prev };
          for (const [cid, prof] of results) next[cid] = prof;
          return next;
        });
      } finally {
        if (!cancelled) setAiProfileLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [candidatesForAI]);

  const generateAIProfile = useCallback(async (cid: string) => {
    setAiGenerating((s) => ({ ...s, [cid]: true }));
    try {
      await fetch(`${PALOMA_OS_URL}/api/social/interviews/candidate-analysis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate_id: cid, candidate_label: candidates[cid] || cid }),
      });
      // Poll: esperar a que aparezca el perfil
      for (let i = 0; i < 24; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        try {
          const r = await fetch(
            `${PALOMA_OS_URL}/api/social/interviews/candidate-analysis/${encodeURIComponent(cid)}`,
          );
          const data = await r.json();
          if (data?.profile) {
            setAiProfiles((prev) => ({ ...prev, [cid]: data.profile }));
            break;
          }
        } catch { /* keep polling */ }
      }
    } catch (e) {
      console.error("[ai-profile] generate failed:", e);
    } finally {
      setAiGenerating((s) => ({ ...s, [cid]: false }));
    }
  }, [candidates]);

  // ──────────────────────────────────────────────────────────────────
  //  Mapa de Confrontación: agrega ataques cruzados entre candidatos.
  //  Construye atacante → atacado con conteo y citas top.
  // ──────────────────────────────────────────────────────────────────
  type AttackEdge = {
    attacker: string;
    target: string;          // texto literal del oponente (no necesariamente candidate_id)
    targetCandidate?: string; // si pudimos mapearlo a un candidate_id conocido
    count: number;
    samples: { quote: string; criticism: string; video_title?: string }[];
  };

  const attackMatrix = useMemo(() => {
    if (interviews.length === 0) return null;
    // Mapa de aliases reconocibles → candidate_id (extiende con CANDIDATE_LABELS)
    const labelToId: Record<string, string> = {};
    Object.entries(candidates).forEach(([id, label]) => {
      labelToId[label.toLowerCase()] = id;
      // primer apellido como heurística rápida
      const last = label.split(" ").slice(-1)[0]?.toLowerCase();
      if (last && last.length > 3) labelToId[last] = id;
    });
    const map = new Map<string, AttackEdge>();
    let totalAttacks = 0;
    for (const iv of interviews) {
      if (!iv.opponent_attacks?.length) continue;
      for (const a of iv.opponent_attacks) {
        const target = (a.opponent || "").trim();
        if (!target) continue;
        const targetId = labelToId[target.toLowerCase()]
          || labelToId[target.toLowerCase().split(" ").slice(-1)[0]];
        const key = `${iv.candidate_id}→${targetId || target.toLowerCase()}`;
        const cur = map.get(key);
        if (cur) {
          cur.count += 1;
          if (cur.samples.length < 3 && a.quote) {
            cur.samples.push({
              quote: a.quote,
              criticism: a.criticism,
              video_title: iv.video_title,
            });
          }
        } else {
          map.set(key, {
            attacker: iv.candidate_id,
            target,
            targetCandidate: targetId,
            count: 1,
            samples: a.quote
              ? [{ quote: a.quote, criticism: a.criticism, video_title: iv.video_title }]
              : [],
          });
        }
        totalAttacks += 1;
      }
    }
    const edges = Array.from(map.values()).sort((a, b) => b.count - a.count);
    // Top atacantes y top atacados
    const byAttacker: Record<string, number> = {};
    const byTarget: Record<string, number> = {};
    edges.forEach((e) => {
      byAttacker[e.attacker] = (byAttacker[e.attacker] || 0) + e.count;
      const tk = e.targetCandidate || e.target;
      byTarget[tk] = (byTarget[tk] || 0) + e.count;
    });
    const topAttacker = Object.entries(byAttacker).sort((a, b) => b[1] - a[1])[0];
    const topTarget = Object.entries(byTarget).sort((a, b) => b[1] - a[1])[0];
    return { edges, totalAttacks, topAttacker, topTarget };
  }, [interviews, candidates]);

  // Toggle candidate selection
  const toggleCandidate = (id: string) => {
    setSelectedCandidates((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const clearFilters = () => {
    setSearchInput("");
    setSortBy("recent");
    setToneFilter("");
    setSelectedCandidates([]);
  };

  // ──────────────────────────────────────────────────────────────────
  //  Analizar candidato (perfil agregado)
  //  Si hay 1 candidato seleccionado en filtros → navega directo al dashboard.
  //  Si hay 0 o varios → abre selector mini para que elija uno.
  // ──────────────────────────────────────────────────────────────────
  const goToCandidateDashboard = useCallback((candidateId: string) => {
    setShowCandidatePicker(false);
    router.push(`/redes-sociales/entrevistas/candidato/${encodeURIComponent(candidateId)}`);
  }, [router]);

  const handleAnalyzeCandidate = useCallback(() => {
    if (selectedCandidates.length === 1) {
      goToCandidateDashboard(selectedCandidates[0]);
      return;
    }
    setShowCandidatePicker(true);
  }, [selectedCandidates, goToCandidateDashboard]);

  const handleAnalyze = async () => {
    const targets = selectedCandidates.length > 0
      ? selectedCandidates
      : ["paloma_valencia", "ivan_cepeda", "abelardo_espriella", "pipe_cordoba"];

    setAnalyzing(true);
    try {
      await Promise.all(
        targets.map((cid) =>
          fetch(`${PALOMA_OS_URL}/api/social/interviews/analyze`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ candidate_id: cid }),
          })
        )
      );

      const prevCount = interviews.length;
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 10000));
        try {
          const candidateParam = selectedCandidates.length > 0
            ? selectedCandidates.join(",") : "all";
          const res = await fetch(
            `${PALOMA_OS_URL}/api/social/interviews?candidate=${candidateParam}&days=180&limit=50`
          );
          const data = await res.json();
          const newInterviews = data.interviews || [];
          if (newInterviews.length > prevCount) {
            setInterviews(newInterviews);
            setTotal(data.total || newInterviews.length);
            const posRes = await fetch(
              `${PALOMA_OS_URL}/api/social/candidate-positions?candidate=${candidateParam}`
            );
            const posData = await posRes.json();
            setPositions(posData.positions || []);
            break;
          }
        } catch { /* keep polling */ }
      }
    } catch (e) {
      console.error("Error analyzing:", e);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white">Entrevistas</h1>
          <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1">
            Análisis de entrevistas en YouTube — últimos 6 meses
            {total > 0 && <span className="ml-2 font-medium">({total} analizadas)</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters((p) => !p)}
            className={`relative flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
              showFilters || activeFilterCount > 0
                ? "bg-campaign-primary/10 border-campaign-primary text-campaign-primary"
                : "border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-[#1e3054]"
            }`}
          >
            <SlidersHorizontal size={13} />
            Filtros
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 text-[9px] font-bold rounded-full bg-campaign-primary text-white flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
          <button
            onClick={handleAnalyze}
            disabled={analyzing}
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-campaign-primary text-white disabled:opacity-40 hover:bg-campaign-dark transition-colors"
          >
            {analyzing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            {analyzing ? "Analizando..." : "Analizar Nuevas"}
          </button>
          <button
            onClick={handleAnalyzeCandidate}
            title="Genera un perfil agregado del candidato (fortalezas, debilidades, momentos comprometedores) y abre un chat para preguntas"
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl border border-campaign-primary text-campaign-primary hover:bg-campaign-primary/10 transition-colors"
          >
            <UserCheck size={14} />
            Analizar candidato
          </button>
        </div>
      </div>

      {/* Candidate Picker (modal mini) — abre cuando el usuario presiona
          "Analizar candidato" sin tener uno seleccionado en filtros, o con
          múltiples seleccionados. Le pregunta cuál analizar específicamente. */}
      {showCandidatePicker && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setShowCandidatePicker(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-campaign-text dark:text-white">
                ¿Qué candidato quieres analizar?
              </h3>
              <button
                onClick={() => setShowCandidatePicker(false)}
                className="p-1 rounded text-campaign-text-sec dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-white/5"
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 mb-4">
              Generaremos un perfil agregado a partir de todas sus entrevistas analizadas.
            </p>
            <div className="grid grid-cols-1 gap-1.5 max-h-72 overflow-y-auto">
              {Object.entries(candidates).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => goToCandidateDashboard(id)}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg text-left text-xs text-campaign-text dark:text-white border border-gray-200 dark:border-[#1e3054] hover:bg-gray-50 dark:hover:bg-[#1e3054] transition-colors"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: CANDIDATE_COLORS[id] || "#3182CE" }}
                  />
                  <span className="font-medium">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Backfill progress banner */}
      {(() => {
        const total = backfill?.raw?.raw_with_transcript ?? 0;
        const done = backfill?.raw?.raw_analyzed ?? 0;
        const pending = backfill?.raw?.raw_pending ?? 0;
        if (total === 0) return null;
        if (!backfill?.running && pending === 0) return null;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return (
          <div className="rounded-xl border border-campaign-primary/30 bg-campaign-primary/5 dark:bg-campaign-primary/10 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-campaign-text dark:text-white font-medium">
                {backfill?.running && <Loader2 size={14} className="animate-spin text-campaign-primary" />}
                <span>
                  {backfill?.running
                    ? `Procesando entrevistas: ${done}/${total} analizadas`
                    : `Backfill pausado: ${done}/${total} analizadas (${pending} pendientes)`}
                </span>
              </div>
              <div className="flex items-center gap-3 text-campaign-text-sec dark:text-slate-400">
                {backfill?.last_candidate && backfill?.running && (
                  <span>en curso: <span className="font-mono">{backfill.last_candidate}</span></span>
                )}
                {typeof backfill?.errors === "number" && backfill.errors > 0 && (
                  <span className="text-red-500">{backfill.errors} err</span>
                )}
                <span className="font-bold">{pct}%</span>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-campaign-primary/10 overflow-hidden">
              <div
                className="h-full bg-campaign-primary transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* Candidate Selector (multi-select) */}
      <div className="flex flex-wrap gap-2">
        {Object.entries(candidates).map(([id, label]) => {
          const isSelected = selectedCandidates.includes(id);
          return (
            <button
              key={id}
              onClick={() => toggleCandidate(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                isSelected
                  ? "border-transparent text-white"
                  : "border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-[#1e3054]"
              }`}
              style={isSelected ? { backgroundColor: CANDIDATE_COLORS[id] || "#3182CE" } : undefined}
            >
              {label}
            </button>
          );
        })}
        {(selectedCandidates.length > 0 || activeFilterCount > 0) && (
          <button
            onClick={clearFilters}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:bg-red-50 dark:hover:bg-red-500/10 hover:text-red-500 transition-colors"
          >
            <X size={12} className="inline mr-1" />
            Limpiar todo
          </button>
        )}
      </div>

      {/* Filters Panel */}
      {showFilters && (
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Search */}
            <div>
              <label className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-500 mb-1.5 block">
                Buscar
              </label>
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec dark:text-slate-500" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Título, canal..."
                  className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-campaign-text dark:text-white placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-campaign-primary"
                />
                {searchInput && (
                  <button
                    onClick={() => setSearchInput("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Sort */}
            <div>
              <label className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-500 mb-1.5 block">
                Ordenar por
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-campaign-text dark:text-white focus:outline-none focus:ring-1 focus:ring-campaign-primary"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {/* Tone filter (static options, not derived from results) */}
            <div>
              <label className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-500 mb-1.5 block">
                Tono
              </label>
              <select
                value={toneFilter}
                onChange={(e) => setToneFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-campaign-text dark:text-white focus:outline-none focus:ring-1 focus:ring-campaign-primary"
              >
                <option value="">Todos los tonos</option>
                {TONE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Dynamic Stats Summary */}
          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              <StatCard label="Entrevistas" value={interviews.length} />
              <StatCard label="Vistas totales" value={fmt(stats.totalViews)} />
              <StatCard label="Posturas" value={stats.totalPositions} accent="blue" />
              <StatCard label="Promesas" value={stats.totalPromises} accent="green" />
              <StatCard label="Contradicciones" value={stats.totalContradictions} accent="red" />
              <StatCard label="Agresividad" value={`${stats.avgAggr}/10`} accent="orange" />
            </div>
          )}

          {/* Tone Distribution + Top Topics (side by side) */}
          {stats && (Object.keys(stats.toneCount).length > 0 || stats.topTopics.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Tone Distribution */}
              {Object.keys(stats.toneCount).length > 0 && (
                <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
                  <h3 className="text-xs font-bold text-campaign-text dark:text-white mb-3 flex items-center gap-1.5">
                    <BarChart3 size={13} /> Distribución de Tono
                  </h3>
                  <div className="space-y-2">
                    {Object.entries(stats.toneCount)
                      .sort((a, b) => b[1] - a[1])
                      .map(([tone, count]) => {
                        const pct = Math.round((count / interviews.length) * 100);
                        const info = TONE_MAP[tone];
                        return (
                          <button
                            key={tone}
                            onClick={() => setToneFilter((prev) => prev === tone ? "" : tone)}
                            className={`w-full flex items-center gap-3 px-2 py-1.5 rounded-lg transition-colors text-left ${
                              toneFilter === tone
                                ? "bg-campaign-primary/10 ring-1 ring-campaign-primary"
                                : "hover:bg-gray-50 dark:hover:bg-[#1a2844]"
                            }`}
                          >
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${info?.color || "bg-gray-500/10 text-gray-500"}`}>
                              {info?.label || tone}
                            </span>
                            <div className="flex-1 h-2 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-campaign-primary/60"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-400 tabular-nums w-12 text-right">
                              {count} ({pct}%)
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Top Topics */}
              {stats.topTopics.length > 0 && (
                <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
                  <h3 className="text-xs font-bold text-campaign-text dark:text-white mb-3 flex items-center gap-1.5">
                    <Target size={13} /> Temas Más Frecuentes
                  </h3>
                  <div className="space-y-2">
                    {stats.topTopics.map(([topic, count]) => {
                      const maxCount = stats.topTopics[0][1];
                      const pct = Math.round((count / maxCount) * 100);
                      return (
                        <button
                          key={topic}
                          onClick={() => {
                            setSearchInput(topic);
                            setShowFilters(true);
                          }}
                          className="w-full flex items-center gap-3 px-2 py-1.5 rounded-lg hover:bg-gray-50 dark:hover:bg-[#1a2844] transition-colors text-left"
                        >
                          <span className="text-xs font-medium text-campaign-text dark:text-white capitalize shrink-0 w-28 truncate">
                            {topic}
                          </span>
                          <div className="flex-1 h-2 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-blue-500/60"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-400 tabular-nums w-8 text-right">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ───────── Card: Perfilamiento IA por Candidato ───────── */}
          {candidatesForAI.length > 0 && (
            <div className="rounded-2xl border border-campaign-primary/30 dark:border-[#1e3054] bg-gradient-to-br from-campaign-primary/[0.04] via-white to-campaign-yellow/[0.04] dark:from-[#0f1729] dark:via-[#162036] dark:to-[#0f1729] p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-campaign-primary to-campaign-dark flex items-center justify-center shadow-md">
                    <Brain size={18} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-campaign-text dark:text-white flex items-center gap-1.5">
                      Perfilamiento IA por Candidato
                      <Sparkles size={12} className="text-campaign-yellow" />
                    </h3>
                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-400 mt-0.5">
                      Perfil agregado generado a partir de todas las entrevistas analizadas
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-campaign-primary bg-campaign-primary/10 px-2 py-1 rounded-md">
                  {candidatesForAI.length} {candidatesForAI.length === 1 ? "candidato" : "candidatos"}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {candidatesForAI.map((cid) => {
                  const prof = aiProfiles[cid];
                  const label = candidates[cid] || cid;
                  const color = CANDIDATE_COLORS[cid] || "#3182CE";
                  const generating = !!aiGenerating[cid];
                  const compromise = prof?.compromising_moments?.[0];

                  return (
                    <div
                      key={cid}
                      className="rounded-xl border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] p-4 hover:shadow-md transition-shadow"
                    >
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <p className="text-sm font-bold text-campaign-text dark:text-white truncate">
                            {label}
                          </p>
                          {prof && (
                            <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded">
                              Perfilado
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => goToCandidateDashboard(cid)}
                          className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-campaign-primary hover:underline flex items-center gap-1"
                        >
                          Abrir <ArrowRight size={11} />
                        </button>
                      </div>

                      {!prof && !aiProfileLoading && !generating && (
                        <div className="py-3 text-center">
                          <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mb-2">
                            Aún no se ha generado el perfil agregado de este candidato.
                          </p>
                          <button
                            onClick={() => generateAIProfile(cid)}
                            className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-campaign-primary text-white hover:bg-campaign-dark transition-colors inline-flex items-center gap-1.5"
                          >
                            <Sparkles size={12} /> Generar perfil con IA
                          </button>
                        </div>
                      )}

                      {(aiProfileLoading || generating) && !prof && (
                        <div className="flex items-center gap-2 py-3 text-[11px] text-campaign-text-sec dark:text-slate-400">
                          <Loader2 size={12} className="animate-spin text-campaign-primary" />
                          {generating ? "Analizando entrevistas con IA…" : "Cargando perfil…"}
                        </div>
                      )}

                      {prof && (
                        <>
                          {/* Métricas mini */}
                          <div className="flex flex-wrap items-center gap-1.5 mb-3">
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                              {prof.interviews_count} entrevistas
                            </span>
                            {typeof prof.avg_aggressiveness === "number" && prof.avg_aggressiveness > 0 && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-500/10 text-orange-600 dark:text-orange-400">
                                Agr {prof.avg_aggressiveness}/10
                              </span>
                            )}
                            {typeof prof.total_views === "number" && prof.total_views > 0 && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-500/10 text-gray-600 dark:text-gray-400">
                                {fmt(prof.total_views)} vistas
                              </span>
                            )}
                          </div>

                          {/* Resumen narrativo */}
                          {prof.narrative_summary && (
                            <p className="text-[12px] text-campaign-text dark:text-slate-300 leading-relaxed line-clamp-3 mb-3 italic">
                              {prof.narrative_summary}
                            </p>
                          )}

                          {/* Strengths */}
                          {prof.strengths?.length > 0 && (
                            <div className="mb-2">
                              <p className="text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1 flex items-center gap-1">
                                <TrendingUp size={10} /> Fortalezas
                              </p>
                              <ul className="space-y-0.5">
                                {prof.strengths.slice(0, 2).map((s, i) => (
                                  <li key={i} className="text-[11px] text-campaign-text dark:text-slate-300 flex items-start gap-1.5">
                                    <span className="text-emerald-500 mt-0.5">+</span>
                                    <span className="line-clamp-1">{s.title}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Weaknesses */}
                          {prof.weaknesses?.length > 0 && (
                            <div className="mb-2">
                              <p className="text-[9px] font-black uppercase tracking-wider text-red-700 dark:text-red-400 mb-1 flex items-center gap-1">
                                <ShieldAlert size={10} /> Debilidades
                              </p>
                              <ul className="space-y-0.5">
                                {prof.weaknesses.slice(0, 2).map((w, i) => (
                                  <li key={i} className="text-[11px] text-campaign-text dark:text-slate-300 flex items-start gap-1.5">
                                    <span className="text-red-500 mt-0.5">−</span>
                                    <span className="line-clamp-1">{w.title}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Top compromising moment */}
                          {compromise?.quote && (
                            <div className="mt-3 pt-3 border-t border-gray-100 dark:border-[#1e3054]">
                              <p className="text-[9px] font-black uppercase tracking-wider text-orange-700 dark:text-orange-400 mb-1 flex items-center gap-1">
                                <Quote size={10} /> Momento comprometedor top
                                {compromise.severity && (
                                  <span className="ml-1 px-1 py-px text-[8px] rounded bg-orange-500/15 text-orange-700 dark:text-orange-300">
                                    {compromise.severity}
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] italic text-campaign-text-sec dark:text-slate-400 line-clamp-2">
                                &ldquo;{compromise.quote}&rdquo;
                              </p>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ───────── Card: Frente de Batalla ───────── */}
          {attackMatrix && attackMatrix.edges.length > 0 && (
            <div className="rounded-2xl border border-purple-300/40 dark:border-purple-500/20 bg-gradient-to-br from-purple-50 via-white to-rose-50 dark:from-[#1a1425] dark:via-[#162036] dark:to-[#1a1425] p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-rose-600 flex items-center justify-center shadow-md">
                    <Swords size={18} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-campaign-text dark:text-white">
                      Frente de Batalla
                    </h3>
                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-400 mt-0.5">
                      Red de ataques cruzados detectados en las entrevistas analizadas
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-purple-700 dark:text-purple-300 bg-purple-500/10 px-2 py-1 rounded-md">
                    {attackMatrix.totalAttacks} ataques · {attackMatrix.edges.length} pares
                  </span>
                </div>
              </div>

              {/* Headlines: top attacker / top target */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                {attackMatrix.topAttacker && (
                  <div className="rounded-xl bg-white/70 dark:bg-[#0f1729]/70 border border-purple-200/60 dark:border-purple-500/15 p-3 flex items-center gap-3">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: CANDIDATE_COLORS[attackMatrix.topAttacker[0]] || "#7c3aed" }}
                    />
                    <div className="min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-widest text-purple-700 dark:text-purple-300">
                        Mayor atacante
                      </p>
                      <p className="text-sm font-bold text-campaign-text dark:text-white truncate">
                        {candidates[attackMatrix.topAttacker[0]] || attackMatrix.topAttacker[0]}
                      </p>
                      <p className="text-[10px] text-campaign-text-sec dark:text-slate-400">
                        {attackMatrix.topAttacker[1]} ataques emitidos
                      </p>
                    </div>
                  </div>
                )}
                {attackMatrix.topTarget && (
                  <div className="rounded-xl bg-white/70 dark:bg-[#0f1729]/70 border border-rose-200/60 dark:border-rose-500/15 p-3 flex items-center gap-3">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: CANDIDATE_COLORS[attackMatrix.topTarget[0]] || "#e11d48" }}
                    />
                    <div className="min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-widest text-rose-700 dark:text-rose-300">
                        Más atacado
                      </p>
                      <p className="text-sm font-bold text-campaign-text dark:text-white truncate capitalize">
                        {candidates[attackMatrix.topTarget[0]] || attackMatrix.topTarget[0]}
                      </p>
                      <p className="text-[10px] text-campaign-text-sec dark:text-slate-400">
                        {attackMatrix.topTarget[1]} ataques recibidos
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Top edges */}
              <div className="space-y-1.5">
                {attackMatrix.edges.slice(0, 6).map((e, i) => {
                  const attackerLabel = candidates[e.attacker] || e.attacker;
                  const targetLabel = e.targetCandidate
                    ? (candidates[e.targetCandidate] || e.targetCandidate)
                    : e.target;
                  const attackerColor = CANDIDATE_COLORS[e.attacker] || "#7c3aed";
                  const targetColor = e.targetCandidate
                    ? (CANDIDATE_COLORS[e.targetCandidate] || "#e11d48")
                    : "#94a3b8";
                  const maxCount = attackMatrix.edges[0].count;
                  const pct = Math.round((e.count / maxCount) * 100);
                  return (
                    <div
                      key={i}
                      className="group rounded-lg bg-white/70 dark:bg-[#0f1729]/60 border border-gray-200/70 dark:border-[#1e3054] p-2.5 hover:border-purple-300 dark:hover:border-purple-500/30 transition-colors"
                    >
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white truncate max-w-[40%]"
                          style={{ backgroundColor: attackerColor }}
                        >
                          {String(attackerLabel).split(" ")[0]}
                        </span>
                        <ArrowRight size={12} className="text-purple-500 shrink-0" />
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white truncate max-w-[40%] capitalize"
                          style={{ backgroundColor: targetColor }}
                        >
                          {String(targetLabel).split(" ")[0]}
                        </span>
                        <div className="flex-1 h-1.5 bg-gray-200 dark:bg-[#1e3054] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-purple-500 to-rose-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-bold tabular-nums text-campaign-text dark:text-white w-6 text-right">
                          {e.count}
                        </span>
                      </div>
                      {e.samples[0]?.quote && (
                        <p className="hidden group-hover:block mt-2 text-[11px] italic text-campaign-text-sec dark:text-slate-400 line-clamp-2 pl-1 border-l-2 border-purple-300 dark:border-purple-500/40">
                          &ldquo;{e.samples[0].quote}&rdquo;
                        </p>
                      )}
                    </div>
                  );
                })}
                {attackMatrix.edges.length > 6 && (
                  <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 text-center pt-1">
                    + {attackMatrix.edges.length - 6} pares adicionales
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Section: Interviews List */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-campaign-text dark:text-white">
              Entrevistas Analizadas ({interviews.length})
            </h2>
            {interviews.length === 0 ? (
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
                <Mic className="mx-auto mb-3 text-campaign-text-sec dark:text-slate-500" size={32} />
                <p className="text-sm text-campaign-text-sec dark:text-slate-500">
                  {activeFilterCount > 0 || selectedCandidates.length > 0
                    ? "Sin resultados para los filtros seleccionados"
                    : 'Haz clic en "Analizar Nuevas" para escanear entrevistas de YouTube'}
                </p>
              </div>
            ) : (
              interviews.map((iv) => {
                const isExpanded = expandedInterview === iv.video_id;
                const candidateLabel = candidates[iv.candidate_id] || iv.candidate_id;
                const toneInfo = TONE_MAP[iv.tone];
                return (
                  <div
                    key={iv.video_id}
                    className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden"
                  >
                    <button
                      onClick={() => setExpandedInterview(isExpanded ? null : iv.video_id)}
                      className="w-full p-4 text-left"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white shrink-0"
                              style={{ backgroundColor: CANDIDATE_COLORS[iv.candidate_id] || "#3182CE" }}
                            >
                              {candidateLabel.split(" ")[0]}
                            </span>
                            {toneInfo && (
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${toneInfo.color}`}>
                                {toneInfo.label}
                              </span>
                            )}
                            {iv.summary?.aggressiveness != null && iv.summary.aggressiveness >= 7 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-500">
                                Aggr {iv.summary.aggressiveness}/10
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-campaign-text dark:text-white line-clamp-2">
                            {iv.video_title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-campaign-text-sec dark:text-slate-500">
                            <span>{iv.channel}</span>
                            <span>{iv.published_at?.slice(0, 10)}</span>
                            <span className="flex items-center gap-1">
                              <Eye size={11} /> {fmt(iv.views)}
                            </span>
                            {iv.likes != null && iv.likes > 0 && (
                              <span className="flex items-center gap-1">
                                <ThumbsUp size={11} /> {fmt(iv.likes)}
                              </span>
                            )}
                            <span className="flex items-center gap-1">
                              <Clock size={11} /> {fmtDuration(iv.duration, iv.duration_seconds)}
                            </span>
                            {iv.chunks_analyzed != null && iv.chunks_analyzed > 1 && (
                              <span className="text-[10px] text-campaign-primary font-medium">
                                {iv.chunks_analyzed} fragmentos
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-2">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-500">
                              {iv.positions?.length || 0} posturas
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-500/10 text-green-500">
                              {iv.promises?.length || 0} promesas
                            </span>
                            {(iv.opponent_attacks?.length || 0) > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-500">
                                {iv.opponent_attacks.length} ataques
                              </span>
                            )}
                            {(iv.contradictions?.length || 0) > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-500">
                                {iv.contradictions.length} contradicciones
                              </span>
                            )}
                          </div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp size={16} className="text-campaign-text-sec shrink-0 mt-1" />
                        ) : (
                          <ChevronDown size={16} className="text-campaign-text-sec shrink-0 mt-1" />
                        )}
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="px-4 pb-4 space-y-4 border-t border-gray-100 dark:border-[#1e3054] pt-4">
                        {/* Key Points */}
                        {iv.summary?.key_points?.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-campaign-text dark:text-slate-300 mb-2">Puntos Clave</h4>
                            <ul className="space-y-1">
                              {iv.summary.key_points.map((kp, i) => (
                                <li key={i} className="text-xs text-campaign-text-sec dark:text-slate-400 flex items-start gap-2">
                                  <span className="text-campaign-primary mt-0.5">•</span> {kp}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Positions */}
                        {iv.positions?.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-campaign-text dark:text-slate-300 mb-2">Posturas</h4>
                            <div className="space-y-2">
                              {iv.positions.map((p, i) => (
                                <div key={i} className="p-3 rounded-lg bg-gray-50 dark:bg-[#0f1729]">
                                  <span className="text-xs font-semibold text-campaign-primary">{p.topic}</span>
                                  <p className="text-xs text-campaign-text dark:text-slate-300 mt-0.5">{p.stance}</p>
                                  {p.quote && (
                                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-1 italic">
                                      &ldquo;{p.quote}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Promises */}
                        {iv.promises?.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-campaign-text dark:text-slate-300 mb-2">Promesas</h4>
                            <div className="space-y-2">
                              {iv.promises.map((p, i) => (
                                <div key={i} className="p-3 rounded-lg bg-gray-50 dark:bg-[#0f1729]">
                                  <p className="text-xs text-campaign-text dark:text-slate-300">{p.promise}</p>
                                  {p.quote && (
                                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-1 italic">
                                      &ldquo;{p.quote}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Opponent Attacks */}
                        {iv.opponent_attacks?.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-purple-500 mb-2">Ataques a Oponentes</h4>
                            <div className="space-y-2">
                              {iv.opponent_attacks.map((a, i) => (
                                <div key={i} className="p-3 rounded-lg bg-purple-50 dark:bg-purple-500/5 border border-purple-100 dark:border-purple-500/20">
                                  <span className="text-xs font-semibold text-purple-600 dark:text-purple-400">vs. {a.opponent}</span>
                                  <p className="text-xs text-campaign-text dark:text-slate-300 mt-0.5">{a.criticism}</p>
                                  {a.quote && (
                                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-1 italic">
                                      &ldquo;{a.quote}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Contradictions */}
                        {iv.contradictions?.length > 0 && (
                          <div>
                            <h4 className="text-xs font-bold text-red-500 flex items-center gap-1 mb-2">
                              <AlertTriangle size={12} /> Contradicciones
                            </h4>
                            <div className="space-y-2">
                              {iv.contradictions.map((c, i) => (
                                <div key={i} className="p-3 rounded-lg bg-red-50 dark:bg-red-500/5 border border-red-100 dark:border-red-500/20">
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="text-xs font-semibold text-campaign-text dark:text-white">{c.topic}</span>
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${contradictionBadge(c.level)}`}>{c.level}</span>
                                  </div>
                                  <p className="text-xs text-campaign-text-sec dark:text-slate-400"><strong>Antes:</strong> {c.previous_stance}</p>
                                  <p className="text-xs text-campaign-text-sec dark:text-slate-400"><strong>Ahora:</strong> {c.current_stance}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {iv.video_url && (
                          <a href={iv.video_url} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-campaign-primary hover:underline">
                            <Play size={12} /> Ver en YouTube
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Section: Candidate Positions (filtered to match current results) */}
          {filteredPositions.length > 0 && (
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
              <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">
                Posturas de Candidatos ({filteredPositions.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-campaign-text-sec dark:text-slate-500 border-b border-gray-100 dark:border-[#1e3054]">
                      {selectedCandidates.length !== 1 && (
                        <th className="px-4 py-3 font-medium">Candidato</th>
                      )}
                      <th className="px-4 py-3 font-medium">Tema</th>
                      <th className="px-4 py-3 font-medium">Postura Actual</th>
                      <th className="px-4 py-3 font-medium">Historial</th>
                      <th className="px-4 py-3 font-medium">Actualizado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPositions.map((p, idx) => (
                      <tr
                        key={`${p.candidate_id}-${p.topic}-${idx}`}
                        className="border-b border-gray-50 dark:border-[#1e3054]/50 hover:bg-gray-50 dark:hover:bg-[#1a2844] transition-colors"
                      >
                        {selectedCandidates.length !== 1 && (
                          <td className="px-4 py-3">
                            <span
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full text-white"
                              style={{ backgroundColor: CANDIDATE_COLORS[p.candidate_id] || "#3182CE" }}
                            >
                              {(candidates[p.candidate_id] || p.candidate_id).split(" ")[0]}
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3 font-medium text-campaign-text dark:text-white capitalize">{p.topic}</td>
                        <td className="px-4 py-3 text-campaign-text-sec dark:text-slate-300 max-w-[300px]">
                          <span className="line-clamp-2">{p.current_stance}</span>
                        </td>
                        <td className="px-4 py-3 text-campaign-text-sec dark:text-slate-400">{p.history?.length || 0} registros</td>
                        <td className="px-4 py-3 text-xs text-campaign-text-sec dark:text-slate-500">{p.updated_at?.slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---- Stat Card Component ----
function StatCard({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  const colorMap: Record<string, string> = {
    blue: "text-blue-500",
    green: "text-green-500",
    red: "text-red-500",
    orange: "text-orange-500",
    purple: "text-purple-500",
  };
  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
      <p className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-500">{label}</p>
      <p className={`text-lg font-black mt-1 ${accent ? colorMap[accent] || "text-campaign-text dark:text-white" : "text-campaign-text dark:text-white"}`}>
        {value}
      </p>
    </div>
  );
}
