"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import type { TelemetryEvent } from "@/types/neural-center";

const ROW_H = 22; // px per row
const BUFFER = 5; // extra rows above/below viewport

const TYPE_CONFIG: Record<
  string,
  { label: string; color: string }
> = {
  agent_start: { label: "AGENT", color: "text-cyan-400" },
  agent_end: { label: "AGENT", color: "text-cyan-600" },
  tool_start: { label: "TOOL", color: "text-yellow-400" },
  tool_end: { label: "TOOL", color: "text-yellow-600" },
  memory_write: { label: "MEMORY", color: "text-purple-400" },
  compliance_check: { label: "COMPLY", color: "text-green-400" },
  scheduler_task: { label: "SCHED", color: "text-blue-400" },
  alert_created: { label: "ALERT", color: "text-red-400" },
  activity_update: { label: "PROACTIVE", color: "text-orange-400" },
  legal_alert: { label: "LEGAL", color: "text-violet-400" },
};

// Agent IDs from proactive agents
const PROACTIVE_AGENTS = new Set([
  "monitor", "scheduler", "daily_brief", "compliance_audit", "profiler",
  "proactive_monitor",
]);

const FILTER_TABS = [
  { key: "all", label: "Todos" },
  { key: "proactive", label: "Proactivos" },
  { key: "chat", label: "Chat" },
  { key: "monitor", label: "Monitor" },
  { key: "scheduler", label: "Scheduler" },
] as const;

type FilterKey = (typeof FILTER_TABS)[number]["key"];

function isProactiveEvent(evt: TelemetryEvent): boolean {
  if (evt.type === "activity_update") return true;
  if (evt.type === "legal_alert") return true;
  if (evt.agent_id && PROACTIVE_AGENTS.has(evt.agent_id)) return true;
  if (evt.type === "scheduler_task") return true;
  return false;
}

function matchesFilter(evt: TelemetryEvent, filter: FilterKey): boolean {
  if (filter === "all") return true;
  if (filter === "proactive") return isProactiveEvent(evt);
  if (filter === "chat") return !isProactiveEvent(evt);
  if (filter === "monitor") {
    return evt.agent_id === "monitor" || evt.agent_id === "proactive_monitor" ||
      (evt.type === "activity_update" && evt.agent_id === "monitor");
  }
  if (filter === "scheduler") {
    return evt.type === "scheduler_task" || evt.agent_id === "scheduler" ||
      evt.agent_id === "daily_brief" || evt.agent_id === "compliance_audit";
  }
  return true;
}

function formatTime(ts: string): string {
  try {
    return new Date(ts).toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "--:--:--";
  }
}

function formatMessage(evt: TelemetryEvent): string {
  switch (evt.type) {
    case "agent_start":
      return `${evt.agent_name ?? evt.agent_id} iniciado`;
    case "agent_end":
      return `${evt.agent_name ?? evt.agent_id} completado`;
    case "tool_start":
      return `${evt.tool_name}(${evt.args_preview ?? "..."})`;
    case "tool_end":
      return `${evt.tool_name} -> ${evt.result_len ?? 0} chars`;
    case "compliance_check":
      return `${evt.violations ?? 0} violaciones (${evt.context ?? "general"})`;
    case "scheduler_task":
      return `Tarea: ${evt.task_name}`;
    case "alert_created":
      return "Nueva alerta creada";
    case "legal_alert":
      return `[${(evt.severity ?? "info").toUpperCase()}] ${evt.title ?? "Alerta juridica"}`;
    case "memory_write":
      return `Memoria guardada (${evt.agent_name ?? evt.agent_id})`;
    case "activity_update": {
      const name = evt.agent_name || evt.agent_id || "Sistema";
      const action = evt.action || "tarea";
      const duration = evt.duration_ms ? ` (${(evt.duration_ms / 1000).toFixed(1)}s)` : "";
      const tokens = evt.tokens_used ? ` [${evt.tokens_used} tok]` : "";
      if (evt.status === "running") {
        return `${name}: ${action} iniciado`;
      } else if (evt.status === "success") {
        return `${name}: ${action} completado${duration}${tokens}`;
      } else if (evt.status === "error") {
        return `${name}: ${action} ERROR${duration} — ${evt.error || "fallo desconocido"}`;
      }
      return `${name}: ${action} (${evt.status})`;
    }
    default:
      return evt.type;
  }
}

