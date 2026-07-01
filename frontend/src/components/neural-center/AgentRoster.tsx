"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Search, ChevronDown, ChevronUp, Loader2,
  Activity, CheckCircle, XCircle, Clock,
} from "lucide-react";
import type { AgentHealth, Activity as ActivityType } from "@/types/neural-center";
import { apiUrl } from "@/lib/apiBase";

/* ── helpers ── */

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "nunca";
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

function formatDuration(ms: number | null | undefined): string {
  if (!ms) return "-";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtTokens(n: number): string {
  if (n === 0) return "-";
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

/* ── Agent logs inline drawer ── */

function AgentLogsDrawer({
  agentId,
  agentName,
  onClose,
}: {
  agentId: string;
  agentName: string;
  onClose: () => void;
}) {
  const [logs, setLogs] = useState<ActivityType[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(apiUrl(`/api/activity?agent_id=${encodeURIComponent(agentId)}&limit=10&hours=168`))
      .then((r) => r.json())
      .then((d) => { setLogs(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, [agentId]);

  return (
    <div className="mt-2 rounded-xl border border-white/10 bg-black/30 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10">
        <span className="text-[9px] font-mono text-slate-400 uppercase tracking-wider">
          Logs — {agentName}
        </span>
        <button
          onClick={onClose}
          className="text-slate-600 hover:text-white text-[10px] font-mono transition-colors"
        >
          cerrar
        </button>
      </div>
      <div className="max-h-44 overflow-y-auto">
        {loading ? (
          <div className="flex justify-center py-3">
            <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />
          </div>
        ) : logs.length === 0 ? (
          <p className="text-slate-600 text-[10px] font-mono text-center py-3">
            Sin actividad registrada (últimos 7 días)
          </p>
        ) : (
          <div className="divide-y divide-white/5">
            {logs.map((log) => (
              <div key={log.id} className="px-3 py-1.5 flex items-center gap-2">
                {log.status === "success" ? (
                  <CheckCircle className="w-2.5 h-2.5 text-emerald-400 flex-shrink-0" />
                ) : log.status === "error" ? (
                  <XCircle className="w-2.5 h-2.5 text-red-400 flex-shrink-0" />
                ) : (
                  <Loader2 className="w-2.5 h-2.5 text-blue-400 flex-shrink-0 animate-spin" />
                )}
                <span className="text-[10px] text-slate-300 truncate flex-1">{log.action}</span>
                <span className="text-[9px] text-slate-600 font-mono flex-shrink-0">
                  {formatRelativeTime(log.started_at)}
                </span>
                {log.duration_ms ? (
                  <span className="text-[9px] text-slate-700 font-mono flex-shrink-0">
                    {formatDuration(log.duration_ms)}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Single agent card ── */

function AgentCard({ agent }: { agent: AgentHealth }) {
  const [expanded, setExpanded] = useState(false);

  const statusDot = agent.is_active
    ? "bg-emerald-400 animate-pulse"
    : agent.last_activity_at
    ? "bg-slate-500"
    : "bg-slate-700";

  const successRate =
    agent.last_24h.total > 0 ? agent.last_24h.success_rate : null;

  return (
    <div
      className={`rounded-xl border transition-colors cursor-pointer ${
        agent.is_active
          ? "border-emerald-500/30 bg-emerald-500/[0.04] hover:bg-emerald-500/[0.07]"
          : "border-white/8 bg-white/[0.025] hover:bg-white/[0.05]"
      }`}
      onClick={() => setExpanded((v) => !v)}
    >
      <div className="p-3">
        {/* Top row */}
        <div className="flex items-start gap-2 mb-2">
          <div className="relative flex-shrink-0 mt-0.5">
            <span className="text-lg leading-none">{agent.emoji}</span>
            <span className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ${statusDot}`} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-white truncate leading-tight">
              {agent.name}
            </p>
            <p className="text-[9px] text-slate-500 font-mono truncate mt-0.5">
              {agent.division_name}
            </p>
          </div>
          {expanded ? (
            <ChevronUp className="w-3 h-3 text-slate-600 flex-shrink-0 mt-0.5" />
          ) : (
            <ChevronDown className="w-3 h-3 text-slate-600 flex-shrink-0 mt-0.5" />
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-1 text-[9px] font-mono">
          <div className="bg-white/5 rounded px-1 py-1 text-center">
            <div className="text-cyan-400 font-bold tabular-nums">{agent.last_24h.total}</div>
            <div className="text-slate-700">24h</div>
          </div>
          <div className="bg-white/5 rounded px-1 py-1 text-center">
            <div
              className={`font-bold tabular-nums ${
                successRate === null
                  ? "text-slate-600"
                  : successRate >= 90
                  ? "text-emerald-400"
                  : successRate >= 70
                  ? "text-yellow-400"
                  : "text-red-400"
              }`}
            >
              {successRate !== null ? `${successRate.toFixed(0)}%` : "—"}
            </div>
            <div className="text-slate-700">éxito</div>
          </div>
          <div className="bg-white/5 rounded px-1 py-1 text-center">
            <div className="text-yellow-400 font-bold tabular-nums">
              {fmtTokens(agent.last_24h.tokens)}
            </div>
            <div className="text-slate-700">tok</div>
          </div>
        </div>

        {/* Last activity */}
        <div className="mt-1.5 flex items-center gap-1 text-[9px] font-mono text-slate-600">
          <Clock className="w-2 h-2" />
          <span>{formatRelativeTime(agent.last_activity_at)}</span>
          {agent.last_status && (
            <span
              className={`ml-auto ${
                agent.last_status === "success"
                  ? "text-emerald-500"
                  : agent.last_status === "error"
                  ? "text-red-500"
                  : "text-slate-500"
              }`}
            >
              {agent.last_status}
            </span>
          )}
        </div>
      </div>

      {/* Inline logs drawer */}
      {expanded && (
        <div
          className="px-3 pb-3"
          onClick={(e) => e.stopPropagation()}
        >
          <AgentLogsDrawer
            agentId={agent.id}
            agentName={agent.name}
            onClose={() => setExpanded(false)}
          />
        </div>
      )}
    </div>
  );
}

/* ── Filters ── */

type StatusFilter = "all" | "active" | "used" | "idle";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "active", label: "Activo ahora" },
  { key: "used", label: "Usados 24h" },
  { key: "idle", label: "Sin uso" },
];

/* ── Main roster ── */

export function AgentRoster() {
  const [agents, setAgents] = useState<AgentHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [divFilter, setDivFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    fetch(apiUrl("/api/agents/health"))
      .then((r) => r.json())
      .then((d) => { setAgents(d.agents ?? []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const divisions = useMemo(() => {
    const divMap = new Map<string, string>();
    agents.forEach((a) => divMap.set(a.division, a.division_name));
    return Array.from(divMap.entries()).map(([id, name]) => ({ id, name }));
  }, [agents]);

  const filtered = useMemo(() => {
    return agents.filter((a) => {
      const q = search.toLowerCase();
      if (q && !a.name.toLowerCase().includes(q) && !a.id.toLowerCase().includes(q)) return false;
      if (divFilter !== "all" && a.division !== divFilter) return false;
      if (statusFilter === "active" && !a.is_active) return false;
      if (statusFilter === "used" && a.last_24h.total === 0) return false;
      if (statusFilter === "idle" && (a.is_active || a.last_24h.total > 0)) return false;
      return true;
    });
  }, [agents, search, divFilter, statusFilter]);

  const activeCount = agents.filter((a) => a.is_active).length;
  const usedTodayCount = agents.filter((a) => a.last_24h.total > 0).length;

  return (
    <div className="rounded-2xl border border-white/10 bg-black/30 backdrop-blur-md overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
            Agentes
          </span>
          <span className="text-[10px] font-mono text-slate-600">
            ({filtered.length}/{agents.length})
          </span>
        </div>
        <div className="flex items-center gap-3 text-[9px] font-mono">
          <span className="text-emerald-400">{activeCount} activos</span>
          <span className="text-slate-600">·</span>
          <span className="text-cyan-400">{usedTodayCount} usados hoy</span>
        </div>
      </div>

      {/* Filter bar */}
      <div className="px-4 py-2.5 border-b border-white/5 space-y-2">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-600" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar agente..."
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-7 pr-3 py-1.5 text-[11px] font-mono text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500/40 transition-colors"
          />
        </div>
        {/* Chip filters */}
        <div className="flex gap-1 flex-wrap items-center">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={`px-2 py-0.5 rounded text-[9px] font-mono transition-colors ${
                statusFilter === f.key
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-600 hover:text-slate-400 hover:bg-white/5"
              }`}
            >
              {f.label}
            </button>
          ))}
          <div className="w-px h-3 bg-white/10 mx-0.5" />
          <button
            onClick={() => setDivFilter("all")}
            className={`px-2 py-0.5 rounded text-[9px] font-mono transition-colors ${
              divFilter === "all"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-slate-600 hover:text-slate-400 hover:bg-white/5"
            }`}
          >
            Todas las divisiones
          </button>
          {divisions.map((d) => (
            <button
              key={d.id}
              onClick={() => setDivFilter(d.id)}
              className={`px-2 py-0.5 rounded text-[9px] font-mono transition-colors ${
                divFilter === d.id
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-slate-600 hover:text-slate-400 hover:bg-white/5"
              }`}
            >
              {d.name.split(" ")[0]}
            </button>
          ))}
        </div>
      </div>

      {/* Agent grid */}
      <div className="p-4">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-slate-600 text-xs font-mono text-center py-10">
            Sin agentes que coincidan con el filtro
          </p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
            {filtered.map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
