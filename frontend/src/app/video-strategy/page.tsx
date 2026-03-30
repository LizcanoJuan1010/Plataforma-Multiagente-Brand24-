"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Video,
  ChevronDown,
  ChevronUp,
  Film,
  Clock,
  Music,
  ListOrdered,
  Check,
  X,
  Sparkles,
  Download,
  Loader2,
  Play,
  Plus,
  History,
  BarChart3,
  Trash2,
  RefreshCw,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface VideoBrief {
  id: string;
  platform: string;
  topic: string;
  format: string;
  duration: string;
  hook: string;
  script?: string;
  shot_list?: string[];
  music_suggestions?: string[];
  status?: string;
  created_at?: string;
}

interface WeeklyPlan {
  week: string;
  theme: string;
  goals: string[];
  briefs_count: number;
  summary?: string;
}

interface GenerationTask {
  id: string;
  brief_id: string;
  status: string;
  video_filename?: string;
  video_path?: string;
  aspect_ratio?: string;
  error_message?: string;
  created_at: string;
  completed_at?: string;
  brief_topic?: string;
  brief_platform?: string;
  brief_duration?: string;
}

interface VideoStats {
  total_briefs: number;
  drafts: number;
  approved: number;
  rejected: number;
  total_generations: number;
  completed_videos: number;
  processing: number;
  errors: number;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const PLATFORM_COLORS: Record<string, string> = {
  tiktok: "bg-black text-white border border-white/20",
  youtube: "bg-red-600 text-white",
  instagram: "bg-gradient-to-r from-purple-600 to-pink-500 text-white",
  reels: "bg-gradient-to-r from-purple-600 to-pink-500 text-white",
  shorts: "bg-red-600 text-white",
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: "Borrador", cls: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
  approved: { label: "Aprobado", cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  rejected: { label: "Rechazado", cls: "bg-red-500/10 text-red-400 border-red-500/20" },
  generating: { label: "Generando...", cls: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20 animate-pulse" },
  completed: { label: "Video Listo", cls: "bg-cyan-500/10 text-cyan-300 border-cyan-400/30" },
};

const GEN_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "En cola", cls: "text-yellow-400" },
  processing: { label: "Generando", cls: "text-cyan-400 animate-pulse" },
  completed: { label: "Completado", cls: "text-emerald-400" },
  error: { label: "Error", cls: "text-red-400" },
};

const PLATFORMS = [
  { value: "tiktok", label: "TikTok" },
  { value: "instagram", label: "Instagram Reels" },
  { value: "youtube", label: "YouTube" },
  { value: "shorts", label: "YouTube Shorts" },
  { value: "facebook", label: "Facebook" },
];

const FORMATS = [
  { value: "short", label: "Short (15-60s)" },
  { value: "reel", label: "Reel (30-90s)" },
  { value: "long", label: "Largo (5-15min)" },
  { value: "live", label: "En vivo" },
];

function timeAgo(dateStr: string | undefined): string {
  if (!dateStr) return "";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "ahora";
  if (mins < 60) return `hace ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `hace ${days}d`;
}

type Tab = "briefs" | "crear" | "historial";

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function VideoStrategyPage() {
  const [activeTab, setActiveTab] = useState<Tab>("briefs");
  const [briefs, setBriefs] = useState<VideoBrief[]>([]);
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlan | null>(null);
  const [stats, setStats] = useState<VideoStats | null>(null);
  const [generations, setGenerations] = useState<GenerationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<Record<string, string>>({});
  const [generationTasks, setGenerationTasks] = useState<Record<string, GenerationTask>>({});
  const [generationProgress, setGenerationProgress] = useState<Record<string, string>>({});
  const [filterPlatform, setFilterPlatform] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("");

  // Create form state
  const [formData, setFormData] = useState({
    platform: "tiktok",
    topic: "",
    format: "short",
    duration: "30s",
    hook: "",
    script: "",
    shot_list: "",
    music_suggestions: "",
  });
  const [creating, setCreating] = useState(false);

  const sseRef = useRef<EventSource | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [briefsRes, planRes, statsRes, genRes] = await Promise.all([
        fetch("/api/video/briefs?limit=100"),
        fetch("/api/video/weekly-plan"),
        fetch("/api/video/stats"),
        fetch("/api/video/generations?limit=50"),
      ]);
      if (briefsRes.ok) {
        const data = await briefsRes.json();
        const briefsList: VideoBrief[] = data.briefs ?? data ?? [];
        setBriefs(briefsList);
        const tasksMap: Record<string, GenerationTask> = {};
        await Promise.all(
          briefsList.map(async (b) => {
            try {
              const res = await fetch(`/api/video/briefs/${b.id}/generations`);
              if (res.ok) {
                const tasks: GenerationTask[] = await res.json();
                if (tasks.length > 0) tasksMap[b.id] = tasks[0];
              }
            } catch { /* ignore */ }
          })
        );
        setGenerationTasks(tasksMap);
      }
      if (planRes.ok) {
        const data = await planRes.json();
        setWeeklyPlan(data.plan ?? data ?? null);
      }
      if (statsRes.ok) setStats(await statsRes.json());
      if (genRes.ok) setGenerations(await genRes.json());
    } catch {
      setError("No se pudo conectar con el servidor");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // SSE
  useEffect(() => {
    const sse = new EventSource("/api/video/generation/stream");
    sseRef.current = sse;
    const handleEvent = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        const briefId = data.brief_id;
        if (!briefId) return;
        if (data.type === "progress" || data.stage) {
          setGenerationProgress((prev) => ({ ...prev, [briefId]: data.message || "Procesando..." }));
        }
        if (data.type === "completed") {
          setGenerationTasks((prev) => ({
            ...prev,
            [briefId]: { ...prev[briefId], status: "completed", video_filename: data.video_filename, id: data.task_id, brief_id: briefId, created_at: "" },
          }));
          setGenerationProgress((prev) => { const n = { ...prev }; delete n[briefId]; return n; });
          fetchData(); // refresh stats & history
        }
        if (data.type === "error") {
          setGenerationTasks((prev) => ({
            ...prev,
            [briefId]: { ...prev[briefId], status: "error", error_message: data.message, id: data.task_id, brief_id: briefId, created_at: "" },
          }));
          setGenerationProgress((prev) => { const n = { ...prev }; delete n[briefId]; return n; });
        }
      } catch { /* ignore */ }
    };
    sse.addEventListener("progress", handleEvent);
    sse.addEventListener("completed", handleEvent);
    sse.addEventListener("error", handleEvent);
    sse.addEventListener("message", handleEvent);
    return () => { sse.close(); };
  }, [fetchData]);

  const toggleCard = (id: string) => setExpandedCards((p) => ({ ...p, [id]: !p[id] }));

  const handleApprove = async (briefId: string) => {
    setActionLoading((p) => ({ ...p, [briefId]: "approving" }));
    try {
      const res = await fetch(`/api/video/briefs/${briefId}/approve`, { method: "POST" });
      if (res.ok) {
        setBriefs((p) => p.map((b) => b.id === briefId ? { ...b, status: "approved" } : b));
        fetchData();
      }
    } catch { /* ignore */ }
    finally { setActionLoading((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleReject = async (briefId: string) => {
    setActionLoading((p) => ({ ...p, [briefId]: "rejecting" }));
    try {
      const res = await fetch(`/api/video/briefs/${briefId}/reject`, { method: "POST" });
      if (res.ok) {
        setBriefs((p) => p.map((b) => b.id === briefId ? { ...b, status: "rejected" } : b));
        fetchData();
      }
    } catch { /* ignore */ }
    finally { setActionLoading((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleDelete = async (briefId: string) => {
    setActionLoading((p) => ({ ...p, [briefId]: "deleting" }));
    try {
      const res = await fetch(`/api/video/briefs/${briefId}`, { method: "DELETE" });
      if (res.ok) {
        setBriefs((p) => p.filter((b) => b.id !== briefId));
        fetchData();
      }
    } catch { /* ignore */ }
    finally { setActionLoading((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleGenerateVideo = async (briefId: string) => {
    setGenerationTasks((p) => ({ ...p, [briefId]: { id: "", brief_id: briefId, status: "pending", created_at: new Date().toISOString() } }));
    setGenerationProgress((p) => ({ ...p, [briefId]: "Iniciando generacion..." }));
    try {
      const res = await fetch("/api/video/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief_id: briefId }),
      });
      if (res.ok) {
        const data = await res.json();
        setGenerationTasks((p) => ({ ...p, [briefId]: { ...p[briefId], id: data.task_id, status: "processing" } }));
      } else {
        const err = await res.json().catch(() => ({ detail: "Error desconocido" }));
        setGenerationTasks((p) => ({ ...p, [briefId]: { ...p[briefId], status: "error", error_message: err.detail } }));
        setGenerationProgress((p) => { const n = { ...p }; delete n[briefId]; return n; });
      }
    } catch {
      setGenerationTasks((p) => ({ ...p, [briefId]: { ...p[briefId], status: "error", error_message: "Error de conexion" } }));
      setGenerationProgress((p) => { const n = { ...p }; delete n[briefId]; return n; });
    }
  };

  const handleCreateBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.topic.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/video/briefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        const newBrief = await res.json();
        setBriefs((p) => [newBrief, ...p]);
        setFormData({ platform: "tiktok", topic: "", format: "short", duration: "30s", hook: "", script: "", shot_list: "", music_suggestions: "" });
        setActiveTab("briefs");
        fetchData();
      }
    } catch { /* ignore */ }
    finally { setCreating(false); }
  };

  const getEffectiveStatus = (brief: VideoBrief): string => {
    const task = generationTasks[brief.id];
    if (task) {
      if (task.status === "processing" || task.status === "pending") return "generating";
      if (task.status === "completed") return "completed";
    }
    return brief.status || "draft";
  };

  // Filtered briefs
  const filteredBriefs = briefs.filter((b) => {
    if (filterPlatform && b.platform?.toLowerCase() !== filterPlatform) return false;
    if (filterStatus) {
      const eff = getEffectiveStatus(b);
      if (filterStatus !== eff) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <div className="w-full min-h-[60vh] bg-[#080E1A] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-slate-400">Cargando estrategia de video...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[60vh] bg-[#080E1A] rounded-xl p-4 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <Video size={20} className="text-red-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Estrategia de Video</h1>
            <p className="text-xs text-slate-400">Briefs, guiones, aprobacion y generacion con Veo3</p>
          </div>
        </div>
        <button
          onClick={() => { setLoading(true); fetchData(); }}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs hover:bg-white/10 transition-colors self-start"
        >
          <RefreshCw size={12} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Stats bar */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Briefs", value: stats.total_briefs, color: "text-white" },
            { label: "Aprobados", value: stats.approved, color: "text-emerald-400" },
            { label: "Videos Generados", value: stats.completed_videos, color: "text-cyan-400" },
            { label: "En Proceso", value: stats.processing, color: "text-yellow-400" },
          ].map((s) => (
            <div key={s.label} className="bg-[#0c1425] border border-[#1e3054] rounded-lg p-3 text-center">
              <p className={`text-lg font-bold ${s.color}`}>{s.value}</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 flex items-center space-x-3">
          <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
          <p className="text-sm text-red-300 flex-1">{error}</p>
          <button onClick={() => { setError(null); setLoading(true); fetchData(); }} className="text-xs text-red-400 underline">Reintentar</button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex space-x-1 bg-[#0c1425] rounded-lg p-1 border border-[#1e3054]">
        {([
          { key: "briefs" as Tab, label: "Briefs & Guiones", icon: Film },
          { key: "crear" as Tab, label: "Crear Brief", icon: Plus },
          { key: "historial" as Tab, label: "Historial Videos", icon: History },
        ]).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex items-center space-x-2 px-4 py-2 rounded-md text-xs font-semibold transition-all flex-1 justify-center ${
              activeTab === key
                ? "bg-white/10 text-white border border-white/10"
                : "text-slate-500 hover:text-slate-300"
            }`}
          >
            <Icon size={14} />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* ========== TAB: BRIEFS ========== */}
      {activeTab === "briefs" && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap gap-2">
            <select
              value={filterPlatform}
              onChange={(e) => setFilterPlatform(e.target.value)}
              className="bg-[#0c1425] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-cyan-500/50"
            >
              <option value="">Todas las plataformas</option>
              {PLATFORMS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-[#0c1425] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-cyan-500/50"
            >
              <option value="">Todos los estados</option>
              <option value="draft">Borrador</option>
              <option value="approved">Aprobado</option>
              <option value="rejected">Rechazado</option>
              <option value="generating">Generando</option>
              <option value="completed">Video Listo</option>
            </select>
            <span className="text-[10px] text-slate-500 self-center ml-auto">
              {filteredBriefs.length} brief{filteredBriefs.length !== 1 ? "s" : ""}
            </span>
          </div>

          {/* Weekly Plan */}
          {weeklyPlan && (
            <div className="bg-gradient-to-r from-[#0c1425] to-[#111c35] border border-[#1e3054] rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-white uppercase tracking-wide">Plan Semanal</h2>
                {weeklyPlan.week && (
                  <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/20">
                    {weeklyPlan.week}
                  </span>
                )}
              </div>
              {weeklyPlan.theme && <p className="text-xs text-slate-300"><span className="text-slate-500">Tema:</span> {weeklyPlan.theme}</p>}
              {weeklyPlan.summary && <p className="text-[11px] text-slate-400 leading-relaxed">{weeklyPlan.summary}</p>}
              {weeklyPlan.goals?.length > 0 && (
                <ul className="space-y-0.5">
                  {weeklyPlan.goals.map((g, i) => (
                    <li key={i} className="text-[11px] text-slate-400 flex items-start space-x-1.5">
                      <span className="text-cyan-400">-</span><span>{g}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Brief cards */}
          {filteredBriefs.length === 0 ? (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-12 text-center">
              <Film size={32} className="text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400 text-sm mb-3">No hay briefs de video</p>
              <button
                onClick={() => setActiveTab("crear")}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30 transition-colors"
              >
                <Plus size={14} />
                <span>Crear primer brief</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredBriefs.map((brief) => {
                const expanded = !!expandedCards[brief.id];
                const effectiveStatus = getEffectiveStatus(brief);
                const statusInfo = STATUS_BADGE[effectiveStatus] || STATUS_BADGE.draft;
                const task = generationTasks[brief.id];
                const progress = generationProgress[brief.id];
                const isActionLoading = !!actionLoading[brief.id];

                return (
                  <div key={brief.id} className="bg-[#0c1425] border border-[#1e3054] rounded-xl overflow-hidden hover:border-[#2a4070] transition-colors">
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${PLATFORM_COLORS[brief.platform?.toLowerCase()] ?? "bg-slate-600 text-white"}`}>
                            {brief.platform}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusInfo.cls}`}>
                            {statusInfo.label}
                          </span>
                        </div>
                        <div className="flex items-center space-x-2 text-xs text-slate-500">
                          <Clock size={11} />
                          <span>{brief.duration}</span>
                          {brief.created_at && <span className="text-slate-600">· {timeAgo(brief.created_at)}</span>}
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-white">{brief.topic}</h3>

                      <div className="flex items-center space-x-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-white/5 px-2 py-0.5 rounded">{brief.format}</span>
                      </div>

                      {brief.hook && (
                        <div className="bg-campaign-yellow/5 border border-campaign-yellow/10 rounded-lg p-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-yellow mb-0.5">Hook</p>
                          <p className="text-xs text-slate-300">{brief.hook}</p>
                        </div>
                      )}

                      {brief.script && !expanded && (
                        <p className="text-xs text-slate-500 line-clamp-2">{brief.script}</p>
                      )}

                      {/* Progress */}
                      {progress && (
                        <div className="bg-cyan-500/5 border border-cyan-500/20 rounded-lg p-2.5 flex items-center space-x-2">
                          <Loader2 size={14} className="text-cyan-400 animate-spin shrink-0" />
                          <p className="text-xs text-cyan-300">{progress}</p>
                        </div>
                      )}

                      {/* Error */}
                      {task?.status === "error" && !progress && (
                        <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-2.5">
                          <p className="text-xs text-red-400">Error: {task.error_message}</p>
                        </div>
                      )}

                      {/* Video preview */}
                      {task?.status === "completed" && task.id && (
                        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-lg p-3 space-y-2.5">
                          <div className="flex items-center space-x-2">
                            <Play size={13} className="text-emerald-400" />
                            <p className="text-xs font-semibold text-emerald-400">Video Generado</p>
                          </div>
                          <video controls className="w-full rounded-lg max-h-[280px] bg-black" src={`/api/video/generated/${task.id}/download`} />
                          <a
                            href={`/api/video/generated/${task.id}/download`}
                            download={task.video_filename || `${brief.id}.mp4`}
                            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition-colors"
                          >
                            <Download size={11} />
                            <span>Descargar</span>
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Expanded details */}
                    {expanded && (
                      <div className="px-4 pb-4 space-y-3 border-t border-[#1e3054] pt-3">
                        {brief.script && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Guion Completo</p>
                            <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed bg-white/5 p-3 rounded-lg">{brief.script}</p>
                          </div>
                        )}

                        {brief.shot_list && brief.shot_list.length > 0 && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1">
                              <ListOrdered size={10} /><span>Lista de Tomas</span>
                            </p>
                            <ol className="space-y-0.5">
                              {brief.shot_list.map((shot, i) => (
                                <li key={i} className="text-xs text-slate-400 flex items-start space-x-1.5">
                                  <span className="text-cyan-400 font-bold min-w-[16px]">{i + 1}.</span>
                                  <span>{shot}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        {brief.music_suggestions && brief.music_suggestions.length > 0 && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1">
                              <Music size={10} /><span>Musica Sugerida</span>
                            </p>
                            <ul className="space-y-0.5">
                              {brief.music_suggestions.map((m, i) => (
                                <li key={i} className="text-xs text-slate-400">- {m}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Actions */}
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#1e3054]">
                          {/* Approve/Reject — draft only */}
                          {(brief.status === "draft" || !brief.status) && (
                            <>
                              <button onClick={() => handleApprove(brief.id)} disabled={isActionLoading}
                                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition-colors disabled:opacity-50">
                                {actionLoading[brief.id] === "approving" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                                <span>Aprobar Guion</span>
                              </button>
                              <button onClick={() => handleReject(brief.id)} disabled={isActionLoading}
                                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold hover:bg-red-500/20 transition-colors disabled:opacity-50">
                                {actionLoading[brief.id] === "rejecting" ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}
                                <span>Rechazar</span>
                              </button>
                            </>
                          )}

                          {/* Generate — approved only, no active gen */}
                          {brief.status === "approved" && effectiveStatus !== "generating" && effectiveStatus !== "completed" && (
                            <button onClick={() => handleGenerateVideo(brief.id)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600/20 to-cyan-600/20 border border-violet-500/30 text-white text-xs font-semibold hover:from-violet-600/30 hover:to-cyan-600/30 transition-all">
                              <Sparkles size={13} className="text-violet-400" />
                              <span>Generar Video con Veo3</span>
                            </button>
                          )}

                          {/* Re-generate */}
                          {brief.status === "approved" && (effectiveStatus === "completed" || task?.status === "error") && (
                            <button onClick={() => handleGenerateVideo(brief.id)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs font-semibold hover:bg-white/10 transition-colors">
                              <Sparkles size={12} /><span>Re-generar</span>
                            </button>
                          )}

                          {/* Delete */}
                          <button onClick={() => handleDelete(brief.id)} disabled={isActionLoading}
                            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-500 text-xs hover:text-red-400 hover:border-red-500/20 transition-colors disabled:opacity-50 ml-auto">
                            {actionLoading[brief.id] === "deleting" ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                            <span>Eliminar</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Toggle */}
                    <button onClick={() => toggleCard(brief.id)}
                      className="w-full px-4 py-2 flex items-center justify-center space-x-1.5 text-xs font-semibold text-slate-500 hover:text-slate-300 bg-white/[0.02] hover:bg-white/5 transition-colors border-t border-[#1e3054]">
                      {expanded ? <><ChevronUp size={13} /><span>Menos</span></> : <><ChevronDown size={13} /><span>Ver detalles</span></>}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========== TAB: CREAR ========== */}
      {activeTab === "crear" && (
        <form onSubmit={handleCreateBrief} className="space-y-4 max-w-2xl">
          <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wide">Nuevo Brief de Video</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Plataforma</label>
                <select value={formData.platform} onChange={(e) => setFormData((p) => ({ ...p, platform: e.target.value }))}
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50">
                  {PLATFORMS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Formato</label>
                <select value={formData.format} onChange={(e) => setFormData((p) => ({ ...p, format: e.target.value }))}
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50">
                  {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Tema / Titulo *</label>
              <input type="text" value={formData.topic} onChange={(e) => setFormData((p) => ({ ...p, topic: e.target.value }))}
                placeholder="Ej: Respuesta a declaraciones del candidato X sobre seguridad"
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50 placeholder:text-slate-600" required />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Duracion</label>
              <input type="text" value={formData.duration} onChange={(e) => setFormData((p) => ({ ...p, duration: e.target.value }))}
                placeholder="Ej: 30s, 1min, 10min"
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50 placeholder:text-slate-600" />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Hook (primeros segundos)</label>
              <textarea value={formData.hook} onChange={(e) => setFormData((p) => ({ ...p, hook: e.target.value }))}
                placeholder="Ej: ¿Sabias que Colombia gasta $X millones en...?"
                rows={2}
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50 placeholder:text-slate-600 resize-none" />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Guion / Script</label>
              <textarea value={formData.script} onChange={(e) => setFormData((p) => ({ ...p, script: e.target.value }))}
                placeholder="Escribe el guion completo del video..."
                rows={6}
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50 placeholder:text-slate-600 resize-none" />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Lista de tomas (una por linea)</label>
              <textarea value={formData.shot_list} onChange={(e) => setFormData((p) => ({ ...p, shot_list: e.target.value }))}
                placeholder={"Toma 1: Candidata hablando a camara\nToma 2: B-roll de la comunidad\nToma 3: Grafico con datos"}
                rows={3}
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50 placeholder:text-slate-600 resize-none" />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Sugerencias de musica</label>
              <input type="text" value={formData.music_suggestions} onChange={(e) => setFormData((p) => ({ ...p, music_suggestions: e.target.value }))}
                placeholder="Ej: Musica epica inspiracional, beat trap suave"
                className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50 placeholder:text-slate-600" />
            </div>

            <div className="flex items-center space-x-3 pt-2">
              <button type="submit" disabled={creating || !formData.topic.trim()}
                className="flex items-center space-x-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-violet-600/30 to-cyan-600/30 border border-violet-500/30 text-white text-xs font-semibold hover:from-violet-600/40 hover:to-cyan-600/40 transition-all disabled:opacity-50">
                {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>{creating ? "Creando..." : "Crear Brief"}</span>
              </button>
              <button type="button" onClick={() => setActiveTab("briefs")} className="text-xs text-slate-500 hover:text-slate-300">
                Cancelar
              </button>
            </div>
          </div>

          {/* Tips */}
          <div className="bg-violet-500/5 border border-violet-500/15 rounded-xl p-4 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-violet-400 flex items-center space-x-1">
              <Sparkles size={10} /><span>Consejo</span>
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Escribe un guion detallado para obtener mejores resultados con Veo3. Incluye descripciones visuales,
              tono de voz, y acciones especificas. Despues de crear el brief, aprueba el guion para habilitar la
              generacion de video con IA.
            </p>
          </div>
        </form>
      )}

      {/* ========== TAB: HISTORIAL ========== */}
      {activeTab === "historial" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center space-x-2">
              <BarChart3 size={14} className="text-cyan-400" />
              <span>Registro de Generaciones</span>
            </h2>
            <span className="text-[10px] text-slate-500">{generations.length} generacion{generations.length !== 1 ? "es" : ""}</span>
          </div>

          {generations.length === 0 ? (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-12 text-center">
              <History size={32} className="text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400 text-sm">No hay generaciones de video registradas</p>
              <p className="text-[11px] text-slate-500 mt-1">Aprueba un guion y genera tu primer video</p>
            </div>
          ) : (
            <div className="space-y-2">
              {generations.map((gen) => {
                const statusInfo = GEN_STATUS[gen.status] || GEN_STATUS.pending;
                return (
                  <div key={gen.id} className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    {/* Left: info */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                        {gen.brief_platform && (
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${PLATFORM_COLORS[gen.brief_platform?.toLowerCase()] ?? "bg-slate-600 text-white"}`}>
                            {gen.brief_platform}
                          </span>
                        )}
                        <span className={`text-xs font-semibold ${statusInfo.cls}`}>{statusInfo.label}</span>
                        {gen.aspect_ratio && <span className="text-[10px] text-slate-600">{gen.aspect_ratio}</span>}
                      </div>
                      <p className="text-sm text-white font-medium truncate">
                        {gen.brief_topic || `Brief ${gen.brief_id}`}
                      </p>
                      <div className="flex items-center space-x-3 text-[10px] text-slate-500">
                        <span>ID: {gen.id}</span>
                        {gen.created_at && <span>{timeAgo(gen.created_at)}</span>}
                        {gen.completed_at && <span>Completado: {timeAgo(gen.completed_at)}</span>}
                      </div>
                      {gen.error_message && (
                        <p className="text-[11px] text-red-400 mt-1">Error: {gen.error_message}</p>
                      )}
                    </div>

                    {/* Right: actions */}
                    <div className="flex items-center space-x-2 shrink-0">
                      {gen.status === "processing" && <Loader2 size={16} className="text-cyan-400 animate-spin" />}
                      {gen.status === "completed" && gen.id && (
                        <>
                          <a
                            href={`/api/video/generated/${gen.id}/download`}
                            download={gen.video_filename || `${gen.id}.mp4`}
                            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition-colors"
                          >
                            <Download size={11} />
                            <span>Descargar</span>
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
