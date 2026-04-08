"use client";

/**
 * Mass exam upload modal.
 *
 * The user picks a patient and uploads many files at once. Each file is
 * enqueued in the background ingestion queue (one queue item per file)
 * so the user can close the modal immediately and keep working. When each
 * exam finishes processing, sonner fires a notification telling the user
 * the exam is ready to validate, and the queue panel keeps track so
 * nothing is lost.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  X,
  Upload,
  FileText,
  Image as ImageIcon,
  Trash2,
  Search,
  Loader2,
  Layers,
  Sparkles,
  Info,
} from "lucide-react";
import { useExamIngestionQueue } from "@/contexts/ExamIngestionQueueContext";

interface PacienteOption {
  id: string;
  nombre: string;
  documento: string;
}

interface ExamMassUploadModalProps {
  pacienteId?: string;
  pacienteNombre?: string;
  onClose: () => void;
}

const ACCEPT = ".pdf,.jpg,.jpeg,.png";
const ACCEPT_MIME = ["application/pdf", "image/jpeg", "image/png"];
const MAX_FILE_SIZE = 25 * 1024 * 1024;

function isPdf(f: File) {
  return f.type === "application/pdf";
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ExamMassUploadModal({
  pacienteId: initialPacienteId,
  pacienteNombre: initialPacienteNombre,
  onClose,
}: ExamMassUploadModalProps) {
  const { enqueueExam, setPanelOpen } = useExamIngestionQueue();

  // Patient selection
  const [selectedPacienteId, setSelectedPacienteId] = useState(initialPacienteId || "");
  const [selectedPacienteLabel, setSelectedPacienteLabel] = useState(
    initialPacienteNombre || "",
  );
  const [pacienteSearch, setPacienteSearch] = useState("");
  const [pacienteOptions, setPacienteOptions] = useState<PacienteOption[]>([]);
  const [loadingPacientes, setLoadingPacientes] = useState(false);
  const [showPacienteDropdown, setShowPacienteDropdown] = useState(false);

  // Files
  const [files, setFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // ----------------------------------------------------------------
  // Patient search
  // ----------------------------------------------------------------
  useEffect(() => {
    if (initialPacienteId) return;
    let cancelled = false;
    const search = async () => {
      setLoadingPacientes(true);
      try {
        const API =
          process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";
        const qs = pacienteSearch
          ? `?search=${encodeURIComponent(pacienteSearch)}&limit=10`
          : "?limit=20";
        const res = await fetch(`${API}/pacientes${qs}`);
        if (!res.ok) throw new Error("Error");
        const data = await res.json();
        const items = data.items || data || [];
        if (!cancelled) {
          setPacienteOptions(
            items.map((p: any) => ({
              id: p.id,
              nombre:
                p.nombre_completo ||
                `${p.primer_nombre || ""} ${p.primer_apellido || ""}`.trim() ||
                "Sin nombre",
              documento: `${p.tipo_documento || ""} ${p.numero_documento || ""}`.trim(),
            })),
          );
        }
      } catch {
        if (!cancelled) setPacienteOptions([]);
      } finally {
        if (!cancelled) setLoadingPacientes(false);
      }
    };
    const timer = setTimeout(search, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pacienteSearch, initialPacienteId]);

  // ----------------------------------------------------------------
  // File handling
  // ----------------------------------------------------------------
  const addFiles = useCallback((incoming: FileList | File[]) => {
    setError("");
    const arr = Array.from(incoming);
    const accepted: File[] = [];
    const rejected: string[] = [];

    for (const f of arr) {
      if (!ACCEPT_MIME.includes(f.type)) {
        rejected.push(`${f.name}: tipo no soportado`);
        continue;
      }
      if (f.size > MAX_FILE_SIZE) {
        rejected.push(`${f.name}: excede ${formatFileSize(MAX_FILE_SIZE)}`);
        continue;
      }
      accepted.push(f);
    }

    if (rejected.length) {
      setError(rejected.join(" / "));
    }
    setFiles((prev) => [...prev, ...accepted]);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragActive(false);
      if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
    },
    [addFiles],
  );

  const removeFile = useCallback((idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const clearAll = useCallback(() => setFiles([]), []);

  // ----------------------------------------------------------------
  // Submit
  // ----------------------------------------------------------------
  const canSubmit = selectedPacienteId && files.length > 0;

  const handleSubmit = useCallback(() => {
    if (!canSubmit) return;
    enqueueExam({
      pacienteId: selectedPacienteId,
      pacienteName: selectedPacienteLabel || "Paciente",
      files,
      mode: "mass",
    });
    setPanelOpen(true);
    onClose();
  }, [canSubmit, enqueueExam, selectedPacienteId, selectedPacienteLabel, files, onClose, setPanelOpen]);

  const totalSize = files.reduce((acc, f) => acc + f.size, 0);

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-purple-500/15 flex items-center justify-center">
              <Layers size={18} className="text-purple-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                Carga Masiva de Examenes
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Cada archivo se procesara como un examen independiente en segundo plano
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Info banner */}
          <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-500/10 border border-blue-500/20">
            <Info size={14} className="text-blue-400 shrink-0 mt-0.5" />
            <p className="text-[11px] text-blue-300 leading-relaxed">
              Los examenes se analizaran en segundo plano. Podras seguir trabajando
              y recibiras una notificacion cuando cada examen este listo para validar.
              La cola permanecera disponible en el panel inferior derecho.
            </p>
          </div>

          {/* Patient selection */}
          {!initialPacienteId ? (
            <div className="relative">
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Paciente <span className="text-rose-400">*</span>
              </label>
              {selectedPacienteId && selectedPacienteLabel ? (
                <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <div>
                    <p className="text-sm font-bold text-emerald-400">
                      {selectedPacienteLabel}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {pacienteOptions.find((p) => p.id === selectedPacienteId)?.documento}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPacienteId("");
                      setSelectedPacienteLabel("");
                      setPacienteSearch("");
                    }}
                    className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      type="text"
                      value={pacienteSearch}
                      onChange={(e) => {
                        setPacienteSearch(e.target.value);
                        setShowPacienteDropdown(true);
                      }}
                      onFocus={() => setShowPacienteDropdown(true)}
                      onBlur={() => setTimeout(() => setShowPacienteDropdown(false), 200)}
                      placeholder="Buscar paciente por nombre o documento..."
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500 transition-colors"
                    />
                    {loadingPacientes && (
                      <Loader2
                        size={14}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 animate-spin"
                      />
                    )}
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
                </>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-slate-800/40 border border-slate-700">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
                Paciente
              </p>
              <p className="text-sm text-slate-200 font-bold mt-0.5">
                {selectedPacienteLabel}
              </p>
            </div>
          )}

          {/* Drop zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            className={`flex flex-col items-center justify-center p-8 rounded-xl border-2 border-dashed cursor-pointer transition-all ${
              dragActive
                ? "border-purple-500 bg-purple-500/10"
                : "border-slate-700 bg-slate-950/60 hover:border-slate-600"
            } ${!selectedPacienteId ? "opacity-50 pointer-events-none" : ""}`}
          >
            <Upload
              size={32}
              className={`mb-3 ${dragActive ? "text-purple-400" : "text-slate-500"}`}
            />
            <p className="text-sm text-slate-300 font-semibold">
              Arrastra varios archivos aqui
            </p>
            <p className="text-xs text-slate-500 mt-1">
              o haz clic para seleccionar (PDF, JPG, PNG - max 25MB c/u)
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                if (inputRef.current) inputRef.current.value = "";
              }}
            />
          </div>

          {/* Error */}
          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-400">
              {error}
            </div>
          )}

          {/* File list */}
          {files.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    Archivos a procesar
                  </span>
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 text-[10px] font-bold">
                    {files.length}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    ({formatFileSize(totalSize)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={clearAll}
                  className="text-[10px] text-slate-500 hover:text-rose-400 transition-colors"
                >
                  Limpiar todo
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                {files.map((f, i) => {
                  const Icon = isPdf(f) ? FileText : ImageIcon;
                  return (
                    <div
                      key={`${f.name}-${i}`}
                      className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-800 bg-slate-950/60 group hover:border-slate-700 transition-colors"
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isPdf(f)
                            ? "bg-rose-500/15 text-rose-400"
                            : "bg-emerald-500/15 text-emerald-400"
                        }`}
                      >
                        <Icon size={14} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-200 truncate">
                          {f.name}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {formatFileSize(f.size)} - {isPdf(f) ? "PDF" : "Imagen"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(i)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-800 shrink-0">
          <p className="text-[10px] text-slate-500">
            {files.length > 0
              ? `${files.length} examen${files.length !== 1 ? "es" : ""} seran agregados a la cola`
              : "Selecciona archivos para iniciar"}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!canSubmit}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors"
            >
              <Sparkles size={14} />
              Encolar y analizar en segundo plano
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
