"use client";

import { useCallback, useEffect, useState } from "react";
import { CandidateSelector } from "@/components/redes-sociales/CandidateSelector";
import { MentionsReachChart } from "@/components/redes-sociales/MentionsReachChart";
import { OverviewMetricsPanel } from "@/components/redes-sociales/OverviewMetricsPanel";
import { PresenceScoreGauge } from "@/components/redes-sociales/PresenceScoreGauge";
import { SentimentGauge } from "@/components/redes-sociales/SentimentGauge";
import { WordCloud } from "@/components/redes-sociales/WordCloud";
import { TrendingHashtags } from "@/components/redes-sociales/TrendingHashtags";
import { PopularMentions } from "@/components/redes-sociales/PopularMentions";
import type {
  MentionsReachPoint,
  OverviewMetrics,
  PresenceScorePoint,
  WordCloudItem,
  HashtagTrend,
  SocialComment,
} from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const ALL_CANDIDATES: Record<string, string> = {
  paloma_valencia: "Paloma Valencia", clara_lopez: "Clara Lopez",
  oscar_lizcano: "Oscar Lizcano", raul_botero: "Raul Botero",
  miguel_uribe: "Miguel Uribe", sondra_macollins: "Sondra Macollins",
  ivan_cepeda: "Ivan Cepeda", abelardo_espriella: "Abelardo Espriella",
  claudia_lopez: "Claudia Lopez", sergio_fajardo: "Sergio Fajardo",
  roy_barreras: "Roy Barreras", pipe_cordoba: "Pipe Cordoba",
};

export default function VisionGeneralPage() {
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);

  // Data state
  const [overview, setOverview] = useState<OverviewMetrics | null>(null);
  const [mentionsReach, setMentionsReach] = useState<MentionsReachPoint[]>([]);
  const [presenceHistory, setPresenceHistory] = useState<PresenceScorePoint[]>([]);
  const [words, setWords] = useState<WordCloudItem[]>([]);
  const [hashtags, setHashtags] = useState<HashtagTrend[]>([]);
  const [topMentions, setTopMentions] = useState<SocialComment[]>([]);

  const candidateParam = selectedCandidates.length === 1 ? selectedCandidates[0] : "all";

  const fetchData = useCallback(async () => {
    setLoading(true);
    const base = PALOMA_OS_URL;
    const q = `candidate=${candidateParam}&days=${days}`;

    try {
      const [ovRes, mrRes, psRes, wcRes, htRes, tmRes] = await Promise.allSettled([
        fetch(`${base}/api/social/overview?${q}`).then((r) => r.json()),
        fetch(`${base}/api/social/mentions-reach?${q}`).then((r) => r.json()),
        fetch(`${base}/api/social/presence-score?candidate=${candidateParam}&days=30`).then((r) => r.json()),
        fetch(`${base}/api/social/wordcloud?${q}&limit=80`).then((r) => r.json()),
        fetch(`${base}/api/social/hashtags?${q}&limit=20`).then((r) => r.json()),
        fetch(`${base}/api/social/top-mentions?${q}&limit=10`).then((r) => r.json()),
      ]);

      if (ovRes.status === "fulfilled") setOverview(ovRes.value);
      if (mrRes.status === "fulfilled") setMentionsReach(mrRes.value);
      if (psRes.status === "fulfilled") setPresenceHistory(Array.isArray(psRes.value) ? psRes.value : []);
      if (wcRes.status === "fulfilled") setWords(Array.isArray(wcRes.value) ? wcRes.value : []);
      if (htRes.status === "fulfilled") setHashtags(Array.isArray(htRes.value) ? htRes.value : []);
      if (tmRes.status === "fulfilled") setTopMentions(Array.isArray(tmRes.value) ? tmRes.value : []);
    } catch (e) {
      console.error("Error fetching vision general data:", e);
    } finally {
      setLoading(false);
    }
  }, [candidateParam, days]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Auto-refresh every 5 minutes
  useEffect(() => {
    const id = setInterval(fetchData, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [fetchData]);

  const currentScore = presenceHistory.length > 0 ? presenceHistory[0].score : (overview?.presence_score ?? 0);

  // Sentiment data from overview
  const positive = overview?.positive_count ?? 0;
  const negative = overview?.negative_count ?? 0;
  const neutral = (overview?.total_mentions ?? 0) - positive - negative;

  return (
    <div className="space-y-6">
      {/* Header + filters */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-xl font-black text-campaign-text dark:text-white">
          Vision General
        </h1>
        <div className="flex items-center gap-2">
          {[7, 14, 30].map((d) => (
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
      <CandidateSelector
        candidates={ALL_CANDIDATES}
        selected={selectedCandidates}
        onToggle={(id) =>
          setSelectedCandidates((prev) =>
            prev.includes(id) ? prev.filter((c) => c !== id) : [id]
          )
        }
      />

      {/* Overview metrics */}
      <OverviewMetricsPanel data={overview} loading={loading} />

      {/* Mentions & Reach chart */}
      <MentionsReachChart data={mentionsReach} loading={loading} />

      {/* Sentiment gauge + Presence score - 2 columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <SentimentGauge positive={positive} negative={negative} neutral={neutral} />
        <PresenceScoreGauge
          score={currentScore}
          history={presenceHistory}
          loading={loading}
        />
      </div>

      {/* Word cloud + Trending hashtags - 2 columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <WordCloud words={words} loading={loading} />
        <TrendingHashtags hashtags={hashtags} loading={loading} />
      </div>

      {/* Popular mentions */}
      <PopularMentions mentions={topMentions} loading={loading} />
    </div>
  );
}
