"use client";

import { useEffect } from "react";
import { X, AlertTriangle, Shield, Building2, User, DollarSign, Calendar, FileText, MapPin } from "lucide-react";
import type { FiscalContract } from "@/types/fiscal";

const FLAG_LABELS: Record<string, { label: string; color: string; desc: string }> = {
  FRACCIONAMIENTO_OBJETO:    { label: "Fraccionamiento Objeto",    color: "bg-red-500",     desc: "Objetos contractuales similares divididos en contratos separados" },
  FRACCIONAMIENTO_VALOR:     { label: "Fraccionamiento Valor",     color: "bg-red-500",     desc: "Mismo proveedor+entidad con directas sumando sobre umbral legal" },
  VALOR_JUSTO_BAJO_UMBRAL:   { label: "Bajo Umbral",              color: "bg-orange-500",  desc: "Valor entre 85-100% del limite legal" },
  BENFORD_ANOMALO:           { label: "Benford Anomalo",           color: "bg-purple-500",  desc: "Distribucion estadistica de digitos anomala" },
  CONTRATISTA_PULPO:         { label: "Contratista Pulpo",         color: "bg-pink-500",    desc: "Proveedor con contratos en muchas entidades" },
  CONTRATISTA_RECURRENTE:    { label: "Recurrente",                color: "bg-amber-500",   desc: "Mismo proveedor con multiples contratos en misma entidad" },
  ENTIDAD_DIRECTA_EXCESIVA:  { label: "Exceso Directa",           color: "bg-red-600",     desc: "Entidad usando contratacion directa excesiva (>50%)" },
  VALOR_ATIPICO:             { label: "Valor Atipico",             color: "bg-cyan-500",    desc: "Valor estadisticamente anomalo para su modalidad" },
  DURACION_ANOMALA:          { label: "Duracion Anomala",          color: "bg-teal-500",    desc: "Duracion incoherente con valor o tipo" },
  PROVEEDOR_FANTASMA:        { label: "Proveedor Fantasma",        color: "bg-gray-500",    desc: "Datos de proveedor incompletos" },
  CLUSTER_VALORES:           { label: "Cluster Valores",           color: "bg-indigo-500",  desc: "Multiples contratos con valor identico" },
  CONCENTRACION_PROVEEDORES: { label: "Concentracion",             color: "bg-rose-500",    desc: "Entidad contratando siempre con mismos proveedores" },
  CONTRATO_ESPEJO:           { label: "Contrato Espejo",           color: "bg-violet-500",  desc: "Mismo objeto, misma entidad, distinto proveedor" },
};

function formatCOP(value: number) {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  return `$${value.toLocaleString("es-CO")}`;
}

function InfoRow({ label, value, icon: Icon }: { label: string; value: string | undefined | null; icon?: React.ComponentType<{ size?: number; className?: string }> }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 py-2">
      {Icon && <Icon size={14} className="text-campaign-text-sec dark:text-slate-500 mt-0.5 shrink-0" />}
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">{label}</p>
        <p className="text-xs text-campaign-text dark:text-slate-300 mt-0.5 break-words">{value}</p>
      </div>
    </div>
  );
}

interface ContractDetailModalProps {
  contract: FiscalContract;
  onClose: () => void;
  entityName?: string; // for AnomalyContract context where entity comes from parent
}

