"use client";

import { useCallback, useEffect, useState } from "react";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";
import { CandidateSelector } from "@/components/redes-sociales/CandidateSelector";
import type { InfluencerScore, InfluencerScoresResponse } from "@/types/social-media";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const CANDIDATE_COLORS: Record<string, string> = {
  clara_lopez: "#E53E3E", oscar_lizcano: "#DD6B20", raul_botero: "#D69E2E",
  miguel_uribe: "#38A169", sondra_macollins: "#319795", ivan_cepeda: "#3182CE",
  abelardo_espriella: "#5A67D8", claudia_lopez: "#805AD5", paloma_valencia: "#D53F8C",
  sergio_fajardo: "#718096", roy_barreras: "#E53E3E", pipe_cordoba: "#2D3748",
};

const PLATFORM_ICONS: Record<string, string> = {
  twitter: "X", instagram: "IG", facebook: "FB", tiktok: "TT",
  youtube: "YT", linkedin: "LI", blog: "BL", forum: "FO", news: "NW", unknown: "?",
};

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

export default function InfluencersPage() {
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<"score" | "engagement" | "reach" | "mentions">("score");
  const [loading, setLoading] = useState(true);

  const [influencers, setInfluencers] = useState<InfluencerScore[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);

  const candidateParam = selectedCandidates.length === 1 ? selectedCandidates[0] : "all";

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

  const fetchInfluencers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `${PALOMA_OS_URL}/api/social/influencer-scores?candidate=${candidateParam}&days=${days}&limit=20&page=${page}&sort_by=${sortBy}`
      );
      const data: InfluencerScoresResponse = await res.json();
      setInfluencers(data.influencers || []);
      setTotal(data.total || 0);
      setPages(data.pages || 1);
    } catch (e) {
      console.error("Error fetching influencers:", e);
    } finally {
      setLoading(false);
    }
  }, [candidateParam, days, page, sortBy]);

  useEffect(() => {
    fetchInfluencers();
  }, [fetchInfluencers]);

  useEffect(() => {
    setPage(1);
  }, [candidateParam, days, sortBy]);

  const scoreColor = (s: number) => (s >= 70 ? "#38A169" : s >= 40 ? "#D69E2E" : "#E53E3E");
  const sentimentDot = (s: number) =>
    s > 0.1 ? "bg-green-500" : s < -0.1 ? "bg-red-500" : "bg-gray-400";

  return (
    <div className="space-y-0">
      <RedesSocialesTabNav />
      <div className="px-4 pb-6 space-y-6 animate-[fade-in-up_0.4s_ease-out]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-campaign-text dark:text-white">Influencers</h1>
            <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1">
              Cuentas con mayor alcance que mencionan candidatos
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

        {/* Candidate filter */}
        {Object.keys(candidates).length > 0 && (
          <CandidateSelector
            candidates={candidates}
            selected={selectedCandidates}
            onToggle={(id) =>
              setSelectedCandidates((prev) =>
                prev.includes(id) ? prev.filter((c) => c !== id) : [id]
              )
            }
          />
        )}

        {/* Sort + count */}
        <div className="flex items-center justify-between">
          <div className="text-sm text-campaign-text-sec dark:text-slate-500">
            {total} perfiles encontrados
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-[#1e3054] bg-white dark:bg-[#162036] text-campaign-text dark:text-white"
          >
            <option value="score">Score</option>
            <option value="engagement">Engagement</option>
            <option value="reach">Alcance</option>
            <option value="mentions">Menciones</option>
          </select>
        </div>

        {/* Table */}
        <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
          {loading ? (
            <div className="p-8 space-y-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-12 bg-gray-100 dark:bg-[#1e3054] rounded-lg animate-pulse" />
              ))}
            </div>
          ) : influencers.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="mx-auto mb-3 text-campaign-text-sec dark:text-slate-500" size={32} />
              <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-campaign-text-sec dark:text-slate-500 border-b border-gray-100 dark:border-[#1e3054]">
                    <th className="px-4 py-3 font-medium">#</th>
                    <th className="px-4 py-3 font-medium">Perfil</th>
                    <th className="px-4 py-3 font-medium">Score</th>
                    <th className="px-4 py-3 font-medium">Menciones</th>
                    <th className="px-4 py-3 font-medium">Engagement</th>
                    <th className="px-4 py-3 font-medium">Reach</th>
                    <th className="px-4 py-3 font-medium">Followers</th>
                    <th className="px-4 py-3 font-medium">Sentiment</th>
                  </tr>
                </thead>
                <tbody>
                  {influencers.map((inf, idx) => (
                    <tr
                      key={`${inf.author}-${inf.candidate_id}`}
                      className="border-b border-gray-50 dark:border-[#1e3054]/50 hover:bg-gray-50 dark:hover:bg-[#1a2844] transition-colors"
                    >
                      <td className="px-4 py-3 text-campaign-text-sec dark:text-slate-500 font-mono text-xs">
                        {(page - 1) * 20 + idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-campaign-text dark:text-white truncate max-w-[180px]">
                            {inf.author}
                          </span>
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: CANDIDATE_COLORS[inf.candidate_id] ? CANDIDATE_COLORS[inf.candidate_id] + "20" : "#3182CE20",
                              color: CANDIDATE_COLORS[inf.candidate_id] || "#3182CE",
                            }}
                          >
                            {PLATFORM_ICONS[inf.primary_platform] || inf.primary_platform}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 bg-gray-100 dark:bg-[#0f1729] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.min(inf.score, 100)}%`,
                                backgroundColor: scoreColor(inf.score),
                              }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-campaign-text dark:text-white w-8">
                            {Math.round(inf.score)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-campaign-text dark:text-slate-300">{fmt(inf.mention_count)}</td>
                      <td className="px-4 py-3 text-campaign-text dark:text-slate-300">{fmt(inf.total_engagement)}</td>
                      <td className="px-4 py-3 text-campaign-text dark:text-slate-300">{fmt(inf.total_reach)}</td>
                      <td className="px-4 py-3 text-campaign-text dark:text-slate-300">{fmt(inf.follower_count)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block w-2.5 h-2.5 rounded-full ${sentimentDot(inf.avg_sentiment)}`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="p-2 rounded-lg bg-gray-100 dark:bg-[#1e3054] text-campaign-text-sec dark:text-slate-400 disabled:opacity-30 hover:bg-gray-200 dark:hover:bg-[#2a3f6a] transition-colors"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-xs text-campaign-text-sec dark:text-slate-400">
              {page} / {pages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pages, p + 1))}
              disabled={page === pages}
              className="p-2 rounded-lg bg-gray-100 dark:bg-[#1e3054] text-campaign-text-sec dark:text-slate-400 disabled:opacity-30 hover:bg-gray-200 dark:hover:bg-[#2a3f6a] transition-colors"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
