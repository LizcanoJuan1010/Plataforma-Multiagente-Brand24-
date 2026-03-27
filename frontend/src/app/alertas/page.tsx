"use client";

import { useState, useEffect, useRef } from "react";
import {
  AlertTriangle, Shield, Clock, Radio, Target,
  Newspaper, BarChart3, Search, ExternalLink, Siren,
  TrendingDown, TrendingUp, Minus, Calendar, Hash,
  MessageSquare, Twitter, Youtube, Instagram, Facebook,
  Video, Sparkles, Copy, Check, Loader2, X, ChevronDown,
  Scale, Eye, Zap, FileText,
} from "lucide-react";
import type { CrisisAlert } from "@/types/whatsapp";
import { getSSEBaseUrl } from "@/lib/sseUrl";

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
  const src = (alert as unknown as Record<string, unknown>)._source as string;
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
  if (raw._source) (mapped as unknown as Record<string, unknown>)._source = raw._source;
  return mapped;
}

/* ─── Page ─── */

export default function CentroDeAlertasPage() {
  const [alerts, setAlerts] = useState<CrisisAlert[]>([]);
  const [modalAlert, setModalAlert] = useState<CrisisAlert | null>(null);
  const [connected, setConnected] = useState(false);
  const [monitorConnected, setMonitorConnected] = useState(false);
  const [filterCat, setFilterCat] = useState<string>("all");
  const [selectedPlatform, setSelectedPlatform] = useState<string>("twitter");
  const [generatingScript, setGeneratingScript] = useState(false);
  const [generatedScript, setGeneratedScript] = useState("");
  const [generatingPost, setGeneratingPost] = useState(false);
  const [generatedPost, setGeneratedPost] = useState("");
  const [copiedText, setCopiedText] = useState(false);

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

  useEffect(() => {
    fetch("/api/alerts?limit=100")
      .then(r => r.json())
      .then(data => {
        const stored = data.alerts || data;
        if (Array.isArray(stored) && stored.length > 0) {
          const mapped = stored.map(mapAlert);
          mapped.forEach((a: CrisisAlert) => seenKeysRef.current.add(alertKey(a)));
          setAlerts(mapped);
          prevAlertCountRef.current = mapped.length;
        }
      })
      .catch(() => {});

    fetch("/api/whatsapp/alerts/history")
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) data.map(mapAlert).forEach((a: CrisisAlert) => addAlertIfNew(a)); })
      .catch(() => {});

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

    return () => { es.close(); esMonitor.close(); };
  }, []);

  // Reset when modal changes
  useEffect(() => {
    setGeneratedScript(""); setGeneratedPost(""); setCopiedText(false);
  }, [modalAlert]);

  /* ─── AI generation ─── */

  async function generatePost() {
    if (!modalAlert) return;
    setGeneratingPost(true);
    const platformNames: Record<string, string> = {
      twitter: "Twitter/X (max 280 caracteres)", instagram: "Instagram (caption con emojis y hashtags)",
      facebook: "Facebook (post detallado)", youtube: "YouTube Community", tiktok: "TikTok (caption viral)",
    };
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: "content_writer",
          message: `Genera un post para ${platformNames[selectedPlatform]} sobre esta noticia, en la voz de Paloma Valencia.\n\nNoticia: ${modalAlert.triggerMessage}\nContexto: ${modalAlert.aiAnalysis.slice(0, 500)}\n\nEl post debe posicionar a Paloma como lider en el tema. Incluye #ConFirmezaYCorazon. Solo devuelve el post.`,
        }),
      });
      const data = await res.json();
      const postContent = data.response || "Error";
      setGeneratedPost(postContent);

      // Registrar en calendario de contenido para auditoria
      if (postContent && postContent !== "Error") {
        fetch("/api/content/register", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: selectedPlatform,
            content: postContent,
            type: "post",
            alert_title: modalAlert.triggerMessage,
            source_url: modalAlert.source_url || "",
            source_type: "alert_response",
          }),
        }).catch(() => {});
      }
    } catch { setGeneratedPost("Error de conexion"); }
    setGeneratingPost(false);
  }

  async function generateScript() {
    if (!modalAlert) return;
    setGeneratingScript(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: "video_director",
          message: `Genera un guion de video (30-60 seg) para TikTok/Reels. Paloma Valencia se posiciona como lider.\n\nNoticia: ${modalAlert.triggerMessage}\nContexto: ${modalAlert.aiAnalysis.slice(0, 500)}\n\nFormato:\n- HOOK (3 seg)\n- CUERPO (20-40 seg)\n- CTA (5 seg)\n- TEXTO EN PANTALLA\n- MUSICA/TONO`,
        }),
      });
      const data = await res.json();
      const scriptContent = data.response || "Error";
      setGeneratedScript(scriptContent);

      // Registrar guion en calendario de contenido
      if (scriptContent && scriptContent !== "Error") {
        fetch("/api/content/register", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: "tiktok",
            content: scriptContent,
            type: "reel",
            alert_title: modalAlert.triggerMessage,
            source_url: modalAlert.source_url || "",
            source_type: "video_script",
          }),
        }).catch(() => {});
      }
    } catch { setGeneratedScript("Error de conexion"); }
    setGeneratingScript(false);
  }

  async function copyToClipboard(text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  }

  /* ─── Derived data ─── */

  const categoryCounts: Record<string, number> = {};
  alerts.forEach(a => {
    const cat = getCategory(a);
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
  });

  const filtered = filterCat === "all" ? alerts : alerts.filter(a => getCategory(a) === filterCat);
  const sortedFiltered = [...filtered].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const criticalCount = alerts.filter(a => a.severity >= 4).length;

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
        </div>
      </div>

      {/* ─── Category Counters ─── */}
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => setFilterCat("all")}
          className={`px-3 py-2 rounded-xl text-xs font-bold transition-all ${
            filterCat === "all"
              ? "bg-campaign-primary text-white shadow-md"
              : "bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:border-campaign-primary/30"
          }`}
        >
          Todas ({alerts.length})
        </button>
        {Object.entries(categoryCounts)
          .sort((a, b) => b[1] - a[1])
          .map(([cat, count]) => {
            const conf = categoryConfig[cat] || categoryConfig.neutral;
            const CatIcon = conf.icon;
            return (
              <button
                key={cat}
                onClick={() => setFilterCat(filterCat === cat ? "all" : cat)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                  filterCat === cat
                    ? `${conf.bg} ${conf.text} shadow-md ring-1 ring-current/20`
                    : "bg-white dark:bg-[#162036] border border-gray-100 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:border-campaign-primary/30"
                }`}
              >
                <CatIcon size={12} />
                {conf.label}
                <span className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-black ${filterCat === cat ? "bg-white/20" : "bg-gray-100 dark:bg-gray-800"}`}>
                  {count}
                </span>
              </button>
            );
          })}
      </div>

      {/* ─── Alerts Table ─── */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
        {/* Table header */}
        <div className="grid grid-cols-12 gap-2 px-5 py-3 border-b border-gray-100 dark:border-[#1e3054] text-[10px] font-black uppercase tracking-[0.2em] text-campaign-text-sec/50 dark:text-slate-600">
          <div className="col-span-1">Sev</div>
          <div className="col-span-2">Tipo</div>
          <div className="col-span-5">Titulo</div>
          <div className="col-span-2">Fuente</div>
          <div className="col-span-2 text-right">Tiempo</div>
        </div>

        {/* Table rows */}
        <div className="max-h-[calc(100vh-300px)] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]/50">
          {sortedFiltered.length === 0 ? (
            <div className="p-12 text-center">
              <Shield size={32} className="mx-auto text-campaign-text-sec/20 mb-3" />
              <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin alertas en esta categoría</p>
            </div>
          ) : sortedFiltered.map((alert, i) => {
            const sev = severityColors[alert.severity] || severityColors[3];
            const cat = getCategory(alert);
            const catConf = categoryConfig[cat] || categoryConfig.neutral;

            return (
              <button
                key={`${alert.timestamp}-${i}`}
                onClick={() => setModalAlert(alert)}
                className="w-full text-left grid grid-cols-12 gap-2 px-5 py-3.5 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors items-center"
              >
                {/* Severity */}
                <div className="col-span-1 flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${sev.dot}`} />
                  <span className={`text-[10px] font-black ${sev.text}`}>{alert.severity}</span>
                </div>

                {/* Category */}
                <div className="col-span-2">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold ${catConf.bg} ${catConf.text}`}>
                    <catConf.icon size={9} />
                    {catConf.label}
                  </span>
                </div>

                {/* Title */}
                <div className="col-span-5">
                  <p className="text-sm font-bold text-campaign-text dark:text-white truncate">
                    {cleanTitle(alert.triggerMessage)}
                  </p>
                </div>

                {/* Source */}
                <div className="col-span-2">
                  <span className="text-xs text-campaign-text-sec dark:text-slate-500 truncate block">
                    {alert.source_name || alert.senderName || "—"}
                  </span>
                </div>

                {/* Time */}
                <div className="col-span-2 text-right">
                  <span className="text-[10px] text-campaign-text-sec/60 dark:text-slate-500 flex items-center gap-1 justify-end">
                    <Clock size={9} /> {timeAgo(alert.timestamp)}
                  </span>
                </div>
              </button>
            );
          })}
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
                      <div className="mt-3 bg-white dark:bg-[#0f1729] rounded-xl p-3 relative border border-gray-100 dark:border-[#1e3054]">
                        <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap leading-relaxed pr-8">{generatedPost}</p>
                        <button onClick={() => copyToClipboard(generatedPost)} className="absolute top-2 right-2 p-1 rounded-md bg-gray-100 dark:bg-gray-800 hover:shadow transition-all" title="Copiar">
                          {copiedText ? <Check size={12} className="text-green-500" /> : <Copy size={12} className="text-campaign-text-sec" />}
                        </button>
                      </div>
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
                      <div className="mt-3 bg-white dark:bg-[#0f1729] rounded-xl p-3 relative border border-gray-100 dark:border-[#1e3054]">
                        <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap leading-relaxed pr-8">{generatedScript}</p>
                        <button onClick={() => copyToClipboard(generatedScript)} className="absolute top-2 right-2 p-1 rounded-md bg-gray-100 dark:bg-gray-800 hover:shadow transition-all" title="Copiar">
                          {copiedText ? <Check size={12} className="text-green-500" /> : <Copy size={12} className="text-campaign-text-sec" />}
                        </button>
                      </div>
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
