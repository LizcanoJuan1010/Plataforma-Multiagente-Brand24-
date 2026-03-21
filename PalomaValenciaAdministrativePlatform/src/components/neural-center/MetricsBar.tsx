"use client";

import { Zap, Activity, Wrench, Bell, Shield } from "lucide-react";
import type { OrchestratorStats } from "@/types/neural-center";

interface MetricsBarProps {
  stats: OrchestratorStats;
  connected: boolean;
}

const metrics = [
  { key: "agent_calls", label: "Agentes", icon: Zap, color: "text-cyan-400" },
  { key: "active_count", label: "Activos", icon: Activity, color: "text-emerald-400" },
  { key: "tool_executions", label: "Tools", icon: Wrench, color: "text-yellow-400" },
  { key: "alerts_generated", label: "Alertas", icon: Bell, color: "text-red-400" },
  { key: "compliance_checks", label: "Compliance", icon: Shield, color: "text-purple-400" },
] as const;

export function MetricsBar({ stats, connected }: MetricsBarProps) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-5 py-3 backdrop-blur-xl">
      {/* Connection dot */}
      <div className="flex items-center gap-1.5 pr-3 border-r border-white/10">
        <span
          className={`h-2 w-2 rounded-full ${
            connected ? "bg-emerald-400 animate-pulse" : "bg-red-500"
          }`}
        />
        <span className="text-[10px] text-slate-400 uppercase tracking-wider">
          {connected ? "Live" : "Off"}
        </span>
      </div>

      {/* Metrics */}
      {metrics.map((m) => {
        const Icon = m.icon;
        const value = stats[m.key as keyof OrchestratorStats] as number;
        const isActive = m.key === "active_count" && value > 0;
        return (
          <div key={m.key} className="flex items-center gap-2 px-2">
            <Icon
              size={14}
              className={`${m.color} ${isActive ? "animate-pulse" : ""}`}
            />
            <span
              className={`font-mono text-sm tabular-nums transition-all duration-300 ${m.color}`}
            >
              {value}
            </span>
            <span className="text-[10px] text-slate-500 hidden sm:inline">
              {m.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
