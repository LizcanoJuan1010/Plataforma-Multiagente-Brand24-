"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Upload,
  FileText,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Plus,
  Save,
  Sparkles,
  Eye,
  Edit3,
  ChevronDown,
  ChevronUp,
  Shield,
  Check,
  Info,
} from "lucide-react";
import type {
  MedicalExam,
  AIExtractedParam,
  ExamIngestionResult,
  ConfirmIngestionData,
} from "@/lib/salud/exam-types";
import {
  ingestExamDocument,
  confirmIngestedExam,
} from "@/lib/salud/exam-api";
import { ESTADO_VALOR_COLORS } from "@/lib/salud/exam-constants";

// ----------------------------------------------------------------
// Props
// ----------------------------------------------------------------

interface ExamIngestModalProps {
  pacienteId: string;
  onClose: () => void;
  onSaved: (exam: MedicalExam) => void;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

const inputCls =
  "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors";

function calcEstadoValor(valor: number, rMin: number, rMax: number): string {
  if (rMin === 0 && rMax === 0) return "normal";
  const range = rMax - rMin;
  if (range <= 0) return "normal";
  const critMargin = range * 0.2;
  if (valor < rMin - critMargin) return "critico_bajo";
  if (valor < rMin) return "bajo";
  if (valor > rMax + critMargin) return "critico_alto";
  if (valor > rMax) return "alto";
  return "normal";
}

function confidenceBadge(confianza: number) {
  const pct = Math.round(confianza * 100);
  let colorCls = "bg-orange-500/15 text-orange-400 border-orange-500/30";
  if (pct >= 90) colorCls = "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
  else if (pct >= 70) colorCls = "bg-amber-500/15 text-amber-400 border-amber-500/30";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${colorCls}`}>
      <Shield size={10} />
      {pct}% confianza
    </span>
  );
}

type IngestionStage =
  | "idle"
  | "uploading"
  | "extracting"
  | "analyzing"
  | "done"
  | "error";

const STAGE_LABELS: Record<IngestionStage, string> = {
  idle: "",
  uploading: "Subiendo archivo...",
  extracting: "Extrayendo texto del documento...",
  analyzing: "Analizando con IA...",
  done: "Analisis completado",
  error: "Error en el proceso",
};

const STAGE_ORDER: IngestionStage[] = ["uploading", "extracting", "analyzing", "done"];

// Accepted file types
const ACCEPT = ".pdf,.jpg,.jpeg,.png";
const ACCEPT_MIME = [
  "application/pdf",
  "image/jpeg",
  "image/png",
];

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

export default function ExamIngestModal({
  pacienteId,
  onClose,
  onSaved,
}: ExamIngestModalProps) {
  // -- State: upload step --
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [stage, setStage] = useState<IngestionStage>("idle");
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -- State: AI results --
  const [ingestionResult, setIngestionResult] = useState<ExamIngestionResult | null>(null);

  // -- State: editable form (step 2) --
  const [categoriaCodigo, setCategoriaCodigo] = useState("");
  const [tipoExamenCodigo, setTipoExamenCodigo] = useState("");
  const [nombreExamen, setNombreExamen] = useState("");
  const [fechaRealizacion, setFechaRealizacion] = useState("");
  const [fechaResultado, setFechaResultado] = useState("");
  const [profesional, setProfesional] = useState("");
  const [institucion, setInstitucion] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [resumenClinico, setResumenClinico] = useState("");
  const [parametros, setParametros] = useState<(AIExtractedParam & { _key: string; _edited: boolean; _removed: boolean })[]>([]);

  // -- State: UI toggles --
  const [showTextoExtraido, setShowTextoExtraido] = useState(false);
  const [showHallazgos, setShowHallazgos] = useState(true);
  const [showDiagnosticos, setShowDiagnosticos] = useState(false);
  const [showRecomendaciones, setShowRecomendaciones] = useState(false);

  // -- State: saving --
  const [saving, setSaving] = useState(false);

  // Current view: "upload" or "validate"
  const currentView = ingestionResult ? "validate" : "upload";

  // ---- Drag & drop handlers ----
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile && ACCEPT_MIME.includes(droppedFile.type)) {
      setFile(droppedFile);
      setError("");
    } else {
      setError("Formato no soportado. Use PDF, JPG o PNG.");
    }
  }, []);

  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      setError("");
    }
  }, []);

  // ---- Upload & ingest ----
  const handleIngest = useCallback(async () => {
    if (!file) return;
    setError("");

    // Simulate stage progression for UX
    setStage("uploading");
    const stageTimer1 = setTimeout(() => setStage("extracting"), 1500);
    const stageTimer2 = setTimeout(() => setStage("analyzing"), 4000);

    try {
      const result = await ingestExamDocument(file, pacienteId);
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);

      if (!result.ok) {
        setStage("error");
        setError(result.error || "Error al procesar el documento");
        return;
      }

      setStage("done");
      setIngestionResult(result);

      // Populate form from AI extraction
      const ext = result.ai_extraction;
      setCategoriaCodigo(ext.tipo_examen_match?.categoria_codigo || ext.categoria_detectada || "");
      setTipoExamenCodigo(ext.tipo_examen_match?.codigo || ext.tipo_examen_detectado || "");
      setNombreExamen(ext.nombre_examen || "");
      setFechaRealizacion(ext.fecha_detectada || "");
      setFechaResultado(ext.fecha_detectada || "");
      setProfesional(ext.profesional_detectado || "");
      setInstitucion(ext.institucion_detectada || "");
      setResumenClinico(ext.resumen_clinico || "");

      setParametros(
        ext.parametros.map((p, i) => ({
          ...p,
          _key: `${i}-${Date.now()}`,
          _edited: false,
          _removed: false,
        }))
      );
    } catch (err) {
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
      setStage("error");
      setError(err instanceof Error ? err.message : "Error al ingestar el documento");
    }
  }, [file, pacienteId]);

  // ---- Parameter editing ----
  const updateParam = useCallback((key: string, updates: Partial<AIExtractedParam>) => {
    setParametros((prev) =>
      prev.map((p) => {
        if (p._key !== key) return p;
        const updated = { ...p, ...updates, _edited: true };
        // Recalculate estado if value/ranges changed
        const val = Number(updated.valor);
        const rMin = Number(updated.rango_min);
        const rMax = Number(updated.rango_max);
        if (!isNaN(val) && !isNaN(rMin) && !isNaN(rMax)) {
          updated.estado = calcEstadoValor(val, rMin, rMax);
        }
        return updated;
      })
    );
  }, []);

  const removeParam = useCallback((key: string) => {
    setParametros((prev) =>
      prev.map((p) => (p._key === key ? { ...p, _removed: true } : p))
    );
  }, []);

  const restoreParam = useCallback((key: string) => {
    setParametros((prev) =>
      prev.map((p) => (p._key === key ? { ...p, _removed: false } : p))
    );
  }, []);

  const addEmptyParam = useCallback(() => {
    const newParam: AIExtractedParam & { _key: string; _edited: boolean; _removed: boolean } = {
      nombre: "",
      codigo_sugerido: "",
      valor: null,
      valor_texto: "",
      unidad: "",
      rango_min: null,
      rango_max: null,
      estado: "normal",
      confianza: 0,
      catalogo_match: false,
      _key: `new-${Date.now()}-${Math.random()}`,
      _edited: true,
      _removed: false,
    };
    setParametros((prev) => [...prev, newParam]);
  }, []);

  // ---- Confirm & save ----
  const handleConfirm = useCallback(async () => {
    if (!ingestionResult) return;
    setSaving(true);
    setError("");

    const activeParams = parametros.filter((p) => !p._removed);

    const data: ConfirmIngestionData = {
      paciente_id: pacienteId,
      archivo_id: ingestionResult.archivo_id,
      extraccion_id: ingestionResult.extraccion_id,
      categoria_codigo: categoriaCodigo,
      tipo_examen_codigo: tipoExamenCodigo,
      nombre_examen: nombreExamen,
      fecha_realizacion: fechaRealizacion,
      fecha_resultado: fechaResultado,
      profesional_solicitante: profesional,
      institucion_realizacion: institucion,
      observaciones_medico: observaciones,
      resumen_clinico: resumenClinico,
      resultados: activeParams.map(({ _key, _edited, _removed, ...rest }) => rest),
    };

    try {
      const exam = await confirmIngestedExam(data);
      onSaved(exam);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar el examen");
    } finally {
      setSaving(false);
    }
  }, [
    ingestionResult, parametros, pacienteId,
    categoriaCodigo, tipoExamenCodigo, nombreExamen,
    fechaRealizacion, fechaResultado, profesional,
    institucion, observaciones, resumenClinico, onSaved,
  ]);

  // ---- Derived ----
  const extraction = ingestionResult?.ai_extraction;
  const activeParams = parametros.filter((p) => !p._removed);
  const removedParams = parametros.filter((p) => p._removed);
  const alertas = extraction?.alertas ?? [];

  // ================================================================
  // RENDER
  // ================================================================

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ duration: 0.25 }}
        className={`flex flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl ${
          currentView === "validate"
            ? "w-full max-w-6xl max-h-[95vh]"
            : "w-full max-w-xl max-h-[90vh]"
        }`}
      >
        {/* ============ HEADER ============ */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/15">
              <Sparkles size={16} className="text-blue-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                {currentView === "upload" ? "Ingestar Examen" : "Validar Extraccion"}
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {currentView === "upload"
                  ? "Suba un documento y la IA extraera los datos automaticamente"
                  : "Revise y corrija los datos extraidos antes de guardar"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* ============ BODY ============ */}
        <div className="flex-1 overflow-y-auto">
          {/* ---- Error banner ---- */}
          {error && (
            <div className="mx-6 mt-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <AlertTriangle size={14} className="text-rose-400 shrink-0" />
              <p className="text-xs text-rose-400">{error}</p>
              {stage === "error" && (
                <button
                  type="button"
                  onClick={() => { setStage("idle"); setError(""); }}
                  className="ml-auto text-[10px] text-rose-300 hover:text-rose-100 underline"
                >
                  Reintentar
                </button>
              )}
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* ================================================
                VIEW 1: UPLOAD
               ================================================ */}
            {currentView === "upload" && (
              <motion.div
                key="upload"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
                className="p-6 space-y-5"
              >
                {/* Upload zone */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => stage === "idle" && fileInputRef.current?.click()}
                  className={`relative flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed p-12 cursor-pointer transition-all ${
                    dragOver
                      ? "border-blue-500 bg-blue-500/5"
                      : file
                      ? "border-emerald-500/50 bg-emerald-500/5"
                      : "border-slate-700 hover:border-slate-500 bg-slate-950/40"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPT}
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {stage === "idle" && !file && (
                    <>
                      <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-800 border border-slate-700">
                        <Upload size={28} className="text-slate-400" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-semibold text-slate-200">
                          Arrastra tu documento aqui
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          o haz clic para seleccionar un archivo
                        </p>
                        <p className="text-[10px] text-slate-600 mt-2">
                          PDF, JPG, PNG
                        </p>
                      </div>
                    </>
                  )}

                  {file && stage === "idle" && (
                    <>
                      <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                        <FileText size={28} className="text-emerald-400" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-semibold text-emerald-300">
                          {file.name}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-1">
                          {(file.size / 1024).toFixed(1)} KB
                        </p>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFile(null);
                          }}
                          className="mt-2 text-[10px] text-slate-500 hover:text-slate-300 underline"
                        >
                          Cambiar archivo
                        </button>
                      </div>
                    </>
                  )}

                  {/* Loading stages */}
                  {stage !== "idle" && stage !== "done" && stage !== "error" && (
                    <div className="space-y-4 w-full max-w-xs">
                      {STAGE_ORDER.slice(0, -1).map((s, idx) => {
                        const currentIdx = STAGE_ORDER.indexOf(stage);
                        const isActive = s === stage;
                        const isDone = STAGE_ORDER.indexOf(s) < currentIdx;
                        return (
                          <div key={s} className="flex items-center gap-3">
                            {isDone ? (
                              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                            ) : isActive ? (
                              <Loader2 size={16} className="animate-spin text-blue-400 shrink-0" />
                            ) : (
                              <div className="w-4 h-4 rounded-full border border-slate-700 shrink-0" />
                            )}
                            <span
                              className={`text-xs font-medium ${
                                isActive
                                  ? "text-blue-300"
                                  : isDone
                                  ? "text-emerald-400"
                                  : "text-slate-600"
                              }`}
                            >
                              {STAGE_LABELS[s]}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Upload button */}
                {file && stage === "idle" && (
                  <button
                    type="button"
                    onClick={handleIngest}
                    className="flex items-center justify-center gap-2 w-full px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors"
                  >
                    <Sparkles size={16} />
                    Subir y Analizar con IA
                  </button>
                )}
              </motion.div>
            )}

            {/* ================================================
                VIEW 2: VALIDATE AI RESULTS
               ================================================ */}
            {currentView === "validate" && extraction && (
              <motion.div
                key="validate"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ duration: 0.25 }}
                className="p-6 space-y-6"
              >
                {/* Confidence + alerts row */}
                <div className="flex flex-wrap items-center gap-3">
                  {confidenceBadge(extraction.confianza_general)}
                  <span className="text-[10px] text-slate-500">
                    {ingestionResult?.texto_completo_chars?.toLocaleString()} caracteres extraidos
                  </span>
                  {alertas.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-rose-500/15 text-rose-400 border-rose-500/30">
                      <AlertTriangle size={10} />
                      {alertas.length} alerta{alertas.length > 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                {/* Alerts detail */}
                {alertas.length > 0 && (
                  <div className="space-y-1.5">
                    {alertas.map((a, i) => (
                      <div
                        key={i}
                        className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-xs ${
                          a.nivel === "critico"
                            ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
                            : a.nivel === "alto"
                            ? "bg-orange-500/10 border-orange-500/30 text-orange-400"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-400"
                        }`}
                      >
                        <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                        <span>{a.mensaje}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Two-column layout */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* ---- LEFT: Extracted text ---- */}
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setShowTextoExtraido(!showTextoExtraido)}
                      className="flex items-center justify-between w-full text-left"
                    >
                      <div className="flex items-center gap-2">
                        <Eye size={14} className="text-slate-400" />
                        <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                          Texto Extraido del Documento
                        </span>
                      </div>
                      {showTextoExtraido ? (
                        <ChevronUp size={14} className="text-slate-500" />
                      ) : (
                        <ChevronDown size={14} className="text-slate-500" />
                      )}
                    </button>
                    {showTextoExtraido && (
                      <div className="max-h-[400px] overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                        <pre className="text-[11px] text-slate-400 whitespace-pre-wrap font-mono leading-relaxed">
                          {ingestionResult?.texto_extraido || "Sin texto extraido"}
                        </pre>
                      </div>
                    )}

                    {/* Resumen clinico */}
                    <div>
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                        <Sparkles size={12} className="text-blue-400" />
                        Resumen Clinico
                        <span className="text-[9px] font-normal normal-case text-blue-400/70 bg-blue-500/10 px-1.5 py-0.5 rounded">
                          Extraido por IA
                        </span>
                      </label>
                      <textarea
                        className={`${inputCls} min-h-[80px] resize-y`}
                        value={resumenClinico}
                        onChange={(e) => setResumenClinico(e.target.value)}
                      />
                    </div>

                    {/* Hallazgos */}
                    {extraction.hallazgos.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowHallazgos(!showHallazgos)}
                          className="flex items-center gap-2 mb-2"
                        >
                          <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                            Hallazgos ({extraction.hallazgos.length})
                          </span>
                          {showHallazgos ? (
                            <ChevronUp size={12} className="text-slate-500" />
                          ) : (
                            <ChevronDown size={12} className="text-slate-500" />
                          )}
                        </button>
                        {showHallazgos && (
                          <ul className="space-y-1">
                            {extraction.hallazgos.map((h, i) => (
                              <li
                                key={i}
                                className="flex items-start gap-2 text-xs text-slate-300 bg-slate-950/40 rounded-lg px-3 py-2 border border-slate-800"
                              >
                                <Info size={12} className="text-blue-400 shrink-0 mt-0.5" />
                                {h}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* Diagnosticos sugeridos */}
                    {extraction.diagnosticos_sugeridos.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowDiagnosticos(!showDiagnosticos)}
                          className="flex items-center gap-2 mb-2"
                        >
                          <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                            Diagnosticos Sugeridos ({extraction.diagnosticos_sugeridos.length})
                          </span>
                          {showDiagnosticos ? (
                            <ChevronUp size={12} className="text-slate-500" />
                          ) : (
                            <ChevronDown size={12} className="text-slate-500" />
                          )}
                        </button>
                        {showDiagnosticos && (
                          <div className="space-y-1">
                            {extraction.diagnosticos_sugeridos.map((d, i) => (
                              <div
                                key={i}
                                className="flex items-center justify-between text-xs bg-slate-950/40 rounded-lg px-3 py-2 border border-slate-800"
                              >
                                <span className="text-slate-300">{d.nombre}</span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] text-slate-500">
                                    {d.cie10}
                                  </span>
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    d.probabilidad === "alta"
                                      ? "bg-rose-500/15 text-rose-400"
                                      : d.probabilidad === "media"
                                      ? "bg-amber-500/15 text-amber-400"
                                      : "bg-slate-500/15 text-slate-400"
                                  }`}>
                                    {d.probabilidad}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Recomendaciones */}
                    {extraction.recomendaciones.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowRecomendaciones(!showRecomendaciones)}
                          className="flex items-center gap-2 mb-2"
                        >
                          <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                            Recomendaciones ({extraction.recomendaciones.length})
                          </span>
                          {showRecomendaciones ? (
                            <ChevronUp size={12} className="text-slate-500" />
                          ) : (
                            <ChevronDown size={12} className="text-slate-500" />
                          )}
                        </button>
                        {showRecomendaciones && (
                          <ul className="space-y-1">
                            {extraction.recomendaciones.map((r, i) => (
                              <li
                                key={i}
                                className="flex items-start gap-2 text-xs text-slate-300 bg-slate-950/40 rounded-lg px-3 py-2 border border-slate-800"
                              >
                                <CheckCircle2 size={12} className="text-emerald-400 shrink-0 mt-0.5" />
                                {r}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  {/* ---- RIGHT: Editable form ---- */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 mb-1">
                      <Edit3 size={14} className="text-slate-400" />
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Datos del Examen
                      </span>
                      <span className="text-[9px] font-normal normal-case text-blue-400/70 bg-blue-500/10 px-1.5 py-0.5 rounded">
                        Extraido por IA &mdash; editable
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Categoria
                        </label>
                        <input
                          className={inputCls}
                          value={categoriaCodigo}
                          onChange={(e) => setCategoriaCodigo(e.target.value)}
                          placeholder="laboratorio"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Tipo de Examen
                        </label>
                        <input
                          className={inputCls}
                          value={tipoExamenCodigo}
                          onChange={(e) => setTipoExamenCodigo(e.target.value)}
                          placeholder="hemograma"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Nombre del Examen
                        </label>
                        <input
                          className={inputCls}
                          value={nombreExamen}
                          onChange={(e) => setNombreExamen(e.target.value)}
                          placeholder="Hemograma Completo"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Fecha de Realizacion
                        </label>
                        <input
                          type="date"
                          className={inputCls}
                          value={fechaRealizacion}
                          onChange={(e) => setFechaRealizacion(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Fecha de Resultado
                        </label>
                        <input
                          type="date"
                          className={inputCls}
                          value={fechaResultado}
                          onChange={(e) => setFechaResultado(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Profesional Solicitante
                        </label>
                        <input
                          className={inputCls}
                          value={profesional}
                          onChange={(e) => setProfesional(e.target.value)}
                          placeholder="Dr. Juan Perez"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">
                          Institucion
                        </label>
                        <input
                          className={inputCls}
                          value={institucion}
                          onChange={(e) => setInstitucion(e.target.value)}
                          placeholder="Laboratorio Clinico"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-500 mb-1">
                        Observaciones del Medico
                      </label>
                      <textarea
                        className={`${inputCls} min-h-[60px] resize-y`}
                        value={observaciones}
                        onChange={(e) => setObservaciones(e.target.value)}
                        placeholder="Observaciones adicionales..."
                      />
                    </div>
                  </div>
                </div>

                {/* ---- PARAMETERS TABLE ---- */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Parametros Extraidos ({activeParams.length})
                      </span>
                      <span className="text-[9px] font-normal normal-case text-blue-400/70 bg-blue-500/10 px-1.5 py-0.5 rounded">
                        Extraido por IA &mdash; editable
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={addEmptyParam}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-700 text-[10px] text-slate-400 hover:text-slate-200 hover:border-slate-500 transition-colors font-semibold"
                    >
                      <Plus size={12} />
                      Agregar parametro
                    </button>
                  </div>

                  {/* Table header */}
                  <div className="hidden md:grid grid-cols-[1fr_100px_70px_70px_70px_80px_60px_40px] gap-2 px-3 py-2 text-[9px] text-slate-500 uppercase tracking-wider font-bold border-b border-slate-800">
                    <span>Parametro</span>
                    <span>Valor</span>
                    <span>Unidad</span>
                    <span>Min</span>
                    <span>Max</span>
                    <span>Estado</span>
                    <span>Catalogo</span>
                    <span></span>
                  </div>

                  {/* Parameter rows */}
                  <div className="space-y-1.5">
                    {parametros.map((p) => {
                      if (p._removed) return null;
                      const estadoColors =
                        ESTADO_VALOR_COLORS[p.estado] ?? ESTADO_VALOR_COLORS.normal;
                      return (
                        <div
                          key={p._key}
                          className={`rounded-lg border p-2.5 transition-all ${estadoColors.border} ${
                            p._edited ? "bg-amber-500/[0.03]" : "bg-slate-950/40"
                          }`}
                        >
                          {/* Desktop: grid row */}
                          <div className="hidden md:grid grid-cols-[1fr_100px_70px_70px_70px_80px_60px_40px] gap-2 items-center">
                            {/* Parametro */}
                            <div className="flex items-center gap-2 min-w-0">
                              <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${estadoColors.dot}`} />
                              <input
                                className="bg-transparent text-xs font-semibold text-slate-200 border-none outline-none flex-1 min-w-0 placeholder-slate-600"
                                value={p.nombre}
                                onChange={(e) => updateParam(p._key, { nombre: e.target.value })}
                                placeholder="Nombre"
                              />
                              {p._edited && (
                                <Edit3 size={9} className="text-amber-400 shrink-0" aria-label="Editado por usuario" />
                              )}
                            </div>
                            {/* Valor */}
                            <input
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                              value={p.valor ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                const num = Number(val);
                                updateParam(p._key, {
                                  valor: val === "" ? null : isNaN(num) ? val : num,
                                  valor_texto: val,
                                });
                              }}
                              placeholder="0.0"
                            />
                            {/* Unidad */}
                            <input
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                              value={p.unidad}
                              onChange={(e) => updateParam(p._key, { unidad: e.target.value })}
                              placeholder="mg/dL"
                            />
                            {/* Min */}
                            <input
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                              value={p.rango_min ?? ""}
                              onChange={(e) => updateParam(p._key, { rango_min: e.target.value === "" ? null : Number(e.target.value) })}
                              placeholder="0"
                              type="number"
                              step="any"
                            />
                            {/* Max */}
                            <input
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                              value={p.rango_max ?? ""}
                              onChange={(e) => updateParam(p._key, { rango_max: e.target.value === "" ? null : Number(e.target.value) })}
                              placeholder="0"
                              type="number"
                              step="any"
                            />
                            {/* Estado */}
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded text-center ${estadoColors.bg} ${estadoColors.text}`}>
                              {p.estado.replace(/_/g, " ")}
                            </span>
                            {/* Catalogo match */}
                            <div className="flex items-center justify-center">
                              {p.catalogo_match ? (
                                <Check size={14} className="text-emerald-400" aria-label={`Catalogo: ${p.catalogo_nombre || p.catalogo_codigo}`} />
                              ) : (
                                <AlertTriangle size={12} className="text-amber-400" aria-label="Sin coincidencia en catalogo" />
                              )}
                            </div>
                            {/* Remove */}
                            <button
                              type="button"
                              onClick={() => removeParam(p._key)}
                              className="p-1 rounded text-slate-600 hover:text-rose-400 transition-colors"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>

                          {/* Mobile: stacked layout */}
                          <div className="md:hidden space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${estadoColors.dot}`} />
                                <input
                                  className="bg-transparent text-xs font-semibold text-slate-200 border-none outline-none flex-1 min-w-0 placeholder-slate-600"
                                  value={p.nombre}
                                  onChange={(e) => updateParam(p._key, { nombre: e.target.value })}
                                  placeholder="Nombre del parametro"
                                />
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {p.catalogo_match ? (
                                  <Check size={12} className="text-emerald-400" />
                                ) : (
                                  <AlertTriangle size={10} className="text-amber-400" />
                                )}
                                {p._edited && (
                                  <Edit3 size={9} className="text-amber-400" />
                                )}
                                <button
                                  type="button"
                                  onClick={() => removeParam(p._key)}
                                  className="p-1 rounded text-slate-600 hover:text-rose-400 transition-colors"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[9px] text-slate-500 mb-0.5">Valor</label>
                                <input
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                                  value={p.valor ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const num = Number(val);
                                    updateParam(p._key, {
                                      valor: val === "" ? null : isNaN(num) ? val : num,
                                      valor_texto: val,
                                    });
                                  }}
                                  placeholder="0.0"
                                />
                              </div>
                              <div>
                                <label className="block text-[9px] text-slate-500 mb-0.5">Unidad</label>
                                <input
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                                  value={p.unidad}
                                  onChange={(e) => updateParam(p._key, { unidad: e.target.value })}
                                  placeholder="mg/dL"
                                />
                              </div>
                              <div>
                                <label className="block text-[9px] text-slate-500 mb-0.5">Min</label>
                                <input
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                                  value={p.rango_min ?? ""}
                                  onChange={(e) => updateParam(p._key, { rango_min: e.target.value === "" ? null : Number(e.target.value) })}
                                  type="number"
                                  step="any"
                                />
                              </div>
                              <div>
                                <label className="block text-[9px] text-slate-500 mb-0.5">Max</label>
                                <input
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                                  value={p.rango_max ?? ""}
                                  onChange={(e) => updateParam(p._key, { rango_max: e.target.value === "" ? null : Number(e.target.value) })}
                                  type="number"
                                  step="any"
                                />
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${estadoColors.bg} ${estadoColors.text}`}>
                                {p.estado.replace(/_/g, " ")}
                              </span>
                              {confidenceBadge(p.confianza)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Removed params (can be restored) */}
                  {removedParams.length > 0 && (
                    <div className="pt-2 border-t border-slate-800">
                      <p className="text-[10px] text-slate-600 mb-1">
                        Parametros eliminados ({removedParams.length}) — clic para restaurar
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {removedParams.map((p) => (
                          <button
                            key={p._key}
                            type="button"
                            onClick={() => restoreParam(p._key)}
                            className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-500 hover:text-slate-300 hover:bg-slate-700 transition-colors line-through"
                          >
                            {p.nombre}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeParams.length === 0 && (
                    <p className="text-xs text-slate-500 text-center py-4">
                      No se detectaron parametros. Agregue parametros manualmente.
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ============ FOOTER ============ */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X size={14} />
            Cancelar
          </button>

          {currentView === "validate" && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={saving || !nombreExamen}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              Confirmar y Guardar
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
