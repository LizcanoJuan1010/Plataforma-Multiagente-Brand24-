"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { TrendingUp, RefreshCw, AlertCircle, ArrowRight } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
} from "recharts";

interface SectorRow {
  nombre: string;
  apropiacion: number;
  compromisos: number;
  ejecucion_pct: number;
  entidades: number;
}
interface Overview {
  available: boolean;
  observed_date?: string;
  totals?: {
    apropiacion_vigente: number;
    compromisos: number;
    obligaciones: number;
    pagos: number;
    ejecucion_pct: number;
    obligado_pct: number;
    pagado_pct: number;
  };
  sectors?: SectorRow[];
  total_rows?: number;
}

const fmtCOP = (v: number): string => {
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)} B`;      // billones (10^12)
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)} mil M`;    // mil millones (10^9)
  if (v >= 1e6) return `${(v / 1e6).toFixed(0)} M`;        // millones (10^6)
  return v.toFixed(0);
};

export function BudgetExecutionPanel({ className = "" }: { className?: string }) {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    fetch("/api/budget/overview")
      .then(r => r.json())
      .then(setData)
      .catch(() => setData({ available: false }))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) {
    return (
      <div className={`bg-[#162036] border border-[#1e3054] rounded-2xl p-5 ${className}`}>
        <p className="text-sm text-slate-400">Cargando ejecución presupuestal…</p>
      </div>
    );
  }

  if (!data?.available) {
    return (
      <div className={`bg-[#162036] border border-amber-500/30 rounded-2xl p-5 ${className}`}>
        <div className="flex items-start gap-3">
          <AlertCircle size={18} className="text-amber-400 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-white">Presupuesto Nacional</p>
            <p className="text-xs text-amber-200/80 mt-1">
              Aún no hay snapshot. El job <code className="text-amber-300">budget_daily_scan</code>{" "}
              corre cada día a las 6:35 AM. También puedes dispararlo manualmente:
            </p>
            <code className="block text-[10px] text-slate-400 mt-2">
              POST /api/budget/scan-now
            </code>
          </div>
        </div>
      </div>
    );
  }

  const t = data.totals!;
  const topSectors = (data.sectors || []).slice(0, 8);

  return (
    <div className={`bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6 ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-amber-500/30 flex items-center justify-center">
            <TrendingUp size={16} className="text-amber-300" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white tracking-tight">
              Presupuesto General de la Nación
            </h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Snapshot {data.observed_date} · {data.total_rows} filas · Fuente: datos.gov.co (xjxk-qhsc)
            </p>
          </div>
        </div>
        <button
          onClick={load}
          className="p-1.5 rounded-lg hover:bg-amber-500/10 text-slate-400 hover:text-amber-300 transition-colors"
          title="Refrescar"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <KPI label="Apropiación 2026" value={`$${fmtCOP(t.apropiacion_vigente)}`} sub="COP" color="text-cyan-300" />
        <KPI label="Compromisos" value={`${t.ejecucion_pct}%`} sub={`$${fmtCOP(t.compromisos)}`} color="text-emerald-300" />
        <KPI label="Obligaciones" value={`${t.obligado_pct}%`} sub={`$${fmtCOP(t.obligaciones)}`} color="text-amber-300" />
        <KPI label="Pagado" value={`${t.pagado_pct}%`} sub={`$${fmtCOP(t.pagos)}`} color="text-purple-300" />
      </div>

      {/* Top sectores */}
      <div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-3">
          Top sectores por apropiación
        </p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topSectors} layout="vertical" margin={{ left: 20, right: 30 }}>
              <XAxis type="number" stroke="#475569" fontSize={10} tickFormatter={(v) => `$${fmtCOP(v)}`} />
              <YAxis type="category" dataKey="nombre" stroke="#94a3b8" fontSize={10} width={140}
                tickFormatter={(v) => v.length > 22 ? v.slice(0, 22) + "…" : v} />
              <Tooltip
                contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "8px", fontSize: 11 }}
                formatter={(v, name) => [`$${fmtCOP(Number(v) || 0)} COP`, name]}
                labelStyle={{ color: "#e2e8f0" }}
              />
              <Bar dataKey="apropiacion" name="Apropiación" radius={[0, 4, 4, 0]}>
                {topSectors.map((s, i) => (
                  <Cell key={i}
                    fill={s.ejecucion_pct > 85 ? "#dc2626" : s.ejecucion_pct < 5 ? "#0891b2" : "#10b981"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded bg-[#10b981]" /> ejecución normal
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded bg-[#dc2626]" /> ejecución acelerada (&gt;85%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded bg-[#0891b2]" /> ejecución estancada (&lt;5%)
          </span>
        </div>
      </div>

      {/* CTA → módulo interactivo en Control Fiscal */}
      <Link
        href="/agentes-control/presupuesto"
        className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500/15 to-emerald-500/15 border border-amber-500/30 hover:border-amber-400/60 text-amber-200 hover:text-white py-2.5 text-[12px] font-bold transition-colors"
      >
        Ver presupuesto interactivo — mapa, anillos y flujo
        <ArrowRight size={14} />
      </Link>
    </div>
  );
}

function KPI({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div className="bg-[#0f172a] border border-[#1e3054] rounded-xl p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-xl sm:text-2xl font-black ${color} mt-1`}>{value}</p>
      <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>
    </div>
  );
}
