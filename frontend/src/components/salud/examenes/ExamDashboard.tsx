"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Plus,
  Upload,
  Loader2,
  AlertTriangle,
  Filter,
  Search,
  Activity,
  Calendar,
  ShieldAlert,
} from "lucide-react";
import type {
  MedicalExam,
  ExamAlert,
  ExamSummary,
  ExamCategory,
} from "@/lib/salud/exam-types";
import {
  fetchPatientExams,
  fetchPatientExamSummary,
  fetchPatientExamAlerts,
  fetchExamCategories,
} from "@/lib/salud/exam-api";
import { EXAM_ESTADOS, CATEGORIA_ICONS } from "@/lib/salud/exam-constants";
import ExamCard from "./ExamCard";
import ExamCreateModal from "./ExamCreateModal";
import ExamIngestModal from "./ExamIngestModal";
import ExamAlertsBanner from "./ExamAlertsBanner";
import ExamAnalyticsDashboard from "./ExamAnalyticsDashboard";

interface ExamDashboardProps {
  pacienteId: string;
}

const EMPTY_SUMMARY: ExamSummary = {
  total_examenes: 0,
  con_alertas: 0,
  ultima_fecha: "",
  por_categoria: {},
};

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

export default function ExamDashboard({ pacienteId }: ExamDashboardProps) {
  const [exams, setExams] = useState<MedicalExam[]>([]);
  const [alerts, setAlerts] = useState<ExamAlert[]>([]);
  const [summary, setSummary] = useState<ExamSummary>(EMPTY_SUMMARY);
  const [categories, setCategories] = useState<ExamCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [filterCategoria, setFilterCategoria] = useState("");
  const [filterEstado, setFilterEstado] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showIngestModal, setShowIngestModal] = useState(false);

  const selectCls =
    "bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [examsData, alertsData, summaryData, catsData] =
        await Promise.allSettled([
          fetchPatientExams(pacienteId),
          fetchPatientExamAlerts(pacienteId),
          fetchPatientExamSummary(pacienteId),
          fetchExamCategories(),
        ]);

      if (examsData.status === "fulfilled") setExams(examsData.value);
      if (alertsData.status === "fulfilled") setAlerts(alertsData.value);
      if (summaryData.status === "fulfilled") setSummary(summaryData.value);
      if (catsData.status === "fulfilled") setCategories(catsData.value);

      if (examsData.status === "rejected") {
        throw examsData.reason;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al cargar examenes"
      );
    } finally {
      setLoading(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Filtered exams
  const filteredExams = useMemo(() => {
    return exams
      .filter((e) => !filterCategoria || e.categoria_codigo === filterCategoria)
      .filter((e) => !filterEstado || e.estado === filterEstado)
      .filter(
        (e) =>
          !searchQuery ||
          e.nombre_examen.toLowerCase().includes(searchQuery.toLowerCase()) ||
          e.institucion_realizacion
            ?.toLowerCase()
            .includes(searchQuery.toLowerCase())
      );
  }, [exams, filterCategoria, filterEstado, searchQuery]);

  const handleExamClick = (exam: MedicalExam) => {
    window.location.href = `/salud/examenes/${exam.id}`;
  };

  const handleCreated = () => {
    setShowCreateModal(false);
    loadData();
  };

  const handleIngested = () => {
    setShowIngestModal(false);
    loadData();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={24} className="animate-spin text-blue-400" />
        <span className="text-sm text-slate-400 ml-3">
          Cargando examenes...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
        <AlertTriangle size={24} className="text-rose-400 mx-auto mb-2" />
        <p className="text-sm text-rose-400">{error}</p>
        <button
          type="button"
          onClick={loadData}
          className="mt-3 px-4 py-2 rounded-lg bg-slate-800 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Analytics summary (compact mode) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <ExamAnalyticsDashboard pacienteId={pacienteId} compact />
      </div>

      {/* Alerts banner */}
      <ExamAlertsBanner alerts={alerts} />

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">
            Total Examenes
          </p>
          <p className="text-2xl font-bold text-slate-100 mt-1">
            {summary.total_examenes}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">
            Con Alertas
          </p>
          <p className="text-2xl font-bold text-orange-400 mt-1">
            {summary.con_alertas}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">
            Ultimo Examen
          </p>
          <p className="text-sm font-bold text-slate-100 mt-2">
            {formatDate(summary.ultima_fecha)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 text-center">
          <p className="text-[10px] text-slate-500 uppercase tracking-wider">
            Categorias
          </p>
          <p className="text-2xl font-bold text-slate-100 mt-1">
            {Object.keys(summary.por_categoria).length}
          </p>
        </div>
      </div>

      {/* Header with actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity size={18} className="text-blue-400" />
          <h2 className="text-lg font-bold text-slate-100">Examenes</h2>
          <span className="text-xs text-slate-500">
            ({filteredExams.length} examen
            {filteredExams.length !== 1 ? "es" : ""})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              showFilters
                ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                : "border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600"
            }`}
          >
            <Filter size={12} />
            Filtros
          </button>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500 text-xs font-semibold transition-colors"
          >
            <Plus size={14} />
            Registro Manual
          </button>

          <button
            type="button"
            onClick={() => setShowIngestModal(true)}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
          >
            <Upload size={14} />
            Ingestar Examen
          </button>
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-slate-800 bg-slate-950/60">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={12}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="Buscar por nombre o institucion..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            className={selectCls}
            value={filterCategoria}
            onChange={(e) => setFilterCategoria(e.target.value)}
          >
            <option value="">Todas las categorias</option>
            {categories.map((c) => (
              <option key={c.codigo} value={c.codigo}>
                {c.nombre}
              </option>
            ))}
          </select>
          <select
            className={selectCls}
            value={filterEstado}
            onChange={(e) => setFilterEstado(e.target.value)}
          >
            <option value="">Todos los estados</option>
            {Object.entries(EXAM_ESTADOS).map(([codigo, cfg]) => (
              <option key={codigo} value={codigo}>
                {cfg.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              setFilterCategoria("");
              setFilterEstado("");
              setSearchQuery("");
            }}
            className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
          >
            Limpiar filtros
          </button>
        </div>
      )}

      {/* Category chips (quick filter) */}
      {categories.length > 0 && !showFilters && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilterCategoria("")}
            className={`text-[10px] font-semibold px-2.5 py-1 rounded-full transition-colors ${
              !filterCategoria
                ? "bg-blue-500/15 text-blue-400 border border-blue-500/30"
                : "bg-slate-800/50 text-slate-500 border border-slate-800 hover:text-slate-300"
            }`}
          >
            Todos
          </button>
          {categories.map((cat) => {
            const catCfg = CATEGORIA_ICONS[cat.codigo] ?? CATEGORIA_ICONS.otro;
            const isActive = filterCategoria === cat.codigo;
            return (
              <button
                key={cat.codigo}
                type="button"
                onClick={() =>
                  setFilterCategoria(isActive ? "" : cat.codigo)
                }
                className={`text-[10px] font-semibold px-2.5 py-1 rounded-full transition-colors ${
                  isActive
                    ? `${catCfg.bg} ${catCfg.color} border border-current`
                    : "bg-slate-800/50 text-slate-500 border border-slate-800 hover:text-slate-300"
                }`}
              >
                {cat.nombre}
              </button>
            );
          })}
        </div>
      )}

      {/* Exams grid */}
      {filteredExams.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <Activity size={32} className="text-slate-600 mx-auto mb-3" />
          <p className="text-sm text-slate-400 font-medium">
            {exams.length === 0
              ? "No hay examenes registrados"
              : "No hay examenes que coincidan con los filtros"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {exams.length === 0
              ? "Registre el primer examen del paciente"
              : "Ajuste los filtros para ver mas resultados"}
          </p>
          {exams.length === 0 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-semibold transition-colors"
              >
                <Plus size={14} />
                Registro Manual
              </button>
              <button
                type="button"
                onClick={() => setShowIngestModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
              >
                <Upload size={14} />
                Ingestar Examen
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredExams.map((exam) => (
            <ExamCard
              key={exam.id}
              exam={exam}
              onClick={handleExamClick}
            />
          ))}
        </div>
      )}

      {/* Create modal */}
      {showCreateModal && (
        <ExamCreateModal
          pacienteId={pacienteId}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCreated}
        />
      )}

      {/* Ingest modal */}
      {showIngestModal && (
        <ExamIngestModal
          pacienteId={pacienteId}
          onClose={() => setShowIngestModal(false)}
          onSaved={handleIngested}
        />
      )}
    </div>
  );
}
