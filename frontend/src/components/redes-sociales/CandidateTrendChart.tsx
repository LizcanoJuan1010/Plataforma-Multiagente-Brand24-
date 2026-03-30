"use client";

import { useMemo, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import type { CandidateSentimentPoint } from "@/types/social-media";
import { CANDIDATE_COLORS } from "./CandidateSelector";

interface CandidateTrendChartProps {
  timeline: CandidateSentimentPoint[];
  candidates: Record<string, string>;
  selectedCandidates: string[];
}

export function CandidateTrendChart({
  timeline,
  candidates,
  selectedCandidates,
}: CandidateTrendChartProps) {
  const [metric, setMetric] = useState<"positive_pct" | "negative_pct">("positive_pct");

  // Pivot flat timeline into { date, paloma_valencia: 45, gustavo_petro: 38, ... }
  const chartData = useMemo(() => {
    const byDate: Record<string, Record<string, number>> = {};
    for (const point of timeline) {
      if (!selectedCandidates.includes(point.entity_id)) continue;
      if (!byDate[point.date]) byDate[point.date] = {};
      byDate[point.date][point.entity_id] = point[metric];
    }
    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, values]) => ({
        date: new Date(date).toLocaleDateString("es-CO", { month: "short", day: "numeric" }),
        ...values,
      }));
  }, [timeline, selectedCandidates, metric]);

  if (timeline.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos de candidatos
      </div>
    );
  }

  return (
    <div>
      {/* Metric toggle */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setMetric("positive_pct")}
          className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
            metric === "positive_pct"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
              : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500"
          }`}
        >
          Favorabilidad
        </button>
        <button
          onClick={() => setMetric("negative_pct")}
          className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all ${
            metric === "negative_pct"
              ? "bg-red-500/10 border-red-500/30 text-red-500"
              : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500"
          }`}
        >
          Rechazo
        </button>
      </div>

      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
          <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} />
          <YAxis tick={{ fill: "#64748b", fontSize: 11 }} unit="%" domain={[0, 100]} />
          <Tooltip
            contentStyle={{
              backgroundColor: "#162036",
              border: "1px solid #1e3054",
              borderRadius: "12px",
              fontSize: "12px",
            }}
            formatter={(value, name) => [
              `${Number(value).toFixed(1)}%`,
              candidates[String(name)] || String(name),
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: "11px" }}
            formatter={(value: string) => candidates[value] || value}
          />
          {selectedCandidates.map((candidateId) => (
            <Line
              key={candidateId}
              type="monotone"
              dataKey={candidateId}
              stroke={CANDIDATE_COLORS[candidateId] || "#6B7280"}
              strokeWidth={2}
              dot={{ r: 3 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
