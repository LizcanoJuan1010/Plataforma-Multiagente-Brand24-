"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Zap, Snowflake, Filter, RefreshCw } from "lucide-react";
import { fetchPgnAlerts } from "@/lib/financiero/pgn-api";
import type { PgnAlert } from "@/lib/financiero/pgn-types";

const SEVERITY_STYLE: Record<string, { bg: string; border: string; text: string; icon: typeof AlertTriangle }> = {
  critical: { bg: "bg-red-500/10", border: "border-red-500/40", text: "text-red-300", icon: Zap },
  warning: { bg: "bg-amber-500/10", border: "border-amber-500/40", text: "text-amber-300", icon: AlertTriangle },
  info: { bg: "bg-cyan-500/10", border: "border-cyan-500/40", text: "text-cyan-300", icon: Snowflake },
};

export function PgnAnomalias() {
  const [alerts, setAlerts] = useState<PgnAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [severity, setSeverity] = useState<"" | "info" | "warning" | "critical">("");

  const load = () => {
    setLoading(true);
    fetchPgnAlerts({
      limit: 100,
      severity: severity || undefined,
    })
      .then((r) => setAlerts(r.rows || []))
      .catch(() => setAlerts([]))
      .finally(() => setLoading(false));
  };

  useEffect(load, [severity]);

  const counts = useMemo(() => {
    const c = { critical: 0, warning: 0, info: 0 };
    for (const a of alerts) {
      if (a.severity in c) c[a.severity as keyof typeof c]++;
    }
    return c;
  }, [alerts]);

  return (
    <div className="space-y-4">
      {/* Top counters */}
      <div className="grid grid-cols-3 gap-3">
        <CounterCard label="Críticas" count={counts.critical} severity="critical" />
        <CounterCard label="Advertencias" count={counts.warning} severity="warning" />
        <CounterCard label="Informativas" count={counts.info} severity="info" />
      </div>

      <div className="bg-[#162036] border border-[#1e3054] rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-black text-white tracking-tight">
              Anomalías presupuestales
            </h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Generadas por <code className="text-amber-300">budget_daily_scan</code> (heurísticas conservadoras).
            </p>
          </div>
          <button
            onClick={load}
            className="p-1.5 rounded-lg hover:bg-amber-500/10 text-slate-400 hover:text-amber-300 transition-colors"
            title="Refrescar"
          >
            <RefreshCw size={14} />
          </button>
        </div>

        {/* Filter chips */}
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          <Filter size={12} className="text-slate-500" />
          <FilterChip active={severity === ""} onClick={() => setSeverity("")} label="Todas" />
          <FilterChip active={severity === "critical"} onClick={() => setSeverity("critical")} label="Críticas" color="red" />
          <FilterChip active={severity === "warning"} onClick={() => setSeverity("warning")} label="Advertencias" color="amber" />
          <FilterChip active={severity === "info"} onClick={() => setSeverity("info")} label="Informativas" color="cyan" />
        </div>

        {loading ? (
          <p className="text-sm text-slate-400">Cargando anomalías…</p>
        ) : alerts.length === 0 ? (
          <div className="text-center py-10">
            <AlertTriangle size={24} className="text-slate-600 mx-auto mb-2" />
            <p className="text-sm text-slate-500">Sin anomalías que mostrar.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {alerts.map((a) => {
              const style = SEVERITY_STYLE[a.severity] || SEVERITY_STYLE.info;
              const Icon = style.icon;
              return (
                <div
                  key={a.id}
                  className={`${style.bg} ${style.border} border rounded-xl p-3 flex items-start gap-3`}
                >
                  <div className="shrink-0 mt-0.5">
                    <Icon size={16} className={style.text} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[12px] font-bold ${style.text} truncate`}>
                      {a.title}
                    </p>
                    <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                      {a.message}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {new Date(a.timestamp).toLocaleString("es-CO")}
                      {a.agent_name && <> · {a.agent_name}</>}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function CounterCard({ label, count, severity }: { label: string; count: number; severity: "critical" | "warning" | "info" }) {
  const style = SEVERITY_STYLE[severity];
  return (
    <div className={`${style.bg} ${style.border} border rounded-xl p-3`}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className={`text-2xl font-black mt-1 ${style.text}`}>{count}</p>
    </div>
  );
}

function FilterChip({
  active, onClick, label, color = "slate",
}: { active: boolean; onClick: () => void; label: string; color?: string }) {
  const colorMap: Record<string, string> = {
    slate: "border-slate-500/40 text-slate-300",
    red: "border-red-500/40 text-red-300",
    amber: "border-amber-500/40 text-amber-300",
    cyan: "border-cyan-500/40 text-cyan-300",
  };
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
        active
          ? `${colorMap[color]} bg-[#1e3054]/60`
          : "border-[#1e3054] text-slate-500 hover:text-white"
      }`}
    >
      {label}
    </button>
  );
}
