"use client";

import { useMemo } from "react";
import type { WordCloudItem } from "@/types/social-media";

interface WordCloudProps {
  words: WordCloudItem[];
  loading?: boolean;
  onWordClick?: (word: string) => void;
}

// Color palette for variety
const WORD_COLORS = [
  "#4A7AE5", "#7C3AED", "#10B981", "#F59E0B", "#EF4444",
  "#06B6D4", "#8B5CF6", "#3B82F6", "#14B8A6", "#F97316",
  "#6366F1", "#EC4899", "#0EA5E9", "#22C55E", "#A855F7",
];

export function WordCloud({ words, loading, onWordClick }: WordCloudProps) {
  const processedWords = useMemo(() => {
    if (!words.length) return [];
    const maxCount = Math.max(...words.map((w) => w.count));
    const minCount = Math.min(...words.map((w) => w.count));
    const range = maxCount - minCount || 1;

    return words.map((w, i) => {
      const normalized = (w.count - minCount) / range; // 0 to 1
      const fontSize = 12 + normalized * 32; // 12px to 44px
      const color = WORD_COLORS[i % WORD_COLORS.length];
      const opacity = 0.6 + normalized * 0.4; // 0.6 to 1.0
      return { ...w, fontSize, color, opacity };
    });
  }, [words]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="animate-pulse h-48 bg-gray-200 dark:bg-slate-700 rounded" />
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <h3 className="text-base font-bold text-campaign-text dark:text-white mb-4">
        Contexto de discusion
      </h3>

      {processedWords.length === 0 ? (
        <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
          Sin datos
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 min-h-[200px] max-h-[320px] overflow-hidden">
          {processedWords.map((w) => (
            <button
              key={w.word}
              onClick={() => onWordClick?.(w.word)}
              className="hover:underline transition-opacity cursor-pointer whitespace-nowrap"
              style={{
                fontSize: `${w.fontSize}px`,
                color: w.color,
                opacity: w.opacity,
                fontWeight: w.fontSize > 28 ? "bold" : "normal",
                lineHeight: 1.2,
              }}
              title={`${w.word}: ${w.count} menciones`}
            >
              {w.word}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
