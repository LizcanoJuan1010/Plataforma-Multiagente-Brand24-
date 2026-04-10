"use client";

import { Heart, Activity, Droplets, Moon, Zap, Wind, Thermometer } from "lucide-react";
import type { WearableSample } from "@/hooks/useWearableStream";

const META: Record<string, { label: string; icon: React.ElementType; color: string; ring: string }> = {
  heart_rate:              { label: "Ritmo cardiaco",   icon: Heart,      color: "text-rose-400",   ring: "ring-rose-500/30" },
  heart_rate_resting:      { label: "FC reposo",         icon: Heart,      color: "text-rose-300",   ring: "ring-rose-500/30" },
  hrv:                     { label: "HRV",               icon: Activity,   color: "text-indigo-400", ring: "ring-indigo-500/30" },
  spo2:                    { label: "SpO2",              icon: Wind,       color: "text-sky-400",    ring: "ring-sky-500/30" },
  steps:                   { label: "Pasos",             icon: Zap,        color: "text-amber-400",  ring: "ring-amber-500/30" },
  sleep_duration_min:      { label: "Sueno",             icon: Moon,       color: "text-violet-400", ring: "ring-violet-500/30" },
  sleep_score:             { label: "Score de sueno",    icon: Moon,       color: "text-violet-300", ring: "ring-violet-500/30" },
  recovery_score:          { label: "Recuperacion",      icon: Activity,   color: "text-emerald-400",ring: "ring-emerald-500/30" },
  strain:                  { label: "Strain",            icon: Activity,   color: "text-orange-400", ring: "ring-orange-500/30" },
  calories:                { label: "Calorias",          icon: Zap,        color: "text-yellow-400", ring: "ring-yellow-500/30" },
  blood_pressure_systolic: { label: "Presion sist.",     icon: Droplets,   color: "text-red-400",    ring: "ring-red-500/30" },
  temperature:             { label: "Temperatura",       icon: Thermometer,color: "text-pink-400",   ring: "ring-pink-500/30" },
};

function formatValue(metric: string, value: number | null, unit?: string): string {
  if (value === null || value === undefined) return "—";
  if (metric === "sleep_duration_min") {
    const h = Math.floor(value / 60);
    const m = Math.round(value % 60);
    return `${h}h ${m}m`;
  }
  if (metric === "steps") return Math.round(value).toLocaleString();
  if (typeof value === "number") return `${Math.round(value * 10) / 10}${unit ? " " + unit : ""}`;
  return String(value);
}

function timeAgo(iso?: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return "ahora";
  if (diff < 3600) return `${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h`;
  return `${Math.floor(diff / 86400)} d`;
}

interface Props {
  metric: string;
  sample?: WearableSample;
  live?: boolean;
}

export function WearableMetricCard({ metric, sample, live }: Props) {
  const meta = META[metric] || { label: metric, icon: Activity, color: "text-slate-300", ring: "ring-slate-500/30" };
  const Icon = meta.icon;

  return (
    <div className={`relative bg-[#162036] border border-[#1e3054] rounded-3xl p-5 ring-1 ${meta.ring} overflow-hidden`}>
      {live && (
        <span className="absolute top-3 right-3 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> live
        </span>
      )}
      <div className={`p-2.5 inline-flex rounded-2xl bg-white/5 ${meta.color} mb-3`}>
        <Icon size={18} />
      </div>
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">{meta.label}</p>
      <h3 className="text-3xl font-black tracking-tighter text-white mt-1">
        {formatValue(metric, sample?.value ?? null, sample?.unit)}
      </h3>
      <p className="text-[10px] text-slate-500 mt-2">
        {sample?.provider ? sample.provider : "—"} · {timeAgo(sample?.ts)}
      </p>
    </div>
  );
}
