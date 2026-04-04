"use client";

import React from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Activity,
  Loader2,
} from "lucide-react";
import type { ExamResult, ExamAlert } from "@/lib/salud/exam-types";
import ExamResultRow from "./ExamResultRow";
import ExamAlertsBanner from "./ExamAlertsBanner";

interface ExamResultsPanelProps {
  examId: string;
  examName?: string;
  examDate?: string;
  institution?: string;
  results: ExamResult[];
  alerts: ExamAlert[];
  onValidate?: () => void;
  validating?: boolean;
}

export default function ExamResultsPanel({
  examName,
  examDate,
  institution,
  results,
  alerts,
  onValidate,
  validating,
}: ExamResultsPanelProps) {
  const normalCount = results.filter((r) => r.estado_valor === "normal").length;
  const outOfRange = results.filter(
    (r) => r.estado_valor === "bajo" || r.estado_valor === "alto"
  ).length;
  const criticalCount = results.filter(
    (r) => r.estado_valor === "critico_bajo" || r.estado_valor === "critico_alto"
  ).length;

  return (
    <div className="space-y-4">
      {/* Header */}
      {(examName || examDate || institution) && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          {examName && (
            <h3 className="text-base font-bold text-slate-100">{examName}</h3>
          )}
          <div className="flex flex-wrap gap-3 mt-1 text-xs text-slate-500">
            {examDate && <span>{examDate}</span>}
            {institution && <span>{institution}</span>}
          </div>
        </div>
      )}

      {/* Alerts */}
      <ExamAlertsBanner alerts={alerts} />

      {/* Summary row */}
      {results.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="flex items-center gap-1 text-emerald-400 font-semibold">
            <CheckCircle2 size={12} />
            {normalCount} normal{normalCount !== 1 ? "es" : ""}
          </span>
          {outOfRange > 0 && (
            <span className="flex items-center gap-1 text-orange-400 font-semibold">
              <AlertTriangle size={12} />
              {outOfRange} fuera de rango
            </span>
          )}
          {criticalCount > 0 && (
            <span className="flex items-center gap-1 text-rose-400 font-semibold">
              <AlertTriangle size={12} />
              {criticalCount} critico{criticalCount !== 1 ? "s" : ""}
            </span>
          )}
          <span className="text-slate-500">
            {results.length} parametro{results.length !== 1 ? "s" : ""} total
          </span>
        </div>
      )}

      {/* Results list */}
      {results.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <Activity size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-400 font-medium">
            No hay resultados registrados
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Agregue resultados manualmente o suba un archivo para procesamiento con IA
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {results.map((result) => (
            <ExamResultRow key={result.id} result={result} />
          ))}
        </div>
      )}

      {/* Validate button */}
      {onValidate && results.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onValidate}
            disabled={validating}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
          >
            {validating ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <CheckCircle2 size={14} />
            )}
            Validar Resultados
          </button>
        </div>
      )}
    </div>
  );
}
