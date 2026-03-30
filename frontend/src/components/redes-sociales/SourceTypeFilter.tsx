"use client";

import { Globe, Newspaper, Share2 } from "lucide-react";

const SOURCE_TYPES = [
  { key: "all" as const, label: "Todo", icon: Globe },
  { key: "social" as const, label: "Redes Sociales", icon: Share2 },
  { key: "news" as const, label: "Noticias", icon: Newspaper },
];

const NEWS_SOURCE_LABELS: Record<string, string> = {
  eltiempo: "El Tiempo",
  semana: "Semana",
  elespectador: "El Espectador",
  rcnradio: "RCN Radio",
  caracol: "Caracol",
  bluradio: "Blu Radio",
  wradio: "W Radio",
  google_news: "Google News",
  unknown: "Otros",
};

interface SourceTypeFilterProps {
  sourceType: "all" | "social" | "news";
  onSourceTypeChange: (st: "all" | "social" | "news") => void;
  selectedNewspaper: string;
  onNewspaperChange: (ns: string) => void;
  newspapers: Record<string, number>;
}

export function SourceTypeFilter({
  sourceType,
  onSourceTypeChange,
  selectedNewspaper,
  onNewspaperChange,
  newspapers,
}: SourceTypeFilterProps) {
  return (
    <div className="space-y-2">
      {/* Source type toggle */}
      <div className="flex flex-wrap gap-2">
        {SOURCE_TYPES.map((st) => {
          const isActive = sourceType === st.key;
          const Icon = st.icon;
          return (
            <button
              key={st.key}
              onClick={() => onSourceTypeChange(st.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 ${
                isActive
                  ? "bg-campaign-primary/10 border-campaign-primary/30 text-campaign-primary dark:text-[#4A7AE5] shadow-sm"
                  : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500 hover:border-gray-300 dark:hover:border-[#2a4070]"
              }`}
            >
              <Icon size={14} />
              <span>{st.label}</span>
            </button>
          );
        })}
      </div>

      {/* Newspaper filter (visible only when news is selected) */}
      {sourceType === "news" && Object.keys(newspapers).length > 0 && (
        <div className="flex flex-wrap gap-1.5 pl-1">
          <button
            onClick={() => onNewspaperChange("all")}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all duration-200 ${
              selectedNewspaper === "all"
                ? "bg-violet-500/10 border-violet-500/30 text-violet-500"
                : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500"
            }`}
          >
            Todos
          </button>
          {Object.entries(newspapers)
            .sort(([, a], [, b]) => b - a)
            .map(([ns, count]) => {
              const isActive = selectedNewspaper === ns;
              const label = NEWS_SOURCE_LABELS[ns] || ns;
              return (
                <button
                  key={ns}
                  onClick={() => onNewspaperChange(ns)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all duration-200 ${
                    isActive
                      ? "bg-violet-500/10 border-violet-500/30 text-violet-500"
                      : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500"
                  }`}
                >
                  <span>{label}</span>
                  <span className={`px-1 py-0.5 rounded-full text-[9px] font-black leading-none ${
                    isActive ? "bg-violet-500/20" : "bg-gray-100 dark:bg-[#1e3054]"
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
