"use client";

import React from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import type { ExamResult } from "@/lib/salud/exam-types";
import { ESTADO_VALOR_COLORS, TENDENCIA_CONFIG } from "@/lib/salud/exam-constants";
import StatusBadge from "@/components/salud/shared/StatusBadge";

interface ExamResultRowProps {
  result: ExamResult;
}

const TREND_ICON_MAP: Record<string, React.ElementType> = {
  TrendingUp,
  TrendingDown,
  Minus,
};

/**
 * Builds a horizontal range bar visualization showing where the value falls.
 *
 * Layout:
 *   [critical low | low | ====NORMAL==== | high | critical high]
 *                              ^marker
 *
 * We define a visual range that extends beyond rango_min / rango_max by 40% on each side.
 * The normal zone is the [rango_min, rango_max] segment.
 */
function RangeBar({
  valor,
  rangoMin,
  rangoMax,
  estadoValor,
}: {
  valor: number;
  rangoMin: number;
  rangoMax: number;
  estadoValor: string;
}) {
  if (rangoMin === 0 && rangoMax === 0) return null;

  const range = rangoMax - rangoMin;
  if (range <= 0) return null;

  // Extend visual range 40% on each side
  const extension = range * 0.4;
  const visMin = rangoMin - extension;
  const visMax = rangoMax + extension;
  const visRange = visMax - visMin;

  // Percentages for zone boundaries
  const normalStart = ((rangoMin - visMin) / visRange) * 100;
  const normalEnd = ((rangoMax - visMin) / visRange) * 100;

  // Low / high boundary (half extension = "bajo/alto" zone, other half = "critico" zone)
  const critLowEnd = normalStart * 0.5;
  const critHighStart = normalEnd + (100 - normalEnd) * 0.5;

  // Marker position (clamped to visible range)
  const clampedVal = Math.max(visMin, Math.min(visMax, valor));
  const markerPos = ((clampedVal - visMin) / visRange) * 100;

  const markerColor =
    ESTADO_VALOR_COLORS[estadoValor]?.barColor ?? "bg-slate-400";

  return (
    <div className="relative w-full h-3 rounded-full overflow-hidden bg-slate-800 mt-1">
      {/* Critical low zone */}
      <div
        className="absolute inset-y-0 left-0 bg-rose-500/25"
        style={{ width: `${critLowEnd}%` }}
      />
      {/* Low zone */}
      <div
        className="absolute inset-y-0 bg-blue-500/25"
        style={{ left: `${critLowEnd}%`, width: `${normalStart - critLowEnd}%` }}
      />
      {/* Normal zone */}
      <div
        className="absolute inset-y-0 bg-emerald-500/25"
        style={{ left: `${normalStart}%`, width: `${normalEnd - normalStart}%` }}
      />
      {/* High zone */}
      <div
        className="absolute inset-y-0 bg-orange-500/25"
        style={{ left: `${normalEnd}%`, width: `${critHighStart - normalEnd}%` }}
      />
      {/* Critical high zone */}
      <div
        className="absolute inset-y-0 bg-rose-500/25"
        style={{ left: `${critHighStart}%`, width: `${100 - critHighStart}%` }}
      />
      {/* Marker */}
      <div
        className={`absolute top-0 bottom-0 w-1.5 rounded-full ${markerColor} shadow-md`}
        style={{ left: `calc(${markerPos}% - 3px)` }}
      />
    </div>
  );
}

export default function ExamResultRow({ result }: ExamResultRowProps) {
  const estadoColors =
    ESTADO_VALOR_COLORS[result.estado_valor] ?? ESTADO_VALOR_COLORS.normal;
  const trendCfg =
    result.tendencia ? TENDENCIA_CONFIG[result.tendencia] : null;
  const TrendIcon = trendCfg
    ? TREND_ICON_MAP[trendCfg.icon] ?? Minus
    : null;

  const estadoLabel =
    result.estado_valor?.replace(/_/g, " ") ?? "normal";

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 space-y-2">
      {/* Top row: parameter name + value */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-200">
            {result.parametro_nombre}
          </p>
          {result.parametro_abreviatura && (
            <p className="text-[10px] text-slate-500">
              {result.parametro_abreviatura}
            </p>
          )}
        </div>
        <div className="text-right shrink-0">
          <span className={`text-lg font-bold ${estadoColors.text}`}>
            {result.valor_texto || result.valor}
          </span>
          {result.unidad && (
            <span className="text-[10px] text-slate-500 ml-1">
              {result.unidad}
            </span>
          )}
        </div>
      </div>

      {/* Range bar visualization */}
      <RangeBar
        valor={result.valor}
        rangoMin={result.rango_min}
        rangoMax={result.rango_max}
        estadoValor={result.estado_valor}
      />

      {/* Range text */}
      {(result.rango_min > 0 || result.rango_max > 0) && (
        <div className="flex items-center justify-between text-[10px] text-slate-500">
          <span>Min: {result.rango_min}</span>
          <span>Ref: {result.rango_min} - {result.rango_max} {result.unidad}</span>
          <span>Max: {result.rango_max}</span>
        </div>
      )}

      {/* Footer: status badge + trend + previous value */}
      <div className="flex items-center justify-between pt-1 border-t border-slate-800/50">
        <StatusBadge
          label={estadoLabel}
          colorClasses={{ bg: estadoColors.bg, text: estadoColors.text, dot: estadoColors.dot }}
          size="sm"
        />

        <div className="flex items-center gap-3">
          {/* Trend indicator */}
          {trendCfg && TrendIcon && (
            <div className={`flex items-center gap-1 ${trendCfg.color}`}>
              <TrendIcon size={12} />
              {result.cambio_porcentaje != null && (
                <span className="text-[10px] font-semibold">
                  {result.cambio_porcentaje > 0 ? "+" : ""}
                  {result.cambio_porcentaje.toFixed(1)}%
                </span>
              )}
            </div>
          )}

          {/* Previous value */}
          {result.valor_anterior != null && (
            <span className="text-[10px] text-slate-500">
              Ant: {result.valor_anterior} {result.unidad}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
