"use client";

import { useMemo } from "react";
import { Flag, TrendingUp, TrendingDown } from "lucide-react";
import type { SocialComment } from "@/types/social-media";

interface PartyStats {
  party: string;
  candidates: string[];
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  positivePct: number;
  negativePct: number;
  netScore: number;
  color: string;
}

// Mapa candidato → partido
const CANDIDATE_TO_PARTY: Record<string, string> = {
  paloma_valencia: "Centro Democratico",
  clara_lopez: "Esperanza Democratica",
  oscar_lizcano: "Coalicion F.A.M.I.L.I.A",
  raul_botero: "Romper el sistema",
  miguel_uribe: "Democrata Colombiano",
  sondra_macollins: "Independiente",
  ivan_cepeda: "Pacto Historico",
  abelardo_espriella: "Defensores de la patria",
  claudia_lopez: "Con Claudia imparables",
  sergio_fajardo: "Dignidad & Compromiso",
  roy_barreras: "La Fuerza",
  pipe_cordoba: "Independiente",
};

const PARTY_COLORS: Record<string, string> = {
  "Centro Democratico": "#6366F1",
  "Esperanza Democratica": "#EC4899",
  "Coalicion F.A.M.I.L.I.A": "#F59E0B",
  "Romper el sistema": "#14B8A6",
  "Democrata Colombiano": "#3B82F6",
  "Pacto Historico": "#EF4444",
  "Defensores de la patria": "#F97316",
  "Con Claudia imparables": "#06B6D4",
  "Dignidad & Compromiso": "#10B981",
  "La Fuerza": "#8B5CF6",
  "Independiente": "#6B7280",
};

const CANDIDATE_IDS = Object.keys(CANDIDATE_TO_PARTY);

interface PartySentimentSectionProps {
  comments: SocialComment[];
}

export function PartySentimentSection({ comments }: PartySentimentSectionProps) {
  const partyStats = useMemo<PartyStats[]>(() => {
    // Agrupar menciones por partido
    const partyMap: Record<string, { pos: number; neg: number; neu: number; candidates: Set<string> }> = {};

    for (const c of comments) {
      if (!c.entities?.length) continue;
      for (const eid of c.entities) {
        const party = CANDIDATE_TO_PARTY[eid];
        if (!party) continue;
        if (!partyMap[party]) partyMap[party] = { pos: 0, neg: 0, neu: 0, candidates: new Set() };
        partyMap[party].candidates.add(eid);
        if (c.sentiment === "positive") partyMap[party].pos++;
        else if (c.sentiment === "negative") partyMap[party].neg++;
        else partyMap[party].neu++;
      }
    }

    return Object.entries(partyMap)
      .map(([party, d]) => {
        const total = d.pos + d.neg + d.neu;
        const positivePct = total > 0 ? Math.round((d.pos / total) * 100) : 0;
        const negativePct = total > 0 ? Math.round((d.neg / total) * 100) : 0;
        return {
          party,
          candidates: Array.from(d.candidates),
          total,
          positive: d.pos,
          negative: d.neg,
          neutral: d.neu,
          positivePct,
          negativePct,
          netScore: positivePct - negativePct,
          color: PARTY_COLORS[party] || "#6B7280",
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [comments]);

  if (partyStats.length === 0) {
    return (
      <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
        <div className="flex items-center gap-2 mb-4">
          <Flag size={16} className="text-indigo-500" />
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
            Sentimiento por Partido / Movimiento
          </h3>
        </div>
        <p className="text-xs text-campaign-text-sec dark:text-slate-500 text-center py-8">Sin datos</p>
      </div>
    );
  }

  const maxTotal = Math.max(...partyStats.map(p => p.total), 1);

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center gap-2 mb-5">
        <div className="w-0.5 h-4 bg-indigo-500 rounded-full" />
        <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
          Sentimiento por Partido / Movimiento
        </h3>
      </div>

      <div className="space-y-3">
        {partyStats.map((p) => {
          const barWidth = (p.total / maxTotal) * 100;
          const netPositive = p.netScore >= 0;

          return (
            <div
              key={p.party}
              className="flex items-center gap-4 py-3 px-4 rounded-xl hover:bg-gray-50 dark:hover:bg-[#0f1729]/50 transition-colors"
            >
              {/* Color dot + Party name */}
              <div className="w-48 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-md shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="text-xs font-black text-campaign-text dark:text-white truncate">
                    {p.party}
                  </span>
                </div>
                <div className="ml-5 mt-0.5">
                  <span className="text-[8px] font-bold text-campaign-text-sec dark:text-slate-600">
                    {p.candidates.length} candidato{p.candidates.length > 1 ? "s" : ""}
                  </span>
                </div>
              </div>

              {/* Stacked sentiment bar */}
              <div className="flex-1">
                <div className="h-4 rounded-full bg-gray-100 dark:bg-[#0f1729] overflow-hidden flex" style={{ width: `${barWidth}%`, minWidth: "40px" }}>
                  <div
                    className="h-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${p.positivePct}%` }}
                  />
                  <div
                    className="h-full bg-gray-300 dark:bg-slate-600 transition-all duration-500"
                    style={{ width: `${100 - p.positivePct - p.negativePct}%` }}
                  />
                  <div
                    className="h-full bg-red-500 transition-all duration-500"
                    style={{ width: `${p.negativePct}%` }}
                  />
                </div>
              </div>

              {/* Stats */}
              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right w-12">
                  <span className="text-sm font-black text-campaign-text dark:text-white">{p.total}</span>
                  <p className="text-[7px] font-bold text-campaign-text-sec dark:text-slate-600 uppercase">menciones</p>
                </div>
                <div className={`flex items-center gap-0.5 w-14 justify-end text-xs font-black ${netPositive ? "text-emerald-500" : "text-red-500"}`}>
                  {netPositive ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                  {netPositive ? "+" : ""}{p.netScore}%
                </div>
                <div className="flex gap-2 text-[9px] font-bold w-28 justify-end">
                  <span className="text-emerald-500">{p.positivePct}%</span>
                  <span className="text-gray-400">{100 - p.positivePct - p.negativePct}%</span>
                  <span className="text-red-500">{p.negativePct}%</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
