"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { PageTransition } from "@/components/motion/PageTransition";
import { AnimatedCard } from "@/components/motion/AnimatedCard";
import {
  FileText, Download, RefreshCw, Clock, Settings,
  CircleDot, ChevronRight, Send, Calendar, Sparkles,
  TrendingUp, AlertTriangle, Shield, Eye, Radio,
  CheckCircle, ArrowDown, Mail
} from "lucide-react";
import Link from "next/link";

interface BriefData {
  semaforo?: string;
  resumen_ejecutivo?: string;
  dias_para_eleccion?: number;
  fase_actual?: { name: string; alert_threshold: string };
  fecha_generacion?: string;
  top_noticias?: { titulo: string; fuente: string; sentimiento: string; relevancia: string }[];
  alertas_activas?: { titulo: string; severidad: string; estado: string }[];
  tendencias?: string[];
  acciones_recomendadas?: string[];
}

interface Brief {
  id: string;
  date: string;
  data?: BriefData;
  html?: string;
  created_at?: string;
}

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const semaforoColors: Record<string, { bg: string; dot: string; text: string; label: string; glow: string; border: string }> = {
  verde: {
    bg: "bg-emerald-500/10",
    dot: "bg-emerald-500",
    text: "text-emerald-600 dark:text-emerald-400",
    label: "VERDE",
    glow: "shadow-emerald-500/20",
    border: "border-emerald-500/30",
  },
  amarillo: {
    bg: "bg-amber-500/10",
    dot: "bg-amber-500",
    text: "text-amber-600 dark:text-amber-400",
    label: "AMARILLO",
    glow: "shadow-amber-500/20",
    border: "border-amber-500/30",
  },
  rojo: {
    bg: "bg-red-500/10",
    dot: "bg-red-500",
    text: "text-red-600 dark:text-red-400",
    label: "ROJO",
    glow: "shadow-red-500/20",
    border: "border-red-500/30",
  },
};

const phaseColors: Record<string, string> = {
  normal: "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800",
  elevated: "bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800",
  maximum: "bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-800",
  critical: "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800",
};

