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
} from "lucide-react";
import type { RAGDocument } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS } from "@/lib/salud/rag-types";
import { uploadDocument } from "@/lib/salud/rag-api";

interface DocumentUploadModalProps {
  onClose: () => void;
  onUploaded: (doc: RAGDocument) => void;
}

const ACCEPTED_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "text/markdown",
  "text/csv",
  "image/png",
  "image/jpeg",
  "image/webp",
];

const ACCEPTED_EXTENSIONS = ".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp";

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
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [categoria, setCategoria] = useState("general");
  const [tags, setTags] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RAGDocument | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback((f: File) => {
    setFile(f);
    setError("");
    if (!titulo) {
      // Auto-fill title from filename (without extension)
      const name = f.name.replace(/\.[^.]+$/, "").replace(/[_-]/g, " ");
      setTitulo(name);
    }
  }, [titulo]);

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

  const handleSubmit = async () => {
    if (!file) {
      setError("Selecciona un archivo.");
      return;
    }
    if (!titulo.trim()) {
      setError("El titulo es obligatorio.");
      return;
    }

    setUploading(true);
    setError("");
    try {
      const doc = await uploadDocument(
        file,
        titulo.trim(),
        descripcion.trim() || undefined,
        categoria,
        tags.trim() || undefined,
      );
      setResult(doc);
      onUploaded(doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir el documento.");
    } finally {
      setUploading(false);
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
          className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-slate-800">
            <h2 className="text-lg font-bold text-slate-100">Subir Documento</h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-5 space-y-5">
            {/* Success state */}
            {result ? (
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
            ) : (
              <>
                {/* Drop zone */}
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
                        <p className="text-sm font-medium text-slate-100 truncate">
                          {file.name}
                        </p>
                        <p className="text-xs text-slate-500">{formatFileSize(file.size)}</p>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setFile(null);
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

                {/* Title */}
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                    Titulo *
                  </label>
                  <input
                    type="text"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    placeholder="Titulo del documento"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                    Descripcion
                  </label>
                  <textarea
                    value={descripcion}
                    onChange={(e) => setDescripcion(e.target.value)}
                    placeholder="Breve descripcion del contenido (opcional)"
                    rows={3}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors resize-none"
                  />
                </div>

                {/* Category */}
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">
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
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                    Tags
                  </label>
                  <input
                    type="text"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="cardiologia, hipertension, guia (separados por coma)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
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
                    onClick={onClose}
                    disabled={uploading}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleSubmit}
                    disabled={uploading || !file}
                    className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {uploading ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Subiendo...
                      </>
                    ) : (
                      <>
                        <Upload size={16} />
                        Subir Documento
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
