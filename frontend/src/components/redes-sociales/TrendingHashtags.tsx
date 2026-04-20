"use client";

import { ExternalLink } from "lucide-react";
import type { HashtagTrend } from "@/types/social-media";

interface TrendingHashtagsProps {
  hashtags: HashtagTrend[];
  loading?: boolean;
  onHashtagClick?: (hashtag: string) => void;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function TrendingHashtags({ hashtags, loading, onHashtagClick }: TrendingHashtagsProps) {
  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-6 bg-gray-200 dark:bg-slate-700 rounded" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <h3 className="text-base font-bold text-campaign-text dark:text-white mb-4">
        Hashtags de tendencia
      </h3>

      {hashtags.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-sm text-campaign-text-sec dark:text-slate-500">
          Sin datos
        </div>
      ) : (
        <div className="space-y-0">
          {/* Header */}
          <div className="flex items-center justify-between px-2 py-1.5 border-b border-gray-100 dark:border-[#1e3054]">
            <span className="text-xs font-semibold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">
              Hashtag
            </span>
            <span className="text-xs font-semibold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">
              Menciones
            </span>
          </div>

          {hashtags.map((tag) => {
            const isClickable = Boolean(onHashtagClick);
            const RowTag = isClickable ? "button" : "div";
            return (
              <RowTag
                key={tag.hashtag}
                onClick={isClickable ? () => onHashtagClick?.(tag.hashtag) : undefined}
                className={`w-full flex items-center justify-between px-2 py-2.5 border-b border-gray-50 dark:border-[#1e3054]/50 transition-colors text-left ${
                  isClickable ? "cursor-pointer hover:bg-campaign-primary/10" : "hover:bg-gray-50 dark:hover:bg-[#0f1729]"
                }`}
                title={isClickable ? `Ver menciones con ${tag.hashtag}` : undefined}
              >
                <span className="text-sm font-medium text-campaign-text dark:text-slate-300">
                  {tag.hashtag}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-campaign-text dark:text-white">
                    {formatCount(tag.count)}
                  </span>
                  <a
                    href={`https://x.com/search?q=${encodeURIComponent(tag.hashtag)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="text-campaign-text-sec dark:text-slate-500 hover:text-campaign-primary transition-colors"
                  >
                    <ExternalLink size={12} />
                  </a>
                </div>
              </RowTag>
            );
          })}
        </div>
      )}
    </div>
  );
}
