"use client";

import { Shield, ShieldCheck, ShieldAlert, ShieldX, Loader2 } from "lucide-react";

interface ComplianceBadgeProps {
  verdict: "APROBADO" | "REQUIERE_AJUSTES" | "RECHAZADO" | "checking" | "idle";
  reason?: string;
  suggestions?: string;
  compact?: boolean;
}

export function ComplianceBadge({ verdict, reason, suggestions, compact = false }: ComplianceBadgeProps) {
  if (verdict === "idle") return null;

  if (verdict === "checking") {
    return (
      <div className="flex items-center gap-2 text-campaign-text-sec dark:text-slate-400">
        <Loader2 size={compact ? 14 : 16} className="animate-spin" />
        {!compact && <span className="text-xs font-bold">Verificando cumplimiento...</span>}
      </div>
    );
  }

  const config = {
    APROBADO: {
      icon: ShieldCheck,
      bg: "bg-green-50 dark:bg-green-900/20",
      border: "border-green-100 dark:border-green-900/30",
      text: "text-green-700 dark:text-green-400",
      iconColor: "text-green-500",
      label: "Cumple normativa",
    },
    REQUIERE_AJUSTES: {
      icon: ShieldAlert,
      bg: "bg-yellow-50 dark:bg-yellow-900/20",
      border: "border-yellow-100 dark:border-yellow-900/30",
      text: "text-yellow-700 dark:text-yellow-400",
      iconColor: "text-yellow-500",
      label: "Requiere ajustes",
    },
    RECHAZADO: {
      icon: ShieldX,
      bg: "bg-red-50 dark:bg-red-900/20",
      border: "border-red-100 dark:border-red-900/30",
      text: "text-red-700 dark:text-red-400",
      iconColor: "text-red-500",
      label: "No cumple normativa",
    },
  };

  const c = config[verdict];
  const Icon = c.icon;

  if (compact) {
    return (
      <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full ${c.bg} border ${c.border}`}>
        <Icon size={12} className={c.iconColor} />
        <span className={`text-[10px] font-black uppercase tracking-wider ${c.text}`}>{verdict}</span>
      </div>
    );
  }

  return (
    <div className={`${c.bg} border ${c.border} rounded-2xl p-4 space-y-2`}>
      <div className="flex items-center gap-2">
        <Icon size={18} className={c.iconColor} />
        <span className={`text-sm font-black ${c.text}`}>{c.label}</span>
      </div>
      {reason && (
        <p className={`text-xs ${c.text} opacity-80`}>{reason}</p>
      )}
      {suggestions && verdict === "REQUIERE_AJUSTES" && (
        <p className={`text-xs ${c.text} opacity-70 italic`}>Sugerencia: {suggestions}</p>
      )}
    </div>
  );
}
