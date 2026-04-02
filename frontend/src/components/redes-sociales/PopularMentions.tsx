"use client";

import type { SocialComment } from "@/types/social-media";
import { ExternalLink, Heart, Eye, Share2, Users, AlertTriangle } from "lucide-react";
import { CANDIDATE_COLORS } from "./CandidateSelector";

interface PopularMentionsProps {
  mentions: SocialComment[];
  loading?: boolean;
}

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

const platformLabels: Record<string, string> = {
  twitter: "X",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  news: "Noticias",
  unknown: "Web",
};

const sentimentConfig = {
  positive: { label: "Positivo", bg: "bg-emerald-500/10", text: "text-emerald-400" },
  negative: { label: "Negativo", bg: "bg-red-500/10", text: "text-red-400" },
  neutral: { label: "Neutro", bg: "bg-gray-500/10", text: "text-gray-400" },
};

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function PopularMentions({ mentions, loading }: PopularMentionsProps) {
  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 bg-gray-200 dark:bg-slate-700 rounded" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <h3 className="text-base font-bold text-campaign-text dark:text-white mb-4">
        Menciones de los principales perfiles publicos
      </h3>

      {mentions.length === 0 ? (
        <div className="flex items-center justify-center h-32 text-sm text-campaign-text-sec dark:text-slate-500">
          Sin datos
        </div>
      ) : (
        <div className="space-y-4">
          {mentions.map((m) => {
            const platColor = platformColors[m.platform] || "#6B7280";
            const platLabel = platformLabels[m.platform] || m.platform;
            const sentiment = sentimentConfig[m.sentiment] || sentimentConfig.neutral;
            return (
              <div
                key={m.id}
                className="border border-gray-100 dark:border-[#1e3054] rounded-xl p-4 hover:shadow-lg transition-shadow"
              >
                {/* Header: author + sentiment */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${platColor}20` }}
                    >
                      <Users size={16} style={{ color: platColor }} />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-campaign-text dark:text-white">
                        {m.author}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-campaign-text-sec dark:text-slate-500">
                        {(m.views ?? 0) > 0 && <span>{formatNumber(m.views!)} vistas</span>}
                        {(m.follower_count ?? 0) > 0 && (
                          <span>{formatNumber(m.follower_count!)} seguidores</span>
                        )}
                        <span>
                          {new Date(m.timestamp).toLocaleDateString("es-CO", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${sentiment.bg} ${sentiment.text}`}
                  >
                    {sentiment.label}
                  </span>
                </div>

                {/* Text */}
                <p className="text-sm text-campaign-text dark:text-slate-300 mt-3 line-clamp-3">
                  {m.text}
                </p>

                {/* Entity tags */}
                {m.entities && m.entities.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {m.entities.map((eid) => {
                      const color = CANDIDATE_COLORS[eid] || "#6B7280";
                      const label = eid
                        .replace(/_/g, " ")
                        .replace(/\b\w/g, (c) => c.toUpperCase());
                      return (
                        <span
                          key={eid}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold"
                          style={{ backgroundColor: `${color}15`, color }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                          {label}
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Engagement footer */}
                <div className="flex items-center gap-4 mt-3 pt-2 border-t border-gray-100 dark:border-[#1e3054]">
                  {(m.likes ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-campaign-text-sec dark:text-slate-500">
                      <Heart size={12} /> {formatNumber(m.likes!)}
                    </span>
                  )}
                  {(m.shares ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-campaign-text-sec dark:text-slate-500">
                      <Share2 size={12} /> {formatNumber(m.shares!)}
                    </span>
                  )}
                  {(m.views ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-campaign-text-sec dark:text-slate-500">
                      <Eye size={12} /> {formatNumber(m.views!)}
                    </span>
                  )}
                  {m.is_crisis && (
                    <span className="flex items-center gap-1 text-xs text-red-400">
                      <AlertTriangle size={12} /> Crisis
                    </span>
                  )}
                  <span className="ml-auto flex items-center gap-1">
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-white"
                      style={{ backgroundColor: platColor }}
                    >
                      {platLabel}
                    </span>
                    {m.url && (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-campaign-text-sec dark:text-slate-500 hover:text-campaign-primary transition-colors"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
