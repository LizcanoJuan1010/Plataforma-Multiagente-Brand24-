"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Info,
} from "lucide-react";
import type { ExamAlert } from "@/lib/salud/exam-types";
import { ALERT_LEVEL_COLORS } from "@/lib/salud/exam-constants";

interface ExamAlertsBannerProps {
  alerts: ExamAlert[];
}

/** Derive nivel from tipo_alerta when nivel is null/empty */
function deriveNivel(alert: ExamAlert): string {
  if (alert.nivel) return alert.nivel;
  const tipo = (alert.tipo_alerta || "").toLowerCase();
  if (tipo.includes("critico")) return "critico";
  if (tipo === "alto" || tipo === "bajo") return "alto";
  if (tipo === "normal") return "info";
  // fallback: treat any unknown tipo_alerta as medio
  return "medio";
}

function getMaxLevel(alerts: ExamAlert[]): string {
  const priority = ["critico", "alto", "medio", "bajo", "info"];
  for (const level of priority) {
    if (alerts.some((a) => deriveNivel(a) === level)) return level;
  }
  return "info";
}

const LEVEL_ICONS: Record<string, React.ElementType> = {
  critico: ShieldAlert,
  alto: AlertTriangle,
  medio: AlertTriangle,
  bajo: Info,
  info: Info,
};

export default function ExamAlertsBanner({ alerts }: ExamAlertsBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (!alerts || alerts.length === 0) return null;

  const maxLevel = getMaxLevel(alerts);
  const colors = ALERT_LEVEL_COLORS[maxLevel] ?? ALERT_LEVEL_COLORS.info;
  const MainIcon = LEVEL_ICONS[maxLevel] ?? Info;

  // Normalize alerts: derive nivel, default estado, fallback titulo
  const normalized = alerts.map((a) => ({
    ...a,
    nivel: deriveNivel(a),
    estado: a.estado || "activa",
    titulo: a.titulo || a.mensaje || "Alerta",
  }));

  // Count by level
  const counts: Record<string, number> = {};
  for (const alert of normalized) {
    counts[alert.nivel] = (counts[alert.nivel] ?? 0) + 1;
  }

  return (
    <div className={`rounded-xl border ${colors.border} ${colors.bg} overflow-hidden`}>
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center justify-between w-full px-4 py-3"
      >
        <div className="flex items-center gap-3">
          <MainIcon size={18} className={`${colors.text} shrink-0`} />
          <div className="text-left">
            <p className={`text-sm font-semibold ${colors.text}`}>
              {alerts.length} alerta{alerts.length !== 1 ? "s" : ""} en este examen
            </p>
            <div className="flex items-center gap-2 mt-0.5">
              {Object.entries(counts).map(([nivel, count]) => {
                const c = ALERT_LEVEL_COLORS[nivel] ?? ALERT_LEVEL_COLORS.info;
                return (
                  <span
                    key={nivel}
                    className={`text-[10px] font-semibold ${c.text}`}
                  >
                    {count} {nivel}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp size={14} className={colors.text} />
        ) : (
          <ChevronDown size={14} className={colors.text} />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-3 space-y-2">
          {normalized.map((alert) => {
            const ac = ALERT_LEVEL_COLORS[alert.nivel] ?? ALERT_LEVEL_COLORS.info;
            const Icon = LEVEL_ICONS[alert.nivel] ?? Info;
            return (
              <div
                key={alert.id}
                className={`flex items-start gap-2.5 p-2.5 rounded-lg border ${ac.border} bg-slate-900/50`}
              >
                <Icon size={14} className={`${ac.text} mt-0.5 shrink-0`} />
                <div className="min-w-0">
                  <p className={`text-xs font-semibold ${ac.text}`}>
                    {alert.titulo}
                  </p>
                  {alert.mensaje && alert.mensaje !== alert.titulo && (
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {alert.mensaje}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
