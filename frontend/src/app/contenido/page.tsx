"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays, ChevronLeft, ChevronRight, Twitter, Instagram,
  Youtube, Facebook, Video, FileText, ExternalLink, X,
  Clock, Check, Loader2, AlertTriangle,
} from "lucide-react";
import { apiUrl } from "@/lib/apiBase";

/* ─── Types ─── */

interface ContentEntry {
  id: string;
  platform: string;
  content: string;
  post_type: string;
  status: string;
  created_at?: string;
  scheduled_time?: string;
  source_alert?: string;
  source_url?: string;
  source_type?: string;
  generated_by?: string;
}

/* ─── Config ─── */

const PLATFORM_CONFIG: Record<string, { label: string; Icon: typeof Twitter; color: string; bg: string }> = {
  twitter:   { label: "X",     Icon: Twitter,   color: "text-slate-300",  bg: "bg-slate-700" },
  x:         { label: "X",     Icon: Twitter,   color: "text-slate-300",  bg: "bg-slate-700" },
  instagram: { label: "IG",    Icon: Instagram, color: "text-pink-400",   bg: "bg-gradient-to-r from-purple-600 to-pink-500" },
  youtube:   { label: "YT",    Icon: Youtube,   color: "text-red-400",    bg: "bg-red-600" },
  facebook:  { label: "FB",    Icon: Facebook,  color: "text-blue-400",   bg: "bg-blue-600" },
  tiktok:    { label: "TT",    Icon: Video,     color: "text-white",      bg: "bg-black border border-white/20" },
};

const STATUS_DOTS: Record<string, string> = {
  draft: "bg-yellow-400",
  approved: "bg-green-400",
  published: "bg-cyan-400",
  rejected: "bg-red-400",
};

/* ─── Calendar helpers ─── */

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

