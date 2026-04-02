"use client";

import type { OverviewMetrics } from "@/types/social-media";
import { TrendingUp, TrendingDown } from "lucide-react";

interface OverviewMetricsPanelProps {
  data: OverviewMetrics | null;
  loading?: boolean;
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
}

function MetricCard({ label, value, change }: MetricCardProps) {
  return (
    <div className="bg-white dark:bg-[#162036] rounded-xl border border-gray-100 dark:border-[#1e3054] p-4">
      <div className="text-xs text-campaign-text-sec dark:text-slate-500 mb-1">
        {label}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xl font-bold text-campaign-text dark:text-white">
          {typeof value === "number" ? formatNumber(value) : value}
        </span>
        {change !== undefined && <ChangeBadge value={change} />}
      </div>
    </div>
  );
}

export function OverviewMetricsPanel({ data, loading }: OverviewMetricsPanelProps) {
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
      />
      <MetricCard
        label="Alcance total"
        value={data.total_reach}
        change={data.reach_change_pct}
      />
      <MetricCard
        label="Menciones positivas"
        value={data.positive_count}
        change={data.positive_change_pct}
      />
      <MetricCard
        label="Menciones negativas"
        value={data.negative_count}
        change={data.negative_change_pct}
      />
      <MetricCard
        label="Presence Score"
        value={`${data.presence_score}/100`}
      />
      <MetricCard
        label="Alcance en redes sociales"
        value={data.social_reach}
      />
      <MetricCard
        label="Alcance fuera de redes"
        value={data.nonsocial_reach}
      />
      <MetricCard
        label="Reacciones totales"
        value={data.reactions_count}
      />
    </div>
  );
}
