"use client";

import React, { useState } from "react";
import {
  Bot,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Lightbulb,
  TrendingUp,
  Shield,
  ClipboardList,
  Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type {
  ConsolidatedSummary,
  ExamSuggestion,
  PatternAnalysis,
} from "@/lib/salud/exam-types";
import {
  generateConsolidatedSummary,
  suggestExams,
  detectPatterns,
} from "@/lib/salud/exam-api";

interface ExamAIPanelProps {
  pacienteId: string;
}

const PRIORIDAD_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  alta: { bg: "bg-rose-500/10", text: "text-rose-400", border: "border-rose-500/30" },
  media: { bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/30" },
  baja: { bg: "bg-blue-500/10", text: "text-blue-400", border: "border-blue-500/30" },
};

const SEVERITY_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  alta: { bg: "bg-rose-500/10", text: "text-rose-400", border: "border-rose-500/30" },
  media: { bg: "bg-amber-500/10", text: "text-amber-400", border: "border-amber-500/30" },
  baja: { bg: "bg-blue-500/10", text: "text-blue-400", border: "border-blue-500/30" },
  critica: { bg: "bg-rose-500/15", text: "text-rose-300", border: "border-rose-500/40" },
};

function AIContentText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
      {parts.map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong key={i} className="text-slate-100 font-semibold">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </p>
  );
}

function AIIndicator() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] text-purple-400 font-semibold">
      <Bot size={10} />
      IA
    </span>
  );
}

function CollapsibleSection({
  title,
  icon: Icon,
  defaultOpen = false,
  children,
  actionButton,
}: {
  title: string;
  icon: React.ElementType;
  defaultOpen?: boolean;
  children: React.ReactNode;
  actionButton?: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setOpen(!open); }}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-800/30 transition-colors cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <Icon size={14} className="text-purple-400" />
          <span className="text-xs font-semibold text-slate-200">{title}</span>
          <AIIndicator />
        </div>
        <div className="flex items-center gap-2">
          {actionButton && <div onClick={(e) => e.stopPropagation()}>{actionButton}</div>}
          {open ? (
            <ChevronUp size={14} className="text-slate-500" />
          ) : (
            <ChevronDown size={14} className="text-slate-500" />
          )}
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 border-t border-slate-800/50">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PulsingLoader({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-8">
      <div className="relative">
        <Loader2 size={20} className="animate-spin text-purple-400" />
        <div className="absolute inset-0 animate-ping opacity-20">
          <Loader2 size={20} className="text-purple-400" />
        </div>
      </div>
      <span className="text-sm text-slate-400 animate-pulse">{text}</span>
    </div>
  );
}

