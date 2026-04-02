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

  const posPct = positive / total;
  const neuPct = excludeNeutral ? 0 : neutral / total;
  const negPct = negative / total;

  // Semicircle SVG gauge
  const cx = 150;
  const cy = 130;
  const r = 100;
  const startAngle = Math.PI; // left (180 degrees)
  // Draw arcs for positive, neutral, negative from left to right

  function arcPath(startPct: number, endPct: number): string {
    const a1 = Math.PI + startPct * Math.PI; // map 0-1 to PI-2PI
    const a2 = Math.PI + endPct * Math.PI;
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy + r * Math.sin(a2);
    const large = endPct - startPct > 0.5 ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
  }

  function labelPos(startPct: number, endPct: number) {
    const mid = (startPct + endPct) / 2;
    const angle = Math.PI + mid * Math.PI;
    const lr = r * 0.65;
    return { x: cx + lr * Math.cos(angle), y: cy + lr * Math.sin(angle) };
  }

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

  let cumulative = 0;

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

      <div className="flex justify-center">
        <svg width={300} height={170} viewBox="0 0 300 170">
          {segments.map((seg, i) => {
            const start = cumulative;
            cumulative += seg.pct;
            const end = cumulative;
            if (seg.pct < 0.01) return null;
            const lp = labelPos(start, end);
            return (
              <g key={i}>
                <path
                  d={arcPath(start, end)}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={28}
                  strokeLinecap="butt"
                />
                {seg.pct > 0.08 && (
                  <text
                    x={lp.x}
                    y={lp.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="fill-campaign-text dark:fill-slate-300"
                    fontSize={11}
                    fontWeight="bold"
                  >
                    {seg.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
