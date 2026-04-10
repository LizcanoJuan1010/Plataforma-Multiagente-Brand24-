"use client";

import { useState, useEffect } from "react";
import { X, Clock, Cpu, AlertTriangle, CheckCircle, Loader2 } from "lucide-react";
import type { TelemetryEvent, Activity } from "@/types/neural-center";
import { apiUrl } from "@/lib/apiBase";

const STATUS_CONFIG = {
  running: { icon: Loader2, color: "text-blue-400", bg: "bg-blue-500/20", label: "En curso" },
  success: { icon: CheckCircle, color: "text-emerald-400", bg: "bg-emerald-500/20", label: "Exitoso" },
  error: { icon: AlertTriangle, color: "text-red-400", bg: "bg-red-500/20", label: "Error" },
} as const;

function formatDuration(ms: number | undefined): string {
  if (!ms) return "-";
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("es-CO", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

interface ActivityDetailProps {
  event: TelemetryEvent | null;
  onClose: () => void;
}

export function ActivityDetail({ event, onClose }: ActivityDetailProps) {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(false);

  // Fetch full activity detail when an activity_update event is selected
  useEffect(() => {
    if (!event?.activity_id) {
      setActivity(null);
      return;
    }
    setLoading(true);
    fetch(apiUrl(`/api/activity/${event.activity_id}`))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setActivity(data))
      .catch(() => setActivity(null))
      .finally(() => setLoading(false));
  }, [event?.activity_id]);

  if (!event) {
    return (
      <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md flex items-center justify-center h-full min-h-[260px]">
        <p className="text-slate-600 text-xs font-mono">
          Selecciona un evento para ver el detalle
        </p>
      </div>
    );
  }

  const status = activity?.status ?? event.status ?? "running";
  const cfg = STATUS_CONFIG[status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.running;
  const StatusIcon = cfg.icon;

  return (
    <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <StatusIcon className={`w-4 h-4 flex-shrink-0 ${cfg.color} ${status === "running" ? "animate-spin" : ""}`} />
          <span className="text-xs font-semibold text-white truncate">
            {activity?.agent_name ?? event.agent_name ?? event.agent_id ?? "Evento"}
          </span>
          <span className={`text-[9px] px-1.5 py-0.5 rounded ${cfg.bg} ${cfg.color} font-mono`}>
            {cfg.label}
          </span>
        </div>
        <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Body */}
      <div className="overflow-y-auto px-4 py-3 space-y-3 text-[11px] font-mono" style={{ maxHeight: 340 }}>
        {loading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
          </div>
        ) : (
          <>
            {/* Action */}
            <div>
              <span className="text-slate-500">Accion:</span>{" "}
              <span className="text-cyan-300">
                {activity?.action ?? event.action ?? event.type}
              </span>
            </div>

            {/* Timing */}
            <div className="flex items-center gap-4">
              <div>
                <span className="text-slate-500">Inicio:</span>{" "}
                <span className="text-slate-300">
                  {formatDateTime(activity?.started_at ?? event.ts)}
                </span>
              </div>
              {(activity?.duration_ms ?? event.duration_ms) && (
                <div className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-500" />
                  <span className="text-slate-300">
                    {formatDuration(activity?.duration_ms ?? event.duration_ms)}
                  </span>
                </div>
              )}
            </div>

            {/* Tokens */}
            {(activity?.tokens_used || event.tokens_used) ? (
              <div className="flex items-center gap-1">
                <Cpu className="w-3 h-3 text-slate-500" />
                <span className="text-slate-500">Tokens:</span>{" "}
                <span className="text-yellow-300">
                  {activity?.tokens_used ?? event.tokens_used}
                </span>
              </div>
            ) : null}

            {/* Metadata */}
            {activity?.metadata && Object.keys(activity.metadata).length > 0 && (
              <div>
                <div className="text-slate-500 mb-1">Metadata:</div>
                <div className="bg-white/5 rounded-lg p-2 space-y-0.5">
                  {Object.entries(activity.metadata).map(([key, value]) => (
                    <div key={key} className="flex gap-2">
                      <span className="text-slate-500 flex-shrink-0">{key}:</span>
                      <span className="text-slate-300 break-all">
                        {typeof value === "object" ? JSON.stringify(value) : String(value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Result */}
            {activity?.result && Object.keys(activity.result).length > 0 && (
              <div>
                <div className="text-emerald-500 mb-1">Resultado:</div>
                <div className="bg-emerald-500/5 rounded-lg p-2 space-y-0.5">
                  {Object.entries(activity.result).map(([key, value]) => (
                    <div key={key} className="flex gap-2">
                      <span className="text-slate-500 flex-shrink-0">{key}:</span>
                      <span className="text-slate-300 break-all">
                        {typeof value === "object" ? JSON.stringify(value) : String(value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Error */}
            {(activity?.error ?? event.error) && (
              <div>
                <div className="text-red-400 mb-1">Error:</div>
                <div className="bg-red-500/10 rounded-lg p-2 text-red-300 break-all">
                  {activity?.error ?? event.error}
                </div>
              </div>
            )}

            {/* Non-activity event fallback */}
            {!activity && !event.activity_id && (
              <div>
                <div className="text-slate-500 mb-1">Evento raw:</div>
                <div className="bg-white/5 rounded-lg p-2 text-slate-400 break-all">
                  {JSON.stringify(event, null, 2)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
