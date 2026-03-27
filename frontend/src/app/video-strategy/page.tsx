"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Video, ChevronDown, ChevronUp, Film, Clock, Music, ListOrdered, Loader2 } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

interface VideoBrief {
  id: string;
  platform: string;
  topic: string;
  format: string;
  duration: string;
  hook: string;
  script?: string;
  shot_list?: string[];
  music_suggestions?: string[];
}

interface WeeklyPlan {
  week: string;
  theme: string;
  goals: string[];
  briefs_count: number;
  summary?: string;
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

const PLATFORM_COLORS: Record<string, string> = {
  tiktok: "bg-black text-white border border-white/20",
  youtube: "bg-red-600 text-white",
  instagram: "bg-gradient-to-r from-purple-600 to-pink-500 text-white",
  reels: "bg-gradient-to-r from-purple-600 to-pink-500 text-white",
  shorts: "bg-red-600 text-white",
};

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export default function VideoStrategyPage() {
  const [briefs, setBriefs] = useState<VideoBrief[]>([]);
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [briefsRes, planRes] = await Promise.all([
        fetch("/api/video/briefs"),
        fetch("/api/video/weekly-plan"),
      ]);
      if (briefsRes.ok) {
        const data = await briefsRes.json();
        setBriefs(data.briefs ?? data ?? []);
      }
      if (planRes.ok) {
        const data = await planRes.json();
        setWeeklyPlan(data.plan ?? data ?? null);
      }
    } catch (err) {
      console.error("Error fetching video data:", err);
      setError("No se pudo conectar con el servidor");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const toggleCard = (id: string) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (loading) {
    return (
      <div className="w-full min-h-[60vh] bg-[#080E1A] flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-slate-400">Cargando estrategia de video...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-h-[60vh] bg-[#080E1A] rounded-xl p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
          <Video size={20} className="text-red-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Estrategia de Video</h1>
          <p className="text-xs text-slate-400">Briefs, guiones y plan semanal</p>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-2xl border border-red-500/30 bg-red-950/20 p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-3" />
          <p className="text-white font-semibold mb-2">Error de conexion</p>
          <p className="text-sm text-slate-400 mb-4">{error}</p>
          <button
            onClick={() => { setError(null); setLoading(true); fetchData(); }}
            className="px-4 py-2 rounded-lg bg-campaign-primary/30 border border-campaign-yellow/30 text-campaign-yellow text-sm hover:bg-campaign-primary/50 transition-colors"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Weekly Plan */}
      {weeklyPlan && (
        <div className="bg-gradient-to-r from-[#0c1425] to-[#111c35] border border-[#1e3054] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wide">
              Plan Semanal
            </h2>
            {weeklyPlan.week && (
              <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-3 py-1 rounded-full border border-cyan-500/20">
                {weeklyPlan.week}
              </span>
            )}
          </div>

          {weeklyPlan.theme && (
            <p className="text-sm text-slate-300">
              <span className="text-slate-500 font-semibold">Tema:</span> {weeklyPlan.theme}
            </p>
          )}

          {weeklyPlan.summary && (
            <p className="text-xs text-slate-400 leading-relaxed">{weeklyPlan.summary}</p>
          )}

          {weeklyPlan.goals && weeklyPlan.goals.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Objetivos</p>
              <ul className="space-y-1">
                {weeklyPlan.goals.map((g, i) => (
                  <li key={i} className="text-xs text-slate-400 flex items-start space-x-2">
                    <span className="text-cyan-400 mt-0.5">-</span>
                    <span>{g}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-slate-500">
            {weeklyPlan.briefs_count} briefs programados
          </p>
        </div>
      )}

      {/* Video Briefs */}
      {briefs.length === 0 ? (
        <div className="bg-[#0c1425] border border-[#1e3054] rounded-xl p-12 text-center">
          <Film size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">No hay briefs de video disponibles</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {briefs.map((brief) => {
            const expanded = !!expandedCards[brief.id];
            return (
              <div
                key={brief.id}
                className="bg-[#0c1425] border border-[#1e3054] rounded-xl overflow-hidden hover:border-[#2a4070] transition-colors"
              >
                {/* Card header */}
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        PLATFORM_COLORS[brief.platform?.toLowerCase()] ?? "bg-slate-600 text-white"
                      }`}
                    >
                      {brief.platform}
                    </span>
                    <div className="flex items-center space-x-1.5 text-xs text-slate-500">
                      <Clock size={12} />
                      <span>{brief.duration}</span>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-white">{brief.topic}</h3>

                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-white/5 px-2 py-0.5 rounded">
                      {brief.format}
                    </span>
                  </div>

                  {brief.hook && (
                    <div className="bg-campaign-yellow/5 border border-campaign-yellow/10 rounded-lg p-3">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-campaign-yellow mb-1">Hook</p>
                      <p className="text-xs text-slate-300">{brief.hook}</p>
                    </div>
                  )}

                  {/* Script preview (collapsed) */}
                  {brief.script && !expanded && (
                    <p className="text-xs text-slate-500 line-clamp-2">{brief.script}</p>
                  )}
                </div>

                {/* Expandable details */}
                {expanded && (
                  <div className="px-4 pb-4 space-y-3 border-t border-[#1e3054] pt-3">
                    {brief.script && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Guion Completo</p>
                        <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed bg-white/5 p-3 rounded-lg">
                          {brief.script}
                        </p>
                      </div>
                    )}

                    {brief.shot_list && brief.shot_list.length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1">
                          <ListOrdered size={10} />
                          <span>Lista de Tomas</span>
                        </p>
                        <ol className="space-y-1">
                          {brief.shot_list.map((shot, i) => (
                            <li key={i} className="text-xs text-slate-400 flex items-start space-x-2">
                              <span className="text-cyan-400 font-bold min-w-[16px]">{i + 1}.</span>
                              <span>{shot}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {brief.music_suggestions && brief.music_suggestions.length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center space-x-1">
                          <Music size={10} />
                          <span>Musica Sugerida</span>
                        </p>
                        <ul className="space-y-1">
                          {brief.music_suggestions.map((m, i) => (
                            <li key={i} className="text-xs text-slate-400">- {m}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Toggle button */}
                {(brief.script || brief.shot_list || brief.music_suggestions) && (
                  <button
                    onClick={() => toggleCard(brief.id)}
                    className="w-full px-4 py-2.5 flex items-center justify-center space-x-1.5 text-xs font-semibold text-slate-500 hover:text-slate-300 bg-white/[0.02] hover:bg-white/5 transition-colors border-t border-[#1e3054]"
                  >
                    {expanded ? (
                      <>
                        <ChevronUp size={14} />
                        <span>Menos detalles</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown size={14} />
                        <span>Ver detalles</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
