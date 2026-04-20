"use client";

import { useMemo } from "react";
import { Crown, TrendingUp, TrendingDown, Medal, Star, Trophy } from "lucide-react";
import { CANDIDATE_COLORS, ALL_CANDIDATE_IDS } from "./CandidateSelector";
import type { SocialComment } from "@/types/social-media";

interface CandidateStats {
  id: string;
  label: string;
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  positivePct: number;
  negativePct: number;
  netScore: number; // positivos - negativos (favorabilidad neta)
  crisisCount: number;
}

interface CandidateRankingGridProps {
  comments: SocialComment[];
  candidates: Record<string, string>;
  onCandidateClick?: (candidateId: string) => void;
}

const CANDIDATE_PARTIES: Record<string, string> = {
  clara_lopez: "Esperanza Democratica",
  oscar_lizcano: "Coalicion F.A.M.I.L.I.A",
  raul_botero: "Romper el sistema",
  miguel_uribe: "Democrata Colombiano",
  sondra_macollins: "La abogada de hierro",
  ivan_cepeda: "Pacto Historico",
  abelardo_espriella: "Defensores de la patria",
  claudia_lopez: "Con Claudia imparables",
  paloma_valencia: "Centro Democratico",
  sergio_fajardo: "Dignidad & Compromiso",
  roy_barreras: "La Fuerza",
  pipe_cordoba: "Independiente",
};

const CANDIDATE_IDS = ALL_CANDIDATE_IDS;

const RANK_ICONS = [Crown, Trophy, Medal];
const RANK_MEDAL_COLORS = ["#F59E0B", "#94A3B8", "#CD7F32"];

