"use client";

import Link from "next/link";
import { Settings, Plus, Check } from "lucide-react";
import { useCommandCenter } from "./CommandCenterContext";
import type { CandidateRow } from "@/components/dashboard/CandidateMetricsTable";

const fmt = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : String(n ?? 0);

/**
 * Tira prominente de sujetos monitoreados. Hace OBVIO:
 *  - quién se está monitoreando (Cepeda, Espriella…),
 *  - sus números headline (menciones, sentimiento),
 *  - cuál es el principal (resaltado),
 *  - que con un click cambias el principal y todo se actualiza,
 *  - dónde configurar/agregar (card final → /configuracion/sujetos).
 */
export function SubjectStrip({ rows, loading }: { rows: CandidateRow[]; loading?: boolean }) {
  const { comparableSubjects, primary, setPrimarySlug } = useCommandCenter();
  const rowBySlug = new Map(rows.map((r) => [r.candidate_id, r]));

  return (
    <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
      {comparableSubjects.map((s) => {
        const r = rowBySlug.get(s.slug);
        const isPrimary = s.slug === primary?.slug;
        const pos = r?.pos_pct ?? 0;
        const neg = r?.neg_pct ?? 0;
        return (
          <button
            key={s.slug}
            onClick={() => setPrimarySlug(s.slug)}
            className={`snap-start shrink-0 w-[230px] text-left rounded-2xl border p-4 transition-all ${
              isPrimary
                ? "bg-white dark:bg-[#16203b] shadow-lg scale-[1.01]"
                : "bg-white/70 dark:bg-[#162036]/60 border-slate-200 dark:border-[#1e3054] hover:border-[#4A7AE5]/50 hover:shadow"
            }`}
            style={isPrimary ? { borderColor: s.color, boxShadow: `0 6px 24px -8px ${s.color}66` } : undefined}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="text-sm font-black text-slate-900 dark:text-white truncate">{s.label}</span>
              </div>
              {isPrimary ? (
                <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full text-white shrink-0" style={{ backgroundColor: s.color }}>Principal</span>
              ) : (
                <span className="text-[9px] font-bold text-slate-400 shrink-0">ver →</span>
              )}
            </div>

            {loading && !r ? (
              <div className="h-10 rounded bg-slate-100 dark:bg-white/5 animate-pulse" />
            ) : (
              <>
                <div className="flex items-end gap-2">
                  <span className="text-2xl font-black tracking-tighter text-slate-900 dark:text-white leading-none">{fmt(r?.total ?? 0)}</span>
                  <span className="text-[10px] font-bold text-slate-400 mb-0.5">menciones</span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-[#0f1729] overflow-hidden flex">
                  <div className="h-full bg-emerald-500" style={{ width: `${pos}%` }} />
                  <div className="h-full bg-slate-400/50" style={{ width: `${Math.max(0, 100 - pos - neg)}%` }} />
                  <div className="h-full bg-red-500" style={{ width: `${neg}%` }} />
                </div>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-[10px] font-bold text-emerald-500">{Math.round(pos)}% pos</span>
                  <span className="text-[10px] font-bold text-red-400">{Math.round(neg)}% neg</span>
                  <span className="ml-auto text-[10px] font-bold text-slate-400">{fmt(r?.reach_total ?? 0)} alc.</span>
                </div>
              </>
            )}
          </button>
        );
      })}

      {/* Card: configurar / agregar sujeto */}
      <Link
        href="/configuracion/sujetos"
        className="snap-start shrink-0 w-[170px] rounded-2xl border-2 border-dashed border-slate-200 dark:border-[#1e3054] hover:border-[#4A7AE5]/60 flex flex-col items-center justify-center gap-1.5 p-4 text-slate-400 hover:text-[#4A7AE5] transition-colors"
      >
        <div className="flex items-center gap-1">
          <Plus size={16} /><Settings size={16} />
        </div>
        <span className="text-xs font-bold text-center">Configurar sujetos y temas</span>
        <span className="text-[10px] text-slate-400 text-center">agrega, activa o edita</span>
      </Link>
    </div>
  );
}
