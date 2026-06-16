"use client";

import { useMemo } from "react";
import { Lightbulb, AlertTriangle, TrendingUp, Hash, Megaphone, ArrowRight } from "lucide-react";
import { BlockShell } from "./shared/BlockShell";
import type { Subject } from "./types";

interface Insight {
  id: string;
  tone: "risk" | "up" | "info";
  icon: React.ReactNode;
  title: string;
  why: string;
  cta?: { label: string; onClick: () => void };
}

interface Props {
  data: any;
  primary: Subject | null;
  loading?: boolean;
  drill: (params: Record<string, string>) => void;
  onOpenAlerts: () => void;
}

export function InsightsPanel({ data, primary, loading, drill, onOpenAlerts }: Props) {
  const { overview, hashtags, influencers, universeStats } = data;

  const insights = useMemo<Insight[]>(() => {
    const out: Insight[] = [];
    if (overview && overview.negative_change_pct > 12) {
      out.push({
        id: "neg",
        tone: "risk",
        icon: <AlertTriangle size={16} />,
        title: `Menciones negativas ${overview.negative_change_pct > 0 ? "+" : ""}${Math.round(overview.negative_change_pct)}%`,
        why: "Aumento de conversación negativa vs el periodo anterior. Conviene revisar las menciones críticas y posibles detonantes.",
        cta: { label: "Ver menciones negativas", onClick: () => drill({ sentiment: "negative" }) },
      });
    }
    if (overview && Math.abs(overview.mentions_change_pct) > 10) {
      const up = overview.mentions_change_pct > 0;
      out.push({
        id: "vol",
        tone: up ? "up" : "info",
        icon: <TrendingUp size={16} />,
        title: `Volumen de conversación ${up ? "+" : ""}${Math.round(overview.mentions_change_pct)}%`,
        why: up
          ? "Pico de menciones: hay un tema impulsando la conversación. Revisa la narrativa dominante."
          : "Caída de menciones: la conversación se está enfriando.",
        cta: { label: "Ver narrativa", onClick: () => drill({}) },
      });
    }
    if (hashtags && hashtags[0]) {
      out.push({
        id: "topic",
        tone: "info",
        icon: <Hash size={16} />,
        title: `Tema dominante: ${hashtags[0].hashtag}`,
        why: `Es el hashtag/término más frecuente (${hashtags[0].count} menciones) en la conversación del sujeto.`,
        cta: { label: "Filtrar por tema", onClick: () => drill({ hashtag: String(hashtags[0].hashtag).replace(/^#/, "") }) },
      });
    }
    if (influencers && influencers[0]) {
      out.push({
        id: "voice",
        tone: "info",
        icon: <Megaphone size={16} />,
        title: `Mayor voz: ${influencers[0].author}`,
        why: `Actor con más alcance mencionando al sujeto (${(influencers[0].reach || 0).toLocaleString()} de alcance).`,
        cta: { label: "Ver autor", onClick: () => drill({ author: influencers[0].author, platform: influencers[0].platform }) },
      });
    }
    if ((universeStats?.crisis || 0) > 0) {
      out.push({
        id: "crisis",
        tone: "risk",
        icon: <AlertTriangle size={16} />,
        title: `${universeStats.crisis} señales de crisis detectadas`,
        why: "El detector marcó contenido con patrones de crisis (escándalo, denuncia, fraude…). Revisa las alertas priorizadas.",
        cta: { label: "Abrir alertas", onClick: onOpenAlerts },
      });
    }
    return out;
  }, [overview, hashtags, influencers, universeStats, drill, onOpenAlerts]);

  const toneCls: Record<Insight["tone"], string> = {
    risk: "border-red-500/30 bg-red-500/5 text-red-500",
    up: "border-emerald-500/30 bg-emerald-500/5 text-emerald-500",
    info: "border-[#4A7AE5]/30 bg-[#4A7AE5]/5 text-[#4A7AE5]",
  };

  return (
    <BlockShell
      title="Insights accionables"
      icon={<Lightbulb size={15} className="text-[#F2C94C]" />}
      subtitle={primary ? `Qué está pasando con ${primary.label}` : undefined}
      loading={loading && insights.length === 0}
      empty={!loading && insights.length === 0}
      emptyTitle="Sin señales relevantes"
      emptyHint="Cuando haya cambios significativos en sentimiento, volumen o temas, aparecerán aquí."
    >
      <div className="space-y-3">
        {insights.map((ins) => (
          <div key={ins.id} className="rounded-xl border border-slate-200 dark:border-[#1e3054] p-3">
            <div className="flex items-start gap-2.5">
              <span className={`p-1.5 rounded-lg border shrink-0 ${toneCls[ins.tone]}`}>{ins.icon}</span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">{ins.title}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{ins.why}</p>
                {ins.cta && (
                  <button onClick={ins.cta.onClick} className="mt-2 inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-[#4A7AE5] hover:gap-1.5 transition-all">
                    {ins.cta.label} <ArrowRight size={11} />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </BlockShell>
  );
}
