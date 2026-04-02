"use client";

import { useCallback, useEffect, useState } from "react";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";
import type { NowcastResult, NowcastPrediction } from "@/types/social-media";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { Target, TrendingUp, TrendingDown, Minus, Info } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const CANDIDATE_COLORS: Record<string, string> = {
  clara_lopez: "#E53E3E", oscar_lizcano: "#DD6B20", raul_botero: "#D69E2E",
  miguel_uribe: "#38A169", sondra_macollins: "#319795", ivan_cepeda: "#3182CE",
  abelardo_espriella: "#5A67D8", claudia_lopez: "#805AD5", paloma_valencia: "#D53F8C",
  sergio_fajardo: "#718096", roy_barreras: "#E53E3E", pipe_cordoba: "#2D3748",
};

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

export default function PrediccionPage() {
  const [latest, setLatest] = useState<NowcastResult | null>(null);
  const [history, setHistory] = useState<NowcastResult[]>([]);
  const [modelInfo, setModelInfo] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [predRes, modelRes] = await Promise.all([
        fetch(`${PALOMA_OS_URL}/api/prediction/electoral?days=30`),
        fetch(`${PALOMA_OS_URL}/api/prediction/model-info`),
      ]);
      const predJson = await predRes.json();
      const modelJson = await modelRes.json();

      // API may return { latest, history } or just an array
      if (Array.isArray(predJson)) {
        setHistory(predJson);
        setLatest(predJson.length > 0 ? predJson[predJson.length - 1] : null);
      } else {
        setLatest(predJson.latest || predJson);
        setHistory(predJson.history || (predJson.latest ? [predJson.latest] : []));
      }
      setModelInfo(modelJson);
    } catch (e) {
      console.error("Error fetching predictions:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const predictions = latest?.predictions
    ? [...latest.predictions].sort((a, b) => b.vote_share - a.vote_share)
    : [];

  // Previous day's predictions for change indicator
  const prevPredictions = history.length >= 2 ? history[history.length - 2]?.predictions : null;
  const prevMap: Record<string, number> = {};
  if (prevPredictions) {
    prevPredictions.forEach((p) => {
      prevMap[p.candidate_id] = p.vote_share;
    });
  }

  // Build area chart data
  const allCandidateIds = new Set<string>();
  history.forEach((h) => h.predictions?.forEach((p) => allCandidateIds.add(p.candidate_id)));

  const areaData = history
    .map((h) => {
      const point: Record<string, number | string> = { date: h.date };
      h.predictions?.forEach((p) => {
        point[p.candidate_id] = +p.vote_share.toFixed(2);
      });
      return point;
    })
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const candidateIds = Array.from(allCandidateIds);

  return (
    <div className="space-y-0">
      <RedesSocialesTabNav />
      <div className="px-4 pb-6 space-y-6 animate-[fade-in-up_0.4s_ease-out]">
        {/* Header */}
        <div>
          <h1 className="text-xl font-black text-campaign-text dark:text-white">Prediccion Electoral</h1>
          <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1">
            Nowcasting electoral basado en redes sociales y encuestas
          </p>
        </div>

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-48 bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] animate-pulse" />
            ))}
          </div>
        ) : !latest ? (
          <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-12 text-center">
            <Target className="mx-auto mb-3 text-campaign-text-sec dark:text-slate-500" size={32} />
            <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos</p>
          </div>
        ) : (
          <>
            {/* Section 1: Ranking Electoral */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-campaign-text dark:text-white">Ranking Electoral</h2>
                <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                  {latest.date}
                </span>
              </div>
              <div className="space-y-3">
                {predictions.map((p, idx) => {
                  const change = prevMap[p.candidate_id] !== undefined
                    ? +(p.vote_share - prevMap[p.candidate_id]).toFixed(2)
                    : null;
                  return (
                    <div key={p.candidate_id} className="flex items-center gap-3">
                      <span className="w-5 text-xs font-mono text-campaign-text-sec dark:text-slate-500 text-right">
                        {idx + 1}
                      </span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: CANDIDATE_COLORS[p.candidate_id] || "#3182CE" }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-semibold text-campaign-text dark:text-white truncate">
                            {p.candidate_name || p.candidate_id.replace(/_/g, " ")}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-campaign-text dark:text-white">
                              {p.vote_share.toFixed(1)}%
                            </span>
                            {change !== null && (
                              <span
                                className={`flex items-center gap-0.5 text-[10px] font-bold ${
                                  change > 0
                                    ? "text-green-500"
                                    : change < 0
                                    ? "text-red-500"
                                    : "text-gray-400"
                                }`}
                              >
                                {change > 0 ? (
                                  <TrendingUp size={10} />
                                ) : change < 0 ? (
                                  <TrendingDown size={10} />
                                ) : (
                                  <Minus size={10} />
                                )}
                                {change > 0 ? "+" : ""}
                                {change.toFixed(1)}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="w-full h-2 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.min(p.vote_share * 2, 100)}%`,
                              backgroundColor: CANDIDATE_COLORS[p.candidate_id] || "#3182CE",
                            }}
                          />
                        </div>
                        <div className="flex items-center justify-between mt-0.5">
                          <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                            IC: {p.confidence_low.toFixed(1)}% - {p.confidence_high.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 2: Trend Chart */}
            {areaData.length > 1 && (
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
                <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">
                  Tendencia Electoral
                </h2>
                <ResponsiveContainer width="100%" height={380}>
                  <AreaChart data={areaData} margin={{ left: 10, right: 10, top: 5, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e3054" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: "#718096" }}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#718096" }}
                      tickFormatter={(v) => v + "%"}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#162036",
                        border: "1px solid #1e3054",
                        borderRadius: "12px",
                        fontSize: "12px",
                        color: "#fff",
                      }}
                      formatter={(value, name) => [
                        Number(value).toFixed(1) + "%",
                        String(name).replace(/_/g, " "),
                      ]}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: "10px" }}
                      formatter={(value) => value.replace(/_/g, " ")}
                    />
                    {candidateIds.map((cid) => (
                      <Area
                        key={cid}
                        type="monotone"
                        dataKey={cid}
                        stroke={CANDIDATE_COLORS[cid] || "#3182CE"}
                        fill={CANDIDATE_COLORS[cid] || "#3182CE"}
                        fillOpacity={0.08}
                        strokeWidth={2}
                        dot={false}
                      />
                    ))}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Section 3: Model Info */}
            {(modelInfo || latest.model_version) && (
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Info size={14} className="text-campaign-primary" />
                  <h2 className="text-sm font-bold text-campaign-text dark:text-white">Modelo</h2>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-campaign-text-sec dark:text-slate-500">Version</span>
                    <p className="font-semibold text-campaign-text dark:text-white mt-0.5">
                      {latest.model_version || (modelInfo?.model_version as string) || "N/A"}
                    </p>
                  </div>
                  {modelInfo?.training_samples !== undefined && (
                    <div>
                      <span className="text-campaign-text-sec dark:text-slate-500">Training Samples</span>
                      <p className="font-semibold text-campaign-text dark:text-white mt-0.5">
                        {fmt(modelInfo.training_samples as number)}
                      </p>
                    </div>
                  )}
                  {latest.polling_anchor && (
                    <>
                      <div>
                        <span className="text-campaign-text-sec dark:text-slate-500">Polling Source</span>
                        <p className="font-semibold text-campaign-text dark:text-white mt-0.5">
                          {latest.polling_anchor.source || "N/A"}
                        </p>
                      </div>
                      <div>
                        <span className="text-campaign-text-sec dark:text-slate-500">Blend Ratio</span>
                        <p className="font-semibold text-campaign-text dark:text-white mt-0.5">
                          {(latest.polling_anchor.blend_ratio * 100).toFixed(0)}%
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
