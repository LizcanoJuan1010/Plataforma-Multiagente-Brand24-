"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Paperclip,
  FileText,
  Image as ImageIcon,
  TestTubes,
  Plus,
  Upload,
  Bot,
  CheckSquare,
  Square,
  Send,
  Loader2,
  Search,
  RefreshCw,
  ExternalLink,
  Sparkles,
  AlertTriangle,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import type { MedicalExam } from "@/lib/salud/exam-types";
import {
  fetchPatientExams,
  fetchPatientExamFiles,
  analyzeMultipleExams,
} from "@/lib/salud/exam-api";
import ExamCard from "./ExamCard";
import ExamCreateModal from "./ExamCreateModal";
import ExamIngestModal from "./ExamIngestModal";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";

// ── Helpers ──────────────────────────────────────────────────────────────

function getFileIcon(contentType: string) {
  if (contentType?.includes("pdf")) return FileText;
  if (contentType?.includes("image")) return ImageIcon;
  return FileText;
}

function formatFileSize(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function shortDate(dateStr?: string) {
  if (!dateStr) return "---";
  try {
    return new Date(dateStr).toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
      year: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

// ── Component ────────────────────────────────────────────────────────────

interface PatientExamsViewProps {
  pacienteId: string;
}

export default function PatientExamsView({ pacienteId }: PatientExamsViewProps) {
  // ── State ────────────────────────────────────────────────────────────
  const [files, setFiles] = useState<any[]>([]);
  const [exams, setExams] = useState<MedicalExam[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [loadingExams, setLoadingExams] = useState(true);

  const [selectedExamIds, setSelectedExamIds] = useState<Set<string>>(new Set());
  const [pregunta, setPregunta] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<any>(null);
  const [analysisError, setAnalysisError] = useState("");

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showIngestModal, setShowIngestModal] = useState(false);

  // ── Data loading ─────────────────────────────────────────────────────

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const data = await fetchPatientExamFiles(pacienteId);
      setFiles(data);
    } catch {
      setFiles([]);
    } finally {
      setLoadingFiles(false);
    }
  }, [pacienteId]);

  const loadExams = useCallback(async () => {
    setLoadingExams(true);
    try {
      const data = await fetchPatientExams(pacienteId);
      setExams(data);
    } catch {
      setExams([]);
    } finally {
      setLoadingExams(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    loadFiles();
    loadExams();
  }, [loadFiles, loadExams]);

  const refreshAll = () => {
    loadFiles();
    loadExams();
    setAnalysisResult(null);
    setAnalysisError("");
  };

  // ── Selection helpers ────────────────────────────────────────────────

  const toggleExam = (id: string) => {
    setSelectedExamIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedExamIds.size === exams.length) {
      setSelectedExamIds(new Set());
    } else {
      setSelectedExamIds(new Set(exams.map((e) => e.id)));
    }
  };

  // ── AI Analysis ──────────────────────────────────────────────────────

  const runAnalysis = async () => {
    if (selectedExamIds.size === 0) return;
    setAnalyzing(true);
    setAnalysisError("");
    setAnalysisResult(null);
    try {
      const result = await analyzeMultipleExams(
        pacienteId,
        Array.from(selectedExamIds),
        pregunta || undefined
      );
      setAnalysisResult(result);
    } catch (err: any) {
      setAnalysisError(err?.message || "Error al analizar examenes");
    } finally {
      setAnalyzing(false);
    }
  };

  const sendToAssistant = () => {
    if (!analysisResult) return;
    // Store context in localStorage for the assistant to pick up
    const payload = {
      tipo: "analisis_examenes",
      analisis: analysisResult.analisis,
      prompt_usado: analysisResult.prompt_usado,
      examenes_analizados: analysisResult.examenes_analizados,
      paciente_id: pacienteId,
      timestamp: new Date().toISOString(),
    };
    localStorage.setItem("asistente_contexto_examenes", JSON.stringify(payload));
    window.location.href = "/salud/asistente";
  };

  // ── File click handler ───────────────────────────────────────────────

  const openFile = (file: any) => {
    const url = `${API_BASE}/examenes/archivos/${file.id}/descargar`;
    window.open(url, "_blank");
  };

  // ── Exam saved handler ──────────────────────────────────────────────

  const handleExamSaved = () => {
    setShowCreateModal(false);
    setShowIngestModal(false);
    refreshAll();
  };

  // ── Render ───────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* ═══════════ TOP SECTION: Documents / Files ═══════════ */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-800/60 bg-slate-900/80">
          <div className="flex items-center gap-2">
            <Paperclip size={15} className="text-slate-400" />
            <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Documentos del Paciente
            </h3>
            <span className="ml-1 text-[10px] font-bold text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded-full">
              {files.length}
            </span>
          </div>
          <button
            onClick={loadFiles}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
            title="Recargar archivos"
          >
            <RefreshCw size={13} />
          </button>
        </div>

        <div className="p-4">
          {loadingFiles ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 size={18} className="animate-spin text-slate-500" />
              <span className="ml-2 text-xs text-slate-500">Cargando archivos...</span>
            </div>
          ) : files.length === 0 ? (
            <div className="text-center py-6">
              <Paperclip className="w-8 h-8 text-slate-700 mx-auto mb-2" />
              <p className="text-xs text-slate-500">No hay documentos adjuntos</p>
              <p className="text-[10px] text-slate-600 mt-1">
                Sube un documento desde la opcion &quot;Ingestar&quot; para comenzar
              </p>
            </div>
          ) : (
            <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-700">
              {files.map((file) => {
                const Icon = getFileIcon(file.content_type || file.mime_type);
                const isPdf = (file.content_type || file.mime_type || "").includes("pdf");
                const isImage = (file.content_type || file.mime_type || "").includes("image");
                return (
                  <button
                    key={file.id}
                    onClick={() => openFile(file)}
                    className="group flex-shrink-0 w-[130px] rounded-lg border border-slate-800 bg-slate-950/60 hover:border-slate-600 hover:bg-slate-900/80 transition-all p-3 text-left"
                  >
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center mb-2 ${
                        isPdf
                          ? "bg-red-500/10 text-red-400"
                          : isImage
                          ? "bg-emerald-500/10 text-emerald-400"
                          : "bg-blue-500/10 text-blue-400"
                      }`}
                    >
                      <Icon size={20} />
                    </div>
                    <p className="text-[11px] font-medium text-slate-200 truncate">
                      {file.nombre_archivo || "Archivo"}
                    </p>
                    <p className="text-[10px] text-blue-400/80 truncate mt-0.5">
                      {file.nombre_examen || "---"}
                    </p>
                    <div className="flex items-center justify-between mt-1.5">
                      <span className="text-[9px] text-slate-500">
                        {shortDate(file.fecha_examen || file.creado_en)}
                      </span>
                      <span className="text-[9px] text-slate-600">
                        {formatFileSize(file.tamano_bytes)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1 text-[9px] text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity">
                      <ExternalLink size={9} />
                      Abrir
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ═══════════ MIDDLE SECTION: Exams List ═══════════ */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-800/60 bg-slate-900/80">
          <div className="flex items-center gap-2">
            <TestTubes size={15} className="text-slate-400" />
            <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Examenes
            </h3>
            <span className="ml-1 text-[10px] font-bold text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded-full">
              {exams.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 text-[10px] font-semibold transition-colors"
            >
              <Plus size={12} />
              Manual
            </button>
            <button
              onClick={() => setShowIngestModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 text-[10px] font-semibold transition-colors"
            >
              <Upload size={12} />
              Ingestar
            </button>
            <button
              onClick={loadExams}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
              title="Recargar examenes"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </div>

        <div className="p-4">
          {loadingExams ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={18} className="animate-spin text-slate-500" />
              <span className="ml-2 text-xs text-slate-500">Cargando examenes...</span>
            </div>
          ) : exams.length === 0 ? (
            <div className="text-center py-8">
              <TestTubes className="w-10 h-10 text-slate-700 mx-auto mb-2" />
              <p className="text-xs text-slate-500">No hay examenes registrados</p>
              <p className="text-[10px] text-slate-600 mt-1">
                Crea un examen manualmente o ingesta un documento
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Selection bar */}
              <div className="flex items-center gap-3">
                <button
                  onClick={selectAll}
                  className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-400 hover:text-slate-200 transition-colors"
                >
                  {selectedExamIds.size === exams.length ? (
                    <CheckSquare size={13} className="text-blue-400" />
                  ) : (
                    <Square size={13} />
                  )}
                  {selectedExamIds.size === exams.length
                    ? "Deseleccionar todos"
                    : "Seleccionar todos"}
                </button>
                {selectedExamIds.size > 0 && (
                  <span className="text-[10px] text-blue-400 font-medium">
                    {selectedExamIds.size} de {exams.length} seleccionados
                  </span>
                )}
              </div>

              {/* Exam cards grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {exams.map((exam) => {
                  const isSelected = selectedExamIds.has(exam.id);
                  return (
                    <div key={exam.id} className="relative">
                      {/* Selection checkbox overlay */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExam(exam.id);
                        }}
                        className={`absolute top-3 right-3 z-10 w-6 h-6 rounded-md flex items-center justify-center transition-all ${
                          isSelected
                            ? "bg-blue-500 text-white shadow-lg shadow-blue-500/20"
                            : "bg-slate-800/80 text-slate-500 hover:bg-slate-700 hover:text-slate-300"
                        }`}
                      >
                        {isSelected ? (
                          <CheckSquare size={14} />
                        ) : (
                          <Square size={14} />
                        )}
                      </button>
                      {/* Card wrapper with selection ring */}
                      <div
                        className={`rounded-xl transition-all ${
                          isSelected
                            ? "ring-2 ring-blue-500/50 ring-offset-1 ring-offset-slate-950"
                            : ""
                        }`}
                      >
                        <ExamCard
                          exam={exam}
                          onClick={() => toggleExam(exam.id)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ═══════════ BOTTOM SECTION: AI Analysis ═══════════ */}
      <section className="rounded-xl border border-violet-500/20 bg-slate-900/50 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-violet-500/10 bg-gradient-to-r from-violet-950/40 to-slate-900/80">
          <div className="flex items-center gap-2">
            <Bot size={15} className="text-violet-400" />
            <h3 className="text-xs font-semibold text-violet-300 uppercase tracking-wider">
              Analisis con IA
            </h3>
          </div>
          {selectedExamIds.size > 0 && (
            <span className="text-[10px] font-medium text-violet-400 bg-violet-500/10 px-2 py-0.5 rounded-full">
              {selectedExamIds.size} examen{selectedExamIds.size !== 1 ? "es" : ""} seleccionado{selectedExamIds.size !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          {/* Selection summary */}
          {exams.length > 0 && selectedExamIds.size === 0 && (
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-slate-800/50 border border-slate-700/50">
              <AlertTriangle size={13} className="text-amber-400/70 shrink-0" />
              <p className="text-[11px] text-slate-400">
                Selecciona al menos un examen de la seccion anterior para poder realizar el analisis con IA.
              </p>
            </div>
          )}

          {/* Custom question */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Pregunta personalizada (opcional)
            </label>
            <textarea
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
              placeholder="Ej: Hay indicios de anemia? Que relacion hay entre los valores de glucosa y el perfil lipidico?"
              className="w-full px-3 py-2.5 rounded-lg bg-slate-950/60 border border-slate-700/50 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-violet-500/40 focus:border-violet-500/40 resize-none"
              rows={2}
            />
          </div>

          {/* Analyze button */}
          <button
            onClick={runAnalysis}
            disabled={selectedExamIds.size === 0 || analyzing}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-slate-800 disabled:text-slate-600 text-white text-xs font-semibold transition-colors"
          >
            {analyzing ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Analizando...
              </>
            ) : (
              <>
                <Search size={14} />
                Analizar con IA
              </>
            )}
          </button>

          {/* Error */}
          {analysisError && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20">
              <AlertTriangle size={13} className="text-red-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-red-300">{analysisError}</p>
            </div>
          )}

          {/* Analysis result */}
          {analysisResult?.analisis && (
            <div className="space-y-3">
              <div className="rounded-lg border border-violet-500/20 bg-slate-950/70 overflow-hidden">
                <div className="flex items-center gap-2 px-4 py-2.5 bg-violet-950/40 border-b border-violet-500/10">
                  <Sparkles size={13} className="text-violet-400" />
                  <span className="text-[11px] font-semibold text-violet-300">
                    Resultado del Analisis
                  </span>
                  <span className="ml-auto text-[9px] text-slate-500">
                    {analysisResult.examenes_analizados} examen(es) &middot;{" "}
                    {analysisResult.total_parametros} parametros
                    {analysisResult.contexto_rag_usado && " &middot; RAG activo"}
                  </span>
                </div>
                <div className="px-5 py-4 prose prose-sm prose-invert max-w-none text-slate-300 text-xs leading-relaxed [&_h1]:text-sm [&_h1]:font-bold [&_h1]:text-violet-300 [&_h2]:text-xs [&_h2]:font-bold [&_h2]:text-violet-300 [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-slate-200 [&_ul]:space-y-1 [&_li]:text-slate-300 [&_strong]:text-slate-100 [&_p]:text-slate-300">
                  <ReactMarkdown>{analysisResult.analisis}</ReactMarkdown>
                </div>
              </div>

              {/* Send to assistant */}
              <button
                onClick={sendToAssistant}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                <Send size={14} />
                Enviar al Asistente Medico IA
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ═══════════ Modals ═══════════ */}
      {showCreateModal && (
        <ExamCreateModal
          pacienteId={pacienteId}
          onClose={() => setShowCreateModal(false)}
          onCreated={handleExamSaved}
        />
      )}
      {showIngestModal && (
        <ExamIngestModal
          pacienteId={pacienteId}
          onClose={() => setShowIngestModal(false)}
          onSaved={handleExamSaved}
        />
      )}
    </div>
  );
}
