"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Plus,
  Upload,
  Loader2,
  AlertTriangle,
  Activity,
  Filter,
  Search,
  Calendar,
  Database,
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Eye,
  Microscope,
  Dna,
  FileText,
  ScanLine,
  Ear,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { MedicalExam, ExamCategory } from "@/lib/salud/exam-types";
import {
  fetchExams,
  fetchExamCategories,
  seedExamCatalog,
  deleteExam,
} from "@/lib/salud/exam-api";
import { EXAM_ESTADOS, CATEGORIA_ICONS } from "@/lib/salud/exam-constants";
import ExamCard from "@/components/salud/examenes/ExamCard";
import ExamCreateModal from "@/components/salud/examenes/ExamCreateModal";
import ExamIngestModal from "@/components/salud/examenes/ExamIngestModal";
import ExamUploadChoiceModal from "@/components/salud/examenes/ExamUploadChoiceModal";
import ExamMassUploadModal from "@/components/salud/examenes/ExamMassUploadModal";
import ExamQueuePanel from "@/components/salud/examenes/ExamQueuePanel";
import { useExamIngestionQueue } from "@/contexts/ExamIngestionQueueContext";

const PAGE_SIZE = 12;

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
};

export default function ExamenesPage() {
  const [exams, setExams] = useState<MedicalExam[]>([]);
  const [categories, setCategories] = useState<ExamCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState("");

  // Filters
  const [filterCategoria, setFilterCategoria] = useState("");
  const [filterEstado, setFilterEstado] = useState("");
  const [filterPaciente, setFilterPaciente] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // Patients for filter and card display
  const [pacientes, setPacientes] = useState<{id:string, nombre:string}[]>([]);

  // Pagination
  const [page, setPage] = useState(1);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showChoiceModal, setShowChoiceModal] = useState(false);
  const [showIngestModal, setShowIngestModal] = useState(false);
  const [showMassModal, setShowMassModal] = useState(false);

  // Background ingestion queue
  const {
    activeValidationItem,
    closeValidation,
    markSaved,
  } = useExamIngestionQueue();

  const selectCls =
    "bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";
  const inputCls =
    "bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors";

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [examsData, catsData] = await Promise.allSettled([
        fetchExams(),
        fetchExamCategories(),
      ]);
      if (examsData.status === "fulfilled") setExams(examsData.value);
      if (catsData.status === "fulfilled") setCategories(catsData.value);
      if (examsData.status === "rejected") throw examsData.reason;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al cargar examenes"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const API = `${process.env.NEXT_PUBLIC_PALOMA_OS_URL || ""}/api/salud`;
    fetch(`${API}/pacientes?limit=50`)
      .then(r => r.json())
      .then(data => {
        const items = data.items || [];
        setPacientes(items.map((p: any) => ({
          id: p.id,
          nombre: [p.primer_nombre, p.primer_apellido].filter(Boolean).join(" ") || p.nombre_completo || "Sin nombre"
        })));
      })
      .catch(() => {});
  }, []);

  // Filter + paginate
  const filteredExams = useMemo(() => {
    return exams
      .filter(
        (e) => !filterCategoria || e.categoria_codigo === filterCategoria
      )
      .filter((e) => !filterEstado || e.estado === filterEstado)
      .filter((e) => !filterPaciente || e.paciente_id === filterPaciente)
      .filter(
        (e) =>
          !searchQuery ||
          e.nombre_examen
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) ||
          (e.institucion_realizacion ?? "")
            .toLowerCase()
            .includes(searchQuery.toLowerCase()) ||
          (e.profesional_solicitante ?? "")
            .toLowerCase()
            .includes(searchQuery.toLowerCase())
      )
      .filter((e) => {
        if (!dateFrom) return true;
        return (e.fecha_realizacion || e.fecha_solicitud) >= dateFrom;
      })
      .filter((e) => {
        if (!dateTo) return true;
        return (e.fecha_realizacion || e.fecha_solicitud) <= dateTo;
      });
  }, [exams, filterCategoria, filterEstado, filterPaciente, searchQuery, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filteredExams.length / PAGE_SIZE));
  const paginatedExams = filteredExams.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  useEffect(() => {
    setPage(1);
  }, [filterCategoria, filterEstado, filterPaciente, searchQuery, dateFrom, dateTo]);

  const handleExamClick = (exam: MedicalExam) => {
    window.location.href = `/salud/examenes/${exam.id}`;
  };

  const handleSeed = async () => {
    setSeeding(true);
    setSeedMsg("");
    try {
      const res = await seedExamCatalog();
      setSeedMsg(res.message || "Catalogo sembrado exitosamente");
      await loadData();
    } catch (err) {
      setSeedMsg(
        err instanceof Error ? err.message : "Error al sembrar catalogo"
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleCreated = () => {
    setShowCreateModal(false);
    loadData();
  };

  const handleIngested = () => {
    setShowIngestModal(false);
    loadData();
  };

  return (
    <div className="px-3 py-4 sm:p-6 max-w-7xl mx-auto space-y-4 sm:space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-cyan-400">
          Examenes Medicos
        </h1>
        <p className="text-slate-400 mt-1 text-xs sm:text-sm">
          Registro, seguimiento y analisis de examenes de laboratorio e imagenologia
        </p>
      </div>

      {/* Action buttons — stacked on mobile */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
        <button
          type="button"
          onClick={handleSeed}
          disabled={seeding}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 text-xs font-medium transition-colors disabled:opacity-50"
        >
          {seeding ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
          <span className="hidden sm:inline">Sembrar</span> Catalogo
        </button>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 text-xs font-medium transition-colors"
        >
          <Plus size={14} />
          Registro Manual
        </button>
        <button
          type="button"
          onClick={() => setShowChoiceModal(true)}
          className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
        >
          <Upload size={16} />
          Ingestar Examen
        </button>
      </div>

      {/* Seed message */}
      {seedMsg && (
        <div className="rounded-lg border border-slate-700 bg-slate-800/50 px-4 py-2 text-xs text-slate-300">
          {seedMsg}
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Patient filter */}
        <select
          value={filterPaciente}
          onChange={(e) => setFilterPaciente(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
        >
          <option value="">Todos los pacientes</option>
          {pacientes.map(p => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>

        {/* Category chips */}
        <div className="flex flex-wrap gap-1.5 flex-1">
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
            const catCfg =
              CATEGORIA_ICONS[cat.codigo] ?? CATEGORIA_ICONS.otro;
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
      </div>

      {/* Extended filters */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-slate-800 bg-slate-950/60">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={12}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
            />
            <input
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="Buscar por nombre, institucion, profesional..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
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
          <div className="flex items-center gap-2">
            <Calendar size={12} className="text-slate-500" />
            <input
              type="date"
              className={inputCls}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Fecha desde"
            />
            <span className="text-xs text-slate-500">a</span>
            <input
              type="date"
              className={inputCls}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Fecha hasta"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setFilterCategoria("");
              setFilterEstado("");
              setFilterPaciente("");
              setSearchQuery("");
              setDateFrom("");
              setDateTo("");
            }}
            className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
          >
            Limpiar
          </button>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-blue-400" />
          <span className="text-sm text-slate-400 ml-3">
            Cargando examenes...
          </span>
        </div>
      ) : error ? (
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
      ) : paginatedExams.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <Activity size={40} className="text-slate-600 mx-auto mb-3" />
          <p className="text-base text-slate-400 font-medium">
            {exams.length === 0
              ? "No hay examenes registrados"
              : "No hay examenes que coincidan con los filtros"}
          </p>
          <p className="text-sm text-slate-500 mt-1">
            {exams.length === 0
              ? "Comience creando un nuevo examen o siembre el catalogo"
              : "Ajuste los filtros para ver mas resultados"}
          </p>
          {exams.length === 0 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                type="button"
                onClick={handleSeed}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-semibold transition-colors"
              >
                <Database size={14} />
                Sembrar Catalogo
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-semibold transition-colors"
              >
                <Plus size={14} />
                Registro Manual
              </button>
              <button
                type="button"
                onClick={() => setShowChoiceModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
              >
                <Upload size={14} />
                Ingestar Examen
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {paginatedExams.map((exam) => (
              <ExamCard
                key={exam.id}
                exam={exam}
                pacienteNombre={pacientes.find(p => p.id === exam.paciente_id)?.nombre}
                onClick={handleExamClick}
                onDelete={async (ex) => {
                  if (!confirm(`Eliminar examen "${ex.nombre_examen}"?`)) return;
                  try {
                    await deleteExam(ex.id);
                    loadData();
                  } catch (err) {
                    alert(err instanceof Error ? err.message : "Error al eliminar");
                  }
                }}
              />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4">
              <button
                type="button"
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page === 1}
                className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs text-slate-400 px-3">
                Pagina {page} de {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page === totalPages}
                className="p-2 rounded-lg border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}

      {/* Create modal */}
      {showCreateModal && (
        <ExamCreateModal
          pacienteId=""
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCreated}
        />
      )}

      {/* Choice modal: individual vs mass */}
      {showChoiceModal && (
        <ExamUploadChoiceModal
          onClose={() => setShowChoiceModal(false)}
          onChoose={(mode) => {
            setShowChoiceModal(false);
            if (mode === "individual") {
              setShowIngestModal(true);
            } else {
              setShowMassModal(true);
            }
          }}
        />
      )}

      {/* Individual ingest modal */}
      {showIngestModal && (
        <ExamIngestModal
          pacienteId=""
          onClose={() => setShowIngestModal(false)}
          onSaved={handleIngested}
        />
      )}

      {/* Mass upload modal */}
      {showMassModal && (
        <ExamMassUploadModal
          onClose={() => setShowMassModal(false)}
        />
      )}

      {/* Re-open ingest modal in validate step from a queue item */}
      {activeValidationItem && (
        <ExamIngestModal
          pacienteId={activeValidationItem.pacienteId}
          pacienteNombre={activeValidationItem.pacienteName}
          initialIngestionResult={activeValidationItem.result}
          onClose={closeValidation}
          onSaved={(exam) => {
            markSaved(activeValidationItem.id);
            closeValidation();
            loadData();
          }}
        />
      )}

      {/* Background queue panel */}
      <ExamQueuePanel />
    </div>
  );
}
