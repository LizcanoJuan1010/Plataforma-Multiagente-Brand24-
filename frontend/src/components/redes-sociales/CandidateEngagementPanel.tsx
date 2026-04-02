"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, Legend,
} from "recharts";
import { TrendingUp, Loader2 } from "lucide-react";
import { CANDIDATE_COLORS } from "./CandidateSelector";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

type Metric = "total_likes" | "total_shares" | "total_views" | "avg_engagement_rate";

const METRIC_LABELS: Record<Metric, string> = {
  total_likes: "Likes",
  total_shares: "Shares",
  total_views: "Views",
  avg_engagement_rate: "Tasa %",
};

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

interface CandidateEngagementPanelProps {
  days: number;
  selectedCandidate?: string; // single candidate for timeline detail
}

export function CandidateEngagementPanel({ days, selectedCandidate }: CandidateEngagementPanelProps) {
  const [metric, setMetric] = useState<Metric>("total_likes");
  const [comparisons, setComparisons] = useState<any[]>([]);
  const [timeline, setTimeline] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Fetch candidate names once
  useEffect(() => {
    fetch(`${API_URL}/api/social/sentiment/candidates?days=30`)
      .then((r) => r.json())
      .then((data) => { if (data.candidates) setCandidates(data.candidates); })
      .catch(() => {});
  }, []);

  // Fetch comparison
  const fetchComparisons = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `${API_URL}/api/social/candidate-engagement/comparison?days=${days}&metric=${metric}`
      );
      const data = await res.json();
      setComparisons(Array.isArray(data) ? data : data.candidates || []);
    } catch {
      setComparisons([]);
    } finally {
      setLoading(false);
    }
  }, [days, metric]);

  useEffect(() => { fetchComparisons(); }, [fetchComparisons]);

  // Fetch timeline when a candidate is selected
  useEffect(() => {
    if (!selectedCandidate) { setTimeline([]); return; }
    setTimelineLoading(true);
    fetch(`${API_URL}/api/social/candidate-engagement?candidate=${selectedCandidate}&days=${days}`)
      .then((r) => r.json())
      .then((data) => {
        const raw = Array.isArray(data) ? data : data.data || [];
        // Aggregate by date
        const byDate: Record<string, { likes: number; comments: number; shares: number }> = {};
        for (const d of raw) {
          if (!byDate[d.date]) byDate[d.date] = { likes: 0, comments: 0, shares: 0 };
          byDate[d.date].likes += d.total_likes || 0;
          byDate[d.date].comments += d.total_comments || 0;
          byDate[d.date].shares += d.total_shares || 0;
        }
        setTimeline(
          Object.entries(byDate)
            .map(([date, v]) => ({ date, ...v }))
            .sort((a, b) => a.date.localeCompare(b.date))
        );
      })
      .catch(() => setTimeline([]))
      .finally(() => setTimelineLoading(false));
  }, [selectedCandidate, days]);

  // Chart data
  const chartData = comparisons
    .map((c: any) => ({
      name: candidates[c.candidate_id] || c.candidate_id.replace(/_/g, " "),
      value: metric === "avg_engagement_rate" ? +(c[metric] * 100).toFixed(2) : c[metric] || 0,
      fill: CANDIDATE_COLORS[c.candidate_id] || "#3182CE",
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const candidateName = selectedCandidate
    ? candidates[selectedCandidate] || selectedCandidate.replace(/_/g, " ")
    : null;

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="w-0.5 h-4 bg-orange-400 rounded-full" />
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
            Engagement Cuentas Oficiales
          </h3>
        </div>
        <div className="flex gap-1 bg-gray-100 dark:bg-[#0f1729] rounded-lg p-0.5">
          {(Object.entries(METRIC_LABELS) as [Metric, string][]).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setMetric(key)}
              className={`px-2 py-1 text-[10px] font-medium rounded-md transition-colors ${
                metric === key
                  ? "bg-white dark:bg-[#1e3054] text-campaign-text dark:text-white shadow-sm"
                  : "text-campaign-text-sec dark:text-slate-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Comparison Chart */}
      {loading ? (
        <div className="flex items-center justify-center h-48 gap-2">
          <Loader2 size={16} className="animate-spin text-orange-400" />
          <span className="text-xs text-campaign-text-sec dark:text-slate-500">Cargando...</span>
        </div>
      ) : chartData.length === 0 ? (
        <div className="flex items-center justify-center h-48">
          <div className="text-center">
            <TrendingUp size={24} className="mx-auto text-campaign-text-sec/30 mb-2" />
            <p className="text-xs text-campaign-text-sec dark:text-slate-500">
              Sin datos de engagement. El collector se ejecuta cada hora.
            </p>
          </div>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 36)}>
          <BarChart data={chartData} layout="vertical" margin={{ left: 110, right: 20, top: 5, bottom: 5 }}>
            <XAxis
              type="number"
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickFormatter={(v) => metric === "avg_engagement_rate" ? v + "%" : fmt(v)}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              width={110}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "#162036",
                border: "1px solid #1e3054",
                borderRadius: "12px",
                fontSize: 12,
              }}
              formatter={((value: any) => [
                metric === "avg_engagement_rate" ? Number(value).toFixed(2) + "%" : fmt(Number(value)),
                METRIC_LABELS[metric],
              ]) as any}
            />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={18}>
              {chartData.map((entry, idx) => (
                <rect key={idx} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}

      {/* Timeline for selected candidate */}
      {selectedCandidate && (
        <div className="mt-6 pt-4 border-t border-gray-100 dark:border-[#1e3054]">
          <h4 className="text-xs font-bold text-campaign-text dark:text-white mb-3">
            Timeline de {candidateName}
          </h4>
          {timelineLoading ? (
            <div className="flex items-center justify-center h-32">
              <Loader2 size={16} className="animate-spin text-orange-400" />
            </div>
          ) : timeline.length === 0 ? (
            <p className="text-xs text-campaign-text-sec dark:text-slate-500 text-center py-6">
              Sin datos de timeline para este candidato
            </p>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" opacity={0.3} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                  tickFormatter={(v) => {
                    const d = new Date(v);
                    return `${d.getDate()}/${d.getMonth() + 1}`;
                  }}
                />
                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickFormatter={fmt} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#162036",
                    border: "1px solid #1e3054",
                    borderRadius: "12px",
                    fontSize: 11,
                  }}
                  formatter={((v: any, n: any) => [fmt(Number(v)), n]) as any}
                />
                <Legend wrapperStyle={{ fontSize: "10px" }} />
                <Line type="monotone" dataKey="likes" stroke="#EF4444" strokeWidth={2} dot={false} name="Likes" />
                <Line type="monotone" dataKey="comments" stroke="#3B82F6" strokeWidth={2} dot={false} name="Comentarios" />
                <Line type="monotone" dataKey="shares" stroke="#10B981" strokeWidth={2} dot={false} name="Shares" />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  );
}
