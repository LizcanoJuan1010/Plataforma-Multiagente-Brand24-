"use client";

import React from "react";
import {
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Eye,
  Ear,
  Microscope,
  ScanLine,
  Dna,
  FileText,
  AlertTriangle,
  ChevronRight,
  Calendar,
  Building2,
  FlaskConical,
} from "lucide-react";
import type { MedicalExam } from "@/lib/salud/exam-types";
import { EXAM_ESTADOS, CATEGORIA_ICONS, ALERT_LEVEL_COLORS } from "@/lib/salud/exam-constants";
import StatusBadge from "@/components/salud/shared/StatusBadge";

interface ExamCardProps {
  exam: MedicalExam;
  onClick?: (exam: MedicalExam) => void;
}

const ICON_MAP: Record<string, React.ElementType> = {
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Eye,
  Ear,
  Microscope,
  ScanLine,
  Dna,
  FileText,
  FlaskConical,
};

function getCategoryIcon(categoria: string): React.ElementType {
  const cfg = CATEGORIA_ICONS[categoria] ?? CATEGORIA_ICONS.otro;
  return ICON_MAP[cfg.icon] ?? FileText;
}

function getCategoryStyle(categoria: string) {
  return CATEGORIA_ICONS[categoria] ?? CATEGORIA_ICONS.otro;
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

export default function ExamCard({ exam, onClick }: ExamCardProps) {
  const Icon = getCategoryIcon(exam.categoria_codigo);
  const catStyle = getCategoryStyle(exam.categoria_codigo);
  const estadoCfg = EXAM_ESTADOS[exam.estado] ?? EXAM_ESTADOS.borrador;
  const alertColors = exam.alerta_maxima
    ? ALERT_LEVEL_COLORS[exam.alerta_maxima] ?? ALERT_LEVEL_COLORS.info
    : null;

  return (
    <button
      type="button"
      onClick={() => onClick?.(exam)}
      className="w-full text-left rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden transition-all hover:border-slate-700 hover:bg-slate-900/80 group"
    >
      {/* Top color accent */}
      <div className={`h-1 ${catStyle.bg.replace("/15", "")}`} />

      <div className="p-4 space-y-3">
        {/* Header row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${catStyle.bg}`}
            >
              <Icon size={20} className={catStyle.color} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-100 truncate">
                {exam.nombre_examen}
              </h3>
              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                {exam.categoria_codigo.replace(/_/g, " ")}
              </p>
            </div>
          </div>
          <ChevronRight
            size={16}
            className="text-slate-600 group-hover:text-slate-400 transition-colors shrink-0 mt-1"
          />
        </div>

        {/* Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full ${catStyle.bg} ${catStyle.color}`}
          >
            {exam.categoria_codigo.replace(/_/g, " ")}
          </span>
          <StatusBadge
            label={estadoCfg.label}
            colorClasses={{ bg: estadoCfg.bg, text: estadoCfg.text, dot: estadoCfg.dot }}
            size="sm"
          />
        </div>

        {/* Info row */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
          {exam.fecha_realizacion && (
            <span className="flex items-center gap-1">
              <Calendar size={11} />
              {formatDate(exam.fecha_realizacion)}
            </span>
          )}
          {exam.institucion_realizacion && (
            <span className="flex items-center gap-1 truncate">
              <Building2 size={11} />
              {exam.institucion_realizacion}
            </span>
          )}
        </div>

        {/* Alert indicator */}
        {exam.tiene_alertas && alertColors && (
          <div
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg ${alertColors.bg} ${alertColors.border} border`}
          >
            <AlertTriangle size={12} className={alertColors.text} />
            <span className={`text-[10px] font-semibold ${alertColors.text}`}>
              {exam.alertas_count} alerta{exam.alertas_count !== 1 ? "s" : ""}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}
