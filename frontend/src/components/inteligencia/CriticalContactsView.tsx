"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Building2, Network, ArrowRight } from "lucide-react";

interface PulpoContractor {
  type: "pulpo";
  nit: string;
  name: string;
  entidades_count: number;
  entidades: string[];
  total_score: number;
  total_value: number;
  contracts: number;
  tags: string[];
}
interface HeavyEntity {
  type: "entity_heavy";
  name: string;
  flagged_count: number;
  directa_count: number;
  total_score: number;
  total_value: number;
  tags: string[];
}
interface Data {
  available: boolean;
  pulpo?: PulpoContractor[];
  heavy_entities?: HeavyEntity[];
}

const fmtCOP = (v: number): string => {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)} B`;      // billones (10^12)
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)} mil M`;    // mil millones (10^9)
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)} M`;        // millones (10^6)
  return `$${v.toFixed(0)}`;
};

export function CriticalContactsView({
  onSelectNit,
  onSelectEntity,
}: {
  onSelectNit?: (nit: string) => void;
  onSelectEntity?: (name: string) => void;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"pulpo" | "heavy">("pulpo");

  useEffect(() => {
    fetch("/api/fiscal/critical-contacts?limit=50")
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-slate-400 p-6">Cargando contactos críticos…</p>;
  if (!data?.available) return <p className="text-sm text-red-400 p-6">No disponible.</p>;

  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b border-slate-800">
        <TabBtn active={tab === "pulpo"} onClick={() => setTab("pulpo")} icon={<Network size={14} />}
          label={`NITs Pulpo (${data.pulpo?.length || 0})`} />
        <TabBtn active={tab === "heavy"} onClick={() => setTab("heavy")} icon={<Building2 size={14} />}
          label={`Entidades pesadas (${data.heavy_entities?.length || 0})`} />
      </div>

      {tab === "pulpo" && (
        <div className="space-y-2">
          {(data.pulpo || []).map((p, i) => (
            <div key={p.nit} className="bg-[#162036] border border-[#1e3054] hover:border-red-500/40 rounded-xl p-3 sm:p-4 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider text-red-400 bg-red-500/10 border border-red-500/30 px-1.5 py-0.5 rounded">
                      PULPO
                    </span>
                    <span className="text-xs font-mono text-slate-400">#{i + 1}</span>
                    <code className="text-[11px] text-cyan-300">{p.nit}</code>
                  </div>
                  <p className="text-sm font-semibold text-white mt-1 truncate">{p.name || "(sin razón social)"}</p>
                  <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
                    <span>{p.entidades_count} entidades distintas</span>
                    <span>·</span>
                    <span>{p.contracts} contratos</span>
                    <span>·</span>
                    <span className="text-amber-300 font-semibold">{fmtCOP(p.total_value)}</span>
                  </div>
                  {p.entidades.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {p.entidades.slice(0, 5).map((e, j) => (
                        <span key={j} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {e.length > 35 ? e.slice(0, 35) + "…" : e}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => onSelectNit?.(p.nit)}
                  className="text-cyan-400 hover:text-cyan-300 p-1.5 rounded hover:bg-cyan-500/10 shrink-0"
                  title="Ver timeline"
                >
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ))}
          {!data.pulpo?.length && (
            <p className="text-xs text-slate-500 italic p-4">Sin NITs pulpo detectados con datos actuales.</p>
          )}
        </div>
      )}

      {tab === "heavy" && (
        <div className="space-y-2">
          {(data.heavy_entities || []).map((e, i) => (
            <div key={e.name} className="bg-[#162036] border border-[#1e3054] hover:border-amber-500/40 rounded-xl p-3 sm:p-4 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                      HEAVY
                    </span>
                    <span className="text-xs font-mono text-slate-400">#{i + 1}</span>
                  </div>
                  <p className="text-sm font-semibold text-white mt-1">{e.name}</p>
                  <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1 flex-wrap">
                    <span className="text-red-300">{e.flagged_count} contratos sospechosos</span>
                    {e.directa_count > 0 && (
                      <>
                        <span>·</span>
                        <span>{e.directa_count} contratación directa</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="text-amber-300 font-semibold">{fmtCOP(e.total_value)}</span>
                    <span>·</span>
                    <span>score {e.total_score.toFixed(0)}</span>
                  </div>
                </div>
                <button
                  onClick={() => onSelectEntity?.(e.name)}
                  className="text-amber-400 hover:text-amber-300 p-1.5 rounded hover:bg-amber-500/10 shrink-0"
                  title="Ver perfil"
                >
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ))}
          {!data.heavy_entities?.length && (
            <p className="text-xs text-slate-500 italic p-4">Sin entidades pesadas detectadas.</p>
          )}
        </div>
      )}
    </div>
  );
}

function TabBtn({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 -mb-px ${
        active ? "text-cyan-300 border-cyan-400" : "text-slate-500 border-transparent hover:text-slate-300"
      }`}>
      {icon} {label}
    </button>
  );
}
