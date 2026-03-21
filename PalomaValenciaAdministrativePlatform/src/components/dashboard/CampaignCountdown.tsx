"use client";

import { useEffect, useState } from "react";
import { Calendar, Shield, ChevronRight, Radio, Clock, AlertTriangle } from "lucide-react";
import Link from "next/link";

interface Milestone {
  name: string;
  date: string;
  days_remaining: number;
  severity: string;
  description: string;
}

interface CalendarInfo {
  election_date: string;
  days_to_election: number;
  current_phase: {
    name: string;
    monitor_weight_multiplier: number;
    alert_threshold: string;
  } | null;
  upcoming_milestones: Milestone[];
}

const BACKEND = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

// Hardcoded election date for fallback when API is not available
const ELECTION_DATE = new Date("2026-05-31");

function calcDaysToElection(): number {
  const now = new Date();
  const diff = ELECTION_DATE.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

// Hardcoded milestones for fallback
const FALLBACK_MILESTONES: Milestone[] = [
  { name: "Cierre reportes financieros", date: "2026-04-30", days_remaining: 0, severity: "warning", description: "" },
  { name: "Debate presidencial", date: "2026-05-15", days_remaining: 0, severity: "info", description: "" },
  { name: "Prohibicion encuestas", date: "2026-05-24", days_remaining: 0, severity: "warning", description: "" },
  { name: "Silencio electoral", date: "2026-05-29", days_remaining: 0, severity: "critical", description: "" },
  { name: "Dia de elecciones", date: "2026-05-31", days_remaining: 0, severity: "critical", description: "" },
].map(m => {
  const diff = new Date(m.date).getTime() - new Date().getTime();
  return { ...m, days_remaining: Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24))) };
}).filter(m => m.days_remaining > 0);

function getFallbackPhase(days: number) {
  if (days <= 7) return { name: "Ultima Semana", alert_threshold: "critical" };
  if (days <= 14) return { name: "Recta Final", alert_threshold: "maximum" };
  if (days <= 45) return { name: "Fase Intensiva", alert_threshold: "elevated" };
  return { name: "Fase Temprana", alert_threshold: "normal" };
}

const phaseColors: Record<string, { bg: string; text: string; border: string; glow: string }> = {
  normal: {
    bg: "bg-emerald-500/10",
    text: "text-emerald-600 dark:text-emerald-400",
    border: "border-emerald-500/20",
    glow: "shadow-emerald-500/10",
  },
  elevated: {
    bg: "bg-amber-500/10",
    text: "text-amber-600 dark:text-amber-400",
    border: "border-amber-500/20",
    glow: "shadow-amber-500/10",
  },
  maximum: {
    bg: "bg-orange-500/10",
    text: "text-orange-600 dark:text-orange-400",
    border: "border-orange-500/20",
    glow: "shadow-orange-500/10",
  },
  critical: {
    bg: "bg-red-500/10",
    text: "text-red-600 dark:text-red-400",
    border: "border-red-500/20",
    glow: "shadow-red-500/10",
  },
};

const severityDot: Record<string, string> = {
  critical: "bg-red-500",
  warning: "bg-amber-500",
  info: "bg-blue-500",
};

const severityBg: Record<string, string> = {
  critical: "bg-red-50 dark:bg-red-900/10 border-red-100 dark:border-red-900/20",
  warning: "bg-amber-50 dark:bg-amber-900/10 border-amber-100 dark:border-amber-900/20",
  info: "bg-blue-50 dark:bg-blue-900/10 border-blue-100 dark:border-blue-900/20",
};

