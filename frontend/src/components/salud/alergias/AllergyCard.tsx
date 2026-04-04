"use client";

import React from "react";
import {
  Edit2,
  History,
  XCircle,
  CheckCircle2,
  Syringe,
  ArrowRightLeft,
  Eye,
} from "lucide-react";
import type { PatientAllergy } from "@/lib/salud/allergy-types";
import {
  SEVERIDAD_COLOR_MAP,
  ESTADO_ALERGIA_COLOR_MAP,
  TIPO_ALERGIA_COLORS,
} from "@/lib/salud/allergy-constants";
import SeverityIndicator from "./SeverityIndicator";
import StatusBadge from "@/components/salud/shared/StatusBadge";

interface AllergyCardProps {
  allergy: PatientAllergy;
  onEdit?: (allergy: PatientAllergy) => void;
  onDeactivate?: (allergy: PatientAllergy) => void;
  onViewHistory?: (allergy: PatientAllergy) => void;
}

export default function AllergyCard({
  allergy,
  onEdit,
  onDeactivate,
  onViewHistory,
}: AllergyCardProps) {
  const severityColors = SEVERIDAD_COLOR_MAP[allergy.severidad] ?? SEVERIDAD_COLOR_MAP.leve;
  const estadoColors = ESTADO_ALERGIA_COLOR_MAP[allergy.estado] ?? ESTADO_ALERGIA_COLOR_MAP.activa;
  const tipoColors = TIPO_ALERGIA_COLORS[allergy.tipo_alergia] ?? TIPO_ALERGIA_COLORS.otro;

  return (
    <div
      className={`rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden transition-all hover:border-slate-700`}
    >
      {/* Severity color bar at top */}
      <div className={`h-1 ${severityColors.dot}`} />

      <div className="p-4 space-y-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-100 truncate">
              {allergy.sustancia_nombre}
            </h3>
            {allergy.sustancia_texto_libre && !allergy.sustancia_id && (
              <p className="text-[10px] text-yellow-400 mt-0.5">Texto libre</p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(allergy)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-400 hover:bg-slate-800 transition-colors"
                title="Editar"
              >
                <Edit2 size={14} />
              </button>
            )}
            {onViewHistory && (
              <button
                type="button"
                onClick={() => onViewHistory(allergy)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
                title="Ver historial"
              >
                <History size={14} />
              </button>
            )}
            {onDeactivate && allergy.estado === "activa" && (
              <button
                type="button"
                onClick={() => onDeactivate(allergy)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                title="Desactivar"
              >
                <XCircle size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Badges */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full ${tipoColors.bg} ${tipoColors.text}`}>
            {allergy.tipo_alergia}
          </span>
          <SeverityIndicator severidad={allergy.severidad} size="sm" />
          <StatusBadge
            label={allergy.estado}
            colorClasses={estadoColors}
            size="sm"
          />
        </div>

        {/* Reactions */}
        {allergy.reacciones && allergy.reacciones.length > 0 && (
          <div>
            <p className="text-[10px] text-slate-500 mb-1">Reacciones:</p>
            <div className="flex flex-wrap gap-1">
              {allergy.reacciones.map((r, i) => (
                <span
                  key={i}
                  className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300"
                >
                  {r.tipo}
                  {r.descripcion ? `: ${r.descripcion}` : ""}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Cross-reactivity warning */}
        {allergy.reactividad_cruzada && allergy.reactividad_cruzada.length > 0 && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-orange-500/10 border border-orange-500/20">
            <ArrowRightLeft size={12} className="text-orange-400 shrink-0" />
            <p className="text-[10px] text-orange-400">
              Reactividad cruzada con {allergy.reactividad_cruzada.length} sustancia{allergy.reactividad_cruzada.length !== 1 ? "s" : ""}
            </p>
          </div>
        )}

        {/* Footer info */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800/50">
          <div className="flex items-center gap-3">
            {/* Confirmation status */}
            <div className="flex items-center gap-1">
              {allergy.confirmada_clinicamente ? (
                <CheckCircle2 size={12} className="text-emerald-400" />
              ) : (
                <Eye size={12} className="text-slate-500" />
              )}
              <span className={`text-[10px] ${allergy.confirmada_clinicamente ? "text-emerald-400" : "text-slate-500"}`}>
                {allergy.confirmada_clinicamente ? "Confirmada" : "Sin confirmar"}
              </span>
            </div>

            {/* EpiPen indicator */}
            {allergy.tiene_epipen && (
              <div className="flex items-center gap-1">
                <Syringe size={12} className="text-emerald-400" />
                <span className="text-[10px] text-emerald-400 font-semibold">EpiPen</span>
              </div>
            )}
          </div>

          {/* Origin + Confidence */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-500">{allergy.origen_dato}</span>
            <div className="flex items-center gap-1">
              <div className="w-8 h-1 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full"
                  style={{ width: `${allergy.nivel_confianza}%` }}
                />
              </div>
              <span className="text-[10px] text-slate-500">{allergy.nivel_confianza}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