function formatDate(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const MONTH_NAMES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DAY_NAMES = ["Dom", "Lun", "Mar", "Mie", "Jue", "Vie", "Sab"];

/* ─── Component ─── */

export default function ContenidoPage() {
  const [entries, setEntries] = useState<ContentEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<ContentEntry | null>(null);

  const now = new Date();
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [viewYear, setViewYear] = useState(now.getFullYear());

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/content/drafts?limit=500"));
      if (res.ok) {
        const data = await res.json();
        setEntries(Array.isArray(data) ? data : data.items || []);
      }
    } catch {
      console.error("Error fetching content");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Group entries by date
  const byDate: Record<string, ContentEntry[]> = {};
  entries.forEach(e => {
    const date = (e.created_at || e.scheduled_time || "").slice(0, 10);
    if (date) {
      if (!byDate[date]) byDate[date] = [];
      byDate[date].push(e);
    }
  });

  const todayStr = formatDate(now.getFullYear(), now.getMonth(), now.getDate());
  const dayEntries = selectedDay ? (byDate[selectedDay] || []) : [];

  // Stats
  const totalPosts = entries.filter(e => e.post_type !== "reel").length;
  const totalVideos = entries.filter(e => e.post_type === "reel").length;
  const totalApproved = entries.filter(e => e.status === "approved" || e.status === "published").length;

  function prevMonth() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  }

  /* ─── Calendar grid renderer ─── */
  function renderCalendar(year: number, month: number) {
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfWeek(year, month);
    const cells: React.ReactNode[] = [];

    // Empty cells before first day
    for (let i = 0; i < firstDay; i++) {
      cells.push(<div key={`empty-${i}`} className="h-20 bg-[#0a1020] rounded-lg" />);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = formatDate(year, month, d);
      const dayItems = byDate[dateStr] || [];
      const isToday = dateStr === todayStr;
      const isSelected = dateStr === selectedDay;

      cells.push(
        <button
          key={dateStr}
          onClick={() => setSelectedDay(isSelected ? null : dateStr)}
          className={`h-20 rounded-lg p-1.5 text-left transition-all relative group ${
            isSelected
              ? "bg-campaign-primary/20 border border-campaign-primary/40 ring-1 ring-campaign-primary/20"
              : isToday
                ? "bg-[#162036] border border-cyan-500/30"
                : "bg-[#0c1425] border border-[#1e3054]/50 hover:border-[#2a4070]"
          }`}
        >
          <span className={`text-xs font-bold ${isToday ? "text-cyan-400" : "text-slate-400"}`}>
            {d}
          </span>
          {dayItems.length > 0 && (
            <div className="mt-1 space-y-0.5">
              {dayItems.slice(0, 3).map((item, idx) => {
                const plat = PLATFORM_CONFIG[item.platform] || PLATFORM_CONFIG.twitter;
                return (
                  <div key={idx} className="flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOTS[item.status] || "bg-gray-500"}`} />
                    <plat.Icon size={8} className={plat.color} />
                    <span className="text-[8px] text-slate-500 truncate">{item.post_type}</span>
                  </div>
                );
              })}
              {dayItems.length > 3 && (
                <span className="text-[8px] text-slate-600">+{dayItems.length - 3} mas</span>
              )}
            </div>
          )}
        </button>
      );
    }

    return cells;
  }

  if (loading) {
    return (
      <div className="w-full min-h-[60vh] flex items-center justify-center">
        <div className="text-center">
          <Loader2 size={24} className="animate-spin text-campaign-primary mx-auto mb-3" />
          <p className="text-sm text-slate-400">Cargando calendario...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white flex items-center gap-2">
            <CalendarDays size={20} className="text-purple-400" />
            Calendario de Contenido
          </h1>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            Auditoria de publicaciones generadas por IA
          </p>
        </div>
        <div className="flex gap-3">
          <div className="text-center px-4 py-2 bg-white dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054]">
            <p className="text-lg font-black text-campaign-text dark:text-white">{totalPosts}</p>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider">Posts</p>
          </div>
          <div className="text-center px-4 py-2 bg-white dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054]">
            <p className="text-lg font-black text-purple-400">{totalVideos}</p>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider">Guiones</p>
          </div>
          <div className="text-center px-4 py-2 bg-white dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054]">
            <p className="text-lg font-black text-green-400">{totalApproved}</p>
            <p className="text-[10px] text-slate-500 uppercase tracking-wider">Aprobados</p>
          </div>
        </div>
      </div>

      {/* Month navigation */}
      <div className="flex items-center justify-between bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] px-5 py-3">
        <button onClick={prevMonth} className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition">
          <ChevronLeft size={18} className="text-slate-400" />
        </button>
        <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-widest">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </h2>
        <button onClick={nextMonth} className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition">
          <ChevronRight size={18} className="text-slate-400" />
        </button>
      </div>

      {/* Calendar grid */}
      <div className="bg-white dark:bg-[#0c1425] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4">
        {/* Day headers */}
        <div className="grid grid-cols-7 gap-1.5 mb-1.5">
          {DAY_NAMES.map(d => (
            <div key={d} className="text-center text-[10px] font-black uppercase tracking-widest text-slate-500 py-1">{d}</div>
          ))}
        </div>
        {/* Day cells */}
        <div className="grid grid-cols-7 gap-1.5">
          {renderCalendar(viewYear, viewMonth)}
        </div>
      </div>

      {/* Legend */}
      <div className="flex gap-4 text-[10px] text-slate-500">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400" /> Borrador</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400" /> Aprobado</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-cyan-400" /> Publicado</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400" /> Rechazado</span>
      </div>

      {/* Selected day detail */}
      {selectedDay && (
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
          <h3 className="text-sm font-black text-campaign-text dark:text-white mb-4">
            {new Date(selectedDay + "T12:00:00").toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}
            <span className="ml-2 text-slate-500 font-normal">({dayEntries.length} registros)</span>
          </h3>

          {dayEntries.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">Sin contenido este dia</p>
          ) : (
            <div className="space-y-3">
              {dayEntries.map((entry, idx) => {
                const plat = PLATFORM_CONFIG[entry.platform] || PLATFORM_CONFIG.twitter;
                return (
                  <button
                    key={entry.id || idx}
                    onClick={() => setSelectedEntry(entry)}
                    className="w-full text-left bg-gray-50 dark:bg-[#0c1425] rounded-xl border border-gray-100 dark:border-[#1e3054] p-4 hover:border-campaign-primary/30 transition-all"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold text-white ${plat.bg}`}>
                        <plat.Icon size={10} className="inline mr-1" />{plat.label}
                      </span>
                      <span className={`w-1.5 h-1.5 rounded-full ${STATUS_DOTS[entry.status] || "bg-gray-500"}`} />
                      <span className="text-[10px] font-bold uppercase text-slate-500">{entry.status}</span>
                      <span className="text-[10px] text-slate-600 uppercase">{entry.post_type}</span>
                      {entry.generated_by === "ai_agent" && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400 font-bold">IA</span>
                      )}
                      <span className="ml-auto text-[10px] text-slate-500 flex items-center gap-1">
                        <Clock size={9} />
                        {(entry.created_at || "").slice(11, 16)}
                      </span>
                    </div>
                    <p className="text-sm text-campaign-text dark:text-slate-300 line-clamp-2">{entry.content}</p>
                    {entry.source_alert && (
                      <p className="text-[10px] text-slate-500 mt-1.5 truncate">
                        Origen: {entry.source_alert.replace(/\*\*/g, "").slice(0, 80)}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Entry detail modal */}
      {selectedEntry && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-10 px-4 overflow-y-auto" onClick={() => setSelectedEntry(null)}>
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-200 dark:border-[#1e3054] w-full max-w-2xl shadow-2xl mb-10" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
              <div className="flex items-center gap-2">
                {(() => {
                  const plat = PLATFORM_CONFIG[selectedEntry.platform] || PLATFORM_CONFIG.twitter;
                  return <span className={`px-2.5 py-1 rounded-lg text-xs font-bold text-white ${plat.bg}`}><plat.Icon size={12} className="inline mr-1" />{plat.label}</span>;
                })()}
                <span className={`w-2 h-2 rounded-full ${STATUS_DOTS[selectedEntry.status] || "bg-gray-500"}`} />
                <span className="text-xs font-bold uppercase text-slate-500">{selectedEntry.status}</span>
                <span className="text-xs text-slate-500">{selectedEntry.post_type}</span>
              </div>
              <button onClick={() => setSelectedEntry(null)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
                <X size={16} className="text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Content */}
              <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-4">
                <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">Contenido generado</h4>
                <p className="text-sm text-campaign-text dark:text-white whitespace-pre-wrap leading-relaxed">{selectedEntry.content}</p>
              </div>

              {/* Source alert */}
              {selectedEntry.source_alert && (
                <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-4">
                  <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-500 mb-2">Noticia de origen</h4>
                  <p className="text-sm text-campaign-text dark:text-slate-300">{selectedEntry.source_alert.replace(/\*\*/g, "")}</p>
                </div>
              )}

              {/* Source URL */}
              {selectedEntry.source_url && (
                <a href={selectedEntry.source_url} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-900/30 rounded-xl hover:bg-blue-100 dark:hover:bg-blue-900/20 transition group"
                >
                  <ExternalLink size={14} className="text-campaign-primary" />
                  <span className="text-xs font-bold text-campaign-text dark:text-white flex-1 truncate">Fuente original</span>
                  <span className="text-xs text-campaign-primary font-bold group-hover:translate-x-1 transition-transform">Abrir &rarr;</span>
                </a>
              )}

              {/* Metadata */}
              <div className="flex flex-wrap gap-3 text-[10px] text-slate-500">
                {selectedEntry.created_at && (
                  <span className="flex items-center gap-1"><Clock size={10} /> {new Date(selectedEntry.created_at).toLocaleString("es-CO")}</span>
                )}
                {selectedEntry.source_type && (
                  <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 font-bold">{selectedEntry.source_type}</span>
                )}
                {selectedEntry.generated_by && (
                  <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 font-bold">{selectedEntry.generated_by}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
