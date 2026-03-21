"use client";

import { useMemo, useState, useEffect } from "react";
import { Zap, CheckCircle, Cpu } from "lucide-react";
import { VantaBackground } from "@/components/vanta/VantaBackground";
import { useOrchestratorStream } from "@/hooks/useOrchestratorStream";
import { MetricsBar } from "@/components/neural-center/MetricsBar";
import { DivisionCards } from "@/components/neural-center/DivisionCards";
import { ActivityLog } from "@/components/neural-center/ActivityLog";
import { ActivityDetail } from "@/components/neural-center/ActivityDetail";
import { SchedulerStatus } from "@/components/neural-center/SchedulerStatus";
import { MonitorPipeline } from "@/components/neural-center/MonitorPipeline";
import type { TelemetryEvent, NeuralDivision, ActivityStats } from "@/types/neural-center";

const NEURAL_VANTA_OPTIONS = {
  points: 12,
  maxDistance: 25,
  spacing: 18,
  color: 0x22d3ee, // cyan-400
  backgroundColor: 0x060b16,
};

/* Fallback divisions — shown when backend is not connected */
const FALLBACK_DIVISIONS: NeuralDivision[] = [
  {
    id: "producto_estrategia",
    name: "Producto y Estrategia",
    color: "#3B82F6",
    agent_count: 3,
    agents: [
      { id: "trend_researcher", name: "Investigador de Tendencias", emoji: "\ud83d\udcca", color: "#3B82F6" },
      { id: "feedback_synthesizer", name: "Sintetizador de Retroalimentacion", emoji: "\ud83d\udcdd", color: "#2563EB" },
      { id: "behavioral_nudge_engine", name: "Motor de Impulso Conductual", emoji: "\ud83e\udde0", color: "#1D4ED8" },
    ],
  },
  {
    id: "contexto_relaciones",
    name: "Contexto y Relaciones Publicas",
    color: "#10B981",
    agent_count: 3,
    agents: [
      { id: "political_profiler", name: "Perfilador Politico (OSINT)", emoji: "\ud83d\udd0d", color: "#8B5CF6" },
      { id: "cultural_intelligence_strategist", name: "Estratega de Inteligencia Cultural", emoji: "\ud83c\udf0e", color: "#10B981" },
      { id: "report_distribution_agent", name: "Agente de Distribucion de Informes", emoji: "\ud83d\udce8", color: "#059669" },
    ],
  },
  {
    id: "paid_media",
    name: "Paid Media",
    color: "#F59E0B",
    agent_count: 2,
    agents: [
      { id: "ad_creative_strategist", name: "Estratega Creativo de Pauta", emoji: "\ud83c\udfa8", color: "#F59E0B" },
      { id: "search_query_analyst", name: "Analista de Consultas de Busqueda", emoji: "\ud83d\udd0d", color: "#D97706" },
    ],
  },
  {
    id: "soporte_war_room",
    name: "Soporte y War Room",
    color: "#8B5CF6",
    agent_count: 3,
    agents: [
      { id: "platform_guide", name: "Asistente de Ayuda", emoji: "\u2753", color: "#06B6D4" },
      { id: "executive_summary_generator", name: "Generador de Resumen Ejecutivo", emoji: "\ud83d\udccb", color: "#8B5CF6" },
      { id: "legal_compliance_checker", name: "Verificador de Cumplimiento Legal", emoji: "\u2696\ufe0f", color: "#7C3AED" },
    ],
  },
  {
    id: "crisis_testing",
    name: "Manejo de Crisis y Testing",
    color: "#EF4444",
    agent_count: 2,
    agents: [
      { id: "incident_response_commander", name: "Comandante de Respuesta a Incidentes", emoji: "\ud83d\udea8", color: "#EF4444" },
      { id: "reality_checker", name: "Verificador de Realidad", emoji: "\ud83e\uddd0", color: "#DC2626" },
    ],
  },
];

