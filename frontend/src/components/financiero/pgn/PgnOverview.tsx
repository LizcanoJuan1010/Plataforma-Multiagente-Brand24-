"use client";

import { useEffect, useState } from "react";
import { TrendingUp, RefreshCw, AlertCircle, Activity, ArrowRight } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
} from "recharts";
import { fetchPgnOverview, fmtCOP, fmtPct } from "@/lib/financiero/pgn-api";
import type { PgnOverviewResponse } from "@/lib/financiero/pgn-types";

interface Props {
  onJumpToSectors?: () => void;
  onJumpToAlerts?: () => void;
}

export function PgnOverview({ onJumpToSectors, onJumpToAlerts }: Props) {
  const [data, setData] = useState<PgnOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [alertsCount, setAlertsCount] = useState<number | null>(null);

  const load = () => {
    setLoading(true);
    fetchPgnOverview()
      .then(setData)
      .catch(() => setData({ available: false }))
      .finally(() => setLoading(false));
    // Conteo de alertas (best-effort, no bloqueante)
    fetch(`${process.env.NEXT_PUBLIC_PALOMA_OS_URL || ""}/api/budget/alerts?limit=200`)
      .then(r => r.json())
      .then(j => setAlertsCount(j?.total ?? 0))
      .catch(() => setAlertsCount(null));
  };

  useEffect(load, []);

  if (loading) {
    return (
      <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5">
        <p className="text-sm text-slate-400">Cargando snapshot PGN…</p>
      </div>
    );
  }

  if (!data?.available) {
    return (
      <div className="bg-[#162036] border border-amber-500/30 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <AlertCircle size={18} className="text-amber-400 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-white">Sin snapshot PGN</p>
            <p className="text-xs text-amber-200/80 mt-1">
              El job <code className="text-amber-300">budget_daily_scan</code> corre 6:35 AM Colombia.
              Disparar manual: <code className="text-amber-300">POST /api/budget/scan-now</code>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const t = data.totals!;
  const topSectors = (data.sectors || []).slice(0, 8);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-emerald-500/20 border border-amber-500/30 flex items-center justify-center">
              <TrendingUp size={16} className="text-amber-300" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white tracking-tight">
                Vista General · Ejecución PGN
              </h3>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Snapshot {data.observed_date} · {data.total_rows} entidades · datos.gov.co (xjxk-qhsc)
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
          <KPI label="Apropiación 2026" value={fmtCOP(t.apropiacion_vigente)} sub="COP" color="text-cyan-300" />
          <KPI label="Compromisos" value={fmtPct(t.ejecucion_pct)} sub={fmtCOP(t.compromisos)} color="text-emerald-300" />
          <KPI label="Obligaciones" value={fmtPct(t.obligado_pct)} sub={fmtCOP(t.obligaciones)} color="text-amber-300" />
          <KPI label="Pagado" value={fmtPct(t.pagado_pct)} sub={fmtCOP(t.pagos)} color="text-purple-300" />
        </div>

        {/* Cadena de gasto */}
        <SpendingChain totals={t} />
      </div>

      {/* Mini summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          onClick={onJumpToSectors}
          className="text-left bg-[#162036] border border-[#1e3054] hover:border-emerald-500/40 rounded-2xl p-4 transition-colors group"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
              Sectores activos
            </span>
            <ArrowRight size={14} className="text-slate-500 group-hover:text-emerald-300 transition-colors" />
          </div>
          <p className="text-2xl font-black text-white">{data.sectors?.length ?? 0}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">drill-down por entidad →</p>
        </button>
        <button
          onClick={onJumpToAlerts}
          className="text-left bg-[#162036] border border-[#1e3054] hover:border-amber-500/40 rounded-2xl p-4 transition-colors group"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
              Anomalías detectadas
            </span>
            <ArrowRight size={14} className="text-slate-500 group-hover:text-amber-300 transition-colors" />
          </div>
          <p className="text-2xl font-black text-white">
            {alertsCount ?? "—"}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            ejecución acelerada / estancada →
          </p>
        </button>
      </div>

      {/* Top sectores */}
      <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-3">
          Top 8 sectores por apropiación
        </p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={topSectors} layout="vertical" margin={{ left: 20, right: 30 }}>
              <XAxis type="number" stroke="#475569" fontSize={10} tickFormatter={(v) => fmtCOP(v)} />
              <YAxis type="category" dataKey="nombre" stroke="#94a3b8" fontSize={10} width={140}
                tickFormatter={(v) => v.length > 22 ? v.slice(0, 22) + "…" : v} />
              <Tooltip
                contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "8px", fontSize: 11 }}
                formatter={((v: number) => [`${fmtCOP(Number(v))} COP`, "Apropiación"]) as never}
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
          <Legend color="#10b981" label="ejecución normal" />
          <Legend color="#dc2626" label="acelerada (>85%)" />
          <Legend color="#0891b2" label="estancada (<5%)" />
        </div>
      </div>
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

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-2 h-2 rounded" style={{ background: color }} />
      {label}
    </span>
  );
}

function SpendingChain({ totals }: { totals: NonNullable<PgnOverviewResponse["totals"]> }) {
  // 4-step funnel: Apropiación → Compromiso → Obligación → Pago
  const steps = [
    { label: "Apropiación", pct: 100, color: "from-cyan-500 to-cyan-400" },
    { label: "Compromiso", pct: totals.ejecucion_pct, color: "from-emerald-500 to-emerald-400" },
    { label: "Obligación", pct: totals.obligado_pct, color: "from-amber-500 to-amber-400" },
    { label: "Pago", pct: totals.pagado_pct, color: "from-purple-500 to-purple-400" },
  ];
  return (
    <div>
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2 flex items-center gap-1.5">
        <Activity size={11} /> Cadena de gasto
      </p>
      <div className="space-y-1.5">
        {steps.map((s) => (
          <div key={s.label} className="flex items-center gap-3">
            <span className="text-[11px] text-slate-400 w-24 shrink-0">{s.label}</span>
            <div className="flex-1 h-2.5 rounded-full bg-[#0f172a] overflow-hidden">
              <div
                className={`h-full bg-gradient-to-r ${s.color} transition-all`}
                style={{ width: `${Math.min(s.pct, 100)}%` }}
              />
            </div>
            <span className="text-[11px] font-bold text-white tabular-nums w-12 text-right">
              {fmtPct(s.pct, 1)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
