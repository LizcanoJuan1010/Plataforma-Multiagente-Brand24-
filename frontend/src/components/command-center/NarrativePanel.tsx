"use client";

import { useState } from "react";
import { MessageSquare, Hash, Cloud, Megaphone } from "lucide-react";
import { WordCloud } from "@/components/redes-sociales/WordCloud";
import { TrendingHashtags } from "@/components/redes-sociales/TrendingHashtags";
import { TopInfluencers } from "@/components/redes-sociales/TopInfluencers";
import { PopularMentions } from "@/components/redes-sociales/PopularMentions";

const TABS = [
  { id: "topics", label: "Temas", icon: Cloud },
  { id: "hashtags", label: "Hashtags", icon: Hash },
  { id: "actors", label: "Actores", icon: Megaphone },
  { id: "posts", label: "Publicaciones", icon: MessageSquare },
];

export function NarrativePanel({ data, drill }: { data: any; drill: (p: Record<string, string>) => void }) {
  const [tab, setTab] = useState("topics");
  const {
    wordCloud, hashtags, topMentions, loading,
    influencers, influencerTotal, influencerPage, influencerPages, setInfluencerPage,
  } = data;

  return (
    <div className="bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl p-5">
      <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
        <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
          <MessageSquare size={15} className="text-[#4A7AE5]" /> Conversación pública
        </h3>
        <div className="flex items-center gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  tab === t.id ? "bg-[#4A7AE5] text-white" : "text-slate-400 hover:text-slate-700 dark:hover:text-white"
                }`}
              >
                <Icon size={13} /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "topics" && (
        <WordCloud words={wordCloud} onWordClick={(w: string) => drill({ q: w })} />
      )}
      {tab === "hashtags" && (
        <TrendingHashtags hashtags={hashtags} loading={loading} onHashtagClick={(h: string) => drill({ hashtag: h.replace(/^#/, "") })} />
      )}
      {tab === "actors" && (
        <TopInfluencers
          influencers={influencers}
          total={influencerTotal}
          page={influencerPage}
          pages={influencerPages}
          onPageChange={setInfluencerPage}
          loading={loading}
          onInfluencerClick={(inf: any) => drill({ author: inf.author, platform: inf.platform })}
        />
      )}
      {tab === "posts" && (
        <PopularMentions mentions={topMentions} loading={loading} />
      )}
    </div>
  );
}
