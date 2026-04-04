"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ChevronRight,
  ArrowLeft,
  Edit2,
  Upload,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Activity,
  Calendar,
  Building2,
  User,
  FileText,
  Eye,
  Trash2,
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Microscope,
  Dna,
  ScanLine,
  Ear,
  TrendingUp,
  Link2,
  Bot,
  Pill,
  Database,
  Plus,
} from "lucide-react";
import { motion } from "framer-motion";
import type {
  MedicalExam,
  ExamResult,
  ExamAlert,
  ExamFile,
  ExamAppointmentRelation,
} from "@/lib/salud/exam-types";
import {
  fetchExam,
  fetchExamResults,
  fetchExamAlerts,
  validateExamResults,
  fetchExamAppointments,
  linkExamAppointment,
  feedExamToRAG,
  checkMedicationInteractions,
  fetchPatientExamTrends,
  interpretExamResults,
} from "@/lib/salud/exam-api";
import {
  EXAM_ESTADOS,
  CATEGORIA_ICONS,
} from "@/lib/salud/exam-constants";
import ExamResultsPanel from "@/components/salud/examenes/ExamResultsPanel";
import ExamAlertsBanner from "@/components/salud/examenes/ExamAlertsBanner";
import ExamUploadModal from "@/components/salud/examenes/ExamUploadModal";
import ExamTrendChart from "@/components/salud/examenes/ExamTrendChart";
import ExamComparisonView from "@/components/salud/examenes/ExamComparisonView";
import StatusBadge from "@/components/salud/shared/StatusBadge";
import type { TrendPoint } from "@/lib/salud/exam-types";

const ICON_MAP: Record<string, React.ElementType> = {
  TestTubes,
  Scan,
  HeartPulse,
  Brain,
  Eye: Eye,
  Ear,
  Microscope,
  ScanLine,
  Dna,
  FileText,
};

type TabKey = "resultados" | "tendencias" | "comparar" | "citas" | "archivos" | "alertas";

