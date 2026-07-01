"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Landmark,
  AlertTriangle,
  Shield,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Search,
  Eye,
  Clock,
  FileSearch,
  Loader2,
} from "lucide-react";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";
import type { AnomalyAnalysis, AnomalyEntity, AnomalyContract, FiscalContract } from "@/types/fiscal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const FLAG_LABELS: Record<string, { label: string; color: string; desc: string }> = {
  FRACCIONAMIENTO_OBJETO:    { label: "Fraccionamiento Objeto",    color: "bg-red-500",     desc: "Objetos contractuales similares divididos en contratos separados" },
  FRACCIONAMIENTO_VALOR:     { label: "Fraccionamiento Valor",     color: "bg-red-500",     desc: "Mismo proveedor+entidad con directas sumando sobre umbral legal" },
  VALOR_JUSTO_BAJO_UMBRAL:   { label: "Bajo Umbral",              color: "bg-orange-500",  desc: "Valor entre 85-100% del limite legal (diseñado para esquivarlo)" },
  BENFORD_ANOMALO:           { label: "Benford Anomalo",           color: "bg-purple-500",  desc: "Distribucion estadistica de digitos anomala en la entidad" },
  CONTRATISTA_PULPO:         { label: "Contratista Pulpo",         color: "bg-pink-500",    desc: "Proveedor con contratos en muchas entidades distintas" },
  CONTRATISTA_RECURRENTE:    { label: "Recurrente",                color: "bg-amber-500",   desc: "Mismo proveedor con multiples contratos en misma entidad" },
  ENTIDAD_DIRECTA_EXCESIVA:  { label: "Exceso Directa",           color: "bg-red-600",     desc: "Entidad usando contratacion directa de forma excesiva (>50%)" },
  VALOR_ATIPICO:             { label: "Valor Atipico",             color: "bg-cyan-500",    desc: "Contrato con valor estadisticamente anomalo para su modalidad" },
  DURACION_ANOMALA:          { label: "Duracion Anomala",          color: "bg-teal-500",    desc: "Duracion incoherente con el valor o tipo de contrato" },
  PROVEEDOR_FANTASMA:        { label: "Proveedor Fantasma",        color: "bg-gray-500",    desc: "Datos de proveedor incompletos en contrato de alto valor" },
  CLUSTER_VALORES:           { label: "Cluster Valores",           color: "bg-indigo-500",  desc: "Multiples contratos con valor identico (posible fraccionamiento)" },
  CONCENTRACION_PROVEEDORES: { label: "Concentracion",             color: "bg-rose-500",    desc: "Entidad contratando siempre con mismos 2-3 proveedores" },
  CONTRATO_ESPEJO:           { label: "Contrato Espejo",           color: "bg-violet-500",  desc: "Mismo objeto, misma entidad, distinto proveedor (posible colusion)" },
};

function formatCOP(value: number) {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(0)}M`;
  return `$${value.toLocaleString("es-CO")}`;
}

function ScoreBadge({ score, severity }: { score: number; severity: string }) {
  const bg = severity === "critica"
    ? "bg-red-500/10 text-red-400 border-red-500/20"
    : "bg-yellow-500/10 text-yellow-400 border-yellow-500/20";
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border ${bg}`}>
      {severity === "critica" ? <AlertTriangle size={10} /> : <Shield size={10} />}
      {score.toFixed(1)}
    </span>
  );
}

function FlagChip({
  flag, active = false, onClick,
}: {
  flag: string;
  active?: boolean;
  onClick?: (key: string) => void;
}) {
  const key = flag.split(":")[0];
  const info = FLAG_LABELS[key] || { label: key, color: "bg-slate-500", desc: "" };
  const ring = active ? "ring-2 ring-white/80 ring-offset-1 ring-offset-[#0f1729]" : "";
  const dim = onClick && !active ? "opacity-90 hover:opacity-100" : "";
  return (
    <span
      role={onClick ? "button" : undefined}
      title={onClick ? `Filtrar por: ${info.label}\n${info.desc}` : `${info.desc}\n\n${flag}`}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(key); } : undefined}
      className={`${info.color} text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full transition-all ${ring} ${dim} ${
        onClick ? "cursor-pointer" : "cursor-help"
      }`}
    >
      {info.label}
    </span>
  );
}

