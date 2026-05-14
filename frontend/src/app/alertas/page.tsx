"use client";

import { Suspense, useState, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, Shield, Clock, Radio, Target,
  Newspaper, BarChart3, Search, ExternalLink, Siren,
  TrendingDown, TrendingUp, Minus, Calendar, Hash,
  MessageSquare, Twitter, Youtube, Instagram, Facebook,
  Video, Sparkles, Copy, Check, Loader2, X, ChevronRight,
  Scale, Eye, Zap, FileText, Send, Filter,
} from "lucide-react";
import type { CrisisAlert } from "@/types/whatsapp";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { apiUrl } from "@/lib/apiBase";
import { CandidateSelector, CANDIDATE_COLORS } from "@/components/redes-sociales/CandidateSelector";
import { Users } from "lucide-react";

/* ─── Config ─── */

const severityColors: Record<number, { bg: string; border: string; text: string; label: string; dot: string }> = {
  1: { bg: "bg-green-50 dark:bg-green-900/20", border: "border-green-200 dark:border-green-900/30", text: "text-green-700 dark:text-green-400", label: "Menor", dot: "bg-green-500" },
  2: { bg: "bg-blue-50 dark:bg-blue-900/20", border: "border-blue-200 dark:border-blue-900/30", text: "text-blue-700 dark:text-blue-400", label: "Bajo", dot: "bg-blue-500" },
  3: { bg: "bg-yellow-50 dark:bg-yellow-900/20", border: "border-yellow-200 dark:border-yellow-900/30", text: "text-yellow-700 dark:text-yellow-400", label: "Medio", dot: "bg-yellow-500" },
  4: { bg: "bg-orange-50 dark:bg-orange-900/20", border: "border-orange-200 dark:border-orange-900/30", text: "text-orange-700 dark:text-orange-400", label: "Alto", dot: "bg-orange-500" },
  5: { bg: "bg-red-50 dark:bg-red-900/20", border: "border-red-200 dark:border-red-900/30", text: "text-red-700 dark:text-red-400", label: "Critico", dot: "bg-red-500" },
};

const categoryConfig: Record<string, { bg: string; text: string; label: string; icon: typeof Siren; dotColor: string }> = {
  crisis:      { bg: "bg-red-50 dark:bg-red-900/20", text: "text-red-600 dark:text-red-400", label: "Crisis", icon: Siren, dotColor: "bg-red-500" },
  oportunidad: { bg: "bg-green-50 dark:bg-green-900/20", text: "text-green-600 dark:text-green-400", label: "Oportunidad", icon: Zap, dotColor: "bg-green-500" },
  mencion:     { bg: "bg-blue-50 dark:bg-blue-900/20", text: "text-blue-600 dark:text-blue-400", label: "Mencion", icon: Eye, dotColor: "bg-blue-500" },
  legal:       { bg: "bg-purple-50 dark:bg-purple-900/20", text: "text-purple-600 dark:text-purple-400", label: "Juridico", icon: Scale, dotColor: "bg-purple-500" },
  fiscal:      { bg: "bg-amber-50 dark:bg-amber-900/20", text: "text-amber-600 dark:text-amber-400", label: "Fiscal", icon: FileText, dotColor: "bg-amber-500" },
  monitor:     { bg: "bg-cyan-50 dark:bg-cyan-900/20", text: "text-cyan-600 dark:text-cyan-400", label: "Monitor", icon: BarChart3, dotColor: "bg-cyan-500" },
  tendencia:   { bg: "bg-indigo-50 dark:bg-indigo-900/20", text: "text-indigo-600 dark:text-indigo-400", label: "Tendencia", icon: TrendingUp, dotColor: "bg-indigo-500" },
  system:      { bg: "bg-slate-50 dark:bg-slate-900/20", text: "text-slate-600 dark:text-slate-400", label: "Sistema", icon: Shield, dotColor: "bg-slate-500" },
  neutral:     { bg: "bg-gray-50 dark:bg-gray-800", text: "text-gray-500 dark:text-gray-400", label: "General", icon: Newspaper, dotColor: "bg-gray-500" },
};

/* ─── Helpers ─── */

function timeAgo(ts: string): string {
  if (!ts) return "—";
  const date = new Date(ts);
  if (isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Ahora";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function cleanTitle(title: string): string {
  return title
    .replace(/^\[(CRISIS|OPORTUNIDAD|MENCION|NEUTRAL|TENDENCIA)\]\s*/i, "")
    .replace(/\*\*/g, "")
    .replace(/^#+\s*/, "")
    .trim();
}

function getCategory(alert: CrisisAlert): string {
  const title = alert.triggerMessage;
  if (title.startsWith("[CRISIS]")) return "crisis";
  if (title.startsWith("[OPORTUNIDAD]")) return "oportunidad";
  if (title.startsWith("[MENCION]")) return "mencion";
  if (title.startsWith("[TENDENCIA]")) return "tendencia";
  // Use explicit category from API if available
  const extra = alert as unknown as Record<string, unknown>;
  const apiCategory = extra.category as string;
  if (apiCategory && ["legal", "fiscal", "monitor", "crisis", "oportunidad", "mencion", "tendencia"].includes(apiCategory)) return apiCategory;
  const src = extra._source as string;
  if (src === "legal" || src === "fiscal" || src === "monitor" || src === "system") return src;
  const cat = alert.sourceGroup || "";
  if (["legal", "fiscal", "monitor", "crisis", "oportunidad", "mencion", "tendencia"].includes(cat)) return cat;
  return cat || "neutral";
}

function playAlertSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 880; osc.type = "sine"; gain.gain.value = 0.15;
    osc.start(); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.stop(ctx.currentTime + 0.5);
  } catch { /* audio not available */ }
}

/* ─── Map raw API response to CrisisAlert ─── */

function mapAlert(raw: Record<string, unknown>): CrisisAlert {
  let severity = Number(raw.severity || raw.severity_num || 3);
  if (isNaN(severity) || severity === 0) {
    const sevStr = String(raw.severity || "");
    severity = sevStr === "critical" ? 5 : sevStr === "warning" ? 3 : 2;
  }
  const mapped: CrisisAlert & { _source?: string } = {
    id: raw.id ? String(raw.id) : undefined,
    timestamp: String(raw.timestamp || raw.created_at || raw.fecha || ""),
    severity,
    sourceGroup: String(raw._source || raw.source_group || raw.sourceGroup || raw.group_jid || raw.category || ""),
    triggerMessage: String(raw.trigger_message || raw.triggerMessage || raw.title || raw.titulo || ""),
    aiAnalysis: String(raw.ai_analysis || raw.aiAnalysis || raw.message || raw.descripcion || ""),
    suggestedResponse: String(raw.suggested_response || raw.suggestedResponse || ""),
    status: raw.read ? "acknowledged" as const : (raw.status as CrisisAlert["status"]) || "new",
    keywords: (raw.keywords as string[]) || (raw.monitor_keywords as string[]) || [],
    senderName: String(raw.sender_name || raw.senderName || raw.agent_name || raw.fuente || ""),
    source_type: (raw.source_type as CrisisAlert["source_type"]) || undefined,
    source_name: raw.source_name ? String(raw.source_name) : (raw.fuente ? String(raw.fuente) : undefined),
    source_url: raw.source_url ? String(raw.source_url) : (raw.enlace ? String(raw.enlace) : undefined),
    sentiment: (raw.sentiment as CrisisAlert["sentiment"]) || undefined,
    sentiment_score: raw.sentiment_score ? Number(raw.sentiment_score) : undefined,
    entities: (raw.entities as string[]) || undefined,
    monitor_keywords: (raw.monitor_keywords as string[]) || undefined,
    monitor_score: raw.monitor_score ? Number(raw.monitor_score) : undefined,
  };
  const extra = mapped as unknown as Record<string, unknown>;
  if (raw._source) extra._source = raw._source;
  if (raw.category) extra.category = raw.category;
  return mapped;
}

