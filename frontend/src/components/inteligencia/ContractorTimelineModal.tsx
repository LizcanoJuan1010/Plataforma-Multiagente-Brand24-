"use client";

import { useEffect, useState } from "react";
import { X, AlertTriangle, FileText } from "lucide-react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip,
} from "recharts";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";
import type { FiscalContract } from "@/types/fiscal";

interface MonthAgg { month: string; count: number; value: number; flagged: number }
interface ContractRow {
  id?: string;
  fecha_de_firma?: string;
  valor_del_contrato?: number;
  modalidad_de_contratacion?: string;
  nombre_entidad?: string;
  objeto_del_contrato?: string;
  anomaly_score?: number;
  anomaly_severity?: "critica" | "media";
}
interface Timeline {
  available: boolean;
  nit: string;
  name?: string;
  contracts?: ContractRow[];
  monthly?: MonthAgg[];
  by_modality?: Record<string, number>;
  entities?: string[];
  total_contracts?: number;
  total_value?: number;
  is_pulpo?: boolean;
}

const fmtCOP = (v: number): string => {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`;
  return `$${v.toFixed(0)}`;
};

export function ContractorTimelineModal({ nit, onClose }: { nit: string; onClose: () => void }) {
  const [data, setData] = useState<Timeline | null>(null);
  const [loading, setLoading] = useState(true);
  const [openContract, setOpenContract] = useState<FiscalContract | null>(null);

  useEffect(() => {
    fetch(`/api/fiscal/contractor/${encodeURIComponent(nit)}/timeline?days=730`)
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, [nit]);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}>
      <div className="bg-[#0f172a] border border-cyan-500/20 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-[#0f172a]/95 backdrop-blur-md border-b border-slate-800 p-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300/70">Contratista</p>
            <h2 className="text-base font-black text-white mt-0.5">{data?.name || `NIT ${nit}`}</h2>
            <code className="text-xs text-slate-400">{nit}</code>
          </div>
          <button onClick={onClose} className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {loading && <p className="text-sm text-slate-400">Cargando timeline…</p>}
          {data?.available && data.is_pulpo && (
            <div className="mb-4 flex items-start gap-3 bg-red-500/10 border border-red-500/30 rounded-xl p-3">
              <AlertTriangle size={18} className="text-red-400 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-red-300">Patrón pulpo detectado</p>
                <p className="text-xs text-red-200/80 mt-0.5">
                  Este contratista tiene contratos en {data.entities?.length} entidades distintas — posible red de influencia.
                </p>
              </div>
            </div>
          )}

          {data?.available && (
            <>
              <div className="grid grid-cols-3 gap-3 mb-5">
                <Stat label="Contratos" value={String(data.total_contracts || 0)} />
                <Stat label="Valor total" value={fmtCOP(data.total_value || 0)} color="text-amber-300" />
                <Stat label="Entidades" value={String(data.entities?.length || 0)} />
              </div>

              {data.monthly && data.monthly.length > 0 && (
                <div className="mb-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Valor mensual</p>
                  <div className="h-48 bg-[#162036] rounded-xl p-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.monthly} margin={{ top: 5, right: 15, bottom: 5, left: 5 }}>
                        <XAxis dataKey="month" stroke="#475569" fontSize={10} />
                        <YAxis stroke="#475569" fontSize={10} tickFormatter={(v) => `$${(v / 1e9).toFixed(1)}B`} />
                        <Tooltip
                          contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "8px", fontSize: 11 }}
                          formatter={(v) => [fmtCOP(Number(v) || 0), "valor"]}
                        />
                        <Line type="monotone" dataKey="value" stroke="#06b6d4" strokeWidth={2} dot={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {data.by_modality && Object.keys(data.by_modality).length > 0 && (
                <div className="mb-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Modalidades</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(data.by_modality).map(([mod, cnt]) => (
                      <span key={mod} className="text-[11px] px-2 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700">
                        {mod} <span className="text-cyan-300 font-bold">{cnt}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {data.entities && data.entities.length > 0 && (
                <div className="mb-5">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">Entidades involucradas ({data.entities.length})</p>
                  <ul className="text-xs space-y-1 max-h-60 overflow-auto bg-[#162036] rounded-xl p-3">
                    {data.entities.map((e, i) => (
                      <li key={i} className="text-slate-300">· {e}</li>
                    ))}
                  </ul>
                </div>
              )}

              {data.contracts && data.contracts.length > 0 && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-2">
                    Contratos ({data.contracts.length})
                    <span className="ml-2 text-slate-600 font-normal normal-case tracking-normal">click para ver detalle</span>
                  </p>
                  <ul className="space-y-1.5 max-h-72 overflow-auto bg-[#162036] rounded-xl p-3">
                    {data.contracts.map((row, i) => {
                      const sev = row.anomaly_severity;
                      const borderColor =
                        sev === "critica" ? "border-red-500/40" :
                        sev === "media" ? "border-amber-500/40" :
                        "border-slate-700/40";
                      return (
                        <li key={row.id || i}>
                          <button
                            type="button"
                            onClick={() => setOpenContract({
                              // Adaptamos al shape FiscalContract; los campos faltantes
                              // los rellenará /api/fiscal/contract/{id}/full
                              id: row.id,
                              nombre_entidad: row.nombre_entidad || "",
                              documento_proveedor: nit,
                              proveedor_adjudicado: data.name,
                              valor_del_contrato: Number(row.valor_del_contrato || 0),
                              modalidad_de_contratacion: row.modalidad_de_contratacion || "",
                              fecha_de_firma: row.fecha_de_firma || "",
                              objeto_del_contrato: row.objeto_del_contrato,
                              anomaly_score: row.anomaly_score,
                              anomaly_severity: row.anomaly_severity,
                            })}
                            className={`w-full text-left p-2.5 rounded-lg border ${borderColor} bg-slate-900/40 hover:bg-slate-800/60 transition-colors`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-slate-200 truncate">
                                  {row.nombre_entidad || "(sin entidad)"}
                                </p>
                                <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                  {(row.objeto_del_contrato || "(sin objeto)").slice(0, 100)}
                                </p>
                                <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                                  <span>{row.fecha_de_firma?.slice(0, 10) || "n/d"}</span>
                                  <span>·</span>
                                  <span>{row.modalidad_de_contratacion || "—"}</span>
                                  {sev && (
                                    <>
                                      <span>·</span>
                                      <span className={
                                        sev === "critica" ? "text-red-400 font-bold" :
                                        "text-amber-400 font-bold"
                                      }>
                                        {sev.toUpperCase()} {row.anomaly_score?.toFixed(1)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 text-cyan-300 shrink-0">
                                <span className="text-xs font-bold">
                                  {fmtCOP(Number(row.valor_del_contrato) || 0)}
                                </span>
                                <FileText size={12} className="text-slate-500" />
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {openContract && (
        <ContractDetailModal
          contract={openContract}
          onClose={() => setOpenContract(null)}
        />
      )}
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
