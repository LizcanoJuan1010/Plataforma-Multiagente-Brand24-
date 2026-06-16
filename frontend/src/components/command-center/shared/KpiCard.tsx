"use client";

import { TrendingUp, TrendingDown } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  label: string;
  value: ReactNode;
  delta?: number | null;
  icon?: ReactNode;
  accent?: string;
  hint?: ReactNode;
  spark?: number[];
  onClick?: () => void;
  loading?: boolean;
}

export function KpiCard({ label, value, delta, icon, accent = "#4A7AE5", hint, spark, onClick, loading }: Props) {
  const Tag: any = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={`text-left w-full bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl p-4 transition-all ${
        onClick ? "hover:scale-[1.02] hover:shadow-lg cursor-pointer" : ""
      }`}
    >
      <div className="flex items-start justify-between mb-2">
        <p className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">{label}</p>
        {icon && (
          <span className="p-1.5 rounded-lg" style={{ backgroundColor: `${accent}1A`, color: accent }}>
            {icon}
          </span>
        )}
      </div>
      {loading ? (
        <div className="h-7 w-20 rounded bg-slate-100 dark:bg-white/5 animate-pulse" />
      ) : (
      <div className="flex items-end gap-2">
        <h3 className="text-2xl font-black tracking-tighter text-slate-900 dark:text-white leading-none">{value}</h3>
        {typeof delta === "number" && delta !== 0 && (
          <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold mb-0.5 ${delta > 0 ? "text-emerald-500" : "text-red-500"}`}>
            {delta > 0 ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
            {delta > 0 ? "+" : ""}{Math.round(delta)}%
          </span>
        )}
      </div>
      )}
      {!loading && spark && spark.length > 1 && <Sparkline data={spark} color={accent} />}
      {!loading && hint && <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">{hint}</div>}
    </Tag>
  );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 100},${30 - ((v - min) / range) * 28}`)
    .join(" ");
  return (
    <svg viewBox="0 0 100 30" className="w-full h-6 mt-2" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
