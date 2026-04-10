"use client";

import { useMemo, useState, useEffect } from "react";
import { Loader2, Bell, AlertTriangle, Zap } from "lucide-react";
import { VantaBackground } from "@/components/vanta/VantaBackground";
import { useOrchestratorStream } from "@/hooks/useOrchestratorStream";
import { ActivityLog } from "@/components/neural-center/ActivityLog";
import { ActivityDetail } from "@/components/neural-center/ActivityDetail";
import { SchedulerStatus } from "@/components/neural-center/SchedulerStatus";
import { MonitorPipeline } from "@/components/neural-center/MonitorPipeline";
import type { TelemetryEvent, DivisionHealth } from "@/types/neural-center";
import { apiUrl } from "@/lib/apiBase";

/* ───────── constants ───────── */

const NEURAL_VANTA_OPTIONS = {
  points: 12,
  maxDistance: 25,
  spacing: 18,
  color: 0x22d3ee,
  backgroundColor: 0x060b16,
};

const FALLBACK_DIVISIONS = [
  { id: "producto_estrategia", name: "Producto y Estrategia", color: "#3B82F6" },
  { id: "contexto_relaciones", name: "Contexto y RRPP", color: "#10B981" },
  { id: "paid_media", name: "Paid Media", color: "#F59E0B" },
  { id: "soporte_war_room", name: "Soporte y War Room", color: "#8B5CF6" },
  { id: "crisis_testing", name: "Crisis y Testing", color: "#EF4444" },
  { id: "juridico_legal", name: "Juridico y Legal", color: "#7C3AED" },
];

const STATUS_FILTERS = [
  { key: "all", label: "Todos" },
  { key: "success", label: "Exito" },
  { key: "error", label: "Error" },
  { key: "running", label: "Ejecutando" },
] as const;