export default function BriefsPage() {
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [selected, setSelected] = useState<Brief | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [calendarInfo, setCalendarInfo] = useState<{
    days_to_election?: number;
    current_phase?: { name: string; alert_threshold: string };
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [sendResult, setSendResult] = useState<string | null>(null);
  // Cronómetro visible durante la generación (toma ~3 min: LLM + PDF + distribución)
  const [progressSecs, setProgressSecs] = useState(0);
  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  const startProgress = () => {
    setProgressSecs(0);
    if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
    progressIntervalRef.current = setInterval(() => {
      setProgressSecs((s) => s + 1);
    }, 1000);
  };
  const stopProgress = () => {
    if (progressIntervalRef.current) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setProgressSecs(0);
  };

  // Limpiar intervalo al desmontar
  useEffect(() => () => { if (progressIntervalRef.current) clearInterval(progressIntervalRef.current); }, []);

  const fetchBriefs = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/briefs?limit=30`);
      if (res.ok) {
        const data: Brief[] = await res.json();
        setBriefs(data);
        return data;
      }
    } catch (e) {
      console.error("Error fetching briefs:", e);
    } finally {
      setLoading(false);
    }
    return [];
  }, []);

  const fetchCalendar = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/calendar`);
      if (res.ok) setCalendarInfo(await res.json());
    } catch {}
  }, []);

  // Load brief detail
  const loadBrief = async (id: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(`${BACKEND}/api/briefs/${id}`);
      if (res.ok) {
        const data = await res.json();
        setSelected(data);
        // Smooth scroll detail into view on mobile
        setTimeout(() => {
          detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 100);
      }
    } catch (e) {
      console.error("Error loading brief:", e);
    } finally {
      setDetailLoading(false);
    }
  };

  // Initial load — auto-select the latest (last in list = most recent)
  const briefsRetryRef = useRef(0);
  const briefsRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const init = async () => {
      const data = await fetchBriefs();
      await fetchCalendar();
      // Auto-open the most recent brief (first in array from API = newest)
      if (data.length > 0) {
        loadBrief(data[0].id);
        briefsRetryRef.current = 0;
      } else if (briefsRetryRef.current < 5) {
        // Retry if empty (backend warming up)
        const delay = 3000 * Math.pow(2, briefsRetryRef.current);
        briefsRetryRef.current += 1;
        briefsRetryTimer.current = setTimeout(() => init(), delay);
      }
    };
    init();
    return () => { if (briefsRetryTimer.current) clearTimeout(briefsRetryTimer.current); };
  }, [fetchBriefs, fetchCalendar]);

  // Scroll to bottom of list when briefs load (latest at bottom)
  useEffect(() => {
    if (briefs.length > 0 && !loading) {
      setTimeout(() => {
        listEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 400);
    }
  }, [briefs.length, loading]);

  const generateBrief = async () => {
    setGenerating(true);
    startProgress();
    try {
      const res = await fetch(`${BACKEND}/api/briefs/generate`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        await fetchBriefs();
        if (data.id) loadBrief(data.id);
      } else {
        setSendResult("Error generando brief (timeout o backend caído)");
        setTimeout(() => setSendResult(null), 5000);
      }
    } catch (e) {
      console.error("Error generating brief:", e);
      setSendResult("Error de red generando brief");
      setTimeout(() => setSendResult(null), 5000);
    } finally {
      setGenerating(false);
      stopProgress();
    }
  };

  const generateAndSend = async () => {
    setSending(true);
    startProgress();
    try {
      const res = await fetch(`${BACKEND}/api/briefs/generate-and-send`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        await fetchBriefs();
        if (data.id) loadBrief(data.id);
        const emailCount = data.emails_sent ?? 0;
        const tgCount = data.telegram_sent ?? 0;
        const tgEligible = data.telegram_eligible;
        const tgMsg = tgEligible != null ? `${tgCount}/${tgEligible} Telegram` : `${tgCount} Telegram`;
        setSendResult(`Generado y enviado: ${emailCount} email${emailCount !== 1 ? 's' : ''}, ${tgMsg}`);
        setTimeout(() => setSendResult(null), 5000);
      } else {
        setSendResult("Error generando brief (timeout o backend caído)");
        setTimeout(() => setSendResult(null), 5000);
      }
    } catch (e) {
      console.error("Error generating and sending:", e);
      setSendResult("Error de red generando brief");
      setTimeout(() => setSendResult(null), 5000);
    } finally {
      setSending(false);
      stopProgress();
    }
  };

  // Formato mm:ss para el cronómetro
  const formatProgress = (s: number) => `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;

  const sendBrief = async (id: string) => {
    setSending(true);
    try {
      const res = await fetch(`${BACKEND}/api/briefs/${id}/send`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        const emailCount = data.emails_sent ?? 0;
        const tgCount = data.telegram_sent ?? 0;
        setSendResult(`Enviado: ${emailCount} email${emailCount !== 1 ? 's' : ''}, ${tgCount} Telegram`);
        setTimeout(() => setSendResult(null), 4000);
      } else {
        setSendResult("Error al enviar");
        setTimeout(() => setSendResult(null), 4000);
      }
    } catch (e) {
      console.error("Error sending brief:", e);
      setSendResult("Error al enviar");
      setTimeout(() => setSendResult(null), 4000);
    } finally {
      setSending(false);
    }
  };

  const downloadPdf = (id: string) => {
    window.open(`${BACKEND}/api/briefs/${id}/pdf`, "_blank");
  };

  const sem = selected?.data?.semaforo || "verde";
  const semStyle = semaforoColors[sem] || semaforoColors.verde;
  const threshold = calendarInfo?.current_phase?.alert_threshold || "normal";
  const phaseStyle = phaseColors[threshold] || phaseColors.normal;

  // Reverse briefs so oldest is on top, newest at bottom
  const reversedBriefs = [...briefs].reverse();

  // Days color
  const daysColor =
    (calendarInfo?.days_to_election ?? 999) <= 7 ? "text-red-500" :
    (calendarInfo?.days_to_election ?? 999) <= 14 ? "text-orange-500" :
    (calendarInfo?.days_to_election ?? 999) <= 30 ? "text-amber-500" :
    "text-campaign-primary dark:text-cyan-400";

  return (
    <PageTransition>
      <div className="space-y-6 pb-12 font-sans px-2">
        {/* ─── Hero Header ─── */}
        <div className="relative overflow-hidden bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-[#1F3F78] dark:to-[#0f1729] rounded-3xl p-8 shadow-xl shadow-campaign-primary/10">
          {/* Decorative elements */}
          <div className="absolute -top-16 -right-16 w-48 h-48 bg-campaign-yellow/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-40 h-40 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute top-4 right-6 opacity-5">
            <FileText size={120} />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:justify-between md:items-end gap-6">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 bg-white/10 backdrop-blur-sm rounded-xl flex items-center justify-center border border-white/10">
                  <Sparkles size={20} className="text-campaign-yellow" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/50">
                  Inteligencia Automatizada
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight flex items-center gap-4">
                Briefing Diario
                {calendarInfo?.days_to_election != null && (
                  <span className={`text-3xl font-black ${daysColor} bg-white/10 backdrop-blur-sm px-4 py-1.5 rounded-2xl border border-white/10`}>
                    {calendarInfo.days_to_election}
                    <span className="text-xs text-white/60 ml-1.5 font-bold">dias</span>
                  </span>
                )}
              </h1>
              <p className="text-sm text-white/60 mt-2 font-medium max-w-lg">
                Resumen de inteligencia generado automaticamente con noticias, alertas y tendencias.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              {calendarInfo?.current_phase && (
                <div className={`px-4 py-2.5 rounded-xl border text-xs font-black uppercase tracking-wider ${phaseStyle}`}>
                  <Radio size={12} className="inline mr-1.5 animate-pulse" />
                  {calendarInfo.current_phase.name}
                </div>
              )}
              <Link
                href="/briefs/configuracion"
                className="flex items-center px-4 py-2.5 bg-white/10 backdrop-blur-sm border border-white/10 text-white font-bold text-sm rounded-xl hover:bg-white/20 transition-all"
              >
                <Settings size={16} className="mr-2 text-white/60" />
                Suscriptores
              </Link>
              <button
                onClick={generateAndSend}
                disabled={sending || generating}
                title={sending ? "Generar un brief toma ~3 minutos (LLM + PDF + distribución)" : undefined}
                className="flex items-center px-4 py-2.5 bg-white/10 backdrop-blur-sm border border-white/10 text-white font-bold text-sm rounded-xl hover:bg-white/20 transition-all disabled:opacity-50"
              >
                <Send size={16} className={`mr-2 text-cyan-300 ${sending ? "animate-pulse" : ""}`} />
                {sending ? `Generando y enviando... ${formatProgress(progressSecs)}` : "Generar y Enviar"}
              </button>
              <button
                onClick={generateBrief}
                disabled={generating || sending}
                title={generating ? "Generar un brief toma ~3 minutos" : undefined}
                className="flex items-center px-5 py-2.5 bg-campaign-yellow text-campaign-dark font-black text-sm rounded-xl hover:bg-campaign-yellow/90 transition-all shadow-lg shadow-campaign-yellow/20 disabled:opacity-50 active:scale-95"
              >
                <RefreshCw size={16} className={`mr-2 ${generating ? "animate-spin" : ""}`} />
                {generating ? `Generando... ${formatProgress(progressSecs)}` : "Generar Ahora"}
              </button>
            </div>
          </div>
        </div>

        {/* ─── Stats Row ─── */}
        {selected?.data && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <AnimatedCard index={0}>
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec">Semaforo</span>
                  <div className={`w-4 h-4 rounded-full ${semStyle.dot} shadow-lg ${semStyle.glow} animate-pulse`} />
                </div>
                <span className={`text-2xl font-black ${semStyle.text}`}>{semStyle.label}</span>
              </div>
            </AnimatedCard>
            <AnimatedCard index={1}>
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec">Noticias</span>
                  <TrendingUp size={16} className="text-campaign-primary dark:text-cyan-400" />
                </div>
                <span className="text-2xl font-black text-campaign-text dark:text-foreground">
                  {selected.data.top_noticias?.length || 0}
                </span>
              </div>
            </AnimatedCard>
            <AnimatedCard index={2}>
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec">Alertas</span>
                  <AlertTriangle size={16} className="text-amber-500" />
                </div>
                <span className="text-2xl font-black text-campaign-text dark:text-foreground">
                  {selected.data.alertas_activas?.length || 0}
                </span>
              </div>
            </AnimatedCard>
            <AnimatedCard index={3}>
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec">Acciones</span>
                  <CheckCircle size={16} className="text-emerald-500" />
                </div>
                <span className="text-2xl font-black text-campaign-text dark:text-foreground">
                  {selected.data.acciones_recomendadas?.length || 0}
                </span>
              </div>
            </AnimatedCard>
          </div>
        )}

        {/* ─── Main Content Grid ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* ─── Brief Timeline (left panel) ─── */}
          <div className="lg:col-span-2 bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden shadow-sm">
            <div className="p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 flex items-center gap-2">
                <Clock size={14} />
                Historial ({briefs.length})
              </h2>
              {briefs.length > 0 && (
                <span className="text-[10px] font-bold text-campaign-text-sec/40 dark:text-slate-600 flex items-center gap-1">
                  <ArrowDown size={10} /> Mas reciente abajo
                </span>
              )}
            </div>

            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="flex gap-3 animate-pulse">
                    <div className="w-1 rounded-full bg-gray-200 dark:bg-[#1e3054]" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 bg-gray-100 dark:bg-[#0f1729] rounded-full w-1/3" />
                      <div className="h-16 bg-gray-50 dark:bg-[#0f1729] rounded-xl" />
                    </div>
                  </div>
                ))}
              </div>
            ) : briefs.length === 0 ? (
              <div className="p-12 text-center">
                <div className="w-20 h-20 mx-auto mb-4 bg-gray-50 dark:bg-[#0f1729] rounded-3xl flex items-center justify-center">
                  <FileText size={32} className="text-campaign-text-sec/20" />
                </div>
                <p className="text-sm font-bold text-campaign-text-sec dark:text-slate-400">No hay briefings aun</p>
                <p className="text-xs text-campaign-text-sec/50 dark:text-slate-600 mt-1.5 max-w-[200px] mx-auto">
                  Haz click en &quot;Generar Ahora&quot; para crear el primer briefing de inteligencia
                </p>
              </div>
            ) : (
              <div className="max-h-[600px] overflow-y-auto">
                {/* Timeline */}
                <div className="relative py-4 px-4">
                  {/* Vertical timeline line */}
                  <div className="absolute left-[26px] top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-gray-200 dark:via-[#1e3054] to-transparent" />

                  {reversedBriefs.map((brief, i) => {
                    const s = brief.data?.semaforo || "verde";
                    const style = semaforoColors[s] || semaforoColors.verde;
                    const isSelected = selected?.id === brief.id;
                    const isLatest = i === reversedBriefs.length - 1;

                    return (
                      <AnimatedCard key={brief.id} index={i}>
                        <button
                          onClick={() => loadBrief(brief.id)}
                          className={`w-full text-left flex gap-3 py-2 group transition-all duration-200 ${
                            isLatest ? "mb-0" : "mb-2"
                          }`}
                        >
                          {/* Timeline dot */}
                          <div className="relative flex-shrink-0 mt-3">
                            <div className={`w-[10px] h-[10px] rounded-full border-2 transition-all duration-300 ${
                              isSelected
                                ? `${style.dot} border-transparent shadow-lg ${style.glow} scale-125`
                                : isLatest
                                  ? `${style.dot} border-transparent animate-pulse`
                                  : "bg-white dark:bg-[#162036] border-gray-300 dark:border-[#1e3054] group-hover:border-campaign-primary dark:group-hover:border-cyan-500"
                            }`} />
                          </div>

                          {/* Card */}
                          <div className={`flex-1 p-4 rounded-2xl border transition-all duration-200 ${
                            isSelected
                              ? `bg-campaign-primary/5 dark:bg-cyan-900/20 border-campaign-primary/30 dark:border-cyan-700 shadow-md shadow-campaign-primary/5`
                              : isLatest
                                ? "bg-white dark:bg-[#1c2a47] border-gray-200 dark:border-[#1e3054] shadow-sm"
                                : "bg-white dark:bg-[#162036] border-gray-100 dark:border-[#1e3054] hover:border-campaign-primary/20 dark:hover:border-cyan-800 hover:shadow-sm"
                          }`}>
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <div className={`w-2.5 h-2.5 rounded-full ${style.dot}`} />
                                <span className={`text-[10px] font-black uppercase tracking-wider ${style.text}`}>{style.label}</span>
                                {isLatest && (
                                  <span className="text-[9px] font-black uppercase tracking-widest bg-campaign-primary dark:bg-cyan-600 text-white px-2 py-0.5 rounded-full animate-pulse">
                                    Ultimo
                                  </span>
                                )}
                              </div>
                              <span className="text-[10px] text-campaign-text-sec/50 dark:text-slate-500 flex items-center gap-1">
                                <Calendar size={10} />
                                {brief.date}
                              </span>
                            </div>

                            <p className="text-sm text-campaign-text dark:text-foreground line-clamp-2 leading-relaxed">
                              {brief.data?.resumen_ejecutivo?.slice(0, 140) || "Briefing generado"}
                            </p>

                            <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-50 dark:border-[#0f1729]">
                              <div className="flex items-center gap-3">
                                <span className="text-[10px] text-campaign-text-sec/40 dark:text-slate-600 flex items-center gap-1">
                                  <Shield size={10} />
                                  {brief.data?.dias_para_eleccion ?? "?"} dias
                                </span>
                                {brief.data?.fase_actual && (
                                  <span className="text-[10px] text-campaign-text-sec/40 dark:text-slate-600">
                                    {brief.data.fase_actual.name}
                                  </span>
                                )}
                              </div>
                              <ChevronRight size={14} className={`transition-all duration-200 ${
                                isSelected ? "text-campaign-primary dark:text-cyan-400 translate-x-0.5" : "text-campaign-text-sec/20 group-hover:text-campaign-primary/50"
                              }`} />
                            </div>
                          </div>
                        </button>
                      </AnimatedCard>
                    );
                  })}
                  <div ref={listEndRef} />
                </div>
              </div>
            )}
          </div>

          {/* ─── Brief Detail (right panel) ─── */}
          <div className="lg:col-span-3" ref={detailRef}>
            {detailLoading ? (
              <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] shadow-sm overflow-hidden">
                <div className="p-8 space-y-4 animate-pulse">
                  <div className="flex gap-3">
                    <div className="h-8 w-24 bg-gray-100 dark:bg-[#0f1729] rounded-lg" />
                    <div className="h-8 w-32 bg-gray-100 dark:bg-[#0f1729] rounded-lg" />
                  </div>
                  <div className="h-4 bg-gray-100 dark:bg-[#0f1729] rounded-full w-3/4" />
                  <div className="h-64 bg-gray-50 dark:bg-[#0f1729] rounded-2xl" />
                </div>
              </div>
            ) : selected ? (
              <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] shadow-sm overflow-hidden animate-fade-in">
                {/* Detail Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-[#1e3054] bg-gray-50/50 dark:bg-[#0f1729]/50">
                  <div className="flex items-center gap-3 flex-wrap">
                    {/* Semaforo badge */}
                    <div className={`px-3 py-1.5 rounded-xl border ${semStyle.bg} ${semStyle.border} flex items-center gap-1.5`}>
                      <div className={`w-2.5 h-2.5 rounded-full ${semStyle.dot} animate-pulse`} />
                      <span className={`text-xs font-black uppercase ${semStyle.text}`}>
                        {semStyle.label}
                      </span>
                    </div>
                    {/* Date */}
                    <span className="text-sm font-bold text-campaign-text dark:text-foreground flex items-center gap-1.5">
                      <Calendar size={14} className="text-campaign-text-sec/40" />
                      {selected.date}
                    </span>
                    {/* Phase */}
                    {selected.data?.fase_actual && (
                      <span className="text-[10px] font-black uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-2.5 py-1 rounded-lg">
                        {selected.data.fase_actual.name}
                      </span>
                    )}
                    {/* Days badge */}
                    {selected.data?.dias_para_eleccion != null && (
                      <span className="text-[10px] font-black bg-campaign-primary/10 dark:bg-cyan-900/30 text-campaign-primary dark:text-cyan-400 px-2.5 py-1 rounded-lg">
                        {selected.data.dias_para_eleccion} dias para eleccion
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => sendBrief(selected.id)}
                      disabled={sending}
                      className="flex items-center px-4 py-2 bg-campaign-primary/10 dark:bg-cyan-900/20 border border-campaign-primary/30 dark:border-cyan-700 text-campaign-primary dark:text-cyan-400 font-bold text-xs rounded-xl hover:bg-campaign-primary/20 dark:hover:bg-cyan-900/30 transition-all active:scale-95 shadow-sm disabled:opacity-50"
                    >
                      <Mail size={14} className={`mr-1.5 ${sending ? "animate-pulse" : ""}`} />
                      {sending ? "Enviando..." : sendResult || "Enviar Ahora"}
                    </button>
                    <button
                      onClick={() => downloadPdf(selected.id)}
                      className="flex items-center px-4 py-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-bold text-xs rounded-xl hover:bg-red-100 dark:hover:bg-red-900/30 transition-all active:scale-95 shadow-sm"
                    >
                      <Download size={14} className="mr-1.5" />
                      PDF
                    </button>
                  </div>
                </div>

                {/* Brief HTML Content */}
                {selected.html ? (
                  <div className="max-h-[calc(100vh-340px)] overflow-y-auto">
                    <iframe
                      srcDoc={selected.html}
                      className="w-full min-h-[700px] border-0"
                      title="Briefing Diario"
                      sandbox="allow-same-origin"
                    />
                  </div>
                ) : selected.data ? (
                  <div className="p-6 space-y-6 max-h-[calc(100vh-340px)] overflow-y-auto">
                    {/* Resumen Ejecutivo */}
                    <div className="animate-fade-in-up">
                      <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-3 flex items-center gap-2">
                        <Eye size={14} /> Resumen Ejecutivo
                      </h3>
                      <div className="bg-gradient-to-br from-gray-50 to-white dark:from-[#0f1729] dark:to-[#162036] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
                        <p className="text-sm text-campaign-text dark:text-foreground leading-relaxed">
                          {selected.data.resumen_ejecutivo || "Sin resumen disponible."}
                        </p>
                      </div>
                    </div>

                    {/* Top Noticias */}
                    {selected.data.top_noticias && selected.data.top_noticias.length > 0 && (
                      <div className="animate-fade-in-up">
                        <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-3 flex items-center gap-2">
                          <TrendingUp size={14} /> Top Noticias
                        </h3>
                        <div className="space-y-2">
                          {selected.data.top_noticias.map((n, i) => (
                            <div key={i} className="flex items-start gap-3 p-3 bg-white dark:bg-[#1c2a47] rounded-xl border border-gray-100 dark:border-[#1e3054] hover:shadow-sm transition-shadow">
                              <span className="text-[10px] font-black text-campaign-text-sec/30 mt-0.5">{String(i + 1).padStart(2, "0")}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-campaign-text dark:text-foreground">{n.titulo}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-[10px] text-campaign-text-sec/50">{n.fuente}</span>
                                  {n.sentimiento && (
                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                      n.sentimiento === "negativo" ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400" :
                                      n.sentimiento === "positivo" ? "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400" :
                                      "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400"
                                    }`}>
                                      {n.sentimiento}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Alertas Activas */}
                    {selected.data.alertas_activas && selected.data.alertas_activas.length > 0 && (
                      <div className="animate-fade-in-up">
                        <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-3 flex items-center gap-2">
                          <AlertTriangle size={14} /> Alertas Activas
                        </h3>
                        <div className="space-y-2">
                          {selected.data.alertas_activas.map((a, i) => (
                            <div key={i} className={`flex items-center gap-3 p-3 rounded-xl border ${
                              a.severidad === "critica" || a.severidad === "alta"
                                ? "bg-red-50/50 dark:bg-red-900/10 border-red-100 dark:border-red-900/20"
                                : "bg-amber-50/50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-900/20"
                            }`}>
                              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${
                                a.severidad === "critica" || a.severidad === "alta" ? "bg-red-500" : "bg-amber-500"
                              }`} />
                              <span className="text-sm text-campaign-text dark:text-foreground flex-1">{a.titulo}</span>
                              <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                a.severidad === "critica" || a.severidad === "alta"
                                  ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                                  : "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                              }`}>
                                {a.severidad}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Tendencias */}
                    {selected.data.tendencias && selected.data.tendencias.length > 0 && (
                      <div className="animate-fade-in-up">
                        <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-3">
                          Tendencias Detectadas
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {selected.data.tendencias.map((t, i) => (
                            <span key={i} className="text-xs font-bold px-3 py-1.5 bg-campaign-primary/10 dark:bg-cyan-900/20 text-campaign-primary dark:text-cyan-400 rounded-full border border-campaign-primary/10 dark:border-cyan-800">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Acciones Recomendadas */}
                    {selected.data.acciones_recomendadas && selected.data.acciones_recomendadas.length > 0 && (
                      <div className="animate-fade-in-up">
                        <h3 className="text-xs font-black uppercase tracking-[0.25em] text-campaign-text-sec/60 dark:text-slate-500 mb-3 flex items-center gap-2">
                          <CheckCircle size={14} /> Acciones Recomendadas
                        </h3>
                        <div className="space-y-2">
                          {selected.data.acciones_recomendadas.map((a, i) => (
                            <div key={i} className="flex items-start gap-3 p-3 bg-emerald-50/50 dark:bg-emerald-900/10 border border-emerald-100 dark:border-emerald-900/20 rounded-xl">
                              <span className="text-xs font-black text-emerald-500 bg-emerald-100 dark:bg-emerald-900/30 w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5">
                                {i + 1}
                              </span>
                              <span className="text-sm text-campaign-text dark:text-foreground">{a}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6">
                    <p className="text-sm text-campaign-text-sec">Sin datos disponibles para este briefing.</p>
                  </div>
                )}
              </div>
            ) : (
              /* Empty State */
              <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] shadow-sm flex items-center justify-center min-h-[500px] relative overflow-hidden">
                {/* Decorative */}
                <div className="absolute -top-20 -right-20 w-56 h-56 bg-campaign-primary/3 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-20 -left-20 w-56 h-56 bg-cyan-500/3 rounded-full blur-3xl pointer-events-none" />

                <div className="text-center relative z-10">
                  <div className="w-24 h-24 mx-auto mb-6 bg-gray-50 dark:bg-[#0f1729] rounded-[28px] flex items-center justify-center shadow-inner">
                    <FileText size={40} className="text-campaign-text-sec/15" />
                  </div>
                  <h3 className="text-lg font-black text-campaign-text-sec/40 dark:text-slate-600 mb-2">
                    Selecciona un briefing
                  </h3>
                  <p className="text-sm text-campaign-text-sec/30 dark:text-slate-700 max-w-[240px] mx-auto">
                    Elige un briefing del historial para ver su contenido completo, o genera uno nuevo
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </PageTransition>
  );
}
