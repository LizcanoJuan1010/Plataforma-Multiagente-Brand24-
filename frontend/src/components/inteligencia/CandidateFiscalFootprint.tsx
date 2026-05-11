"use client";

import { useEffect, useState } from "react";
import { Network, AlertTriangle, ExternalLink } from "lucide-react";

interface Link {
  type: "entity" | "contractor_nit";
  value: string;
  label: string;
  score: number;
  mentions?: number;
  evidence?: string[];
}
interface Footprint {
  available: boolean;
  candidate_id: string;
  links?: Link[];
  evidence_count?: number;
  updated_at?: string;
  disclaimer: string;
}

export function CandidateFiscalFootprint({
  candidateId,
  onSelectNit,
  onSelectEntity,
}: {
  candidateId: string;
  onSelectNit?: (nit: string) => void;
  onSelectEntity?: (name: string) => void;
}) {
  const [data, setData] = useState<Footprint | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/candidates/${candidateId}/fiscal-footprint`)
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, [candidateId]);

  if (loading) return <p className="text-sm text-slate-400 p-4">Cargando huella fiscal…</p>;

  return (
    <div className="space-y-3">
      {/* Disclaimer obligatorio */}
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-start gap-2.5">
        <AlertTriangle size={16} className="text-amber-400 mt-0.5 shrink-0" />
        <p className="text-xs text-amber-200/90 leading-relaxed">
          {data?.disclaimer || "Correlación estadística, no imputación."}
        </p>
      </div>

      {data?.available ? (
        <>
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>{data.evidence_count} items analizados · {data.links?.length || 0} correlaciones</span>
            <span>Actualizado {data.updated_at?.slice(0, 16)}</span>
          </div>

          <div className="space-y-2">
            {(data.links || []).map((l, i) => (
              <div key={`${l.type}-${l.value}`} className="bg-[#162036] border border-[#1e3054] hover:border-cyan-500/40 rounded-xl p-3 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${
                        l.type === "entity"
                          ? "text-emerald-300 bg-emerald-500/10 border border-emerald-500/30"
                          : "text-cyan-300 bg-cyan-500/10 border border-cyan-500/30"
                      }`}>
                        {l.type === "entity" ? "ENTIDAD" : "NIT"}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">#{i + 1}</span>
                      <span className="text-[10px] text-slate-400">score {l.score}</span>
                    </div>
                    <p className="text-sm font-semibold text-white mt-1 truncate">{l.label}</p>
                    {l.mentions !== undefined && (
                      <p className="text-[11px] text-slate-400 mt-0.5">{l.mentions} co-menciones detectadas</p>
                    )}
                    {l.evidence && l.evidence.length > 0 && (
                      <ul className="text-[10px] text-slate-500 mt-1 space-y-0.5">
                        {l.evidence.slice(0, 2).map((e, j) => (
                          <li key={j} className="truncate">· {e}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    onClick={() => l.type === "entity" ? onSelectEntity?.(l.value) : onSelectNit?.(l.value)}
                    className="text-cyan-400 hover:text-cyan-200 p-1.5 rounded hover:bg-cyan-500/10 shrink-0"
                    title="Ver detalle"
                  >
                    <ExternalLink size={14} />
                  </button>
                </div>
              </div>
            ))}
            {!data.links?.length && (
              <p className="text-xs text-slate-500 italic p-4 text-center">
                Sin correlaciones detectadas con threshold conservador.
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="text-xs text-slate-400 italic p-4 text-center">
          {data?.disclaimer}
        </p>
      )}
    </div>
  );
}
