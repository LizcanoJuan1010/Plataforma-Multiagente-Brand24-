"use client";

import React from "react";
import { AlertTriangle, Info, ShieldAlert, X } from "lucide-react";

type AlertLevel = "critico" | "advertencia" | "info";

interface AlertBannerProps {
  level: AlertLevel;
  title: string;
  message?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
}

const CONFIG: Record<
  AlertLevel,
  { bg: string; border: string; text: string; icon: React.ElementType }
> = {
  critico: {
    bg: "bg-rose-500/10",
    border: "border-rose-500/30",
    text: "text-rose-400",
    icon: ShieldAlert,
  },
  advertencia: {
    bg: "bg-orange-500/10",
    border: "border-orange-500/30",
    text: "text-orange-400",
    icon: AlertTriangle,
  },
  info: {
    bg: "bg-blue-500/10",
    border: "border-blue-500/30",
    text: "text-blue-400",
    icon: Info,
  },
};

export default function AlertBanner({
  level,
  title,
  message,
  dismissible = false,
  onDismiss,
}: AlertBannerProps) {
  const cfg = CONFIG[level];
  const Icon = cfg.icon;

  return (
    <div
      className={`flex items-start gap-3 p-3.5 rounded-xl border ${cfg.bg} ${cfg.border}`}
    >
      <Icon size={18} className={`${cfg.text} mt-0.5 shrink-0`} />
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-semibold ${cfg.text}`}>{title}</p>
        {message && (
          <p className="text-xs text-slate-400 mt-0.5">{message}</p>
        )}
      </div>
      {dismissible && onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-slate-500 hover:text-slate-300 transition-colors"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
