"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Building2, Users, DollarSign, TrendingUp, AlertTriangle,
  Search, ChevronDown, ChevronUp, FileSearch, Loader2,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from "recharts";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";
import type { FiscalContract } from "@/types/fiscal";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

function formatCOP(value: number) {
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(1)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(0)}M`;
  return `$${value.toLocaleString("es-CO")}`;
}

function formatCOPFull(value: number) {
  return `$${value.toLocaleString("es-CO", { maximumFractionDigits: 0 })}`;
}

interface ProviderAgg {
  nit: string;
  name: string;
  totalValue: number;
  contractCount: number;
  entities: string[];
  avgValue: number;
  maxContract: FiscalContract | null;
}

interface EntityConcentration {
  entityName: string;
  totalContracts: number;
  uniqueProviders: number;
  topProvider: string;
  topProviderNit: string;
  topProviderCount: number;
  topProviderShare: number;
  totalValue: number;
}

type SortField = "value" | "count" | "entities";

export default function ProveedoresPage() {
  const [contracts, setContracts] = useState<FiscalContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedContract, setSelectedContract] = useState<FiscalContract | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortField>("value");
  const [activeSection, setActiveSection] = useState<"proveedores" | "licitaciones" | "concentracion">("proveedores");

  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/fiscal/contracts?days=30&limit=1000`)
      .then((r) => r.json())
      .then((data) => {
        setContracts(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // Aggregate by provider
  const providers = useMemo(() => {
    const map = new Map<string, { nit: string; name: string; totalValue: number; contractCount: number; entities: Set<string>; maxContract: FiscalContract | null; maxValue: number }>();
    for (const c of contracts) {
      const nit = c.documento_proveedor || "desconocido";
      const existing = map.get(nit);
      const val = Number(c.valor_del_contrato) || 0;
      if (existing) {
        existing.totalValue += val;
        existing.contractCount++;
        if (c.nombre_entidad) existing.entities.add(c.nombre_entidad);
        if (!existing.name || existing.name === nit) existing.name = c.proveedor_adjudicado || nit;
        if (val > existing.maxValue) { existing.maxValue = val; existing.maxContract = c; }
      } else {
        const entities = new Set<string>();
        if (c.nombre_entidad) entities.add(c.nombre_entidad);
        map.set(nit, {
          nit,
          name: c.proveedor_adjudicado || nit,
          totalValue: val,
          contractCount: 1,
          entities,
          maxContract: c,
          maxValue: val,
        });
      }
    }
    const result: ProviderAgg[] = [];
    for (const [, v] of map) {
      result.push({
        nit: v.nit,
        name: v.name,
        totalValue: v.totalValue,
        contractCount: v.contractCount,
        entities: [...v.entities],
        avgValue: v.contractCount > 0 ? v.totalValue / v.contractCount : 0,
        maxContract: v.maxContract,
      });
    }
    return result;
  }, [contracts]);

  // Filtered providers
  const filteredProviders = useMemo(() => {
    let list = providers;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter((p) =>
        p.name.toLowerCase().includes(q) ||
        p.nit.includes(q) ||
        p.entities.some((e) => e.toLowerCase().includes(q))
      );
    }
    return list.sort((a, b) => {
      if (sortBy === "value") return b.totalValue - a.totalValue;
      if (sortBy === "count") return b.contractCount - a.contractCount;
      return b.entities.length - a.entities.length;
    });
  }, [providers, searchQuery, sortBy]);

  // Top 20 most expensive contracts
  const topContracts = useMemo(() => {
    return [...contracts]
      .sort((a, b) => (Number(b.valor_del_contrato) || 0) - (Number(a.valor_del_contrato) || 0))
      .slice(0, 20);
  }, [contracts]);

  // Entity concentration
  const entityConcentration = useMemo(() => {
    const entityMap = new Map<string, Map<string, { name: string; count: number; value: number }>>();
    for (const c of contracts) {
      const entity = c.nombre_entidad || "desconocida";
      const nit = c.documento_proveedor || "desconocido";
      if (!entityMap.has(entity)) entityMap.set(entity, new Map());
      const provMap = entityMap.get(entity)!;
      const existing = provMap.get(nit);
      const val = Number(c.valor_del_contrato) || 0;
      if (existing) {
        existing.count++;
        existing.value += val;
      } else {
        provMap.set(nit, { name: c.proveedor_adjudicado || nit, count: 1, value: val });
      }
    }

    const result: EntityConcentration[] = [];
    for (const [entityName, provMap] of entityMap) {
      const totalContracts = [...provMap.values()].reduce((s, p) => s + p.count, 0);
      if (totalContracts < 3) continue;
      const sorted = [...provMap.entries()].sort((a, b) => b[1].count - a[1].count);
      const top = sorted[0];
      const totalValue = [...provMap.values()].reduce((s, p) => s + p.value, 0);
      result.push({
        entityName,
        totalContracts,
        uniqueProviders: provMap.size,
        topProvider: top[1].name,
        topProviderNit: top[0],
        topProviderCount: top[1].count,
        topProviderShare: (top[1].count / totalContracts) * 100,
        totalValue,
      });
    }
    return result
      .filter((e) => e.topProviderShare > 40 || e.uniqueProviders <= 2)
      .sort((a, b) => b.topProviderShare - a.topProviderShare);
  }, [contracts]);

  // Chart data
  const top10ByValue = filteredProviders.slice(0, 10).map((p) => ({
    name: p.name.length > 25 ? p.name.slice(0, 22) + "..." : p.name,
    valor: p.totalValue,
  }));

  const top10ByCount = [...filteredProviders]
    .sort((a, b) => b.contractCount - a.contractCount)
    .slice(0, 10)
    .map((p) => ({
      name: p.name.length > 25 ? p.name.slice(0, 22) + "..." : p.name,
      contratos: p.contractCount,
    }));

  // Stats
  const totalValue = providers.reduce((s, p) => s + p.totalValue, 0);
  const avgContractsPerProvider = providers.length > 0 ? contracts.length / providers.length : 0;

  // Modality distribution for pie chart
  const modalityDist = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of contracts) {
      const mod = c.modalidad_de_contratacion || "Sin definir";
      map.set(mod, (map.get(mod) || 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, value]) => ({ name: name.length > 20 ? name.slice(0, 17) + "..." : name, value }));
  }, [contracts]);

  const PIE_COLORS = ["#4A7AE5", "#EF4444", "#10B981", "#F59E0B", "#8B5CF6", "#06B6D4"];

  const sections = [
    { id: "proveedores" as const, label: "Proveedores", icon: Users },
    { id: "licitaciones" as const, label: "Contratos Top", icon: DollarSign },
    { id: "concentracion" as const, label: "Concentracion", icon: AlertTriangle },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
            <Building2 size={20} className="text-blue-400" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-campaign-yellow">Analisis de Contratistas</p>
            <h1 className="text-2xl font-black text-campaign-text dark:text-white tracking-tight">
              Proveedores y Licitaciones
            </h1>
          </div>
        </div>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1 max-w-3xl">
          Ranking de proveedores por valor y volumen, licitaciones mas caras, y analisis de concentracion de proveedores por entidad.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-campaign-text dark:text-white">{providers.length}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Proveedores unicos</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-campaign-primary">{formatCOP(totalValue)}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Valor total COP</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-blue-400">{avgContractsPerProvider.toFixed(1)}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Promedio contratos/prov.</p>
        </div>
        <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5 text-center">
          <p className="text-3xl font-black text-amber-400">{entityConcentration.length}</p>
          <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 font-bold uppercase tracking-wider mt-1">Entidades concentradas</p>
        </div>
      </div>

      {/* Section nav */}
      <div className="flex items-center gap-1 bg-white/60 dark:bg-[#0f1729] p-1.5 rounded-2xl border border-gray-100 dark:border-[#1e3054]">
        {sections.map((s) => {
          const Icon = s.icon;
          return (
            <button
              key={s.id}
              onClick={() => setActiveSection(s.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all duration-200 ${
                activeSection === s.id
                  ? "bg-gradient-to-r from-campaign-primary to-campaign-medium text-white shadow-sm"
                  : "text-campaign-text-sec dark:text-slate-400 hover:text-campaign-primary dark:hover:text-white hover:bg-white dark:hover:bg-[#162036]"
              }`}
            >
              <Icon size={14} className={activeSection === s.id ? "text-campaign-yellow" : ""} />
              <span>{s.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-12 text-center">
          <Loader2 size={32} className="text-campaign-primary mx-auto mb-3 animate-spin" />
          <p className="text-sm font-bold text-campaign-text dark:text-slate-400">Cargando contratos...</p>
        </div>
      ) : (
        <>
          {/* ════════ PROVEEDORES SECTION ════════ */}
          {activeSection === "proveedores" && (
            <div className="space-y-6">
              {/* Filters */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-md">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar proveedor, NIT o entidad..."
                    className="w-full bg-white dark:bg-[#0f1729] rounded-xl pl-9 pr-3 py-2 text-xs text-campaign-text dark:text-white border border-gray-100 dark:border-[#1e3054] outline-none focus:ring-1 focus:ring-campaign-primary"
                  />
                </div>
                <div className="flex gap-1.5">
                  {([
                    { key: "value" as SortField, label: "Por Valor" },
                    { key: "count" as SortField, label: "Por Contratos" },
                    { key: "entities" as SortField, label: "Por Entidades" },
                  ]).map((s) => (
                    <button
                      key={s.key}
                      onClick={() => setSortBy(s.key)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                        sortBy === s.key
                          ? "bg-campaign-primary text-white"
                          : "bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400"
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  {filteredProviders.length} proveedores
                </span>
              </div>

              {/* Charts row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Top by Value */}
                <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Top 10 por Valor Total</p>
                  {top10ByValue.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={top10ByValue} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
                        <XAxis type="number" tick={{ fill: "#64748b", fontSize: 10 }} tickFormatter={(v) => formatCOP(v)} />
                        <YAxis dataKey="name" type="category" tick={{ fill: "#94a3b8", fontSize: 9 }} width={140} />
                        <Tooltip
                          formatter={(v) => [formatCOPFull(Number(v)), "Valor"]}
                          contentStyle={{ backgroundColor: "#162036", border: "1px solid #1e3054", borderRadius: "12px", fontSize: "11px" }}
                        />
                        <Bar dataKey="valor" fill="#4A7AE5" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-xs text-slate-500 text-center py-8">Sin datos</p>
                  )}
                </div>

                {/* Top by Count */}
                <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Top 10 por Cantidad de Contratos</p>
                  {top10ByCount.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={top10ByCount} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
                        <XAxis type="number" tick={{ fill: "#64748b", fontSize: 10 }} />
                        <YAxis dataKey="name" type="category" tick={{ fill: "#94a3b8", fontSize: 9 }} width={140} />
                        <Tooltip
                          formatter={(v) => [v, "Contratos"]}
                          contentStyle={{ backgroundColor: "#162036", border: "1px solid #1e3054", borderRadius: "12px", fontSize: "11px" }}
                        />
                        <Bar dataKey="contratos" fill="#10B981" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-xs text-slate-500 text-center py-8">Sin datos</p>
                  )}
                </div>
              </div>

              {/* Modality pie + provider table */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Modality distribution */}
                <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-5">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">Modalidad de Contratacion</p>
                  {modalityDist.length > 0 ? (
                    <>
                      <ResponsiveContainer width="100%" height={200}>
                        <PieChart>
                          <Pie data={modalityDist} cx="50%" cy="50%" innerRadius={50} outerRadius={75} paddingAngle={3} dataKey="value">
                            {modalityDist.map((_, i) => (
                              <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{ backgroundColor: "#162036", border: "1px solid #1e3054", borderRadius: "12px", fontSize: "10px" }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="space-y-1 mt-2">
                        {modalityDist.map((m, i) => (
                          <div key={m.name} className="flex items-center justify-between text-[10px]">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                              <span className="text-campaign-text-sec dark:text-slate-400">{m.name}</span>
                            </div>
                            <span className="font-bold text-campaign-text dark:text-slate-300">{m.value}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-slate-500 text-center py-8">Sin datos</p>
                  )}
                </div>

                {/* Provider table */}
                <div className="lg:col-span-2 bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-gray-100 dark:border-[#1e3054]">
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                      Ranking de Proveedores ({filteredProviders.length})
                    </p>
                  </div>
                  <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-white dark:bg-[#0f1729]">
                        <tr className="border-b border-gray-200 dark:border-[#1e3054]">
                          <th className="text-left py-2 px-3 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">#</th>
                          <th className="text-left py-2 px-3 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Proveedor</th>
                          <th className="text-right py-2 px-3 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Valor Total</th>
                          <th className="text-right py-2 px-3 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Contratos</th>
                          <th className="text-right py-2 px-3 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Entidades</th>
                          <th className="text-right py-2 px-3 font-bold text-campaign-text-sec dark:text-slate-400 uppercase tracking-wider text-[9px]">Promedio</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredProviders.slice(0, 50).map((p, i) => (
                          <tr
                            key={p.nit}
                            className="border-b border-gray-50 dark:border-[#1e3054]/40 hover:bg-gray-50 dark:hover:bg-[#162036] cursor-pointer"
                            onClick={() => p.maxContract && setSelectedContract(p.maxContract)}
                          >
                            <td className="py-2.5 px-3 text-campaign-text-sec dark:text-slate-500 font-bold">{i + 1}</td>
                            <td className="py-2.5 px-3 max-w-[200px]">
                              <p className="font-bold text-campaign-text dark:text-slate-300 truncate">{p.name}</p>
                              <p className="text-[9px] text-campaign-text-sec dark:text-slate-500">{p.nit}</p>
                            </td>
                            <td className="py-2.5 px-3 text-right font-black text-campaign-primary whitespace-nowrap">
                              {formatCOP(p.totalValue)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-campaign-text dark:text-white">
                              {p.contractCount}
                            </td>
                            <td className="py-2.5 px-3 text-right text-campaign-text-sec dark:text-slate-400">
                              {p.entities.length}
                            </td>
                            <td className="py-2.5 px-3 text-right text-campaign-text-sec dark:text-slate-400 whitespace-nowrap">
                              {formatCOP(p.avgValue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ════════ LICITACIONES TOP SECTION ════════ */}
          {activeSection === "licitaciones" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-0.5 h-4 bg-campaign-primary rounded-full" />
                <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
                  Top 20 Contratos Mas Caros
                </h3>
              </div>

              {topContracts.length > 0 ? (
                <div className="space-y-2">
                  {topContracts.map((c, i) => {
                    const val = Number(c.valor_del_contrato) || 0;
                    const hasFlags = c.anomaly_flags && c.anomaly_flags.length > 0;
                    return (
                      <div
                        key={`${c.proceso_de_compra || i}`}
                        onClick={() => setSelectedContract(c)}
                        className={`bg-white dark:bg-[#0f1729] border rounded-2xl p-4 cursor-pointer hover:shadow-lg transition-all ${
                          hasFlags
                            ? "border-red-500/20 dark:border-red-500/15"
                            : "border-gray-100 dark:border-[#1e3054]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="text-lg font-black text-campaign-text-sec dark:text-slate-600 w-8 shrink-0 text-right">
                              {i + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-campaign-text dark:text-white truncate max-w-[400px]">
                                {c.nombre_entidad || "N/A"}
                              </p>
                              <p className="text-[11px] text-campaign-text-sec dark:text-slate-400 mt-0.5">
                                <span className="font-semibold">{c.proveedor_adjudicado || c.documento_proveedor || "N/A"}</span>
                                {c.documento_proveedor && <span className="ml-2 text-slate-500">NIT {c.documento_proveedor}</span>}
                              </p>
                              {c.objeto_del_contrato && (
                                <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1 line-clamp-1">
                                  {c.objeto_del_contrato}
                                </p>
                              )}
                              <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                                {c.modalidad_de_contratacion && (
                                  <span className="text-[9px] font-bold bg-campaign-primary/10 text-campaign-primary px-2 py-0.5 rounded-full">
                                    {c.modalidad_de_contratacion}
                                  </span>
                                )}
                                {c.fecha_de_firma && (
                                  <span className="text-[9px] text-campaign-text-sec dark:text-slate-500">
                                    {c.fecha_de_firma.split("T")[0]}
                                  </span>
                                )}
                                {hasFlags && c.anomaly_flags!.map((f, fi) => {
                                  const flagName = f.split(":")[0];
                                  return (
                                    <span key={fi} className="text-[8px] font-bold text-red-400 bg-red-400/10 px-1.5 py-0.5 rounded-full">
                                      {flagName}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-lg font-black text-campaign-primary">{formatCOP(val)}</p>
                            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500">{formatCOPFull(val)}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
                  <FileSearch size={32} className="text-slate-400 mx-auto mb-3" />
                  <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin contratos disponibles</p>
                </div>
              )}
            </div>
          )}

          {/* ════════ CONCENTRACION SECTION ════════ */}
          {activeSection === "concentracion" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-0.5 h-4 bg-amber-400 rounded-full" />
                <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
                  Concentracion de Proveedores por Entidad
                </h3>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500 bg-gray-100 dark:bg-[#1e3054] px-2 py-0.5 rounded-full">
                  {entityConcentration.length} entidades
                </span>
              </div>

              <p className="text-xs text-campaign-text-sec dark:text-slate-500 max-w-2xl">
                Entidades con 3+ contratos donde un solo proveedor concentra mas del 40% de la contratacion o donde hay solo 1-2 proveedores unicos.
              </p>

              {entityConcentration.length > 0 ? (
                <div className="space-y-2">
                  {entityConcentration.map((e) => {
                    const isHigh = e.topProviderShare >= 70;
                    const isMedium = e.topProviderShare >= 50;
                    return (
                      <div
                        key={e.entityName}
                        className={`bg-white dark:bg-[#0f1729] border rounded-2xl p-4 ${
                          isHigh
                            ? "border-red-500/20"
                            : isMedium
                            ? "border-yellow-500/20"
                            : "border-gray-100 dark:border-[#1e3054]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-campaign-text dark:text-white truncate max-w-[500px]">
                              {e.entityName}
                            </p>
                            <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                              <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                                <strong className="text-campaign-text dark:text-slate-300">{e.totalContracts}</strong> contratos
                              </span>
                              <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                                <strong className="text-campaign-text dark:text-slate-300">{e.uniqueProviders}</strong> proveedores
                              </span>
                              <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                                {formatCOP(e.totalValue)} COP
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">Proveedor principal:</span>
                              <span className="text-[11px] font-bold text-campaign-text dark:text-slate-300">
                                {e.topProvider}
                              </span>
                              <span className="text-[9px] text-campaign-text-sec dark:text-slate-500">
                                NIT {e.topProviderNit}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {/* Concentration indicator */}
                            <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full ${
                              isHigh
                                ? "bg-red-500/10 text-red-400"
                                : isMedium
                                ? "bg-yellow-500/10 text-yellow-400"
                                : "bg-blue-500/10 text-blue-400"
                            }`}>
                              <TrendingUp size={12} />
                              <span className="text-sm font-black">{e.topProviderShare.toFixed(0)}%</span>
                            </div>
                            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 mt-1">
                              {e.topProviderCount} de {e.totalContracts} contratos
                            </p>
                          </div>
                        </div>

                        {/* Concentration bar */}
                        <div className="mt-3 h-2 bg-gray-100 dark:bg-[#1e3054] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isHigh ? "bg-red-500" : isMedium ? "bg-yellow-500" : "bg-blue-500"
                            }`}
                            style={{ width: `${Math.min(e.topProviderShare, 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white dark:bg-[#0f1729] border border-dashed border-gray-200 dark:border-[#1e3054] rounded-2xl p-8 text-center">
                  <FileSearch size={32} className="text-slate-400 mx-auto mb-3" />
                  <p className="text-sm text-campaign-text-sec dark:text-slate-500">
                    No se detectaron entidades con concentracion significativa de proveedores
                  </p>
                </div>
              )}

              {/* Legend */}
              <div className="bg-white dark:bg-[#0f1729] border border-gray-100 dark:border-[#1e3054] rounded-2xl p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Criterios de Concentracion</p>
                <div className="flex flex-wrap gap-4">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-red-500" />
                    <span className="text-[10px] text-campaign-text-sec dark:text-slate-400">{">"}70% = Alta concentracion</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-yellow-500" />
                    <span className="text-[10px] text-campaign-text-sec dark:text-slate-400">50-70% = Concentracion media</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-blue-500" />
                    <span className="text-[10px] text-campaign-text-sec dark:text-slate-400">40-50% = Monitorear</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Contract Detail Modal */}
      {selectedContract && (
        <ContractDetailModal contract={selectedContract} onClose={() => setSelectedContract(null)} />
      )}
    </div>
  );
}
