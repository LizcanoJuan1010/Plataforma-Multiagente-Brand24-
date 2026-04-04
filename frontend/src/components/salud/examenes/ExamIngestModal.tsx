"use client";

import React, { useState, useRef, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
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
  Camera,
  Image as ImageIcon,
  Search,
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
  pacienteId?: string;
  onClose: () => void;
  onSaved: (exam: MedicalExam) => void;
}

interface PacienteOption {
  id: string;
  nombre: string;
  documento: string;
}

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

interface CollectedFile {
  id: string;
  file: File;
  type: "camera" | "upload";
  thumbnail: string;   // base64 data URL for preview, or empty for PDFs
  name: string;
  size: number;
}

type ModalStep = "collect" | "processing" | "validate";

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

const ACCEPT = ".pdf,.jpg,.jpeg,.png";
const ACCEPT_MIME = ["application/pdf", "image/jpeg", "image/png"];

function isPdf(file: File): boolean {
  return file.type === "application/pdf";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Create a thumbnail data-URL for an image File */
function createImageThumbnail(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

/** Convert a canvas data-URL to a File object */
function dataUrlToFile(dataUrl: string, filename: string): File {
  const arr = dataUrl.split(",");
  const mimeMatch = arr[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const bstr = atob(arr[1]);
  const u8 = new Uint8Array(bstr.length);
  for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
  return new File([u8], filename, { type: mime });
}

/** Merge multiple ExamIngestionResult into one */
function mergeIngestionResults(results: ExamIngestionResult[]): ExamIngestionResult {
  const successful = results.filter((r) => r.ok);
  if (successful.length === 0) {
    return results[0]; // return first (failed) result
  }

  const base = { ...successful[0] };
  const ext = { ...base.ai_extraction };

  // Deduplicate parametros by codigo_sugerido, keeping highest confidence
  const paramMap = new Map<string, AIExtractedParam>();
  for (const result of successful) {
    for (const p of result.ai_extraction.parametros) {
      const key = p.codigo_sugerido || p.nombre;
      const existing = paramMap.get(key);
      if (!existing || p.confianza > existing.confianza) {
        paramMap.set(key, p);
      }
    }
  }
  ext.parametros = Array.from(paramMap.values());

  // Merge hallazgos (deduplicate)
  const hallazgosSet = new Set<string>();
  for (const result of successful) {
    for (const h of result.ai_extraction.hallazgos) {
      hallazgosSet.add(h);
    }
  }
  ext.hallazgos = Array.from(hallazgosSet);

  // Use the longest/most detailed resumen_clinico
  for (const result of successful) {
    if (result.ai_extraction.resumen_clinico.length > ext.resumen_clinico.length) {
      ext.resumen_clinico = result.ai_extraction.resumen_clinico;
    }
  }

  // Merge alertas (deduplicate by mensaje)
  const alertasMsgs = new Set<string>();
  const alertas: { nivel: string; mensaje: string }[] = [];
  for (const result of successful) {
    for (const a of result.ai_extraction.alertas) {
      if (!alertasMsgs.has(a.mensaje)) {
        alertasMsgs.add(a.mensaje);
        alertas.push(a);
      }
    }
  }
  ext.alertas = alertas;

  // Merge diagnosticos_sugeridos (deduplicate by nombre)
  const diagNames = new Set<string>();
  const diags: { nombre: string; probabilidad: string; cie10: string }[] = [];
  for (const result of successful) {
    for (const d of result.ai_extraction.diagnosticos_sugeridos) {
      if (!diagNames.has(d.nombre)) {
        diagNames.add(d.nombre);
        diags.push(d);
      }
    }
  }
  ext.diagnosticos_sugeridos = diags;

  // Merge recomendaciones (deduplicate)
  const recsSet = new Set<string>();
  for (const result of successful) {
    for (const r of result.ai_extraction.recomendaciones) {
      recsSet.add(r);
    }
  }
  ext.recomendaciones = Array.from(recsSet);

  // Take the best confidence
  ext.confianza_general = Math.max(...successful.map((r) => r.ai_extraction.confianza_general));

  // Use best metadata
  for (const result of successful) {
    const a = result.ai_extraction;
    if (!ext.fecha_detectada && a.fecha_detectada) ext.fecha_detectada = a.fecha_detectada;
    if (!ext.institucion_detectada && a.institucion_detectada) ext.institucion_detectada = a.institucion_detectada;
    if (!ext.profesional_detectado && a.profesional_detectado) ext.profesional_detectado = a.profesional_detectado;
    if (!ext.tipo_examen_match && a.tipo_examen_match) ext.tipo_examen_match = a.tipo_examen_match;
    if ((!ext.nombre_examen || ext.nombre_examen.length < a.nombre_examen.length) && a.nombre_examen) {
      ext.nombre_examen = a.nombre_examen;
    }
  }

  // Sum texto_completo_chars
  base.texto_completo_chars = successful.reduce((acc, r) => acc + r.texto_completo_chars, 0);
  base.texto_extraido = successful.map((r) => r.texto_extraido).join("\n\n---\n\n");
  base.ai_extraction = ext;

  // Collect ALL archivo_ids and extraccion_ids for linking
  (base as any).archivo_ids = successful.map((r) => r.archivo_id).filter(Boolean);
  (base as any).extraccion_ids = successful.map((r) => r.extraccion_id).filter(Boolean);

  return base;
}

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

export default function ExamIngestModal({
  pacienteId: initialPacienteId,
  onClose,
  onSaved,
}: ExamIngestModalProps) {
  // -- Patient selection --
  const [selectedPacienteId, setSelectedPacienteId] = useState(initialPacienteId || "");
  const [pacienteSearch, setPacienteSearch] = useState("");
  const [pacienteOptions, setPacienteOptions] = useState<PacienteOption[]>([]);
  const [loadingPacientes, setLoadingPacientes] = useState(false);
  const [showPacienteDropdown, setShowPacienteDropdown] = useState(false);
  const [selectedPacienteLabel, setSelectedPacienteLabel] = useState("");
  const pacienteId = selectedPacienteId;

  // Load patient list for selector
  useEffect(() => {
    if (initialPacienteId) return; // Already have patient
    let cancelled = false;
    const searchPatients = async () => {
      setLoadingPacientes(true);
      try {
        const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";
        const qs = pacienteSearch ? `?search=${encodeURIComponent(pacienteSearch)}&limit=10` : "?limit=20";
        const res = await fetch(`${API}/pacientes${qs}`);
        if (!res.ok) throw new Error("Error");
        const data = await res.json();
        const items = data.items || data || [];
        if (!cancelled) {
          setPacienteOptions(items.map((p: any) => ({
            id: p.id,
            nombre: p.nombre_completo || `${p.primer_nombre || ""} ${p.primer_apellido || ""}`.trim() || "Sin nombre",
            documento: `${p.tipo_documento || ""} ${p.numero_documento || ""}`.trim(),
          })));
        }
      } catch {
        if (!cancelled) setPacienteOptions([]);
      } finally {
        if (!cancelled) setLoadingPacientes(false);
      }
    };
    const timer = setTimeout(searchPatients, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [pacienteSearch, initialPacienteId]);

  // -- Step control --
  const [step, setStep] = useState<ModalStep>("collect");

  // -- Step 1: Collected files --
  const [collectedFiles, setCollectedFiles] = useState<CollectedFile[]>([]);

  // -- Camera state --
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState("");
  const [captureCount, setCaptureCount] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // -- File upload ref --
  const fileInputRef = useRef<HTMLInputElement>(null);

  // -- Step 2: Processing state --
  const [processingIndex, setProcessingIndex] = useState(0);
  const [processingTotal, setProcessingTotal] = useState(0);
  const [processingError, setProcessingError] = useState("");

  // -- AI results (merged) --
  const [ingestionResult, setIngestionResult] = useState<ExamIngestionResult | null>(null);

  // -- Step 3 (validate): editable form --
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

  // -- UI toggles --
  const [showTextoExtraido, setShowTextoExtraido] = useState(false);
  const [showHallazgos, setShowHallazgos] = useState(true);
  const [showDiagnosticos, setShowDiagnosticos] = useState(false);
  const [showRecomendaciones, setShowRecomendaciones] = useState(false);

  // -- Saving state --
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // ================================================================
  // CAMERA LOGIC
  // ================================================================

  const stopCamera = useCallback(() => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      setCameraStream(null);
    }
  }, [cameraStream]);

  const [flashEffect, setFlashEffect] = useState(false);
  const [lastCaptureThumbnail, setLastCaptureThumbnail] = useState<string | null>(null);

  const openCamera = useCallback(async () => {
    setCameraOpen(true);
    setCameraError("");
    setCaptureCount(0);
    setLastCaptureThumbnail(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 2560 },
          height: { ideal: 1920 },
        },
        audio: false,
      });
      setCameraStream(stream);
    } catch {
      setCameraError("No se pudo acceder a la camara. Verifica los permisos del navegador.");
    }
  }, []);

  // Bind stream to video element
  useEffect(() => {
    if (videoRef.current && cameraStream) {
      videoRef.current.srcObject = cameraStream;
    }
  }, [cameraStream]);

  // Tap-to-focus helper
  const handleTapToFocus = useCallback(async (e: React.PointerEvent) => {
    if (!cameraStream) return;
    const track = cameraStream.getVideoTracks()[0];
    if (!track) return;
    const capabilities = track.getCapabilities?.() as any;
    if (!capabilities?.focusMode?.includes?.("manual")) return;
    try {
      const rect = (e.target as HTMLElement).getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      await (track as any).applyConstraints({
        advanced: [{ focusMode: "manual", focusDistance: 0.3, pointsOfInterest: [{ x, y }] } as any],
      });
      // Flash focus indicator
      setTimeout(() => {
        (track as any).applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
      }, 2000);
    } catch {
      // Not all browsers support tap-to-focus
    }
  }, [cameraStream]);

  /** Enhance scanned image: increase contrast + sharpen for better OCR */
  const enhanceScanImage = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // 1. Auto-levels: stretch contrast
    let minR = 255, minG = 255, minB = 255;
    let maxR = 0, maxG = 0, maxB = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < minR) minR = data[i];
      if (data[i] > maxR) maxR = data[i];
      if (data[i+1] < minG) minG = data[i+1];
      if (data[i+1] > maxG) maxG = data[i+1];
      if (data[i+2] < minB) minB = data[i+2];
      if (data[i+2] > maxB) maxB = data[i+2];
    }
    const rangeR = maxR - minR || 1;
    const rangeG = maxG - minG || 1;
    const rangeB = maxB - minB || 1;

    for (let i = 0; i < data.length; i += 4) {
      // Stretch contrast
      data[i]   = Math.min(255, Math.max(0, ((data[i]   - minR) / rangeR) * 255));
      data[i+1] = Math.min(255, Math.max(0, ((data[i+1] - minG) / rangeG) * 255));
      data[i+2] = Math.min(255, Math.max(0, ((data[i+2] - minB) / rangeB) * 255));

      // Slight brightness boost for whites (document background)
      const avg = (data[i] + data[i+1] + data[i+2]) / 3;
      if (avg > 180) {
        const boost = Math.min(255 - avg, 20);
        data[i]   = Math.min(255, data[i]   + boost);
        data[i+1] = Math.min(255, data[i+1] + boost);
        data[i+2] = Math.min(255, data[i+2] + boost);
      }
    }

    ctx.putImageData(imageData, 0, 0);
  }, []);

  const captureSnapshot = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Draw frame
    ctx.drawImage(video, 0, 0);

    // Enhance for scanning
    enhanceScanImage(ctx, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);

    const pageNum = collectedFiles.filter((f) => f.type === "camera").length + 1;
    const fileName = `Pagina ${pageNum}.jpg`;
    const file = dataUrlToFile(dataUrl, fileName);

    const newItem: CollectedFile = {
      id: generateId(),
      file,
      type: "camera",
      thumbnail: dataUrl,
      name: `Pagina ${pageNum}`,
      size: file.size,
    };

    setCollectedFiles((prev) => [...prev, newItem]);
    setCaptureCount((c) => c + 1);
    setLastCaptureThumbnail(dataUrl);

    // Flash effect
    setFlashEffect(true);
    setTimeout(() => setFlashEffect(false), 200);

    // Clear thumbnail preview after a moment
    setTimeout(() => setLastCaptureThumbnail(null), 2000);
  }, [collectedFiles, enhanceScanImage]);

  const closeCamera = useCallback(() => {
    stopCamera();
    setCameraOpen(false);
    setCameraError("");
  }, [stopCamera]);

  // Cleanup camera on unmount
  useEffect(() => {
    return () => {
      if (cameraStream) {
        cameraStream.getTracks().forEach((t) => t.stop());
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ================================================================
  // FILE UPLOAD LOGIC
  // ================================================================

  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    const newItems: CollectedFile[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!ACCEPT_MIME.includes(file.type)) continue;

      let thumbnail = "";
      if (!isPdf(file)) {
        thumbnail = await createImageThumbnail(file);
      }

      newItems.push({
        id: generateId(),
        file,
        type: "upload",
        thumbnail,
        name: file.name,
        size: file.size,
      });
    }

    setCollectedFiles((prev) => [...prev, ...newItems]);

    // Reset input so the same files can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const removeFile = useCallback((id: string) => {
    setCollectedFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  // ================================================================
  // AI PROCESSING (Step 2)
  // ================================================================

  const handleAnalyze = useCallback(async () => {
    if (collectedFiles.length === 0) return;

    setStep("processing");
    setProcessingError("");
    setProcessingIndex(0);
    setProcessingTotal(collectedFiles.length);

    const results: ExamIngestionResult[] = [];

    for (let i = 0; i < collectedFiles.length; i++) {
      setProcessingIndex(i + 1);
      try {
        const result = await ingestExamDocument(collectedFiles[i].file, pacienteId);
        results.push(result);
      } catch (err) {
        // Continue processing other files even if one fails
        results.push({
          ok: false,
          error: err instanceof Error ? err.message : "Error desconocido",
          archivo_id: "",
          extraccion_id: "",
          texto_extraido: "",
          texto_completo_chars: 0,
          ai_extraction: {
            tipo_examen_detectado: "",
            categoria_detectada: "",
            nombre_examen: "",
            fecha_detectada: null,
            institucion_detectada: null,
            profesional_detectado: null,
            parametros: [],
            resumen_clinico: "",
            hallazgos: [],
            diagnosticos_sugeridos: [],
            recomendaciones: [],
            alertas: [],
            confianza_general: 0,
          },
        });
      }
    }

    const successCount = results.filter((r) => r.ok).length;
    if (successCount === 0) {
      setProcessingError("No se pudo procesar ningun documento. Intente de nuevo.");
      setStep("collect");
      return;
    }

    // Merge all results
    const merged = mergeIngestionResults(results);
    setIngestionResult(merged);

    // Populate form from merged AI extraction
    const ext = merged.ai_extraction;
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

    if (successCount < results.length) {
      setError(`${results.length - successCount} de ${results.length} documentos no se pudieron procesar.`);
    }

    setStep("validate");
  }, [collectedFiles, pacienteId]);

  // ================================================================
  // PARAMETER EDITING (same as before)
  // ================================================================

  const updateParam = useCallback((key: string, updates: Partial<AIExtractedParam>) => {
    setParametros((prev) =>
      prev.map((p) => {
        if (p._key !== key) return p;
        const updated = { ...p, ...updates, _edited: true };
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

  // ================================================================
  // CONFIRM & SAVE
  // ================================================================

  const handleConfirm = useCallback(async () => {
    if (!ingestionResult) return;
    setSaving(true);
    setError("");

    const activeParams = parametros.filter((p) => !p._removed);

    const data: ConfirmIngestionData & { archivo_ids?: string[]; extraccion_ids?: string[] } = {
      paciente_id: pacienteId,
      archivo_id: ingestionResult.archivo_id,
      extraccion_id: ingestionResult.extraccion_id,
      archivo_ids: (ingestionResult as any).archivo_ids || [ingestionResult.archivo_id].filter(Boolean),
      extraccion_ids: (ingestionResult as any).extraccion_ids || [ingestionResult.extraccion_id].filter(Boolean),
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

  // ================================================================
  // DERIVED
  // ================================================================

  const extraction = ingestionResult?.ai_extraction;
  const activeParams = parametros.filter((p) => !p._removed);
  const removedParams = parametros.filter((p) => p._removed);
  const alertas = extraction?.alertas ?? [];

  const headerTitle =
    step === "collect"
      ? "Ingestar Examen"
      : step === "processing"
      ? "Procesando Documentos"
      : "Validar Extraccion";

  const headerSubtitle =
    step === "collect"
      ? "Escanee o suba documentos para que la IA extraiga los datos"
      : step === "processing"
      ? `Analizando documento ${processingIndex} de ${processingTotal}...`
      : "Revise y corrija los datos extraidos antes de guardar";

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
          step === "validate"
            ? "w-full max-w-6xl max-h-[95vh]"
            : "w-full max-w-2xl max-h-[90vh]"
        }`}
      >
        {/* ============ HEADER ============ */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-500/15">
              <Sparkles size={16} className="text-blue-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">{headerTitle}</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">{headerSubtitle}</p>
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
          {/* Error banner */}
          {(error || processingError) && (
            <div className="mx-6 mt-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <AlertTriangle size={14} className="text-rose-400 shrink-0" />
              <p className="text-xs text-rose-400">{error || processingError}</p>
              <button
                type="button"
                onClick={() => { setError(""); setProcessingError(""); }}
                className="ml-auto text-[10px] text-rose-300 hover:text-rose-100 underline"
              >
                Cerrar
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* ================================================
                STEP 1: COLLECT DOCUMENTS
               ================================================ */}
            {step === "collect" && (
              <motion.div
                key="collect"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
                className="p-6 space-y-5"
              >
                {/* Patient selector (if not pre-selected) */}
                {!initialPacienteId && (
                  <div className="relative">
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Paciente <span className="text-rose-400">*</span>
                    </label>
                    {selectedPacienteId && selectedPacienteLabel ? (
                      <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                        <div>
                          <p className="text-sm font-bold text-emerald-400">{selectedPacienteLabel}</p>
                          <p className="text-[10px] text-slate-500">{pacienteOptions.find(p => p.id === selectedPacienteId)?.documento}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setSelectedPacienteId(""); setSelectedPacienteLabel(""); setPacienteSearch(""); }}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="relative">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                          <input
                            type="text"
                            value={pacienteSearch}
                            onChange={(e) => { setPacienteSearch(e.target.value); setShowPacienteDropdown(true); }}
                            onFocus={() => setShowPacienteDropdown(true)}
                            onBlur={() => setTimeout(() => setShowPacienteDropdown(false), 200)}
                            placeholder="Buscar paciente por nombre o documento..."
                            className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                          />
                          {loadingPacientes && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 animate-spin" />}
                        </div>
                        {showPacienteDropdown && pacienteOptions.length > 0 && (
                          <div className="absolute z-30 left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-xl max-h-52 overflow-y-auto">
                            {pacienteOptions.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                className="w-full text-left px-3 py-2.5 hover:bg-slate-800 transition-colors border-b border-slate-800/50 last:border-0"
                                onClick={() => {
                                  setSelectedPacienteId(p.id);
                                  setSelectedPacienteLabel(p.nombre);
                                  setShowPacienteDropdown(false);
                                  setPacienteSearch("");
                                }}
                              >
                                <p className="text-sm font-semibold text-slate-200">{p.nombre}</p>
                                <p className="text-[10px] text-slate-500">{p.documento}</p>
                              </button>
                            ))}
                          </div>
                        )}
                        {showPacienteDropdown && pacienteOptions.length === 0 && !loadingPacientes && pacienteSearch && (
                          <div className="absolute z-30 left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-xl p-4 text-center">
                            <p className="text-xs text-slate-500">No se encontraron pacientes</p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Action buttons */}
                <div className={`flex flex-col sm:flex-row gap-3 ${!initialPacienteId && !selectedPacienteId ? "opacity-50 pointer-events-none" : ""}`}>
                  <button
                    type="button"
                    onClick={openCamera}
                    className="flex-1 flex items-center justify-center gap-3 px-5 py-4 rounded-xl border-2 border-dashed border-blue-500/40 bg-blue-500/5 hover:bg-blue-500/10 hover:border-blue-500/60 transition-all group"
                  >
                    <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-blue-500/15 group-hover:bg-blue-500/25 transition-colors">
                      <Camera size={20} className="text-blue-400" />
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-bold text-slate-200">Escanear Pagina</p>
                      <p className="text-[10px] text-slate-500">Tomar foto con la camara</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 flex items-center justify-center gap-3 px-5 py-4 rounded-xl border-2 border-dashed border-slate-600 bg-slate-950/40 hover:bg-slate-800/40 hover:border-slate-500 transition-all group"
                  >
                    <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-slate-700/40 group-hover:bg-slate-700/60 transition-colors">
                      <Upload size={20} className="text-slate-400" />
                    </div>
                    <div className="text-left">
                      <p className="text-sm font-bold text-slate-200">Subir Archivos</p>
                      <p className="text-[10px] text-slate-500">PDF, JPG, PNG (multiples)</p>
                    </div>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPT}
                    multiple
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </div>

                {/* Collected documents list */}
                {collectedFiles.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Documentos recopilados
                      </span>
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 text-[10px] font-bold">
                        {collectedFiles.length}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <AnimatePresence>
                        {collectedFiles.map((cf) => (
                          <motion.div
                            key={cf.id}
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.8 }}
                            transition={{ duration: 0.2 }}
                            className="relative group w-[100px] rounded-xl border border-slate-700 bg-slate-950/60 overflow-hidden hover:border-slate-500 transition-colors"
                          >
                            {/* Thumbnail area */}
                            <div className="w-full h-[80px] flex items-center justify-center bg-slate-900/80 overflow-hidden">
                              {cf.thumbnail ? (
                                <img
                                  src={cf.thumbnail}
                                  alt={cf.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <FileText size={28} className="text-rose-400/60" />
                              )}
                            </div>

                            {/* Remove button */}
                            <button
                              type="button"
                              onClick={() => removeFile(cf.id)}
                              className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-slate-400 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-all"
                            >
                              <X size={12} />
                            </button>

                            {/* Type badge */}
                            <div className="absolute top-1 left-1">
                              {cf.type === "camera" ? (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-blue-500/30 text-blue-300 text-[8px] font-bold">
                                  <Camera size={8} />
                                  CAM
                                </span>
                              ) : isPdf(cf.file) ? (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-500/30 text-rose-300 text-[8px] font-bold">
                                  PDF
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/30 text-emerald-300 text-[8px] font-bold">
                                  <ImageIcon size={8} />
                                  IMG
                                </span>
                              )}
                            </div>

                            {/* File info */}
                            <div className="px-2 py-1.5">
                              <p className="text-[10px] font-semibold text-slate-300 truncate" title={cf.name}>
                                {cf.name}
                              </p>
                              <p className="text-[9px] text-slate-600">
                                {formatFileSize(cf.size)}
                              </p>
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  </div>
                )}

                {/* Empty state */}
                {collectedFiles.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-10 text-center">
                    <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-800 border border-slate-700 mb-4">
                      <FileText size={28} className="text-slate-500" />
                    </div>
                    <p className="text-sm text-slate-400">
                      No hay documentos recopilados
                    </p>
                    <p className="text-[10px] text-slate-600 mt-1">
                      Escanea paginas o sube archivos para comenzar
                    </p>
                  </div>
                )}

                {/* Analyze button */}
                {collectedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    className="flex items-center justify-center gap-2 w-full px-5 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-sm font-bold transition-all shadow-lg shadow-blue-500/20"
                  >
                    <Sparkles size={16} />
                    Analizar con IA ({collectedFiles.length} documento{collectedFiles.length !== 1 ? "s" : ""})
                  </button>
                )}
              </motion.div>
            )}

            {/* ================================================
                STEP 2: PROCESSING
               ================================================ */}
            {step === "processing" && (
              <motion.div
                key="processing"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="p-6 flex flex-col items-center justify-center py-16 space-y-6"
              >
                {/* Circular progress indicator */}
                <div className="relative flex items-center justify-center">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="#1e293b" strokeWidth="6" />
                    <motion.circle
                      cx="50" cy="50" r="42" fill="none" stroke="url(#progressGrad)" strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={`${2 * Math.PI * 42}`}
                      initial={{ strokeDashoffset: 2 * Math.PI * 42 }}
                      animate={{ strokeDashoffset: processingTotal > 0 ? 2 * Math.PI * 42 * (1 - processingIndex / processingTotal) : 2 * Math.PI * 42 }}
                      transition={{ duration: 0.8, ease: "easeInOut" }}
                    />
                    <defs>
                      <linearGradient id="progressGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#3b82f6" />
                        <stop offset="100%" stopColor="#a855f7" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xl font-bold text-white">
                      {processingTotal > 0 ? Math.round((processingIndex / processingTotal) * 100) : 0}%
                    </span>
                  </div>
                </div>

                <div className="text-center space-y-1">
                  <p className="text-sm font-bold text-slate-200">
                    Analizando documento {processingIndex} de {processingTotal}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    Extrayendo texto, clasificando examen y detectando parametros...
                  </p>
                </div>

                {/* Per-file progress list */}
                <div className="w-full max-w-sm space-y-2">
                  {collectedFiles.map((cf, idx) => {
                    const isDone = idx < processingIndex;
                    const isActive = idx === processingIndex - 1 && processingIndex <= processingTotal;
                    return (
                      <div key={cf.id} className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${isActive ? "bg-blue-500/10 border border-blue-500/20" : isDone ? "bg-emerald-500/5" : "opacity-40"}`}>
                        {isDone && !isActive ? (
                          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                        ) : isActive ? (
                          <Loader2 size={16} className="animate-spin text-blue-400 shrink-0" />
                        ) : (
                          <div className="w-4 h-4 rounded-full border border-slate-700 shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <span className={`text-xs font-medium truncate block ${isActive ? "text-blue-300" : isDone ? "text-emerald-400" : "text-slate-600"}`}>
                            {cf.name}
                          </span>
                          {isActive && (
                            <span className="text-[9px] text-blue-400/70 animate-pulse">Procesando con IA...</span>
                          )}
                          {isDone && !isActive && (
                            <span className="text-[9px] text-emerald-400/70">Completado</span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-600 shrink-0">
                          {(cf.size / 1024).toFixed(0)} KB
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Linear progress bar */}
                <div className="w-full max-w-sm">
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full"
                      initial={{ width: "0%" }}
                      animate={{ width: `${processingTotal > 0 ? (processingIndex / processingTotal) * 100 : 0}%` }}
                      transition={{ duration: 0.8, ease: "easeInOut" }}
                    />
                  </div>
                  <p className="text-[9px] text-slate-600 text-center mt-1">
                    {processingIndex} / {processingTotal} documentos procesados
                  </p>
                </div>
              </motion.div>
            )}

            {/* ================================================
                STEP 3: VALIDATE AI RESULTS
               ================================================ */}
            {step === "validate" && extraction && (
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
                  <span className="text-[10px] text-slate-500">
                    {collectedFiles.length} documento{collectedFiles.length !== 1 ? "s" : ""} procesado{collectedFiles.length !== 1 ? "s" : ""}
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
            onClick={step === "validate" ? () => { setStep("collect"); setIngestionResult(null); } : onClose}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <X size={14} />
            {step === "validate" ? "Volver" : "Cancelar"}
          </button>

          {step === "validate" && (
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

      {/* ============ CAMERA OVERLAY — via Portal to escape any stacking context ============ */}
      {cameraOpen && typeof document !== "undefined" && createPortal(
        <div id="camera-scanner-overlay" style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh", zIndex: 2147483647, background: "#000" }}>
          {/* Flash effect */}
          {flashEffect && (
            <div style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh", zIndex: 2147483647, background: "rgba(255,255,255,0.6)", pointerEvents: "none" }} />
          )}

          {/* VIDEO — covers everything */}
          <div
            style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh", overflow: "hidden", background: "#000" }}
            onPointerDown={handleTapToFocus}
          >
            {cameraError ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", padding: 24 }}>
                <div style={{ textAlign: "center" }}>
                  <AlertTriangle size={32} style={{ color: "#f43f5e", margin: "0 auto 12px" }} />
                  <p style={{ color: "#f43f5e", fontSize: 14 }}>{cameraError}</p>
                  <button onClick={closeCamera} style={{ marginTop: 16, padding: "8px 16px", borderRadius: 8, border: "1px solid #334155", color: "#cbd5e1", fontSize: 14, background: "transparent" }}>
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", objectFit: "cover" }}
                />

                {/* Scan guide overlay */}
                <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                  {/* Dark edges */}
                  <div style={{ position: "absolute", inset: 0, background: "linear-gradient(to bottom, rgba(0,0,0,0.5) 6%, transparent 6%, transparent 88%, rgba(0,0,0,0.5) 88%), linear-gradient(to right, rgba(0,0,0,0.5) 4%, transparent 4%, transparent 96%, rgba(0,0,0,0.5) 96%)" }} />

                  {/* Corner markers */}
                  <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} viewBox="0 0 100 100" preserveAspectRatio="none">
                    <path d="M4,10 L4,6 L8,6" fill="none" stroke="#22d3ee" strokeWidth="0.5" strokeLinecap="round" />
                    <path d="M96,10 L96,6 L92,6" fill="none" stroke="#22d3ee" strokeWidth="0.5" strokeLinecap="round" />
                    <path d="M4,84 L4,88 L8,88" fill="none" stroke="#22d3ee" strokeWidth="0.5" strokeLinecap="round" />
                    <path d="M96,84 L96,88 L92,88" fill="none" stroke="#22d3ee" strokeWidth="0.5" strokeLinecap="round" />
                  </svg>

                  {/* Guide text top */}
                  <div style={{ position: "absolute", top: 8, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
                    <span style={{ padding: "4px 12px", borderRadius: 20, background: "rgba(0,0,0,0.7)", color: "#22d3ee", fontSize: 10, fontWeight: 700, letterSpacing: 1 }}>
                      ENCUADRA EL DOCUMENTO
                    </span>
                  </div>
                </div>

                {/* Last capture mini-preview */}
                {lastCaptureThumbnail && (
                  <div style={{ position: "absolute", bottom: 140, left: 12, zIndex: 10, width: 48, height: 64, borderRadius: 6, border: "2px solid #22d3ee", overflow: "hidden", boxShadow: "0 0 12px rgba(34,211,238,0.3)" }}>
                    <img src={lastCaptureThumbnail} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  </div>
                )}
              </>
            )}
          </div>

          {/* CONTROLS BAR — fixed to bottom, always visible above everything */}
          {!cameraError && (
            <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 2147483647, background: "rgba(0,0,0,0.97)", borderTop: "1px solid #1e293b", paddingBottom: "max(env(safe-area-inset-bottom, 0px), 8px)" }}>
              {/* Thumbnails strip */}
              {collectedFiles.filter(f => f.type === "camera").length > 0 && (
                <div style={{ display: "flex", gap: 6, padding: "8px 12px 4px", overflowX: "auto" }}>
                  {collectedFiles.filter(f => f.type === "camera").map((f, i) => (
                    <div key={f.id} style={{ position: "relative", flexShrink: 0, width: 36, height: 48, borderRadius: 4, border: "1px solid #334155", overflow: "hidden" }}>
                      <img src={f.thumbnail} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      <span style={{ position: "absolute", bottom: 0, left: 0, right: 0, background: "rgba(0,0,0,0.8)", fontSize: 8, textAlign: "center", color: "#fff", padding: "1px 0", fontWeight: 700 }}>{i+1}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* 3 buttons row: [Eliminar] [CAPTURAR] [N docs ✓] */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 16px 12px" }}>
                {/* LEFT: Eliminar / Cancelar */}
                <div style={{ width: 72, display: "flex", justifyContent: "flex-start" }}>
                  {captureCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCollectedFiles((prev) => {
                          const cams = prev.filter(f => f.type === "camera");
                          if (!cams.length) return prev;
                          return prev.filter(f => f.id !== cams[cams.length - 1].id);
                        });
                        setCaptureCount((c) => Math.max(0, c - 1));
                        setLastCaptureThumbnail(null);
                      }}
                      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, background: "none", border: "none", cursor: "pointer" }}
                    >
                      <div style={{ width: 44, height: 44, borderRadius: "50%", background: "rgba(244,63,94,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Trash2 size={20} color="#f43f5e" />
                      </div>
                      <span style={{ fontSize: 9, color: "#f43f5e", fontWeight: 600 }}>Eliminar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={closeCamera}
                      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, background: "none", border: "none", cursor: "pointer" }}
                    >
                      <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <X size={20} color="#94a3b8" />
                      </div>
                      <span style={{ fontSize: 9, color: "#94a3b8", fontWeight: 600 }}>Cancelar</span>
                    </button>
                  )}
                </div>

                {/* CENTER: Capture button */}
                <button
                  type="button"
                  onClick={captureSnapshot}
                  style={{ width: 68, height: 68, borderRadius: "50%", background: "#fff", border: "4px solid #475569", boxShadow: "0 0 20px rgba(255,255,255,0.2)", cursor: "pointer", position: "relative", display: "flex", alignItems: "center", justifyContent: "center", transition: "transform 0.1s" }}
                  onPointerDown={(e) => (e.currentTarget.style.transform = "scale(0.9)")}
                  onPointerUp={(e) => (e.currentTarget.style.transform = "scale(1)")}
                >
                  <Camera size={24} color="#475569" />
                </button>

                {/* RIGHT: Counter + Listo */}
                <div style={{ width: 72, display: "flex", justifyContent: "flex-end" }}>
                  {captureCount > 0 ? (
                    <button
                      type="button"
                      onClick={closeCamera}
                      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, background: "none", border: "none", cursor: "pointer" }}
                    >
                      <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#10b981", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 16px rgba(16,185,129,0.4)" }}>
                        <Check size={22} color="#fff" />
                      </div>
                      <span style={{ fontSize: 9, color: "#34d399", fontWeight: 700 }}>{captureCount} doc{captureCount !== 1 ? "s" : ""}</span>
                    </button>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, opacity: 0.4 }}>
                      <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#1e293b", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <Check size={20} color="#64748b" />
                      </div>
                      <span style={{ fontSize: 9, color: "#64748b", fontWeight: 600 }}>0 docs</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>,
        document.body
      )}

      {/* Hidden canvas for camera capture */}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
