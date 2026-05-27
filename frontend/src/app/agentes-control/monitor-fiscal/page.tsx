"use client";

import { useEffect, useState, useMemo } from "react";
import {
  FileSearch, Filter, Landmark, Search, ChevronLeft, ChevronRight,
  X as XIcon, Building2, ExternalLink,
} from "lucide-react";
import { useFiscalStream } from "@/hooks/useFiscalStream";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";
import { AlertDetailModal } from "@/components/agentes-control/AlertDetailModal";
import { EntitySearchModal } from "@/components/agentes-control/EntitySearchModal";
import { EntityProfileModal } from "@/components/inteligencia/EntityProfileModal";
import { ContractorTimelineModal } from "@/components/inteligencia/ContractorTimelineModal";
import type { FiscalStats, FiscalAlert, FiscalContract } from "@/types/fiscal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const severityConfig: Record<string, { color: string; label: string }> = {
  critica: { color: "bg-red-500", label: "CRITICA" },
  media:   { color: "bg-yellow-500", label: "MEDIA" },
  info:    { color: "bg-emerald-500", label: "INFO" },
};

const SOURCES = [
  { id: "all",   label: "Todos" },
  { id: "secop", label: "SECOP I & II" },
  { id: "paco",  label: "PACO" },
  { id: "siif",  label: "SIIF Nación" },
  { id: "spi",   label: "SPI" },
  { id: "chip",  label: "CHIP" },
];