export function ContractDetailModal({ contract, onClose, entityName }: ContractDetailModalProps) {
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handleEsc);
    return () => document.removeEventListener("keydown", handleEsc);
  }, [onClose]);

  const score = contract.anomaly_score ?? 0;
  const severity = contract.anomaly_severity;
  const hasAnomalies = score > 0 || (contract.anomaly_flags && contract.anomaly_flags.length > 0);
  const entity = entityName || contract.nombre_entidad;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />

      {/* Modal */}
      <div
        className="relative w-full max-w-3xl max-h-[85vh] overflow-y-auto bg-white dark:bg-[#0f1729] rounded-[24px] border border-gray-100 dark:border-[#1e3054] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-[#0f1729] border-b border-gray-100 dark:border-[#1e3054] px-6 py-4 flex items-center justify-between rounded-t-[24px]">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              severity === "critica"
                ? "bg-red-500/10 border border-red-500/20"
                : severity === "media"
                ? "bg-yellow-500/10 border border-yellow-500/20"
                : "bg-emerald-500/10 border border-emerald-500/20"
            }`}>
              <FileText size={18} className={
                severity === "critica" ? "text-red-400" :
                severity === "media" ? "text-yellow-400" : "text-emerald-400"
              } />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-campaign-text dark:text-white truncate">
                Detalle del Contrato
              </h2>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 truncate">
                {contract.proceso_de_compra || contract.id || "Sin ID"}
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

        {/* Anomaly banner */}
        {hasAnomalies && (
          <div className={`mx-6 mt-4 p-3 rounded-xl border ${
            severity === "critica"
              ? "bg-red-500/5 border-red-500/20"
              : "bg-yellow-500/5 border-yellow-500/20"
          }`}>
            <div className="flex items-center gap-2 mb-2">
              {severity === "critica"
                ? <AlertTriangle size={14} className="text-red-400" />
                : <Shield size={14} className="text-yellow-400" />
              }
              <span className={`text-xs font-black ${severity === "critica" ? "text-red-400" : "text-yellow-400"}`}>
                {severity === "critica" ? "CONTRATO CRITICO" : "CONTRATO EN REVISION"} — Score: {score.toFixed(1)}
              </span>
            </div>
            {contract.anomaly_flags && contract.anomaly_flags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {contract.anomaly_flags.map((f, i) => {
                  const key = f.split(":")[0];
                  const info = FLAG_LABELS[key] || { label: key, color: "bg-slate-500", desc: "" };
                  return (
                    <span
                      key={i}
                      title={`${info.desc}\n\n${f}`}
                      className={`${info.color} text-white text-[9px] font-bold px-2 py-0.5 rounded-full cursor-help`}
                    >
                      {info.label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Content */}
        <div className="px-6 py-4 space-y-5">
          {/* Informacion General */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Informacion General</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow label="Entidad" value={entity} icon={Building2} />
              <InfoRow label="Modalidad" value={contract.modalidad_de_contratacion} />
              <InfoRow label="Tipo de Contrato" value={contract.tipo_de_contrato} />
              <InfoRow label="Estado" value={contract.estado_contrato} />
              <InfoRow label="Sector" value={contract.sector} />
              <InfoRow label="Departamento" value={contract.departamento} icon={MapPin} />
              <InfoRow label="Proceso de Compra" value={contract.proceso_de_compra} />
            </div>
          </section>

          {/* Proveedor */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Proveedor</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow label="Proveedor Adjudicado" value={contract.proveedor_adjudicado} icon={User} />
              <InfoRow label="NIT / Documento" value={contract.documento_proveedor} />
            </div>
          </section>

          {/* Valor y Duracion */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Valor y Duracion</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow
                label="Valor del Contrato"
                value={contract.valor_del_contrato ? `${formatCOP(Number(contract.valor_del_contrato))} COP` : undefined}
                icon={DollarSign}
              />
              <InfoRow label="Duracion" value={contract.duraci_n_del_contrato} />
            </div>
          </section>

          {/* Fechas */}
          <section>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Fechas</p>
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-x-6">
              <InfoRow label="Fecha de Firma" value={contract.fecha_de_firma?.split("T")[0]} icon={Calendar} />
              <InfoRow label="Fecha de Fin" value={contract.fecha_de_fin_del_contrato?.split("T")[0]} icon={Calendar} />
              <InfoRow label="Recolectado" value={contract.collected_at?.split("T")[0]} />
            </div>
          </section>

          {/* Objeto Contractual */}
          {(contract.objeto_del_contrato || contract.descripcion_del_proceso) && (
            <section>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Objeto Contractual</p>
              <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-4 space-y-3">
                {contract.objeto_del_contrato && (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 mb-1">Objeto</p>
                    <p className="text-xs text-campaign-text dark:text-slate-300 leading-relaxed">
                      {contract.objeto_del_contrato}
                    </p>
                  </div>
                )}
                {contract.descripcion_del_proceso && (
                  <div>
                    <p className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 mb-1">Descripcion del Proceso</p>
                    <p className="text-xs text-campaign-text dark:text-slate-300 leading-relaxed">
                      {contract.descripcion_del_proceso}
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
