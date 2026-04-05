"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  AlertTriangle,
  Activity,
  BarChart3,
  Calendar,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { motion } from "framer-motion";
import type { ExamAnalytics } from "@/lib/salud/exam-types";
import {
  fetchExamAnalytics,
  fetchPatientExamAnalytics,
} from "@/lib/salud/exam-api";

interface ExamAnalyticsDashboardProps {
  pacienteId?: string;
  compact?: boolean;
}

const CATEGORY_COLORS: string[] = [
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-purple-500",
  "bg-rose-500",
  "bg-cyan-500",
  "bg-orange-500",
  "bg-indigo-500",
  "bg-pink-500",
  "bg-teal-500",
];

const STATUS_COLORS: Record<string, string> = {
  borrador: "bg-slate-500",
  pendiente: "bg-amber-500",
  en_proceso: "bg-blue-500",
  completado: "bg-emerald-500",
  validado: "bg-green-500",
  anulado: "bg-rose-500",
};

export default function ExamAnalyticsDashboard({
  pacienteId,
  compact = false,
}: ExamAnalyticsDashboardProps) {
  const [analytics, setAnalytics] = useState<ExamAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = pacienteId
        ? await fetchPatientExamAnalytics(pacienteId)
        : await fetchExamAnalytics();
      setAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar analytics");
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 size={18} className="animate-spin text-blue-400" />
        <span className="text-xs text-slate-400 ml-2">Cargando analytics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center">
        <AlertTriangle size={18} className="text-rose-400 mx-auto mb-1" />
        <p className="text-xs text-rose-400">{error}</p>
        <button
          type="button"
          onClick={loadAnalytics}
          className="mt-2 text-[10px] text-rose-300 hover:text-rose-200 font-semibold"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!analytics) return null;

  const categorias = Object.entries(analytics.por_categoria ?? {});
  const estados = Object.entries(analytics.por_estado ?? {});
  const maxCatCount = categorias.length > 0 ? Math.max(...categorias.map(([, v]) => v)) : 1;

  return (
    <div className={`space-y-${compact ? "3" : "4"}`}>
      {/* Header */}
      {!compact && (
        <div className="flex items-center gap-2">
          <BarChart3 size={16} className="text-blue-400" />
          <h3 className="text-sm font-bold text-slate-200">Analytics de Examenes</h3>
        </div>
      )}

      {/* Summary Cards */}
      <div className={`grid ${compact ? "grid-cols-4" : "grid-cols-2 md:grid-cols-4"} gap-3`}>
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0 }}
          className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center"
        >
          <Activity size={16} className="text-blue-400 mx-auto mb-1" />
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">Total</p>
          <p className={`${compact ? "text-lg" : "text-2xl"} font-bold text-slate-100 mt-0.5`}>
            {analytics.total_examenes}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center"
        >
          <ShieldAlert size={16} className="text-orange-400 mx-auto mb-1" />
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">Alertas</p>
          <p className={`${compact ? "text-lg" : "text-2xl"} font-bold text-orange-400 mt-0.5`}>
            {analytics.alertas_activas}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center"
        >
          <Calendar size={16} className="text-emerald-400 mx-auto mb-1" />
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">Este Mes</p>
          <p className={`${compact ? "text-lg" : "text-2xl"} font-bold text-emerald-400 mt-0.5`}>
            {analytics.examenes_este_mes}
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center"
        >
          <TrendingUp size={16} className="text-purple-400 mx-auto mb-1" />
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">Categorias</p>
          <p className={`${compact ? "text-lg" : "text-2xl"} font-bold text-slate-100 mt-0.5`}>
            {categorias.length}
          </p>
        </motion.div>
      </div>

      {/* Category Distribution */}
      {!compact && categorias.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-3">
            Distribucion por Categoria
          </p>
          <div className="space-y-2.5">
            {categorias.map(([cat, count], i) => (
              <div key={cat} className="flex items-center gap-3">
                <span className="text-xs text-slate-400 w-32 truncate capitalize">
                  {cat.replace(/_/g, " ")}
                </span>
                <div className="flex-1 h-5 bg-slate-800/50 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${(count / maxCatCount) * 100}%` }}
                    transition={{ duration: 0.5, delay: i * 0.05 }}
                    className={`h-full rounded-full ${CATEGORY_COLORS[i % CATEGORY_COLORS.length]}`}
                  />
                </div>
                <span className="text-xs font-bold text-slate-200 w-8 text-right">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact category chips */}
      {compact && categorias.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {categorias.map(([cat, count], i) => (
            <span
              key={cat}
              className="text-[10px] px-2 py-1 rounded-full bg-slate-800 text-slate-300 font-medium"
            >
              {cat.replace(/_/g, " ")} ({count})
            </span>
          ))}
        </div>
      )}

      {/* Status Distribution */}
      {!compact && estados.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mb-3">
            Distribucion por Estado
          </p>
          <div className="flex flex-wrap gap-3">
            {estados.map(([status, count]) => (
              <div
                key={status}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/50 border border-slate-700/50"
              >
                <span className={`w-2.5 h-2.5 rounded-full ${STATUS_COLORS[status] ?? "bg-slate-500"}`} />
                <span className="text-xs text-slate-300 capitalize">{status.replace(/_/g, " ")}</span>
                <span className="text-xs font-bold text-slate-100">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Last exam date */}
      {analytics.ultimo_examen && (
        <p className="text-[10px] text-slate-500 text-right">
          Ultimo examen:{" "}
          {(() => {
            try {
              return new Date(analytics.ultimo_examen).toLocaleDateString("es-CO", {
                year: "numeric",
                month: "long",
                day: "numeric",
              });
            } catch {
              return analytics.ultimo_examen;
            }
          })()}
        </p>
      )}
    </div>
  );
}