interface ActivityLogProps {
  events: TelemetryEvent[];
  connected: boolean;
  selectedEventId?: string;
  onSelectEvent?: (evt: TelemetryEvent) => void;
}

export function ActivityLog({ events, connected, selectedEventId, onSelectEvent }: ActivityLogProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [containerH, setContainerH] = useState(300);
  const [filter, setFilter] = useState<FilterKey>("all");

  const filteredEvents = events.filter((evt) => matchesFilter(evt, filter));

  // Measure container height
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerH(entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-scroll when new events arrive
  useEffect(() => {
    if (autoScroll && containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [filteredEvents.length, autoScroll]);

  const onScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    // If user scrolled away from top, disable auto-scroll
    setAutoScroll(el.scrollTop < 10);
  }, []);

  // Virtualization: events are newest-first, scrollTop=0 is the top (newest)
  const totalH = filteredEvents.length * ROW_H;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_H) - BUFFER);
  const visibleCount = Math.ceil(containerH / ROW_H) + BUFFER * 2;
  const endIdx = Math.min(filteredEvents.length, startIdx + visibleCount);

  return (
    <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
            Actividad del Sistema
          </span>
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connected ? "bg-emerald-400" : "bg-red-500"
            }`}
          />
        </div>
        <span className="text-[10px] text-slate-500 font-mono">
          {filteredEvents.length} eventos
        </span>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 px-4 py-1.5 border-b border-white/5">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
              filter === tab.key
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-slate-500 hover:text-slate-300 hover:bg-white/5"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Virtualized log body */}
      <div
        ref={containerRef}
        className="overflow-y-auto font-mono text-[11px] leading-tight"
        style={{ height: 260 }}
        onScroll={onScroll}
      >
        {filteredEvents.length === 0 ? (
          <div className="flex items-center justify-center h-full text-slate-600 text-xs">
            Esperando actividad de agentes...
          </div>
        ) : (
          <div style={{ height: totalH, position: "relative" }}>
            {filteredEvents.slice(startIdx, endIdx).map((evt, i) => {
              const idx = startIdx + i;
              const cfg = TYPE_CONFIG[evt.type] ?? {
                label: "???",
                color: "text-slate-400",
              };
              const isSelected = selectedEventId && (
                evt.activity_id === selectedEventId ||
                `${evt.ts}-${idx}` === selectedEventId
              );
              const isProactive = isProactiveEvent(evt);
              return (
                <div
                  key={`${evt.ts}-${idx}`}
                  className={`absolute w-full flex items-center gap-2 px-4 cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-cyan-500/15 border-l-2 border-cyan-400"
                      : "hover:bg-white/5 border-l-2 border-transparent"
                  }`}
                  style={{
                    top: idx * ROW_H,
                    height: ROW_H,
                  }}
                  onClick={() => onSelectEvent?.(evt)}
                >
                  <span className="text-slate-600 flex-shrink-0">
                    [{formatTime(evt.ts)}]
                  </span>
                  <span
                    className={`flex-shrink-0 w-[70px] text-right ${cfg.color}`}
                  >
                    [{cfg.label}]
                  </span>
                  {isProactive && evt.type !== "activity_update" && (
                    <span className="flex-shrink-0 text-[8px] px-1 rounded bg-orange-500/20 text-orange-300">
                      P
                    </span>
                  )}
                  {evt.type === "activity_update" && evt.status === "error" && (
                    <span className="flex-shrink-0 text-[8px] px-1 rounded bg-red-500/20 text-red-300">
                      ERR
                    </span>
                  )}
                  <span className="text-slate-300 truncate">
                    {formatMessage(evt)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
