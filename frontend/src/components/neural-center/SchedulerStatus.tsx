"use client";

import { useState, useEffect } from "react";
import { Calendar, CheckCircle, XCircle, Clock, Loader2 } from "lucide-react";
import type { Activity, SchedulerJob } from "@/types/neural-center";
import { apiUrl } from "@/lib/apiBase";

const JOB_LABELS: Record<string, string> = {
  daily_brief: "Briefing Diario",
  calendar_check: "Revision de Calendario",
  compliance_audit: "Auditoria de Compliance",
  weight_adjustment: "Ajuste de Pesos",
};

function formatNextRun(iso: string | null): string {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = d.getTime() - now.getTime();
    if (diffMs < 0) return "Pendiente";
    const diffH = Math.floor(diffMs / 3600000);
    const diffM = Math.floor((diffMs % 3600000) / 60000);
    if (diffH > 0) return `en ${diffH}h ${diffM}m`;
    return `en ${diffM}m`;
  } catch {
    return iso;
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "-";
  }
}

export function SchedulerStatus() {
  const [jobs, setJobs] = useState<SchedulerJob[]>([]);
  const [history, setHistory] = useState<Activity[]>([]);
  const [daysToElection, setDaysToElection] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch(apiUrl("/api/scheduler/status")).then((r) => r.json()).catch(() => ({})),
      fetch(apiUrl("/api/scheduler/history?limit=10")).then((r) => r.json()).catch(() => []),
    ]).then(([statusData, historyData]) => {
      setJobs(statusData.jobs ?? []);
      setDaysToElection(statusData.days_to_election ?? null);
      setHistory(Array.isArray(historyData) ? historyData : []);
      setLoading(false);
    });
  }, []);

  // Match jobs with their last run from history
  const jobRows = jobs.map((job) => {
    const lastRun = history.find((h) =>
      h.action?.includes(job.id) || h.action === `${job.id}_trigger`
    );
    return { job, lastRun };
  });

  return (
    <div className="rounded-2xl border border-white/10 bg-black/40 backdrop-blur-md overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-blue-400" />
          <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
            Scheduler
          </span>
        </div>
        {daysToElection !== null && (
          <span className="text-[10px] font-mono text-yellow-400">
            {daysToElection}d para eleccion
          </span>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        {loading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
          </div>
        ) : jobs.length === 0 ? (
          <div className="text-center py-4 text-slate-600 text-xs font-mono">
            Scheduler no conectado
          </div>
        ) : (
          <table className="w-full text-[11px] font-mono">
            <thead>
              <tr className="text-slate-500 border-b border-white/5">
                <th className="text-left px-4 py-1.5 font-normal">Job</th>
                <th className="text-left px-2 py-1.5 font-normal">Ultimo run</th>
                <th className="text-left px-2 py-1.5 font-normal">Estado</th>
                <th className="text-left px-2 py-1.5 font-normal">Proximo</th>
              </tr>
            </thead>
            <tbody>
              {jobRows.map(({ job, lastRun }) => (
                <tr key={job.id} className="border-b border-white/5 hover:bg-white/5">
                  <td className="px-4 py-1.5 text-slate-300">
                    {JOB_LABELS[job.id] ?? job.name}
                  </td>
                  <td className="px-2 py-1.5 text-slate-500">
                    {lastRun ? formatTime(lastRun.started_at) : "-"}
                  </td>
                  <td className="px-2 py-1.5">
                    {lastRun ? (
                      lastRun.status === "success" ? (
                        <span className="flex items-center gap-1 text-emerald-400">
                          <CheckCircle className="w-3 h-3" /> OK
                        </span>
                      ) : lastRun.status === "error" ? (
                        <span className="flex items-center gap-1 text-red-400">
                          <XCircle className="w-3 h-3" /> Error
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-blue-400">
                          <Loader2 className="w-3 h-3 animate-spin" /> Running
                        </span>
                      )
                    ) : (
                      <span className="text-slate-600">-</span>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <span className="flex items-center gap-1 text-cyan-400">
                      <Clock className="w-3 h-3" />
                      {formatNextRun(job.next_run)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
