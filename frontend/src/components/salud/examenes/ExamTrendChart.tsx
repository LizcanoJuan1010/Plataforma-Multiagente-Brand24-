"use client";

import React, { useMemo } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import type { TrendPoint } from "@/lib/salud/exam-types";

interface ExamTrendChartProps {
  data: TrendPoint[];
  parametroNombre: string;
  unidad: string;
  rangoMin?: number;
  rangoMax?: number;
}

const STATUS_COLORS: Record<string, string> = {
  normal: "#10b981",
  alto: "#f97316",
  bajo: "#3b82f6",
  critico_alto: "#ef4444",
  critico_bajo: "#ef4444",
};

function formatDateShort(dateStr: string): string {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleDateString("es-CO", {
      month: "short",
      day: "numeric",
      year: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function formatDateFull(dateStr: string): string {
  if (!dateStr) return "";
  try {
    return new Date(dateStr).toLocaleDateString("es-CO", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

interface ChartDataPoint {
  fecha: string;
  fechaOriginal: string;
  valor: number;
  estado_valor: string;
  color: string;
}

function CustomTooltip({
  active,
  payload,
  unidad,
}: {
  active?: boolean;
  payload?: { payload: ChartDataPoint }[];
  label?: string;
  unidad: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  const estadoLabel = point.estado_valor?.replace(/_/g, " ") ?? "normal";

  return (
    <div className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 shadow-xl">
      <p className="text-[10px] text-slate-400 mb-1">{formatDateFull(point.fechaOriginal)}</p>
      <p className="text-sm font-bold" style={{ color: point.color }}>
        {point.valor} {unidad}
      </p>
      <p className="text-[10px] capitalize" style={{ color: point.color }}>
        {estadoLabel}
      </p>
    </div>
  );
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: ChartDataPoint;
}

function CustomDot({ cx, cy, payload }: DotProps) {
  if (cx == null || cy == null || !payload) return null;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={5}
      fill={payload.color}
      stroke="#0f172a"
      strokeWidth={2}
    />
  );
}

function CustomActiveDot({ cx, cy, payload }: DotProps) {
  if (cx == null || cy == null || !payload) return null;
  return (
    <g>
      <circle cx={cx} cy={cy} r={8} fill={payload.color} opacity={0.3} />
      <circle cx={cx} cy={cy} r={5} fill={payload.color} stroke="#0f172a" strokeWidth={2} />
    </g>
  );
}

export default function ExamTrendChart({
  data,
  parametroNombre,
  unidad,
  rangoMin,
  rangoMax,
}: ExamTrendChartProps) {
  const chartData = useMemo<ChartDataPoint[]>(() => {
    const sorted = [...data].sort(
      (a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime()
    );
    return sorted.map((p) => ({
      fecha: formatDateShort(p.fecha),
      fechaOriginal: p.fecha,
      valor: p.valor,
      estado_valor: p.estado_valor,
      color: STATUS_COLORS[p.estado_valor] ?? "#94a3b8",
    }));
  }, [data]);

  const { yMin, yMax } = useMemo(() => {
    const values = chartData.map((d) => d.valor);
    const allValues = [
      ...values,
      ...(rangoMin != null ? [rangoMin] : []),
      ...(rangoMax != null ? [rangoMax] : []),
    ];
    const min = Math.min(...allValues);
    const max = Math.max(...allValues);
    const padding = (max - min) * 0.15 || 1;
    return { yMin: min - padding, yMax: max + padding };
  }, [chartData, rangoMin, rangoMax]);

  if (chartData.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center">
        <p className="text-xs text-slate-500">
          No hay datos de tendencia para {parametroNombre}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-sm font-semibold text-slate-200">{parametroNombre}</h4>
        <span className="text-[10px] text-slate-500">{unidad}</span>
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#1e293b"
            vertical={false}
          />
          <XAxis
            dataKey="fecha"
            tick={{ fill: "#64748b", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#334155" }}
          />
          <YAxis
            domain={[yMin, yMax]}
            tick={{ fill: "#64748b", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={45}
          />
          <Tooltip
            content={<CustomTooltip unidad={unidad} />}
            cursor={{ stroke: "#475569", strokeDasharray: "3 3" }}
          />

          {/* Normal range green band */}
          {rangoMin != null && rangoMax != null && (
            <ReferenceArea
              y1={rangoMin}
              y2={rangoMax}
              fill="#10b981"
              fillOpacity={0.08}
              strokeOpacity={0}
            />
          )}

          {/* Range boundary lines */}
          {rangoMin != null && (
            <ReferenceLine
              y={rangoMin}
              stroke="#10b981"
              strokeDasharray="4 4"
              strokeOpacity={0.4}
            />
          )}
          {rangoMax != null && (
            <ReferenceLine
              y={rangoMax}
              stroke="#10b981"
              strokeDasharray="4 4"
              strokeOpacity={0.4}
            />
          )}

          {/* Out-of-range zones: orange above max, blue below min */}
          {rangoMax != null && (
            <ReferenceArea
              y1={rangoMax}
              y2={yMax}
              fill="#f97316"
              fillOpacity={0.05}
              strokeOpacity={0}
            />
          )}
          {rangoMin != null && (
            <ReferenceArea
              y1={yMin}
              y2={rangoMin}
              fill="#3b82f6"
              fillOpacity={0.05}
              strokeOpacity={0}
            />
          )}

          <Line
            type="monotone"
            dataKey="valor"
            stroke="#60a5fa"
            strokeWidth={2}
            dot={<CustomDot />}
            activeDot={<CustomActiveDot />}
            isAnimationActive={true}
            animationDuration={600}
          />
        </LineChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div className="flex items-center justify-center gap-4 mt-2">
        {rangoMin != null && rangoMax != null && (
          <span className="text-[10px] text-slate-500">
            Rango normal: {rangoMin} - {rangoMax} {unidad}
          </span>
        )}
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="text-[10px] text-slate-500">Normal</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-orange-500" />
          <span className="text-[10px] text-slate-500">Alto</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-blue-500" />
          <span className="text-[10px] text-slate-500">Bajo</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-500" />
          <span className="text-[10px] text-slate-500">Critico</span>
        </div>
      </div>
    </div>
  );
}
