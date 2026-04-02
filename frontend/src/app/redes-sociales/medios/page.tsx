"use client";

import { useCallback, useEffect, useState } from "react";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";
import type { MediaAnalysis, AgendaCorrelation, MediaCandidateData } from "@/types/social-media";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Newspaper, Clock, ArrowRight } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const CANDIDATE_COLORS: Record<string, string> = {
  clara_lopez: "#E53E3E", oscar_lizcano: "#DD6B20", raul_botero: "#D69E2E",
  miguel_uribe: "#38A169", sondra_macollins: "#319795", ivan_cepeda: "#3182CE",
  abelardo_espriella: "#5A67D8", claudia_lopez: "#805AD5", paloma_valencia: "#D53F8C",
  sergio_fajardo: "#718096", roy_barreras: "#E53E3E", pipe_cordoba: "#2D3748",
};

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

function agendaBadge(origin: string) {
  switch (origin) {
    case "social_first":
      return { label: "Social First", cls: "bg-green-500/10 text-green-500" };
    case "media_first":
      return { label: "Media First", cls: "bg-blue-500/10 text-blue-500" };
    default:
      return { label: "Simultaneous", cls: "bg-gray-500/10 text-gray-400" };
  }
}

export default function MediosPage() {
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [mediaData, setMediaData] = useState<MediaAnalysis[]>([]);
  const [correlations, setCorrelations] = useState<AgendaCorrelation[]>([]);
  const [loading, setLoading] = useState(true);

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

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [mediaRes, agendaRes] = await Promise.all([
        fetch(`${PALOMA_OS_URL}/api/social/media-coverage?days=${days}`),
        fetch(`${PALOMA_OS_URL}/api/social/agenda-setting?days=${days}`),
      ]);
      const mediaJson = await mediaRes.json();
      const agendaJson = await agendaRes.json();
      setMediaData(Array.isArray(mediaJson) ? mediaJson : mediaJson.data || []);
      setCorrelations(Array.isArray(agendaJson) ? agendaJson : agendaJson.correlations || []);
    } catch (e) {
      console.error("Error fetching media data:", e);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Compute average share of voice across all days
  const sovMap: Record<string, { total: number; count: number }> = {};
  mediaData.forEach((d) => {
    if (!d.candidates) return;
    Object.entries(d.candidates).forEach(([cid, cdata]) => {
      if (!sovMap[cid]) sovMap[cid] = { total: 0, count: 0 };
      sovMap[cid].total += cdata.share_of_voice;
      sovMap[cid].count += 1;
    });
  });
  const sovChart = Object.entries(sovMap)
    .map(([cid, v]) => ({
      name: candidates[cid] || cid.replace(/_/g, " "),
      value: +(v.total / v.count).toFixed(1),
      fill: CANDIDATE_COLORS[cid] || "#3182CE",
      candidate_id: cid,
    }))
    .sort((a, b) => b.value - a.value);

  // Latest media data for source breakdown
  const latestMedia = mediaData.length > 0 ? mediaData[mediaData.length - 1] : null;
  const candidateSourceData = latestMedia?.candidates
    ? Object.entries(latestMedia.candidates).map(([cid, cdata]) => ({
        candidate_id: cid,
        label: cdata.label || candidates[cid] || cid.replace(/_/g, " "),
        by_source: cdata.by_source || {},
      }))
    : [];

  return (
    <div className="space-y-0">
      <RedesSocialesTabNav />
      <div className="px-4 pb-6 space-y-6 animate-[fade-in-up_0.4s_ease-out]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-campaign-text dark:text-white">Medios</h1>
            <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1">
              Analisis de cobertura mediatica de candidatos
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

        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-48 bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* Section 1: Share of Voice */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
              <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">Share of Voice</h2>
              {sovChart.length === 0 ? (
                <div className="h-[200px] flex items-center justify-center">
                  <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(250, sovChart.length * 44)}>
                  <BarChart data={sovChart} layout="vertical" margin={{ left: 120, right: 30, top: 5, bottom: 5 }}>
                    <XAxis
                      type="number"
                      tickFormatter={(v) => v + "%"}
                      tick={{ fontSize: 11, fill: "#718096" }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      tick={{ fontSize: 11, fill: "#718096" }}
                    />
                    <Tooltip
                      formatter={(value: number) => value.toFixed(1) + "%"}
                      contentStyle={{
                        backgroundColor: "#162036",
                        border: "1px solid #1e3054",
                        borderRadius: "12px",
                        fontSize: "12px",
                        color: "#fff",
                      }}
                    />
                    <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={24}>
                      {sovChart.map((entry) => (
                        <rect key={entry.candidate_id} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            {/* Section 2: Agenda Setting */}
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
              <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">Agenda Setting</h2>
              {correlations.length === 0 ? (
                <div className="h-[100px] flex items-center justify-center">
                  <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {correlations.map((c) => {
                    const badge = agendaBadge(c.agenda_origin);
                    return (
                      <div
                        key={c.candidate_id}
                        className="p-4 rounded-xl border border-gray-100 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729]"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full"
                              style={{ backgroundColor: CANDIDATE_COLORS[c.candidate_id] || "#3182CE" }}
                            />
                            <span className="text-sm font-semibold text-campaign-text dark:text-white">
                              {candidates[c.candidate_id] || c.candidate_id.replace(/_/g, " ")}
                            </span>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-campaign-text-sec dark:text-slate-400">
                          <span className="flex items-center gap-1">
                            <Clock size={12} /> {c.lag_hours.toFixed(1)}h lag
                          </span>
                          <span className="flex items-center gap-1">
                            <ArrowRight size={12} /> {(c.max_correlation * 100).toFixed(0)}% corr
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 3: Coverage by Source */}
            {candidateSourceData.length > 0 && (
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
                <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">
                  Cobertura por Fuente
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {candidateSourceData.map((c) => {
                    const sources = Object.entries(c.by_source).sort((a, b) => b[1] - a[1]);
                    const maxVal = sources.length > 0 ? sources[0][1] : 1;
                    return (
                      <div
                        key={c.candidate_id}
                        className="p-4 rounded-xl border border-gray-100 dark:border-[#1e3054] bg-gray-50 dark:bg-[#0f1729]"
                      >
                        <div className="flex items-center gap-2 mb-3">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: CANDIDATE_COLORS[c.candidate_id] || "#3182CE" }}
                          />
                          <span className="text-sm font-semibold text-campaign-text dark:text-white">
                            {c.label}
                          </span>
                        </div>
                        {sources.length === 0 ? (
                          <p className="text-xs text-campaign-text-sec dark:text-slate-500">Sin fuentes</p>
                        ) : (
                          <div className="space-y-2">
                            {sources.slice(0, 5).map(([src, count]) => (
                              <div key={src}>
                                <div className="flex items-center justify-between text-xs mb-0.5">
                                  <span className="text-campaign-text-sec dark:text-slate-400 truncate max-w-[120px]">
                                    {src}
                                  </span>
                                  <span className="text-campaign-text dark:text-white font-medium">{fmt(count)}</span>
                                </div>
                                <div className="w-full h-1.5 bg-gray-200 dark:bg-[#1e3054] rounded-full overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${(count / maxVal) * 100}%`,
                                      backgroundColor: CANDIDATE_COLORS[c.candidate_id] || "#3182CE",
                                    }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
