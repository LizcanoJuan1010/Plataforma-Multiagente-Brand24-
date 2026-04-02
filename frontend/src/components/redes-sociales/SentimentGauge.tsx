"use client";

import { useState } from "react";

interface SentimentGaugeProps {
  positive: number;
  negative: number;
  neutral: number;
}

export function SentimentGauge({ positive, negative, neutral }: SentimentGaugeProps) {
  const [excludeNeutral, setExcludeNeutral] = useState(false);

  const total = excludeNeutral ? positive + negative : positive + negative + neutral;
  if (total === 0) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="flex items-center justify-center h-48 text-sm text-campaign-text-sec dark:text-slate-500">
          Sin datos
        </div>
      </div>
    );
  }

  const posPct = Math.round((positive / total) * 100);
  const neuPct = excludeNeutral ? 0 : Math.round((neutral / total) * 100);
  const negPct = 100 - posPct - neuPct;

  const segments = excludeNeutral
    ? [
        { pct: posPct, color: "#10B981", label: "Positivo" },
        { pct: negPct, color: "#EF4444", label: "Negativo" },
      ]
    : [
        { pct: posPct, color: "#10B981", label: "Positivo" },
        { pct: neuPct, color: "#9CA3AF", label: "Neutro" },
        { pct: negPct, color: "#EF4444", label: "Negativo" },
      ];

  // Build conic-gradient stops
  let acc = 0;
  const stops = segments.flatMap((seg) => {
    const start = acc;
    acc += seg.pct;
    return [`${seg.color} ${start}%`, `${seg.color} ${acc}%`];
  });
  const gradient = `conic-gradient(from 0deg, ${stops.join(", ")})`;

  // Determine dominant sentiment for center label
  const dominant = posPct >= negPct ? (posPct >= neuPct ? "Positivo" : "Neutro") : (negPct >= neuPct ? "Negativo" : "Neutro");
  const dominantPct = posPct >= negPct ? (posPct >= neuPct ? posPct : neuPct) : (negPct >= neuPct ? negPct : neuPct);
  const dominantColor = dominant === "Positivo" ? "#10B981" : dominant === "Negativo" ? "#EF4444" : "#9CA3AF";

  return (
    <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-bold text-campaign-text dark:text-white">
          Desglose del sentimiento
        </h3>
        <label className="flex items-center gap-2 cursor-pointer">
          <span className="text-xs text-campaign-text-sec dark:text-slate-500">Excluye neutro</span>
          <button
            onClick={() => setExcludeNeutral(!excludeNeutral)}
            className={`w-8 h-5 rounded-full transition-colors ${
              excludeNeutral ? "bg-campaign-primary" : "bg-gray-300 dark:bg-slate-600"
            } relative`}
          >
            <span
              className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                excludeNeutral ? "left-3.5" : "left-0.5"
              }`}
            />
          </button>
        </label>
      </div>

      {/* Donut chart */}
      <div className="flex justify-center">
        <div className="relative w-44 h-44">
          <div
            className="w-full h-full rounded-full"
            style={{ background: gradient }}
          />
          {/* Inner hole */}
          <div className="absolute inset-4 rounded-full bg-white dark:bg-[#162036] flex flex-col items-center justify-center">
            <span className="text-2xl font-black" style={{ color: dominantColor }}>
              {dominantPct}%
            </span>
            <span className="text-[11px] font-medium text-campaign-text-sec dark:text-slate-400">
              {dominant}
            </span>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-center gap-6 mt-4">
        {segments.filter((s) => s.pct > 0).map((seg) => (
          <div key={seg.label} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
            <span className="text-xs text-campaign-text-sec dark:text-slate-400">
              {seg.label}: {seg.pct}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
