"use client";

import React from "react";

interface StatusBadgeProps {
  label: string;
  colorClasses?: { bg: string; text: string; dot?: string };
  size?: "sm" | "md";
}

const DEFAULT_COLORS = { bg: "bg-slate-500/15", text: "text-slate-400", dot: "bg-slate-400" };

export default function StatusBadge({
  label,
  colorClasses = DEFAULT_COLORS,
  size = "sm",
}: StatusBadgeProps) {
  const sizeClasses =
    size === "sm"
      ? "text-[10px] px-2 py-0.5 gap-1.5"
      : "text-xs px-2.5 py-1 gap-2";

  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full ${colorClasses.bg} ${colorClasses.text} ${sizeClasses}`}
    >
      {colorClasses.dot && (
        <span className={`w-1.5 h-1.5 rounded-full ${colorClasses.dot}`} />
      )}
      {label}
    </span>
  );
}
