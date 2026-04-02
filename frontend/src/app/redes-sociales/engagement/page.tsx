"use client";

import { useCallback, useEffect, useState } from "react";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";
import type { CandidateEngagementComparison, CandidateEngagementDaily } from "@/types/social-media";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid, Legend } from "recharts";
import { TrendingUp } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const CANDIDATE_COLORS: Record<string, string> = {
  clara_lopez: "#E53E3E", oscar_lizcano: "#DD6B20", raul_botero: "#D69E2E",
  miguel_uribe: "#38A169", sondra_macollins: "#319795", ivan_cepeda: "#3182CE",
  abelardo_espriella: "#5A67D8", claudia_lopez: "#805AD5", paloma_valencia: "#D53F8C",
  sergio_fajardo: "#718096", roy_barreras: "#E53E3E", pipe_cordoba: "#2D3748",
};

const METRIC_LABELS: Record<string, string> = {
  total_likes: "Likes",
  total_shares: "Shares",
  total_views: "Views",
  avg_engagement_rate: "Tasa de Engagement",
};

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

export default function EngagementPage() {
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [metric, setMetric] = useState<"total_likes" | "total_shares" | "total_views" | "avg_engagement_rate">("total_likes");
  const [comparisons, setComparisons] = useState<CandidateEngagementComparison[]>([]);
  const [timeline, setTimeline] = useState<CandidateEngagementDaily[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Fetch candidate names
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${PALOMA_OS_URL}/api/social/sentiment/candidates?days=30`);
        const data = await res.json();
        if (data.candidates) setCandidates(data.candidates);
      } catch (e) {
        console.error("Error fetching candidates:", e);
      }
    })();
  }, []);

  // Fetch comparison data
  const fetchComparisons = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `${PALOMA_OS_URL}/api/social/candidate-engagement/comparison?days=${days}&metric=${metric}`
      );
      const data = await res.json();
      setComparisons(Array.isArray(data) ? data : data.comparisons || []);
    } catch (e) {
      console.error("Error fetching comparisons:", e);
    } finally {
      setLoading(false);
    }
  }, [days, metric]);

  useEffect(() => {
    fetchComparisons();
  }, [fetchComparisons]);

  // Fetch timeline when candidate selected
  useEffect(() => {
    if (!selectedCandidate) {
      setTimeline([]);
      return;
    }
    (async () => {
      setTimelineLoading(true);
      try {
        const res = await fetch(
          `${PALOMA_OS_URL}/api/social/candidate-engagement?candidate=${selectedCandidate}&days=${days}`
        );
        const data = await res.json();
        setTimeline(Array.isArray(data) ? data : data.daily || []);
      } catch (e) {
        console.error("Error fetching timeline:", e);
      } finally {
        setTimelineLoading(false);
      }
    })();
  }, [selectedCandidate, days]);

  const chartData = comparisons
    .map((c) => ({
      name: candidates[c.candidate_id] || c.candidate_id.replace(/_/g, " "),
      value: metric === "avg_engagement_rate" ? +(c[metric] * 100).toFixed(2) : c[metric],
      fill: CANDIDATE_COLORS[c.candidate_id] || "#3182CE",
      candidate_id: c.candidate_id,
    }))
    .sort((a, b) => b.value - a.value);

  const timelineData = timeline.reduce<Record<string, Record<string, number>>>((acc, d) => {
    if (!acc[d.date]) acc[d.date] = { date: 0 } as unknown as Record<string, number>;
    acc[d.date].likes = (acc[d.date].likes || 0) + d.total_likes;
    acc[d.date].comments = (acc[d.date].comments || 0) + d.total_comments;
    acc[d.date].shares = (acc[d.date].shares || 0) + d.total_shares;
    return acc;
  }, {});

  const timelineChartData = Object.entries(timelineData)
    .map(([date, vals]) => ({ date, ...vals }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-0">
      <RedesSocialesTabNav />
      <div className="px-4 pb-6 space-y-6 animate-[fade-in-up_0.4s_ease-out]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-campaign-text dark:text-white">Engagement</h1>
            <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1">
              Engagement oficial de candidatos en redes sociales
            </p>
          </div>
          <div className="flex items-center gap-2">
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  days === d
                    ? "bg-campaign-primary text-white"
                    : "bg-gray-100 dark:bg-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:bg-gray-200 dark:hover:bg-[#2a3f6a]"
                }`}
              >
                {d} dias
              </button>
            ))}
          </div>
        </div>

        {/* Comparison Chart */}
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-campaign-text dark:text-white">
              Comparacion de Engagement
            </h2>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as typeof metric)}
              className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#0f1729] text-campaign-text dark:text-white"
            >
              {Object.entries(METRIC_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="h-[400px] flex items-center justify-center">
              <div className="w-8 h-8 border-2 border-campaign-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center">
              <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(300, chartData.length * 44)}>
              <BarChart data={chartData} layout="vertical" margin={{ left: 120, right: 30, top: 5, bottom: 5 }}>
                <XAxis
                  type="number"
                  tickFormatter={(v) => (metric === "avg_engagement_rate" ? v + "%" : fmt(v))}
                  tick={{ fontSize: 11, fill: "#718096" }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={110}
                  tick={{ fontSize: 11, fill: "#718096" }}
                />
                <Tooltip
                  formatter={(value) =>
                    metric === "avg_engagement_rate" ? Number(value).toFixed(2) + "%" : fmt(Number(value))
                  }
                  contentStyle={{
                    backgroundColor: "#162036",
                    border: "1px solid #1e3054",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "#fff",
                  }}
                />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={24}>
                  {chartData.map((entry) => (
                    <rect key={entry.candidate_id} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
          {/* Clickable candidate selector for timeline */}
          {chartData.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {chartData.map((c) => (
                <button
                  key={c.candidate_id}
                  onClick={() =>
                    setSelectedCandidate((prev) =>
                      prev === c.candidate_id ? "" : c.candidate_id
                    )
                  }
                  className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                    selectedCandidate === c.candidate_id
                      ? "border-transparent text-white"
                      : "border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400"
                  }`}
                  style={
                    selectedCandidate === c.candidate_id
                      ? { backgroundColor: c.fill }
                      : undefined
                  }
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Timeline Chart */}
        {selectedCandidate && (
          <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
            <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">
              Timeline de Engagement &mdash;{" "}
              {candidates[selectedCandidate] || selectedCandidate.replace(/_/g, " ")}
            </h2>

            {timelineLoading ? (
              <div className="h-[300px] flex items-center justify-center">
                <div className="w-8 h-8 border-2 border-campaign-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : timelineChartData.length === 0 ? (
              <div className="h-[200px] flex items-center justify-center">
                <TrendingUp className="mr-2 text-campaign-text-sec" size={18} />
                <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos de timeline</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={timelineChartData} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "#718096" }}
                    tickFormatter={(v) => v.slice(5)}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#718096" }} tickFormatter={fmt} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#162036",
                      border: "1px solid #1e3054",
                      borderRadius: "12px",
                      fontSize: "12px",
                      color: "#fff",
                    }}
                    formatter={((value: any) => fmt(Number(value))) as any}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line type="monotone" dataKey="likes" stroke="#E53E3E" strokeWidth={2} dot={false} name="Likes" />
                  <Line type="monotone" dataKey="comments" stroke="#3182CE" strokeWidth={2} dot={false} name="Comentarios" />
                  <Line type="monotone" dataKey="shares" stroke="#38A169" strokeWidth={2} dot={false} name="Shares" />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
