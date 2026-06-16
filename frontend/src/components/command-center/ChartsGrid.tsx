"use client";

import { useState } from "react";
import { BarChart3, TrendingUp, Globe, Gauge } from "lucide-react";
import { MentionsReachChart } from "@/components/redes-sociales/MentionsReachChart";
import { SentimentDonut, PlatformBar } from "@/components/redes-sociales/SentimentChart";
import { SentimentGauge } from "@/components/redes-sociales/SentimentGauge";
import { PresenceScoreGauge } from "@/components/redes-sociales/PresenceScoreGauge";

const PLATFORM_LABELS: Record<string, string> = {
  twitter: "X (Twitter)", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook",
  youtube: "YouTube", linkedin: "LinkedIn", news: "Noticias", blog: "Blog", forum: "Foros", unknown: "Otros",
};

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n ?? 0);
}

const TABS = [
  { id: "trend", label: "Tendencia", icon: TrendingUp },
  { id: "sentiment", label: "Sentimiento", icon: BarChart3 },
  { id: "channels", label: "Canales", icon: Globe },
  { id: "presence", label: "Presencia", icon: Gauge },
];

export function ChartsGrid({ data, drill }: { data: any; drill: (p: Record<string, string>) => void }) {
  const [tab, setTab] = useState("trend");
  const { mentionsReach, sentiment, platformSentiment, sites, presenceHistory, overview, loading } = data;

  return (
    <div className="bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl p-5">
      <div className="flex items-center gap-1 mb-4 overflow-x-auto">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                tab === t.id ? "bg-[#4A7AE5] text-white" : "text-slate-400 hover:text-slate-700 dark:hover:text-white"
              }`}
            >
              <Icon size={13} /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === "trend" && (
        <MentionsReachChart data={mentionsReach} loading={loading} onPointClick={(pt: any) => drill({ date: String(pt.date || "").slice(0, 10) })} />
      )}

      {tab === "sentiment" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Por categoría</p>
            <SentimentDonut positive={sentiment.positive} negative={sentiment.negative} neutral={sentiment.neutral} onSliceClick={(s: string) => drill({ sentiment: s })} />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Por canal</p>
            <PlatformBar data={platformSentiment} onBarClick={(platform: string, sent?: string) => drill({ platform: platform.toLowerCase(), sentiment: sent || "" })} />
          </div>
        </div>
      )}

      {tab === "channels" && (
        <div className="space-y-1">
          {sites.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">Sin datos de canales</p>
          ) : (
            sites.slice(0, 10).map((s: any) => (
              <button
                key={s.platform}
                onClick={() => drill({ platform: s.platform })}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-[#4A7AE5]/10 transition-colors"
              >
                <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{PLATFORM_LABELS[s.platform] || s.platform}</span>
                <span className="text-sm font-black text-slate-900 dark:text-white">{fmt(s.count)}</span>
              </button>
            ))
          )}
        </div>
      )}

      {tab === "presence" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Presence score</p>
            <PresenceScoreGauge
              score={presenceHistory.length > 0 ? presenceHistory[0].score : (overview?.presence_score ?? 0)}
              history={presenceHistory}
              loading={loading}
            />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Desglose de sentimiento</p>
            <SentimentGauge positive={sentiment.positive} negative={sentiment.negative} neutral={sentiment.neutral} />
          </div>
        </div>
      )}
    </div>
  );
}