export function CandidateRankingGrid({ comments, candidates, onCandidateClick }: CandidateRankingGridProps) {
  const stats = useMemo<CandidateStats[]>(() => {
    const map: Record<string, { pos: number; neg: number; neu: number; crisis: number }> = {};

    for (const c of comments) {
      if (!c.entities?.length) continue;
      for (const eid of c.entities) {
        if (!CANDIDATE_IDS.includes(eid)) continue;
        if (!map[eid]) map[eid] = { pos: 0, neg: 0, neu: 0, crisis: 0 };
        if (c.sentiment === "positive") map[eid].pos++;
        else if (c.sentiment === "negative") map[eid].neg++;
        else map[eid].neu++;
        if (c.is_crisis) map[eid].crisis++;
      }
    }

    return CANDIDATE_IDS
      .filter(id => map[id] || candidates[id])
      .map((id) => {
        const d = map[id] || { pos: 0, neg: 0, neu: 0, crisis: 0 };
        const total = d.pos + d.neg + d.neu;
        const positivePct = total > 0 ? Math.round((d.pos / total) * 100) : 0;
        const negativePct = total > 0 ? Math.round((d.neg / total) * 100) : 0;
        return {
          id,
          label: candidates[id] || id.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
          total,
          positive: d.pos,
          negative: d.neg,
          neutral: d.neu,
          positivePct,
          negativePct,
          netScore: positivePct - negativePct,
          crisisCount: d.crisis,
        };
      })
      // Ordenar por favorabilidad neta (positivo% - negativo%), mayor primero
      .sort((a, b) => b.netScore - a.netScore);
  }, [comments, candidates]);

  // Solo top 5
  const top5 = stats.slice(0, 5);

  if (top5.length === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-campaign-text-sec dark:text-slate-500">
        Sin datos de candidatos
      </div>
    );
  }

  const today = new Date().toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <div className="w-0.5 h-4 bg-amber-500 rounded-full" />
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-campaign-text-sec/60 dark:text-slate-500">
            Ranking del Dia
          </h3>
        </div>
        <span className="text-[10px] font-bold text-campaign-text-sec dark:text-slate-500">
          {today}
        </span>
      </div>

      {/* Top 5 list */}
      <div className="space-y-3">
        {top5.map((s, idx) => {
          const isPaloma = s.id === "paloma_valencia";
          const color = CANDIDATE_COLORS[s.id] || "#6B7280";
          const party = CANDIDATE_PARTIES[s.id] || "";
          const RankIcon = RANK_ICONS[idx] || null;
          const medalColor = RANK_MEDAL_COLORS[idx] || color;
          const netPositive = s.netScore >= 0;

          const clickable = Boolean(onCandidateClick);
          return (
            <div
              key={s.id}
              onClick={clickable ? () => onCandidateClick?.(s.id) : undefined}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              className={`relative flex items-center gap-4 rounded-2xl border p-4 transition-all duration-300 ${
                clickable ? "cursor-pointer hover:shadow-lg hover:scale-[1.01]" : "hover:shadow-md"
              } ${
                isPaloma
                  ? "bg-gradient-to-r from-violet-500/10 via-purple-500/5 to-transparent border-violet-500/30 ring-1 ring-violet-500/20"
                  : "bg-gray-50/50 dark:bg-[#0f1729]/50 border-gray-100 dark:border-[#1e3054]"
              }`}
              title={clickable ? `Ver menciones de ${s.label}` : undefined}
            >
              {/* Paloma badge */}
              {isPaloma && (
                <div className="absolute -top-2 right-3 bg-violet-500 text-white text-[7px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-0.5 shadow-lg shadow-violet-500/30">
                  <Star size={7} fill="currentColor" />
                  Destacado
                </div>
              )}

              {/* Rank number */}
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-lg"
                style={{
                  backgroundColor: idx < 3 ? `${medalColor}20` : `${color}15`,
                  border: `2px solid ${idx < 3 ? medalColor : color}40`,
                }}
              >
                {RankIcon ? (
                  <RankIcon size={18} style={{ color: medalColor }} />
                ) : (
                  <span className="text-sm font-black" style={{ color }}>{idx + 1}</span>
                )}
              </div>

              {/* Name + party */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <p className={`text-sm font-black truncate ${
                    isPaloma ? "text-violet-600 dark:text-violet-300" : "text-campaign-text dark:text-white"
                  }`}>
                    {s.label}
                  </p>
                </div>
                <p className="text-[9px] font-bold text-campaign-text-sec dark:text-slate-500 ml-4 truncate">
                  {party}
                </p>
              </div>

              {/* Net score (favorabilidad neta) */}
              <div className="flex flex-col items-end shrink-0">
                <div className={`flex items-center gap-1 text-lg font-black ${
                  netPositive ? "text-emerald-500" : "text-red-500"
                }`}>
                  {netPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                  {netPositive ? "+" : ""}{s.netScore}%
                </div>
                <span className="text-[9px] font-bold text-campaign-text-sec dark:text-slate-500">
                  favorabilidad neta
                </span>
              </div>

              {/* Sentiment bar */}
              <div className="w-28 shrink-0 hidden md:block">
                {s.total > 0 ? (
                  <div>
                    <div className="h-2 rounded-full bg-gray-100 dark:bg-[#0f1729] overflow-hidden flex">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-500"
                        style={{ width: `${s.positivePct}%` }}
                      />
                      <div
                        className="h-full bg-gray-300 dark:bg-slate-600 transition-all duration-500"
                        style={{ width: `${100 - s.positivePct - s.negativePct}%` }}
                      />
                      <div
                        className="h-full bg-red-500 transition-all duration-500"
                        style={{ width: `${s.negativePct}%` }}
                      />
                    </div>
                    <div className="flex justify-between mt-1">
                      <span className="text-[8px] font-bold text-emerald-500">{s.positivePct}%</span>
                      <span className="text-[8px] font-bold text-red-500">{s.negativePct}%</span>
                    </div>
                  </div>
                ) : (
                  <span className="text-[9px] text-campaign-text-sec/40">Sin datos</span>
                )}
              </div>

              {/* Mentions count */}
              <div className="text-right shrink-0 hidden sm:block">
                <p className="text-sm font-black text-campaign-text dark:text-white">{s.total}</p>
                <span className="text-[8px] font-bold text-campaign-text-sec dark:text-slate-500 uppercase">menciones</span>
              </div>

              {/* Crisis badge */}
              {s.crisisCount > 0 && (
                <span className="text-[8px] font-black px-1.5 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20 shrink-0">
                  {s.crisisCount} crisis
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
