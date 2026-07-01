"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import {
  Loader2, Bell, AlertTriangle, Zap, ChevronLeft,
  Bot, Activity, Cpu, TrendingUp, CheckCircle,
} from "lucide-react";
import { useOrchestratorStream } from "@/hooks/useOrchestratorStream";
import { ActivityLog } from "@/components/neural-center/ActivityLog";
import { ActivityDetail } from "@/components/neural-center/ActivityDetail";
import { SchedulerStatus } from "@/components/neural-center/SchedulerStatus";
import { MonitorPipeline } from "@/components/neural-center/MonitorPipeline";
import { AgentRoster } from "@/components/neural-center/AgentRoster";
import type { TelemetryEvent, DivisionHealth, HealthResponse } from "@/types/neural-center";
import { apiUrl } from "@/lib/apiBase";

/* ── helpers ── */

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "-";
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "ahora";
    if (mins < 60) return `hace ${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `hace ${hours}h`;
    return `hace ${Math.floor(hours / 24)}d`;
  } catch {
    return "-";
  }
}

function fmtTokens(n: number): string {
  if (n === 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

/* ── hooks ── */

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

function useHealthData() {
  const [data, setData] = useState<HealthResponse | null>(null);
  useEffect(() => {
    fetch(apiUrl("/api/agents/health"))
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => {});
  }, []);
  return data;
}

/* ── Platform stats bar ── */

interface StatPillProps {
  icon: React.ElementType;
  label: string;
  value: string | number;
  color: string;
}

function StatPill({ icon: Icon, label, value, color }: StatPillProps) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/8">
      <Icon size={13} className={color} />
      <span className={`font-mono text-sm font-bold tabular-nums ${color}`}>{value}</span>
      <span className="text-[10px] text-slate-500 hidden sm:inline">{label}</span>
    </div>
  );
}

/* ── Section header ── */

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 mb-3">
      <div className="h-px flex-1 bg-white/8" />
      <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">{title}</span>
      <div className="h-px flex-1 bg-white/8" />
    </div>
  );
}

/* ── Status filter constants ── */

const STATUS_FILTERS = [
  { key: "all", label: "Todos" },
  { key: "success", label: "Exito" },
  { key: "error", label: "Error" },
  { key: "running", label: "Ejecutando" },
] as const;

/* ═══════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════ */

export function NeuralCenterContent() {
  const { events, stats, connected } = useOrchestratorStream();
  const [selectedEvent, setSelectedEvent] = useState<TelemetryEvent | null>(null);
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const healthData = useHealthData();
  const { alerts, loading: alertsLoading } = useRecentAlerts();
  const { items, loading: itemsLoading } = useMonitorItems();

  const divisionList = useMemo((): { id: string; name: string; color: string }[] => {
    const divisions = healthData?.divisions as DivisionHealth[] | undefined;
    if (divisions && divisions.length > 0) {
      return divisions.map((d) => ({ id: d.id, name: d.name, color: d.color }));
    }
    return [];
  }, [healthData]);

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

  const summary = healthData?.summary;

  return (
    /* Root: h-full + overflow-y-auto so it scrolls inside the layout's <main> */
    <div className="h-full overflow-y-auto bg-[#080E1A] text-white">
      {/* Subtle gradient accents — no Three.js */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div
          className="absolute -top-40 -left-32 h-96 w-96 rounded-full blur-3xl opacity-10"
          style={{ background: "radial-gradient(circle, #22d3ee, transparent)" }}
        />
        <div
          className="absolute top-1/2 -right-32 h-80 w-80 rounded-full blur-3xl opacity-8"
          style={{ background: "radial-gradient(circle, #7c3aed, transparent)" }}
        />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl space-y-6 p-5 pb-10">

        {/* ── Header ── */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/paloma-os"
              className="flex items-center gap-1 text-slate-500 hover:text-cyan-400 transition-colors text-xs font-mono"
            >
              <ChevronLeft size={14} />
              PipeOs
            </Link>
            <span className="text-slate-700 font-mono text-xs">/</span>
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${connected ? "bg-cyan-400 animate-pulse" : "bg-red-500"}`} />
              <h1 className="text-base font-black tracking-tight text-white">Centro Neural</h1>
            </div>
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

        {/* ── Platform stats bar ── */}
        <div className="flex flex-wrap gap-2">
          <StatPill
            icon={Bot}
            label="agentes"
            value={summary?.total_agents ?? stats.agent_calls > 0 ? (summary?.total_agents ?? "—") : "—"}
            color="text-cyan-400"
          />
          <StatPill
            icon={Activity}
            label="activos ahora"
            value={stats.active_count > 0 ? stats.active_count : (summary?.active_agents ?? 0)}
            color="text-emerald-400"
          />
          <StatPill
            icon={Zap}
            label="llamadas 24h"
            value={summary?.total_activities ?? stats.agent_calls}
            color="text-yellow-400"
          />
          <StatPill
            icon={Cpu}
            label="tokens 24h"
            value={fmtTokens(summary?.total_tokens ?? stats.tokens_used)}
            color="text-purple-400"
          />
          <StatPill
            icon={CheckCircle}
            label="éxito 24h"
            value={summary?.success_rate != null ? `${summary.success_rate.toFixed(0)}%` : "—"}
            color="text-emerald-400"
          />
          <StatPill
            icon={TrendingUp}
            label="herramientas"
            value={stats.tool_executions}
            color="text-orange-400"
          />
        </div>

        {/* ── SECTION 1: AGENTES ── */}
        <section>
          <SectionHeader title="Agentes" />
          <AgentRoster />
        </section>

        {/* ── SECTION 2: MONITOR ── */}
        <section>
          <SectionHeader title="Monitor Proactivo" />
          <div className="space-y-4">
            <MonitorPipeline />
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
                <div className="px-4 py-3 max-h-72 overflow-y-auto">
                  {alertsLoading ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                    </div>
                  ) : alerts.length === 0 ? (
                    <p className="text-slate-600 text-xs font-mono text-center py-4">Sin alertas</p>
                  ) : (
                    <div className="space-y-2">
                      {alerts.map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-center gap-3 px-3 py-2 rounded-lg bg-white/5 border border-white/5"
                        >
                          <AlertTriangle
                            className={`w-3.5 h-3.5 flex-shrink-0 ${
                              alert.severity === "high" || alert.severity === "critical"
                                ? "text-red-400"
                                : alert.severity === "medium"
                                ? "text-yellow-400"
                                : "text-slate-400"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-slate-300 truncate">{alert.title}</p>
                            <p className="text-[9px] text-slate-600 font-mono">
                              {alert.source && <span>{alert.source} &middot; </span>}
                              {formatRelativeTime(alert.created_at)}
                            </p>
                          </div>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                              alert.severity === "high" || alert.severity === "critical"
                                ? "bg-red-500/20 text-red-400"
                                : alert.severity === "medium"
                                ? "bg-yellow-500/20 text-yellow-400"
                                : "bg-slate-500/20 text-slate-400"
                            }`}
                          >
                            {alert.severity}
                          </span>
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
                <div className="px-4 py-3 max-h-72 overflow-y-auto">
                  {itemsLoading ? (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                    </div>
                  ) : items.length === 0 ? (
                    <p className="text-slate-600 text-xs font-mono text-center py-4">Sin items recientes</p>
                  ) : (
                    <div className="space-y-1.5">
                      {items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-white/5 transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-slate-300 truncate">{item.title}</p>
                            <p className="text-[9px] text-slate-600 font-mono">
                              {item.source} &middot; {formatRelativeTime(item.collected_at)}
                            </p>
                          </div>
                          {item.relevance_score != null && (
                            <span
                              className={`text-[9px] px-1.5 py-0.5 rounded font-mono tabular-nums ${
                                item.relevance_score >= 0.7
                                  ? "bg-emerald-500/20 text-emerald-400"
                                  : item.relevance_score >= 0.4
                                  ? "bg-yellow-500/20 text-yellow-400"
                                  : "bg-slate-500/20 text-slate-500"
                              }`}
                            >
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

        {/* ── SECTION 3: SCHEDULER ── */}
        <section>
          <SectionHeader title="Scheduler" />
          <SchedulerStatus />
        </section>

        {/* ── SECTION 4: LOG EN VIVO ── */}
        <section>
          <SectionHeader title="Log en Vivo" />
          <div className="space-y-4">
            {/* Division + status filter bar */}
            <div className="rounded-xl border border-white/10 bg-black/40 backdrop-blur-md px-4 py-3 space-y-2">
              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="text-[9px] text-slate-600 uppercase tracking-wider mr-2 flex-shrink-0">
                  Division:
                </span>
                <button
                  onClick={() => setDivisionFilter("all")}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-colors ${
                    divisionFilter === "all"
                      ? "bg-cyan-500/20 text-cyan-300"
                      : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
                  }`}
                >
                  Todas
                </button>
                {divisionList.map((div) => (
                  <button
                    key={div.id}
                    onClick={() => setDivisionFilter(div.id)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-colors ${
                      divisionFilter === div.id
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
                    }`}
                    style={
                      divisionFilter === div.id
                        ? { backgroundColor: `${div.color}20`, color: div.color }
                        : undefined
                    }
                  >
                    {div.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[9px] text-slate-600 uppercase tracking-wider mr-2 flex-shrink-0">
                  Estado:
                </span>
                {STATUS_FILTERS.map((sf) => (
                  <button
                    key={sf.key}
                    onClick={() => setStatusFilter(sf.key)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono whitespace-nowrap transition-colors ${
                      statusFilter === sf.key
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    {sf.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Log + detail */}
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
