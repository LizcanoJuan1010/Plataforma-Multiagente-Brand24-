"use client";

import { useEffect, useState } from "react";
import { X, FileText, Search } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";
import type { FiscalContract } from "@/types/fiscal";

interface MonthAgg { month: string; count: number; value: number; flagged: number }
interface TopContractor { nit: string; name: string; contracts: number; total_value: number }
interface ContractRow {
  id?: string;
  nombre_entidad?: string;
  fecha_de_firma?: string;
  valor_del_contrato?: number;
  modalidad_de_contratacion?: string;
  documento_proveedor?: string;
  proveedor_adjudicado?: string;
  objeto_del_contrato?: string;
  anomaly_score?: number;
  anomaly_severity?: "critica" | "media";
}
interface Profile {
  available: boolean;
  name: string;
  matched_by?: "exact" | "keyword" | "none";
  matched_keyword?: string | null;
  total_contracts?: number;
  total_value?: number;
  flagged_count?: number;
  monthly?: MonthAgg[];
  top_contractors?: TopContractor[];
  anomaly_flags?: Record<string, number>;
  contracts?: ContractRow[];
}

const fmtCOP = (v: number) => v >= 1e9 ? `$${(v/1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v/1e6).toFixed(0)}M` : `$${v.toFixed(0)}`;

export function EntityProfileModal({ name, onClose, onSelectNit }: { name: string; onClose: () => void; onSelectNit?: (nit: string) => void }) {
  const [data, setData] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [contractQuery, setContractQuery] = useState("");
  const [openContract, setOpenContract] = useState<FiscalContract | null>(null);

  useEffect(() => {
    fetch(`/api/fiscal/entity/${encodeURIComponent(name)}/profile?days=365`)
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, [name]);

  const filteredContracts = (data?.contracts || []).filter((c) => {
    if (!contractQuery) return true;
    const q = contractQuery.toLowerCase();
    return (
      (c.proveedor_adjudicado || "").toLowerCase().includes(q) ||
      (c.objeto_del_contrato || "").toLowerCase().includes(q) ||
      (c.documento_proveedor || "").includes(q) ||
      (c.modalidad_de_contratacion || "").toLowerCase().includes(q)
    );
  });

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

              {/* Nota: match por nombre cuando la entidad presupuestal no calza literal con SECOP */}
              {data.matched_by === "keyword" && data.matched_keyword && (
                <div className="mb-5 rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-3 py-2.5">
                  <p className="text-[11px] text-cyan-200/90 leading-relaxed">
                    <span className="font-bold">Coincidencia por nombre:</span>{" "}
                    «{data.matched_keyword}». La entidad presupuestal agrupa varias unidades que en
                    SECOP tienen registros propios (cada base/comando/dirección). Se muestran los
                    contratos cuyo nombre contiene ese término.
                  </p>
                </div>
              )}

              {/* Estado vacío explicativo */}
              {(data.total_contracts || 0) === 0 && (
                <div className="mb-5 rounded-xl border border-slate-700/50 bg-[#162036] px-4 py-5 text-center">
                  <p className="text-sm font-bold text-slate-300">Sin contratos asociados</p>
                  <p className="text-[11px] text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
                    No se encontraron contratos de SECOP para esta entidad presupuestal en los
                    últimos 365 días. Esto suele pasar cuando el nombre del presupuesto (PGN) no
                    coincide con el de SECOP, o cuando la entidad ejecuta vía unidades con razón
                    social distinta.
                  </p>
                </div>
              )}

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
                <div className="mb-5">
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

              {/* Lista de contratos (clickeables) */}
              {data.contracts && data.contracts.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
                      Contratos ({filteredContracts.length} de {data.contracts.length})
                    </p>
                  </div>
                  <div className="relative mb-2">
                    <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      value={contractQuery}
                      onChange={(e) => setContractQuery(e.target.value)}
                      placeholder="Filtrar por proveedor, NIT, objeto, modalidad…"
                      className="w-full bg-[#162036] rounded-lg pl-9 pr-3 py-2 text-[11px] text-slate-200 border border-slate-700/50 outline-none focus:ring-1 focus:ring-cyan-500"
                    />
                  </div>
                  <ul className="space-y-1 max-h-72 overflow-auto">
                    {filteredContracts.slice(0, 300).map((row, i) => {
                      const sev = row.anomaly_severity;
                      const borderColor =
                        sev === "critica" ? "border-red-500/40" :
                        sev === "media" ? "border-amber-500/40" :
                        "border-slate-700/30";
                      const val = Number(row.valor_del_contrato || 0);
                      return (
                        <li key={row.id || i}>
                          <button
                            type="button"
                            onClick={() => setOpenContract({
                              id: row.id,
                              nombre_entidad: row.nombre_entidad || name,
                              documento_proveedor: row.documento_proveedor || "",
                              proveedor_adjudicado: row.proveedor_adjudicado,
                              valor_del_contrato: val,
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
                                <p className="text-xs text-slate-200 font-medium truncate">
                                  {row.proveedor_adjudicado || row.documento_proveedor || "(sin proveedor)"}
                                </p>
                                {data.matched_by === "keyword" && row.nombre_entidad && row.nombre_entidad !== name && (
                                  <p className="text-[9px] text-cyan-300/70 truncate mt-0.5">
                                    {row.nombre_entidad}
                                  </p>
                                )}
                                <p className="text-[10px] text-slate-500 truncate mt-0.5">
                                  {(row.objeto_del_contrato || "").slice(0, 120) || "(sin objeto)"}
                                </p>
                                <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                                  <span>{row.fecha_de_firma?.slice(0, 10) || "n/d"}</span>
                                  <span>·</span>
                                  <span>{row.modalidad_de_contratacion || "—"}</span>
                                  {sev && (
                                    <>
                                      <span>·</span>
                                      <span className={sev === "critica" ? "text-red-400 font-bold" : "text-amber-400 font-bold"}>
                                        {sev.toUpperCase()} {row.anomaly_score?.toFixed(1)}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 text-cyan-300 shrink-0">
                                <span className="text-xs font-bold">{fmtCOP(val)}</span>
                                <FileText size={11} className="text-slate-500" />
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
        <ContractDetailModal contract={openContract} onClose={() => setOpenContract(null)} />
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
