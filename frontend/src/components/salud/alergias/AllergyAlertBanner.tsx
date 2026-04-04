"use client";

import React, { useState } from "react";
import { ShieldAlert, Syringe, AlertTriangle, X, ChevronRight } from "lucide-react";
import type { AllergyAlert, AllergyClinicalSummary } from "@/lib/salud/allergy-types";
import { ALERT_LEVEL_COLORS } from "@/lib/salud/allergy-constants";

interface AllergyAlertBannerProps {
  alerts: AllergyAlert[];
  summary: AllergyClinicalSummary;
}

export default function AllergyAlertBanner({ alerts, summary }: AllergyAlertBannerProps) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const visibleAlerts = alerts.filter((a) => !dismissedIds.has(a.id));

  if (visibleAlerts.length === 0 && !summary.tiene_anafilaxia && !summary.tiene_epipen) {
    return null;
  }

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => new Set([...prev, id]));
  };

  return (
    <div className="space-y-2">
      {/* Critical summary banner */}
      {(summary.tiene_anafilaxia || summary.tiene_epipen || summary.sustancias_criticas.length > 0) && (
        <div className="flex items-start gap-3 p-3.5 rounded-xl border bg-rose-500/10 border-rose-500/30">
          <ShieldAlert size={18} className="text-rose-400 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-rose-400">
              Alerta de Alergias Criticas
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-1.5">
              {summary.tiene_anafilaxia && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">
                  <AlertTriangle size={10} />
                  Riesgo de Anafilaxia
                </span>
              )}
              {summary.tiene_epipen && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                  <Syringe size={10} />
                  Tiene EpiPen
                </span>
              )}
              {summary.sustancias_criticas.map((s) => (
                <span
                  key={s}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300"
                >
                  {s}
                </span>
              ))}
            </div>
            {summary.total_alergias_activas > 0 && (
              <p className="text-xs text-slate-400 mt-1">
                {summary.total_alergias_activas} alergia{summary.total_alergias_activas !== 1 ? "s" : ""} activa{summary.total_alergias_activas !== 1 ? "s" : ""}
                {summary.alertas_activas > 0 && ` · ${summary.alertas_activas} alerta${summary.alertas_activas !== 1 ? "s" : ""}`}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Individual alerts */}
      {visibleAlerts.length > 0 && (
        <div className="max-h-40 overflow-y-auto space-y-1.5 scrollbar-thin scrollbar-thumb-slate-700">
          {visibleAlerts.map((alert) => {
            const colors = ALERT_LEVEL_COLORS[alert.nivel_alerta] ?? ALERT_LEVEL_COLORS.info;
            const isCritical = alert.nivel_alerta === "critical" || alert.nivel_alerta === "high";

            return (
              <div
                key={alert.id}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg border ${colors.bg} ${colors.border}`}
              >
                <ChevronRight size={12} className={colors.text} />
                <div className="flex-1 min-w-0">
                  <span className={`text-xs font-medium ${colors.text}`}>
                    {alert.sustancia_nombre}
                  </span>
                  <span className="text-xs text-slate-400 ml-2">
                    {alert.mensaje}
                  </span>
                </div>
                {!isCritical && (
                  <button
                    type="button"
                    onClick={() => handleDismiss(alert.id)}
                    className="text-slate-500 hover:text-slate-300 transition-colors shrink-0"
                  >
                    <X size={12} />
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
