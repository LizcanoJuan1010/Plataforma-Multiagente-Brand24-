"use client";

import { useEffect, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { TrendingUp, Loader2 } from "lucide-react";
import { CANDIDATE_COLORS, CANDIDATE_LABELS } from "./CandidateSelector";

interface TimelineDay {
  date: string;
  [candidateId: string]: any; // { interest: number, volume: number }
}

interface TrendsTimelineData {
  timeline: TimelineDay[];
  volume_factor: number;
  note: string;
  updated_at: string;
  error?: string;
}

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

function formatVolume(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function GoogleTrendsTimeline() {
  const [data, setData] = useState<TrendsTimelineData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showVolume, setShowVolume] = useState(true); // true=volume, false=interest index

  useEffect(() => {
    setLoading(true);
    fetch(`${API_URL}/api/social/trends/timeline`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Transform timeline data for recharts
  const candidateIds = new Set<string>();
  const chartData = (data?.timeline || []).map((day) => {
    const point: Record<string, number | string> = {
      date: day.date,
    };
    for (const [key, val] of Object.entries(day)) {
      if (key === "date") continue;
      if (typeof val === "object" && val !== null) {
        candidateIds.add(key);
        point[key] = showVolume ? (val.volume || 0) : (val.interest || 0);
      }
    }
    return point;
  });

  // Only show candidates that have data > 0 at some point
  const activeCandidates = Array.from(candidateIds).filter((cid) =>
    chartData.some((d) => (d[cid] as number) > 0)
  );

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            <TrendingUp size={16} className="text-emerald-500" />
          </div>
          <div>
            <h3 className="text-sm font-black text-campaign-text dark:text-white">
              Google Trends — Timeline Diaria
            </h3>
            <p className="text-[9px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">
              {showVolume ? "Busquedas estimadas por dia" : "Indice de interes relativo (0-100)"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-lg p-0.5">
          <button
            onClick={() => setShowVolume(true)}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              showVolume
                ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                : "text-campaign-text-sec dark:text-slate-500"
            }`}
          >
            Volumen
          </button>
          <button
            onClick={() => setShowVolume(false)}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
              !showVolume
                ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                : "text-campaign-text-sec dark:text-slate-500"
            }`}
          >
            Indice
          </button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center h-48 gap-2">
          <Loader2 size={16} className="animate-spin text-emerald-500" />
          <span className="text-xs text-campaign-text-sec dark:text-slate-500">
            Consultando Google Trends...
          </span>
        </div>
      )}

      {/* Error */}
      {data?.error && !data.timeline?.length && (
        <div className="flex items-center justify-center h-32 text-xs text-campaign-text-sec dark:text-slate-500">
          {data.error}
        </div>
      )}

      {/* Chart */}
      {!loading && chartData.length > 0 && activeCandidates.length > 0 && (
        <>
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={chartData} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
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
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                tickFormatter={showVolume ? formatVolume : (v) => String(v)}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#162036",
                  border: "1px solid #1e3054",
                  borderRadius: "12px",
                  fontSize: 12,
                }}
                labelFormatter={(label) => {
                  const d = new Date(label);
                  return d.toLocaleDateString("es-CO", { dateStyle: "medium" });
                }}
                formatter={((value: any, name: any) => [
                  showVolume ? formatVolume(Number(value)) + " busquedas" : Number(value) + " pts",
                  CANDIDATE_LABELS[name] || name,
                ]) as any}
              />
              <Legend
                wrapperStyle={{ fontSize: "10px" }}
                formatter={(value) => CANDIDATE_LABELS[value] || value}
              />
              {activeCandidates.map((cid) => (
                <Line
                  key={cid}
                  type="monotone"
                  dataKey={cid}
                  stroke={CANDIDATE_COLORS[cid] || "#6B7280"}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>

          {/* Note */}
          {data?.note && (
            <p className="text-[9px] text-campaign-text-sec dark:text-slate-500 mt-3 text-center">
              {data.note}
            </p>
          )}
        </>
      )}

      {/* No data */}
      {!loading && (!chartData.length || !activeCandidates.length) && !data?.error && (
        <div className="flex items-center justify-center h-32 text-xs text-campaign-text-sec dark:text-slate-500">
          Sin datos de timeline
        </div>
      )}
    </div>
  );
}
