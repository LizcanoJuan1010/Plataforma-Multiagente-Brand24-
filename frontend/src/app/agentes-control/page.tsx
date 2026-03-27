"use client";

import { useEffect, useState, useMemo } from "react";
import { FileSearch, Filter, Landmark, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { useFiscalStream } from "@/hooks/useFiscalStream";
import type { FiscalStats, FiscalAlert, FiscalContract } from "@/types/fiscal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const severityConfig = {
  critica: { color: "bg-red-500", label: "CRITICA" },
  media: { color: "bg-yellow-500", label: "MEDIA" },
  info: { color: "bg-emerald-500", label: "INFO" },
};

// Sources we monitor
const SOURCES = [
  { id: "all", label: "Todos" },
  { id: "secop", label: "SECOP I & II" },
  { id: "sice", label: "SICE" },
  { id: "siif", label: "SIIF Nación" },
  { id: "spi", label: "SPI" },
  { id: "chip", label: "CHIP" },
  { id: "paco", label: "PACO" },
  { id: "sigep", label: "SIGEP II" },
];

function formatCOP(value: number) {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(0)}M`;
  return `$${value.toLocaleString("es-CO")}`;
}

/** Determine the row flag color based on anomaly score */
function getRowFlag(contract: FiscalContract): { color: string; border: string; label: string } {
  const score = contract.anomaly_score ?? 0;
  const hasFlags = contract.anomaly_flags && contract.anomaly_flags.length > 0;

  if (score >= 8.0 || contract.anomaly_severity === "critica") {
    return { color: "bg-red-500", border: "border-l-red-500", label: "SOSPECHOSO" };
  }
  if (score >= 3.0 || contract.anomaly_severity === "media" || hasFlags) {
    return { color: "bg-yellow-500", border: "border-l-yellow-500", label: "REVISAR" };
  }
  return { color: "bg-emerald-500", border: "border-l-emerald-500", label: "NORMAL" };
}

/** Infer the source system from contract data */
function inferSource(contract: FiscalContract): string {
  const mod = (contract.modalidad_de_contratacion || "").toLowerCase();
  const entity = (contract.nombre_entidad || "").toLowerCase();
  const source = (((contract as unknown) as Record<string, unknown>).source as string || "").toLowerCase();

  if (source.includes("sice") || source === "sice") return "sice";
  if (source.includes("siif") || source === "siif") return "siif";
  if (source.includes("spi") || source === "spi") return "spi";
  if (source.includes("chip") || source === "chip") return "chip";
  if (source.includes("paco") || source === "paco") return "paco";
  if (source.includes("sigep") || source === "sigep") return "sigep";
  // Default: most contracts come from SECOP
  return "secop";
}

export default function FiscalMonitorPage() {
  const { contracts: streamContracts, alerts: streamAlerts, connected } = useFiscalStream();
  const [stats, setStats] = useState<FiscalStats | null>(null);
  const [storedContracts, setStoredContracts] = useState<FiscalContract[]>([]);
  const [storedAlerts, setStoredAlerts] = useState<FiscalAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState("all");
  const [flagFilter, setFlagFilter] = useState<"all" | "sospechoso" | "revisar" | "normal">("all");
  const [perPage, setPerPage] = useState(25);
  const [page, setPage] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    Promise.all([
      fetch(`${PALOMA_OS_URL}/api/fiscal/stats?hours=24`).then((r) => r.json()).catch(() => null),
      fetch(`${PALOMA_OS_URL}/api/fiscal/contracts?days=30&limit=1000`).then((r) => r.json()).catch(() => []),
      fetch(`${PALOMA_OS_URL}/api/fiscal/alerts?days=7&limit=20`).then((r) => r.json()).catch(() => []),
    ]).then(([statsData, contractsData, alertsData]) => {
      if (statsData) setStats(statsData);
      if (Array.isArray(contractsData)) setStoredContracts(contractsData);
      if (Array.isArray(alertsData)) setStoredAlerts(alertsData);
      setLoading(false);
    });
  }, []);

  const allContracts = useMemo(() => {
    const merged = [...streamContracts, ...storedContracts];
    // Deduplicate by proceso_de_compra or index
    const seen = new Set<string>();
    return merged.filter((c) => {
      const key = ((c as unknown) as Record<string, unknown>).proceso_de_compra as string || JSON.stringify(c).slice(0, 100);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [streamContracts, storedContracts]);

  const allAlerts = [...streamAlerts, ...storedAlerts];

  // Apply filters
  const filteredContracts = useMemo(() => {
    let result = allContracts;

    if (sourceFilter !== "all") {
      result = result.filter((c) => inferSource(c) === sourceFilter);
    }

    if (flagFilter !== "all") {
      result = result.filter((c) => {
        const flag = getRowFlag(c);
        if (flagFilter === "sospechoso") return flag.label === "SOSPECHOSO";
        if (flagFilter === "revisar") return flag.label === "REVISAR";
        if (flagFilter === "normal") return flag.label === "NORMAL";
        return true;
      });
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((c) =>
        (c.nombre_entidad || "").toLowerCase().includes(q) ||
        (c.proveedor_adjudicado || "").toLowerCase().includes(q) ||
        (c.descripcion_del_proceso || "").toLowerCase().includes(q) ||
        (c.documento_proveedor || "").includes(q)
      );
    }

    // Sort: highest anomaly score first
    return result.sort((a, b) => (b.anomaly_score ?? 0) - (a.anomaly_score ?? 0));
  }, [allContracts, sourceFilter, flagFilter, searchQuery]);

  const totalPages = Math.ceil(filteredContracts.length / perPage);
  const paginatedContracts = filteredContracts.slice(page * perPage, (page + 1) * perPage);

  // Counts for the flag filter buttons
  const flagCounts = useMemo(() => {
    let sospechoso = 0, revisar = 0, normal = 0;
    for (const c of allContracts) {
      const f = getRowFlag(c);
      if (f.label === "SOSPECHOSO") sospechoso++;
      else if (f.label === "REVISAR") revisar++;
      else normal++;
    }
    return { sospechoso, revisar, normal };
  }, [allContracts]);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-campaign-yellow/10 border border-campaign-yellow/20 flex items-center justify-center">
              <Landmark size={20} className="text-campaign-yellow" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-campaign-yellow">Agente 10 — Control Fiscal & Contractual</p>
              <h1 className="text-2xl font-black text-campaign-text dark:text-white tracking-tight">
                Monitor de Contratación Pública
              </h1>
            </div>
          </div>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1 max-w-3xl">
            Extracción continua de SECOP, SICE, SIIF, SPI, CHIP, PACO y SIGEP II. La IA clasifica cada contrato con semáforo de riesgo.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-400 animate-pulse" : "bg-red-400"}`} />
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
            {connected ? "En vivo" : "Desconectado"}
          </span>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-campaign-text dark:text-white">
            {loading ? "..." : stats?.total_contracts ?? allContracts.length}
          </p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Contratos monitoreados</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-red-400">{flagCounts.sospechoso}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Sospechosos (rojo)</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-yellow-400">{flagCounts.revisar}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Revisar (amarillo)</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-campaign-primary">
            {loading ? "..." : stats?.total_value ? formatCOP(stats.total_value) : "$0"}
          </p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Valor total COP</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <Filter size={13} className="text-slate-400" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Fuente:</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SOURCES.map((s) => (
            <button
              key={s.id}
              onClick={() => setSourceFilter(s.id)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                sourceFilter === s.id
                  ? "bg-campaign-primary text-white"
                  : "bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:border-campaign-primary/30"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="w-px h-6 bg-gray-200 dark:bg-[#1e3054] mx-1 hidden sm:block" />

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Riesgo:</span>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => setFlagFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
              flagFilter === "all"
                ? "bg-campaign-primary text-white"
                : "bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400"
            }`}
          >
            Todos
          </button>
          <button
            onClick={() => setFlagFilter("sospechoso")}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
              flagFilter === "sospechoso"
                ? "bg-red-500 text-white"
                : "bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-red-400"
            }`}
          >
            Sospechoso ({flagCounts.sospechoso})
          </button>
          <button
            onClick={() => setFlagFilter("revisar")}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
              flagFilter === "revisar"
                ? "bg-yellow-500 text-white"
                : "bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-yellow-500"
            }`}
          >
            Revisar ({flagCounts.revisar})
          </button>
          <button
            onClick={() => setFlagFilter("normal")}
            className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
              flagFilter === "normal"
                ? "bg-emerald-500 text-white"
                : "bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-emerald-500"
            }`}
          >
            Normal ({flagCounts.normal})
          </button>
        </div>

        <div className="w-px h-6 bg-gray-200 dark:bg-[#1e3054] mx-1 hidden sm:block" />

        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value); setPage(0); }}
            placeholder="Buscar entidad, contratista, NIT..."
            className="w-full bg-white dark:bg-[#0f1729] rounded-lg pl-9 pr-3 py-1.5 text-[10px] text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-campaign-primary"
          />
        </div>

        {/* Per page */}
        <select
          value={perPage}
          onChange={e => { setPerPage(Number(e.target.value)); setPage(0); }}
          className="bg-white dark:bg-[#0f1729] rounded-lg px-2 py-1.5 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none"
        >
          {[10, 25, 50, 100, 200].map(n => <option key={n} value={n}>{n} por pag.</option>)}
        </select>
      </div>

      {/* Alertas */}
      {allAlerts.length > 0 && (
        <section>
          <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3">
            Alertas Fiscales ({allAlerts.length})
          </h2>
          <div className="space-y-2">
            {allAlerts.slice(0, 8).map((a, i) => {
              const cfg = severityConfig[a.severity] || severityConfig.info;
              return (
                <div key={a.id || i} className="flex items-start gap-3 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl px-4 py-3">
                  <span className={`${cfg.color} text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase shrink-0 mt-0.5`}>
                    {cfg.label}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-campaign-text dark:text-white">{a.title}</p>
                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-0.5 line-clamp-2">{a.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Contratos */}
      <section>
        <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3">
          Contratos ({filteredContracts.length})
        </h2>
        {filteredContracts.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[#1e3054]">
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px] w-8">Flag</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Fuente</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Entidad</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Contratista</th>
                  <th className="text-right py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Valor</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Modalidad</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Fecha</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[10px]">Anomalías</th>
                </tr>
              </thead>
              <tbody>
                {paginatedContracts.map((c, i) => {
                  const flag = getRowFlag(c);
                  const source = inferSource(c);
                  const sourceLabel = SOURCES.find((s) => s.id === source)?.label || "SECOP";
                  return (
                    <tr
                      key={i}
                      className={`border-b border-gray-100 dark:border-[#1e3054]/50 hover:bg-gray-50 dark:hover:bg-[#162036] border-l-4 ${flag.border}`}
                    >
                      {/* Flag */}
                      <td className="py-2.5 px-2">
                        <span className={`inline-block w-3 h-3 rounded-full ${flag.color}`} title={flag.label} />
                      </td>
                      {/* Source */}
                      <td className="py-2.5 px-2">
                        <span className="text-[9px] font-bold text-campaign-primary bg-campaign-primary/10 px-1.5 py-0.5 rounded-full uppercase">
                          {sourceLabel}
                        </span>
                      </td>
                      {/* Entity */}
                      <td className="py-2.5 px-2 text-campaign-text dark:text-slate-300 font-medium max-w-[180px] truncate">
                        {c.nombre_entidad || "N/A"}
                      </td>
                      {/* Contractor */}
                      <td className="py-2.5 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[140px] truncate">
                        {c.proveedor_adjudicado || c.documento_proveedor || "N/A"}
                      </td>
                      {/* Value */}
                      <td className="py-2.5 px-2 text-right font-bold text-campaign-text dark:text-white whitespace-nowrap">
                        {c.valor_del_contrato ? formatCOP(Number(c.valor_del_contrato)) : "N/A"}
                      </td>
                      {/* Modality */}
                      <td className="py-2.5 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[110px] truncate">
                        {c.modalidad_de_contratacion || "N/A"}
                      </td>
                      {/* Date */}
                      <td className="py-2.5 px-2 text-campaign-text-sec dark:text-slate-500 whitespace-nowrap">
                        {c.fecha_de_firma ? c.fecha_de_firma.split("T")[0] : "N/A"}
                      </td>
                      {/* Anomaly flags */}
                      <td className="py-2.5 px-2">
                        {c.anomaly_flags && c.anomaly_flags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {c.anomaly_flags.map((f, fi) => {
                              const flagName = f.split(":")[0];
                              const isRed = (c.anomaly_score ?? 0) >= 8.0;
                              return (
                                <span
                                  key={fi}
                                  className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full ${
                                    isRed
                                      ? "text-red-400 bg-red-400/10"
                                      : "text-yellow-500 bg-yellow-500/10"
                                  }`}
                                  title={f}
                                >
                                  {flagName}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="text-[9px] text-emerald-500 font-bold">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* Pagination */}
            <div className="flex items-center justify-between px-3 py-3 border-t border-gray-100 dark:border-[#1e3054] bg-white dark:bg-[#0f1729]">
              <span className="text-[10px] text-slate-500">
                {filteredContracts.length} contratos · Página {page + 1} de {Math.max(1, totalPages)}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={page === 0}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition"
                ><ChevronLeft size={14} className="text-slate-400" /></button>
                <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition"
                ><ChevronRight size={14} className="text-slate-400" /></button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
            <FileSearch size={32} className="text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-bold text-campaign-text dark:text-slate-400">
              {loading ? "Cargando contratos..." : "Sin contratos recolectados aún"}
            </p>
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
              El monitor fiscal recolecta contratos automáticamente cada 30 minutos.
            </p>
          </div>
        )}
      </section>

      {/* Top Entidades */}
      {stats?.top_entities && stats.top_entities.length > 0 && (
        <section>
          <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3">Top Entidades Contratantes</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {stats.top_entities.slice(0, 10).map((e, i) => (
              <div key={i} className="flex items-center justify-between bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-xl px-4 py-2.5">
                <span className="text-xs text-campaign-text dark:text-slate-300 font-medium truncate max-w-[70%]">{e.name}</span>
                <span className="text-xs font-black text-campaign-primary">{e.count} contratos</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
