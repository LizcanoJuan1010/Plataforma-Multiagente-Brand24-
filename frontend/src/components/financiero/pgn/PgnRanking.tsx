"use client";

import { useEffect, useState } from "react";
import { ArrowDownAZ, ArrowUpAZ, Award, RefreshCw } from "lucide-react";
import { fetchPgnRanking, fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import type { PgnEntity } from "@/lib/financiero/pgn-types";

interface Props {
  onSelectEntity?: (e: PgnEntity) => void;
}

export function PgnRanking({ onSelectEntity }: Props) {
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [rows, setRows] = useState<PgnEntity[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetchPgnRanking({ order, limit: 20 })
      .then((r) => setRows(r.rows || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, [order]);

  return (
    <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/30 flex items-center justify-center">
            <Award size={16} className="text-purple-300" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white tracking-tight">
              {order === "desc" ? "Top 20 ejecución más alta" : "Top 20 ejecución más baja"}
            </h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Filtra entidades con apropiación ≥ $1B COP.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setOrder("desc")}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition-colors ${
              order === "desc"
                ? "bg-red-500/20 text-red-300 border border-red-500/40"
                : "text-slate-500 hover:text-white"
            }`}
          >
            <ArrowDownAZ size={12} /> Acelerada
          </button>
          <button
            onClick={() => setOrder("asc")}
            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition-colors ${
              order === "asc"
                ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                : "text-slate-500 hover:text-white"
            }`}
          >
            <ArrowUpAZ size={12} /> Estancada
          </button>
          <button
            onClick={load}
            className="ml-1 p-1.5 rounded-lg hover:bg-amber-500/10 text-slate-400 hover:text-amber-300 transition-colors"
            title="Refrescar"
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Cargando ranking…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500">Sin datos.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-left text-slate-500 border-b border-[#1e3054]">
                <th className="py-2 px-2 font-bold uppercase tracking-wider text-[10px] w-8">#</th>
                <th className="py-2 px-2 font-bold uppercase tracking-wider text-[10px]">Entidad</th>
                <th className="py-2 px-2 font-bold uppercase tracking-wider text-[10px] hidden md:table-cell">Sector</th>
                <th className="py-2 px-2 font-bold uppercase tracking-wider text-[10px] text-right">Apropiación</th>
                <th className="py-2 px-2 font-bold uppercase tracking-wider text-[10px] text-right">Compromiso</th>
                <th className="py-2 px-2 font-bold uppercase tracking-wider text-[10px] text-right">Ejecución</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => {
                const pct = r.ejecucion_pct ?? 0;
                const color = pct > 85 ? "text-red-400" : pct < 5 ? "text-cyan-400" : "text-emerald-400";
                return (
                  <tr
                    key={r.codigo_entidad || idx}
                    onClick={() => onSelectEntity?.(r)}
                    className="border-b border-[#1e3054]/50 hover:bg-[#1e3054]/30 cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-2 text-slate-500 font-bold tabular-nums">{idx + 1}</td>
                    <td className="py-2 px-2 text-white truncate max-w-[200px]">{r.nombre_entidad}</td>
                    <td className="py-2 px-2 text-slate-400 truncate max-w-[160px] hidden md:table-cell">
                      {r.nombre_sector}
                    </td>
                    <td className="py-2 px-2 text-cyan-300 text-right tabular-nums">
                      {fmtCOP(r.apropiacion_vigente)}
                    </td>
                    <td className="py-2 px-2 text-slate-300 text-right tabular-nums hidden sm:table-cell md:table-cell">
                      {fmtCOP((r as { compromisos?: number }).compromisos)}
                    </td>
                    <td className={`py-2 px-2 text-right font-black tabular-nums ${color}`}>
                      {fmtPct(pct, 1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
