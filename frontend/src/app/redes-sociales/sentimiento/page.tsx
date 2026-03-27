"use client";

import { useEffect, useState } from "react";
import { SentimentDonut, PlatformBar, SentimentTrend } from "@/components/redes-sociales/SentimentChart";
import type { SocialComment, SentimentAggregate } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function SentimientoPage() {
  const [comments, setComments] = useState<SocialComment[]>([]);
  const [history, setHistory] = useState<SentimentAggregate[]>([]);

  useEffect(() => {
    fetch(`${PALOMA_OS_URL}/api/social/comments?days=30&limit=500`)
      .then((r) => r.json())
      .then((data) => setComments(Array.isArray(data) ? data : []))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/social/sentiment?days=30`)
      .then((r) => r.json())
      .then((data) => setHistory(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  const pos = comments.filter((c) => c.sentiment === "positive").length;
  const neg = comments.filter((c) => c.sentiment === "negative").length;
  const neu = comments.filter((c) => c.sentiment === "neutral").length;

  // Agrupar por plataforma
  const byPlatform: Record<string, { positive: number; negative: number; neutral: number }> = {};
  for (const c of comments) {
    const p = c.platform;
    if (!byPlatform[p]) byPlatform[p] = { positive: 0, negative: 0, neutral: 0 };
    byPlatform[p][c.sentiment]++;
  }
  const platformData = Object.entries(byPlatform).map(([platform, counts]) => ({
    platform: platform.charAt(0).toUpperCase() + platform.slice(1),
    ...counts,
  }));

  // Top comentarios positivos y negativos
  const topPositive = comments
    .filter((c) => c.sentiment === "positive")
    .sort((a, b) => b.sentiment_score - a.sentiment_score)
    .slice(0, 5);
  const topNegative = comments
    .filter((c) => c.sentiment === "negative")
    .sort((a, b) => b.sentiment_score - a.sentiment_score)
    .slice(0, 5);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          Analisis de Sentimiento
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Distribucion y tendencias del sentimiento publico
        </p>
      </div>

      {/* Charts grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Donut */}
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
            Distribucion General
          </h3>
          <SentimentDonut positive={pos} negative={neg} neutral={neu} />
          <div className="grid grid-cols-3 gap-2 mt-4">
            <div className="text-center">
              <span className="text-lg font-black text-emerald-400">{pos}</span>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">Positivos</p>
            </div>
            <div className="text-center">
              <span className="text-lg font-black text-red-400">{neg}</span>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">Negativos</p>
            </div>
            <div className="text-center">
              <span className="text-lg font-black text-gray-400">{neu}</span>
              <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">Neutros</p>
            </div>
          </div>
        </div>

        {/* Platform bar chart */}
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
            Por Plataforma
          </h3>
          <PlatformBar data={platformData} />
        </div>
      </div>

      {/* Sentiment trend over time */}
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500 mb-4">
          Tendencia de Sentimiento (30 dias)
        </h3>
        <SentimentTrend data={history} />
      </div>

      {/* Top comments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-emerald-400/60 mb-4">
            Top Comentarios Positivos
          </h3>
          {topPositive.length === 0 ? (
            <p className="text-xs text-campaign-text-sec dark:text-slate-500">Sin datos</p>
          ) : (
            <div className="space-y-3">
              {topPositive.map((c, idx) => (
                <div key={`pos-${c.id}-${idx}`} className="text-xs">
                  <span className="font-bold text-campaign-text dark:text-slate-300">@{c.author}</span>
                  <span className="text-campaign-text-sec dark:text-slate-500 ml-2">[{c.platform}]</span>
                  <p className="text-campaign-text dark:text-slate-400 mt-0.5 line-clamp-2">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-red-400/60 mb-4">
            Top Comentarios Negativos
          </h3>
          {topNegative.length === 0 ? (
            <p className="text-xs text-campaign-text-sec dark:text-slate-500">Sin datos</p>
          ) : (
            <div className="space-y-3">
              {topNegative.map((c, idx) => (
                <div key={`neg-${c.id}-${idx}`} className="text-xs">
                  <span className="font-bold text-campaign-text dark:text-slate-300">@{c.author}</span>
                  <span className="text-campaign-text-sec dark:text-slate-500 ml-2">[{c.platform}]</span>
                  <p className="text-campaign-text dark:text-slate-400 mt-0.5 line-clamp-2">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
