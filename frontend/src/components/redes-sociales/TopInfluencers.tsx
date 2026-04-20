"use client";

import { ExternalLink, Users } from "lucide-react";
import type { TopInfluencer } from "@/types/social-media";

interface TopInfluencersProps {
  influencers: TopInfluencer[];
  total: number;
  page: number;
  pages: number;
  onPageChange?: (page: number) => void;
  loading?: boolean;
  onInfluencerClick?: (influencer: TopInfluencer) => void;
}

const platformLabels: Record<string, string> = {
  twitter: "x.com",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  news: "Noticias",
  unknown: "Web",
};

const platformColors: Record<string, string> = {
  twitter: "#1DA1F2",
  instagram: "#E4405F",
  facebook: "#1877F2",
  tiktok: "#00F2EA",
  youtube: "#FF0000",
  linkedin: "#0A66C2",
  news: "#8B5CF6",
  unknown: "#6B7280",
};

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function TopInfluencers({
  influencers,
  total,
  page,
  pages,
  onPageChange,
  loading,
  onInfluencerClick,
}: TopInfluencersProps) {
  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-12 bg-gray-200 dark:bg-slate-700 rounded" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <h3 className="text-base font-bold text-campaign-text dark:text-white mb-4">
        Mayor cantidad de seguidores
      </h3>

      {influencers.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-sm text-campaign-text-sec dark:text-slate-500">
          Sin datos
        </div>
      ) : (
        <>
          {/* Header */}
          <div className="grid grid-cols-[1fr_80px_80px_90px] gap-2 px-2 py-1.5 border-b border-gray-100 dark:border-[#1e3054]">
            <span className="text-xs font-semibold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider">
              Perfil
            </span>
            <span className="text-xs font-semibold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider text-right">
              Menciones
            </span>
            <span className="text-xs font-semibold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider text-right">
              Alcance
            </span>
            <span className="text-xs font-semibold text-campaign-text-sec dark:text-slate-500 uppercase tracking-wider text-right">
              Seguidores
            </span>
          </div>

          {influencers.map((inf, idx) => {
            const platLabel = platformLabels[inf.platform] || inf.platform;
            const platColor = platformColors[inf.platform] || "#6B7280";
            const isClickable = Boolean(onInfluencerClick);
            return (
              <div
                key={`${inf.author}-${inf.platform}-${idx}`}
                onClick={isClickable ? () => onInfluencerClick?.(inf) : undefined}
                role={isClickable ? "button" : undefined}
                tabIndex={isClickable ? 0 : undefined}
                title={isClickable ? `Ver menciones de ${inf.author}` : undefined}
                className={`grid grid-cols-[1fr_80px_80px_90px] gap-2 px-2 py-3 border-b border-gray-50 dark:border-[#1e3054]/50 transition-colors items-center ${
                  isClickable
                    ? "cursor-pointer hover:bg-campaign-primary/10"
                    : "hover:bg-gray-50 dark:hover:bg-[#0f1729]"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${platColor}20` }}
                  >
                    <Users size={14} style={{ color: platColor }} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-campaign-text dark:text-white truncate">
                      {inf.author}
                    </div>
                    <div className="text-[10px]" style={{ color: platColor }}>
                      {platLabel}
                    </div>
                  </div>
                </div>
                <div className="text-sm font-medium text-campaign-text dark:text-slate-300 text-right">
                  {inf.mention_count}
                  <a
                    href="#"
                    className="ml-1 inline-block text-campaign-text-sec dark:text-slate-500 hover:text-campaign-primary"
                  >
                    <ExternalLink size={10} className="inline" />
                  </a>
                </div>
                <div className="text-sm font-medium text-campaign-text dark:text-slate-300 text-right">
                  {formatNumber(inf.reach)}
                </div>
                <div className="text-sm font-bold text-campaign-text dark:text-white text-right">
                  {formatNumber(inf.follower_count)}
                </div>
              </div>
            );
          })}

          {/* Pagination */}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-1 mt-4">
              {Array.from({ length: Math.min(pages, 5) }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  onClick={() => onPageChange?.(p)}
                  className={`w-7 h-7 rounded text-xs font-medium transition-colors ${
                    p === page
                      ? "bg-campaign-primary text-white"
                      : "text-campaign-text-sec dark:text-slate-500 hover:bg-gray-100 dark:hover:bg-[#1e3054]"
                  }`}
                >
                  {p}
                </button>
              ))}
              {pages > 5 && (
                <>
                  <span className="text-xs text-campaign-text-sec dark:text-slate-500">...</span>
                  <button
                    onClick={() => onPageChange?.(pages)}
                    className={`w-7 h-7 rounded text-xs font-medium transition-colors ${
                      pages === page
                        ? "bg-campaign-primary text-white"
                        : "text-campaign-text-sec dark:text-slate-500 hover:bg-gray-100 dark:hover:bg-[#1e3054]"
                    }`}
                  >
                    {pages}
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
