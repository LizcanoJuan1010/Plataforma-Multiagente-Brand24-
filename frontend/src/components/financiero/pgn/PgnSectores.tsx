"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Building2, Search, X } from "lucide-react";
import { fetchPgnOverview, fetchPgnBySector, fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import type { PgnEntity, PgnSector } from "@/lib/financiero/pgn-types";

interface Props {
  onSelectEntity?: (e: PgnEntity) => void;
}

export function PgnSectores({ onSelectEntity }: Props) {
  const [sectors, setSectors] = useState<PgnSector[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [entities, setEntities] = useState<Record<string, PgnEntity[]>>({});
  const [loadingSector, setLoadingSector] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setLoading(true);
    fetchPgnOverview()
      .then((d) => setSectors(d.sectors || []))
      .catch(() => setSectors([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (!query.trim()) return sectors;
    const q = query.toLowerCase();
    return sectors.filter((s) => s.nombre.toLowerCase().includes(q));
  }, [sectors, query]);

  const toggle = async (name: string) => {
    if (expanded === name) {
      setExpanded(null);
      return;
    }
    setExpanded(name);
    if (!entities[name]) {
      setLoadingSector(name);
      try {
        const res = await fetchPgnBySector(name);
        setEntities((prev) => ({ ...prev, [name]: res.rows || [] }));
      } catch {
        setEntities((prev) => ({ ...prev, [name]: [] }));
      } finally {
        setLoadingSector(null);
      }
    }
  };

  if (loading) {
    return (
      <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5">
        <p className="text-sm text-slate-400">Cargando sectores…</p>
      </div>
    );
  }

  return (
    <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-black text-white tracking-tight">
            Sectores · {sectors.length} totales
          </h3>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Click un sector para ver sus entidades.
          </p>
        </div>
        <div className="relative">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar sector…"
            className="bg-[#0f172a] border border-[#1e3054] rounded-lg pl-7 pr-7 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50 w-56"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {filtered.map((s) => {
          const isOpen = expanded === s.nombre;
          const ents = entities[s.nombre] || [];
          return (
            <div key={s.nombre} className="bg-[#0f172a] border border-[#1e3054] rounded-xl overflow-hidden">
              <button
                onClick={() => toggle(s.nombre)}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-[#1e3054]/40 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {isOpen ? <ChevronDown size={14} className="text-emerald-400 shrink-0" /> : <ChevronRight size={14} className="text-slate-500 shrink-0" />}
                  <Building2 size={13} className="text-slate-500 shrink-0" />
                  <span className="text-[12px] text-white font-semibold truncate text-left">
                    {s.nombre}
                  </span>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    ({s.entidades})
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="hidden sm:flex flex-col items-end">
                    <span className="text-[10px] text-slate-500">Apropiación</span>
                    <span className="text-[11px] text-cyan-300 font-bold tabular-nums">
                      {fmtCOP(s.apropiacion)}
                    </span>
                  </div>
                  <div className="w-20">
                    <ExecBar pct={s.ejecucion_pct} />
                  </div>
                  <span className={`text-[11px] font-black tabular-nums w-12 text-right ${
                    s.ejecucion_pct > 85 ? "text-red-400" :
                    s.ejecucion_pct < 5 ? "text-cyan-400" :
                    "text-emerald-400"
                  }`}>
                    {fmtPct(s.ejecucion_pct, 1)}
                  </span>
                </div>
              </button>
              {isOpen && (
                <div className="border-t border-[#1e3054]">
                  {loadingSector === s.nombre ? (
                    <p className="text-[11px] text-slate-500 px-4 py-3">Cargando entidades…</p>
                  ) : ents.length === 0 ? (
                    <p className="text-[11px] text-slate-500 px-4 py-3">Sin entidades.</p>
                  ) : (
                    <div className="divide-y divide-[#1e3054]">
                      {ents.map((e) => {
                        const apr = e.apropiacion_vigente || 0;
                        const com = (e as { compromisos?: number }).compromisos || 0;
                        const pct = apr > 0 ? (com / apr) * 100 : 0;
                        return (
                          <button
                            key={e.codigo_entidad || e.nombre_entidad}
                            onClick={() => onSelectEntity?.(e)}
                            className="w-full text-left px-4 py-2 hover:bg-[#1e3054]/40 transition-colors flex items-center justify-between gap-3"
                          >
                            <span className="text-[11px] text-slate-300 truncate flex-1">
                              {e.nombre_entidad}
                            </span>
                            <span className="text-[10px] text-slate-500 tabular-nums hidden sm:inline">
                              {fmtCOP(apr)}
                            </span>
                            <span className={`text-[10px] font-bold tabular-nums w-12 text-right ${
                              pct > 85 ? "text-red-400" : pct < 5 ? "text-cyan-400" : "text-emerald-400"
                            }`}>
                              {fmtPct(pct, 1)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <p className="text-[11px] text-slate-500 px-3 py-6 text-center">
            Sin coincidencias para “{query}”.
          </p>
        )}
      </div>
    </div>
  );
}

function ExecBar({ pct }: { pct: number }) {
  const clamped = Math.min(Math.max(pct, 0), 100);
  const color = pct > 85 ? "bg-red-500" : pct < 5 ? "bg-cyan-500" : "bg-emerald-500";
  return (
    <div className="h-1.5 rounded-full bg-[#1e3054] overflow-hidden">
      <div className={`h-full ${color} transition-all`} style={{ width: `${clamped}%` }} />
    </div>
  );
}
