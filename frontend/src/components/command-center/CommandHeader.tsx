"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Calendar, GitCompare, Settings, RefreshCw, Target } from "lucide-react";
import { useCommandCenter } from "./CommandCenterContext";
import { DAY_RANGES, type Subject } from "./types";

function timeAgo(since: Date): string {
  const sec = Math.floor((Date.now() - since.getTime()) / 1000);
  if (sec < 5) return "ahora";
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  return `${Math.floor(sec / 3600)}h`;
}

function typeLabel(t: string): string {
  return ({ person: "Persona", brand: "Marca", topic: "Tema", institution: "Institución", party: "Partido" } as Record<string, string>)[t] || t;
}

export function CommandHeader({
  lastRefresh, onOpenComparison, onRefresh,
}: { lastRefresh: Date; onOpenComparison: () => void; onRefresh: () => void }) {
  const { subjects, primary, setPrimarySlug, objective, days, setDays, comparisonSlugs } = useCommandCenter();
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);

  useEffect(() => {
    const iv = setInterval(() => force((n) => n + 1), 5000);
    return () => clearInterval(iv);
  }, []);

  const daysToEvent = (() => {
    if (!objective?.is_active || !objective.target_date) return null;
    const target = new Date(objective.target_date);
    if (isNaN(target.getTime())) return null;
    return Math.max(0, Math.ceil((target.getTime() - Date.now()) / 86_400_000));
  })();

  return (
    <div className="sticky top-0 z-30 -mx-2 px-2 py-3 bg-campaign-bg/80 dark:bg-[#080E1A]/80 backdrop-blur-md border-b border-slate-200/60 dark:border-[#1e3054]/60">
      {/* fila 1: estado + título + acciones */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            <span className="text-[10px] font-black uppercase tracking-[0.25em] text-emerald-500">En Vivo</span>
            <span className="text-[10px] font-bold text-slate-400">· act. hace {timeAgo(lastRefresh)}</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight">
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-[#4A7AE5] via-[#7C9EF5] to-[#F2C94C]">
              Centro de Comando
            </span>
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={onRefresh} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] text-slate-500 hover:text-[#4A7AE5] transition-colors" title="Actualizar">
            <RefreshCw size={14} />
          </button>
          <button onClick={onOpenComparison} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] text-slate-600 dark:text-slate-300 hover:border-[#4A7AE5]/50 transition-colors">
            <GitCompare size={14} className="text-[#4A7AE5]" /> Comparar
            {comparisonSlugs.length > 0 && (
              <span className="ml-1 px-1.5 rounded-full bg-[#4A7AE5] text-white text-[9px]">{comparisonSlugs.length}</span>
            )}
          </button>
          <Link href="/configuracion/sujetos" className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] text-slate-600 dark:text-slate-300 hover:border-[#4A7AE5]/50 transition-colors">
            <Settings size={14} className="text-slate-400" /> Configurar
          </Link>
        </div>
      </div>

      {/* fila 2: sujeto principal + rango + objetivo */}
      <div className="flex flex-col md:flex-row md:items-center gap-2 mt-3">
        {/* Selector de sujeto principal */}
        <div className="relative">
          <button
            onClick={() => setOpen((v) => !v)}
            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] hover:border-[#4A7AE5]/50 transition-colors w-full md:w-auto md:min-w-[260px]"
          >
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: primary?.color || "#4A7AE5" }} />
            <div className="text-left min-w-0">
              <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 leading-none">Sujeto principal</p>
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{primary?.label || "Selecciona…"}</p>
            </div>
            <ChevronDown size={16} className={`ml-auto text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>

          {open && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
              <div className="absolute left-0 top-full mt-1 z-50 w-full md:w-80 bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-xl shadow-2xl overflow-hidden">
                <div className="px-3 py-2 border-b border-slate-100 dark:border-[#1e3054]">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">Sujetos activos</span>
                </div>
                <div className="max-h-72 overflow-y-auto py-1">
                  {subjects.map((s: Subject) => (
                    <button
                      key={s.slug}
                      onClick={() => { setPrimarySlug(s.slug); setOpen(false); }}
                      className={`w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-white/5 transition-colors ${s.slug === primary?.slug ? "bg-[#4A7AE5]/5" : ""}`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{s.label}</span>
                      <span className="ml-auto text-[9px] font-bold uppercase tracking-wider text-slate-400 px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/5">{typeLabel(s.type)}</span>
                    </button>
                  ))}
                  {subjects.length === 0 && (
                    <p className="px-3 py-4 text-xs text-slate-400 text-center">Sin sujetos activos. Configúralos en ajustes.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Rango de fechas */}
        <div className="flex items-center gap-1.5 bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-xl p-1">
          {DAY_RANGES.map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                days === d ? "bg-[#4A7AE5] text-white shadow" : "text-slate-400 hover:text-slate-700 dark:hover:text-white"
              }`}
            >
              {d === 1 ? "24h" : `${d}d`}
            </button>
          ))}
        </div>

        {/* Objetivo / contador de evento (configurable) */}
        {objective?.is_active && (
          <Link
            href="/configuracion/sujetos"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#F2C94C]/10 to-transparent border border-[#F2C94C]/30 hover:border-[#F2C94C]/60 transition-colors md:ml-auto"
            title="Editar objetivo/evento"
          >
            <Target size={15} className="text-[#F2C94C]" />
            <div className="text-left">
              <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 leading-none">Objetivo</p>
              <p className="text-xs font-bold text-slate-800 dark:text-white truncate max-w-[180px]">{objective.name}</p>
            </div>
            {daysToEvent !== null && (
              <span className="flex items-center gap-1 ml-1 text-xs font-black text-[#F2C94C]">
                <Calendar size={12} /> {daysToEvent}d
              </span>
            )}
          </Link>
        )}
      </div>
    </div>
  );
}
