"use client";

import {
  Globe, Twitter, Instagram, Facebook, Music, Youtube, Linkedin,
  Newspaper, Calendar, PenTool, MessageCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface PlatformConfig {
  key: string;
  label: string;
  icon: LucideIcon;
  color: string;
}

const platforms: PlatformConfig[] = [
  { key: "all", label: "Todas", icon: Globe, color: "#4A7AE5" },
  { key: "twitter", label: "X", icon: Twitter, color: "#1DA1F2" },
  { key: "instagram", label: "Instagram", icon: Instagram, color: "#E4405F" },
  { key: "facebook", label: "Facebook", icon: Facebook, color: "#1877F2" },
  { key: "tiktok", label: "TikTok", icon: Music, color: "#00F2EA" },
  { key: "youtube", label: "YouTube", icon: Youtube, color: "#FF0000" },
  { key: "linkedin", label: "LinkedIn", icon: Linkedin, color: "#0A66C2" },
  { key: "blog", label: "Blogs", icon: PenTool, color: "#F97316" },
  { key: "forum", label: "Foros", icon: MessageCircle, color: "#06B6D4" },
  { key: "news", label: "Noticias", icon: Newspaper, color: "#8B5CF6" },
];

const timeRanges = [
  { days: 1, label: "1 día" },
  { days: 7, label: "7 días" },
  { days: 30, label: "30 días" },
];

interface PlatformFilterBarProps {
  selectedPlatform: string;
  onPlatformChange: (p: string) => void;
  selectedDays: number;
  onDaysChange: (d: number) => void;
  platformCounts?: Record<string, number>;
}

export function PlatformFilterBar({
  selectedPlatform,
  onPlatformChange,
  selectedDays,
  onDaysChange,
  platformCounts,
}: PlatformFilterBarProps) {
  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 space-y-3">
      {/* Platform filters */}
      <div className="flex flex-wrap gap-2">
        {platforms.map((p) => {
          const isActive = selectedPlatform === p.key;
          const Icon = p.icon;
          const count = p.key === "all"
            ? platformCounts ? Object.values(platformCounts).reduce((s, v) => s + v, 0) : undefined
            : platformCounts?.[p.key];

          return (
            <button
              key={p.key}
              onClick={() => onPlatformChange(p.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all duration-200 ${
                isActive
                  ? "shadow-sm"
                  : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500 hover:border-gray-300 dark:hover:border-[#2a4070]"
              }`}
              style={
                isActive
                  ? {
                      backgroundColor: `${p.color}15`,
                      borderColor: `${p.color}40`,
                      color: p.color,
                    }
                  : undefined
              }
            >
              <Icon size={14} />
              <span>{p.label}</span>
              {count !== undefined && count > 0 && (
                <span
                  className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                    isActive
                      ? "bg-white/20 dark:bg-black/20"
                      : "bg-gray-100 dark:bg-[#1e3054] text-campaign-text-sec dark:text-slate-500"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Time range */}
      <div className="flex items-center gap-2">
        <Calendar size={12} className="text-campaign-text-sec dark:text-slate-500" />
        <div className="flex gap-1.5">
          {timeRanges.map((t) => (
            <button
              key={t.days}
              onClick={() => onDaysChange(t.days)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-all duration-200 ${
                selectedDays === t.days
                  ? "bg-campaign-primary/10 border-campaign-primary/30 text-campaign-primary dark:text-[#4A7AE5]"
                  : "bg-transparent border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-500 hover:border-gray-300 dark:hover:border-[#2a4070]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
