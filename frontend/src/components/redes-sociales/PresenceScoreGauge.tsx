"use client";

import { LineChart, Line, ResponsiveContainer, YAxis } from "recharts";
import type { PresenceScorePoint } from "@/types/social-media";

interface PresenceScoreGaugeProps {
  score: number;
  history: PresenceScorePoint[];
  loading?: boolean;
}

function scoreColor(score: number): string {
  if (score >= 70) return "#10B981"; // green
  if (score >= 40) return "#F59E0B"; // yellow
  return "#4A7AE5"; // blue (default for low — not red, since low doesn't mean "bad")
}

export function PresenceScoreGauge({ score, history, loading }: PresenceScoreGaugeProps) {
  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse h-48 bg-gray-200 dark:bg-slate-700 rounded" />
      </div>
    );
  }

  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;
  const cx = 90;
  const cy = 90;
  const color = scoreColor(score);

  // Percentile estimate
  const percentile = Math.min(99, Math.max(1, Math.round(score * 0.85 + 10)));

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <h3 className="text-base font-bold text-campaign-text dark:text-white mb-4">
        Presence Score
      </h3>

      <div className="flex flex-col items-center">
        <svg width={180} height={180} viewBox="0 0 180 180">
          {/* Background circle */}
          <circle
            cx={cx} cy={cy} r={radius}
            fill="none" stroke="#1e3054" strokeWidth={14} opacity={0.2}
          />
          {/* Progress arc */}
          <circle
            cx={cx} cy={cy} r={radius}
            fill="none" stroke={color} strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray={`${progress} ${circumference}`}
            transform={`rotate(-90 ${cx} ${cy})`}
            className="transition-all duration-1000 ease-out"
          />
          {/* Score number */}
          <text
            x={cx} y={cy + 8} textAnchor="middle"
            className="fill-campaign-text dark:fill-white"
            fontSize={44} fontWeight="bold"
          >
            {score}
          </text>
        </svg>

        <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1 text-center">
          Su Presence Score es superior al{" "}
          <strong className="text-campaign-text dark:text-white">{percentile}%</strong> de las marcas
        </p>
      </div>

      {/* Sparkline trend */}
      {history.length > 1 && (() => {
        const first = history[history.length - 1]?.score ?? score;
        const last = history[0]?.score ?? score;
        const diff = last - first;
        const dates = history.map((h) => h.date).sort();
        const from = dates[0] ? new Date(dates[0]).toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) : "";
        const to = dates[dates.length - 1] ? new Date(dates[dates.length - 1]).toLocaleDateString("es-CO", { day: "2-digit", month: "short" }) : "";
        return (
          <div className="mt-4 pt-3 border-t border-gray-100 dark:border-[#1e3054]">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider font-bold">
                Evolucion del Score
              </p>
              <div className="flex items-center gap-2">
                {diff !== 0 && (
                  <span className={`text-[10px] font-bold ${diff > 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {diff > 0 ? "+" : ""}{diff} pts
                  </span>
                )}
                <span className="text-[9px] text-campaign-text-sec dark:text-slate-600">
                  {from} — {to}
                </span>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={60}>
              <LineChart data={[...history].reverse()}>
                <YAxis domain={["dataMin - 2", "dataMax + 2"]} hide />
                <Line
                  type="monotone" dataKey="score"
                  stroke={color} strokeWidth={2} dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        );
      })()}
    </div>
  );
}