function formatDate(dateStr: string): string {
  if (!dateStr) return "---";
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

export default function ExamDetailPage() {
  const params = useParams();
  const router = useRouter();
  const examId = params?.id as string;

  const [exam, setExam] = useState<MedicalExam | null>(null);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [alerts, setAlerts] = useState<ExamAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pacienteNombre, setPacienteNombre] = useState("");
  const [validating, setValidating] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("resultados");
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Phase 3 state
  const [appointments, setAppointments] = useState<ExamAppointmentRelation[]>([]);
  const [trendsByParam, setTrendsByParam] = useState<Record<string, TrendPoint[]>>({});
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [feedingRAG, setFeedingRAG] = useState(false);
  const [ragResult, setRagResult] = useState<{ rag_document_id: string; chunks_created: number } | null>(null);
  const [checkingInteractions, setCheckingInteractions] = useState(false);
  const [interactionAlerts, setInteractionAlerts] = useState<ExamAlert[]>([]);
  const [linkCitaId, setLinkCitaId] = useState("");
  const [linkTipoRelacion, setLinkTipoRelacion] = useState("solicitado_por");
  const [linkNotas, setLinkNotas] = useState("");
  const [linkingAppointment, setLinkingAppointment] = useState(false);

  // Phase 4: AI Interpretation
  const [interpreting, setInterpreting] = useState(false);
  const [interpretation, setInterpretation] = useState<string | null>(null);
  const [showInterpretation, setShowInterpretation] = useState(false);

  const loadData = useCallback(async () => {
    if (!examId) return;
    setLoading(true);
    setError("");
    try {
      const [examData, resultsData, alertsData] = await Promise.allSettled([
        fetchExam(examId),
        fetchExamResults(examId),
        fetchExamAlerts(examId),
      ]);
      if (examData.status === "fulfilled") {
        setExam(examData.value);
        // Auto-show existing AI interpretation if available
        if (examData.value.interpretacion_ia) {
          setInterpretation(examData.value.interpretacion_ia);
          setShowInterpretation(true);
        }
        // Load appointments for this exam
        fetchExamAppointments(examData.value.id).then(setAppointments).catch(() => {});
        // Fetch patient name
        if (examData.value.paciente_id) {
          const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";
          fetch(`${API_BASE}/pacientes/${examData.value.paciente_id}`)
            .then(r => r.json())
            .then(p => {
              const nombre = [p.primer_nombre, p.primer_apellido].filter(Boolean).join(" ");
              setPacienteNombre(nombre || p.nombre_completo || "Paciente");
            })
            .catch(() => {});
        }
      } else {
        throw examData.reason;
      }
      if (resultsData.status === "fulfilled") setResults(resultsData.value);
      if (alertsData.status === "fulfilled") setAlerts(alertsData.value);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error al cargar el examen"
      );
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleValidate = async () => {
    setValidating(true);
    try {
      await validateExamResults(examId);
      await loadData();
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Error al validar resultados"
      );
    } finally {
      setValidating(false);
    }
  };

  const handleFileUploaded = () => {
    setShowUploadModal(false);
    loadData();
  };

  // Load trends for all parameters in this exam's results
  const loadTrends = useCallback(async () => {
    if (!exam?.paciente_id || results.length === 0) return;
    setLoadingTrends(true);
    try {
      const trendsEntries = await Promise.all(
        results.map(async (r) => {
          try {
            const points = await fetchPatientExamTrends(exam.paciente_id, r.parametro_codigo);
            return [r.parametro_codigo, points] as [string, TrendPoint[]];
          } catch {
            return [r.parametro_codigo, []] as [string, TrendPoint[]];
          }
        })
      );
      const map: Record<string, TrendPoint[]> = {};
      for (const [key, points] of trendsEntries) {
        if (points.length > 0) map[key] = points;
      }
      setTrendsByParam(map);
    } finally {
      setLoadingTrends(false);
    }
  }, [exam?.paciente_id, results]);

  useEffect(() => {
    if (activeTab === "tendencias") loadTrends();
  }, [activeTab, loadTrends]);

  const handleFeedRAG = async () => {
    setFeedingRAG(true);
    setRagResult(null);
    try {
      const res = await feedExamToRAG(examId);
      setRagResult(res);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al alimentar RAG");
    } finally {
      setFeedingRAG(false);
    }
  };

  const handleCheckInteractions = async () => {
    setCheckingInteractions(true);
    setInteractionAlerts([]);
    try {
      const res = await checkMedicationInteractions(examId);
      setInteractionAlerts(res);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al verificar interacciones");
    } finally {
      setCheckingInteractions(false);
    }
  };

  const handleInterpret = async () => {
    setInterpreting(true);
    try {
      const res = await interpretExamResults(examId);
      setInterpretation(res.interpretacion);
      setShowInterpretation(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al interpretar resultados");
    } finally {
      setInterpreting(false);
    }
  };

  const handleLinkAppointment = async () => {
    if (!linkCitaId.trim()) return;
    setLinkingAppointment(true);
    try {
      await linkExamAppointment(examId, linkCitaId, linkTipoRelacion, linkNotas);
      const updated = await fetchExamAppointments(examId);
      setAppointments(updated);
      setLinkCitaId("");
      setLinkNotas("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al vincular cita");
    } finally {
      setLinkingAppointment(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <div className="flex items-center justify-center py-20">
          <Loader2 size={24} className="animate-spin text-blue-400" />
          <span className="text-sm text-slate-400 ml-3">
            Cargando examen...
          </span>
        </div>
      </div>
    );
  }

  if (error || !exam) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
          <AlertTriangle size={24} className="text-rose-400 mx-auto mb-2" />
          <p className="text-sm text-rose-400">
            {error || "Examen no encontrado"}
          </p>
          <div className="flex items-center justify-center gap-3 mt-4">
            <button
              type="button"
              onClick={() => router.push("/salud/examenes")}
              className="px-4 py-2 rounded-lg bg-slate-800 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
            >
              Volver a Examenes
            </button>
            <button
              type="button"
              onClick={loadData}
              className="px-4 py-2 rounded-lg bg-slate-800 text-sm text-slate-300 hover:bg-slate-700 transition-colors"
            >
              Reintentar
            </button>
          </div>
        </div>
      </div>
    );
  }

  const catCfg =
    CATEGORIA_ICONS[exam.categoria_codigo] ?? CATEGORIA_ICONS.otro;
  const CatIcon = ICON_MAP[catCfg.icon] ?? FileText;
  const estadoCfg = EXAM_ESTADOS[exam.estado] ?? EXAM_ESTADOS.borrador;

  const TABS: { key: TabKey; label: string; icon: React.ElementType; count?: number }[] = [
    { key: "resultados", label: "Resultados", icon: Activity, count: results.length },
    { key: "tendencias", label: "Tendencias", icon: TrendingUp },
    { key: "comparar", label: "Comparar", icon: Activity },
    { key: "citas", label: "Citas", icon: Link2, count: appointments.length },
    { key: "archivos", label: "Archivos", icon: FileText, count: exam.archivos?.length || 0 },
    { key: "alertas", label: "Alertas", icon: AlertTriangle, count: alerts.length },
  ];

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-slate-500">
        <button
          type="button"
          onClick={() => router.push("/salud/examenes")}
          className="hover:text-slate-300 transition-colors"
        >
          Examenes
        </button>
        <ChevronRight size={12} />
        <span className="text-slate-500">
          {pacienteNombre && `${pacienteNombre} / `}
        </span>
        <span className="text-slate-300 font-semibold truncate">
          {exam.nombre_examen}
        </span>
      </nav>

      {/* Exam header */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-tr from-slate-900 to-slate-900/80 p-4 sm:p-6">
        {/* Title row */}
        <div className="flex items-start gap-3 sm:gap-4">
          <div className={`shrink-0 w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center ${catCfg.bg}`}>
            <CatIcon size={22} className={catCfg.color} />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-100 leading-tight">
              {exam.nombre_examen}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              {(exam.categoria_codigo || "").replace(/_/g, " ")}
              {exam.tipo_examen_codigo ? ` / ${(exam.tipo_examen_codigo || "").replace(/_/g, " ")}` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <StatusBadge label={estadoCfg.label} colorClasses={{ bg: estadoCfg.bg, text: estadoCfg.text, dot: estadoCfg.dot }} size="sm" />
              {exam.procesado_por_ia && (
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-purple-500/15 text-purple-400 font-semibold">IA</span>
              )}
            </div>
          </div>
        </div>

        {/* Action buttons — wrap on mobile, centered */}
        <div className="flex flex-wrap justify-center gap-2 mt-4 pt-4 border-t border-slate-800/50">
          <button type="button" onClick={() => router.push("/salud/examenes")}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 text-xs font-semibold transition-colors">
            <ArrowLeft size={14} /> Volver
          </button>
          <button type="button" onClick={() => setShowUploadModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 text-xs font-semibold transition-colors">
            <Upload size={14} /> Subir Archivo
          </button>
          <button type="button" onClick={handleValidate} disabled={validating || results.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors">
            {validating ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Validar
          </button>
          <button type="button" onClick={handleFeedRAG} disabled={feedingRAG}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400 hover:bg-purple-500/25 disabled:opacity-50 text-xs font-semibold transition-colors">
            {feedingRAG ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />} RAG
          </button>
          <button type="button" onClick={handleCheckInteractions} disabled={checkingInteractions}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 hover:bg-amber-500/25 disabled:opacity-50 text-xs font-semibold transition-colors">
            {checkingInteractions ? <Loader2 size={14} className="animate-spin" /> : <Pill size={14} />} Interacciones
          </button>
          <button type="button" onClick={handleInterpret} disabled={interpreting || results.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400 hover:bg-purple-500/25 disabled:opacity-50 text-xs font-semibold transition-colors">
            {interpreting ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />} Interpretar IA
          </button>
          <button type="button" onClick={() => setActiveTab("comparar")}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 text-xs font-semibold transition-colors">
            <Activity size={14} /> Comparar
          </button>
        </div>

        {/* Exam metadata */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-4 border-t border-slate-800/50">
          {pacienteNombre && (
            <div className="flex items-center gap-2">
              <User size={14} className="text-blue-400" />
              <div>
                <p className="text-[10px] text-slate-500">Paciente</p>
                <p className="text-xs font-semibold text-blue-400">
                  {pacienteNombre}
                </p>
              </div>
            </div>
          )}
          {exam.fecha_realizacion && (
            <div className="flex items-center gap-2">
              <Calendar size={14} className="text-slate-500" />
              <div>
                <p className="text-[10px] text-slate-500">Realizado</p>
                <p className="text-xs font-semibold text-slate-200">
                  {formatDate(exam.fecha_realizacion)}
                </p>
              </div>
            </div>
          )}
          {exam.fecha_resultado && (
            <div className="flex items-center gap-2">
              <Calendar size={14} className="text-slate-500" />
              <div>
                <p className="text-[10px] text-slate-500">Resultado</p>
                <p className="text-xs font-semibold text-slate-200">
                  {formatDate(exam.fecha_resultado)}
                </p>
              </div>
            </div>
          )}
          {exam.profesional_solicitante && (
            <div className="flex items-center gap-2">
              <User size={14} className="text-slate-500" />
              <div>
                <p className="text-[10px] text-slate-500">Profesional</p>
                <p className="text-xs font-semibold text-slate-200">
                  {exam.profesional_solicitante}
                </p>
              </div>
            </div>
          )}
          {exam.institucion_realizacion && (
            <div className="flex items-center gap-2">
              <Building2 size={14} className="text-slate-500" />
              <div>
                <p className="text-[10px] text-slate-500">Institucion</p>
                <p className="text-xs font-semibold text-slate-200">
                  {exam.institucion_realizacion}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Observations */}
        {exam.observaciones_medico && (
          <div className="mt-4 p-3 rounded-lg bg-slate-950/60 border border-slate-800">
            <p className="text-[10px] text-slate-500 mb-1">
              Observaciones del medico
            </p>
            <p className="text-xs text-slate-300">
              {exam.observaciones_medico}
            </p>
          </div>
        )}

        {/* AI Summary */}
        {/* Collapsible AI Analysis section */}
        {(exam.resumen_ia || (exam.ai_extractions && exam.ai_extractions.length > 0)) && (
          <details className="mt-3 pt-3 border-t border-purple-500/20" open>
            <summary className="flex items-center gap-2 cursor-pointer select-none group">
              <Bot size={14} className="text-purple-400" />
              <span className="text-xs font-bold text-purple-400">Analisis de Inteligencia Artificial</span>
              <span className="text-[9px] text-purple-400/50 group-open:rotate-90 transition-transform">▶</span>
            </summary>

            <div className="mt-3 space-y-4">
              {/* Resumen clínico */}
              {exam.resumen_ia && (
                <div className="p-3 rounded-lg bg-purple-500/5 border border-purple-500/15">
                  <p className="text-[10px] text-purple-400/70 font-bold mb-1.5">RESUMEN CLINICO</p>
                  <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">{exam.resumen_ia}</p>
                </div>
              )}

              {/* AI Extractions detail */}
              {exam.ai_extractions && exam.ai_extractions.map((ext: any, idx: number) => (
                <div key={ext.id || idx} className="space-y-3">
                  {ext.hallazgos && ext.hallazgos.length > 0 && (
                    <div>
                      <p className="text-[10px] text-amber-400/80 font-bold mb-1.5">HALLAZGOS ({ext.hallazgos.length})</p>
                      <div className="space-y-1">
                        {ext.hallazgos.map((h: string, i: number) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                            <span className="text-amber-400 mt-0.5 shrink-0">•</span>
                            <span>{h}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {ext.diagnosticos_sugeridos && ext.diagnosticos_sugeridos.length > 0 && (
                    <div>
                      <p className="text-[10px] text-blue-400/80 font-bold mb-1.5">DIAGNOSTICOS SUGERIDOS</p>
                      <div className="flex flex-wrap gap-1.5">
                        {ext.diagnosticos_sugeridos.map((d: any, i: number) => (
                          <span key={i} className="inline-flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300">
                            {d.nombre || d}
                            {d.cie10 && <span className="text-slate-500">({d.cie10})</span>}
                            {d.probabilidad && (
                              <span className={`font-bold ${d.probabilidad === "alta" ? "text-rose-400" : d.probabilidad === "media" ? "text-amber-400" : "text-blue-400"}`}>
                                {d.probabilidad}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {ext.recomendaciones && ext.recomendaciones.length > 0 && (
                    <div>
                      <p className="text-[10px] text-emerald-400/80 font-bold mb-1.5">RECOMENDACIONES</p>
                      <div className="space-y-1">
                        {ext.recomendaciones.map((r: string, i: number) => (
                          <div key={i} className="flex items-start gap-2 text-xs text-emerald-300/80">
                            <span className="text-emerald-400 mt-0.5 shrink-0">✓</span>
                            <span>{r}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {/* RAG result notification */}
      {ragResult && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-4 flex items-center gap-3"
        >
          <Database size={18} className="text-purple-400 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-purple-300">Examen alimentado al RAG</p>
            <p className="text-xs text-purple-400/80 mt-0.5">
              Documento: {ragResult.rag_document_id} &middot; {ragResult.chunks_created} chunks creados
            </p>
          </div>
        </motion.div>
      )}

      {/* AI Interpretation Panel */}
      {showInterpretation && interpretation && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-purple-500/20 bg-gradient-to-br from-purple-500/5 to-slate-900 p-5"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Bot size={16} className="text-purple-400" />
              <p className="text-xs font-semibold text-purple-300 uppercase tracking-wider">
                Interpretacion IA
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowInterpretation(false)}
              className="text-[10px] text-slate-500 hover:text-slate-300 font-semibold transition-colors"
            >
              Cerrar
            </button>
          </div>
          <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
            {interpretation}
          </p>
        </motion.div>
      )}

      {/* Medication interaction alerts */}
      {interactionAlerts.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <ExamAlertsBanner alerts={interactionAlerts} />
        </motion.div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-800 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? "border-blue-500 text-blue-400"
                  : "border-transparent text-slate-500 hover:text-slate-300"
              }`}
            >
              <Icon size={14} />
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0 rounded-full ${
                    active
                      ? "bg-blue-500/20 text-blue-400"
                      : "bg-slate-800 text-slate-500"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      {activeTab === "resultados" && (
        <div className="space-y-6">
          <ExamResultsPanel
            examId={examId}
            results={results}
            alerts={alerts}
            onValidate={handleValidate}
            validating={validating}
          />

          {/* AI analysis is now in the header card (collapsible) */}
        </div>
      )}

      {activeTab === "tendencias" && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <TrendingUp size={16} className="text-blue-400" />
            Tendencias de Parametros
          </h3>
          {loadingTrends ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 size={20} className="animate-spin text-blue-400" />
              <span className="text-sm text-slate-400 ml-3">Cargando tendencias...</span>
            </div>
          ) : Object.keys(trendsByParam).length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center">
              <TrendingUp size={28} className="text-slate-600 mx-auto mb-3" />
              <p className="text-sm text-slate-400 font-medium">No hay datos de tendencia disponibles</p>
              <p className="text-xs text-slate-500 mt-1">Se necesitan mediciones previas de estos parametros</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {results.map((r) => {
                const points = trendsByParam[r.parametro_codigo];
                if (!points || points.length < 2) return null;
                return (
                  <motion.div
                    key={r.parametro_codigo}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <ExamTrendChart
                      data={points}
                      parametroNombre={r.parametro_nombre}
                      unidad={r.unidad}
                      rangoMin={r.rango_min > 0 ? r.rango_min : undefined}
                      rangoMax={r.rango_max > 0 ? r.rango_max : undefined}
                    />
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "comparar" && exam && (
        <ExamComparisonView
          pacienteId={exam.paciente_id}
          initialExamId={examId}
        />
      )}

      {activeTab === "citas" && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <Link2 size={16} className="text-blue-400" />
            Citas Vinculadas
          </h3>

          {/* Existing appointments */}
          {appointments.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center">
              <Link2 size={28} className="text-slate-600 mx-auto mb-3" />
              <p className="text-sm text-slate-400 font-medium">No hay citas vinculadas</p>
              <p className="text-xs text-slate-500 mt-1">Vincule una cita medica a este examen</p>
            </div>
          ) : (
            <div className="space-y-2">
              {appointments.map((appt) => (
                <div
                  key={appt.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-200">
                      {appt.cita?.title ?? `Cita ${appt.cita_id.substring(0, 8)}...`}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {(appt.tipo_relacion || "").replace(/_/g, " ")}
                      {appt.cita?.date ? ` \u00b7 ${appt.cita.date}` : ""}
                      {appt.cita?.specialty ? ` \u00b7 ${appt.cita.specialty}` : ""}
                    </p>
                    {appt.notas && (
                      <p className="text-[10px] text-slate-500 mt-1">{appt.notas}</p>
                    )}
                  </div>
                  {appt.cita?.status && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 capitalize">
                      {appt.cita.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Link new appointment form */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-300">Vincular Nueva Cita</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="ID de la cita"
                value={linkCitaId}
                onChange={(e) => setLinkCitaId(e.target.value)}
              />
              <select
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
                value={linkTipoRelacion}
                onChange={(e) => setLinkTipoRelacion(e.target.value)}
              >
                <option value="solicitado_por">Solicitado por</option>
                <option value="seguimiento_de">Seguimiento de</option>
                <option value="control_de">Control de</option>
                <option value="resultado_para">Resultado para</option>
              </select>
              <input
                className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                placeholder="Notas (opcional)"
                value={linkNotas}
                onChange={(e) => setLinkNotas(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={handleLinkAppointment}
              disabled={linkingAppointment || !linkCitaId.trim()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
            >
              {linkingAppointment ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Plus size={14} />
              )}
              Vincular Cita
            </button>
          </div>
        </div>
      )}

      {activeTab === "archivos" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">
              Archivos del Examen ({exam.archivos?.length || 0})
            </h3>
            <button
              type="button"
              onClick={() => setShowUploadModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
            >
              <Upload size={12} />
              Subir Archivo
            </button>
          </div>

          {exam.archivos && exam.archivos.length > 0 ? (
            <div className="space-y-3">
              {exam.archivos.map((archivo: any) => (
                <div
                  key={archivo.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/50 p-4"
                >
                  <div className="flex items-start gap-3">
                    {/* Icon based on type */}
                    <div className="shrink-0 w-12 h-12 rounded-lg bg-blue-500/10 flex items-center justify-center">
                      {archivo.mime_type?.includes("pdf") ? (
                        <FileText size={24} className="text-rose-400" />
                      ) : archivo.mime_type?.includes("image") ? (
                        <FileText size={24} className="text-emerald-400" />
                      ) : (
                        <FileText size={24} className="text-blue-400" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-200 truncate">
                        {archivo.nombre_archivo || "Documento"}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className="text-[10px] text-slate-500">
                          {archivo.tamano_bytes ? `${(archivo.tamano_bytes / 1024).toFixed(0)} KB` : ""}
                        </span>
                        {archivo.paginas && (
                          <span className="text-[10px] text-slate-500">
                            {archivo.paginas} pagina{archivo.paginas !== 1 ? "s" : ""}
                          </span>
                        )}
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                          archivo.estado === "ia_completado"
                            ? "bg-purple-500/15 text-purple-400"
                            : archivo.estado === "ocr_completado"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-slate-700/50 text-slate-400"
                        }`}>
                          {archivo.estado === "ia_completado" ? "IA procesado" : archivo.estado === "ocr_completado" ? "Texto extraido" : archivo.estado || "Cargado"}
                        </span>
                        {archivo.creado_en && (
                          <span className="text-[10px] text-slate-600">
                            {new Date(archivo.creado_en).toLocaleDateString("es-CO")}
                          </span>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex flex-wrap gap-2 mt-3">
                        {archivo.texto_extraido && (
                          <button
                            type="button"
                            onClick={() => {
                              const blob = new Blob([archivo.texto_extraido], { type: "text/plain" });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement("a");
                              a.href = url;
                              a.download = `${(archivo.nombre_archivo || "documento").replace(/\.[^.]+$/, "")}_texto.txt`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-400 hover:bg-blue-500/20 text-xs font-semibold transition-colors"
                          >
                            <FileText size={12} />
                            Descargar Texto Extraido
                          </button>
                        )}
                        {archivo.tiene_archivo_original ? (
                          <button
                            type="button"
                            onClick={() => {
                              const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";
                              window.open(`${API}/examenes/archivos/${archivo.id}/descargar`, "_blank");
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 text-xs font-semibold transition-colors"
                          >
                            <Eye size={12} />
                            Ver Documento Original
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-600 italic px-2 py-1">
                            Archivo original no disponible (subido antes del almacenamiento)
                          </span>
                        )}
                      </div>

                      {/* Extracted text preview (collapsible) */}
                      {archivo.texto_extraido && (
                        <details className="mt-3">
                          <summary className="text-[10px] text-slate-500 cursor-pointer hover:text-slate-300 transition-colors">
                            Texto extraido ({archivo.texto_extraido.length.toLocaleString()} caracteres)
                          </summary>
                          <pre className="mt-2 p-3 rounded-lg bg-slate-950 border border-slate-800 text-[10px] text-slate-400 whitespace-pre-wrap max-h-60 overflow-y-auto font-mono leading-relaxed">
                            {archivo.texto_extraido}
                          </pre>
                        </details>
                      )}

                      {/* AI classification */}
                      {archivo.clasificacion_ia && (
                        <p className="text-[10px] text-purple-400 mt-1">
                          Clasificado por IA: {archivo.clasificacion_ia}
                          {archivo.confianza_clasificacion && ` (${Math.round(archivo.confianza_clasificacion * 100)}% confianza)`}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
              <FileText size={32} className="text-slate-600 mx-auto mb-3" />
              <p className="text-sm text-slate-400 font-medium">
                No hay archivos adjuntos
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Suba un PDF o imagen del resultado del examen
              </p>
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
              >
                <Upload size={14} />
                Subir Archivo
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === "alertas" && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-200">
            Alertas del Examen
          </h3>
          {alerts.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
              <CheckCircle2
                size={32}
                className="text-emerald-500/50 mx-auto mb-3"
              />
              <p className="text-sm text-slate-400 font-medium">
                No hay alertas para este examen
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Todos los valores se encuentran dentro de los rangos normales
              </p>
            </div>
          ) : (
            <ExamAlertsBanner alerts={alerts} />
          )}
        </div>
      )}

      {/* Upload modal */}
      {showUploadModal && (
        <ExamUploadModal
          examId={examId}
          onClose={() => setShowUploadModal(false)}
          onUploaded={handleFileUploaded}
        />
      )}
    </div>
  );
}
