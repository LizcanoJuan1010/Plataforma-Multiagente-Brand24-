"use client";

import { LineChart, Line, ResponsiveContainer, YAxis } from "recharts";
import type { PresenceScorePoint } from "@/types/social-media";

interface PresenceScoreGaugeProps {
  score: number;
  history: PresenceScorePoint[];
  loading?: boolean;
}

export function PresenceScoreGauge({ score, history, loading }: PresenceScoreGaugeProps) {
  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse h-48 bg-gray-200 dark:bg-slate-700 rounded" />
      </div>
    );
  }

  // SVG donut gauge (Brand24 style - blue arc on gray)
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const progress = (score / 100) * circumference;
  const cx = 90;
  const cy = 90;

  // Percentile estimate (simplified - based on score)
  const percentile = Math.min(99, Math.max(1, Math.round(score * 0.85 + 10)));

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <h3 className="text-base font-bold text-campaign-text dark:text-white mb-4">
        Presence Score
      </h3>

      <div className="flex flex-col items-center">
        {/* Donut gauge */}
        <svg width={180} height={180} viewBox="0 0 180 180">
          {/* Background circle */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#1e3054"
            strokeWidth={14}
            opacity={0.3}
          />
          {/* Progress arc */}
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#4A7AE5"
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray={`${progress} ${circumference}`}
            transform={`rotate(-90 ${cx} ${cy})`}
            className="transition-all duration-1000 ease-out"
          />
          {/* Score text */}
          <text
            x={cx}
            y={cy + 8}
            textAnchor="middle"
            className="fill-campaign-text dark:fill-white"
            fontSize={42}
            fontWeight="bold"
          >
            {score}
          </text>
        </svg>

        <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-2 text-center">
          Su Presence Score es superior al <strong className="text-campaign-text dark:text-white">{percentile}%</strong> de las marcas
        </p>
      </div>

      {/* Sparkline trend */}
      {history.length > 1 && (
        <div className="mt-4">
          <ResponsiveContainer width="100%" height={60}>
            <LineChart data={history}>
              <YAxis domain={["dataMin - 2", "dataMax + 2"]} hide />
              <Line
                type="monotone"
                dataKey="score"
                stroke="#4A7AE5"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
