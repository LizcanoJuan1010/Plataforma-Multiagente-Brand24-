"use client";

import type { OverviewMetrics } from "@/types/social-media";
import { TrendingUp, TrendingDown, ArrowRight } from "lucide-react";

/** Filtros que un card de Vision General puede aplicar al hacer drill-down. */
export type OverviewCardFilter =
  | { kind: "all" }
  | { kind: "sentiment"; sentiment: "positive" | "negative" | "neutral" }
  | { kind: "source"; sourceType: "social" | "news" }
  | { kind: "engagement" };

interface OverviewMetricsPanelProps {
  data: OverviewMetrics | null;
  loading?: boolean;
  onCardClick?: (filter: OverviewCardFilter) => void;
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function ChangeBadge({ value }: { value: number }) {
  if (value === 0) return null;
  const isPositive = value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[11px] font-bold px-1.5 py-0.5 rounded-full ${
        isPositive
          ? "bg-emerald-500/10 text-emerald-400"
          : "bg-red-500/10 text-red-400"
      }`}
    >
      {isPositive ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
      {isPositive ? "+" : ""}
      {value}%
    </span>
  );
}

interface MetricCardProps {
  label: string;
  value: string | number;
  change?: number;
  onClick?: () => void;
  accent?: "default" | "positive" | "negative";
  hint?: string;
}

function MetricCard({ label, value, change, onClick, accent = "default", hint }: MetricCardProps) {
  const clickable = Boolean(onClick);
  const accentRing =
    accent === "positive" ? "hover:ring-emerald-400/40 hover:border-emerald-400/40"
    : accent === "negative" ? "hover:ring-red-400/40 hover:border-red-400/40"
    : "hover:ring-[#4A7AE5]/40 hover:border-[#4A7AE5]/40";
  const content = (
    <>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-campaign-text-sec dark:text-slate-500">{label}</span>
        {clickable && (
          <ArrowRight
            size={12}
            className="text-slate-500 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all"
          />
        )}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xl font-bold text-campaign-text dark:text-white">
          {typeof value === "number" ? formatNumber(value) : value}
        </span>
        {change !== undefined && <ChangeBadge value={change} />}
      </div>
      {hint && clickable && (
        <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500/70 dark:text-slate-500 mt-1.5">
          {hint}
        </p>
      )}
    </>
  );
  const baseClasses =
    "group block text-left w-full bg-white dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054] p-4 transition-all";
  if (clickable) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClasses} ${accentRing} hover:ring-1 hover:shadow-md hover:-translate-y-0.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4A7AE5]`}
      >
        {content}
      </button>
    );
  }
  return <div className={baseClasses}>{content}</div>;
}

export function OverviewMetricsPanel({ data, loading, onCardClick }: OverviewMetricsPanelProps) {
  if (loading || !data) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="bg-white dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054] p-4"
          >
            <div className="animate-pulse h-10 bg-gray-200 dark:bg-slate-700 rounded" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <MetricCard
        label="Menciones totales"
        value={data.total_mentions}
        change={data.mentions_change_pct}
        onClick={onCardClick ? () => onCardClick({ kind: "all" }) : undefined}
        hint="Ver todas"
      />
      <MetricCard
        label="Alcance total"
        value={data.total_reach}
        change={data.reach_change_pct}
        onClick={onCardClick ? () => onCardClick({ kind: "engagement" }) : undefined}
        hint="Ver por engagement"
      />
      <MetricCard
        label="Menciones positivas"
        value={data.positive_count}
        change={data.positive_change_pct}
        accent="positive"
        onClick={onCardClick ? () => onCardClick({ kind: "sentiment", sentiment: "positive" }) : undefined}
        hint="Filtrar positivas"
      />
      <MetricCard
        label="Menciones negativas"
        value={data.negative_count}
        change={data.negative_change_pct}
        accent="negative"
        onClick={onCardClick ? () => onCardClick({ kind: "sentiment", sentiment: "negative" }) : undefined}
        hint="Filtrar negativas"
      />
      <MetricCard
        label="Presence Score"
        value={`${data.presence_score}/100`}
      />
      <MetricCard
        label="Alcance en redes sociales"
        value={data.social_reach}
        onClick={onCardClick ? () => onCardClick({ kind: "source", sourceType: "social" }) : undefined}
        hint="Solo redes"
      />
      <MetricCard
        label="Alcance fuera de redes"
        value={data.nonsocial_reach}
        onClick={onCardClick ? () => onCardClick({ kind: "source", sourceType: "news" }) : undefined}
        hint="Solo prensa"
      />
      <MetricCard
        label="Reacciones totales"
        value={data.reactions_count}
        onClick={onCardClick ? () => onCardClick({ kind: "engagement" }) : undefined}
        hint="Por engagement"
      />
    </div>
  );
}
