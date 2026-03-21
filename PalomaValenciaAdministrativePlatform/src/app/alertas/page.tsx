"use client";

import { useState, useEffect, useRef } from "react";
import {
  AlertTriangle, Shield, Clock, Radio, Target,
  Newspaper, BarChart3, Search, ExternalLink, Siren,
  TrendingDown, TrendingUp, Minus, Calendar, Hash,
} from "lucide-react";
import type { CrisisAlert } from "@/types/whatsapp";
import { getSSEBaseUrl } from "@/lib/sseUrl";

const severityColors: Record<number, { bg: string; border: string; text: string; label: string; dot: string }> = {
  1: { bg: "bg-green-50 dark:bg-green-900/20", border: "border-green-200 dark:border-green-900/30", text: "text-green-700 dark:text-green-400", label: "Menor", dot: "bg-green-500" },
  2: { bg: "bg-blue-50 dark:bg-blue-900/20", border: "border-blue-200 dark:border-blue-900/30", text: "text-blue-700 dark:text-blue-400", label: "Bajo", dot: "bg-blue-500" },
  3: { bg: "bg-yellow-50 dark:bg-yellow-900/20", border: "border-yellow-200 dark:border-yellow-900/30", text: "text-yellow-700 dark:text-yellow-400", label: "Medio", dot: "bg-yellow-500" },
  4: { bg: "bg-orange-50 dark:bg-orange-900/20", border: "border-orange-200 dark:border-orange-900/30", text: "text-orange-700 dark:text-orange-400", label: "Alto", dot: "bg-orange-500" },
  5: { bg: "bg-red-50 dark:bg-red-900/20", border: "border-red-200 dark:border-red-900/30", text: "text-red-700 dark:text-red-400", label: "Critico", dot: "bg-red-500" },
};

const sentimentConfig: Record<string, { bg: string; text: string; label: string; Icon: typeof TrendingDown }> = {
  negative: { bg: "bg-red-100 dark:bg-red-900/30", text: "text-red-600 dark:text-red-400", label: "Negativo", Icon: TrendingDown },
  positive: { bg: "bg-green-100 dark:bg-green-900/30", text: "text-green-600 dark:text-green-400", label: "Positivo", Icon: TrendingUp },
  neutral: { bg: "bg-gray-100 dark:bg-gray-800", text: "text-gray-500 dark:text-gray-400", label: "Neutro", Icon: Minus },
};

const sourceIcons: Record<string, typeof Newspaper> = {
  rss: Newspaper,
  trends: BarChart3,
  web_search: Search,
};

const sourceLabels: Record<string, string> = {
  rss: "Feed RSS",
  trends: "Tendencias",
  web_search: "Busqueda Web",
};

const categoryConfig: Record<string, { bg: string; text: string; label: string }> = {
  crisis: { bg: "bg-red-50 dark:bg-red-900/20", text: "text-red-600 dark:text-red-400", label: "Crisis" },
  oportunidad: { bg: "bg-green-50 dark:bg-green-900/20", text: "text-green-600 dark:text-green-400", label: "Oportunidad" },
  mencion: { bg: "bg-blue-50 dark:bg-blue-900/20", text: "text-blue-600 dark:text-blue-400", label: "Mencion" },
  neutral: { bg: "bg-gray-50 dark:bg-gray-800", text: "text-gray-500 dark:text-gray-400", label: "Neutral" },
};

/** Parse the structured message field from monitor alerts to extract sections */
function parseAlertMessage(message: string): {
  summary: string;
  action: string;
  sourceName: string;
  sentiment: string;
  url: string;
  entities: string;
} {
  const lines = message.split("\n").filter(l => l.trim());
  let summary = "";
  let action = "";
  let sourceName = "";
  let sentiment = "";
  let url = "";
  let entities = "";

  for (const line of lines) {
    const stripped = line.replace(/\*\*/g, "").trim();
    if (stripped.startsWith("Accion recomendada:")) {
      action = stripped.replace("Accion recomendada:", "").trim();
    } else if (stripped.startsWith("Fuente:")) {
      sourceName = stripped.replace("Fuente:", "").trim();
    } else if (stripped.startsWith("Sentimiento:")) {
      sentiment = stripped.replace("Sentimiento:", "").trim();
    } else if (stripped.startsWith("URL:")) {
      url = stripped.replace("URL:", "").trim();
    } else if (stripped.startsWith("Entidades:")) {
      entities = stripped.replace("Entidades:", "").trim();
    } else if (!summary && stripped.length > 0) {
      summary = stripped;
    }
  }

  return { summary, action, sourceName, sentiment, url, entities };
}

function playAlertSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    osc.type = "sine";
    gain.gain.value = 0.15;
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.stop(ctx.currentTime + 0.5);
  } catch { /* audio not available */ }
}

function timeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Ahora";
  if (mins < 60) return `Hace ${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hace ${hrs}h`;
  return `Hace ${Math.floor(hrs / 24)}d`;
}

export default function CentroDeAlertasPage() {
  const [alerts, setAlerts] = useState<CrisisAlert[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<CrisisAlert | null>(null);
  const [connected, setConnected] = useState(false);
  const [monitorConnected, setMonitorConnected] = useState(false);
  const prevAlertCountRef = useRef(0);

  const seenKeysRef = useRef(new Set<string>());
  function alertKey(a: CrisisAlert): string {
    return `${a.timestamp}|${a.triggerMessage.slice(0, 60)}`;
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
    // Load stored alerts from the main alerts API (same source as Topbar)
    fetch("/api/alerts?limit=50")
      .then(r => r.json())
      .then(data => {
        const stored = data.alerts || data;
        if (Array.isArray(stored) && stored.length > 0) {
          const mapped = stored.map(mapAlert);
          mapped.forEach(a => seenKeysRef.current.add(alertKey(a)));
          setAlerts(mapped);
          prevAlertCountRef.current = mapped.length;
        }
      })
      .catch(() => {});

    // Also try WhatsApp crisis history (may have additional alerts)
    fetch("/api/whatsapp/alerts/history")
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data) && data.length > 0) {
          data.map(mapAlert).forEach(a => addAlertIfNew(a));
        }
      })
      .catch(() => {});

    const es = new EventSource(`${getSSEBaseUrl()}/api/whatsapp/alerts`);
    es.addEventListener("alert", (e) => {
      try {
        const alert = mapAlert(JSON.parse(e.data));
        const isNew = addAlertIfNew(alert);
        if (isNew && alert.severity >= 4) playAlertSound();
      } catch (err) { console.warn("[CentroAlertas] SSE parse error:", err); }
    });
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    const esMonitor = new EventSource(`${getSSEBaseUrl()}/api/monitor/alerts`);
    esMonitor.addEventListener("monitor_alert", (e) => {
      try {
        const raw = JSON.parse(e.data);
        const alert = mapAlert(raw);
        const isNew = addAlertIfNew(alert);
        const sevNum = raw.severity_num ?? alert.severity;
        if (isNew && sevNum >= 4) playAlertSound();
      } catch (err) { console.warn("[CentroAlertas] SSE parse error:", err); }
    });
    esMonitor.onopen = () => setMonitorConnected(true);
    esMonitor.onerror = () => setMonitorConnected(false);

    return () => {
      es.close();
      esMonitor.close();
    };
  }, []);

  function mapAlert(raw: Record<string, unknown>): CrisisAlert {
    let severity = Number(raw.severity || raw.severity_num || 3);
    if (isNaN(severity) || severity === 0) {
      const sevStr = String(raw.severity || "");
      severity = sevStr === "critical" ? 5 : sevStr === "warning" ? 3 : 2;
    }

    return {
      timestamp: String(raw.timestamp || ""),
      severity,
      sourceGroup: String(raw.source_group || raw.sourceGroup || raw.group_jid || raw.category || ""),
      triggerMessage: String(raw.trigger_message || raw.triggerMessage || raw.title || ""),
      aiAnalysis: String(raw.ai_analysis || raw.aiAnalysis || raw.message || ""),
      suggestedResponse: String(raw.suggested_response || raw.suggestedResponse || ""),
      status: (raw.status as CrisisAlert["status"]) || "new",
      keywords: (raw.keywords as string[]) || (raw.monitor_keywords as string[]) || [],
      senderName: String(raw.sender_name || raw.senderName || raw.agent_name || ""),
      source_type: (raw.source_type as CrisisAlert["source_type"]) || undefined,
      source_name: raw.source_name ? String(raw.source_name) : undefined,
      source_url: raw.source_url ? String(raw.source_url) : undefined,
      sentiment: (raw.sentiment as CrisisAlert["sentiment"]) || undefined,
      sentiment_score: raw.sentiment_score ? Number(raw.sentiment_score) : undefined,
      entities: (raw.entities as string[]) || undefined,
      monitor_keywords: (raw.monitor_keywords as string[]) || undefined,
      monitor_score: raw.monitor_score ? Number(raw.monitor_score) : undefined,
    };
  }

  // Derive category from triggerMessage prefix
  function getCategory(alert: CrisisAlert): string {
    const title = alert.triggerMessage;
    if (title.startsWith("[CRISIS]")) return "crisis";
    if (title.startsWith("[OPORTUNIDAD]")) return "oportunidad";
    if (title.startsWith("[MENCION]")) return "mencion";
    return alert.sourceGroup || "neutral";
  }

  // Clean title removing category prefix
  function cleanTitle(title: string): string {
    return title.replace(/^\[(CRISIS|OPORTUNIDAD|MENCION|NEUTRAL)\]\s*/i, "").trim();
  }

  const selectedParsed = selectedAlert ? parseAlertMessage(selectedAlert.aiAnalysis) : null;
  const selectedCategory = selectedAlert ? getCategory(selectedAlert) : "";
  const selectedCatConfig = categoryConfig[selectedCategory] || categoryConfig.neutral;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <Siren size={20} className="text-campaign-red" />
            Centro de Alertas
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Centro de inteligencia y respuesta a crisis en tiempo real
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold ${
            monitorConnected
              ? "bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400"
              : "bg-gray-50 dark:bg-gray-900/20 text-gray-400"
          }`}>
            <BarChart3 size={12} className={monitorConnected ? "animate-pulse" : ""} />
            Monitor
          </div>
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold ${
            connected ? "bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"
          }`}>
            <Radio size={12} className={connected ? "animate-pulse" : ""} />
            {connected ? "En vivo" : "Desconectado"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ─── Alert Feed (Left Panel) ─── */}
        <div className="lg:col-span-4 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          <div className="p-4 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500">
              Alertas ({alerts.length})
            </h3>
          </div>
          <div className="max-h-[calc(100vh-220px)] overflow-y-auto divide-y divide-gray-50 dark:divide-[#1e3054]">
            {alerts.length === 0 ? (
              <div className="p-8 text-center">
                <Shield size={32} className="mx-auto text-campaign-text-sec/30 mb-3" />
                <p className="text-sm text-campaign-text-sec dark:text-slate-400">Sin alertas activas</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                  El sistema monitorea noticias, tendencias y WhatsApp
                </p>
              </div>
            ) : alerts.map((alert, i) => {
              const sev = severityColors[alert.severity] || severityColors[3];
              const SourceIcon = sourceIcons[alert.source_type || ""] || null;
              const sentChip = alert.sentiment ? sentimentConfig[alert.sentiment] : null;
              const cat = getCategory(alert);
              const catConf = categoryConfig[cat] || categoryConfig.neutral;

              return (
                <button
                  key={`${alert.timestamp}-${i}`}
                  onClick={() => setSelectedAlert(alert)}
                  className={`w-full text-left p-4 hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors animate-fade-in-up ${
                    selectedAlert === alert ? "bg-gray-50 dark:bg-[#1c2a47] border-l-2 border-l-campaign-primary" : "border-l-2 border-l-transparent"
                  }`}
                >
                  {/* Top meta row */}
                  <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${sev.dot}`} />
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${sev.bg} ${sev.text}`}>
                      SEV-{alert.severity}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${catConf.bg} ${catConf.text}`}>
                      {catConf.label}
                    </span>
                    {sentChip && (
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${sentChip.bg} ${sentChip.text}`}>
                        {sentChip.label}
                      </span>
                    )}
                    <span className="text-[10px] text-campaign-text-sec/50 dark:text-slate-500 flex items-center gap-1 ml-auto shrink-0">
                      <Clock size={9} />
                      {timeAgo(alert.timestamp)}
                    </span>
                  </div>

                  {/* Title */}
                  <p className="text-sm font-bold text-campaign-text dark:text-white line-clamp-2 mb-1.5">
                    {cleanTitle(alert.triggerMessage)}
                  </p>

                  {/* Source */}
                  {(SourceIcon || alert.source_name) && (
                    <div className="flex items-center gap-1.5 text-[10px] text-campaign-text-sec/60 dark:text-slate-500 mb-1.5">
                      {SourceIcon && <SourceIcon size={10} />}
                      <span>{alert.source_name || sourceLabels[alert.source_type || ""]}</span>
                    </div>
                  )}

                  {/* Entities / Keywords */}
                  {alert.entities && alert.entities.length > 0 ? (
                    <div className="flex gap-1 flex-wrap">
                      {alert.entities.slice(0, 3).map(ent => (
                        <span key={ent} className="text-[10px] px-1.5 py-0.5 bg-campaign-primary/10 dark:bg-campaign-primary/20 text-campaign-primary dark:text-blue-300 rounded-full">
                          {ent}
                        </span>
                      ))}
                    </div>
                  ) : alert.keywords && alert.keywords.length > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {alert.keywords.slice(0, 3).map(kw => (
                        <span key={kw} className="text-[10px] px-1.5 py-0.5 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-full">
                          {kw}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ─── Alert Detail (Right Panel) ─── */}
        <div className="lg:col-span-8">
          {selectedAlert && selectedParsed ? (() => {
            const sev = severityColors[selectedAlert.severity] || severityColors[3];
            const sentConf = selectedAlert.sentiment ? sentimentConfig[selectedAlert.sentiment] : null;
            const SourceIcon = sourceIcons[selectedAlert.source_type || ""] || Newspaper;

            return (
              <div className="space-y-4 animate-fade-in">
                {/* ── Header Card ── */}
                <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
                  {/* Badges row */}
                  <div className="flex items-center gap-2 mb-4 flex-wrap">
                    <span className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase ${sev.bg} ${sev.text} border ${sev.border}`}>
                      SEV-{selectedAlert.severity} {sev.label}
                    </span>
                    <span className={`px-3 py-1.5 rounded-xl text-xs font-bold ${selectedCatConfig.bg} ${selectedCatConfig.text}`}>
                      {selectedCatConfig.label}
                    </span>
                    {sentConf && (
                      <span className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${sentConf.bg} ${sentConf.text}`}>
                        <sentConf.Icon size={12} />
                        {sentConf.label}
                        {selectedAlert.sentiment_score !== undefined && (
                          <span className="opacity-60">({selectedAlert.sentiment_score.toFixed(2)})</span>
                        )}
                      </span>
                    )}
                    <div className="ml-auto flex items-center gap-2 text-xs text-campaign-text-sec dark:text-slate-400">
                      <Calendar size={12} />
                      {new Date(selectedAlert.timestamp).toLocaleString("es-CO", {
                        weekday: "short", day: "numeric", month: "short",
                        hour: "2-digit", minute: "2-digit",
                      })}
                    </div>
                  </div>

                  {/* Title */}
                  <h2 className="text-lg font-black text-campaign-text dark:text-white leading-snug mb-2">
                    {cleanTitle(selectedAlert.triggerMessage)}
                  </h2>

                  {/* Source line */}
                  <div className="flex items-center gap-2 text-sm text-campaign-text-sec dark:text-slate-400">
                    <SourceIcon size={14} />
                    <span>{selectedAlert.source_name || sourceLabels[selectedAlert.source_type || ""] || selectedAlert.senderName}</span>
                    {selectedAlert.source_type && (
                      <span className="text-xs px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                        {sourceLabels[selectedAlert.source_type]}
                      </span>
                    )}
                  </div>
                </div>

                {/* ── Main Content Grid ── */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

                  {/* Resumen de hechos */}
                  <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-5">
                    <h4 className="text-xs font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 dark:text-slate-500 mb-3 flex items-center gap-2">
                      <AlertTriangle size={12} />
                      Resumen de hechos
                    </h4>
                    <p className="text-sm text-campaign-text dark:text-white leading-relaxed">
                      {selectedParsed.summary || selectedAlert.aiAnalysis.split("\n")[0]}
                    </p>
                  </div>

                  {/* Accion recomendada */}
                  {selectedParsed.action && (
                    <div className="bg-gradient-to-br from-green-50 to-emerald-50/50 dark:from-green-900/10 dark:to-emerald-900/10 rounded-3xl border border-green-200 dark:border-green-900/30 p-5">
                      <h4 className="text-xs font-black uppercase tracking-[0.2em] text-green-700 dark:text-green-400 mb-3 flex items-center gap-2">
                        <Target size={12} />
                        Accion recomendada
                      </h4>
                      <p className="text-sm font-bold text-green-800 dark:text-green-300 leading-relaxed">
                        {selectedParsed.action}
                      </p>
                    </div>
                  )}
                </div>

                {/* ── Source Link Card ── */}
                {(selectedAlert.source_url || selectedParsed.url) && (
                  <a
                    href={selectedAlert.source_url || selectedParsed.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-4 w-full p-5 bg-gradient-to-r from-blue-50 to-indigo-50/50 dark:from-blue-900/10 dark:to-indigo-900/10 border border-blue-200 dark:border-blue-900/30 rounded-3xl hover:from-blue-100 hover:to-indigo-100/50 dark:hover:from-blue-900/20 dark:hover:to-indigo-900/20 transition-all group"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                      <ExternalLink size={20} className="text-campaign-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black text-campaign-text dark:text-white">Leer noticia completa</p>
                      <p className="text-xs text-campaign-text-sec dark:text-slate-400 truncate">
                        {selectedAlert.source_name || selectedParsed.sourceName || "Fuente original"}
                        {" · "}
                        {(selectedAlert.source_url || selectedParsed.url).replace(/https?:\/\/(www\.)?/, "").split("/")[0]}
                      </p>
                    </div>
                    <span className="text-sm text-campaign-primary font-black shrink-0 group-hover:translate-x-1 transition-transform">
                      Abrir &rarr;
                    </span>
                  </a>
                )}

                {/* ── Intelligence Metadata ── */}
                <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-5">
                  <h4 className="text-xs font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
                    Inteligencia del monitor
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {/* Entities */}
                    {((selectedAlert.entities && selectedAlert.entities.length > 0) || selectedParsed.entities) && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec/50 dark:text-slate-500 mb-2 flex items-center gap-1">
                          <Hash size={10} /> Entidades detectadas
                        </p>
                        <div className="flex gap-1.5 flex-wrap">
                          {(selectedAlert.entities || selectedParsed.entities.split(",").map(e => e.trim()).filter(Boolean)).map(ent => (
                            <span key={ent} className="text-xs px-2.5 py-1 bg-campaign-primary/10 dark:bg-campaign-primary/20 text-campaign-primary dark:text-blue-300 rounded-lg font-bold">
                              {ent}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Monitor Keywords */}
                    {selectedAlert.monitor_keywords && selectedAlert.monitor_keywords.length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec/50 dark:text-slate-500 mb-2 flex items-center gap-1">
                          <Search size={10} /> Keywords de monitoreo
                        </p>
                        <div className="flex gap-1.5 flex-wrap">
                          {selectedAlert.monitor_keywords.map(kw => (
                            <span key={kw} className="text-xs px-2.5 py-1 bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 rounded-lg font-bold">
                              {kw}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Score */}
                    {selectedAlert.monitor_score !== undefined && selectedAlert.monitor_score > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec/50 dark:text-slate-500 mb-2">
                          Score de relevancia
                        </p>
                        <div className="flex items-center gap-3">
                          <div className="text-2xl font-black text-campaign-text dark:text-white">
                            {selectedAlert.monitor_score.toFixed(1)}
                          </div>
                          <div className="flex-1">
                            <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  selectedAlert.monitor_score >= 7 ? "bg-red-500" :
                                  selectedAlert.monitor_score >= 5 ? "bg-orange-500" :
                                  "bg-blue-500"
                                }`}
                                style={{ width: `${Math.min(100, (selectedAlert.monitor_score / 10) * 100)}%` }}
                              />
                            </div>
                            <p className="text-[10px] text-campaign-text-sec/50 dark:text-slate-500 mt-1">
                              {selectedAlert.monitor_score >= 7 ? "Alta relevancia" :
                               selectedAlert.monitor_score >= 5 ? "Media relevancia" : "Baja relevancia"}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* ── Full AI Analysis (collapsible detail) ── */}
                {selectedAlert.aiAnalysis && (
                  <details className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden group">
                    <summary className="p-5 cursor-pointer hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-colors flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-[0.2em] text-campaign-text-sec/60 dark:text-slate-500">
                        Analisis completo del agente
                      </h4>
                      <span className="text-xs text-campaign-text-sec/40 dark:text-slate-600 group-open:rotate-180 transition-transform">&#9660;</span>
                    </summary>
                    <div className="px-5 pb-5 border-t border-gray-50 dark:border-[#1e3054]">
                      <div className="mt-4 bg-gray-50 dark:bg-[#0f1729] rounded-2xl p-4">
                        <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap leading-relaxed">
                          {selectedAlert.aiAnalysis}
                        </p>
                      </div>
                    </div>
                  </details>
                )}
              </div>
            );
          })() : (
            <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] flex items-center justify-center min-h-[500px]">
              <div className="text-center">
                <Siren size={48} className="mx-auto text-campaign-text-sec/20 mb-4" />
                <p className="text-campaign-text-sec dark:text-slate-400 font-bold">Selecciona una alerta</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-500 mt-1">para ver el informe detallado</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
