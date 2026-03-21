"use client";

import { motion, useReducedMotion } from "framer-motion";

interface InfluenceGaugeProps {
  score: number;
  size?: number;
}

function getScoreColor(score: number): string {
  if (score <= 30) return "#C62828";       // campaign-red
  if (score <= 60) return "#F2C94C";       // campaign-yellow
  return "#22C55E";                         // green-500
}

function getScoreLabel(score: number): string {
  if (score <= 30) return "Bajo";
  if (score <= 60) return "Medio";
  return "Alto";
}

export function InfluenceGauge({ score, size = 120 }: InfluenceGaugeProps) {
  const prefersReduced = useReducedMotion();
  const clampedScore = Math.max(0, Math.min(100, score));
  const color = getScoreColor(clampedScore);
  const label = getScoreLabel(clampedScore);

  const viewBox = 80;
  const center = viewBox / 2;
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  return (
    <div className="flex flex-col items-center" style={{ width: size }}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          className="w-full h-full -rotate-90"
          viewBox={`0 0 ${viewBox} ${viewBox}`}
        >
          {/* Background circle */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            className="stroke-gray-100 dark:stroke-[#0f1729]"
            strokeWidth="6"
          />
          {/* Score circle */}
          <motion.circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={
              prefersReduced
                ? { strokeDashoffset }
                : { strokeDashoffset: circumference }
            }
            animate={{ strokeDashoffset }}
            transition={{ duration: 0.8, ease: "easeOut" }}
          />
        </svg>
        {/* Center score */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="text-2xl font-black tabular-nums"
            style={{ color }}
          >
            {clampedScore}
          </span>
        </div>
      </div>
      <span className="text-[10px] font-black uppercase tracking-widest text-campaign-text-sec mt-1">
        Influencia: {label}
      </span>
    </div>
  );
}
