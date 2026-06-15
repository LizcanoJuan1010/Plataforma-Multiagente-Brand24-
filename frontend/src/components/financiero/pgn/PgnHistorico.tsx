"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { Search, X, LineChart as LineIcon, Calendar } from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
} from "recharts";
import { fetchPgnEntities, fetchPgnHistory, fmtCOP } from "@/lib/financiero/pgn-api";
import type { PgnEntity, PgnHistoryRow } from "@/lib/financiero/pgn-types";

interface Props {
  preselectedEntity?: PgnEntity | null;
}

const DAYS_OPTIONS = [30, 60, 90, 180, 365];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function PgnHistorico({ preselectedEntity }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PgnEntity[]>([]);
  const [selected, setSelected] = useState<PgnEntity | null>(null);
  const [history, setHistory] = useState<PgnHistoryRow[]>([]);
  const [days, setDays] = useState(60);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);

  // Cargar autocomplete (debounce ligero)
  useEffect(() => {
    const t = setTimeout(() => {
      setSearching(true);
      fetchPgnEntities(query, 20)
        .then((r) => setResults(r.rows || []))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  // Si llega entidad pre-seleccionada (desde Sectores/Ranking), úsala
  useEffect(() => {
    if (preselectedEntity) {
      setSelected(preselectedEntity);
    }
  }, [preselectedEntity]);

  const loadHistory = useCallback((entity: PgnEntity, d: number) => {
    if (!entity.codigo_entidad) return;
    setLoading(true);
    fetchPgnHistory(entity.codigo_entidad, d)
      .then((r) => setHistory(r.rows || []))
      .catch(() => setHistory([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selected) loadHistory(selected, days);
  }, [selected, days, loadHistory]);

  // Eje X adaptativo: rangos largos (>60d) etiquetan por MES (un tick por mes);
  // rangos cortos etiquetan por DÍA (dd/mm). Evita el amontonamiento diario en 365d.
  const byMonth = days > 60;
  const fmtTick = (v: string) => {
    if (!v) return "";
    const p = v.split("-"); // [yyyy, mm, dd]
    if (p.length < 3) return v;
    return byMonth ? (MESES[parseInt(p[1], 10) - 1] || p[1]) : `${p[2]}/${p[1]}`;
  };
  const monthTicks = useMemo(() => {
    if (!byMonth) return undefined; // recharts genera ticks automáticos por día
    const seen = new Set<string>();
    const ticks: string[] = [];
    for (const r of history) {
      const ym = r.observed_date?.slice(0, 7); // yyyy-mm
      if (ym && !seen.has(ym)) { seen.add(ym); ticks.push(r.observed_date); }
    }
    return ticks;
  }, [history, byMonth]);

  return (
    <div className="space-y-4">
      {/* Search */}
      <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">
          Buscar entidad
        </p>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nombre o código de entidad…"
            className="w-full bg-[#0f172a] border border-[#1e3054] rounded-lg pl-9 pr-9 py-2 text-[12px] text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
            >
              <X size={14} />
            </button>
          )}
        </div>
        {(query || results.length > 0) && (
          <div className="mt-2 max-h-56 overflow-y-auto">
            {searching ? (
              <p className="text-[11px] text-slate-500 px-2 py-2">Buscando…</p>
            ) : results.length === 0 ? (
              <p className="text-[11px] text-slate-500 px-2 py-2">Sin resultados.</p>
            ) : (
              <div className="space-y-1">
                {results.map((r) => (
                  <button
                    key={r.codigo_entidad}
                    onClick={() => setSelected(r)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] transition-colors flex items-center justify-between gap-2 ${
                      selected?.codigo_entidad === r.codigo_entidad
                        ? "bg-emerald-500/10 border border-emerald-500/40 text-emerald-300"
                        : "text-slate-300 hover:bg-[#1e3054]/40"
                    }`}
                  >
                    <span className="truncate flex-1">{r.nombre_entidad}</span>
                    <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                      {fmtCOP(r.apropiacion_vigente)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Chart */}
      {selected ? (
        <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center">
                <LineIcon size={16} className="text-emerald-300" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white tracking-tight truncate">
                  {selected.nombre_entidad}
                </h3>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Código {selected.codigo_entidad} · {selected.nombre_sector || "Sector no especificado"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Calendar size={12} className="text-slate-500 mr-1" />
              {DAYS_OPTIONS.map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                    days === d
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "text-slate-500 hover:text-white"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="text-sm text-slate-400">Cargando histórico…</p>
          ) : history.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-sm text-slate-500">
                Aún no hay snapshots suficientes para esta entidad en {days} días.
              </p>
              <p className="text-[11px] text-slate-600 mt-1">
                El monitor diario va acumulando snapshots cada mañana.
              </p>
            </div>
          ) : (
            <>
            <p className="text-[10px] text-slate-500 mb-2">
              {history.length} {history.length === 1 ? "punto" : "puntos"} en {days} días ·{" "}
              <span className="text-slate-400">{history[0]?.observed_date}</span> →{" "}
              <span className="text-slate-400">{history[history.length - 1]?.observed_date}</span>
            </p>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                  <CartesianGrid stroke="#1e3054" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="observed_date"
                    stroke="#475569"
                    fontSize={10}
                    ticks={monthTicks}
                    minTickGap={byMonth ? 16 : 12}
                    tickFormatter={fmtTick}
                  />
                  <YAxis stroke="#475569" fontSize={10} tickFormatter={(v) => fmtCOP(v)} />
                  <Tooltip
                    contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "8px", fontSize: 11 }}
                    formatter={((v: number) => fmtCOP(Number(v))) as never}
                    labelStyle={{ color: "#e2e8f0" }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Line type="monotone" dataKey="apropiacion_vigente" name="Apropiación" stroke="#22d3ee" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="compromisos" name="Compromisos" stroke="#10b981" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="obligaciones" name="Obligaciones" stroke="#f59e0b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="pagos" name="Pagos" stroke="#a78bfa" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            </>
          )}
        </div>
      ) : (
        <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-10 text-center">
          <LineIcon size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-400">
            Selecciona una entidad arriba para ver su evolución.
          </p>
        </div>
      )}
    </div>
  );
}