export function NeuralCenterContent() {
  const { events, stats, divisions, connected, activeAgents } =
    useOrchestratorStream();

  const [selectedEvent, setSelectedEvent] = useState<TelemetryEvent | null>(null);
  const [activityStats, setActivityStats] = useState<ActivityStats | null>(null);

  // Use live divisions from backend when available, fallback otherwise
  const displayDivisions = useMemo(
    () => (divisions.length > 0 ? divisions : FALLBACK_DIVISIONS),
    [divisions]
  );

  // Fetch activity stats periodically
  useEffect(() => {
    const fetchStats = () => {
      fetch("/api/activity/stats?hours=24")
        .then((r) => r.json())
        .then((data) => setActivityStats(data))
        .catch(() => {});
    };
    fetchStats();
    const interval = setInterval(fetchStats, 60000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#060B16]">
      {/* Vanta.js NET background */}
      <VantaBackground
        className="absolute inset-0 z-0"
        vantaOptions={NEURAL_VANTA_OPTIONS}
      />

      {/* Dark overlay for readability */}
      <div className="absolute inset-0 z-[1] bg-[#060B16]/55" />

      {/* Content */}
      <div className="relative z-10 mx-auto max-w-7xl space-y-5 p-5">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-3 text-xl font-black tracking-tight text-white">
              <span
                className={`h-3 w-3 rounded-full ${
                  connected ? "bg-cyan-400 animate-pulse" : "bg-red-500"
                }`}
              />
              Centro Neural
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Orquestacion de agentes en tiempo real
            </p>
          </div>
          <div className="text-[10px] font-mono text-slate-600">
            {stats.active_count > 0 ? (
              <span className="text-emerald-400">
                {stats.active_count} agente{stats.active_count > 1 ? "s" : ""}{" "}
                activo{stats.active_count > 1 ? "s" : ""}
              </span>
            ) : (
              "Sistema en espera"
            )}
          </div>
        </header>

        {/* Metrics Bar */}
        <MetricsBar stats={stats} connected={connected} />

        {/* Proactive Agent Stats Cards */}
        {activityStats && activityStats.total_activities > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard
              icon={<Zap className="w-3.5 h-3.5 text-orange-400" />}
              label="Actividades 24h"
              value={activityStats.total_activities}
              color="text-orange-400"
            />
            <StatCard
              icon={<CheckCircle className="w-3.5 h-3.5 text-emerald-400" />}
              label="Tasa de exito"
              value={`${activityStats.success_rate}%`}
              color="text-emerald-400"
            />
            <StatCard
              icon={<Cpu className="w-3.5 h-3.5 text-yellow-400" />}
              label="Tokens proactivos"
              value={activityStats.total_tokens}
              color="text-yellow-400"
            />
            <StatCard
              icon={<Zap className="w-3.5 h-3.5 text-cyan-400" />}
              label="Duracion promedio"
              value={activityStats.avg_duration_ms > 0 ? `${(activityStats.avg_duration_ms / 1000).toFixed(1)}s` : "-"}
              color="text-cyan-400"
            />
          </div>
        )}

        {/* Division Cards */}
        <DivisionCards
          divisions={displayDivisions}
          activeAgents={activeAgents}
          events={events}
        />

        {/* Activity Log + Detail panel */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3">
            <ActivityLog
              events={events}
              connected={connected}
              selectedEventId={selectedEvent?.activity_id ?? undefined}
              onSelectEvent={(evt) => setSelectedEvent(evt)}
            />
          </div>
          <div className="lg:col-span-2">
            <ActivityDetail
              event={selectedEvent}
              onClose={() => setSelectedEvent(null)}
            />
          </div>
        </div>

        {/* Scheduler + Monitor Pipeline */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SchedulerStatus />
          <MonitorPipeline />
        </div>
      </div>
    </div>
  );
}

/* Small stat card */
function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/40 backdrop-blur-md px-3 py-2">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-[9px] font-mono text-slate-500 uppercase">
          {label}
        </span>
      </div>
      <div className={`text-lg font-bold tabular-nums mt-0.5 ${color}`}>
        {typeof value === "number" ? value.toLocaleString() : value}
      </div>
    </div>
  );
}
