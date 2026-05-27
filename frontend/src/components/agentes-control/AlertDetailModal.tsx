"use client";

import { useEffect, useState } from "react";
import {
  X, AlertTriangle, Shield, Info, Loader2, FileText, Calendar, Building2,
} from "lucide-react";
import type { FiscalAlert, FiscalContract } from "@/types/fiscal";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const severityStyles: Record<string, { color: string; icon: typeof AlertTriangle; bg: string; border: string }> = {
  critica: { color: "text-red-400", icon: AlertTriangle, bg: "bg-red-500/10", border: "border-red-500/20" },
  media:   { color: "text-yellow-400", icon: Shield, bg: "bg-yellow-500/10", border: "border-yellow-500/20" },
  info:    { color: "text-emerald-400", icon: Info, bg: "bg-emerald-500/10", border: "border-emerald-500/20" },
};

function fmtCOP(value: number | string | undefined | null): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n) || n === 0) return undefined;
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  return `$${n.toLocaleString("es-CO")}`;
}

export function AlertDetailModal({
  alert, onClose,
}: {
  alert: FiscalAlert;
  onClose: () => void;
}) {
  const [contracts, setContracts] = useState<FiscalContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [openContract, setOpenContract] = useState<FiscalContract | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  useEffect(() => {
    setLoading(true);
    fetch(`${PALOMA_OS_URL}/api/fiscal/alerts/${encodeURIComponent(alert.id)}/contracts`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        if (data && Array.isArray(data.contracts)) {
          setContracts(data.contracts);
        }
      })
      .catch(() => { /* silent */ })
      .finally(() => setLoading(false));
  }, [alert.id]);

  const style = severityStyles[alert.severity] || severityStyles.info;
  const Icon = style.icon;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      <div
        className="relative w-full max-w-3xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#0f1729] rounded-[24px] border border-gray-100 dark:border-[#1e3054] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`sticky top-0 z-10 bg-white dark:bg-[#0f1729] border-b border-gray-100 dark:border-[#1e3054] px-6 py-4 flex items-start justify-between rounded-t-[24px] gap-4`}>
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${style.bg} border ${style.border}`}>
              <Icon size={18} className={style.color} />
            </div>
            <div className="min-w-0">
              <p className={`text-[10px] font-black uppercase tracking-widest ${style.color}`}>
                Alerta Fiscal · {alert.severity.toUpperCase()}
              </p>
              <h2 className="text-sm font-black text-campaign-text dark:text-white mt-0.5">
                {alert.title || "Sin título"}
              </h2>
              <p className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-2">
                <Calendar size={10} />
                {alert.created_at?.slice(0, 16).replace("T", " ")}
                {alert.source && <span>· fuente: {alert.source}</span>}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-[#162036] transition-colors shrink-0"
          >
            <X size={18} className="text-campaign-text-sec dark:text-slate-400" />
          </button>
        </div>

        {/* Description */}
        <div className="px-6 py-4 space-y-5">
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">
              Descripción del hallazgo
            </p>
            <div className={`rounded-xl p-4 border ${style.border} ${style.bg}`}>
              <p className="text-xs text-campaign-text dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {alert.description || "Sin descripción"}
              </p>
            </div>
          </section>

          {/* Contracts asociados */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1 flex items-center gap-2">
              Contratos asociados
              {!loading && <span className="text-slate-600 font-normal normal-case tracking-normal">({contracts.length})</span>}
              {loading && <Loader2 size={10} className="animate-spin" />}
            </p>

            {loading ? (
              <p className="text-xs text-slate-500 px-4 py-3">Cargando contratos…</p>
            ) : contracts.length > 0 ? (
              <ul className="space-y-1.5">
                {contracts.map((c) => {
                  const sev = c.anomaly_severity;
                  const borderColor =
                    sev === "critica" ? "border-red-500/40" :
                    sev === "media" ? "border-amber-500/40" :
                    "border-slate-700/40";
                  return (
                    <li key={c.id || JSON.stringify(c).slice(0, 32)}>
                      <button
                        type="button"
                        onClick={() => setOpenContract(c)}
                        className={`w-full text-left p-3 rounded-xl border ${borderColor} bg-gray-50 dark:bg-[#0a1228] hover:bg-gray-100 dark:hover:bg-[#162036] transition-colors`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-campaign-text dark:text-slate-200 truncate flex items-center gap-1.5">
                              <Building2 size={12} className="text-slate-400 shrink-0" />
                              {c.nombre_entidad || "(sin entidad)"}
                            </p>
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              {(c.objeto_del_contrato || "(sin objeto)").slice(0, 140)}
                            </p>
                            <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500 flex-wrap">
                              <span>{c.proveedor_adjudicado || c.documento_proveedor || "n/d"}</span>
                              <span>·</span>
                              <span>{c.fecha_de_firma?.slice(0, 10) || "n/d"}</span>
                              <span>·</span>
                              <span>{c.modalidad_de_contratacion || "—"}</span>
                              {sev && (
                                <>
                                  <span>·</span>
                                  <span className={
                                    sev === "critica" ? "text-red-400 font-bold" :
                                    "text-amber-400 font-bold"
                                  }>
                                    {sev.toUpperCase()} {c.anomaly_score?.toFixed(1)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-cyan-300 shrink-0">
                            <span className="text-xs font-bold whitespace-nowrap">
                              {fmtCOP(c.valor_del_contrato)}
                            </span>
                            <FileText size={12} className="text-slate-500" />
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="text-xs text-slate-500 italic p-4 text-center bg-gray-50 dark:bg-[#0a1228] rounded-xl">
                Esta alerta no tiene contratos resolubles (puede que los IDs hayan rotado o sea una alerta agregada).
              </div>
            )}
          </section>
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
