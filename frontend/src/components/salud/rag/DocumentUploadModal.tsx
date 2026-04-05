"use client";

import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Upload,
  FileText,
  FileImage,
  FileSpreadsheet,
  File,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Pencil,
  ArrowRight,
  Hash,
} from "lucide-react";
import type { RAGDocument, AnalyzeResult } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS, RAG_AGENTES } from "@/lib/salud/rag-types";
import { analyzeDocument, confirmDocument, uploadDocument } from "@/lib/salud/rag-api";

interface DocumentUploadModalProps {
  onClose: () => void;
  onUploaded: (doc?: RAGDocument) => void;
}

const ACCEPTED_EXTENSIONS = ".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp";

type Step = "upload" | "analyzing" | "review" | "confirming" | "success" | "error-analyze";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string) {
  if (mimeType.includes("pdf")) return FileText;
  if (mimeType.includes("image")) return FileImage;
  if (mimeType.includes("csv") || mimeType.includes("spreadsheet")) return FileSpreadsheet;
  return File;
}

export default function DocumentUploadModal({ onClose, onUploaded }: DocumentUploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [step, setStep] = useState<Step>("upload");
  const [error, setError] = useState("");
  const [analyzeProgress, setAnalyzeProgress] = useState(0);

  // AI suggestion state
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [categoria, setCategoria] = useState("general");
  const [tags, setTags] = useState("");
  const [selectedAgentes, setSelectedAgentes] = useState<Set<string>>(new Set(["todos"]));

  // Result
  const [result, setResult] = useState<RAGDocument | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const progressInterval = useRef<ReturnType<typeof setInterval> | null>(null);

  const handleFile = useCallback((f: File) => {
    setFile(f);
    setError("");
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const f = e.dataTransfer.files[0];
      if (f) handleFile(f);
    },
    [handleFile],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOver(false);
  }, []);

  const startAnalysis = async () => {
    if (!file) return;

    setStep("analyzing");
    setError("");
    setAnalyzeProgress(0);

    // Simulate progress bar while waiting for API
    progressInterval.current = setInterval(() => {
      setAnalyzeProgress((prev) => {
        if (prev >= 90) return prev;
        return prev + Math.random() * 15;
      });
    }, 400);

    try {
      const result = await analyzeDocument(file);
      setAnalysis(result);
      setTitulo(result.suggested_titulo);
      setDescripcion(result.suggested_descripcion);
      setCategoria(result.suggested_categoria);
      setTags(result.suggested_tags.join(", "));
      setAnalyzeProgress(100);

      if (progressInterval.current) clearInterval(progressInterval.current);

      // Small delay to show 100%
      setTimeout(() => setStep("review"), 300);
    } catch (err) {
      if (progressInterval.current) clearInterval(progressInterval.current);
      setError(err instanceof Error ? err.message : "Error al analizar el documento.");
      setStep("error-analyze");
    }
  };

  const handleConfirm = async () => {
    if (!analysis) return;

    setStep("confirming");
    setError("");

    try {
      const doc = await confirmDocument({
        file_id: analysis.file_id,
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        categoria,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
        agentes: Array.from(selectedAgentes),
      });
      setResult(doc);
      setStep("success");
      onUploaded(doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al confirmar el documento.");
      setStep("review");
    }
  };

  const handleFallbackUpload = async () => {
    if (!file) return;

    setStep("confirming");
    setError("");

    // Auto-fill title from filename
    const name = file.name.replace(/\.[^.]+$/, "").replace(/[_-]/g, " ");

    try {
      const doc = await uploadDocument(file, name);
      setResult(doc);
      setStep("success");
      onUploaded(doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir el documento.");
      setStep("upload");
    }
  };

  const FileIcon = file ? getFileIcon(file.type) : FileText;

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <motion.div
          className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto sm:max-h-[90vh] max-sm:max-h-full max-sm:h-full max-sm:rounded-none max-sm:border-0"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-slate-100">Subir Documento</h2>
              {/* Step indicator */}
              {step !== "success" && (
                <div className="flex items-center gap-1.5">
                  <div className={`w-2 h-2 rounded-full ${step === "upload" || step === "analyzing" || step === "error-analyze" ? "bg-blue-400" : "bg-slate-600"}`} />
                  <div className={`w-2 h-2 rounded-full ${step === "review" || step === "confirming" ? "bg-blue-400" : "bg-slate-600"}`} />
                </div>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-5 space-y-5">
            {/* ====== SUCCESS STATE ====== */}
            {step === "success" && result ? (
              <div className="text-center space-y-4 py-4">
                <CheckCircle2 size={48} className="mx-auto text-emerald-400" />
                <div>
                  <p className="text-lg font-semibold text-slate-100">Documento subido exitosamente</p>
                  <p className="text-sm text-slate-400 mt-1">{result.titulo}</p>
                </div>
                <div className="flex items-center justify-center gap-6 text-sm">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-blue-400">{result.total_chunks}</p>
                    <p className="text-slate-500 text-xs">Chunks creados</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-cyan-400">
                      {result.total_caracteres.toLocaleString()}
                    </p>
                    <p className="text-slate-500 text-xs">Caracteres extraidos</p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="mt-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors"
                >
                  Cerrar
                </button>
              </div>
            ) : step === "upload" || step === "error-analyze" ? (
              /* ====== STEP 1: FILE SELECT ====== */
              <>
                <div
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onClick={() => inputRef.current?.click()}
                  className={`relative cursor-pointer border-2 border-dashed rounded-xl p-8 text-center transition-all duration-200 ${
                    dragOver
                      ? "border-blue-400 bg-blue-500/10"
                      : file
                      ? "border-emerald-600 bg-emerald-500/5"
                      : "border-slate-700 hover:border-slate-500 bg-slate-950/50"
                  }`}
                >
                  <input
                    ref={inputRef}
                    type="file"
                    accept={ACCEPTED_EXTENSIONS}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFile(f);
                    }}
                  />
                  {file ? (
                    <div className="flex items-center gap-3 justify-center">
                      <FileIcon size={28} className="text-emerald-400 shrink-0" />
                      <div className="text-left min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">{file.name}</p>
                        <p className="text-xs text-slate-500">{formatFileSize(file.size)}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setFile(null);
                          setError("");
                        }}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 transition-colors"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <Upload
                        size={32}
                        className={`mx-auto mb-3 ${dragOver ? "text-blue-400" : "text-slate-600"}`}
                      />
                      <p className="text-sm text-slate-300 font-medium">
                        Arrastra un archivo aqui o haz clic para seleccionar
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        PDF, DOCX, TXT, MD, CSV, PNG, JPG
                      </p>
                    </>
                  )}
                </div>

                {/* Error from analysis attempt */}
                {step === "error-analyze" && error && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
                    <div className="flex items-center gap-2 text-amber-400 text-sm">
                      <AlertCircle size={16} />
                      <span>No se pudo analizar con IA: {error}</span>
                    </div>
                    <button
                      onClick={handleFallbackUpload}
                      className="text-xs text-blue-400 hover:text-blue-300 font-semibold"
                    >
                      Subir sin analisis de IA
                    </button>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={startAnalysis}
                    disabled={!file}
                    className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Sparkles size={16} />
                    Analizar con IA
                    <ArrowRight size={14} />
                  </button>
                </div>
              </>
            ) : step === "analyzing" ? (
              /* ====== ANALYZING STATE ====== */
              <div className="text-center space-y-5 py-8">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                  <Sparkles size={28} className="text-blue-400 animate-pulse" />
                </div>
                <div>
                  <p className="text-base font-semibold text-slate-100">Analizando documento con IA...</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Extrayendo contenido, detectando categoria y generando metadatos
                  </p>
                </div>
                {/* Progress bar */}
                <div className="max-w-xs mx-auto">
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-r from-blue-500 to-cyan-500 rounded-full"
                      initial={{ width: "0%" }}
                      animate={{ width: `${Math.min(analyzeProgress, 100)}%` }}
                      transition={{ duration: 0.3 }}
                    />
                  </div>
                  <p className="text-xs text-slate-600 mt-2">{Math.round(analyzeProgress)}%</p>
                </div>
                {file && (
                  <div className="flex items-center gap-2 justify-center text-xs text-slate-500">
                    <FileIcon size={14} />
                    <span>{file.name}</span>
                  </div>
                )}
              </div>
            ) : step === "review" || step === "confirming" ? (
              /* ====== STEP 2: REVIEW / EDIT ====== */
              <>
                {/* AI suggestion banner */}
                <div className="flex items-center gap-2 p-3 rounded-lg border border-blue-500/20 bg-blue-500/5">
                  <Sparkles size={16} className="text-blue-400 shrink-0" />
                  <p className="text-xs text-blue-300">
                    La IA ha sugerido estos metadatos. Puedes editarlos antes de confirmar.
                  </p>
                </div>

                {/* Text preview */}
                {analysis && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                    <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                      Vista previa del contenido ({analysis.total_chars.toLocaleString()} caracteres)
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-4">
                      {analysis.texto_preview}
                    </p>
                  </div>
                )}

                {/* Title */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-1.5">
                    <Pencil size={11} />
                    Titulo
                  </label>
                  <input
                    type="text"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block">
                    Descripcion
                  </label>
                  <textarea
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    rows={3}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors resize-none"
                  />
                </div>

                {/* Category */}
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block">
                    Categoria
                  </label>
                  <select
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
                  >
                    {RAG_CATEGORIAS.map((cat) => (
                      <option key={cat.codigo} value={cat.codigo}>
                        {cat.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tags */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-1.5">
                    <Hash size={11} />
                    Tags
                  </label>
                  <input
                    type="text"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="separados por coma"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                  {tags && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {tags.split(",").map((t) => t.trim()).filter(Boolean).map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700"
                        >
                          <Hash size={9} />
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Agent selector */}
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-2 block">
                    Agentes asignados
                  </label>
                  <p className="text-[10px] text-slate-500 mb-2">
                    Selecciona que agentes de IA pueden usar este documento
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {RAG_AGENTES.map((agente) => {
                      const isSelected = selectedAgentes.has(agente.codigo);
                      const isTodos = agente.codigo === "todos";
                      return (
                        <button
                          key={agente.codigo}
                          type="button"
                          onClick={() => {
                            setSelectedAgentes((prev) => {
                              const next = new Set(prev);
                              if (isTodos) {
                                // Toggle "todos" — if selecting todos, clear others
                                if (isSelected) {
                                  next.delete("todos");
                                } else {
                                  next.clear();
                                  next.add("todos");
                                }
                              } else {
                                // Toggle specific agent
                                next.delete("todos");
                                if (isSelected) {
                                  next.delete(agente.codigo);
                                } else {
                                  next.add(agente.codigo);
                                }
                                // If nothing selected, default back to todos
                                if (next.size === 0) {
                                  next.add("todos");
                                }
                              }
                              return next;
                            });
                          }}
                          className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border transition-all ${
                            isSelected
                              ? "border-opacity-60"
                              : "bg-slate-950 text-slate-400 border-slate-700 hover:border-slate-600 hover:text-slate-300"
                          }`}
                          style={
                            isSelected
                              ? {
                                  backgroundColor: agente.color + "20",
                                  borderColor: agente.color + "50",
                                  color: agente.color,
                                }
                              : undefined
                          }
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: agente.color }}
                          />
                          {agente.nombre}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Error */}
                {error && (
                  <div className="flex items-center gap-2 text-rose-400 text-sm">
                    <AlertCircle size={16} />
                    <span>{error}</span>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    onClick={() => {
                      setStep("upload");
                      setAnalysis(null);
                      setError("");
                    }}
                    disabled={step === "confirming"}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
                  >
                    Atras
                  </button>
                  <button
                    onClick={handleConfirm}
                    disabled={step === "confirming" || !titulo.trim()}
                    className="flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {step === "confirming" ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Confirmando...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={16} />
                        Confirmar y Subir
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
