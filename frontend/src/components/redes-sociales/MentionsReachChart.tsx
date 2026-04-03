"use client";

import { useState } from "react";
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import type { MentionsReachPoint } from "@/types/social-media";

interface MentionsReachChartProps {
  data: MentionsReachPoint[];
  loading?: boolean;
}

const granularityLabels: Record<string, string> = {
  day: "Dias",
  week: "Semanas",
};

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function MentionsReachChart({ data, loading }: MentionsReachChartProps) {
  const [activeGranularity, setActiveGranularity] = useState("day");

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse h-64 bg-gray-200 dark:bg-slate-700 rounded" />
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-campaign-text dark:text-white">
          Menciones y alcance
        </h3>
        <div className="flex gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-lg p-0.5">
          {Object.entries(granularityLabels).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveGranularity(key)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                activeGranularity === key
                  ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                  : "text-campaign-text-sec dark:text-slate-500 hover:text-campaign-text dark:hover:text-slate-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
          Sin datos
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" opacity={0.3} />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickFormatter={(v) => {
                const d = new Date(v);
                return `${d.getDate()} ${d.toLocaleString("es", { month: "short" })}`;
              }}
            />
            <YAxis
              yAxisId="left"
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickFormatter={formatNumber}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickFormatter={formatNumber}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#162036",
                border: "1px solid #1e3054",
                borderRadius: "12px",
                fontSize: 12,
              }}
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              formatter={((value: any, name: any) => [
                formatNumber(Number(value)),
                name === "mentions" ? "Menciones" : "Alcance",
              ]) as any}
              labelFormatter={(label) => {
                const d = new Date(label);
                return d.toLocaleDateString("es-CO", { dateStyle: "medium" });
              }}
            />
            <Legend
              formatter={(value) => (value === "mentions" ? "Menciones" : "Alcance")}
              wrapperStyle={{ fontSize: 12 }}
            />
            <Bar
              yAxisId="left"
              dataKey="mentions"
              fill="#4A7AE5"
              radius={[4, 4, 0, 0]}
              barSize={20}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="reach"
              stroke="#10B981"
              strokeWidth={2.5}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
