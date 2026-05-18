"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Loader2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronDown,
  Activity,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { ParameterTrendData } from "@/lib/salud/exam-types";
import { fetchAllParameterTrends } from "@/lib/salud/exam-api";
import ExamTrendChart from "./ExamTrendChart";

interface ExamTrendsPanelProps {
  pacienteId: string;
}

const STATUS_COLORS: Record<string, string> = {
  normal: "text-emerald-400",
  alto: "text-orange-400",
  bajo: "text-blue-400",
  critico_alto: "text-rose-400",
  critico_bajo: "text-rose-400",
};

const STATUS_BG: Record<string, string> = {
  normal: "bg-emerald-500/10 border-emerald-500/20",
  alto: "bg-orange-500/10 border-orange-500/20",
  bajo: "bg-blue-500/10 border-blue-500/20",
  critico_alto: "bg-rose-500/10 border-rose-500/20",
  critico_bajo: "bg-rose-500/10 border-rose-500/20",
};

function getTrendInfo(points: ParameterTrendData["puntos"]) {
  if (points.length < 2) return { icon: Minus, color: "text-slate-400", label: "---", changePercent: null };

  const latest = points[points.length - 1];
  const previous = points[points.length - 2];
  const change = previous.valor !== 0 ? ((latest.valor - previous.valor) / Math.abs(previous.valor)) * 100 : 0;

  if (Math.abs(change) < 1) return { icon: Minus, color: "text-slate-400", label: "Estable", changePercent: change };
  if (change > 0) return { icon: TrendingUp, color: "text-orange-400", label: "Ascendente", changePercent: change };
  return { icon: TrendingDown, color: "text-blue-400", label: "Descendente", changePercent: change };
}

export default function ExamTrendsPanel({ pacienteId }: ExamTrendsPanelProps) {
  const [trendsMap, setTrendsMap] = useState<Record<string, ParameterTrendData>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedParam, setSelectedParam] = useState<string>("");
  const [showDropdown, setShowDropdown] = useState(false);

  const loadTrends = useCallback(async () => {
    if (!pacienteId) return;
    setLoading(true);
    setError("");
    try {
      const data = await fetchAllParameterTrends(pacienteId);
      setTrendsMap(data ?? {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar tendencias");
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadTrends();
  }, [loadTrends]);

  // Filter to only params with > 1 data point
  const availableParams = useMemo(() => {
    return Object.entries(trendsMap)
      .filter(([, v]) => v.total_mediciones > 1)
      .sort((a, b) => b[1].total_mediciones - a[1].total_mediciones);
  }, [trendsMap]);

  // Auto-select first param
  useEffect(() => {
    if (!selectedParam && availableParams.length > 0) {
      setSelectedParam(availableParams[0][0]);
    }
  }, [availableParams, selectedParam]);

  const selectedTrend = selectedParam ? trendsMap[selectedParam] : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 size={20} className="animate-spin text-blue-400" />
        <span className="text-sm text-slate-400 ml-3">Cargando tendencias...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center">
        <AlertTriangle size={20} className="text-rose-400 mx-auto mb-2" />
        <p className="text-xs text-rose-400">{error}</p>
        <button
          type="button"
          onClick={loadTrends}
          className="mt-2 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700 transition-colors"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (availableParams.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center">
        <Activity size={28} className="text-slate-600 mx-auto mb-3" />
        <p className="text-sm text-slate-400 font-medium">
          No hay suficientes datos para mostrar tendencias
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Se requieren al menos 2 mediciones de un parametro
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Parameter selector */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          <Activity size={16} className="text-blue-400" />
          Tendencias de Parametros
        </h3>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowDropdown(!showDropdown)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-xs text-slate-200 hover:border-slate-600 transition-colors"
          >
            {selectedTrend?.parametro ?? "Seleccionar parametro"}
            <ChevronDown size={12} className={`text-slate-500 transition-transform ${showDropdown ? "rotate-180" : ""}`} />
          </button>
          <AnimatePresence>
            {showDropdown && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="absolute right-0 top-full mt-1 z-[60] w-64 max-h-60 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
              >
                {availableParams.map(([key, trend]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedParam(key);
                      setShowDropdown(false);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs hover:bg-slate-800 transition-colors flex items-center justify-between ${
                      selectedParam === key ? "bg-slate-800 text-blue-400" : "text-slate-300"
                    }`}
                  >
                    <span>{trend.parametro}</span>
                    <span className="text-[10px] text-slate-500">{trend.total_mediciones} mediciones</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Summary cards grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {availableParams.slice(0, 8).map(([key, trend]) => {
          const points = trend.puntos;
          const latest = points.length > 0 ? points[points.length - 1] : null;
          const trendInfo = getTrendInfo(points);
          const TrendIcon = trendInfo.icon;
          const latestStatus = latest?.estado_valor ?? "normal";

          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelectedParam(key)}
              className={`rounded-xl border p-3 text-left transition-all ${
                selectedParam === key
                  ? "border-blue-500/40 bg-blue-500/5 ring-1 ring-blue-500/20"
                  : `${STATUS_BG[latestStatus] ?? "bg-slate-900/50 border-slate-800"} hover:border-slate-600`
              }`}
            >
              <p className="text-[10px] text-slate-500 truncate">{trend.parametro}</p>
              <div className="flex items-end justify-between mt-1">
                <span className={`text-lg font-bold ${STATUS_COLORS[latestStatus] ?? "text-slate-200"}`}>
                  {latest?.valor ?? "---"}
                </span>
                <div className={`flex items-center gap-0.5 ${trendInfo.color}`}>
                  <TrendIcon size={12} />
                  {trendInfo.changePercent != null && (
                    <span className="text-[10px] font-semibold">
                      {trendInfo.changePercent > 0 ? "+" : ""}
                      {trendInfo.changePercent.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {trend.total_mediciones} mediciones
              </p>
            </button>
          );
        })}
      </div>

      {/* Selected parameter chart */}
      {selectedTrend && (
        <motion.div
          key={selectedParam}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <ExamTrendChart
            data={selectedTrend.puntos}
            parametroNombre={selectedTrend.parametro}
            unidad={
              selectedTrend.puntos[0]
                ? ""
                : ""
            }
            rangoMin={undefined}
            rangoMax={undefined}
          />
        </motion.div>
      )}
    </div>
  );
}
