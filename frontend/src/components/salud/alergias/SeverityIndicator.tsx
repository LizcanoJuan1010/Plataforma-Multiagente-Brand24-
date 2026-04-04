"use client";

import React from "react";
import { Shield, AlertTriangle, AlertOctagon, Zap } from "lucide-react";
import { SEVERIDAD_COLOR_MAP } from "@/lib/salud/allergy-constants";

interface SeverityIndicatorProps {
  severidad: string;
  size?: "sm" | "md" | "lg";
}

const ICONS: Record<string, React.ElementType> = {
  leve: Shield,
  moderada: AlertTriangle,
  severa: AlertOctagon,
  anafilaxia: Zap,
};

const LABELS: Record<string, string> = {
  leve: "Leve",
  moderada: "Moderada",
  severa: "Severa",
  anafilaxia: "Anafilaxia",
};

const SIZE_CONFIG = {
  sm: { icon: 12, text: "text-[10px]", px: "px-2 py-0.5", gap: "gap-1" },
  md: { icon: 14, text: "text-xs", px: "px-2.5 py-1", gap: "gap-1.5" },
  lg: { icon: 16, text: "text-sm", px: "px-3 py-1.5", gap: "gap-2" },
};

export default function SeverityIndicator({ severidad, size = "md" }: SeverityIndicatorProps) {
  const colors = SEVERIDAD_COLOR_MAP[severidad] ?? SEVERIDAD_COLOR_MAP.leve;
  const Icon = ICONS[severidad] ?? Shield;
  const label = LABELS[severidad] ?? severidad;
  const cfg = SIZE_CONFIG[size];

  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full ${colors.bg} ${colors.text} ${cfg.px} ${cfg.gap}`}
    >
      <Icon size={cfg.icon} />
      <span className={cfg.text}>{label}</span>
    </span>
  );
}
