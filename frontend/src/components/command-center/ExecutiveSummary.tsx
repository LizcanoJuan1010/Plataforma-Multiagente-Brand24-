"use client";

import { useMemo } from "react";
import { Activity, MessageCircle, Siren, ShieldAlert, Sparkles, TrendingUp } from "lucide-react";
import { KpiCard } from "./shared/KpiCard";
import type { Subject } from "./types";

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n ?? 0);
}

/** Filtra alertas que mencionan al sujeto (entidad o texto). */
export function alertsForSubject(alerts: any[], subject: Subject | null): any[] {
  if (!subject) return alerts;
  const slug = subject.slug;
  const words = subject.label.toLowerCase().split(" ").filter((w) => w.length > 3);
  return alerts.filter((a) => {
    const entities: string[] = a.entities || a.monitor_keywords || [];
    if (entities.some((e) => String(e).toLowerCase() === slug || String(e).toLowerCase().includes(slug.replace(/_/g, " ")))) return true;
    const text = `${a.title || ""} ${a.message || ""} ${a.source_name || ""}`.toLowerCase();
    return words.some((w) => text.includes(w));
  });
}

interface Props {
  data: any;
  primary: Subject | null;
  onOpenAlerts: () => void;
  onOpenMentions: () => void;
}

export function ExecutiveSummary({ data, primary, onOpenAlerts, onOpenMentions }: Props) {
  const { sentiment, overview, universeStats, mentionsReach, allAlerts, presenceHistory, loading } = data;

  const subjectAlerts = useMemo(() => alertsForSubject(allAlerts || [], primary), [allAlerts, primary]);
  const unread = subjectAlerts.filter((a: any) => !a.read).length;

  const posPct = sentiment.total > 0 ? Math.round((sentiment.positive / sentiment.total) * 100) : 0;
  const negPct = sentiment.total > 0 ? Math.round((sentiment.negative / sentiment.total) * 100) : 0;

  const trendPct = overview?.mentions_change_pct ?? 0;
  const mentionsSpark = (mentionsReach || []).map((p: any) => p.mentions);
  const reachSpark = (mentionsReach || []).map((p: any) => p.reach);

  const presence = presenceHistory?.length ? presenceHistory[0].score : (overview?.presence_score ?? 0);

  // Riesgo reputacional (heurística v1).
  const crisis = universeStats?.crisis || 0;
  const critAlerts = subjectAlerts.filter((a: any) => (a.severity || 0) >= 4).length;
  const riskScore = negPct * 0.5 + crisis * 2 + critAlerts * 6;
  const risk = riskScore > 50 ? { label: "Alto", color: "#ef4444" } : riskScore > 25 ? { label: "Medio", color: "#f59e0b" } : { label: "Bajo", color: "#10b981" };

  const total = universeStats?.total ?? overview?.total_mentions ?? sentiment.total;

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <KpiCard
        loading={loading}
        label="Sentimiento" accent="#10b981" icon={<TrendingUp size={14} />}
        value={`${posPct}%`} delta={overview?.positive_change_pct}
        hint={<span><span className="text-emerald-500 font-bold">{posPct}% pos</span> · <span className="text-red-400 font-bold">{negPct}% neg</span></span>}
      />
      <KpiCard
        loading={loading}
        label="Tendencia" accent="#4A7AE5" icon={<Activity size={14} />}
        value={trendPct > 0 ? "↗" : trendPct < 0 ? "↘" : "→"} delta={trendPct}
        spark={mentionsSpark} hint="vs periodo anterior"
      />
      <KpiCard
        loading={loading}
        label="Menciones" accent="#7C3AED" icon={<MessageCircle size={14} />}
        value={fmt(total)} delta={overview?.mentions_change_pct}
        spark={reachSpark} onClick={onOpenMentions} hint="ver desglose →"
      />
      <KpiCard
        label="Alertas activas" accent="#ef4444" icon={<Siren size={14} />}
        value={subjectAlerts.length} onClick={onOpenAlerts}
        hint={`${unread} sin leer · ver →`}
      />
      <KpiCard
        label="Riesgo reputacional" accent={risk.color} icon={<ShieldAlert size={14} />}
        value={<span style={{ color: risk.color }}>{risk.label}</span>}
        hint={`${critAlerts} críticas · ${crisis} crisis`}
      />
      <KpiCard
        loading={loading}
        label="Interés / Presencia" accent="#F2C94C" icon={<Sparkles size={14} />}
        value={Math.round(presence)} delta={overview?.reach_change_pct}
        hint="presence score 0-100"
      />
    </div>
  );
}
