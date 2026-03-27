"use client";

import type { SocialComment } from "@/types/social-media";
import { ExternalLink, AlertTriangle } from "lucide-react";

const platformColors: Record<string, string> = {
  twitter: "#1DA1F2",
  instagram: "#E4405F",
  facebook: "#1877F2",
  tiktok: "#000000",
  youtube: "#FF0000",
  linkedin: "#0A66C2",
  unknown: "#6B7280",
};

const platformLabels: Record<string, string> = {
  twitter: "X",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  unknown: "Web",
};

const sentimentConfig = {
  positive: { label: "Positivo", color: "#10B981", bg: "bg-emerald-500/10", text: "text-emerald-400" },
  negative: { label: "Negativo", color: "#EF4444", bg: "bg-red-500/10", text: "text-red-400" },
  neutral: { label: "Neutro", color: "#6B7280", bg: "bg-gray-500/10", text: "text-gray-400" },
};

interface CommentCardProps {
  comment: SocialComment;
  onGenerateResponse?: (comment: SocialComment) => void;
}

export function CommentCard({ comment, onGenerateResponse }: CommentCardProps) {
  const platform = platformLabels[comment.platform] || comment.platform;
  const platColor = platformColors[comment.platform] || "#6B7280";
  const sentiment = sentimentConfig[comment.sentiment] || sentimentConfig.neutral;

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 hover:shadow-lg transition-shadow">
      <div className="flex items-start justify-between gap-3">
        {/* Platform badge + author */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-white shrink-0"
            style={{ backgroundColor: platColor }}
          >
            {platform}
          </span>
          <span className="text-xs font-semibold text-campaign-text dark:text-slate-300 truncate">
            {comment.author}
          </span>
          {comment.is_crisis && (
            <AlertTriangle size={14} className="text-red-500 shrink-0" />
          )}
        </div>

        {/* Sentiment badge */}
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${sentiment.bg} ${sentiment.text}`}>
          {sentiment.label}
        </span>
      </div>

      {/* Text */}
      <p className="text-sm text-campaign-text dark:text-slate-300 mt-2 line-clamp-3">
        {comment.text}
      </p>

      {/* Footer */}
      <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-100 dark:border-[#1e3054]">
        <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
          {new Date(comment.timestamp).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}
        </span>
        <div className="flex items-center gap-2">
          {comment.url && (
            <a
              href={comment.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-campaign-text-sec dark:text-slate-500 hover:text-campaign-primary transition-colors"
            >
              <ExternalLink size={14} />
            </a>
          )}
          {onGenerateResponse && (
            <button
              onClick={() => onGenerateResponse(comment)}
              className="text-[10px] font-bold px-2 py-1 rounded-lg bg-campaign-primary/10 text-campaign-primary hover:bg-campaign-primary/20 transition-colors"
            >
              Responder
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