export function CampaignCountdown() {
  const fallbackDays = calcDaysToElection();
  const fallbackPhase = getFallbackPhase(fallbackDays);

  const [data, setData] = useState<CalendarInfo>({
    election_date: "2026-05-31",
    days_to_election: fallbackDays,
    current_phase: { name: fallbackPhase.name, monitor_weight_multiplier: 1, alert_threshold: fallbackPhase.alert_threshold },
    upcoming_milestones: FALLBACK_MILESTONES,
  });
  const [apiLoaded, setApiLoaded] = useState(false);

  useEffect(() => {
    fetch(`${BACKEND}/api/calendar`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        if (d) {
          setData(d);
          setApiLoaded(true);
        }
      })
      .catch(() => {});
  }, []);

  const threshold = data.current_phase?.alert_threshold || "normal";
  const phaseStyle = phaseColors[threshold] || phaseColors.normal;

  const daysColor =
    data.days_to_election <= 7 ? "text-red-500" :
    data.days_to_election <= 14 ? "text-orange-500" :
    data.days_to_election <= 30 ? "text-amber-500" :
    "text-campaign-primary dark:text-cyan-400";

  const progress = Math.max(0, Math.min(100, ((365 - data.days_to_election) / 365) * 100));

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6 shadow-sm relative overflow-hidden h-full">
      {/* Decorative gradient */}
      <div className="absolute -top-12 -right-12 w-32 h-32 bg-campaign-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-8 -left-8 w-24 h-24 bg-cyan-500/5 rounded-full blur-2xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between mb-5 relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-campaign-primary to-campaign-dark dark:from-cyan-600 dark:to-blue-700 flex items-center justify-center shadow-lg shadow-campaign-primary/20">
            <Calendar size={22} className="text-white" />
          </div>
          <div>
            <div className={`text-5xl font-black ${daysColor} leading-none tracking-tighter`}>
              {data.days_to_election}
            </div>
            <div className="text-[9px] font-black uppercase tracking-[0.3em] text-campaign-text-sec/40 mt-1">
              Dias para eleccion
            </div>
          </div>
        </div>
        {data.current_phase && (
          <div className={`px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider ${phaseStyle.bg} ${phaseStyle.text} ${phaseStyle.border} shadow-md ${phaseStyle.glow}`}>
            <Radio size={10} className="inline mr-1 animate-pulse" />
            {data.current_phase.name}
          </div>
        )}
      </div>

      {/* Election Date */}
      <div className="flex items-center gap-2 mb-4 relative z-10">
        <AlertTriangle size={12} className="text-campaign-text-sec/30" />
        <span className="text-[10px] font-bold text-campaign-text-sec/40">
          Eleccion: 31 de mayo de 2026
        </span>
        {!apiLoaded && (
          <span className="text-[9px] font-bold text-amber-500/60 bg-amber-500/10 px-2 py-0.5 rounded-full">
            Datos locales
          </span>
        )}
      </div>

      {/* Progress Bar */}
      <div className="mb-5 relative z-10">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[9px] font-black uppercase tracking-widest text-campaign-text-sec/30">Progreso de campana</span>
          <span className="text-[10px] font-bold text-campaign-text-sec/40">{Math.round(progress)}%</span>
        </div>
        <div className="h-2.5 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-campaign-primary to-cyan-500 dark:from-cyan-600 dark:to-blue-500 rounded-full transition-all duration-1000 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Upcoming Milestones */}
      {data.upcoming_milestones.length > 0 && (
        <div className="space-y-2 relative z-10">
          <div className="text-[9px] font-black uppercase tracking-[0.3em] text-campaign-text-sec/30 mb-3 flex items-center gap-1.5">
            <Clock size={10} />
            Proximos Hitos
          </div>
          {data.upcoming_milestones.slice(0, 4).map((m, i) => (
            <div
              key={i}
              className={`flex items-center gap-3 py-2.5 px-3 rounded-xl border transition-all hover:shadow-sm ${
                severityBg[m.severity] || severityBg.info
              }`}
            >
              <div className={`w-2 h-2 rounded-full flex-shrink-0 ${severityDot[m.severity] || severityDot.info} ${
                m.severity === "critical" ? "animate-pulse" : ""
              }`} />
              <span className="text-xs text-campaign-text dark:text-foreground font-semibold flex-1 truncate">
                {m.name}
              </span>
              <span className={`text-[10px] font-black whitespace-nowrap px-2 py-0.5 rounded-full ${
                m.days_remaining <= 7
                  ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                  : m.days_remaining <= 14
                    ? "bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400"
                    : "bg-gray-100 dark:bg-gray-800 text-campaign-text-sec/60"
              }`}>
                {m.days_remaining}d
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Links */}
      <div className="mt-5 flex items-center gap-4 pt-4 border-t border-gray-100 dark:border-[#1e3054] relative z-10">
        <Link
          href="/calendario"
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-black text-campaign-primary dark:text-cyan-400 hover:underline group"
        >
          <Calendar size={12} />
          Ver Calendario
          <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
        </Link>
        <div className="w-px h-4 bg-gray-200 dark:bg-[#1e3054]" />
        <Link
          href="/briefs"
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-black text-campaign-primary dark:text-cyan-400 hover:underline group"
        >
          <Shield size={12} />
          Briefing Diario
          <ChevronRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>
    </div>
  );
}
