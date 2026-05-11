"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";

interface MonthAgg { month: string; count: number; value: number; flagged: number }
interface TopContractor { nit: string; name: string; contracts: number; total_value: number }
interface Profile {
  available: boolean;
  name: string;
  total_contracts?: number;
  total_value?: number;
  flagged_count?: number;
  monthly?: MonthAgg[];
  top_contractors?: TopContractor[];
  anomaly_flags?: Record<string, number>;
}

const fmtCOP = (v: number) => v >= 1e9 ? `$${(v/1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v/1e6).toFixed(0)}M` : `$${v.toFixed(0)}`;

export function EntityProfileModal({ name, onClose, onSelectNit }: { name: string; onClose: () => void; onSelectNit?: (nit: string) => void }) {
  const [data, setData] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/fiscal/entity/${encodeURIComponent(name)}/profile?days=365`)
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, [name]);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}>
      <div className="bg-[#0f172a] border border-amber-500/20 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-[#0f172a]/95 backdrop-blur-md border-b border-slate-800 p-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/70">Entidad</p>
            <h2 className="text-base font-black text-white mt-0.5 truncate">{name}</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {loading && <p className="text-sm text-slate-400">Cargando perfil…</p>}
          {data?.available && (
            <>
              <div className="grid grid-cols-3 gap-3 mb-5">
                <Stat label="Contratos" value={String(data.total_contracts || 0)} />
                <Stat label="Valor total" value={fmtCOP(data.total_value || 0)} color="text-amber-300" />
                <Stat label="Sospechosos" value={String(data.flagged_count || 0)} color="text-red-300" />
              </div>

              {data.monthly && data.monthly.length > 0 && (
                <div className="mb-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Actividad mensual</p>
                  <div className="h-48 bg-[#162036] rounded-xl p-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.monthly} margin={{ top: 5, right: 15, bottom: 5, left: 5 }}>
                        <XAxis dataKey="month" stroke="#475569" fontSize={10} />
                        <YAxis stroke="#475569" fontSize={10} />
                        <Tooltip
                          contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "8px", fontSize: 11 }}
                        />
                        <Bar dataKey="count" name="contratos" radius={[4, 4, 0, 0]}>
                          {data.monthly.map((m, i) => (
                            <Cell key={i} fill={m.flagged > 0 ? "#dc2626" : "#06b6d4"} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {data.top_contractors && data.top_contractors.length > 0 && (
                <div className="mb-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Top 10 contratistas</p>
                  <ul className="space-y-1">
                    {data.top_contractors.map((c, i) => (
                      <li key={c.nit} className="flex items-center justify-between gap-3 bg-[#162036] rounded-lg px-3 py-2 hover:border-cyan-500/30 border border-transparent transition-colors">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="text-[10px] font-mono text-slate-500">{i + 1}</span>
                          <code className="text-[11px] text-cyan-300 shrink-0">{c.nit}</code>
                          <span className="text-xs text-slate-300 truncate">{c.name}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[10px] text-slate-400">{c.contracts}c</span>
                          <span className="text-xs font-bold text-amber-300">{fmtCOP(c.total_value)}</span>
                          <button onClick={() => onSelectNit?.(c.nit)} className="text-[10px] text-cyan-400 hover:text-cyan-200 ml-1">Ver →</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {data.anomaly_flags && Object.keys(data.anomaly_flags).length > 0 && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Anomalías recurrentes</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(data.anomaly_flags).map(([flag, cnt]) => (
                      <span key={flag} className="text-[11px] px-2 py-1 rounded-md bg-red-500/10 text-red-300 border border-red-500/30">
                        {flag} <span className="font-bold">{cnt}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, color = "text-white" }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-[#162036] border border-slate-800 rounded-xl p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-xl font-black ${color} mt-1`}>{value}</p>
    </div>
  );
}