function anomalyToFiscal(ac: AnomalyContract, entityName: string): FiscalContract {
  return {
    nombre_entidad: entityName,
    documento_proveedor: ac.documento_proveedor,
    proveedor_adjudicado: ac.proveedor,
    valor_del_contrato: ac.valor,
    modalidad_de_contratacion: ac.modalidad,
    objeto_del_contrato: ac.objeto,
    fecha_de_firma: ac.fecha_firma,
    duraci_n_del_contrato: ac.duracion,
    proceso_de_compra: ac.proceso,
    anomaly_score: ac.score,
    anomaly_severity: ac.severity,
    anomaly_flags: ac.flags,
  };
}

/** ¿el contrato tiene el flag indicado? (los flags pueden venir con sufijo `:detalle`) */
function contractHasFlag(c: AnomalyContract, key: string | null): boolean {
  if (!key) return true;
  return c.flags.some((f) => f.split(":")[0] === key);
}

function EntityCard({
  entity, defaultOpen, onContractClick, flagFilter, onFlagClick,
}: {
  entity: AnomalyEntity;
  defaultOpen: boolean;
  onContractClick: (c: FiscalContract) => void;
  flagFilter: string | null;
  onFlagClick: (key: string) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // Al filtrar por una bandera, la tarjeta se abre y muestra solo los contratos
  // que tienen esa señal.
  const expanded = flagFilter ? true : open;
  const visibleContracts = flagFilter
    ? entity.contracts.filter((c) => contractHasFlag(c, flagFilter))
    : entity.contracts;

  return (
    <div className={`bg-white dark:bg-[#0f1729] border rounded-2xl transition-colors ${
      entity.severity === "critica"
        ? "border-red-500/30 dark:border-red-500/20"
        : "border-yellow-500/30 dark:border-yellow-500/20"
    }`}>
      {/* Header */}
      <button
        onClick={() => setOpen(!open)}
        className="w-full text-left px-5 py-4 flex items-start gap-4 hover:bg-gray-50 dark:hover:bg-[#162036] rounded-2xl transition-colors"
      >
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
          entity.severity === "critica"
            ? "bg-red-500/10 border border-red-500/20"
            : "bg-yellow-500/10 border border-yellow-500/20"
        }`}>
          <span className="text-sm font-black text-campaign-text dark:text-white">
            {flagFilter ? visibleContracts.length : entity.flagged_count}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-black text-sm text-campaign-text dark:text-white truncate max-w-[400px]">
              {entity.entity_name}
            </h3>
            <ScoreBadge score={entity.max_score} severity={entity.severity} />
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
              <strong className="text-campaign-text dark:text-slate-300">{formatCOP(entity.total_value)}</strong> COP
            </span>
            <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
              {flagFilter
                ? `${visibleContracts.length} con esta señal · ${entity.flagged_count} en total`
                : `${entity.flagged_count} contratos flaggeados`}
            </span>
            {entity.critical_count > 0 && (
              <span className="text-[10px] text-red-400 font-bold">
                {entity.critical_count} criticos
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1 mt-2">
            {entity.flag_types.map((f) => (
              <FlagChip key={f} flag={f} active={flagFilter === f} onClick={onFlagClick} />
            ))}
          </div>
        </div>
        <div className="shrink-0 text-slate-400 mt-1">
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </div>
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="px-5 pb-5 border-t border-gray-100 dark:border-[#1e3054] pt-4 space-y-4">
          {/* Proveedores involucrados */}
          {entity.contractors.length > 0 && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Proveedores involucrados</p>
              <div className="flex flex-wrap gap-2">
                {entity.contractors.map((c) => (
                  <span key={c.nit} className="text-[11px] bg-gray-100 dark:bg-[#162036] px-2.5 py-1 rounded-lg text-campaign-text dark:text-slate-300">
                    <strong>{c.name.slice(0, 35)}</strong>{" "}
                    <span className="text-campaign-text-sec dark:text-slate-500">NIT {c.nit}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Tabla de contratos */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">
              Contratos detectados
              {flagFilter && <span className="text-campaign-primary"> · {visibleContracts.length} con esta señal</span>}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-[#1e3054]">
                    <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Score</th>
                    <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Proveedor</th>
                    <th className="text-right py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Valor</th>
                    <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Modalidad</th>
                    <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Fecha</th>
                    <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleContracts.map((c, i) => (
                    <tr
                      key={i}
                      onClick={() => onContractClick(anomalyToFiscal(c, entity.entity_name))}
                      className="border-b border-gray-50 dark:border-[#1e3054]/40 hover:bg-gray-50 dark:hover:bg-[#162036] cursor-pointer"
                    >
                      <td className="py-2 px-2">
                        <ScoreBadge score={c.score} severity={c.severity} />
                      </td>
                      <td className="py-2 px-2 text-campaign-text dark:text-slate-300 max-w-[160px]">
                        <p className="font-medium truncate">{c.proveedor}</p>
                        <p className="text-[9px] text-slate-400">{c.documento_proveedor}</p>
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-campaign-text dark:text-white whitespace-nowrap">
                        {formatCOP(c.valor)}
                      </td>
                      <td className="py-2 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[100px] truncate">
                        {c.modalidad}
                      </td>
                      <td className="py-2 px-2 text-campaign-text-sec dark:text-slate-500 whitespace-nowrap">
                        {c.fecha_firma}
                      </td>
                      <td className="py-2 px-2">
                        <div className="flex flex-wrap gap-0.5">
                          {c.flags.map((f, fi) => (
                            <FlagChip
                              key={fi}
                              flag={f}
                              active={flagFilter === f.split(":")[0]}
                              onClick={onFlagClick}
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detalle del primer contrato (respeta el filtro de bandera) */}
          {visibleContracts[0]?.objeto && (
            <div className="bg-gray-50 dark:bg-[#0a1228] rounded-xl p-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Objeto contractual (ejemplo)</p>
              <p className="text-[11px] text-campaign-text dark:text-slate-400 leading-relaxed">
                {visibleContracts[0].objeto}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AnomaliasFiscalesPage() {
  const [data, setData] = useState<AnomalyAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [filterSeverity, setFilterSeverity] = useState<"all" | "critica" | "media">("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedFlag, setSelectedFlag] = useState<string | null>(null);
  const [selectedContract, setSelectedContract] = useState<FiscalContract | null>(null);

  // Toggle del filtro por bandera (clic en una bandera activa/desactiva el filtro).
  const toggleFlag = useCallback((key: string) => {
    setSelectedFlag((prev) => (prev === key ? null : key));
  }, []);

  const fetchData = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setRefreshing(true);
    try {
      const res = await fetch(`${PALOMA_OS_URL}/api/fiscal/anomalies?days=7&limit=50`);
      const json: AnomalyAnalysis = await res.json();
      setData(json);
      setLastUpdate(new Date().toLocaleTimeString("es-CO"));
    } catch {
      // silenciar
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    // Auto-refresh cada 10 minutos
    const interval = setInterval(() => fetchData(), 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const filtered = data?.entities.filter((e) => {
    if (filterSeverity !== "all" && e.severity !== filterSeverity) return false;
    // Filtro por bandera: solo entidades que tienen al menos un contrato con ese flag.
    if (selectedFlag && !e.flag_types.includes(selectedFlag)) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchEntity = e.entity_name.toLowerCase().includes(q);
      const matchContractor = e.contractors.some(
        (c) => c.name.toLowerCase().includes(q) || c.nit.includes(q)
      );
      return matchEntity || matchContractor;
    }
    return true;
  }) ?? [];

  // Heatmap de flags
  const flagHeatmap = new Map<string, number>();
  data?.entities.forEach((e) => {
    e.flag_types.forEach((f) => {
      flagHeatmap.set(f, (flagHeatmap.get(f) || 0) + 1);
    });
  });
  const sortedFlags = [...flagHeatmap.entries()].sort((a, b) => b[1] - a[1]);

  // Resumen del filtro por bandera (para el banner explicativo): cuántos
  // contratos y cuánto valor tienen esa señal en las entidades visibles.
  const flagInfo = selectedFlag ? FLAG_LABELS[selectedFlag] : null;
  let flagContractCount = 0;
  let flagValue = 0;
  if (selectedFlag) {
    filtered.forEach((e) => {
      e.contracts.forEach((c) => {
        if (contractHasFlag(c, selectedFlag)) {
          flagContractCount += 1;
          flagValue += c.valor || 0;
        }
      });
    });
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
              <Landmark size={20} className="text-amber-500" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-campaign-yellow">
                Motor de Deteccion v2 — 13 Heuristicas
              </p>
              <h1 className="text-2xl font-black text-campaign-text dark:text-white tracking-tight">
                Anomalias Fiscales SECOP II
              </h1>
            </div>
          </div>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1 max-w-2xl">
            Analisis automatico de contratacion publica con deteccion de fraccionamiento,
            Benford&apos;s Law, contratos espejo, proveedores fantasma y mas.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {lastUpdate && (
            <span className="text-[10px] text-campaign-text-sec dark:text-slate-500 flex items-center gap-1">
              <Clock size={10} />
              {lastUpdate}
            </span>
          )}
          <button
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-[10px] font-bold text-campaign-primary hover:text-campaign-yellow bg-campaign-primary/5 hover:bg-campaign-primary/10 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
          >
            {refreshing ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
            Actualizar
          </button>
        </div>
      </div>

      {/* Stats */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className="text-2xl font-black text-campaign-text dark:text-white">
              {data.summary.analyzed_contracts}
            </p>
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Analizados</p>
          </div>
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className="text-2xl font-black text-amber-500">
              {data.summary.total_entities}
            </p>
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Entidades sospechosas</p>
          </div>
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className="text-2xl font-black text-red-400">
              {data.summary.total_critical}
            </p>
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Contratos criticos</p>
          </div>
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className="text-2xl font-black text-yellow-400">
              {data.summary.total_medium}
            </p>
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Contratos medios</p>
          </div>
          <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4 text-center">
            <p className="text-2xl font-black text-campaign-primary">
              {formatCOP(data.summary.total_value_flagged)}
            </p>
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Valor flaggeado</p>
          </div>
        </div>
      )}

      {/* Heatmap de flags — cada bandera es un botón de filtro */}
      {sortedFlags.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Heatmap de Anomalias
            </p>
            <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">
              Clic en una bandera para filtrar los contratos
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {sortedFlags.map(([flag, count]) => {
              const info = FLAG_LABELS[flag] || { label: flag, color: "bg-slate-500", desc: "" };
              const maxCount = sortedFlags[0][1];
              const opacity = 0.4 + (count / maxCount) * 0.6;
              const isActive = selectedFlag === flag;
              return (
                <button
                  key={flag}
                  type="button"
                  onClick={() => toggleFlag(flag)}
                  title={`Filtrar por: ${info.label}\n${info.desc}`}
                  className={`rounded-xl px-3 py-2 border transition-all ${
                    isActive
                      ? "bg-campaign-primary/15 border-campaign-primary/60 ring-1 ring-campaign-primary/40"
                      : "bg-white dark:bg-[#0f1729] border-gray-100 dark:border-[#1e3054] hover:border-campaign-primary/40 hover:bg-campaign-primary/5"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`${info.color} w-2.5 h-2.5 rounded-full`}
                      style={{ opacity: isActive ? 1 : opacity }}
                    />
                    <span className={`text-[11px] font-bold ${
                      isActive ? "text-campaign-primary" : "text-campaign-text dark:text-slate-300"
                    }`}>
                      {info.label}
                    </span>
                    <span className="text-[11px] font-black text-campaign-primary">
                      {count}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Banner explicativo del filtro activo: qué es, qué sucede y cuánto pesa */}
      {selectedFlag && flagInfo && (
        <section className="bg-gradient-to-r from-campaign-primary/10 to-transparent border border-campaign-primary/30 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <span className={`${flagInfo.color} w-3 h-3 rounded-full mt-1.5 shrink-0`} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black text-campaign-text dark:text-white">
                  Filtrando por: {flagInfo.label}
                </h3>
                <span className="text-[10px] font-bold text-campaign-primary bg-campaign-primary/10 px-2 py-0.5 rounded-full">
                  {flagContractCount} contratos · {filtered.length} entidades · {formatCOP(flagValue)}
                </span>
              </div>
              <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1 leading-relaxed">
                {flagInfo.desc}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFlag(null)}
              className="shrink-0 text-[10px] font-bold text-campaign-text-sec dark:text-slate-400 hover:text-campaign-text dark:hover:text-white bg-gray-100 dark:bg-[#162036] hover:bg-gray-200 dark:hover:bg-[#1e3054] px-3 py-1.5 rounded-lg transition-colors"
            >
              Limpiar filtro
            </button>
          </div>
        </section>
      )}

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-1 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl p-1">
          {(["all", "critica", "media"] as const).map((sev) => (
            <button
              key={sev}
              onClick={() => setFilterSeverity(sev)}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors ${
                filterSeverity === sev
                  ? "bg-campaign-primary text-white"
                  : "text-campaign-text-sec dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-[#162036]"
              }`}
            >
              {sev === "all" ? "Todos" : sev === "critica" ? "Criticos" : "Medios"}
            </button>
          ))}
        </div>
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar entidad o NIT..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-campaign-text dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-campaign-primary/50"
          />
        </div>
        <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
          {filtered.length} entidades{selectedFlag ? ` · ${flagContractCount} contratos con esta señal` : ""}
        </span>
        {selectedFlag && (
          <button
            type="button"
            onClick={() => setSelectedFlag(null)}
            className="text-[10px] font-bold text-campaign-primary hover:text-campaign-yellow bg-campaign-primary/5 hover:bg-campaign-primary/10 px-2.5 py-1 rounded-lg transition-colors"
          >
            ✕ {FLAG_LABELS[selectedFlag]?.label || selectedFlag}
          </button>
        )}
      </div>

      {/* Entity list */}
      {loading ? (
        <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-12 text-center">
          <Loader2 size={32} className="text-campaign-primary mx-auto mb-3 animate-spin" />
          <p className="text-sm font-bold text-campaign-text dark:text-slate-400">
            Analizando contratos SECOP II...
          </p>
          <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
            Ejecutando 13 heuristicas sobre los contratos almacenados.
          </p>
        </div>
      ) : filtered.length > 0 ? (
        <div className="space-y-3">
          {filtered.map((entity, i) => (
            <EntityCard
              key={entity.entity_name}
              entity={entity}
              defaultOpen={i === 0}
              onContractClick={setSelectedContract}
              flagFilter={selectedFlag}
              onFlagClick={toggleFlag}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-12 text-center">
          <FileSearch size={32} className="text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-bold text-campaign-text dark:text-slate-400">
            {data?.summary.total_flagged === 0
              ? "Sin anomalias detectadas"
              : "Sin resultados para los filtros seleccionados"}
          </p>
          <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
            El monitor fiscal analiza contratos de SECOP II automaticamente cada 30 minutos.
          </p>
        </div>
      )}

      {/* Legend */}
      <section className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Metodologia de Deteccion</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {Object.entries(FLAG_LABELS).map(([key, info]) => (
            <div key={key} className="flex items-start gap-2 py-1.5">
              <span className={`${info.color} w-2 h-2 rounded-full mt-1 shrink-0`} />
              <div>
                <p className="text-[11px] font-bold text-campaign-text dark:text-slate-300">{info.label}</p>
                <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">{info.desc}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-[#1e3054]">
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">
            <strong className="text-campaign-text dark:text-slate-400">Score:</strong> Cada contrato acumula puntos ponderados.
            Contratos con score {">"}= 3.0 son flaggeados como <strong className="text-yellow-400">MEDIO</strong>,
            score {">"}= 8.0 como <strong className="text-red-400">CRITICO</strong>.
            Basado en Ley 80/1150/1882 y Decreto 1082 de Colombia. SMMLV 2026: $1,423,500.
          </p>
        </div>
      </section>

      {/* Contract Detail Modal */}
      {selectedContract && (
        <ContractDetailModal contract={selectedContract} onClose={() => setSelectedContract(null)} />
      )}
    </div>
  );
}