/* ───────── helpers ───────── */

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "-";
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "ahora";
    if (mins < 60) return `hace ${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `hace ${hours}h`;
    const days = Math.floor(hours / 24);
    return `hace ${days}d`;
  } catch {
    return "-";
  }
}

/* ───────── hooks ───────── */

interface MonitorAlert {
  id: string;
  title: string;
  severity: string;
  created_at: string;
  source?: string;
}

interface MonitorItem {
  id: string;
  title: string;
  source: string;
  collected_at: string;
  relevance_score?: number;
}

function useRecentAlerts() {
  const [alerts, setAlerts] = useState<MonitorAlert[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch(apiUrl("/api/monitor/alerts/recent"))
      .then((r) => r.json())
      .then((d) => { setAlerts(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);
  return { alerts, loading };
}

function useMonitorItems() {
  const [items, setItems] = useState<MonitorItem[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch(apiUrl("/api/monitor/items?limit=20"))
      .then((r) => r.json())
      .then((d) => { setItems(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);
  return { items, loading };
}

function useHealthDivisions() {
  const [divisions, setDivisions] = useState<DivisionHealth[] | null>(null);
  useEffect(() => {
    fetch(apiUrl("/api/agents/health"))
      .then((r) => r.json())
      .then((d) => setDivisions(d?.divisions ?? null))
      .catch(() => {});
  }, []);
  return divisions;
}

/* ═══════════════════════════════════════════════
   MAIN COMPONENT — Single view: Monitor → Scheduler → Logs
   ═══════════════════════════════════════════════ */

export function NeuralCenterContent() {
  const { events, stats, connected } = useOrchestratorStream();
  const [selectedEvent, setSelectedEvent] = useState<TelemetryEvent | null>(null);
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const healthDivisions = useHealthDivisions();
  const { alerts, loading: alertsLoading } = useRecentAlerts();
  const { items, loading: itemsLoading } = useMonitorItems();

  const divisionList = useMemo(() => {
    if (healthDivisions && healthDivisions.length > 0) {
      return healthDivisions.map((d) => ({ id: d.id, name: d.name, color: d.color }));
    }
    return FALLBACK_DIVISIONS;
  }, [healthDivisions]);

  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      if (divisionFilter !== "all" && evt.division !== divisionFilter) return false;
      if (statusFilter !== "all") {
        if (statusFilter === "success" && evt.status !== "success") return false;
        if (statusFilter === "error" && evt.status !== "error") return false;
        if (statusFilter === "running" && evt.status !== "running") return false;
      }
      return true;
    });
  }, [events, divisionFilter, statusFilter]);

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060B16]">
      <VantaBackground className="absolute inset-0 z-0" vantaOptions={NEURAL_VANTA_OPTIONS} />
      <div className="absolute inset-0 z-[1] bg-[#060B16]/55" />

      <div className="relative z-10 mx-auto max-w-7xl space-y-6 p-5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-3 text-xl font-black tracking-tight text-white">
              <span className={`h-3 w-3 rounded-full ${connected ? "bg-cyan-400 animate-pulse" : "bg-red-500"}`} />
              Centro Neural
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Orquestacion de agentes en tiempo real
            </p>
          </div>
          <div className="text-[10px] font-mono text-slate-600">
            {stats.active_count > 0 ? (
              <span className="text-emerald-400">
                {stats.active_count} agente{stats.active_count > 1 ? "s" : ""} activo{stats.active_count > 1 ? "s" : ""}
              </span>
            ) : (
              "Sistema en espera"
            )}
          </div>
        </header>

        {/* ─── SECTION 1: MONITOR ─── */}
        <section>
          <SectionHeader title="Monitor Proactivo" />
          <div className="space-y-4">
            <MonitorPipeline />

            {/* Alerts + Items side by side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Alerts */}
              <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5 text-red-400" />
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">Alertas</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">{alerts.length}</span>
                </div>
                <div className="px-4 py-3 max-h-[300px] overflow-y-auto">
                  {alertsLoading ? (
                    <div className="flex items-center justify-center py-4"><Loader2 className="w-4 h-4 text-cyan-400 animate-spin" /></div>
                  ) : alerts.length === 0 ? (
                    <p className="text-slate-600 text-xs font-mono text-center py-4">Sin alertas</p>
                  ) : (
                    <div className="space-y-2">
                      {alerts.map((alert) => (
                        <div key={alert.id} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-white/5 border border-white/5">
                          <AlertTriangle className={`w-3.5 h-3.5 flex-shrink-0 ${alert.severity === "high" || alert.severity === "critical" ? "text-red-400" : alert.severity === "medium" ? "text-yellow-400" : "text-slate-400"}`} />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-slate-300 truncate">{alert.title}</p>
                            <p className="text-[9px] text-slate-600 font-mono">{alert.source && <span>{alert.source} &middot; </span>}{formatRelativeTime(alert.created_at)}</p>
                          </div>
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${alert.severity === "high" || alert.severity === "critical" ? "bg-red-500/20 text-red-400" : alert.severity === "medium" ? "bg-yellow-500/20 text-yellow-400" : "bg-slate-500/20 text-slate-400"}`}>{alert.severity}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Items */}
              <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">Items recientes</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono">{items.length}</span>
                </div>
                <div className="px-4 py-3 max-h-[300px] overflow-y-auto">
                  {itemsLoading ? (
                    <div className="flex items-center justify-center py-4"><Loader2 className="w-4 h-4 text-cyan-400 animate-spin" /></div>
                  ) : items.length === 0 ? (
                    <p className="text-slate-600 text-xs font-mono text-center py-4">Sin items recientes</p>
                  ) : (
                    <div className="space-y-1.5">
                      {items.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-white/5 transition-colors">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-slate-300 truncate">{item.title}</p>
                            <p className="text-[9px] text-slate-600 font-mono">{item.source} &middot; {formatRelativeTime(item.collected_at)}</p>
                          </div>
                          {item.relevance_score != null && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono tabular-nums ${item.relevance_score >= 0.7 ? "bg-emerald-500/20 text-emerald-400" : item.relevance_score >= 0.4 ? "bg-yellow-500/20 text-yellow-400" : "bg-slate-500/20 text-slate-500"}`}>
                              {(item.relevance_score * 100).toFixed(0)}%
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ─── SECTION 2: SCHEDULER ─── */}
        <section>
          <SectionHeader title="Scheduler" />
          <SchedulerStatus />
        </section>

        {/* ─── SECTION 3: LOGS ─── */}
        <section>
          <SectionHeader title="Activity Logs" />
          <div className="space-y-4">
            {/* Filter bar */}
            <div className="rounded-xl border border-white/10 bg-black/40 backdrop-blur-md px-4 py-3 space-y-2">
              <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
                <span className="text-[9px] text-slate-600 uppercase tracking-wider mr-2 flex-shrink-0">Division:</span>
                <button
                  onClick={() => setDivisionFilter("all")}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-colors ${divisionFilter === "all" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500 hover:text-slate-300 hover:bg-white/5"}`}
                >
                  Todas
                </button>
                {divisionList.map((div) => (
                  <button
                    key={div.id}
                    onClick={() => setDivisionFilter(div.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-colors ${divisionFilter === div.id ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500 hover:text-slate-300 hover:bg-white/5"}`}
                    style={divisionFilter === div.id ? { backgroundColor: `${div.color}20`, color: div.color } : undefined}
                  >
                    {div.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[9px] text-slate-600 uppercase tracking-wider mr-2 flex-shrink-0">Estado:</span>
                {STATUS_FILTERS.map((sf) => (
                  <button
                    key={sf.key}
                    onClick={() => setStatusFilter(sf.key)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-colors ${statusFilter === sf.key ? "bg-cyan-500/20 text-cyan-300" : "text-slate-500 hover:text-slate-300 hover:bg-white/5"}`}
                  >
                    {sf.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Log + Detail */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
              <div className="lg:col-span-3">
                <ActivityLog
                  events={filteredEvents}
                  connected={connected}
                  selectedEventId={selectedEvent?.activity_id ?? undefined}
                  onSelectEvent={(evt) => setSelectedEvent(evt)}
                />
              </div>
              <div className="lg:col-span-2">
                <ActivityDetail event={selectedEvent} onClose={() => setSelectedEvent(null)} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ─── Section header ─── */

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <div className="h-px flex-1 bg-white/10" />
      <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">{title}</span>
      <div className="h-px flex-1 bg-white/10" />
    </div>
  );
}