/* ─── Page ─── */

export default function CentroDeAlertasPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Cargando alertas…</div>}>
      <CentroDeAlertasPageInner />
    </Suspense>
  );
}

function CentroDeAlertasPageInner() {
  const searchParams = useSearchParams();
  const queryId = searchParams.get("id") || "";
  const queryCategory = searchParams.get("category") || "";
  const queryCandidate = searchParams.get("candidate") || "";
  const [alerts, setAlerts] = useState<CrisisAlert[]>([]);
  const [modalAlert, setModalAlert] = useState<CrisisAlert | null>(null);
  const [connected, setConnected] = useState(false);
  const [monitorConnected, setMonitorConnected] = useState(false);
  const [filterCat, setFilterCat] = useState<string>("all");
  const [candidateFilter, setCandidateFilter] = useState<string[]>([]);
  const [keywordFilter, setKeywordFilter] = useState<string>("");
  const [selectedPlatform, setSelectedPlatform] = useState<string>("twitter");
  const [generatingScript, setGeneratingScript] = useState(false);
  const [generatedScript, setGeneratedScript] = useState("");
  const [generatingPost, setGeneratingPost] = useState(false);
  const [generatedPost, setGeneratedPost] = useState("");
  const [copiedText, setCopiedText] = useState(false);
  const [postRefineInput, setPostRefineInput] = useState("");
  const [refiningPost, setRefiningPost] = useState(false);
  const [scriptRefineInput, setScriptRefineInput] = useState("");
  const [refiningScript, setRefiningScript] = useState(false);

  const seenKeysRef = useRef(new Set<string>());
  const prevAlertCountRef = useRef(0);

  function alertKey(a: CrisisAlert) {
    return `${a.triggerMessage.slice(0, 60)}::${a.timestamp.slice(0, 16)}`;
  }

  function addAlertIfNew(alert: CrisisAlert): boolean {
    const key = alertKey(alert);
    if (seenKeysRef.current.has(key)) return false;
    seenKeysRef.current.add(key);
    if (seenKeysRef.current.size > 500) {
      const arr = Array.from(seenKeysRef.current);
      seenKeysRef.current = new Set(arr.slice(arr.length - 300));
    }
    setAlerts(prev => [alert, ...prev]);
    return true;
  }

  const retryRef2 = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const offsetRef = useRef(0);
  const PAGE_SIZE = 500;

  const fetchInitialAlerts = useRef(() => {
    Promise.all([
      fetch(apiUrl(`/api/alerts?limit=${PAGE_SIZE}&offset=0&days=90`)).then(r => r.json()).catch(() => ({items: []})),
      fetch(apiUrl("/api/whatsapp/alerts/history")).then(r => r.json()).catch(() => []),
    ]).then(([alertsData, waHistory]) => {
      // Backend returns {items, total, has_more} after audit fix.
      // Keep back-compat with legacy array shape.
      const stored = alertsData?.items || alertsData?.alerts || alertsData;
      if (Array.isArray(stored) && stored.length > 0) {
        const mapped = stored.map(mapAlert);
        mapped.forEach((a: CrisisAlert) => seenKeysRef.current.add(alertKey(a)));
        setAlerts(mapped);
        prevAlertCountRef.current = mapped.length;
        offsetRef.current = mapped.length;
      }
      if (alertsData?.has_more) setHasMore(true);
      if (Array.isArray(waHistory)) waHistory.map(mapAlert).forEach((a: CrisisAlert) => addAlertIfNew(a));

      const total = (Array.isArray(stored) ? stored.length : 0) + (Array.isArray(waHistory) ? waHistory.length : 0);
      if (total === 0 && retryRef2.current < 5) {
        const delay = 3000 * Math.pow(2, retryRef2.current);
        retryRef2.current += 1;
        retryTimerRef.current = setTimeout(() => fetchInitialAlerts.current(), delay);
      }
    });
  });

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const data = await fetch(apiUrl(`/api/alerts?limit=${PAGE_SIZE}&offset=${offsetRef.current}&days=90`)).then(r => r.json()).catch(() => ({items: []}));
      const stored = data?.items || [];
      if (Array.isArray(stored) && stored.length > 0) {
        const mapped = stored.map(mapAlert);
        const fresh = mapped.filter((a: CrisisAlert) => {
          const key = alertKey(a);
          if (seenKeysRef.current.has(key)) return false;
          seenKeysRef.current.add(key);
          return true;
        });
        setAlerts(prev => [...prev, ...fresh]);
        offsetRef.current += mapped.length;
      }
      setHasMore(!!data?.has_more);
    } finally {
      setLoadingMore(false);
    }
  }

  // Aplicar filtros pre-seleccionados desde la URL (deep-link desde dashboard)
  useEffect(() => {
    if (queryCategory) setFilterCat(queryCategory);
    if (queryCandidate) setCandidateFilter([queryCandidate]);
  }, [queryCategory, queryCandidate]);

  // Cuando llega ?id=X y ya están cargadas las alertas, abrir esa alerta automáticamente
  useEffect(() => {
    if (!queryId || alerts.length === 0 || modalAlert) return;
    const target = alerts.find((a) => a.id && a.id === queryId);
    if (target) setModalAlert(target);
  }, [queryId, alerts, modalAlert]);

  useEffect(() => {
    fetchInitialAlerts.current();

    const es = new EventSource(`${getSSEBaseUrl()}/api/whatsapp/alerts`);
    es.addEventListener("alert", (e) => {
      try {
        const alert = mapAlert(JSON.parse(e.data));
        if (addAlertIfNew(alert) && alert.severity >= 4) playAlertSound();
      } catch { /* ignore */ }
    });
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    const esMonitor = new EventSource(`${getSSEBaseUrl()}/api/monitor/alerts`);
    esMonitor.addEventListener("monitor_alert", (e) => {
      try {
        const alert = mapAlert(JSON.parse(e.data));
        if (addAlertIfNew(alert) && alert.severity >= 4) playAlertSound();
      } catch { /* ignore */ }
    });
    esMonitor.onopen = () => setMonitorConnected(true);
    esMonitor.onerror = () => setMonitorConnected(false);

    return () => { es.close(); esMonitor.close(); if (retryTimerRef.current) clearTimeout(retryTimerRef.current); };
  }, []);

  // Reset when modal changes
  useEffect(() => {
    setGeneratedScript(""); setGeneratedPost(""); setCopiedText(false);
  }, [modalAlert]);

  /* ─── AI generation ─── */

  async function generatePost() {
    if (!modalAlert) return;
    setGeneratingPost(true);
    setGeneratedPost("");
    const platformNames: Record<string, string> = {
      twitter: "Twitter/X (max 280 caracteres)", instagram: "Instagram (caption con emojis y hashtags)",
      facebook: "Facebook (post detallado)", youtube: "YouTube Community", tiktok: "TikTok (caption viral)",
    };
    const prompt = `Genera un post para ${platformNames[selectedPlatform]} sobre esta noticia, en tono estrategico.\n\nNoticia: ${modalAlert.triggerMessage}\nContexto: ${modalAlert.aiAnalysis.slice(0, 500)}\n\nEl post debe posicionar al candidato como lider en el tema.\n\nIMPORTANTE: NO uses herramientas. NO llames a create_draft_post. Solo responde con el texto del post listo para copiar y pegar, sin explicaciones adicionales.`;
    try {
      const sseBase = getSSEBaseUrl();
      const params = new URLSearchParams({ agent_id: "content_writer", message: prompt });
      const eventSource = new EventSource(`${sseBase}/api/chat/stream?${params}`);
      let full = "";
      eventSource.addEventListener("token", (e) => {
        full += e.data;
        setGeneratedPost(full);
      });
      eventSource.addEventListener("text", (e) => {
        full += e.data;
        setGeneratedPost(full);
      });
      await new Promise<void>((resolve, reject) => {
        eventSource.addEventListener("done", () => { eventSource.close(); resolve(); });
        eventSource.onerror = () => { eventSource.close(); if (!full) reject(new Error("SSE failed")); else resolve(); };
      });

      // Registrar en calendario de contenido para auditoria
      if (full && full !== "Error") {
        fetch(apiUrl("/api/content/register"), {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: selectedPlatform,
            content: full,
            type: "post",
            alert_title: modalAlert.triggerMessage,
            source_url: modalAlert.source_url || "",
            source_type: "alert_response",
          }),
        }).catch(() => {});
      }
    } catch { setGeneratedPost((prev) => prev || "Error de conexion"); }
    setGeneratingPost(false);
  }

  async function generateScript() {
    if (!modalAlert) return;
    setGeneratingScript(true);
    setGeneratedScript("");
    const prompt = `Genera un guion de video (30-60 seg) para TikTok/Reels. El candidato se posiciona como lider.\n\nNoticia: ${modalAlert.triggerMessage}\nContexto: ${modalAlert.aiAnalysis.slice(0, 500)}\n\nFormato:\n- HOOK (3 seg)\n- CUERPO (20-40 seg)\n- CTA (5 seg)\n- TEXTO EN PANTALLA\n- MUSICA/TONO\n\nIMPORTANTE: NO uses herramientas. Solo devuelve el guion directamente, sin explicaciones adicionales.`;
    try {
      const sseBase = getSSEBaseUrl();
      const params = new URLSearchParams({ agent_id: "video_director", message: prompt });
      const eventSource = new EventSource(`${sseBase}/api/chat/stream?${params}`);
      let full = "";
      eventSource.addEventListener("token", (e) => {
        full += e.data;
        setGeneratedScript(full);
      });
      eventSource.addEventListener("text", (e) => {
        full += e.data;
        setGeneratedScript(full);
      });
      await new Promise<void>((resolve, reject) => {
        eventSource.addEventListener("done", () => { eventSource.close(); resolve(); });
        eventSource.onerror = () => { eventSource.close(); if (!full) reject(new Error("SSE failed")); else resolve(); };
      });

      // Registrar guion en calendario de contenido
      if (full && full !== "Error") {
        fetch(apiUrl("/api/content/register"), {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: "tiktok",
            content: full,
            type: "reel",
            alert_title: modalAlert.triggerMessage,
            source_url: modalAlert.source_url || "",
            source_type: "video_script",
          }),
        }).catch(() => {});
      }
    } catch { setGeneratedScript((prev) => prev || "Error de conexion"); }
    setGeneratingScript(false);
  }

  async function copyToClipboard(text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  }

  async function refinePost() {
    if (!postRefineInput.trim() || !generatedPost) return;
    setRefiningPost(true);
    const prompt = `Aqui esta un post que generaste:\n\n"${generatedPost}"\n\nEl usuario pide este cambio: ${postRefineInput}\n\nDevuelve SOLO el post modificado, sin explicaciones.`;
    try {
      const sseBase = getSSEBaseUrl();
      const params = new URLSearchParams({ agent_id: "content_writer", message: prompt });
      const eventSource = new EventSource(`${sseBase}/api/chat/stream?${params}`);
      let full = "";
      setGeneratedPost("");
      eventSource.addEventListener("token", (e) => { full += e.data; setGeneratedPost(full); });
      eventSource.addEventListener("text", (e) => { full += e.data; setGeneratedPost(full); });
      await new Promise<void>((resolve) => {
        eventSource.addEventListener("done", () => { eventSource.close(); resolve(); });
        eventSource.onerror = () => { eventSource.close(); resolve(); };
      });
    } catch { /* keep current post */ }
    setPostRefineInput("");
    setRefiningPost(false);
  }

  async function refineScript() {
    if (!scriptRefineInput.trim() || !generatedScript) return;
    setRefiningScript(true);
    const prompt = `Aqui esta un guion de video que generaste:\n\n"${generatedScript}"\n\nEl usuario pide este cambio: ${scriptRefineInput}\n\nDevuelve SOLO el guion modificado, sin explicaciones.`;
    try {
      const sseBase = getSSEBaseUrl();
      const params = new URLSearchParams({ agent_id: "video_director", message: prompt });
      const eventSource = new EventSource(`${sseBase}/api/chat/stream?${params}`);
      let full = "";
      setGeneratedScript("");
      eventSource.addEventListener("token", (e) => { full += e.data; setGeneratedScript(full); });
      eventSource.addEventListener("text", (e) => { full += e.data; setGeneratedScript(full); });
      await new Promise<void>((resolve) => {
        eventSource.addEventListener("done", () => { eventSource.close(); resolve(); });
        eventSource.onerror = () => { eventSource.close(); resolve(); };
      });
    } catch { /* keep current script */ }
    setScriptRefineInput("");
    setRefiningScript(false);
  }

  /* ─── Derived data ─── */

  const categoryCounts: Record<string, number> = {};
  alerts.forEach(a => {
    const cat = getCategory(a);
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
  });

  const filteredByCat = filterCat === "all" ? alerts : alerts.filter(a => getCategory(a) === filterCat);
  const filteredByCand = candidateFilter.length === 0
    ? filteredByCat
    : filteredByCat.filter(a => a.entities?.some(e => candidateFilter.includes(e)));
  const filtered = !keywordFilter
    ? filteredByCand
    : filteredByCand.filter(a => {
        const kw = keywordFilter.toLowerCase();
        const inKeywords = (a.keywords || a.monitor_keywords || []).some(k => k.toLowerCase().includes(kw));
        const inText = ((a.triggerMessage || "") + " " + (a.aiAnalysis || "")).toLowerCase().includes(kw);
        return inKeywords || inText;
      });
  const sortedFiltered = [...filtered].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const criticalCount = alerts.filter(a => a.severity >= 4).length;

  // ── Dashboard analytics ──
  const severityCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const sentimentCounts = { positive: 0, negative: 0, neutral: 0, unknown: 0 };
  const sourceCounts: Record<string, number> = {};
  const dateCounts: Record<string, number> = {};

  alerts.forEach(a => {
    const sev = Math.max(1, Math.min(5, a.severity || 3));
    severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    if (a.sentiment === "positive") sentimentCounts.positive++;
    else if (a.sentiment === "negative") sentimentCounts.negative++;
    else if (a.sentiment === "neutral") sentimentCounts.neutral++;
    else sentimentCounts.unknown++;
    const src = a.source_name || a.senderName || "Desconocida";
    sourceCounts[src] = (sourceCounts[src] || 0) + 1;
    const d = new Date(a.timestamp);
    if (!isNaN(d.getTime())) {
      const dateKey = d.toLocaleDateString("es-CO", { day: "2-digit", month: "short" });
      dateCounts[dateKey] = (dateCounts[dateKey] || 0) + 1;
    }
  });

  const topSources = Object.entries(sourceCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topDates = Object.entries(dateCounts).slice(-7);
  const maxDateCount = Math.max(...topDates.map(d => d[1]), 1);

  // Donut SVG arcs
  const donutEntries = Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]);
  const donutTotal = alerts.length || 1;
  const donutHex: Record<string, string> = {
    crisis: "#ef4444", oportunidad: "#22c55e", mencion: "#3b82f6",
    legal: "#a855f7", fiscal: "#f59e0b", monitor: "#06b6d4",
    tendencia: "#6366f1", system: "#64748b", neutral: "#9ca3af",
  };
  function buildDonutArcs() {
    const arcs: { d: string; color: string; cat: string; count: number; pct: number }[] = [];
    let cum = -90;
    const R = 60, r = 38;
    donutEntries.forEach(([cat, count]) => {
      const pct = count / donutTotal;
      const ang = pct * 360;
      const s = (cum * Math.PI) / 180, e = ((cum + ang) * Math.PI) / 180;
      const la = ang > 180 ? 1 : 0;
      const x1 = 80 + R * Math.cos(s), y1 = 80 + R * Math.sin(s);
      const x2 = 80 + R * Math.cos(e), y2 = 80 + R * Math.sin(e);
      const x3 = 80 + r * Math.cos(e), y3 = 80 + r * Math.sin(e);
      const x4 = 80 + r * Math.cos(s), y4 = 80 + r * Math.sin(s);
      if (ang > 0.5) arcs.push({ d: `M${x1},${y1} A${R},${R} 0 ${la} 1 ${x2},${y2} L${x3},${y3} A${r},${r} 0 ${la} 0 ${x4},${y4} Z`, color: donutHex[cat] || "#9ca3af", cat, count, pct });
      cum += ang;
    });
    return arcs;
  }
  const donutArcs = buildDonutArcs();

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* ─── Header ─── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <Siren size={20} className="text-campaign-red" />
            Centro de Alertas
            {criticalCount > 0 && (
              <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-black bg-red-500 text-white animate-pulse">
                {criticalCount} criticas
              </span>
            )}
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            {alerts.length} alertas activas &middot; Actualización cada 30 min
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${monitorConnected ? "bg-purple-50 dark:bg-purple-900/20 text-purple-500" : "bg-gray-100 dark:bg-gray-800 text-gray-400"}`}>
            <BarChart3 size={10} className={monitorConnected ? "animate-pulse" : ""} /> Monitor
          </div>
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${connected ? "bg-green-50 dark:bg-green-900/20 text-green-500" : "bg-gray-100 dark:bg-gray-800 text-gray-400"}`}>
            <Radio size={10} className={connected ? "animate-pulse" : ""} /> WhatsApp
          </div>
          {(connected || monitorConnected) && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-green-50 dark:bg-green-900/20 text-green-500">
              <Radio size={10} className="animate-pulse" /> En vivo
            </div>
          )}
          {/* Fase 1: Export CSV */}
          <a
            href={`/api/alerts/export?days=30${filterCat !== "all" ? `&category=${filterCat}` : ""}${candidateFilter[0] ? `&candidate=${candidateFilter[0]}` : ""}`}
            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20 transition-colors"
            title="Descargar CSV con filtros aplicados"
            download
          >
            ⬇ CSV
          </a>
          <a
            href="/briefing"
            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-colors"
            title="Briefing del día"
          >
            📰 Briefing
          </a>
        </div>
      </div>

      {/* ─── Bloque unificado de Filtros ─── */}
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] divide-y divide-gray-100 dark:divide-[#1e3054]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-campaign-primary/10 text-campaign-primary border border-campaign-primary/20">
              <Filter size={12} />
            </div>
            <h2 className="text-sm font-black text-campaign-text dark:text-white tracking-tight">Filtros</h2>
            {(filterCat !== "all" || candidateFilter.length > 0 || keywordFilter) && (
              <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-campaign-primary text-white">
                {(filterCat !== "all" ? 1 : 0) + (candidateFilter.length > 0 ? 1 : 0) + (keywordFilter ? 1 : 0)} activo{((filterCat !== "all" ? 1 : 0) + (candidateFilter.length > 0 ? 1 : 0) + (keywordFilter ? 1 : 0)) > 1 ? "s" : ""}
              </span>
            )}
            <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
              · {filtered.length} de {alerts.length}
            </span>
          </div>
          {(filterCat !== "all" || candidateFilter.length > 0 || keywordFilter) && (
            <button
              onClick={() => { setFilterCat("all"); setCandidateFilter([]); setKeywordFilter(""); }}
              className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1"
            >
              <X size={10} /> Limpiar todo
            </button>
          )}
        </div>

        {/* Búsqueda por texto */}
        <div className="px-4 py-3">
          <label className="text-[10px] font-black uppercase tracking-[0.15em] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1 mb-2">
            <Search size={11} /> Buscar en título o contenido
          </label>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-campaign-text-sec/40 dark:text-slate-500" />
            <input
              type="text"
              value={keywordFilter}
              onChange={(e) => setKeywordFilter(e.target.value)}
              placeholder="Ej: corrupción, Paloma, fraude…"
              className="w-full pl-9 pr-9 py-2 rounded-xl bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-sm text-campaign-text dark:text-white placeholder:text-campaign-text-sec/40 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-campaign-primary/40 focus:border-campaign-primary/40 transition-all"
            />
            {keywordFilter && (
              <button
                onClick={() => setKeywordFilter("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md hover:bg-gray-200 dark:hover:bg-gray-700 text-campaign-text-sec dark:text-slate-400"
                aria-label="Borrar búsqueda"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Categorías */}
        <div className="px-4 py-3">
          <label className="text-[10px] font-black uppercase tracking-[0.15em] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1 mb-2">
            <BarChart3 size={11} /> Categoría
          </label>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => setFilterCat("all")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                filterCat === "all"
                  ? "bg-campaign-primary text-white shadow-md ring-2 ring-campaign-primary/30"
                  : "bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:border-campaign-primary/40 hover:bg-campaign-primary/5"
              }`}
            >
              Todas
              <span className={`ml-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${filterCat === "all" ? "bg-white/20" : "bg-gray-200 dark:bg-gray-800"}`}>
                {alerts.length}
              </span>
            </button>
            {Object.entries(categoryCounts)
              .sort((a, b) => b[1] - a[1])
              .map(([cat, count]) => {
                const conf = categoryConfig[cat] || categoryConfig.neutral;
                const CatIcon = conf.icon;
                const active = filterCat === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setFilterCat(active ? "all" : cat)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                      active
                        ? `${conf.bg} ${conf.text} shadow-md ring-2 ring-current/20`
                        : "bg-gray-50 dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:border-campaign-primary/40 hover:bg-campaign-primary/5"
                    }`}
                    title={`Filtrar por ${conf.label}`}
                  >
                    <CatIcon size={12} />
                    {conf.label}
                    <span className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${active ? "bg-white/20" : "bg-gray-200 dark:bg-gray-800"}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>

        {/* Candidatos */}
        <div className="px-4 py-3">
          <div className="flex items-center justify-between mb-2">
            <label className="text-[10px] font-black uppercase tracking-[0.15em] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1">
              <Users size={11} /> Candidato
              {candidateFilter.length > 0 && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-violet-500/15 text-violet-500 border border-violet-500/30 ml-1">
                  {candidateFilter.length}
                </span>
              )}
            </label>
            {candidateFilter.length > 0 && (
              <button
                onClick={() => setCandidateFilter([])}
                className="text-[10px] font-bold text-campaign-primary hover:underline"
              >
                Todos
              </button>
            )}
          </div>
          <CandidateSelector
            candidates={{
              paloma_valencia: "Paloma Valencia",
              clara_lopez: "Clara Lopez",
              oscar_lizcano: "Oscar Lizcano",
              raul_botero: "Raul Botero",
              miguel_uribe: "Miguel Uribe",
              sondra_macollins: "Sondra Macollins",
              ivan_cepeda: "Ivan Cepeda",
              abelardo_espriella: "Abelardo Espriella",
              claudia_lopez: "Claudia Lopez",
              sergio_fajardo: "Sergio Fajardo",
              roy_barreras: "Roy Barreras",
              pipe_cordoba: "Pipe Cordoba",
            }}
            selected={candidateFilter}
            onToggle={(id) => setCandidateFilter(prev =>
              prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
            )}
          />
        </div>
      </div>

      {/* ─── Active Filters Bar (chips removibles) ─── */}
      {(filterCat !== "all" || candidateFilter.length > 0 || keywordFilter) && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec/70 dark:text-slate-500">
            Aplicado:
          </span>
          {filterCat !== "all" && (() => {
            const conf = categoryConfig[filterCat] || categoryConfig.neutral;
            return (
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${conf.bg} ${conf.text} border border-current/20`}>
                <conf.icon size={10} /> {conf.label}
                <button onClick={() => setFilterCat("all")} className="ml-0.5 hover:opacity-70" aria-label="Quitar filtro de categoría">
                  <X size={10} />
                </button>
              </span>
            );
          })()}
          {candidateFilter.map((cid) => {
            const color = CANDIDATE_COLORS[cid] || "#8b5cf6";
            const label = cid.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
            return (
              <span
                key={cid}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border"
                style={{ backgroundColor: `${color}15`, color, borderColor: `${color}55` }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                {label}
                <button onClick={() => setCandidateFilter(prev => prev.filter(x => x !== cid))} className="ml-0.5 hover:opacity-70" aria-label={`Quitar ${label}`}>
                  <X size={10} />
                </button>
              </span>
            );
          })}
          {keywordFilter && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-campaign-primary/15 text-campaign-primary border border-campaign-primary/30">
              <Search size={10} /> &ldquo;{keywordFilter}&rdquo;
              <button onClick={() => setKeywordFilter("")} className="ml-0.5 hover:opacity-70" aria-label="Quitar búsqueda">
                <X size={10} />
              </button>
            </span>
          )}
        </div>
      )}

      {/* ─── Dashboard ─── */}
      {alerts.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

          {/* ── Donut: Alertas por Categoria ── */}
          <div className="lg:col-span-4 bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
            <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-4 flex items-center gap-1.5">
              <BarChart3 size={11} /> Alertas por Categoria
            </h3>
            <div className="flex items-center gap-4">
              {/* SVG Donut */}
              <svg viewBox="0 0 160 160" className="w-32 h-32 flex-shrink-0">
                {donutArcs.length > 0 ? donutArcs.map((arc, i) => (
                  <path key={i} d={arc.d} fill={arc.color} opacity={0.85} className="transition-opacity hover:opacity-100">
                    <title>{(categoryConfig[arc.cat] || categoryConfig.neutral).label}: {arc.count} ({Math.round(arc.pct * 100)}%)</title>
                  </path>
                )) : (
                  <circle cx="80" cy="80" r="60" fill="none" stroke="currentColor" strokeWidth="22" className="text-gray-100 dark:text-gray-800" />
                )}
                <text x="80" y="74" textAnchor="middle" className="fill-campaign-text dark:fill-white text-2xl font-black">{alerts.length}</text>
                <text x="80" y="92" textAnchor="middle" className="fill-campaign-text-sec dark:fill-slate-400 text-[10px]">alertas</text>
              </svg>
              {/* Legend */}
              <div className="space-y-1.5 min-w-0 flex-1">
                {donutEntries.slice(0, 6).map(([cat, count]) => {
                  const conf = categoryConfig[cat] || categoryConfig.neutral;
                  return (
                    <div key={cat} className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${conf.dotColor}`} />
                      <span className="text-xs text-campaign-text-sec dark:text-slate-400 truncate flex-1">{conf.label}</span>
                      <span className="text-xs font-black text-campaign-text dark:text-white">{count}</span>
                      <span className="text-[10px] text-campaign-text-sec/40 w-8 text-right">{Math.round((count / donutTotal) * 100)}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ── Severity + Sentiment cards ── */}
          <div className="lg:col-span-4 space-y-4">
            {/* Severity distribution */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
              <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                <AlertTriangle size={11} /> Distribucion por Severidad
              </h3>
              <div className="space-y-2">
                {([5, 4, 3, 2, 1] as const).map(level => {
                  const sev = severityColors[level];
                  const count = severityCounts[level] || 0;
                  const pct = alerts.length > 0 ? (count / alerts.length) * 100 : 0;
                  return (
                    <div key={level} className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${sev.dot}`} />
                      <span className={`text-[10px] font-bold w-14 ${sev.text}`}>{sev.label}</span>
                      <div className="flex-1 h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                        <div className={`h-full rounded-full ${sev.dot} transition-all`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[10px] font-black text-campaign-text dark:text-white w-6 text-right">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sentiment */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
              <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                <Target size={11} /> Sentimiento General
              </h3>
              <div className="grid grid-cols-3 gap-3">
                {([
                  { key: "negative" as const, label: "Negativo", color: "text-red-500", bg: "bg-red-50 dark:bg-red-900/20", icon: TrendingDown },
                  { key: "neutral" as const, label: "Neutral", color: "text-gray-400", bg: "bg-gray-50 dark:bg-gray-800", icon: Minus },
                  { key: "positive" as const, label: "Positivo", color: "text-green-500", bg: "bg-green-50 dark:bg-green-900/20", icon: TrendingUp },
                ]).map(s => (
                  <div key={s.key} className={`${s.bg} rounded-xl p-3 text-center`}>
                    <s.icon size={14} className={`mx-auto ${s.color} mb-1`} />
                    <div className={`text-lg font-black ${s.color}`}>{sentimentCounts[s.key]}</div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-campaign-text-sec/50">{s.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ── Top Fuentes + Timeline ── */}
          <div className="lg:col-span-4 space-y-4">
            {/* Top sources */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
              <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                <Newspaper size={11} /> Top Fuentes
              </h3>
              <div className="space-y-2">
                {topSources.length > 0 ? topSources.map(([src, count], i) => {
                  const pct = alerts.length > 0 ? (count / alerts.length) * 100 : 0;
                  return (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-[10px] text-campaign-text-sec dark:text-slate-400 truncate flex-1 min-w-0">{src}</span>
                      <div className="w-16 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden flex-shrink-0">
                        <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-[10px] font-black text-campaign-text dark:text-white w-5 text-right flex-shrink-0">{count}</span>
                    </div>
                  );
                }) : (
                  <p className="text-[10px] text-campaign-text-sec/30">Sin datos de fuentes</p>
                )}
              </div>
            </div>

            {/* Timeline by date */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
              <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                <Calendar size={11} /> Alertas por Fecha
              </h3>
              {topDates.length > 0 ? (
                <div className="flex items-end gap-1.5 h-16">
                  {topDates.map(([date, count], i) => (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1">
                      <span className="text-[9px] font-black text-campaign-text dark:text-white">{count}</span>
                      <div
                        className="w-full rounded-t-md bg-gradient-to-t from-cyan-500 to-cyan-400 dark:from-cyan-600 dark:to-cyan-400 transition-all"
                        style={{ height: `${Math.max(4, (count / maxDateCount) * 48)}px` }}
                      />
                      <span className="text-[8px] text-campaign-text-sec/40 truncate w-full text-center">{date}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[10px] text-campaign-text-sec/30">Sin datos temporales</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Alerts List ─── */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        {/* List header (solo en md+) */}
        <div className="hidden md:flex items-center justify-between px-5 py-3 border-b border-gray-100 dark:border-[#1e3054]">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 dark:text-slate-500">
            Alertas · {sortedFiltered.length} resultado{sortedFiltered.length !== 1 ? "s" : ""}
          </span>
          <span className="text-[10px] text-campaign-text-sec/50 dark:text-slate-500 flex items-center gap-1">
            Click una alerta para ver detalles <ChevronRight size={11} />
          </span>
        </div>

        {/* List rows */}
        <div className="max-h-[calc(100vh-300px)] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]/50">
          {sortedFiltered.length === 0 ? (
            <div className="p-12 text-center">
              <Shield size={32} className="mx-auto text-campaign-text-sec/20 mb-3" />
              <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin alertas que coincidan con los filtros</p>
              {(filterCat !== "all" || candidateFilter.length > 0 || keywordFilter) && (
                <button
                  onClick={() => { setFilterCat("all"); setCandidateFilter([]); setKeywordFilter(""); }}
                  className="mt-3 text-xs font-bold text-campaign-primary hover:underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          ) : sortedFiltered.map((alert, i) => {
            const sev = severityColors[alert.severity] || severityColors[3];
            const cat = getCategory(alert);
            const catConf = categoryConfig[cat] || categoryConfig.neutral;

            return (
              <button
                key={`${alert.timestamp}-${i}`}
                onClick={() => setModalAlert(alert)}
                className="group relative w-full text-left flex items-stretch gap-0 cursor-pointer hover:bg-gradient-to-r hover:from-gray-50 hover:to-transparent dark:hover:from-[#1c2a47] dark:hover:to-transparent transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-campaign-primary focus-visible:ring-inset"
                title="Click para ver detalle completo"
              >
                {/* Barra de severidad lateral (affordance vertical) */}
                <span
                  className={`shrink-0 w-1 ${sev.dot} opacity-50 group-hover:opacity-100 transition-opacity`}
                  aria-hidden
                />

                {/* Contenido */}
                <div className="flex-1 min-w-0 px-4 sm:px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center">
                  {/* Sev + Categoría (juntos) */}
                  <div className="md:col-span-2 flex flex-wrap items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${sev.bg} ${sev.text} border ${sev.border}`}>
                      Sev {alert.severity}
                    </span>
                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${catConf.bg} ${catConf.text}`}>
                      <catConf.icon size={9} />
                      {catConf.label}
                    </span>
                  </div>

                  {/* Title */}
                  <div className="md:col-span-5 min-w-0">
                    <p className="text-sm font-bold text-campaign-text dark:text-white group-hover:text-campaign-primary dark:group-hover:text-blue-400 transition-colors line-clamp-2 md:truncate">
                      {cleanTitle(alert.triggerMessage)}
                    </p>
                    <div className="md:hidden flex items-center gap-2 mt-1 text-[10px] text-campaign-text-sec/60 dark:text-slate-500">
                      <span className="flex items-center gap-1"><Clock size={9} /> {timeAgo(alert.timestamp)}</span>
                      {(alert.source_name || alert.senderName) && (
                        <span className="truncate">· {alert.source_name || alert.senderName}</span>
                      )}
                    </div>
                  </div>

                  {/* Source (desktop) */}
                  <div className="hidden md:block md:col-span-2 min-w-0">
                    <span className="text-xs text-campaign-text-sec dark:text-slate-500 truncate block">
                      {alert.source_name || alert.senderName || "—"}
                    </span>
                  </div>

                  {/* Sentiment + Candidatos */}
                  <div className="md:col-span-2 flex items-center gap-1.5 flex-wrap min-w-0">
                    {alert.sentiment && (
                      <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${
                        alert.sentiment === "positive" ? "text-green-500" :
                        alert.sentiment === "negative" ? "text-red-500" : "text-gray-400"
                      }`}>
                        {alert.sentiment === "positive" ? <TrendingUp size={9} /> :
                         alert.sentiment === "negative" ? <TrendingDown size={9} /> : <Minus size={9} />}
                        {alert.sentiment === "positive" ? "Pos" : alert.sentiment === "negative" ? "Neg" : "Neu"}
                      </span>
                    )}
                    {alert.entities && alert.entities.length > 0
                      ? alert.entities.slice(0, 2).map((eid, ei) => {
                          const color = CANDIDATE_COLORS[eid] || "#6B7280";
                          const label = eid.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
                          const isPaloma = eid === "paloma_valencia";
                          return (
                            <span
                              key={ei}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold truncate max-w-[100px] ${isPaloma ? "ring-1 ring-violet-400/50" : ""}`}
                              style={{ backgroundColor: `${color}15`, color }}
                            >
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                              {label}
                            </span>
                          );
                        })
                      : (alert.keywords || alert.monitor_keywords || []).slice(0, 2).map((kw, ki) => (
                          <span key={ki} className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-gray-100 dark:bg-gray-800 text-campaign-text-sec dark:text-slate-400 truncate max-w-[80px]">
                            {kw}
                          </span>
                        ))}
                  </div>

                  {/* Time + chevron (desktop) */}
                  <div className="hidden md:flex md:col-span-1 items-center justify-end gap-2">
                    <span className="text-[10px] text-campaign-text-sec/60 dark:text-slate-500 flex items-center gap-1 whitespace-nowrap">
                      <Clock size={9} /> {timeAgo(alert.timestamp)}
                    </span>
                  </div>
                </div>

                {/* Chevron / "Ver detalle" — affordance clara de click */}
                <div className="shrink-0 flex items-center gap-1 pr-4 sm:pr-5 text-campaign-text-sec/40 dark:text-slate-500 group-hover:text-campaign-primary transition-colors">
                  <span className="hidden md:inline text-[10px] font-bold uppercase tracking-wider opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                    Ver detalle
                  </span>
                  <ChevronRight size={16} className="group-hover:translate-x-0.5 transition-transform" />
                </div>
              </button>
            );
          })}

          {/* Load more */}
          {hasMore && filterCat === "all" && candidateFilter.length === 0 && (
            <div className="p-4 text-center border-t border-gray-100 dark:border-[#1e3054]">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="px-4 py-2 rounded-lg text-xs font-bold bg-campaign-red/10 text-campaign-red hover:bg-campaign-red/20 disabled:opacity-50 transition-colors"
              >
                {loadingMore ? "Cargando..." : `Cargar ${PAGE_SIZE} más`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ─── Modal ─── */}
      {modalAlert && (() => {
        const sev = severityColors[modalAlert.severity] || severityColors[3];
        const cat = getCategory(modalAlert);
        const catConf = categoryConfig[cat] || categoryConfig.neutral;

        return (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-10 px-4 overflow-y-auto" onClick={() => setModalAlert(null)}>
            <div className="bg-white dark:bg-[#0f1729] rounded-3xl border border-gray-200 dark:border-[#1e3054] w-full max-w-3xl shadow-2xl mb-10" onClick={e => e.stopPropagation()}>
              {/* Modal header */}
              <div className="p-6 border-b border-gray-100 dark:border-[#1e3054]">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2.5 py-1 rounded-xl text-xs font-black uppercase ${sev.bg} ${sev.text} border ${sev.border}`}>
                      SEV-{modalAlert.severity} {sev.label}
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold ${catConf.bg} ${catConf.text}`}>
                      <catConf.icon size={11} /> {catConf.label}
                    </span>
                    <span className="text-[10px] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1">
                      <Clock size={9} /> {new Date(modalAlert.timestamp).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <button onClick={() => setModalAlert(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                    <X size={18} className="text-campaign-text-sec dark:text-slate-400" />
                  </button>
                </div>
                <h2 className="text-lg font-black text-campaign-text dark:text-white leading-snug">
                  {cleanTitle(modalAlert.triggerMessage)}
                </h2>
                {modalAlert.source_name && (
                  <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1 flex items-center gap-1.5">
                    <Newspaper size={11} /> {modalAlert.source_name}
                  </p>
                )}
              </div>

              <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
                {/* ─── Drilldown chips: entidades y keywords de la alerta ─── */}
                {((modalAlert.entities && modalAlert.entities.length > 0) ||
                  ((modalAlert.keywords || modalAlert.monitor_keywords) || []).length > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
                      Ver alertas relacionadas:
                    </span>
                    {modalAlert.entities?.map((eid, ei) => {
                      const color = CANDIDATE_COLORS[eid] || "#6B7280";
                      const label = eid.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
                      return (
                        <button
                          key={`ent-${ei}`}
                          onClick={() => {
                            setCandidateFilter(prev => prev.includes(eid) ? prev : [...prev, eid]);
                            setModalAlert(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold hover:opacity-80 transition-opacity"
                          style={{ backgroundColor: `${color}15`, color }}
                          title={`Filtrar alertas por ${label}`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                          {label}
                        </button>
                      );
                    })}
                    {(modalAlert.keywords || modalAlert.monitor_keywords || []).slice(0, 6).map((kw, ki) => (
                      <button
                        key={`kw-${ki}`}
                        onClick={() => {
                          setKeywordFilter(kw);
                          setModalAlert(null);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-campaign-primary/10 text-campaign-primary hover:bg-campaign-primary/20 transition-colors"
                        title={`Filtrar alertas por ${kw}`}
                      >
                        <Hash size={9} />{kw}
                      </button>
                    ))}
                  </div>
                )}

                {/* ─── Análisis completo (visible, primero) ─── */}
                {modalAlert.aiAnalysis && (
                  <div className="bg-gray-50 dark:bg-[#162036] rounded-2xl p-5">
                    <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                      <FileText size={10} /> Analisis de inteligencia
                    </h4>
                    <div className="text-sm text-campaign-text dark:text-slate-200 leading-relaxed space-y-1.5">
                      {modalAlert.aiAnalysis.split("\n").map((line, idx) => {
                        const trimmed = line.trim();
                        if (!trimmed) return <div key={idx} className="h-1.5" />;

                        // Parse inline markdown: **bold** and *italic* and `code`
                        function renderInline(text: string) {
                          const parts: React.ReactNode[] = [];
                          let remaining = text;
                          let key = 0;
                          while (remaining.length > 0) {
                            // Bold **text**
                            const boldMatch = remaining.match(/^([\s\S]*?)\*\*(.+?)\*\*([\s\S]*)/);
                            if (boldMatch) {
                              if (boldMatch[1]) parts.push(<span key={key++}>{boldMatch[1]}</span>);
                              parts.push(<strong key={key++} className="font-bold text-campaign-text dark:text-white">{boldMatch[2]}</strong>);
                              remaining = boldMatch[3];
                              continue;
                            }
                            // Backtick `code`
                            const codeMatch = remaining.match(/^([\s\S]*?)`(.+?)`([\s\S]*)/);
                            if (codeMatch) {
                              if (codeMatch[1]) parts.push(<span key={key++}>{codeMatch[1]}</span>);
                              parts.push(<code key={key++} className="px-1 py-0.5 bg-gray-200 dark:bg-gray-700 rounded text-xs font-mono">{codeMatch[2]}</code>);
                              remaining = codeMatch[3];
                              continue;
                            }
                            parts.push(<span key={key++}>{remaining}</span>);
                            break;
                          }
                          return parts;
                        }

                        // Headers (#### → h5, ### → h4, ## → h3, # → h2)
                        const headerMatch = trimmed.match(/^(#{1,5})\s+(.*)/);
                        if (headerMatch) {
                          const level = headerMatch[1].length;
                          const content = headerMatch[2].replace(/\*\*/g, "");
                          if (level >= 4)
                            return <h5 key={idx} className="text-xs font-black uppercase tracking-wider text-campaign-primary dark:text-blue-400 mt-4 mb-1 border-b border-campaign-primary/10 dark:border-blue-900/30 pb-1">{content}</h5>;
                          if (level === 3)
                            return <h4 key={idx} className="text-sm font-black text-campaign-primary dark:text-blue-400 mt-4 mb-1">{content}</h4>;
                          if (level === 2)
                            return <h3 key={idx} className="text-sm font-black text-campaign-text dark:text-white mt-5 mb-1">{content}</h3>;
                          return <h2 key={idx} className="text-base font-black text-campaign-text dark:text-white mt-5 mb-2">{content}</h2>;
                        }

                        // Horizontal rule
                        if (trimmed === "---" || trimmed === "***")
                          return <hr key={idx} className="border-gray-200 dark:border-gray-700 my-3" />;

                        // Bullet points
                        if (trimmed.startsWith("- ") || trimmed.startsWith("* "))
                          return <div key={idx} className="flex gap-2 pl-3 py-0.5"><span className="text-campaign-primary dark:text-blue-400 shrink-0 mt-0.5">•</span><span>{renderInline(trimmed.slice(2))}</span></div>;

                        // Numbered items
                        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
                        if (numMatch)
                          return <div key={idx} className="flex gap-2 pl-3 py-0.5"><span className="text-campaign-primary dark:text-blue-400 font-bold shrink-0 text-xs min-w-[18px] mt-0.5">{numMatch[1]}.</span><span>{renderInline(numMatch[2])}</span></div>;

                        // Regular paragraph with inline formatting
                        return <p key={idx}>{renderInline(trimmed)}</p>;
                      })}
                    </div>
                  </div>
                )}

                {/* Link fuente */}
                {modalAlert.source_url && (
                  <a href={modalAlert.source_url} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-3 p-3.5 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 rounded-2xl hover:bg-blue-100 dark:hover:bg-blue-900/20 transition-all group"
                  >
                    <ExternalLink size={16} className="text-campaign-primary shrink-0" />
                    <span className="text-sm font-bold text-campaign-text dark:text-white flex-1 truncate">Leer noticia completa</span>
                    <span className="text-xs text-campaign-primary font-bold group-hover:translate-x-1 transition-transform">Abrir &rarr;</span>
                  </a>
                )}

                {/* ─── Acciones: Post + Guión lado a lado ─── */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Generar post */}
                  <div className="bg-gray-50 dark:bg-[#162036] rounded-2xl p-4">
                    <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                      <MessageSquare size={10} /> Respuesta para redes
                    </h4>
                    <div className="flex gap-1 mb-3 flex-wrap">
                      {[
                        { id: "twitter", label: "X", Icon: Twitter },
                        { id: "instagram", label: "IG", Icon: Instagram },
                        { id: "facebook", label: "FB", Icon: Facebook },
                        { id: "youtube", label: "YT", Icon: Youtube },
                        { id: "tiktok", label: "TT", Icon: Video },
                      ].map(({ id, label, Icon }) => (
                        <button key={id} onClick={() => { setSelectedPlatform(id); setGeneratedPost(""); }}
                          className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                            selectedPlatform === id ? "bg-campaign-primary text-white" : "bg-white dark:bg-gray-800 text-campaign-text-sec dark:text-slate-400"
                          }`}
                        ><Icon size={10} /> {label}</button>
                      ))}
                    </div>
                    <button onClick={generatePost} disabled={generatingPost}
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-campaign-primary to-blue-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 hover:shadow-lg transition-all disabled:opacity-50"
                    >
                      {generatingPost ? <><Loader2 size={12} className="animate-spin" /> Generando...</> : <><Sparkles size={12} /> Generar post</>}
                    </button>
                    {generatedPost && (
                      <>
                        <div className="mt-3 bg-white dark:bg-[#0f1729] rounded-xl p-3 relative border border-gray-100 dark:border-[#1e3054]">
                          <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap leading-relaxed pr-8">{generatedPost}</p>
                          <button onClick={() => copyToClipboard(generatedPost)} className="absolute top-2 right-2 p-1 rounded-md bg-gray-100 dark:bg-gray-800 hover:shadow transition-all" title="Copiar">
                            {copiedText ? <Check size={12} className="text-green-500" /> : <Copy size={12} className="text-campaign-text-sec" />}
                          </button>
                        </div>
                        {!generatingPost && (
                          <div className="mt-2 flex gap-1.5">
                            <input
                              type="text"
                              value={postRefineInput}
                              onChange={(e) => setPostRefineInput(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && !refiningPost && refinePost()}
                              placeholder="Pedir cambios... ej: hazlo mas corto, agrega datos"
                              className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-campaign-primary"
                            />
                            <button onClick={refinePost} disabled={refiningPost || !postRefineInput.trim()}
                              className="px-2.5 py-1.5 rounded-lg bg-campaign-primary text-white disabled:opacity-40 hover:bg-campaign-primary/90 transition-all"
                            >
                              {refiningPost ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Generar guión */}
                  <div className="bg-gray-50 dark:bg-[#162036] rounded-2xl p-4">
                    <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-500 mb-3 flex items-center gap-1.5">
                      <Video size={10} /> Guion de video
                    </h4>
                    <button onClick={generateScript} disabled={generatingScript}
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 hover:shadow-lg transition-all disabled:opacity-50 mt-8"
                    >
                      {generatingScript ? <><Loader2 size={12} className="animate-spin" /> Generando...</> : <><Video size={12} /> Generar guion (30-60s)</>}
                    </button>
                    {generatedScript && (
                      <>
                        <div className="mt-3 bg-white dark:bg-[#0f1729] rounded-xl p-3 relative border border-gray-100 dark:border-[#1e3054]">
                          <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap leading-relaxed pr-8">{generatedScript}</p>
                          <button onClick={() => copyToClipboard(generatedScript)} className="absolute top-2 right-2 p-1 rounded-md bg-gray-100 dark:bg-gray-800 hover:shadow transition-all" title="Copiar">
                            {copiedText ? <Check size={12} className="text-green-500" /> : <Copy size={12} className="text-campaign-text-sec" />}
                          </button>
                        </div>
                        {!generatingScript && (
                          <div className="mt-2 flex gap-1.5">
                            <input
                              type="text"
                              value={scriptRefineInput}
                              onChange={(e) => setScriptRefineInput(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && !refiningScript && refineScript()}
                              placeholder="Pedir cambios... ej: mas dramatico, agrega CTA"
                              className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#0f1729] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-1 focus:ring-purple-500"
                            />
                            <button onClick={refineScript} disabled={refiningScript || !scriptRefineInput.trim()}
                              className="px-2.5 py-1.5 rounded-lg bg-purple-500 text-white disabled:opacity-40 hover:bg-purple-600 transition-all"
                            >
                              {refiningScript ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
