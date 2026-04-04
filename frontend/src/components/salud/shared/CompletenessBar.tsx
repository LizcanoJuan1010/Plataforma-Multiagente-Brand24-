"use client";

import React from "react";

interface CompletenessBarProps {
  value: number; // 0-100
  showLabel?: boolean;
  size?: "sm" | "md";
}

export default function CompletenessBar({
  value,
  showLabel = true,
  size = "sm",
}: CompletenessBarProps) {
  const clamped = Math.max(0, Math.min(100, value));

  const getColor = () => {
    if (clamped < 30) return "from-rose-500 to-rose-400";
    if (clamped < 60) return "from-orange-500 to-yellow-400";
    if (clamped < 85) return "from-blue-500 to-cyan-400";
    return "from-emerald-500 to-emerald-400";
  };

  const height = size === "sm" ? "h-1.5" : "h-2.5";

  return (
    <div className="flex items-center gap-2">
      <div
        className={`flex-1 bg-slate-800 rounded-full ${height} overflow-hidden`}
      >
        <div
          className={`${height} rounded-full bg-gradient-to-r ${getColor()} transition-all duration-500`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-[10px] font-semibold text-slate-400 min-w-[32px] text-right">
          {clamped}%
        </span>
      )}
    </div>
  );
}
