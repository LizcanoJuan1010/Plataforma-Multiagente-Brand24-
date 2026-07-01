"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl, getApiBase } from "@/lib/apiBase";
import { CharactersGallery } from "@/components/video-strategy/CharactersGallery";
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
  Camera,
  Image as ImageIcon,
  Mic,
  MessageSquare,
  Eye,
  Upload,
  User,
  Palette,
  Send,
  Wand2,
  Clapperboard,
  Settings2,
  ChevronRight,
  FileText,
  Sliders,
  ArrowLeft,
  ArrowRight,
  Edit3,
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
  visual_description?: string;
  tone?: string;
  cta?: string;
  character_id?: string;
  character_slug?: string;
  camera_preset?: string;
  motion_strength?: number;
  style_id?: string;
  voice_id?: string;
  reference_images?: string[];
  script_feedback?: ScriptFeedback[];
  status?: string;
  created_at?: string;
  updated_at?: string;
}

interface ScriptFeedback {
  id: string;
  feedback: string;
  author: string;
  created_at: string;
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

interface CharacterRef {
  name: string;
  slug: string;
  image_count: number;
  images: string[];
  character_id: string | null;
  voice_id: string | null;
  description: string;
  party: string;
}

interface CameraPreset {
  id: string;
  name: string;
  description: string;
}

interface VisualStyle {
  id: string;
  name: string;
}

interface VoicePreset {
  id: string;
  name: string;
  gender: string;
  tone: string;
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
  facebook: "bg-blue-600 text-white",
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

const TONES = [
  { value: "inspiracional", label: "Inspiracional" },
  { value: "informativo", label: "Informativo" },
  { value: "confrontacional", label: "Confrontacional" },
  { value: "emocional", label: "Emocional" },
  { value: "humoristico", label: "Humoristico" },
  { value: "urgente", label: "Urgente" },
  { value: "cercano", label: "Cercano/Personal" },
  { value: "formal", label: "Formal/Institucional" },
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
type WizardStep = "guion" | "feedback" | "visual" | "generar";

const WIZARD_STEPS: { key: WizardStep; label: string; icon: typeof FileText }[] = [
  { key: "guion", label: "Guion", icon: FileText },
  { key: "feedback", label: "Revision", icon: MessageSquare },
  { key: "visual", label: "Estilo Visual", icon: Palette },
  { key: "generar", label: "Generar", icon: Wand2 },
];

/* ------------------------------------------------------------------ */
/*  VideoPlayer — wrapper con onError visible                          */
/* ------------------------------------------------------------------ */
//
// El <video> nativo del browser dispara "No video with supported format and
// MIME type found" cuando el src devuelve 404, falla de red, o un MIME no
// reconocido. Sin onError, el usuario solo ve el reproductor con un icono
// roto y no entiende por qué.
//
// Este wrapper:
//  - Muestra el video con `<video controls>` cuando carga OK.
//  - Si el browser dispara onError (404, MIME mal, decode fallido), reemplaza
//    el reproductor con un mensaje claro y botón de reintento.
//  - Verifica HEAD del recurso al montar para detectar 404 antes incluso de
//    que el browser inicie la decodificación — más rápido para el usuario.

function VideoPlayer({ taskId, fileName }: { taskId: string; fileName: string }) {
  const src = `/api/video/generated/${taskId}/download`;
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const reset = () => { setError(null); setRetryNonce((n) => n + 1); };

  // El <video> dispara onError si el src devuelve 404 o un MIME no soportado.
  // No hacemos pre-check con HEAD porque el endpoint solo acepta GET (405).
  // El handler onError abajo captura el fallo y muestra mensaje legible al
  // usuario en vez del críptico "No video with supported format" del browser.

  if (error) {
    return (
      <div className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-3 space-y-2">
        <div className="flex items-start space-x-2">
          <span className="text-amber-400 text-xs">⚠️</span>
          <p className="text-xs text-amber-300 flex-1">{error}</p>
        </div>
        <button
          onClick={reset}
          className="text-[11px] px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-amber-300 hover:bg-amber-500/20"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-lg p-3 space-y-2.5">
      <div className="flex items-center space-x-2">
        <Play size={13} className="text-emerald-400" />
        <p className="text-xs font-semibold text-emerald-400">Video Generado con Higgsfield</p>
      </div>
      <video
        key={retryNonce}
        controls
        className="w-full rounded-lg max-h-[280px] bg-black"
        src={src}
        onError={() => setError("El navegador no pudo reproducir este video. El archivo puede estar dañado o en formato no soportado.")}
      />
      <a
        href={src}
        download={fileName}
        className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition-colors"
      >
        <Download size={11} /><span>Descargar MP4</span>
      </a>
    </div>
  );
}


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

  // Higgsfield presets
  const [characters, setCharacters] = useState<CharacterRef[]>([]);
  const [cameraPresets, setCameraPresets] = useState<CameraPreset[]>([]);
  const [visualStyles, setVisualStyles] = useState<VisualStyle[]>([]);
  const [voicePresets, setVoicePresets] = useState<VoicePreset[]>([]);

  // Create wizard
  const [wizardStep, setWizardStep] = useState<WizardStep>("guion");
  const [formData, setFormData] = useState({
    platform: "tiktok", topic: "", format: "short", duration: "30s", hook: "", script: "",
    shot_list: "", music_suggestions: "", visual_description: "", tone: "inspiracional", cta: "",
    character_id: "", character_slug: "", camera_preset: "static", motion_strength: 0.7,
    style_id: "realistic", voice_id: "",
  });
  const [creating, setCreating] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [editingBriefId, setEditingBriefId] = useState<string | null>(null);
  const [editingBrief, setEditingBrief] = useState<VideoBrief | null>(null);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [selectedCharacterPreview, setSelectedCharacterPreview] = useState<CharacterRef | null>(null);

  const sseRef = useRef<EventSource | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchData = useCallback(async () => {
    try {
      const [briefsRes, planRes, statsRes, genRes, charsRes, camRes, styleRes, voiceRes] = await Promise.all([
        fetch(apiUrl("/api/video/briefs?limit=100")), fetch(apiUrl("/api/video/weekly-plan")), fetch(apiUrl("/api/video/stats")),
        fetch(apiUrl("/api/video/generations?limit=50")), fetch(apiUrl("/api/video/characters")), fetch(apiUrl("/api/video/camera-presets")),
        fetch(apiUrl("/api/video/visual-styles")), fetch(apiUrl("/api/video/voice-presets")),
      ]);
      if (briefsRes.ok) {
        const data = await briefsRes.json();
        const briefsList: VideoBrief[] = data.briefs ?? data ?? [];
        setBriefs(briefsList);
        const tasksMap: Record<string, GenerationTask> = {};
        await Promise.all(briefsList.map(async (b) => {
          try {
            const res = await fetch(apiUrl(`/api/video/briefs/${b.id}/generations`));
            if (res.ok) { const tasks: GenerationTask[] = await res.json(); if (tasks.length > 0) tasksMap[b.id] = tasks[0]; }
          } catch { /* ignore */ }
        }));
        setGenerationTasks(tasksMap);
      }
      if (planRes.ok) { const data = await planRes.json(); setWeeklyPlan(data.plan ?? data ?? null); }
      if (statsRes.ok) setStats(await statsRes.json());
      if (genRes.ok) setGenerations(await genRes.json());
      if (charsRes.ok) { const d = await charsRes.json(); setCharacters(Array.isArray(d) ? d : []); }
      if (camRes.ok) { const d = await camRes.json(); setCameraPresets(Array.isArray(d) ? d : []); }
      if (styleRes.ok) { const d = await styleRes.json(); setVisualStyles(Array.isArray(d) ? d : []); }
      if (voiceRes.ok) { const d = await voiceRes.json(); setVoicePresets(Array.isArray(d) ? d : []); }
    } catch { setError("No se pudo conectar con el servidor"); }
    finally { setLoading(false); }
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
        if (data.type === "progress" || data.stage) setGenerationProgress((prev) => ({ ...prev, [briefId]: data.message || "Procesando..." }));
        if (data.type === "completed") {
          setGenerationTasks((prev) => ({ ...prev, [briefId]: { ...prev[briefId], status: "completed", video_filename: data.video_filename, id: data.task_id, brief_id: briefId, created_at: "" } }));
          setGenerationProgress((prev) => { const n = { ...prev }; delete n[briefId]; return n; });
          fetchData();
        }
        if (data.type === "error") {
          setGenerationTasks((prev) => ({ ...prev, [briefId]: { ...prev[briefId], status: "error", error_message: data.message, id: data.task_id, brief_id: briefId, created_at: "" } }));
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
    try { const res = await fetch(apiUrl(`/api/video/briefs/${briefId}/approve`), { method: "POST" }); if (res.ok) { setBriefs((p) => p.map((b) => b.id === briefId ? { ...b, status: "approved" } : b)); fetchData(); } }
    catch { /* ignore */ } finally { setActionLoading((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleReject = async (briefId: string) => {
    setActionLoading((p) => ({ ...p, [briefId]: "rejecting" }));
    try { const res = await fetch(apiUrl(`/api/video/briefs/${briefId}/reject`), { method: "POST" }); if (res.ok) { setBriefs((p) => p.map((b) => b.id === briefId ? { ...b, status: "rejected" } : b)); fetchData(); } }
    catch { /* ignore */ } finally { setActionLoading((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleDelete = async (briefId: string) => {
    setActionLoading((p) => ({ ...p, [briefId]: "deleting" }));
    try { const res = await fetch(apiUrl(`/api/video/briefs/${briefId}`), { method: "DELETE" }); if (res.ok) { setBriefs((p) => p.filter((b) => b.id !== briefId)); fetchData(); } }
    catch { /* ignore */ } finally { setActionLoading((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleGenerateVideo = async (briefId: string) => {
    setGenerationTasks((p) => ({ ...p, [briefId]: { id: "", brief_id: briefId, status: "pending", created_at: new Date().toISOString() } }));
    setGenerationProgress((p) => ({ ...p, [briefId]: "Iniciando generacion con Higgsfield AI..." }));
    try {
      const res = await fetch(apiUrl("/api/video/generate"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brief_id: briefId }) });
      if (res.ok) { const data = await res.json(); setGenerationTasks((p) => ({ ...p, [briefId]: { ...p[briefId], id: data.task_id, status: "processing" } })); }
      else { const err = await res.json().catch(() => ({ detail: "Error desconocido" })); setGenerationTasks((p) => ({ ...p, [briefId]: { ...p[briefId], status: "error", error_message: err.detail } })); setGenerationProgress((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
    } catch { setGenerationTasks((p) => ({ ...p, [briefId]: { ...p[briefId], status: "error", error_message: "Error de conexion" } })); setGenerationProgress((p) => { const n = { ...p }; delete n[briefId]; return n; }); }
  };

  const handleCreateBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.topic.trim()) return;
    setCreating(true);
    try {
      const res = await fetch(apiUrl("/api/video/briefs"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(formData) });
      if (res.ok) {
        const newBrief = await res.json();
        setBriefs((p) => [newBrief, ...p].slice(0, 101));
        setFormData({ platform: "tiktok", topic: "", format: "short", duration: "30s", hook: "", script: "", shot_list: "", music_suggestions: "", visual_description: "", tone: "inspiracional", cta: "", character_id: "", character_slug: "", camera_preset: "static", motion_strength: 0.7, style_id: "realistic", voice_id: "" });
        setWizardStep("guion");
        setActiveTab("briefs");
        fetchData();
      }
    } catch { /* ignore */ } finally { setCreating(false); }
  };

  const handleAddFeedback = async (briefId: string) => {
    if (!feedbackText.trim()) return;
    try {
      const res = await fetch(apiUrl(`/api/video/briefs/${briefId}/feedback`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ feedback: feedbackText }) });
      if (res.ok) { setFeedbackText(""); fetchData(); }
    } catch { /* ignore */ }
  };

  const handleUpdateBrief = async (briefId: string, updates: Record<string, unknown>) => {
    try {
      const res = await fetch(apiUrl(`/api/video/briefs/${briefId}`), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(updates) });
      if (res.ok) { const updated = await res.json(); setBriefs((p) => p.map((b) => b.id === briefId ? updated : b)); }
    } catch { /* ignore */ }
  };

  const handleUploadReference = async (briefId: string, file: File) => {
    setUploadingRef(true);
    try { const fd = new FormData(); fd.append("file", file); const res = await fetch(apiUrl(`/api/video/briefs/${briefId}/upload-reference`), { method: "POST", body: fd }); if (res.ok) fetchData(); }
    catch { /* ignore */ } finally { setUploadingRef(false); }
  };

  const startEditBrief = (brief: VideoBrief) => { setEditingBriefId(brief.id); setEditingBrief({ ...brief }); };

  const saveEditBrief = async () => {
    if (!editingBrief || !editingBriefId) return;
    await handleUpdateBrief(editingBriefId, {
      script: editingBrief.script, hook: editingBrief.hook, visual_description: editingBrief.visual_description,
      tone: editingBrief.tone, cta: editingBrief.cta, camera_preset: editingBrief.camera_preset,
      style_id: editingBrief.style_id, voice_id: editingBrief.voice_id, character_slug: editingBrief.character_slug,
      motion_strength: editingBrief.motion_strength,
    });
    setEditingBriefId(null); setEditingBrief(null); fetchData();
  };

  const getEffectiveStatus = (brief: VideoBrief): string => {
    const task = generationTasks[brief.id];
    if (task) { if (task.status === "processing" || task.status === "pending") return "generating"; if (task.status === "completed") return "completed"; }
    return brief.status || "draft";
  };

  const filteredBriefs = briefs.filter((b) => {
    if (filterPlatform && b.platform?.toLowerCase() !== filterPlatform) return false;
    if (filterStatus) { if (filterStatus !== getEffectiveStatus(b)) return false; }
    return true;
  });

  if (loading) {
    return (
      <div className="w-full min-h-[60vh] bg-[#080E1A] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-violet-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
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
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/20 to-cyan-500/20 border border-violet-500/30 flex items-center justify-center">
            <Clapperboard size={20} className="text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Estrategia de Video</h1>
            <p className="text-xs text-slate-400">Guiones, revision y generacion con <span className="text-violet-400 font-semibold">Higgsfield AI</span></p>
          </div>
        </div>
        <button onClick={() => { setLoading(true); fetchData(); }}
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs hover:bg-white/10 transition-colors self-start">
          <RefreshCw size={12} /><span>Actualizar</span>
        </button>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Briefs", value: stats.total_briefs, color: "text-white" },
            { label: "Aprobados", value: stats.approved, color: "text-emerald-400" },
            { label: "Videos Generados", value: stats.completed_videos, color: "text-violet-400" },
            { label: "En Proceso", value: stats.processing, color: "text-yellow-400" },
          ].map((s) => (
            <div key={s.label} className="bg-[#0c1425] border border-[#1e3054] rounded-lg p-3 text-center">
              <p className={`text-lg font-bold ${s.color}`}>{s.value}</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Personajes para Video — galería + crear nuevo */}
      <CharactersGallery
        apiUrl={getApiBase()}
        onCharactersChange={(chars) => setCharacters(chars as any)}
      />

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
          { key: "crear" as Tab, label: "Crear Video", icon: Plus },
          { key: "historial" as Tab, label: "Historial", icon: History },
        ]).map(({ key, label, icon: Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center space-x-2 px-4 py-2 rounded-md text-xs font-semibold transition-all flex-1 justify-center ${
              activeTab === key ? "bg-white/10 text-white border border-white/10" : "text-slate-500 hover:text-slate-300"
            }`}>
            <Icon size={14} /><span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* ========== TAB: BRIEFS ========== */}
      {activeTab === "briefs" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <select value={filterPlatform} onChange={(e) => setFilterPlatform(e.target.value)}
              className="bg-[#0c1425] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-violet-500/50">
              <option value="">Todas las plataformas</option>
              {PLATFORMS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-[#0c1425] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-violet-500/50">
              <option value="">Todos los estados</option>
              <option value="draft">Borrador</option>
              <option value="approved">Aprobado</option>
              <option value="completed">Video Listo</option>
            </select>
            <span className="text-[10px] text-slate-500 self-center ml-auto">{filteredBriefs.length} brief{filteredBriefs.length !== 1 ? "s" : ""}</span>
          </div>

          {weeklyPlan && (
            <div className="bg-gradient-to-r from-[#0c1425] to-[#111c35] border border-[#1e3054] rounded-xl p-4 space-y-2">
              <h2 className="text-xs font-bold text-white uppercase tracking-wide">Plan Semanal</h2>
              {weeklyPlan.theme && <p className="text-xs text-slate-300"><span className="text-slate-500">Tema:</span> {weeklyPlan.theme}</p>}
              {weeklyPlan.summary && <p className="text-[11px] text-slate-400 leading-relaxed">{weeklyPlan.summary}</p>}
            </div>
          )}

          {filteredBriefs.length === 0 ? (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-12 text-center">
              <Film size={32} className="text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400 text-sm mb-3">No hay briefs de video</p>
              <button onClick={() => setActiveTab("crear")}
                className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30 transition-colors">
                <Plus size={14} /><span>Crear primer video</span>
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
                const isEditing = editingBriefId === brief.id;
                const charInfo = characters.find(c => c.slug === brief.character_slug);

                return (
                  <div key={brief.id} className="bg-[#0c1425] border border-[#1e3054] rounded-xl overflow-hidden hover:border-[#2a4070] transition-colors">
                    <div className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${PLATFORM_COLORS[brief.platform?.toLowerCase()] ?? "bg-slate-600 text-white"}`}>{brief.platform}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusInfo.cls}`}>{statusInfo.label}</span>
                          {brief.style_id && brief.style_id !== "realistic" && (
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-violet-500/10 text-violet-400 border border-violet-500/20">{brief.style_id}</span>
                          )}
                        </div>
                        <div className="flex items-center space-x-2 text-xs text-slate-500">
                          <Clock size={11} /><span>{brief.duration}</span>
                          {brief.created_at && <span className="text-slate-600">· {timeAgo(brief.created_at)}</span>}
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-white">{brief.topic}</h3>

                      <div className="flex items-center space-x-2 flex-wrap gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-white/5 px-2 py-0.5 rounded">{brief.format}</span>
                        {charInfo && <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded flex items-center space-x-1"><User size={9} /><span>{charInfo.name}</span></span>}
                        {brief.camera_preset && brief.camera_preset !== "static" && <span className="text-[10px] text-slate-400 bg-white/5 px-2 py-0.5 rounded flex items-center space-x-1"><Camera size={9} /><span>{brief.camera_preset}</span></span>}
                        {brief.voice_id && <span className="text-[10px] text-slate-400 bg-white/5 px-2 py-0.5 rounded flex items-center space-x-1"><Mic size={9} /><span>Voz</span></span>}
                      </div>

                      {brief.hook && (
                        <div className="bg-campaign-yellow/5 border border-campaign-yellow/10 rounded-lg p-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-yellow mb-0.5">Hook</p>
                          <p className="text-xs text-slate-300">{brief.hook}</p>
                        </div>
                      )}

                      {brief.script && !expanded && <p className="text-xs text-slate-500 line-clamp-2">{brief.script}</p>}

                      {progress && (
                        <div className="bg-violet-500/5 border border-violet-500/20 rounded-lg p-2.5 flex items-center space-x-2">
                          <Loader2 size={14} className="text-violet-400 animate-spin shrink-0" />
                          <p className="text-xs text-violet-300">{progress}</p>
                        </div>
                      )}

                      {task?.status === "error" && !progress && (
                        <div className="bg-red-500/5 border border-red-500/20 rounded-lg p-2.5">
                          <p className="text-xs text-red-400">Error: {task.error_message}</p>
                        </div>
                      )}

                      {task?.status === "completed" && task.id && (
                        <VideoPlayer
                          taskId={task.id}
                          fileName={task.video_filename || `${brief.id}.mp4`}
                        />
                      )}
                    </div>

                    {/* Expanded */}
                    {expanded && (
                      <div className="px-4 pb-4 space-y-3 border-t border-[#1e3054] pt-3">
                        {isEditing ? (
                          <div className="space-y-3">
                            <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Guion (editando)</p>
                              <textarea value={editingBrief?.script || ""} onChange={(e) => setEditingBrief(prev => prev ? {...prev, script: e.target.value} : null)}
                                rows={8} className="w-full bg-[#080E1A] border border-violet-500/30 text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 resize-none" /></div>
                            <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Hook</p>
                              <input value={editingBrief?.hook || ""} onChange={(e) => setEditingBrief(prev => prev ? {...prev, hook: e.target.value} : null)}
                                className="w-full bg-[#080E1A] border border-violet-500/30 text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50" /></div>
                            <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Descripcion Visual</p>
                              <textarea value={editingBrief?.visual_description || ""} onChange={(e) => setEditingBrief(prev => prev ? {...prev, visual_description: e.target.value} : null)}
                                rows={3} className="w-full bg-[#080E1A] border border-violet-500/30 text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 resize-none" /></div>
                            <div className="grid grid-cols-2 gap-3">
                              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Estilo</p>
                                <select value={editingBrief?.style_id || "realistic"} onChange={(e) => setEditingBrief(prev => prev ? {...prev, style_id: e.target.value} : null)}
                                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2">{visualStyles.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Camara</p>
                                <select value={editingBrief?.camera_preset || "static"} onChange={(e) => setEditingBrief(prev => prev ? {...prev, camera_preset: e.target.value} : null)}
                                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2">{cameraPresets.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Personaje</p>
                                <select value={editingBrief?.character_slug || ""} onChange={(e) => setEditingBrief(prev => prev ? {...prev, character_slug: e.target.value} : null)}
                                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2"><option value="">Ninguno</option>{characters.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div>
                              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Voz</p>
                                <select value={editingBrief?.voice_id || ""} onChange={(e) => setEditingBrief(prev => prev ? {...prev, voice_id: e.target.value} : null)}
                                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2"><option value="">Sin voz</option>{voicePresets.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
                            </div>
                            <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Intensidad Movimiento: {editingBrief?.motion_strength ?? 0.7}</p>
                              <input type="range" min="0" max="1" step="0.1" value={editingBrief?.motion_strength ?? 0.7}
                                onChange={(e) => setEditingBrief(prev => prev ? {...prev, motion_strength: parseFloat(e.target.value)} : null)} className="w-full accent-violet-500" /></div>
                            <div className="flex space-x-2">
                              <button onClick={saveEditBrief} className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-500/30"><Check size={12} /><span>Guardar</span></button>
                              <button onClick={() => { setEditingBriefId(null); setEditingBrief(null); }} className="text-xs text-slate-500 hover:text-slate-300 px-3 py-1.5">Cancelar</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {brief.script && <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Guion Completo</p><p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed bg-white/5 p-3 rounded-lg">{brief.script}</p></div>}
                            {brief.visual_description && <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1"><Eye size={10} /><span>Descripcion Visual</span></p><p className="text-xs text-slate-400 bg-white/5 p-2 rounded-lg">{brief.visual_description}</p></div>}
                            {brief.cta && <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">CTA</p><p className="text-xs text-slate-400">{brief.cta}</p></div>}
                            {brief.shot_list && (Array.isArray(brief.shot_list) ? brief.shot_list : [brief.shot_list]).length > 0 && (
                              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1"><ListOrdered size={10} /><span>Tomas</span></p>
                                <ol className="space-y-0.5">{(Array.isArray(brief.shot_list) ? brief.shot_list : [brief.shot_list]).map((shot, i) => <li key={i} className="text-xs text-slate-400 flex items-start space-x-1.5"><span className="text-violet-400 font-bold min-w-[16px]">{i+1}.</span><span>{shot}</span></li>)}</ol></div>
                            )}
                            {brief.reference_images && brief.reference_images.length > 0 && (
                              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1"><ImageIcon size={10} /><span>Refs ({brief.reference_images.length})</span></p>
                                <div className="flex flex-wrap gap-2">{brief.reference_images.map((_, i) => <div key={i} className="w-14 h-14 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-600"><ImageIcon size={14} /></div>)}</div></div>
                            )}
                            <div className="bg-violet-500/5 border border-violet-500/15 rounded-lg p-3 space-y-1.5">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-violet-400 flex items-center space-x-1"><Settings2 size={10} /><span>Config Higgsfield</span></p>
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                                <div><span className="text-slate-500">Estilo:</span> <span className="text-slate-300">{brief.style_id || "realistic"}</span></div>
                                <div><span className="text-slate-500">Camara:</span> <span className="text-slate-300">{brief.camera_preset || "static"}</span></div>
                                <div><span className="text-slate-500">Movimiento:</span> <span className="text-slate-300">{brief.motion_strength ?? 0.7}</span></div>
                                <div><span className="text-slate-500">Tono:</span> <span className="text-slate-300">{brief.tone || "-"}</span></div>
                                {brief.voice_id && <div><span className="text-slate-500">Voz:</span> <span className="text-slate-300">{voicePresets.find(v => v.id === brief.voice_id)?.name || brief.voice_id}</span></div>}
                                {charInfo && <div><span className="text-slate-500">Personaje:</span> <span className="text-slate-300">{charInfo.name}</span></div>}
                              </div>
                            </div>
                          </>
                        )}

                        {brief.script_feedback && brief.script_feedback.length > 0 && (
                          <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1"><MessageSquare size={10} /><span>Feedback ({brief.script_feedback.length})</span></p>
                            <div className="space-y-1.5">{brief.script_feedback.map((fb) => <div key={fb.id} className="bg-white/5 rounded-lg p-2 text-xs"><p className="text-slate-300">{fb.feedback}</p><p className="text-[9px] text-slate-600 mt-0.5">{fb.author} · {timeAgo(fb.created_at)}</p></div>)}</div></div>
                        )}

                        {(brief.status === "draft" || !brief.status) && !isEditing && (
                          <div className="flex space-x-2">
                            <input value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} placeholder="Feedback sobre el guion..."
                              className="flex-1 bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600"
                              onKeyDown={(e) => { if (e.key === "Enter") handleAddFeedback(brief.id); }} />
                            <button onClick={() => handleAddFeedback(brief.id)} disabled={!feedbackText.trim()}
                              className="px-3 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20 text-violet-400 text-xs font-semibold hover:bg-violet-500/20 disabled:opacity-30"><Send size={12} /></button>
                          </div>
                        )}

                        {(brief.status === "draft" || brief.status === "approved") && !isEditing && (
                          <div className="flex items-center space-x-2">
                            <input type="file" ref={fileInputRef} accept="image/*" className="hidden" onChange={(e) => { if (e.target.files?.[0]) handleUploadReference(brief.id, e.target.files[0]); }} />
                            <button onClick={() => fileInputRef.current?.click()} disabled={uploadingRef}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs hover:bg-white/10 transition-colors disabled:opacity-50">
                              {uploadingRef ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}<span>Subir Imagen Referencia</span>
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#1e3054]">
                          {!isEditing && (brief.status === "draft" || !brief.status) && (
                            <button onClick={() => startEditBrief(brief)} className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs font-semibold hover:bg-white/10 transition-colors"><Edit3 size={12} /><span>Editar</span></button>
                          )}
                          {(brief.status === "draft" || !brief.status) && !isEditing && (
                            <>
                              <button onClick={() => handleApprove(brief.id)} disabled={isActionLoading}
                                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition-colors disabled:opacity-50">
                                {actionLoading[brief.id] === "approving" ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}<span>Aprobar</span>
                              </button>
                              <button onClick={() => handleReject(brief.id)} disabled={isActionLoading}
                                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-semibold hover:bg-red-500/20 transition-colors disabled:opacity-50">
                                {actionLoading[brief.id] === "rejecting" ? <Loader2 size={13} className="animate-spin" /> : <X size={13} />}<span>Rechazar</span>
                              </button>
                            </>
                          )}
                          {brief.status === "approved" && effectiveStatus !== "generating" && effectiveStatus !== "completed" && (
                            <button onClick={() => handleGenerateVideo(brief.id)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600/20 to-cyan-600/20 border border-violet-500/30 text-white text-xs font-semibold hover:from-violet-600/30 hover:to-cyan-600/30 transition-all">
                              <Sparkles size={13} className="text-violet-400" /><span>Generar con Higgsfield</span>
                            </button>
                          )}
                          {brief.status === "approved" && (effectiveStatus === "completed" || task?.status === "error") && (
                            <button onClick={() => handleGenerateVideo(brief.id)}
                              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs font-semibold hover:bg-white/10 transition-colors">
                              <Sparkles size={12} /><span>Re-generar</span>
                            </button>
                          )}
                          <button onClick={() => handleDelete(brief.id)} disabled={isActionLoading}
                            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-500 text-xs hover:text-red-400 hover:border-red-500/20 transition-colors disabled:opacity-50 ml-auto">
                            {actionLoading[brief.id] === "deleting" ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}<span>Eliminar</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <button onClick={() => toggleCard(brief.id)}
                      className="w-full px-4 py-2 flex items-center justify-center space-x-1.5 text-xs font-semibold text-slate-500 hover:text-slate-300 bg-white/[0.02] hover:bg-white/5 transition-colors border-t border-[#1e3054]">
                      {expanded ? <><ChevronUp size={13} /><span>Menos</span></> : <><ChevronDown size={13} /><span>Ver detalles & editar</span></>}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========== TAB: CREAR (Wizard) ========== */}
      {activeTab === "crear" && (
        <div className="space-y-4 max-w-3xl">
          {/* Wizard Steps */}
          <div className="flex items-center bg-[#0c1425] border border-[#1e3054] rounded-xl p-3">
            {WIZARD_STEPS.map((step, i) => {
              const Icon = step.icon;
              const isActive = wizardStep === step.key;
              const stepIndex = WIZARD_STEPS.findIndex(s => s.key === wizardStep);
              const isPast = i < stepIndex;
              return (
                <div key={step.key} className="flex items-center flex-1">
                  <button onClick={() => setWizardStep(step.key)}
                    className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all w-full justify-center ${
                      isActive ? "bg-violet-500/20 text-violet-300 border border-violet-500/30" : isPast ? "text-emerald-400" : "text-slate-500 hover:text-slate-300"
                    }`}>
                    {isPast ? <Check size={12} className="text-emerald-400" /> : <Icon size={12} />}
                    <span className="hidden sm:inline">{step.label}</span>
                  </button>
                  {i < WIZARD_STEPS.length - 1 && <ChevronRight size={14} className="text-slate-600 mx-1 shrink-0" />}
                </div>
              );
            })}
          </div>

          {/* Step 1: Guion */}
          {wizardStep === "guion" && (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center space-x-2">
                <FileText size={14} className="text-violet-400" /><span>Paso 1: Crear el Guion</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Plataforma</label>
                  <select value={formData.platform} onChange={(e) => setFormData((p) => ({ ...p, platform: e.target.value }))}
                    className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50">
                    {PLATFORMS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
                <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Formato</label>
                  <select value={formData.format} onChange={(e) => setFormData((p) => ({ ...p, format: e.target.value }))}
                    className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50">
                    {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></div>
                <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Duracion</label>
                  <input type="text" value={formData.duration} onChange={(e) => setFormData((p) => ({ ...p, duration: e.target.value }))} placeholder="30s, 1min, 10min"
                    className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600" /></div>
              </div>
              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Tema / Titulo *</label>
                <input type="text" value={formData.topic} onChange={(e) => setFormData((p) => ({ ...p, topic: e.target.value }))} placeholder="Ej: Respuesta sobre seguridad ciudadana"
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600" /></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Tono</label>
                  <select value={formData.tone} onChange={(e) => setFormData((p) => ({ ...p, tone: e.target.value }))}
                    className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50">
                    {TONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></div>
                <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Call to Action</label>
                  <input type="text" value={formData.cta} onChange={(e) => setFormData((p) => ({ ...p, cta: e.target.value }))} placeholder="Comparte si estas de acuerdo"
                    className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600" /></div>
              </div>
              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Hook (primeros 3 segundos)</label>
                <textarea value={formData.hook} onChange={(e) => setFormData((p) => ({ ...p, hook: e.target.value }))} placeholder="Ej: ¿Sabias que Colombia gasta $X millones en...?" rows={2}
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600 resize-none" /></div>
              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Guion / Script Completo</label>
                <textarea value={formData.script} onChange={(e) => setFormData((p) => ({ ...p, script: e.target.value }))} placeholder="Escribe el guion completo con indicaciones visuales, dialogos, narracion..." rows={8}
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600 resize-none" /></div>
              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Lista de tomas (una por linea)</label>
                <textarea value={formData.shot_list} onChange={(e) => setFormData((p) => ({ ...p, shot_list: e.target.value }))} placeholder={"Toma 1: Candidata a camara\nToma 2: B-roll comunidad"} rows={3}
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600 resize-none" /></div>
              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Musica/Audio sugerido</label>
                <input type="text" value={formData.music_suggestions} onChange={(e) => setFormData((p) => ({ ...p, music_suggestions: e.target.value }))} placeholder="Musica epica inspiracional, beat trap suave"
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600" /></div>
              <div className="flex justify-end">
                <button onClick={() => setWizardStep("feedback")} disabled={!formData.topic.trim()}
                  className="flex items-center space-x-2 px-5 py-2.5 rounded-lg bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30 transition-all disabled:opacity-30">
                  <span>Siguiente: Revision</span><ArrowRight size={14} /></button>
              </div>
            </div>
          )}

          {/* Step 2: Feedback */}
          {wizardStep === "feedback" && (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center space-x-2">
                <MessageSquare size={14} className="text-violet-400" /><span>Paso 2: Revision del Guion</span>
              </h2>
              <div className="bg-white/5 rounded-lg p-4 space-y-3">
                <div className="flex items-center space-x-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${PLATFORM_COLORS[formData.platform] ?? "bg-slate-600 text-white"}`}>{formData.platform}</span>
                  <span className="text-xs text-slate-400">{formData.duration} · {formData.format}</span>
                </div>
                <h3 className="text-sm font-bold text-white">{formData.topic || "Sin titulo"}</h3>
                {formData.hook && <div className="bg-campaign-yellow/5 border border-campaign-yellow/10 rounded-lg p-2"><p className="text-[10px] font-bold text-campaign-yellow">HOOK</p><p className="text-xs text-slate-300">{formData.hook}</p></div>}
                {formData.script && <div><p className="text-[10px] font-bold text-slate-500 mb-1">GUION</p><p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">{formData.script}</p></div>}
                {formData.cta && <div><p className="text-[10px] font-bold text-slate-500">CTA</p><p className="text-xs text-emerald-400">{formData.cta}</p></div>}
              </div>
              <div className="bg-violet-500/5 border border-violet-500/15 rounded-xl p-4">
                <p className="text-xs text-slate-400 leading-relaxed">Revisa el guion. Puedes volver a editar o continuar a configurar el estilo visual. El brief se creara como borrador y podras agregar mas feedback antes de aprobar.</p>
              </div>
              <div className="flex justify-between">
                <button onClick={() => setWizardStep("guion")} className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs font-semibold hover:bg-white/10"><ArrowLeft size={14} /><span>Volver</span></button>
                <button onClick={() => setWizardStep("visual")} className="flex items-center space-x-2 px-5 py-2.5 rounded-lg bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30"><span>Siguiente: Estilo Visual</span><ArrowRight size={14} /></button>
              </div>
            </div>
          )}

          {/* Step 3: Visual Config */}
          {wizardStep === "visual" && (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-5 space-y-5">
              <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center space-x-2">
                <Palette size={14} className="text-violet-400" /><span>Paso 3: Configuracion Higgsfield</span>
              </h2>
              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1"><Eye size={10} /><span>Descripcion Visual</span></label>
                <textarea value={formData.visual_description} onChange={(e) => setFormData((p) => ({ ...p, visual_description: e.target.value }))} placeholder="Escenario, iluminacion, composicion, colores, ambiente..." rows={3}
                  className="w-full bg-[#080E1A] border border-[#1e3054] text-slate-300 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-violet-500/50 placeholder:text-slate-600 resize-none" /></div>

              <div className="space-y-2"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1"><Palette size={10} /><span>Estilo Visual (Soul AI)</span></label>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">{visualStyles.map((style) => (
                  <button key={style.id} onClick={() => setFormData(p => ({ ...p, style_id: style.id }))}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all text-left ${formData.style_id === style.id ? "bg-violet-500/20 border border-violet-500/40 text-violet-300" : "bg-white/5 border border-white/10 text-slate-400 hover:bg-white/10"}`}>{style.name}</button>
                ))}</div></div>

              <div className="space-y-2"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1"><Camera size={10} /><span>Movimiento de Camara (DoP)</span></label>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">{cameraPresets.map((cam) => (
                  <button key={cam.id} onClick={() => setFormData(p => ({ ...p, camera_preset: cam.id }))}
                    className={`px-3 py-2 rounded-lg text-left transition-all ${formData.camera_preset === cam.id ? "bg-cyan-500/20 border border-cyan-500/40" : "bg-white/5 border border-white/10 hover:bg-white/10"}`}>
                    <p className={`text-xs font-semibold ${formData.camera_preset === cam.id ? "text-cyan-300" : "text-slate-300"}`}>{cam.name}</p>
                    <p className="text-[10px] text-slate-500">{cam.description}</p></button>
                ))}</div></div>

              <div className="space-y-1.5"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1"><Sliders size={10} /><span>Intensidad: {formData.motion_strength}</span></label>
                <input type="range" min="0" max="1" step="0.1" value={formData.motion_strength} onChange={(e) => setFormData(p => ({ ...p, motion_strength: parseFloat(e.target.value) }))} className="w-full accent-violet-500" />
                <div className="flex justify-between text-[9px] text-slate-600"><span>Sutil</span><span>Dramatico</span></div></div>

              <div className="space-y-2"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1"><User size={10} /><span>Personaje (Soul ID)</span></label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button onClick={() => { setFormData(p => ({ ...p, character_slug: "", character_id: "" })); setSelectedCharacterPreview(null); }}
                    className={`px-3 py-3 rounded-lg text-left transition-all ${!formData.character_slug ? "bg-violet-500/20 border border-violet-500/40" : "bg-white/5 border border-white/10 hover:bg-white/10"}`}>
                    <p className="text-xs font-semibold text-slate-300">Sin personaje</p><p className="text-[10px] text-slate-500">Escena generica</p></button>
                  {characters.map((char) => (
                    <button key={char.slug} onClick={() => { setFormData(p => ({ ...p, character_slug: char.slug, character_id: char.character_id || "" })); setSelectedCharacterPreview(char); }}
                      className={`px-3 py-3 rounded-lg text-left transition-all ${formData.character_slug === char.slug ? "bg-violet-500/20 border border-violet-500/40" : "bg-white/5 border border-white/10 hover:bg-white/10"}`}>
                      <div className="flex items-center space-x-2">
                        <div className="w-8 h-8 rounded-full bg-slate-700 border border-slate-600 flex items-center justify-center overflow-hidden shrink-0">
                          {char.images.length > 0 ? <img src={char.images[0]} alt={char.name} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} /> : <User size={14} className="text-slate-500" />}
                        </div>
                        <div><p className="text-xs font-semibold text-slate-300">{char.name}</p><p className="text-[10px] text-slate-500">{char.party} · {char.image_count} fotos</p></div>
                      </div></button>
                  ))}
                </div>
                {selectedCharacterPreview && selectedCharacterPreview.images.length > 0 && (
                  <div className="bg-white/5 rounded-lg p-3 space-y-2">
                    <p className="text-[10px] font-bold text-slate-500">Refs de {selectedCharacterPreview.name}</p>
                    <div className="flex flex-wrap gap-2">{selectedCharacterPreview.images.slice(0, 6).map((img, i) => (
                      <div key={i} className="w-14 h-14 rounded-lg overflow-hidden border border-slate-700 bg-slate-800">
                        <img src={img} alt={`Ref ${i+1}`} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} /></div>
                    ))}</div></div>
                )}
              </div>

              <div className="space-y-2"><label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1"><Mic size={10} /><span>Voz Narrador (Speak 2.0)</span></label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button onClick={() => setFormData(p => ({ ...p, voice_id: "" }))}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all text-left ${!formData.voice_id ? "bg-violet-500/20 border border-violet-500/40 text-violet-300" : "bg-white/5 border border-white/10 text-slate-400 hover:bg-white/10"}`}>Sin voz TTS</button>
                  {voicePresets.map((v) => (
                    <button key={v.id} onClick={() => setFormData(p => ({ ...p, voice_id: v.id }))}
                      className={`px-3 py-2 rounded-lg text-left transition-all ${formData.voice_id === v.id ? "bg-violet-500/20 border border-violet-500/40" : "bg-white/5 border border-white/10 hover:bg-white/10"}`}>
                      <p className={`text-xs font-semibold ${formData.voice_id === v.id ? "text-violet-300" : "text-slate-300"}`}>{v.name}</p>
                      <p className="text-[10px] text-slate-500">{v.gender === "male" ? "M" : "F"} · {v.tone}</p></button>
                  ))}
                </div></div>

              <div className="flex justify-between">
                <button onClick={() => setWizardStep("feedback")} className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs font-semibold hover:bg-white/10"><ArrowLeft size={14} /><span>Volver</span></button>
                <button onClick={() => setWizardStep("generar")} className="flex items-center space-x-2 px-5 py-2.5 rounded-lg bg-violet-600/20 border border-violet-500/30 text-violet-300 text-xs font-semibold hover:bg-violet-600/30"><span>Siguiente: Crear Brief</span><ArrowRight size={14} /></button>
              </div>
            </div>
          )}

          {/* Step 4: Confirm & Create */}
          {wizardStep === "generar" && (
            <form onSubmit={handleCreateBrief} className="space-y-4">
              <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center space-x-2">
                  <Wand2 size={14} className="text-violet-400" /><span>Paso 4: Resumen y Crear</span>
                </h2>
                <div className="bg-white/5 rounded-lg p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div><span className="text-slate-500">Plataforma:</span> <span className="text-white font-semibold">{PLATFORMS.find(p => p.value === formData.platform)?.label}</span></div>
                    <div><span className="text-slate-500">Formato:</span> <span className="text-white font-semibold">{FORMATS.find(f => f.value === formData.format)?.label}</span></div>
                    <div><span className="text-slate-500">Duracion:</span> <span className="text-white font-semibold">{formData.duration}</span></div>
                    <div><span className="text-slate-500">Tono:</span> <span className="text-white font-semibold">{TONES.find(t => t.value === formData.tone)?.label}</span></div>
                    <div><span className="text-slate-500">Estilo:</span> <span className="text-violet-400 font-semibold">{visualStyles.find(s => s.id === formData.style_id)?.name || formData.style_id}</span></div>
                    <div><span className="text-slate-500">Camara:</span> <span className="text-cyan-400 font-semibold">{cameraPresets.find(c => c.id === formData.camera_preset)?.name || formData.camera_preset}</span></div>
                    <div><span className="text-slate-500">Movimiento:</span> <span className="text-white font-semibold">{formData.motion_strength}</span></div>
                    {formData.character_slug && <div><span className="text-slate-500">Personaje:</span> <span className="text-cyan-400 font-semibold">{characters.find(c => c.slug === formData.character_slug)?.name}</span></div>}
                    {formData.voice_id && <div><span className="text-slate-500">Voz:</span> <span className="text-violet-400 font-semibold">{voicePresets.find(v => v.id === formData.voice_id)?.name}</span></div>}
                  </div>
                  <div className="border-t border-[#1e3054] pt-3">
                    <p className="text-xs font-bold text-white">{formData.topic}</p>
                    {formData.hook && <p className="text-[11px] text-campaign-yellow mt-1">Hook: {formData.hook}</p>}
                    {formData.script && <p className="text-[11px] text-slate-400 mt-1 line-clamp-3">{formData.script}</p>}
                  </div>
                </div>
                <div className="bg-violet-500/5 border border-violet-500/15 rounded-xl p-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-violet-400 mb-1">Flujo de trabajo</p>
                  <ol className="text-xs text-slate-400 space-y-1 list-decimal list-inside">
                    <li>Brief como <span className="text-yellow-400 font-semibold">borrador</span></li>
                    <li>Revisa, edita y agrega feedback</li>
                    <li><span className="text-emerald-400 font-semibold">Aprueba</span> el guion</li>
                    <li>Genera con <span className="text-violet-400 font-semibold">Higgsfield AI</span></li>
                    <li>Descarga o re-genera</li>
                  </ol>
                </div>
                <div className="flex justify-between">
                  <button type="button" onClick={() => setWizardStep("visual")} className="flex items-center space-x-2 px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-slate-400 text-xs font-semibold hover:bg-white/10"><ArrowLeft size={14} /><span>Volver</span></button>
                  <button type="submit" disabled={creating || !formData.topic.trim()}
                    className="flex items-center space-x-2 px-6 py-2.5 rounded-lg bg-gradient-to-r from-violet-600/30 to-cyan-600/30 border border-violet-500/30 text-white text-sm font-bold hover:from-violet-600/40 hover:to-cyan-600/40 transition-all disabled:opacity-50">
                    {creating ? <Loader2 size={14} className="animate-spin" /> : <Clapperboard size={14} />}
                    <span>{creating ? "Creando..." : "Crear Brief de Video"}</span></button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ========== TAB: HISTORIAL ========== */}
      {activeTab === "historial" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wide flex items-center space-x-2">
              <BarChart3 size={14} className="text-violet-400" /><span>Generaciones Higgsfield</span>
            </h2>
            <span className="text-[10px] text-slate-500">{generations.length} generacion{generations.length !== 1 ? "es" : ""}</span>
          </div>
          {generations.length === 0 ? (
            <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-12 text-center">
              <History size={32} className="text-slate-600 mx-auto mb-3" />
              <p className="text-slate-400 text-sm">Sin generaciones registradas</p>
              <p className="text-[11px] text-slate-500 mt-1">Aprueba un guion y genera tu primer video</p>
            </div>
          ) : (
            <div className="space-y-2">
              {generations.map((gen) => {
                const statusInfo = GEN_STATUS[gen.status] || GEN_STATUS.pending;
                return (
                  <div key={gen.id} className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                        {gen.brief_platform && <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${PLATFORM_COLORS[gen.brief_platform?.toLowerCase()] ?? "bg-slate-600 text-white"}`}>{gen.brief_platform}</span>}
                        <span className={`text-xs font-semibold ${statusInfo.cls}`}>{statusInfo.label}</span>
                        {gen.aspect_ratio && <span className="text-[10px] text-slate-600">{gen.aspect_ratio}</span>}
                      </div>
                      <p className="text-sm text-white font-medium truncate">{gen.brief_topic || `Brief ${gen.brief_id}`}</p>
                      <div className="flex items-center space-x-3 text-[10px] text-slate-500">
                        <span>ID: {gen.id}</span>
                        {gen.created_at && <span>{timeAgo(gen.created_at)}</span>}
                      </div>
                      {gen.error_message && <p className="text-[11px] text-red-400 mt-1">Error: {gen.error_message}</p>}
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      {gen.status === "processing" && <Loader2 size={16} className="text-violet-400 animate-spin" />}
                      {gen.status === "completed" && gen.id && (
                        <a href={`/api/video/generated/${gen.id}/download`} download={gen.video_filename || `${gen.id}.mp4`}
                          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold hover:bg-emerald-500/20 transition-colors">
                          <Download size={11} /><span>Descargar</span></a>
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