function formatCOP(value: number) {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(0)}M`;
  return `$${value.toLocaleString("es-CO")}`;
}

function getRowFlag(contract: FiscalContract): { color: string; border: string; label: string } {
  const score = contract.anomaly_score ?? 0;
  const hasFlags = !!(contract.anomaly_flags && contract.anomaly_flags.length);
  if (score >= 8.0 || contract.anomaly_severity === "critica") {
    return { color: "bg-red-500", border: "border-l-red-500", label: "SOSPECHOSO" };
  }
  if (score >= 3.0 || contract.anomaly_severity === "media" || hasFlags) {
    return { color: "bg-yellow-500", border: "border-l-yellow-500", label: "REVISAR" };
  }
  return { color: "bg-emerald-500", border: "border-l-emerald-500", label: "NORMAL" };
}

function inferSource(contract: FiscalContract): string {
  const source = (contract.source as string || contract._raw_source as string || "").toLowerCase();
  if (source === "secop1" || source === "secop2") return "secop";
  if (source && source !== "unknown") return source;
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
  const [entityFilter, setEntityFilter] = useState<string | null>(null);

  // Modales
  const [selectedContract, setSelectedContract] = useState<FiscalContract | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<FiscalAlert | null>(null);
  const [entitySearchOpen, setEntitySearchOpen] = useState(false);
  const [entityProfileOpen, setEntityProfileOpen] = useState<string | null>(null);
  const [contractorOpen, setContractorOpen] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(`${PALOMA_OS_URL}/api/fiscal/stats?hours=24`).then((r) => r.json()).catch(() => null),
      fetch(`${PALOMA_OS_URL}/api/fiscal/contracts?days=30&limit=1000`).then((r) => r.json()).catch(() => []),
      fetch(`${PALOMA_OS_URL}/api/fiscal/alerts?days=30&limit=100`).then((r) => r.json()).catch(() => []),
    ]).then(([statsData, contractsData, alertsData]) => {
      if (statsData) setStats(statsData);
      if (Array.isArray(contractsData)) setStoredContracts(contractsData);
      if (Array.isArray(alertsData)) setStoredAlerts(alertsData);
      setLoading(false);
    });
  }, []);

  /** Re-fetch contratos cuando cambia entity/source/flag/value filter (mejor latencia)
   *  El backend ya deduplica por id en cada query, así que cada filtro trae lo correcto.
   */
  useEffect(() => {
    if (!entityFilter) return;
    setLoading(true);
    fetch(`${PALOMA_OS_URL}/api/fiscal/contracts?days=90&limit=1000&entity=${encodeURIComponent(entityFilter)}`)
      .then((r) => r.ok ? r.json() : [])
      .then((data) => Array.isArray(data) && setStoredContracts(data))
      .finally(() => setLoading(false));
  }, [entityFilter]);

  const allContracts = useMemo(() => {
    const merged = [...streamContracts, ...storedContracts];
    // Dedup adicional por id (defensa en profundidad).
    const seen = new Set<string>();
    const out: FiscalContract[] = [];
    for (const c of merged) {
      const key = (c.id as string) || (c.proceso_de_compra as string) || JSON.stringify(c).slice(0, 64);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out;
  }, [streamContracts, storedContracts]);

  const allAlerts = useMemo(() => {
    const merged = [...streamAlerts, ...storedAlerts];
    const seen = new Set<string>();
    return merged.filter((a) => {
      const k = a.id || JSON.stringify(a).slice(0, 64);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [streamAlerts, storedAlerts]);

  // ── Filtrado de contratos ──
  const filteredContracts = useMemo(() => {
    let result = allContracts;
    if (sourceFilter !== "all") result = result.filter((c) => inferSource(c) === sourceFilter);
    if (flagFilter !== "all") {
      result = result.filter((c) => {
        const f = getRowFlag(c);
        return (
          (flagFilter === "sospechoso" && f.label === "SOSPECHOSO") ||
          (flagFilter === "revisar"    && f.label === "REVISAR") ||
          (flagFilter === "normal"     && f.label === "NORMAL")
        );
      });
    }
    if (entityFilter) {
      const eq = entityFilter.toLowerCase();
      result = result.filter((c) => (c.nombre_entidad || "").toLowerCase() === eq);
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((c) =>
        (c.nombre_entidad || "").toLowerCase().includes(q) ||
        (c.proveedor_adjudicado || "").toLowerCase().includes(q) ||
        (c.objeto_del_contrato || "").toLowerCase().includes(q) ||
        (c.documento_proveedor || "").includes(q)
      );
    }
    return result.sort((a, b) => (b.anomaly_score ?? 0) - (a.anomaly_score ?? 0));
  }, [allContracts, sourceFilter, flagFilter, searchQuery, entityFilter]);

  // ── Filtrado de alertas (los mismos filtros que contratos) ──
  const filteredAlerts = useMemo(() => {
    let result = allAlerts;
    if (sourceFilter !== "all") {
      result = result.filter((a) => (a.source || "").toLowerCase().includes(sourceFilter));
    }
    if (flagFilter !== "all") {
      result = result.filter((a) => {
        if (flagFilter === "sospechoso") return a.severity === "critica";
        if (flagFilter === "revisar")    return a.severity === "media";
        if (flagFilter === "normal")     return a.severity === "info";
        return true;
      });
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter((a) =>
        (a.title || "").toLowerCase().includes(q) ||
        (a.description || "").toLowerCase().includes(q)
      );
    }
    return result.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  }, [allAlerts, sourceFilter, flagFilter, searchQuery]);

  const totalPages = Math.ceil(filteredContracts.length / perPage);
  const paginatedContracts = filteredContracts.slice(page * perPage, (page + 1) * perPage);
  useEffect(() => { setPage(0); }, [sourceFilter, flagFilter, searchQuery, entityFilter]);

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
            SECOP I&II, PACO, SIIF Nación, SPI, CHIP. La IA clasifica cada contrato con semáforo de riesgo.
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
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">
            Contratos únicos (24h)
          </p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-red-400">{flagCounts.sospechoso}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Sospechosos</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-yellow-400">{flagCounts.revisar}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Revisar</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-campaign-primary">
            {loading ? "..." : stats?.total_value ? formatCOP(stats.total_value) : "$0"}
          </p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Valor total COP</p>
        </div>
      </div>

      {/* Active entity filter chip */}
      {entityFilter && (
        <div className="flex items-center gap-2 bg-cyan-500/10 border border-cyan-500/30 rounded-xl px-4 py-2">
          <Building2 size={14} className="text-cyan-400" />
          <span className="text-xs text-cyan-300">Filtrando por entidad:</span>
          <span className="text-xs font-bold text-white truncate flex-1">{entityFilter}</span>
          <button
            onClick={() => setEntityFilter(null)}
            className="text-cyan-400 hover:text-white p-1 rounded"
            title="Quitar filtro"
          >
            <XIcon size={12} />
          </button>
          <button
            onClick={() => setEntityProfileOpen(entityFilter)}
            className="text-[10px] font-bold text-cyan-300 hover:text-white px-2 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20"
          >
            Ver perfil completo
          </button>
        </div>
      )}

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

        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Riesgo:</span>
        <div className="flex gap-1.5">
          {([
            { id: "all", label: "Todos", count: allContracts.length, btnClass: "bg-campaign-primary text-white", inactive: "text-campaign-text-sec dark:text-slate-400" },
            { id: "sospechoso", label: "Sospechoso", count: flagCounts.sospechoso, btnClass: "bg-red-500 text-white", inactive: "text-red-400" },
            { id: "revisar", label: "Revisar", count: flagCounts.revisar, btnClass: "bg-yellow-500 text-white", inactive: "text-yellow-500" },
            { id: "normal", label: "Normal", count: flagCounts.normal, btnClass: "bg-emerald-500 text-white", inactive: "text-emerald-500" },
          ] as const).map((b) => (
            <button
              key={b.id}
              onClick={() => setFlagFilter(b.id as typeof flagFilter)}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                flagFilter === b.id
                  ? b.btnClass
                  : `bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] ${b.inactive}`
              }`}
            >
              {b.label} ({b.count})
            </button>
          ))}
        </div>

        <div className="w-px h-6 bg-gray-200 dark:bg-[#1e3054] mx-1 hidden sm:block" />

        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar entidad, contratista, objeto, NIT..."
            className="w-full bg-white dark:bg-[#0f1729] rounded-lg pl-9 pr-3 py-1.5 text-[10px] text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-campaign-primary"
          />
        </div>

        <button
          onClick={() => setEntitySearchOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-bold text-campaign-primary border border-campaign-primary/30 hover:bg-campaign-primary/10 transition-colors"
        >
          <Building2 size={11} />
          Buscar entidad
        </button>

        <select
          value={perPage}
          onChange={(e) => setPerPage(Number(e.target.value))}
          className="bg-white dark:bg-[#0f1729] rounded-lg px-2 py-1.5 text-[10px] text-slate-500 border border-gray-100 dark:border-[#1e3054] outline-none"
        >
          {[10, 25, 50, 100, 200].map((n) => <option key={n} value={n}>{n} por pag.</option>)}
        </select>
      </div>

      {/* Alertas (ahora clickeables y filtrables) */}
      {filteredAlerts.length > 0 && (
        <section>
          <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3">
            Alertas Fiscales ({filteredAlerts.length})
          </h2>
          <div className="space-y-2">
            {filteredAlerts.slice(0, 12).map((a) => {
              const cfg = severityConfig[a.severity] || severityConfig.info;
              const contractCount = (a.contracts || []).length;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAlert(a)}
                  className="w-full text-left flex items-start gap-3 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] hover:border-campaign-primary/40 rounded-xl px-4 py-3 transition-colors cursor-pointer group"
                >
                  <span className={`${cfg.color} text-white text-[11px] font-black px-2 py-0.5 rounded-full uppercase shrink-0 mt-0.5`}>
                    {cfg.label}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-campaign-text dark:text-white truncate">
                      {a.title}
                    </p>
                    <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-0.5 line-clamp-2">
                      {a.description}
                    </p>
                    <div className="flex items-center gap-3 mt-1 text-[10px] text-slate-500">
                      <span>{a.created_at?.slice(0, 16).replace("T", " ")}</span>
                      {contractCount > 0 && (
                        <span className="text-cyan-400 font-bold">
                          {contractCount} contrato{contractCount !== 1 ? "s" : ""} →
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            {filteredAlerts.length > 12 && (
              <p className="text-[10px] text-slate-500 text-center pt-2">
                {filteredAlerts.length - 12} alerta(s) adicional(es) ocultas — refina los filtros
              </p>
            )}
          </div>
        </section>
      )}

      {/* Contratos */}
      <section>
        <h2 className="text-lg font-black text-campaign-text dark:text-white mb-3">
          Contratos ({filteredContracts.length})
        </h2>
        {filteredContracts.length > 0 ? (
          <div className="overflow-x-auto bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0a1228]">
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs w-8">Flag</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Fuente</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Entidad</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Contratista</th>
                  <th className="text-right py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Valor</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Modalidad</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Fecha</th>
                  <th className="text-left py-2 px-2 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-xs">Anomalías</th>
                </tr>
              </thead>
              <tbody>
                {paginatedContracts.map((c, i) => {
                  const flag = getRowFlag(c);
                  const source = inferSource(c);
                  const sourceLabel = SOURCES.find((s) => s.id === source)?.label || "SECOP";
                  return (
                    <tr
                      key={c.id || i}
                      onClick={() => setSelectedContract(c)}
                      className={`border-b border-gray-100 dark:border-[#1e3054]/50 hover:bg-gray-50 dark:hover:bg-[#162036] border-l-4 ${flag.border} cursor-pointer`}
                    >
                      <td className="py-2.5 px-2"><span className={`inline-block w-3 h-3 rounded-full ${flag.color}`} title={flag.label} /></td>
                      <td className="py-2.5 px-2">
                        <span className="text-[11px] font-bold text-campaign-primary bg-campaign-primary/10 px-1.5 py-0.5 rounded-full uppercase">
                          {sourceLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 max-w-[180px]">
                        <div className="flex items-center gap-1">
                          <span className="text-campaign-text dark:text-slate-300 font-medium truncate">
                            {c.nombre_entidad || "N/A"}
                          </span>
                          {c.nombre_entidad && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setEntityFilter(c.nombre_entidad); }}
                              className="p-0.5 rounded hover:bg-cyan-500/20 text-cyan-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                              title="Filtrar por esta entidad"
                            >
                              <Filter size={10} />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[140px]">
                        {c.documento_proveedor && c.documento_proveedor !== "No Aplica" && c.documento_proveedor !== "No Definido" ? (
                          <button
                            onClick={(e) => { e.stopPropagation(); setContractorOpen(c.documento_proveedor); }}
                            className="truncate hover:text-cyan-300 transition-colors text-left w-full"
                            title={`Ver historial del NIT ${c.documento_proveedor}`}
                          >
                            {c.proveedor_adjudicado || c.documento_proveedor}
                          </button>
                        ) : (
                          <span className="truncate block">{c.proveedor_adjudicado || c.documento_proveedor || "N/A"}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold text-campaign-text dark:text-white whitespace-nowrap">
                        {c.valor_del_contrato ? formatCOP(Number(c.valor_del_contrato)) : "N/A"}
                      </td>
                      <td className="py-2.5 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[110px] truncate">
                        {c.modalidad_de_contratacion || "N/A"}
                      </td>
                      <td className="py-2.5 px-2 text-campaign-text-sec dark:text-slate-500 whitespace-nowrap">
                        {c.fecha_de_firma ? c.fecha_de_firma.split("T")[0] : "N/A"}
                      </td>
                      <td className="py-2.5 px-2">
                        {c.anomaly_flags && c.anomaly_flags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {c.anomaly_flags.slice(0, 3).map((f, fi) => {
                              const flagName = f.split(":")[0];
                              const isRed = (c.anomaly_score ?? 0) >= 8.0;
                              return (
                                <span
                                  key={fi}
                                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                    isRed ? "text-red-400 bg-red-400/10" : "text-yellow-500 bg-yellow-500/10"
                                  }`}
                                  title={f}
                                >
                                  {flagName}
                                </span>
                              );
                            })}
                            {c.anomaly_flags.length > 3 && (
                              <span className="text-[10px] text-slate-500">+{c.anomaly_flags.length - 3}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-emerald-500 font-bold">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="flex items-center justify-between px-3 py-3 border-t border-gray-100 dark:border-[#1e3054]">
              <span className="text-[10px] text-slate-500">
                Mostrando {paginatedContracts.length} de {filteredContracts.length} · Página {page + 1} de {Math.max(1, totalPages)}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition"
                ><ChevronLeft size={14} className="text-slate-400" /></button>
                <button onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}
                  className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 transition"
                ><ChevronRight size={14} className="text-slate-400" /></button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
            <FileSearch size={32} className="text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-bold text-campaign-text dark:text-slate-400">
              {loading ? "Cargando contratos..." : "Sin contratos para estos filtros"}
            </p>
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 mt-1">
              {entityFilter
                ? `Sin contratos para "${entityFilter}". Quita el filtro o usa la búsqueda exhaustiva.`
                : "El monitor fiscal recolecta contratos automáticamente cada 30 minutos."}
            </p>
          </div>
        )}
      </section>

      {/* Top Entidades clickeables */}
      {stats?.top_entities && stats.top_entities.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-black text-campaign-text dark:text-white">
              Top Entidades Contratantes
            </h2>
            <button
              onClick={() => setEntitySearchOpen(true)}
              className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1"
            >
              Ver todas <ExternalLink size={10} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {stats.top_entities.slice(0, 10).map((e, i) => (
              <div key={i} className="flex items-center justify-between gap-2 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] hover:border-campaign-primary/40 rounded-xl px-4 py-2.5 transition-colors group">
                <button
                  onClick={() => setEntityFilter(e.name)}
                  className="text-xs text-campaign-text dark:text-slate-300 font-medium truncate text-left flex-1 hover:text-campaign-primary transition-colors"
                  title="Filtrar tabla por esta entidad"
                >
                  {e.name}
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-black text-campaign-primary">{e.count} contratos</span>
                  <button
                    onClick={() => setEntityProfileOpen(e.name)}
                    className="p-1 rounded hover:bg-cyan-500/20 text-cyan-400"
                    title="Ver perfil completo"
                  >
                    <ExternalLink size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modales */}
      {selectedContract && (
        <ContractDetailModal contract={selectedContract} onClose={() => setSelectedContract(null)} />
      )}
      {selectedAlert && (
        <AlertDetailModal alert={selectedAlert} onClose={() => setSelectedAlert(null)} />
      )}
      {entitySearchOpen && (
        <EntitySearchModal
          onSelect={(name) => setEntityFilter(name)}
          onSelectProfile={(name) => setEntityProfileOpen(name)}
          onClose={() => setEntitySearchOpen(false)}
        />
      )}
      {entityProfileOpen && (
        <EntityProfileModal
          name={entityProfileOpen}
          onClose={() => setEntityProfileOpen(null)}
          onSelectNit={(nit) => { setEntityProfileOpen(null); setContractorOpen(nit); }}
        />
      )}
      {contractorOpen && (
        <ContractorTimelineModal nit={contractorOpen} onClose={() => setContractorOpen(null)} />
      )}
    </div>
  );
}