function BulletList({ items, color = "text-slate-300" }: { items: string[]; color?: string }) {
  if (items.length === 0) return null;
  return (
    <ul className="space-y-1.5 mt-2">
      {items.map((item, i) => (
        <li key={i} className={`text-xs ${color} flex items-start gap-2`}>
          <span className="text-purple-500 mt-0.5 shrink-0">&#8226;</span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ExamAIPanel({ pacienteId }: ExamAIPanelProps) {
  // Consolidated Summary
  const [summary, setSummary] = useState<ConsolidatedSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState("");

  // Suggestions
  const [suggestions, setSuggestions] = useState<ExamSuggestion[] | null>(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState("");

  // Patterns
  const [patterns, setPatterns] = useState<PatternAnalysis | null>(null);
  const [loadingPatterns, setLoadingPatterns] = useState(false);
  const [patternsError, setPatternsError] = useState("");

  const handleGenerateSummary = async () => {
    setLoadingSummary(true);
    setSummaryError("");
    try {
      const res = await generateConsolidatedSummary(pacienteId);
      setSummary(res);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "Error al generar resumen");
    } finally {
      setLoadingSummary(false);
    }
  };

  const handleSuggestExams = async () => {
    setLoadingSuggestions(true);
    setSuggestionsError("");
    try {
      const res = await suggestExams(pacienteId);
      setSuggestions(res);
    } catch (err) {
      setSuggestionsError(err instanceof Error ? err.message : "Error al obtener sugerencias");
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleDetectPatterns = async () => {
    setLoadingPatterns(true);
    setPatternsError("");
    try {
      const res = await detectPatterns(pacienteId);
      setPatterns(res);
    } catch (err) {
      setPatternsError(err instanceof Error ? err.message : "Error al detectar patrones");
    } finally {
      setLoadingPatterns(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center gap-2 mb-1">
        <div className="w-7 h-7 rounded-lg bg-purple-500/15 flex items-center justify-center">
          <Sparkles size={14} className="text-purple-400" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-200">Analisis con IA</h3>
          <p className="text-[10px] text-slate-500">Insights avanzados generados por inteligencia artificial</p>
        </div>
      </div>

      {/* Consolidated Summary */}
      <CollapsibleSection
        title="Resumen Consolidado"
        icon={ClipboardList}
        defaultOpen={true}
        actionButton={
          !summary && !loadingSummary ? (
            <button
              type="button"
              onClick={handleGenerateSummary}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-semibold transition-colors"
            >
              <Sparkles size={10} />
              Generar Resumen
            </button>
          ) : undefined
        }
      >
        {loadingSummary && <PulsingLoader text="Generando resumen consolidado..." />}
        {summaryError && (
          <div className="flex items-center gap-2 mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <p className="text-xs text-rose-400">{summaryError}</p>
            <button
              type="button"
              onClick={handleGenerateSummary}
              className="ml-auto text-[10px] text-rose-300 hover:text-rose-200 font-semibold"
            >
              Reintentar
            </button>
          </div>
        )}
        {!summary && !loadingSummary && !summaryError && (
          <div className="text-center py-6">
            <Bot size={28} className="text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500">
              Genera un resumen consolidado de todos los examenes del paciente
            </p>
          </div>
        )}
        {summary && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-4 mt-3"
          >
            <div>
              <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Resumen General</p>
              <AIContentText text={summary.resumen_general} />
            </div>

            {summary.hallazgos_clave.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Hallazgos Clave</p>
                <BulletList items={summary.hallazgos_clave} color="text-emerald-300" />
              </div>
            )}

            {summary.factores_riesgo.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Factores de Riesgo</p>
                <BulletList items={summary.factores_riesgo} color="text-amber-300" />
              </div>
            )}

            {summary.areas_mejora.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Areas de Mejora</p>
                <BulletList items={summary.areas_mejora} />
              </div>
            )}

            {summary.seguimiento_recomendado.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Seguimiento Recomendado</p>
                <BulletList items={summary.seguimiento_recomendado} color="text-blue-300" />
              </div>
            )}

            {summary.examenes_prioritarios.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Examenes Prioritarios</p>
                <BulletList items={summary.examenes_prioritarios} color="text-rose-300" />
              </div>
            )}
          </motion.div>
        )}
      </CollapsibleSection>

      {/* Exam Suggestions */}
      <CollapsibleSection
        title="Examenes Sugeridos"
        icon={Lightbulb}
        actionButton={
          !suggestions && !loadingSuggestions ? (
            <button
              type="button"
              onClick={handleSuggestExams}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-semibold transition-colors"
            >
              <Sparkles size={10} />
              Obtener Sugerencias
            </button>
          ) : undefined
        }
      >
        {loadingSuggestions && <PulsingLoader text="Analizando historial para sugerencias..." />}
        {suggestionsError && (
          <div className="flex items-center gap-2 mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <p className="text-xs text-rose-400">{suggestionsError}</p>
            <button
              type="button"
              onClick={handleSuggestExams}
              className="ml-auto text-[10px] text-rose-300 hover:text-rose-200 font-semibold"
            >
              Reintentar
            </button>
          </div>
        )}
        {!suggestions && !loadingSuggestions && !suggestionsError && (
          <div className="text-center py-6">
            <Lightbulb size={28} className="text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500">
              Obtiene sugerencias de examenes basadas en el historial del paciente
            </p>
          </div>
        )}
        {suggestions && suggestions.length === 0 && (
          <div className="text-center py-6 mt-3">
            <Lightbulb size={28} className="text-emerald-500/40 mx-auto mb-2" />
            <p className="text-xs text-slate-400 font-medium">No hay sugerencias adicionales</p>
            <p className="text-[10px] text-slate-500 mt-1">El paciente tiene un historial de examenes actualizado</p>
          </div>
        )}
        {suggestions && suggestions.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3"
          >
            {suggestions.map((s, i) => {
              const pStyle = PRIORIDAD_STYLES[s.prioridad] ?? PRIORIDAD_STYLES.baja;
              return (
                <div
                  key={i}
                  className={`rounded-lg border ${pStyle.border} ${pStyle.bg} p-3 space-y-2`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-200">{s.nombre}</p>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${pStyle.bg} ${pStyle.text} border ${pStyle.border}`}>
                      {s.prioridad}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{s.razon}</p>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>Frecuencia: {s.frecuencia_recomendada}</span>
                    {s.ultima_fecha && <span>Ultimo: {s.ultima_fecha}</span>}
                  </div>
                </div>
              );
            })}
          </motion.div>
        )}
      </CollapsibleSection>

      {/* Detected Patterns */}
      <CollapsibleSection
        title="Patrones Detectados"
        icon={TrendingUp}
        actionButton={
          !patterns && !loadingPatterns ? (
            <button
              type="button"
              onClick={handleDetectPatterns}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-semibold transition-colors"
            >
              <Sparkles size={10} />
              Detectar Patrones
            </button>
          ) : undefined
        }
      >
        {loadingPatterns && <PulsingLoader text="Analizando patrones longitudinales..." />}
        {patternsError && (
          <div className="flex items-center gap-2 mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/20">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <p className="text-xs text-rose-400">{patternsError}</p>
            <button
              type="button"
              onClick={handleDetectPatterns}
              className="ml-auto text-[10px] text-rose-300 hover:text-rose-200 font-semibold"
            >
              Reintentar
            </button>
          </div>
        )}
        {!patterns && !loadingPatterns && !patternsError && (
          <div className="text-center py-6">
            <TrendingUp size={28} className="text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500">
              Detecta patrones longitudinales y correlaciones en los examenes
            </p>
          </div>
        )}
        {patterns && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-4 mt-3"
          >
            {/* Patterns */}
            {patterns.patrones.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-2">Patrones</p>
                <div className="space-y-2">
                  {patterns.patrones.map((p, i) => {
                    const sStyle = SEVERITY_STYLES[p.severidad] ?? SEVERITY_STYLES.baja;
                    return (
                      <div
                        key={i}
                        className={`rounded-lg border ${sStyle.border} ${sStyle.bg} p-3`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <p className="text-xs font-semibold text-slate-200">
                            {p.parametro} &mdash; {p.patron}
                          </p>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold shrink-0 ${sStyle.text} ${sStyle.bg} border ${sStyle.border}`}>
                            {p.severidad}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{p.descripcion}</p>
                        <p className="text-[10px] text-slate-500 mt-1.5">
                          <Shield size={9} className="inline mr-1" />
                          {p.recomendacion}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Correlations */}
            {patterns.correlaciones.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Correlaciones</p>
                <BulletList items={patterns.correlaciones} color="text-blue-300" />
              </div>
            )}

            {/* Warnings */}
            {patterns.advertencias.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Advertencias</p>
                <BulletList items={patterns.advertencias} color="text-amber-300" />
              </div>
            )}

            {/* Recommendations */}
            {patterns.recomendaciones.length > 0 && (
              <div>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Recomendaciones</p>
                <BulletList items={patterns.recomendaciones} color="text-emerald-300" />
              </div>
            )}

            {patterns.patrones.length === 0 &&
              patterns.correlaciones.length === 0 &&
              patterns.advertencias.length === 0 &&
              patterns.recomendaciones.length === 0 && (
                <div className="text-center py-4">
                  <p className="text-xs text-slate-500">No se detectaron patrones significativos</p>
                </div>
              )}
          </motion.div>
        )}
      </CollapsibleSection>
    </div>
  );
}
