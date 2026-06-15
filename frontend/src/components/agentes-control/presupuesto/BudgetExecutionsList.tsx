"use client";

import { useMemo, useState } from "react";
import { Search, X, ArrowUp, ArrowDown, ListFilter } from "lucide-react";
import { fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import { execMeta, EXEC_LEGEND, execState, type ExecState } from "@/lib/financiero/budgetColor";
import type { PgnTreeSector, PgnTreeEntity, PgnEntity } from "@/lib/financiero/pgn-types";

interface Props {
  sectors: PgnTreeSector[];
  onSelectEntity: (e: PgnEntity) => void;
}

type SortKey = "apropiacion_vigente" | "ejecucion_pct" | "obligado_pct" | "pagado_pct";

const COLS: { key: SortKey; label: string; short: string }[] = [
  { key: "apropiacion_vigente", label: "Apropiación", short: "Aprop." },
  { key: "ejecucion_pct", label: "Compromiso %", short: "Comp." },
  { key: "obligado_pct", label: "Obligado %", short: "Obl." },
  { key: "pagado_pct", label: "Pagado %", short: "Pag." },
];

const STATE_FILTERS: { id: "all" | ExecState; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "acelerada", label: "Acelerada >85%" },
  { id: "normal", label: "Normal" },
  { id: "estancada", label: "Estancada <5%" },
];

export function BudgetExecutionsList({ sectors, onSelectEntity }: Props) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("ejecucion_pct");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [stateFilter, setStateFilter] = useState<"all" | ExecState>("all");

  const all = useMemo<PgnTreeEntity[]>(
    () => sectors.flatMap((s) => s.children || []),
    [sectors],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = all;
    if (q) {
      rows = rows.filter(
        (e) =>
          (e.nombre_entidad || "").toLowerCase().includes(q) ||
          (e.nombre_sector || "").toLowerCase().includes(q) ||
          (e.codigo_entidad || "").toLowerCase().includes(q),
      );
    }
    if (stateFilter !== "all") {
      rows = rows.filter((e) => execState(e.ejecucion_pct) === stateFilter);
    }
    const dir = sortDir === "desc" ? -1 : 1;
    return [...rows].sort((a, b) => {
      const av = a[sortKey] || 0;
      const bv = b[sortKey] || 0;
      return (av - bv) * dir;
    });
  }, [all, query, stateFilter, sortKey, sortDir]);

  const toggleSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else { setSortKey(k); setSortDir("desc"); }
  };

  return (
    <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h3 className="text-sm font-black text-white tracking-tight flex items-center gap-2">
            <ListFilter size={15} className="text-amber-300" /> Todas las ejecuciones
          </h3>
          <p className="text-[10px] text-slate-500 mt-0.5">
            {filtered.length} de {all.length} entidades · ordena por columna, filtra y haz clic para el detalle
          </p>
        </div>
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar entidad o sector…"
            className="bg-[#0f172a] border border-[#1e3054] rounded-lg pl-8 pr-7 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500/50 w-60"
          />
          {query && (
            <button onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Filtros de estado */}
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {STATE_FILTERS.map((f) => {
          const active = stateFilter === f.id;
          return (
            <button
              key={f.id}
              onClick={() => setStateFilter(f.id)}
              className={`px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors ${
                active ? "bg-amber-500/20 text-amber-200 border border-amber-500/40" : "text-slate-400 hover:text-white border border-transparent"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Cabecera de columnas */}
      <div className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_repeat(4,80px)] gap-2 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-[#1e3054]">
        <span>Entidad</span>
        {COLS.map((c) => (
          <button
            key={c.key}
            onClick={() => toggleSort(c.key)}
            className={`hidden sm:flex items-center justify-end gap-0.5 transition-colors ${sortKey === c.key ? "text-amber-300" : "hover:text-slate-300"}`}
          >
            {c.short}
            {sortKey === c.key && (sortDir === "desc" ? <ArrowDown size={10} /> : <ArrowUp size={10} />)}
          </button>
        ))}
      </div>

      {/* Filas */}
      <div className="max-h-[520px] overflow-y-auto divide-y divide-[#1e3054]/60">
        {filtered.length === 0 ? (
          <p className="text-[11px] text-slate-500 px-3 py-6 text-center">Sin coincidencias.</p>
        ) : (
          filtered.map((e, i) => {
            const meta = execMeta(e.ejecucion_pct);
            return (
              <button
                key={(e.codigo_entidad || "") + i}
                onClick={() => onSelectEntity(e as PgnEntity)}
                className="w-full grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_repeat(4,80px)] gap-2 px-3 py-2.5 text-left hover:bg-[#1e3054]/40 transition-colors items-center"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: meta.color }} />
                    <span className="text-[12px] text-white font-semibold truncate">{e.nombre_entidad || "—"}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 truncate block pl-3.5">{e.nombre_sector}</span>
                </div>
                {/* Móvil: resumen compacto */}
                <div className="sm:hidden text-right">
                  <span className={`text-[12px] font-black tabular-nums ${meta.textClass}`}>{fmtPct(e.ejecucion_pct, 1)}</span>
                  <span className="block text-[10px] text-cyan-300 tabular-nums">{fmtCOP(e.apropiacion_vigente)}</span>
                </div>
                {/* Desktop: 4 columnas */}
                <span className="hidden sm:block text-[11px] text-cyan-300 tabular-nums text-right">{fmtCOP(e.apropiacion_vigente)}</span>
                <span className={`hidden sm:block text-[11px] font-bold tabular-nums text-right ${meta.textClass}`}>{fmtPct(e.ejecucion_pct, 1)}</span>
                <span className="hidden sm:block text-[11px] text-amber-300/90 tabular-nums text-right">{fmtPct(e.obligado_pct, 1)}</span>
                <span className="hidden sm:block text-[11px] text-purple-300/90 tabular-nums text-right">{fmtPct(e.pagado_pct, 1)}</span>
              </button>
            );
          })
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
        {EXEC_LEGEND.map((l) => (
          <span key={l.state} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded" style={{ background: l.color }} /> {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
