"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import {
  LayoutDashboard, AlertTriangle, TrendingUp, TrendingDown,
  Shield, FileText, Building2, DollarSign, Clock, Newspaper,
  Activity, Eye, ChevronRight, Siren, Scale, Zap, BarChart3,
  Users, MapPin, Flag, RefreshCw, Radio,
} from "lucide-react";
import { useFiscalStream } from "@/hooks/useFiscalStream";
import { ContractDetailModal } from "@/components/agentes-control/ContractDetailModal";
import { BudgetExecutionPanel } from "@/components/inteligencia/BudgetExecutionPanel";
import type { FiscalStats, FiscalAlert, FiscalContract, AnomalyAnalysis } from "@/types/fiscal";
import type { CrisisAlert } from "@/types/whatsapp";
import Link from "next/link";
import { apiUrl, getApiBase } from "@/lib/apiBase";

const PALOMA_OS_URL = getApiBase();

/* ─── Helpers ─── */

function formatCOP(value: number) {
  if (!isFinite(value) || isNaN(value)) return "$0";
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(1)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(0)}M`;
  return `$${value.toLocaleString("es-CO")}`;
}

function safeNumber(val: unknown): number {
  if (typeof val === "number" && isFinite(val)) return val;
  const n = Number(val);
  return isFinite(n) ? n : 0;
}

function timeAgo(ts: string): string {
  if (!ts) return "—";
  const date = new Date(ts);
  if (isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Ahora";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function cleanTitle(title: string): string {
  return title
    .replace(/^\[(CRISIS|OPORTUNIDAD|MENCION|NEUTRAL|TENDENCIA|LEGAL|FISCAL|MONITOR)\]\s*/i, "")
    .replace(/\*\*/g, "")
    .replace(/^#+\s*/, "")
    .trim();
}

const severityConfig: Record<string, { bg: string; text: string; label: string; dot: string }> = {
  critica: { bg: "bg-red-500/10", text: "text-red-500", label: "CRITICA", dot: "bg-red-500" },
  media: { bg: "bg-yellow-500/10", text: "text-yellow-500", label: "MEDIA", dot: "bg-yellow-500" },
  info: { bg: "bg-emerald-500/10", text: "text-emerald-500", label: "INFO", dot: "bg-emerald-500" },
};

const alertCategoryConfig: Record<string, { bg: string; text: string; label: string; icon: typeof Siren }> = {
  crisis:      { bg: "bg-red-500/10", text: "text-red-400", label: "Crisis", icon: Siren },
  oportunidad: { bg: "bg-green-500/10", text: "text-green-400", label: "Oportunidad", icon: Zap },
  mencion:     { bg: "bg-blue-500/10", text: "text-blue-400", label: "Mencion", icon: Eye },
  legal:       { bg: "bg-purple-500/10", text: "text-purple-400", label: "Juridico", icon: Scale },
  fiscal:      { bg: "bg-amber-500/10", text: "text-amber-400", label: "Fiscal", icon: FileText },
  monitor:     { bg: "bg-cyan-500/10", text: "text-cyan-400", label: "Monitor", icon: BarChart3 },
  tendencia:   { bg: "bg-indigo-500/10", text: "text-indigo-400", label: "Tendencia", icon: TrendingUp },
  neutral:     { bg: "bg-gray-500/10", text: "text-gray-400", label: "General", icon: Newspaper },
};

function getAlertCategory(alert: CrisisAlert): string {
  const title = alert.triggerMessage || "";
  if (title.startsWith("[CRISIS]")) return "crisis";
  if (title.startsWith("[OPORTUNIDAD]")) return "oportunidad";
  if (title.startsWith("[MENCION]")) return "mencion";
  if (title.startsWith("[TENDENCIA]")) return "tendencia";
  const extra = alert as unknown as Record<string, unknown>;
  const apiCategory = extra.category as string;
  if (apiCategory && Object.keys(alertCategoryConfig).includes(apiCategory)) return apiCategory;
  const src = extra._source as string;
  if (src && Object.keys(alertCategoryConfig).includes(src)) return src;
  return alert.sourceGroup || "neutral";
}

function mapAlert(raw: Record<string, unknown>): CrisisAlert {
  let severity = Number(raw.severity || raw.severity_num || 3);
  if (isNaN(severity) || severity === 0) {
    const sevStr = String(raw.severity || "");
    severity = sevStr === "critical" ? 5 : sevStr === "warning" ? 3 : 2;
  }
  return {
    timestamp: String(raw.timestamp || raw.created_at || raw.fecha || ""),
    severity,
    sourceGroup: String(raw.source_group || raw.sourceGroup || raw.source || raw.category || ""),
    triggerMessage: String(raw.title || raw.trigger_message || raw.triggerMessage || raw.message || ""),
    aiAnalysis: String(raw.ai_analysis || raw.aiAnalysis || raw.analysis || raw.description || ""),
    sentiment: String(raw.sentiment || "neutral") as CrisisAlert["sentiment"],
    entities: (raw.entities as string[]) || [],
    keywords: (raw.keywords as string[]) || [],
  } as CrisisAlert;
}

const FLAG_LABELS: Record<string, { color: string; label: string }> = {
  FRACCIONAMIENTO_OBJETO: { color: "bg-red-500/20 text-red-400", label: "Fracc. Objeto" },
  FRACCIONAMIENTO_VALOR: { color: "bg-red-500/20 text-red-400", label: "Fracc. Valor" },
  VALOR_JUSTO_BAJO_UMBRAL: { color: "bg-orange-500/20 text-orange-400", label: "Bajo Umbral" },
  BENFORD_ANOMALO: { color: "bg-purple-500/20 text-purple-400", label: "Benford" },
  CONTRATISTA_PULPO: { color: "bg-pink-500/20 text-pink-400", label: "Pulpo" },
  CONTRATISTA_RECURRENTE: { color: "bg-yellow-500/20 text-yellow-400", label: "Recurrente" },
  ENTIDAD_DIRECTA_EXCESIVA: { color: "bg-amber-500/20 text-amber-400", label: "Directa Excesiva" },
  VALOR_ATIPICO: { color: "bg-cyan-500/20 text-cyan-400", label: "Valor Atipico" },
  DURACION_ANOMALA: { color: "bg-blue-500/20 text-blue-400", label: "Duracion Anomala" },
  PROVEEDOR_FANTASMA: { color: "bg-red-500/20 text-red-400", label: "Fantasma" },
  CLUSTER_VALORES: { color: "bg-indigo-500/20 text-indigo-400", label: "Cluster" },
  CONCENTRACION_PROVEEDORES: { color: "bg-orange-500/20 text-orange-400", label: "Concentracion" },
  CONTRATO_ESPEJO: { color: "bg-rose-500/20 text-rose-400", label: "Espejo" },
};

/* ─── Component ─── */

export default function ControlFiscalDashboard() {
  const { contracts: streamContracts, alerts: streamAlerts, connected } = useFiscalStream();

  const [stats, setStats] = useState<FiscalStats | null>(null);
  const [contracts, setContracts] = useState<FiscalContract[]>([]);
  const [fiscalAlerts, setFiscalAlerts] = useState<FiscalAlert[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyAnalysis | null>(null);
  const [generalAlerts, setGeneralAlerts] = useState<CrisisAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [selectedContract, setSelectedContract] = useState<FiscalContract | null>(null);
  const [showSuspicious, setShowSuspicious] = useState(false);

  // Drill-down modal state
  const [drillDown, setDrillDown] = useState<{
    title: string;
    subtitle: string;
    contracts: FiscalContract[];
  } | null>(null);
  const [selectedAlert, setSelectedAlert] = useState<CrisisAlert | null>(null);

  const fiscalRetryRef = useRef(0);
  const fiscalRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchAll = (isRetry = false) => {
    setLoading(true);
    Promise.all([
      fetch(`${PALOMA_OS_URL}/api/fiscal/stats?hours=24`).then(r => r.json()).catch(() => null),
      fetch(`${PALOMA_OS_URL}/api/fiscal/contracts?days=7&limit=500`).then(r => r.json()).catch(() => []),
      fetch(`${PALOMA_OS_URL}/api/fiscal/alerts?days=7&limit=30`).then(r => r.json()).catch(() => []),
      fetch(`${PALOMA_OS_URL}/api/fiscal/anomalies?days=7&limit=30`).then(r => r.json()).catch(() => null),
      fetch(apiUrl(`/api/alerts?limit=50`)).then(r => r.json()).catch(() => []),
    ]).then(([statsData, contractsData, alertsData, anomalyData, generalData]) => {
      if (statsData) setStats(statsData);
      if (Array.isArray(contractsData)) setContracts(contractsData);
      else if (contractsData?.contracts) setContracts(contractsData.contracts);
      if (Array.isArray(alertsData)) setFiscalAlerts(alertsData);
      else if (alertsData?.alerts) setFiscalAlerts(alertsData.alerts);
      if (anomalyData?.entities || anomalyData?.summary) setAnomalies(anomalyData);
      if (Array.isArray(generalData)) setGeneralAlerts((generalData as Record<string, unknown>[]).map((r) => mapAlert(r)));
      else if (generalData?.items) setGeneralAlerts((generalData.items as Record<string, unknown>[]).map((r) => mapAlert(r)));
      else if (generalData?.alerts) setGeneralAlerts((generalData.alerts as Record<string, unknown>[]).map((r) => mapAlert(r)));
      setLastRefresh(new Date());
      setLoading(false);

      // Auto-retry if all data is empty (backend may be warming up)
      const hasData = statsData || (Array.isArray(contractsData) && contractsData.length > 0) || (Array.isArray(alertsData) && alertsData.length > 0);
      if (!hasData && fiscalRetryRef.current < 5) {
        const delay = 3000 * Math.pow(2, fiscalRetryRef.current);
        fiscalRetryRef.current += 1;
        fiscalRetryTimer.current = setTimeout(() => fetchAll(true), delay);
      } else if (hasData) {
        fiscalRetryRef.current = 0;
      }
    });
  };

  useEffect(() => {
    fetchAll();
    return () => { if (fiscalRetryTimer.current) clearTimeout(fiscalRetryTimer.current); };
  }, []);

  // Merge stream contracts
  const allContracts = useMemo(() => {
    const map = new Map<string, FiscalContract>();
    contracts.forEach(c => map.set(c.proceso_de_compra || c.id || Math.random().toString(), c));
    streamContracts.forEach(c => map.set(c.proceso_de_compra || c.id || Math.random().toString(), c));
    return Array.from(map.values());
  }, [contracts, streamContracts]);

  // Derived metrics
  const suspiciousContracts = useMemo(() =>
    allContracts.filter(c => (c.anomaly_score ?? 0) >= 8 || c.anomaly_severity === "critica"), [allContracts]);
  const reviewContracts = useMemo(() =>
    allContracts.filter(c => {
      const score = c.anomaly_score ?? 0;
      return (score >= 3 && score < 8) || c.anomaly_severity === "media";
    }), [allContracts]);
  const totalValue = useMemo(() => allContracts.reduce((s, c) => s + safeNumber(c.valor_del_contrato), 0), [allContracts]);
  const suspiciousValue = useMemo(() => suspiciousContracts.reduce((s, c) => s + safeNumber(c.valor_del_contrato), 0), [suspiciousContracts]);

  const recentContracts = useMemo(() =>
    [...allContracts]
      .sort((a, b) => new Date(b.fecha_de_firma || b.collected_at || "").getTime() - new Date(a.fecha_de_firma || a.collected_at || "").getTime())
      .slice(0, 8),
    [allContracts]);

  const criticalContracts = useMemo(() =>
    [...allContracts]
      .filter(c => (c.anomaly_score ?? 0) >= 3)
      .sort((a, b) => (b.anomaly_score ?? 0) - (a.anomaly_score ?? 0))
      .slice(0, 6),
    [allContracts]);

  // Generate synthetic alerts from flagged contracts when no persisted alerts exist
  const effectiveAlerts = useMemo(() => {
    const persisted = [...fiscalAlerts, ...streamAlerts];
    if (persisted.length > 0) return persisted;
    // Fallback: derive alerts from suspicious/flagged contracts
    return suspiciousContracts
      .sort((a, b) => (b.anomaly_score ?? 0) - (a.anomaly_score ?? 0))
      .slice(0, 10)
      .map(c => ({
        id: c.proceso_de_compra || c.id || "",
        severity: (c.anomaly_score ?? 0) >= 20 ? "critica" as const : "media" as const,
        title: `Anomalia detectada: ${c.nombre_entidad || "Entidad"}`,
        description: `Score ${(c.anomaly_score ?? 0).toFixed(1)} — ${(c.anomaly_flags || []).join(", ")}. Proveedor: ${c.proveedor_adjudicado || c.documento_proveedor || "N/A"}. Valor: ${formatCOP(safeNumber(c.valor_del_contrato))}`,
        created_at: c.collected_at || c.fecha_de_firma || "",
        source: "fiscal_rules",
        contracts: [c.proceso_de_compra || c.id || ""],
      }));
  }, [fiscalAlerts, streamAlerts, suspiciousContracts]);

  // Top anomaly flags
  const flagDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    allContracts.forEach(c => {
      (c.anomaly_flags || []).forEach(f => { counts[f] = (counts[f] || 0) + 1; });
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [allContracts]);

  // Top entities by contract count
  const topEntities = useMemo(() => {
    const map: Record<string, { count: number; value: number; flagged: number }> = {};
    allContracts.forEach(c => {
      const name = c.nombre_entidad || "Sin nombre";
      if (!map[name]) map[name] = { count: 0, value: 0, flagged: 0 };
      map[name].count++;
      map[name].value += safeNumber(c.valor_del_contrato);
      if ((c.anomaly_score ?? 0) >= 3) map[name].flagged++;
    });
    return Object.entries(map).sort((a, b) => b[1].count - a[1].count).slice(0, 6);
  }, [allContracts]);

  // Contracts by department
  const deptDistribution = useMemo(() => {
    const map: Record<string, number> = {};
    allContracts.forEach(c => {
      const dept = c.departamento || "Sin departamento";
      map[dept] = (map[dept] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [allContracts]);

  // Modality distribution
  const modalityDistribution = useMemo(() => {
    const map: Record<string, number> = {};
    allContracts.forEach(c => {
      const mod = c.modalidad_de_contratacion || "Otro";
      map[mod] = (map[mod] || 0) + 1;
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [allContracts]);

  // Combined alerts for news feed
  const allAlerts = useMemo(() => {
    const merged: CrisisAlert[] = [...generalAlerts];
    // Also include fiscal alerts as news items
    fiscalAlerts.forEach(fa => {
      merged.push({
        timestamp: fa.created_at,
        severity: fa.severity === "critica" ? 5 : fa.severity === "media" ? 3 : 2,
        sourceGroup: "fiscal",
        triggerMessage: fa.title,
        aiAnalysis: fa.description,
        suggestedResponse: "",
        status: "new",
        sentiment: "neutral",
        entities: [],
        keywords: [],
      });
    });
    // Add stream alerts
    streamAlerts.forEach(sa => {
      merged.push({
        timestamp: sa.created_at,
        severity: sa.severity === "critica" ? 5 : sa.severity === "media" ? 3 : 2,
        sourceGroup: "fiscal",
        triggerMessage: sa.title,
        aiAnalysis: sa.description,
        suggestedResponse: "",
        status: "new",
        sentiment: "neutral",
        entities: [],
        keywords: [],
      });
    });
    return merged
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 20);
  }, [generalAlerts, fiscalAlerts, streamAlerts]);

  const maxBarValue = topEntities.length > 0 ? topEntities[0][1].count : 1;

  // ---- Drill-down helpers ----
  const drillByEntity = (name: string) => {
    const list = allContracts.filter(c => (c.nombre_entidad || "Sin nombre") === name);
    setDrillDown({
      title: `Contratos de ${name}`,
      subtitle: `${list.length} contratos · ${formatCOP(list.reduce((s, c) => s + safeNumber(c.valor_del_contrato), 0))}`,
      contracts: list,
    });
  };
  const drillByDept = (dept: string) => {
    const list = allContracts.filter(c => (c.departamento || "Sin departamento") === dept);
    setDrillDown({
      title: `Contratos en ${dept}`,
      subtitle: `${list.length} contratos · ${formatCOP(list.reduce((s, c) => s + safeNumber(c.valor_del_contrato), 0))}`,
      contracts: list,
    });
  };
  const drillByModality = (mod: string) => {
    const list = allContracts.filter(c => (c.modalidad_de_contratacion || "Otro") === mod);
    setDrillDown({
      title: `Contratos — ${mod}`,
      subtitle: `${list.length} contratos · ${formatCOP(list.reduce((s, c) => s + safeNumber(c.valor_del_contrato), 0))}`,
      contracts: list,
    });
  };
  const drillByFlag = (flag: string) => {
    const cfg = FLAG_LABELS[flag] || { label: flag, color: "" };
    const list = allContracts.filter(c => (c.anomaly_flags || []).includes(flag));
    setDrillDown({
      title: `Anomalía: ${cfg.label}`,
      subtitle: `${list.length} contratos · ${formatCOP(list.reduce((s, c) => s + safeNumber(c.valor_del_contrato), 0))}`,
      contracts: list,
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-campaign-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-campaign-text-sec dark:text-slate-400 text-sm font-medium">Cargando dashboard de control fiscal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-campaign-text dark:text-white tracking-tight flex items-center gap-3">
            <div className="p-2 bg-gradient-to-br from-campaign-primary to-campaign-medium rounded-xl">
              <LayoutDashboard size={22} className="text-white" />
            </div>
            Dashboard de Control Fiscal
          </h1>
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
            Vista general del sistema de vigilancia y control fiscal en tiempo real
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Connection status */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold ${
            connected ? "bg-emerald-500/10 text-emerald-500" : "bg-red-500/10 text-red-400"
          }`}>
            <Radio size={12} className={connected ? "animate-pulse" : ""} />
            {connected ? "EN VIVO" : "DESCONECTADO"}
          </div>
          <button
            onClick={() => fetchAll()}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/60 dark:bg-[#162036] text-campaign-text-sec dark:text-slate-400 hover:bg-white dark:hover:bg-[#1e3054] transition-colors border border-gray-100 dark:border-[#1e3054]"
          >
            <RefreshCw size={12} />
            Actualizar
          </button>
          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
            {lastRefresh.toLocaleTimeString("es-CO")}
          </span>
        </div>
      </div>

      {/* ─── KPI Cards ─── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          {
            label: "Total Contratos",
            value: allContracts.length.toLocaleString(),
            sub: "Ultimos 7 dias",
            icon: FileText,
            color: "from-blue-500 to-blue-600",
            iconBg: "bg-blue-500/10",
            iconColor: "text-blue-500",
          },
          {
            label: "Valor Total",
            value: formatCOP(totalValue),
            sub: "COP monitoreado",
            icon: DollarSign,
            color: "from-emerald-500 to-emerald-600",
            iconBg: "bg-emerald-500/10",
            iconColor: "text-emerald-500",
          },
          {
            label: "Sospechosos",
            value: suspiciousContracts.length.toString(),
            sub: formatCOP(suspiciousValue),
            icon: AlertTriangle,
            color: "from-red-500 to-red-600",
            iconBg: "bg-red-500/10",
            iconColor: "text-red-500",
            onClick: () => setShowSuspicious(true),
          },
          {
            label: "En Revision",
            value: reviewContracts.length.toString(),
            sub: `${fiscalAlerts.length} alertas activas`,
            icon: Shield,
            color: "from-yellow-500 to-yellow-600",
            iconBg: "bg-yellow-500/10",
            iconColor: "text-yellow-500",
          },
        ].map((card) => (
          <div
            key={card.label}
            onClick={"onClick" in card ? (card as Record<string, unknown>).onClick as () => void : undefined}
            className={`relative overflow-hidden bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5 group hover:shadow-lg transition-shadow ${"onClick" in card ? "cursor-pointer" : ""}`}
          >
            <div className="flex items-start justify-between mb-3">
              <div className={`p-2.5 rounded-xl ${card.iconBg}`}>
                <card.icon size={18} className={card.iconColor} />
              </div>
            </div>
            <p className="text-2xl font-black text-campaign-text dark:text-white tracking-tight">{card.value}</p>
            <p className="text-xs font-bold text-campaign-text-sec dark:text-slate-400 mt-0.5 uppercase tracking-wider">{card.label}</p>
            <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">{card.sub}</p>
            <div className={`absolute top-0 right-0 w-20 h-20 bg-gradient-to-br ${card.color} opacity-5 rounded-bl-[40px]`} />
          </div>
        ))}
      </div>

      {/* ─── Presupuesto Nacional (PGN) ─── */}
      <BudgetExecutionPanel />

      {/* ─── Anomaly Summary + Alerts Feed ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Anomaly Summary */}
        <div className="lg:col-span-1 bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
              <AlertTriangle size={14} className="text-red-500" />
              Anomalias Detectadas
            </h2>
            <Link href="/agentes-control/anomalias-fiscales" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
              Ver todo <ChevronRight size={10} />
            </Link>
          </div>

          {anomalies?.summary ? (
            <div className="space-y-3 mb-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-red-500/5 rounded-xl p-3 text-center">
                  <p className="text-xl font-black text-red-500">{anomalies.summary.total_critical}</p>
                  <p className="text-[10px] font-bold text-red-400 uppercase">Criticas</p>
                </div>
                <div className="bg-yellow-500/5 rounded-xl p-3 text-center">
                  <p className="text-xl font-black text-yellow-500">{anomalies.summary.total_medium}</p>
                  <p className="text-[10px] font-bold text-yellow-400 uppercase">Medias</p>
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-[#162036] rounded-xl p-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-campaign-text-sec dark:text-slate-400">Contratos analizados</span>
                  <span className="font-bold text-campaign-text dark:text-white">{(anomalies.summary.analyzed_contracts ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-campaign-text-sec dark:text-slate-400">Entidades flaggeadas</span>
                  <span className="font-bold text-campaign-text dark:text-white">{anomalies.summary.total_entities}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-campaign-text-sec dark:text-slate-400">Valor flaggeado</span>
                  <span className="font-bold text-red-500">{formatCOP(anomalies.summary.total_value_flagged)}</span>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 mb-4">Sin datos de anomalias disponibles</p>
          )}

          {/* Flag distribution */}
          {flagDistribution.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">Tipos de Anomalia</h3>
              {flagDistribution.map(([flag, count]) => {
                const cfg = FLAG_LABELS[flag] || { color: "bg-gray-500/20 text-gray-400", label: flag };
                const maxCount = flagDistribution[0][1];
                return (
                  <button
                    key={flag}
                    onClick={() => drillByFlag(flag)}
                    className="w-full flex items-center gap-2 p-1 -mx-1 rounded hover:bg-campaign-primary/10 transition-colors cursor-pointer"
                    title={`Ver contratos con ${cfg.label}`}
                  >
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${cfg.color} whitespace-nowrap`}>
                      {cfg.label}
                    </span>
                    <div className="flex-1 h-2 bg-gray-100 dark:bg-[#162036] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-campaign-primary to-campaign-medium rounded-full transition-all"
                        style={{ width: `${(count / maxCount) * 100}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-campaign-text dark:text-slate-300 w-6 text-right">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* News & Alerts Feed */}
        <div className="lg:col-span-2 bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Newspaper size={14} className="text-campaign-primary" />
              Noticias y Alertas Recientes
            </h2>
            <Link href="/alertas" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
              Centro de Alertas <ChevronRight size={10} />
            </Link>
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1 scrollbar-thin">
            {allAlerts.length === 0 ? (
              <p className="text-xs text-campaign-text-sec dark:text-slate-500 text-center py-8">No hay alertas recientes</p>
            ) : (
              allAlerts.map((alert, i) => {
                const cat = getAlertCategory(alert);
                const cfg = alertCategoryConfig[cat] || alertCategoryConfig.neutral;
                const CatIcon = cfg.icon;
                const sev = Math.min(Math.max(alert.severity || 2, 1), 5);
                const sevColor = sev >= 4 ? "text-red-500" : sev === 3 ? "text-yellow-500" : "text-blue-400";

                return (
                  <button
                    key={`${alert.timestamp}-${i}`}
                    onClick={() => setSelectedAlert(alert)}
                    className={`w-full text-left flex gap-3 p-3 rounded-xl border transition-colors cursor-pointer hover:bg-campaign-primary/5 ${
                      sev >= 4 ? "border-red-500/20 bg-red-500/5 hover:bg-red-500/10" : "border-gray-100 dark:border-[#1e3054]"
                    }`}
                    title="Ver detalle completo"
                  >
                    <div className={`p-2 rounded-lg ${cfg.bg} shrink-0 self-start`}>
                      <CatIcon size={14} className={cfg.text} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${cfg.bg} ${cfg.text} uppercase`}>
                          {cfg.label}
                        </span>
                        <span className={`text-[9px] font-bold ${sevColor}`}>
                          Sev.{sev}
                        </span>
                        <span className="text-[9px] text-campaign-text-sec dark:text-slate-500 ml-auto flex items-center gap-1">
                          <Clock size={9} /> {timeAgo(alert.timestamp)}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-campaign-text dark:text-white truncate">
                        {cleanTitle(alert.triggerMessage || "")}
                      </p>
                      {alert.aiAnalysis && (
                        <p className="text-[10px] text-campaign-text-sec dark:text-slate-400 line-clamp-2 mt-0.5">
                          {alert.aiAnalysis.slice(0, 200)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ─── Fiscal Alerts + Critical Contracts ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Fiscal Alerts */}
        <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Siren size={14} className="text-red-500" />
              Alertas Fiscales
            </h2>
            <Link href="/agentes-control/monitor-fiscal" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
              Monitor <ChevronRight size={10} />
            </Link>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {effectiveAlerts.slice(0, 10).map((alert, i) => {
              const sev = severityConfig[alert.severity] || severityConfig.info;
              // Si la alerta tiene contratos asociados, permitir abrir el primero.
              const firstContractId = Array.isArray(alert.contracts) && alert.contracts.length > 0 ? alert.contracts[0] : "";
              const linkedContract = firstContractId
                ? allContracts.find(c => (c.proceso_de_compra || c.id) === firstContractId)
                : null;
              const handleClick = () => {
                if (linkedContract) {
                  setSelectedContract(linkedContract);
                } else {
                  // Fallback: abrir como alerta genérica
                  setSelectedAlert({
                    timestamp: alert.created_at,
                    severity: alert.severity === "critica" ? 5 : alert.severity === "media" ? 3 : 2,
                    sourceGroup: "fiscal",
                    triggerMessage: alert.title,
                    aiAnalysis: alert.description,
                    suggestedResponse: "",
                    status: "new",
                    sentiment: "neutral",
                    entities: [],
                    keywords: [],
                  } as CrisisAlert);
                }
              };
              return (
                <button
                  key={`fa-${i}`}
                  onClick={handleClick}
                  className={`w-full text-left p-3 rounded-xl border border-gray-100 dark:border-[#1e3054] cursor-pointer hover:shadow-md transition-shadow ${sev.bg}`}
                  title={linkedContract ? "Ver contrato" : "Ver detalle"}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`w-2 h-2 rounded-full ${sev.dot}`} />
                    <span className={`text-[9px] font-bold uppercase ${sev.text}`}>{sev.label}</span>
                    <span className="text-[9px] text-campaign-text-sec dark:text-slate-500 ml-auto">
                      {timeAgo(alert.created_at)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-campaign-text dark:text-white">{alert.title}</p>
                  <p className="text-[10px] text-campaign-text-sec dark:text-slate-400 line-clamp-2 mt-0.5">
                    {alert.description}
                  </p>
                </button>
              );
            })}
            {effectiveAlerts.length === 0 && (
              <p className="text-xs text-center text-campaign-text-sec dark:text-slate-500 py-6">Sin alertas fiscales recientes</p>
            )}
          </div>
        </div>

        {/* Critical Contracts */}
        <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Flag size={14} className="text-yellow-500" />
              Contratos Criticos
            </h2>
            <Link href="/agentes-control/proveedores" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
              Proveedores <ChevronRight size={10} />
            </Link>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {criticalContracts.map((c, i) => {
              const score = c.anomaly_score ?? 0;
              const isCritical = score >= 8 || c.anomaly_severity === "critica";
              return (
                <button
                  key={`cc-${i}`}
                  onClick={() => setSelectedContract(c)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors hover:bg-gray-50 dark:hover:bg-[#162036] ${
                    isCritical ? "border-red-500/30 bg-red-500/5" : "border-yellow-500/30 bg-yellow-500/5"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`w-2 h-2 rounded-full ${isCritical ? "bg-red-500" : "bg-yellow-500"}`} />
                    <span className={`text-[9px] font-bold ${isCritical ? "text-red-500" : "text-yellow-500"}`}>
                      Score: {score.toFixed(1)}
                    </span>
                    <span className="text-[9px] text-campaign-text-sec dark:text-slate-500 ml-auto">
                      {formatCOP(c.valor_del_contrato)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-campaign-text dark:text-white truncate">{c.nombre_entidad}</p>
                  <p className="text-[10px] text-campaign-text-sec dark:text-slate-400 truncate">
                    {c.proveedor_adjudicado || c.documento_proveedor}
                  </p>
                  {c.anomaly_flags && c.anomaly_flags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {c.anomaly_flags.slice(0, 3).map(f => {
                        const cfg = FLAG_LABELS[f] || { color: "bg-gray-500/20 text-gray-400", label: f };
                        return (
                          <span key={f} className={`text-[8px] font-bold px-1 py-0.5 rounded ${cfg.color}`}>
                            {cfg.label}
                          </span>
                        );
                      })}
                      {c.anomaly_flags.length > 3 && (
                        <span className="text-[8px] text-campaign-text-sec dark:text-slate-500">+{c.anomaly_flags.length - 3}</span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
            {criticalContracts.length === 0 && (
              <p className="text-xs text-center text-campaign-text-sec dark:text-slate-500 py-6">Sin contratos criticos</p>
            )}
          </div>
        </div>
      </div>

      {/* ─── Top Entities + Department + Modality ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Entities */}
        <div className="lg:col-span-2 bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
          <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2 mb-4">
            <Building2 size={14} className="text-campaign-primary" />
            Principales Entidades
          </h2>
          <div className="space-y-3">
            {topEntities.map(([name, data]) => (
              <button
                key={name}
                onClick={() => drillByEntity(name)}
                className="w-full text-left p-2 -mx-2 rounded-lg hover:bg-campaign-primary/10 transition-colors cursor-pointer"
                title={`Ver ${data.count} contratos de ${name}`}
              >
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-bold text-campaign-text dark:text-white truncate max-w-[60%]">{name}</p>
                  <div className="flex items-center gap-3 text-[10px]">
                    <span className="text-campaign-text-sec dark:text-slate-400">{data.count} contratos</span>
                    <span className="font-bold text-campaign-text dark:text-white">{formatCOP(data.value)}</span>
                    {data.flagged > 0 && (
                      <span className="text-red-500 font-bold">{data.flagged} alertas</span>
                    )}
                  </div>
                </div>
                <div className="h-2 bg-gray-100 dark:bg-[#162036] rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all bg-gradient-to-r from-campaign-primary to-campaign-medium"
                    style={{ width: `${(data.count / maxBarValue) * 100}%` }}
                  />
                </div>
              </button>
            ))}
            {topEntities.length === 0 && (
              <p className="text-xs text-center text-campaign-text-sec dark:text-slate-500 py-4">Sin datos</p>
            )}
          </div>
        </div>

        {/* Distribution Cards */}
        <div className="space-y-4">
          {/* Departments */}
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
            <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2 mb-3">
              <MapPin size={14} className="text-emerald-500" />
              Por Departamento
            </h2>
            <div className="space-y-1.5">
              {deptDistribution.map(([dept, count]) => (
                <button
                  key={dept}
                  onClick={() => drillByDept(dept)}
                  className="w-full flex items-center justify-between text-xs p-1 -mx-1 rounded hover:bg-emerald-500/10 transition-colors cursor-pointer"
                  title={`Ver contratos en ${dept}`}
                >
                  <span className="text-campaign-text-sec dark:text-slate-400 truncate max-w-[70%] text-left">{dept}</span>
                  <span className="font-bold text-campaign-text dark:text-white">{count}</span>
                </button>
              ))}
              {deptDistribution.length === 0 && (
                <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 text-center">Sin datos</p>
              )}
            </div>
          </div>

          {/* Modality */}
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
            <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2 mb-3">
              <Activity size={14} className="text-indigo-500" />
              Modalidad
            </h2>
            <div className="space-y-1.5">
              {modalityDistribution.map(([mod, count]) => (
                <button
                  key={mod}
                  onClick={() => drillByModality(mod)}
                  className="w-full flex items-center justify-between text-xs p-1 -mx-1 rounded hover:bg-indigo-500/10 transition-colors cursor-pointer"
                  title={`Ver contratos de modalidad ${mod}`}
                >
                  <span className="text-campaign-text-sec dark:text-slate-400 truncate max-w-[70%] text-left">{mod}</span>
                  <span className="font-bold text-campaign-text dark:text-white">{count}</span>
                </button>
              ))}
              {modalityDistribution.length === 0 && (
                <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 text-center">Sin datos</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ─── Recent Contracts Table ─── */}
      <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
            <Clock size={14} className="text-campaign-primary" />
            Contratos Recientes
          </h2>
          <Link href="/agentes-control/monitor-fiscal" className="text-[10px] font-bold text-campaign-primary hover:underline flex items-center gap-1">
            Ver monitor completo <ChevronRight size={10} />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-100 dark:border-[#1e3054]">
                <th className="text-left py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Estado</th>
                <th className="text-left py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Entidad</th>
                <th className="text-left py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Proveedor</th>
                <th className="text-right py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Valor</th>
                <th className="text-left py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Modalidad</th>
                <th className="text-left py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Fecha</th>
                <th className="text-left py-2 px-2 text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">Anomalias</th>
              </tr>
            </thead>
            <tbody>
              {recentContracts.map((c, i) => {
                const score = c.anomaly_score ?? 0;
                const isCritical = score >= 8 || c.anomaly_severity === "critica";
                const isReview = score >= 3 || c.anomaly_severity === "media" || (c.anomaly_flags?.length ?? 0) > 0;
                const dotColor = isCritical ? "bg-red-500" : isReview ? "bg-yellow-500" : "bg-emerald-500";

                return (
                  <tr
                    key={`rc-${i}`}
                    onClick={() => setSelectedContract(c)}
                    className="border-b border-gray-50 dark:border-[#1e3054]/50 hover:bg-gray-50 dark:hover:bg-[#162036] cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-2">
                      <span className={`w-2.5 h-2.5 rounded-full inline-block ${dotColor}`} />
                    </td>
                    <td className="py-2 px-2 font-bold text-campaign-text dark:text-white max-w-[180px] truncate">{c.nombre_entidad}</td>
                    <td className="py-2 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[150px] truncate">
                      {c.proveedor_adjudicado || c.documento_proveedor}
                    </td>
                    <td className="py-2 px-2 text-right font-bold text-campaign-text dark:text-white">{formatCOP(c.valor_del_contrato)}</td>
                    <td className="py-2 px-2 text-campaign-text-sec dark:text-slate-400 max-w-[120px] truncate">{c.modalidad_de_contratacion}</td>
                    <td className="py-2 px-2 text-campaign-text-sec dark:text-slate-400">{c.fecha_de_firma?.slice(0, 10) || "—"}</td>
                    <td className="py-2 px-2">
                      {c.anomaly_flags && c.anomaly_flags.length > 0 ? (
                        <div className="flex gap-1">
                          {c.anomaly_flags.slice(0, 2).map(f => {
                            const cfg = FLAG_LABELS[f] || { color: "bg-gray-500/20 text-gray-400", label: f };
                            return <span key={f} className={`text-[8px] font-bold px-1 py-0.5 rounded ${cfg.color}`}>{cfg.label}</span>;
                          })}
                          {c.anomaly_flags.length > 2 && (
                            <span className="text-[8px] text-campaign-text-sec dark:text-slate-500">+{c.anomaly_flags.length - 2}</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[10px] text-emerald-500 font-bold">OK</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suspicious Contracts Modal */}
      {showSuspicious && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowSuspicious(false)}>
          <div className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] w-[95%] max-w-3xl max-h-[80vh] overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-[#1e3054]">
              <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
                <AlertTriangle size={16} className="text-red-500" />
                Contratos Sospechosos ({suspiciousContracts.length})
              </h2>
              <button onClick={() => setShowSuspicious(false)} className="text-campaign-text-sec dark:text-slate-400 hover:text-campaign-text dark:hover:text-white text-lg font-bold">✕</button>
            </div>
            <div className="overflow-y-auto max-h-[65vh] p-5 space-y-3">
              {suspiciousContracts.length === 0 && (
                <p className="text-xs text-center text-campaign-text-sec dark:text-slate-500 py-6">Sin contratos sospechosos</p>
              )}
              {suspiciousContracts.map((c, i) => {
                const score = c.anomaly_score ?? 0;
                return (
                  <button
                    key={`susp-${i}`}
                    onClick={() => { setShowSuspicious(false); setSelectedContract(c); }}
                    className="w-full text-left p-4 rounded-xl border border-red-500/30 bg-red-500/5 hover:bg-red-500/10 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                        <span className="text-xs font-bold text-red-500">Score: {score.toFixed(1)}</span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${score >= 20 ? "bg-red-500/20 text-red-400" : "bg-orange-500/20 text-orange-400"}`}>
                          {score >= 20 ? "CRITICA" : "SOSPECHOSO"}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-campaign-text dark:text-white">{formatCOP(safeNumber(c.valor_del_contrato))}</span>
                    </div>
                    <p className="text-xs font-bold text-campaign-text dark:text-white">{c.nombre_entidad}</p>
                    <p className="text-[10px] text-campaign-text-sec dark:text-slate-400 mt-0.5">
                      {c.proveedor_adjudicado || c.documento_proveedor || "Proveedor no identificado"}
                    </p>
                    {c.objeto_del_contrato && (
                      <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1 line-clamp-2">{c.objeto_del_contrato}</p>
                    )}
                    {c.anomaly_flags && c.anomaly_flags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {c.anomaly_flags.map(f => {
                          const cfg = FLAG_LABELS[f] || { color: "bg-gray-500/20 text-gray-400", label: f };
                          return (
                            <span key={f} className={`text-[8px] font-bold px-1.5 py-0.5 rounded ${cfg.color}`}>
                              {cfg.label}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Contract Detail Modal */}
      {selectedContract && (
        <ContractDetailModal
          contract={selectedContract}
          onClose={() => setSelectedContract(null)}
        />
      )}

      {/* Drill-down Modal (entidad / depto / modalidad / bandera) */}
      {drillDown && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setDrillDown(null)}
        >
          <div
            className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] w-[95%] max-w-3xl max-h-[80vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-[#1e3054]">
              <div>
                <h2 className="text-sm font-black text-campaign-text dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Eye size={16} className="text-campaign-primary" />
                  {drillDown.title}
                </h2>
                <p className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider mt-1">
                  {drillDown.subtitle}
                </p>
              </div>
              <button
                onClick={() => setDrillDown(null)}
                className="text-campaign-text-sec dark:text-slate-400 hover:text-campaign-text dark:hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto max-h-[65vh] p-5 space-y-2">
              {drillDown.contracts.length === 0 && (
                <p className="text-xs text-center text-campaign-text-sec dark:text-slate-500 py-6">
                  Sin contratos que mostrar
                </p>
              )}
              {drillDown.contracts.map((c, i) => {
                const score = c.anomaly_score ?? 0;
                const isCritical = score >= 8 || c.anomaly_severity === "critica";
                const isReview = score >= 3 || c.anomaly_severity === "media";
                return (
                  <button
                    key={`dd-${i}`}
                    onClick={() => { setDrillDown(null); setSelectedContract(c); }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors hover:shadow-md ${
                      isCritical
                        ? "border-red-500/30 bg-red-500/5 hover:bg-red-500/10"
                        : isReview
                          ? "border-yellow-500/30 bg-yellow-500/5 hover:bg-yellow-500/10"
                          : "border-gray-100 dark:border-[#1e3054] hover:bg-gray-50 dark:hover:bg-[#162036]"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${
                          isCritical ? "bg-red-500" : isReview ? "bg-yellow-500" : "bg-emerald-500"
                        }`} />
                        <p className="text-xs font-bold text-campaign-text dark:text-white truncate">
                          {c.nombre_entidad}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-campaign-text dark:text-white shrink-0 ml-2">
                        {formatCOP(safeNumber(c.valor_del_contrato))}
                      </span>
                    </div>
                    <p className="text-[10px] text-campaign-text-sec dark:text-slate-400 truncate">
                      {c.proveedor_adjudicado || c.documento_proveedor || "Proveedor no identificado"}
                    </p>
                    {c.anomaly_flags && c.anomaly_flags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {c.anomaly_flags.slice(0, 3).map(f => {
                          const cfg = FLAG_LABELS[f] || { color: "bg-gray-500/20 text-gray-400", label: f };
                          return (
                            <span key={f} className={`text-[8px] font-bold px-1 py-0.5 rounded ${cfg.color}`}>
                              {cfg.label}
                            </span>
                          );
                        })}
                        {c.anomaly_flags.length > 3 && (
                          <span className="text-[8px] text-campaign-text-sec dark:text-slate-500">+{c.anomaly_flags.length - 3}</span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Alert Detail Modal */}
      {selectedAlert && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setSelectedAlert(null)}
        >
          <div
            className="bg-white dark:bg-[#0f1729] rounded-2xl border border-gray-100 dark:border-[#1e3054] w-[95%] max-w-2xl max-h-[80vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-[#1e3054]">
              <div className="min-w-0">
                <h2 className="text-sm font-black text-campaign-text dark:text-white flex items-center gap-2">
                  <Siren size={16} className="text-red-500 shrink-0" />
                  <span className="truncate">{cleanTitle(selectedAlert.triggerMessage || "")}</span>
                </h2>
                <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-1">
                  {new Date(selectedAlert.timestamp || "").toLocaleString("es-CO")} · Sev. {selectedAlert.severity}
                </p>
              </div>
              <button
                onClick={() => setSelectedAlert(null)}
                className="text-campaign-text-sec dark:text-slate-400 hover:text-campaign-text dark:hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto max-h-[60vh] p-5 space-y-3">
              {selectedAlert.aiAnalysis && (
                <div>
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-1">
                    Análisis
                  </h3>
                  <p className="text-xs text-campaign-text dark:text-slate-300 whitespace-pre-wrap">
                    {selectedAlert.aiAnalysis}
                  </p>
                </div>
              )}
              {selectedAlert.entities && selectedAlert.entities.length > 0 && (
                <div>
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-1">
                    Entidades mencionadas
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {selectedAlert.entities.map((e, i) => (
                      <span key={`${e}-${i}`} className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 border border-violet-500/20">
                        {e}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {selectedAlert.keywords && selectedAlert.keywords.length > 0 && (
                <div>
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500 mb-1">
                    Keywords
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {selectedAlert.keywords.map((k, i) => (
                      <span key={`${k}-${i}`} className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-campaign-primary/10 text-campaign-primary border border-campaign-primary/20">
                        {k}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="pt-3 border-t border-gray-100 dark:border-[#1e3054]">
                <Link
                  href="/alertas"
                  className="text-xs font-bold text-campaign-primary hover:underline flex items-center gap-1"
                >
                  Abrir en Centro de Alertas <ChevronRight size={12} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
