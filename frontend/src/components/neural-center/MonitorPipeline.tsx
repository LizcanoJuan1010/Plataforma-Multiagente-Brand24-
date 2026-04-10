"use client";

import { useState, useEffect } from "react";
import { Rss, Filter, Brain, Bell, Loader2, ArrowRight } from "lucide-react";
import { apiUrl } from "@/lib/apiBase";

interface MonitorStatus {
  total_items: number;
  pending_analysis: number;
  total_digests: number;
  total_alerts: number;
  last_rss_run: string | null;
  last_trends_run: string | null;
  last_search_run: string | null;
  last_analysis_run: string | null;
  running: boolean;
}

function formatAgo(iso: string | null): string {
  if (!iso) return "-";
  try {
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "ahora";
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    return `${hours}h ${mins % 60}m`;
  } catch {
    return "-";
  }
}

const PIPELINE_STAGES = [
  { key: "collected", icon: Rss, label: "Recolectados", color: "text-cyan-400", bg: "bg-cyan-500/10" },
  { key: "preprocessed", icon: Filter, label: "Procesados (NLP)", color: "text-yellow-400", bg: "bg-yellow-500/10" },
  { key: "analyzed", icon: Brain, label: "Analizados (LLM)", color: "text-purple-400", bg: "bg-purple-500/10" },
  { key: "alerts", icon: Bell, label: "Alertas", color: "text-red-400", bg: "bg-red-500/10" },
] as const;

export function MonitorPipeline() {
  const [status, setStatus] = useState<MonitorStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStatus = () => {
      fetch(apiUrl("/api/monitor/status"))
        .then((r) => r.json())
        .then((data) => {
          setStatus(data);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 60000); // Refresh every 60s
    return () => clearInterval(interval);
  }, []);

  const stages = status
    ? [
        { ...PIPELINE_STAGES[0], count: status.total_items },
        { ...PIPELINE_STAGES[1], count: status.total_items - status.pending_analysis },
        { ...PIPELINE_STAGES[2], count: status.total_digests },
        { ...PIPELINE_STAGES[3], count: status.total_alerts },
      ]
    : PIPELINE_STAGES.map((s) => ({ ...s, count: 0 }));

  return (
    <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Rss className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
            Pipeline del Monitor
          </span>
        </div>
        {status && (
          <span
            className={`text-[10px] font-mono ${
              status.running ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {status.running ? "Activo" : "Detenido"}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
        </div>
      ) : (
        <div className="px-4 py-3 space-y-3">
          {/* Pipeline funnel */}
          <div className="flex items-center gap-1">
            {stages.map((stage, i) => {
              const Icon = stage.icon;
              return (
                <div key={stage.key} className="flex items-center gap-1 flex-1 min-w-0">
                  <div className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg ${stage.bg} flex-1 min-w-0`}>
                    <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${stage.color}`} />
                    <div className="min-w-0">
                      <div className={`text-sm font-bold tabular-nums ${stage.color}`}>
                        {stage.count}
                      </div>
                      <div className="text-[8px] text-slate-500 truncate">
                        {stage.label}
                      </div>
                    </div>
                  </div>
                  {i < stages.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-slate-700 flex-shrink-0" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Source timing */}
          {status && (
            <div className="flex gap-3 text-[10px] font-mono text-slate-500">
              <span>
                RSS: <span className="text-slate-400">{formatAgo(status.last_rss_run)}</span>
              </span>
              <span>
                Trends: <span className="text-slate-400">{formatAgo(status.last_trends_run)}</span>
              </span>
              <span>
                Search: <span className="text-slate-400">{formatAgo(status.last_search_run)}</span>
              </span>
              <span>
                LLM: <span className="text-slate-400">{formatAgo(status.last_analysis_run)}</span>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
