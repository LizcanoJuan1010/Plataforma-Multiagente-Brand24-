"use client";

import { useEffect, useState } from "react";

interface ProgressStep {
  agent_id: string;
  agent_name: string;
  agent_emoji: string;
  status: "pending" | "active" | "completed";
}

interface PlanProgressBarProps {
  steps: ProgressStep[];
  startTime?: number | null;
}

export function PlanProgressBar({ steps, startTime }: PlanProgressBarProps) {
  const [elapsed, setElapsed] = useState(0);
  const completed = steps.filter((s) => s.status === "completed").length;
  const active = steps.find((s) => s.status === "active");
  const allDone = completed === steps.length;
  const pct = steps.length > 0 ? (completed / steps.length) * 100 : 0;

  useEffect(() => {
    if (!startTime || allDone) return;
    const iv = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);
    return () => clearInterval(iv);
  }, [startTime, allDone]);

  if (steps.length <= 1) return null;

  const formatTime = (s: number) => {
    if (s < 60) return `${s}s`;
    return `${Math.floor(s / 60)}m ${s % 60}s`;
  };

  return (
    <div className="bg-[#0f1729] border border-[#1e3054] rounded-xl p-4 mb-4">
      {/* Header */}
      <div className="flex justify-between items-center text-sm mb-2">
        <span className="font-semibold text-white">
          {allDone
            ? "Analisis completado"
            : active
              ? `${active.agent_emoji} ${active.agent_name}...`
              : "Preparando plan..."
          }
        </span>
        <span className="text-slate-500 text-xs tabular-nums">
          {completed}/{steps.length} agentes
          {startTime ? ` \u2022 ${formatTime(elapsed)}` : ""}
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 bg-[#1e3054] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${
            allDone
              ? "bg-emerald-500"
              : "bg-gradient-to-r from-amber-500 to-yellow-400"
          }`}
          style={{ width: `${allDone ? 100 : Math.max(pct, 5)}%` }}
        />
      </div>

      {/* Step indicators */}
      <div className="flex justify-between mt-3 gap-2">
        {steps.map((step, i) => (
          <div
            key={step.agent_id}
            className={`flex items-center gap-1.5 text-xs transition-colors ${
              step.status === "completed"
                ? "text-emerald-400"
                : step.status === "active"
                  ? "text-amber-400 font-semibold"
                  : "text-slate-600"
            }`}
          >
            <span className="text-sm">
              {step.status === "completed" ? "\u2713" : step.agent_emoji}
            </span>
            <span className="truncate max-w-[120px]">{step.agent_name}</span>
            {i < steps.length - 1 && (
              <span className="text-slate-700 ml-1">&rarr;</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
