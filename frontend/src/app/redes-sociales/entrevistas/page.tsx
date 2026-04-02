"use client";

import { useCallback, useEffect, useState } from "react";
import { RedesSocialesTabNav } from "@/components/redes-sociales/RedesSocialesTabNav";
import type { InterviewAnalysis, CandidatePosition } from "@/types/social-media";
import { Mic, Play, ChevronDown, ChevronUp, AlertTriangle, Eye, Clock, Loader2 } from "lucide-react";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const CANDIDATE_COLORS: Record<string, string> = {
  clara_lopez: "#E53E3E", oscar_lizcano: "#DD6B20", raul_botero: "#D69E2E",
  miguel_uribe: "#38A169", sondra_macollins: "#319795", ivan_cepeda: "#3182CE",
  abelardo_espriella: "#5A67D8", claudia_lopez: "#805AD5", paloma_valencia: "#D53F8C",
  sergio_fajardo: "#718096", roy_barreras: "#E53E3E", pipe_cordoba: "#2D3748",
};

const fmt = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);

function contradictionBadge(level: string) {
  switch (level) {
    case "grave":
      return "bg-red-500/10 text-red-500";
    case "moderada":
      return "bg-orange-500/10 text-orange-500";
    default:
      return "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400";
  }
}

export default function EntrevistasPage() {
  const [candidates, setCandidates] = useState<Record<string, string>>({});
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");
  const [interviews, setInterviews] = useState<InterviewAnalysis[]>([]);
  const [positions, setPositions] = useState<CandidatePosition[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedInterview, setExpandedInterview] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // Fetch candidate names
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${PALOMA_OS_URL}/api/social/sentiment/candidates?days=30`);
        const data = await res.json();
        if (data.candidates) setCandidates(data.candidates);
      } catch (e) {
        console.error("Error fetching candidates:", e);
      }
    })();
  }, []);

  // Fetch interviews and positions when candidate selected
  const fetchData = useCallback(async () => {
    if (!selectedCandidate) {
      setInterviews([]);
      setPositions([]);
      return;
    }
    setLoading(true);
    try {
      const [intRes, posRes] = await Promise.all([
        fetch(`${PALOMA_OS_URL}/api/social/interviews?candidate=${selectedCandidate}&days=30&limit=20`),
        fetch(`${PALOMA_OS_URL}/api/social/candidate-positions?candidate=${selectedCandidate}`),
      ]);
      const intJson = await intRes.json();
      const posJson = await posRes.json();
      setInterviews(Array.isArray(intJson) ? intJson : intJson.interviews || []);
      setPositions(Array.isArray(posJson) ? posJson : posJson.positions || []);
    } catch (e) {
      console.error("Error fetching interview data:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedCandidate]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleAnalyze = async () => {
    if (!selectedCandidate) return;
    setAnalyzing(true);
    try {
      await fetch(`${PALOMA_OS_URL}/api/social/interviews/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate_id: selectedCandidate }),
      });
      await fetchData();
    } catch (e) {
      console.error("Error analyzing:", e);
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-0">
      <RedesSocialesTabNav />
      <div className="px-4 pb-6 space-y-6 animate-[fade-in-up_0.4s_ease-out]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-campaign-text dark:text-white">Entrevistas</h1>
            <p className="text-sm text-campaign-text-sec dark:text-slate-500 mt-1">
              Analisis de entrevistas en YouTube
            </p>
          </div>
          <button
            onClick={handleAnalyze}
            disabled={!selectedCandidate || analyzing}
            className="flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-campaign-primary text-white disabled:opacity-40 hover:bg-campaign-dark transition-colors"
          >
            {analyzing ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            Analizar Nuevas
          </button>
        </div>

        {/* Candidate Selector */}
        <div className="flex flex-wrap gap-2">
          {Object.entries(candidates).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSelectedCandidate((prev) => (prev === id ? "" : id))}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                selectedCandidate === id
                  ? "border-transparent text-white"
                  : "border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-[#1e3054]"
              }`}
              style={
                selectedCandidate === id
                  ? { backgroundColor: CANDIDATE_COLORS[id] || "#3182CE" }
                  : undefined
              }
            >
              {label}
            </button>
          ))}
        </div>

        {!selectedCandidate ? (
          <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-12 text-center">
            <Mic className="mx-auto mb-3 text-campaign-text-sec dark:text-slate-500" size={32} />
            <p className="text-sm text-campaign-text-sec dark:text-slate-500">
              Selecciona un candidato para ver sus entrevistas
            </p>
          </div>
        ) : loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-28 bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* Section 1: Interviews */}
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-campaign-text dark:text-white">
                Entrevistas Analizadas ({interviews.length})
              </h2>
              {interviews.length === 0 ? (
                <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
                  <p className="text-sm text-campaign-text-sec dark:text-slate-500">Sin datos</p>
                </div>
              ) : (
                interviews.map((iv) => {
                  const isExpanded = expandedInterview === iv.video_id;
                  return (
                    <div
                      key={iv.video_id}
                      className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] overflow-hidden"
                    >
                      <button
                        onClick={() => setExpandedInterview(isExpanded ? null : iv.video_id)}
                        className="w-full p-4 text-left"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <h3 className="text-sm font-semibold text-campaign-text dark:text-white truncate">
                              {iv.video_title}
                            </h3>
                            <div className="flex items-center gap-3 mt-1.5 text-xs text-campaign-text-sec dark:text-slate-500">
                              <span>{iv.channel}</span>
                              <span>{iv.published_at?.slice(0, 10)}</span>
                              <span className="flex items-center gap-1">
                                <Eye size={11} /> {fmt(iv.views)}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock size={11} /> {iv.duration}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-500">
                                {iv.positions?.length || 0} posturas
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-500/10 text-green-500">
                                {iv.promises?.length || 0} promesas
                              </span>
                              {(iv.contradictions?.length || 0) > 0 && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/10 text-red-500">
                                  {iv.contradictions.length} contradicciones
                                </span>
                              )}
                            </div>
                          </div>
                          {isExpanded ? (
                            <ChevronUp size={16} className="text-campaign-text-sec shrink-0 mt-1" />
                          ) : (
                            <ChevronDown size={16} className="text-campaign-text-sec shrink-0 mt-1" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-4 space-y-4 border-t border-gray-100 dark:border-[#1e3054] pt-4">
                          {/* Positions */}
                          {iv.positions?.length > 0 && (
                            <div>
                              <h4 className="text-xs font-bold text-campaign-text dark:text-slate-300 mb-2">
                                Posturas
                              </h4>
                              <div className="space-y-2">
                                {iv.positions.map((p, i) => (
                                  <div key={i} className="p-3 rounded-lg bg-gray-50 dark:bg-[#0f1729]">
                                    <span className="text-xs font-semibold text-campaign-primary">{p.topic}</span>
                                    <p className="text-xs text-campaign-text dark:text-slate-300 mt-0.5">{p.stance}</p>
                                    {p.quote && (
                                      <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-1 italic">
                                        &ldquo;{p.quote}&rdquo;
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Promises */}
                          {iv.promises?.length > 0 && (
                            <div>
                              <h4 className="text-xs font-bold text-campaign-text dark:text-slate-300 mb-2">
                                Promesas
                              </h4>
                              <div className="space-y-2">
                                {iv.promises.map((p, i) => (
                                  <div key={i} className="p-3 rounded-lg bg-gray-50 dark:bg-[#0f1729]">
                                    <p className="text-xs text-campaign-text dark:text-slate-300">{p.promise}</p>
                                    {p.quote && (
                                      <p className="text-[11px] text-campaign-text-sec dark:text-slate-500 mt-1 italic">
                                        &ldquo;{p.quote}&rdquo;
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Contradictions */}
                          {iv.contradictions?.length > 0 && (
                            <div>
                              <h4 className="text-xs font-bold text-red-500 flex items-center gap-1 mb-2">
                                <AlertTriangle size={12} /> Contradicciones
                              </h4>
                              <div className="space-y-2">
                                {iv.contradictions.map((c, i) => (
                                  <div key={i} className="p-3 rounded-lg bg-red-50 dark:bg-red-500/5 border border-red-100 dark:border-red-500/20">
                                    <div className="flex items-center justify-between mb-1">
                                      <span className="text-xs font-semibold text-campaign-text dark:text-white">
                                        {c.topic}
                                      </span>
                                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${contradictionBadge(c.level)}`}>
                                        {c.level}
                                      </span>
                                    </div>
                                    <p className="text-xs text-campaign-text-sec dark:text-slate-400">
                                      <strong>Antes:</strong> {c.previous_stance}
                                    </p>
                                    <p className="text-xs text-campaign-text-sec dark:text-slate-400">
                                      <strong>Ahora:</strong> {c.current_stance}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {iv.video_url && (
                            <a
                              href={iv.video_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-campaign-primary hover:underline"
                            >
                              <Play size={12} /> Ver en YouTube
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Section 2: Candidate Positions */}
            {positions.length > 0 && (
              <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-6">
                <h2 className="text-sm font-bold text-campaign-text dark:text-white mb-4">
                  Posturas del Candidato
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-campaign-text-sec dark:text-slate-500 border-b border-gray-100 dark:border-[#1e3054]">
                        <th className="px-4 py-3 font-medium">Tema</th>
                        <th className="px-4 py-3 font-medium">Postura Actual</th>
                        <th className="px-4 py-3 font-medium">Historial</th>
                        <th className="px-4 py-3 font-medium">Actualizado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions.map((p) => (
                        <tr
                          key={p.topic}
                          className="border-b border-gray-50 dark:border-[#1e3054]/50 hover:bg-gray-50 dark:hover:bg-[#1a2844] transition-colors"
                        >
                          <td className="px-4 py-3 font-medium text-campaign-text dark:text-white">{p.topic}</td>
                          <td className="px-4 py-3 text-campaign-text-sec dark:text-slate-300 max-w-[300px] truncate">
                            {p.current_stance}
                          </td>
                          <td className="px-4 py-3 text-campaign-text-sec dark:text-slate-400">
                            {p.history?.length || 0} registros
                          </td>
                          <td className="px-4 py-3 text-xs text-campaign-text-sec dark:text-slate-500">
                            {p.updated_at?.slice(0, 10)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
