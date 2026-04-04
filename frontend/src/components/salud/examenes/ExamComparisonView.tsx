"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ArrowRight,
  ArrowDown,
  ArrowUp,
  Minus,
  Loader2,
  AlertTriangle,
  GitCompareArrows,
  Bot,
  Sparkles,
} from "lucide-react";
import { motion } from "framer-motion";
import type { MedicalExam, ExamComparison } from "@/lib/salud/exam-types";
import { fetchPatientExams, compareExams } from "@/lib/salud/exam-api";

interface ExamComparisonViewProps {
  pacienteId: string;
  initialExamId?: string;
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "---";
  try {
    return new Date(dateStr).toLocaleDateString("es-CO", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

const SIGNIFICANCE_STYLES: Record<string, { bg: string; text: string }> = {
  alta: { bg: "bg-rose-500/10", text: "text-rose-400" },
  media: { bg: "bg-amber-500/10", text: "text-amber-400" },
  baja: { bg: "bg-blue-500/10", text: "text-blue-400" },
  normal: { bg: "bg-slate-800/50", text: "text-slate-400" },
};

export default function ExamComparisonView({
  pacienteId,
  initialExamId,
}: ExamComparisonViewProps) {
  const [exams, setExams] = useState<MedicalExam[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);

  const [examAId, setExamAId] = useState(initialExamId ?? "");
  const [examBId, setExamBId] = useState("");

  const [comparison, setComparison] = useState<ExamComparison | null>(null);
  const [loadingComparison, setLoadingComparison] = useState(false);
  const [error, setError] = useState("");

  const loadExams = useCallback(async () => {
    setLoadingExams(true);
    try {
      const data = await fetchPatientExams(pacienteId);
      setExams(data);
    } catch {
      // silent
    } finally {
      setLoadingExams(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const handleCompare = async () => {
    if (!examAId || !examBId) return;
    setLoadingComparison(true);
    setError("");
    setComparison(null);
    try {
      const res = await compareExams(examAId, examBId);
      setComparison(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al comparar examenes");
    } finally {
      setLoadingComparison(false);
    }
  };

  const examA = exams.find((e) => e.id === examAId);
  const examB = exams.find((e) => e.id === examBId);

  const selectCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <GitCompareArrows size={16} className="text-purple-400" />
        <h3 className="text-sm font-bold text-slate-200">Comparacion de Examenes</h3>
        <span className="inline-flex items-center gap-1 text-[10px] text-purple-400 font-semibold">
          <Bot size={10} />
          IA
        </span>
      </div>

      {/* Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto] gap-3 items-end">
        <div>
          <label className="text-[10px] text-slate-500 uppercase tracking-wider mb-1 block">
            Examen A (anterior)
          </label>
          {loadingExams ? (
            <div className="flex items-center gap-2 py-2">
              <Loader2 size={14} className="animate-spin text-slate-500" />
              <span className="text-xs text-slate-500">Cargando...</span>
            </div>
          ) : (
            <select
              className={selectCls}
              value={examBId}
              onChange={(e) => setExamBId(e.target.value)}
            >
              <option value="">Seleccionar examen anterior...</option>
              {exams
                .filter((e) => e.id !== examAId)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre_examen} - {formatDate(e.fecha_realizacion)}
                  </option>
                ))}
            </select>
          )}
        </div>

        <div className="hidden md:flex items-center justify-center pb-1">
          <ArrowRight size={18} className="text-slate-600" />
        </div>

        <div>
          <label className="text-[10px] text-slate-500 uppercase tracking-wider mb-1 block">
            Examen B (actual)
          </label>
          {loadingExams ? (
            <div className="flex items-center gap-2 py-2">
              <Loader2 size={14} className="animate-spin text-slate-500" />
              <span className="text-xs text-slate-500">Cargando...</span>
            </div>
          ) : (
            <select
              className={selectCls}
              value={examAId}
              onChange={(e) => setExamAId(e.target.value)}
            >
              <option value="">Seleccionar examen actual...</option>
              {exams
                .filter((e) => e.id !== examBId)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre_examen} - {formatDate(e.fecha_realizacion)}
                  </option>
                ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={handleCompare}
          disabled={!examAId || !examBId || loadingComparison}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
        >
          {loadingComparison ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Sparkles size={14} />
          )}
          Comparar
        </button>
      </div>

      {/* Selected exams summary */}
      {(examA || examB) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {examB && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">Examen A (anterior)</p>
              <p className="text-xs font-semibold text-slate-200 mt-1">{examB.nombre_examen}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {formatDate(examB.fecha_realizacion)} &middot; {examB.institucion_realizacion || "---"}
              </p>
            </div>
          )}
          {examA && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider">Examen B (actual)</p>
              <p className="text-xs font-semibold text-slate-200 mt-1">{examA.nombre_examen}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {formatDate(examA.fecha_realizacion)} &middot; {examA.institucion_realizacion || "---"}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Loading */}
      {loadingComparison && (
        <div className="flex items-center justify-center gap-3 py-12">
          <div className="relative">
            <Loader2 size={20} className="animate-spin text-purple-400" />
            <div className="absolute inset-0 animate-ping opacity-20">
              <Loader2 size={20} className="text-purple-400" />
            </div>
          </div>
          <span className="text-sm text-slate-400 animate-pulse">Comparando examenes con IA...</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20">
          <AlertTriangle size={14} className="text-rose-400 shrink-0" />
          <p className="text-xs text-rose-400">{error}</p>
        </div>
      )}

      {/* Comparison Results */}
      {comparison && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4"
        >
          {/* Summary */}
          <div className="rounded-xl border border-purple-500/20 bg-gradient-to-br from-purple-500/5 to-slate-900 p-4">
            <div className="flex items-center gap-2 mb-2">
              <Bot size={14} className="text-purple-400" />
              <p className="text-[10px] text-purple-400 uppercase tracking-wider font-semibold">Resumen de Comparacion</p>
            </div>
            <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
              {comparison.resumen}
            </p>
          </div>

          {/* Changes Table */}
          {comparison.cambios.length > 0 && (
            <div className="rounded-xl border border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900/80 border-b border-slate-800">
                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                  Cambios Detallados ({comparison.cambios.length})
                </p>
              </div>
              <div className="divide-y divide-slate-800/50">
                {comparison.cambios.map((c, i) => {
                  const sStyle = SIGNIFICANCE_STYLES[c.significancia] ?? SIGNIFICANCE_STYLES.normal;
                  const isUp = c.cambio.startsWith("+") || c.cambio.toLowerCase().includes("aument");
                  const isDown = c.cambio.startsWith("-") || c.cambio.toLowerCase().includes("disminu");
                  return (
                    <div
                      key={i}
                      className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 px-4 py-3 hover:bg-slate-900/30 transition-colors"
                    >
                      <p className="text-xs font-semibold text-slate-200">{c.parametro}</p>
                      <p className="text-xs text-slate-500 font-mono">{c.antes}</p>
                      <div className="flex items-center">
                        {isUp ? (
                          <ArrowUp size={12} className="text-orange-400" />
                        ) : isDown ? (
                          <ArrowDown size={12} className="text-blue-400" />
                        ) : (
                          <Minus size={12} className="text-slate-500" />
                        )}
                      </div>
                      <p className="text-xs text-slate-200 font-mono">{c.despues}</p>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${sStyle.bg} ${sStyle.text}`}>
                        {c.significancia}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Improvements & Deteriorations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {comparison.mejoras.length > 0 && (
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <p className="text-[10px] text-emerald-400 uppercase tracking-wider font-semibold mb-2">
                  Mejoras ({comparison.mejoras.length})
                </p>
                <ul className="space-y-1.5">
                  {comparison.mejoras.map((m, i) => (
                    <li key={i} className="text-xs text-emerald-300 flex items-start gap-2">
                      <ArrowUp size={10} className="mt-0.5 shrink-0" />
                      <span>{m}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.deterioros.length > 0 && (
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4">
                <p className="text-[10px] text-rose-400 uppercase tracking-wider font-semibold mb-2">
                  Deterioros ({comparison.deterioros.length})
                </p>
                <ul className="space-y-1.5">
                  {comparison.deterioros.map((d, i) => (
                    <li key={i} className="text-xs text-rose-300 flex items-start gap-2">
                      <ArrowDown size={10} className="mt-0.5 shrink-0" />
                      <span>{d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Recommendations */}
          {comparison.recomendaciones.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold mb-2">
                Recomendaciones
              </p>
              <ul className="space-y-1.5">
                {comparison.recomendaciones.map((r, i) => (
                  <li key={i} className="text-xs text-slate-300 flex items-start gap-2">
                    <span className="text-purple-400 mt-0.5 shrink-0">&#8226;</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.div>
      )}

      {/* Empty state */}
      {!comparison && !loadingComparison && !error && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <GitCompareArrows size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-400 font-medium">
            Seleccione dos examenes para comparar
          </p>
          <p className="text-xs text-slate-500 mt-1">
            La IA analizara los cambios entre ambos examenes
          </p>
        </div>
      )}
    </div>
  );
}
