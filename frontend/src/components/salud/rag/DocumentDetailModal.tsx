"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  FileText,
  Layers,
  Type,
  Calendar,
  File,
  Hash,
  Pencil,
  Trash2,
  RefreshCw,
  Check,
  Loader2,
  Globe,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
} from "lucide-react";
import type { RAGDocument, RAGChunk } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS } from "@/lib/salud/rag-types";
import { fetchDocumentChunks, updateDocument, reprocessDocument, getDocumentFileUrl } from "@/lib/salud/rag-api";

interface DocumentDetailModalProps {
  document: RAGDocument;
  onClose: () => void;
  onDelete: (id: string) => void;
  onUpdated: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("es-CO", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return dateStr;
  }
}

function getEstadoBadge(estado: string) {
  switch (estado) {
    case "procesado":
      return { label: "Procesado", color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" };
    case "pendiente_ocr":
      return { label: "Pendiente OCR", color: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30" };
    case "procesando":
      return { label: "Procesando", color: "bg-blue-500/20 text-blue-400 border-blue-500/30" };
    case "error":
      return { label: "Error", color: "bg-rose-500/20 text-rose-400 border-rose-500/30" };
    default:
      return { label: estado, color: "bg-slate-500/20 text-slate-400 border-slate-500/30" };
  }
}

export default function DocumentDetailModal({ document: doc, onClose, onDelete, onUpdated }: DocumentDetailModalProps) {
  const [chunks, setChunks] = useState<RAGChunk[]>([]);
  const [chunksLoading, setChunksLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [expandedChunks, setExpandedChunks] = useState<Set<number>>(new Set());

  // Edit fields
  const [editTitulo, setEditTitulo] = useState(doc.titulo);
  const [editDescripcion, setEditDescripcion] = useState(doc.descripcion);
  const [editCategoria, setEditCategoria] = useState(doc.categoria);
  const [editTags, setEditTags] = useState(doc.tags?.join(", ") || "");

  const catInfo = RAG_CATEGORIAS.find((c) => c.codigo === doc.categoria);
  const estado = getEstadoBadge(doc.estado);

  useEffect(() => {
    let mounted = true;
    setChunksLoading(true);
    fetchDocumentChunks(doc.id)
      .then((data) => {
        if (mounted) setChunks(data);
      })
      .catch(() => {
        if (mounted) setChunks([]);
      })
      .finally(() => {
        if (mounted) setChunksLoading(false);
      });
    return () => { mounted = false; };
  }, [doc.id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateDocument(doc.id, {
        titulo: editTitulo.trim(),
        descripcion: editDescripcion.trim(),
        categoria: editCategoria,
        tags: editTags.split(",").map((t) => t.trim()).filter(Boolean),
      });
      setEditing(false);
      onUpdated();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al actualizar");
    } finally {
      setSaving(false);
    }
  };

  const handleReprocess = async () => {
    setReprocessing(true);
    try {
      await reprocessDocument(doc.id);
      onUpdated();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al reprocesar");
    } finally {
      setReprocessing(false);
    }
  };

  const handleDelete = () => {
    onDelete(doc.id);
    onClose();
  };

  const toggleChunk = (idx: number) => {
    setExpandedChunks((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
  };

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
          className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto max-sm:max-h-full max-sm:h-full max-sm:rounded-none max-sm:border-0"
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-5 border-b border-slate-800 sticky top-0 bg-slate-900 z-10">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: (catInfo?.color ?? "#6B7280") + "20" }}
              >
                <FileText size={20} style={{ color: catInfo?.color ?? "#6B7280" }} />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-100 truncate">{doc.titulo}</h2>
                <p className="text-xs text-slate-500">{doc.nombre_archivo}</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-5 space-y-5">
            {/* Status & Category badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${estado.color}`}>
                {estado.label}
              </span>
              {catInfo && (
                <span
                  className="text-[11px] font-medium px-2 py-0.5 rounded-full border"
                  style={{ color: catInfo.color, borderColor: catInfo.color + "40", backgroundColor: catInfo.color + "15" }}
                >
                  {catInfo.nombre}
                </span>
              )}
              {doc.fuente_externa_id && (
                <span className="flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border border-purple-500/30 bg-purple-500/10 text-purple-400">
                  <Globe size={10} />
                  Fuente Externa
                </span>
              )}
            </div>

            {/* Metadata grid */}
            {!editing ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-center">
                  <Layers size={14} className="mx-auto text-blue-400 mb-1" />
                  <p className="text-lg font-bold text-slate-100">{doc.total_chunks}</p>
                  <p className="text-[10px] text-slate-500">Chunks</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-center">
                  <Type size={14} className="mx-auto text-cyan-400 mb-1" />
                  <p className="text-lg font-bold text-slate-100">{doc.total_caracteres.toLocaleString()}</p>
                  <p className="text-[10px] text-slate-500">Caracteres</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-center">
                  <File size={14} className="mx-auto text-slate-400 mb-1" />
                  <p className="text-sm font-bold text-slate-100">{formatFileSize(doc.tamano_bytes)}</p>
                  <p className="text-[10px] text-slate-500">Tamano</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-center">
                  <Calendar size={14} className="mx-auto text-amber-400 mb-1" />
                  <p className="text-xs font-bold text-slate-100">{formatDate(doc.creado_en)}</p>
                  <p className="text-[10px] text-slate-500">Creado</p>
                </div>
              </div>
            ) : null}

            {/* Description & edit form */}
            {editing ? (
              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Titulo</label>
                  <input
                    type="text"
                    value={editTitulo}
                    onChange={(e) => setEditTitulo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Descripcion</label>
                  <textarea
                    value={editDescripcion}
                    onChange={(e) => setEditDescripcion(e.target.value)}
                    rows={3}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors resize-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Categoria</label>
                  <select
                    value={editCategoria}
                    onChange={(e) => setEditCategoria(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
                  >
                    {RAG_CATEGORIAS.map((cat) => (
                      <option key={cat.codigo} value={cat.codigo}>{cat.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-1.5 block">Tags</label>
                  <input
                    type="text"
                    value={editTags}
                    onChange={(e) => setEditTags(e.target.value)}
                    placeholder="separados por coma"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors disabled:opacity-50"
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    Guardar
                  </button>
                  <button
                    onClick={() => setEditing(false)}
                    className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <>
                {doc.descripcion && (
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">Descripcion</p>
                    <p className="text-sm text-slate-300 leading-relaxed">{doc.descripcion}</p>
                  </div>
                )}

                {/* Tags */}
                {doc.tags && doc.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {doc.tags.map((tag) => (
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

                {/* Last sync for external sources */}
                {doc.ultima_sincronizacion && (
                  <p className="text-xs text-slate-500">
                    <Globe size={12} className="inline mr-1" />
                    Ultima sincronizacion: {formatDate(doc.ultima_sincronizacion)}
                  </p>
                )}
              </>
            )}

            {/* Text preview */}
            {doc.texto_preview && !editing && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Vista previa del texto
                </p>
                <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-wrap">
                  {doc.texto_preview.slice(0, 500)}
                  {doc.texto_preview.length > 500 && "..."}
                </p>
              </div>
            )}

            {/* Chunks list */}
            {!editing && (
              <div className="space-y-2">
                <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                  Chunks ({chunks.length})
                </p>
                {chunksLoading ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 size={20} className="animate-spin text-blue-400" />
                  </div>
                ) : chunks.length === 0 ? (
                  <p className="text-xs text-slate-600 py-4 text-center">
                    No hay chunks disponibles
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {chunks.map((chunk) => (
                      <div
                        key={chunk.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/50 overflow-hidden"
                      >
                        <button
                          onClick={() => toggleChunk(chunk.indice)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-800/50 transition-colors"
                        >
                          <span className="text-[10px] font-mono text-slate-600">#{chunk.indice}</span>
                          <span className="flex-1 text-xs text-slate-400 truncate">
                            {chunk.texto.slice(0, 80)}...
                          </span>
                          {expandedChunks.has(chunk.indice) ? (
                            <ChevronUp size={12} className="text-slate-500 shrink-0" />
                          ) : (
                            <ChevronDown size={12} className="text-slate-500 shrink-0" />
                          )}
                        </button>
                        {expandedChunks.has(chunk.indice) && (
                          <div className="px-3 pb-3 border-t border-slate-800">
                            <p className="text-xs text-slate-400 leading-relaxed mt-2 whitespace-pre-wrap">
                              {chunk.texto}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Action buttons */}
            {!editing && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                {doc.gridfs_file_id && (
                  <button
                    onClick={() => window.open(getDocumentFileUrl(doc.id), "_blank")}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-cyan-400 hover:bg-cyan-500/10 border border-cyan-500/30 hover:border-cyan-500/50 transition-all"
                  >
                    <Eye size={13} />
                    Ver Documento
                    <ExternalLink size={10} />
                  </button>
                )}
                <button
                  onClick={() => {
                    setEditing(true);
                    setEditTitulo(doc.titulo);
                    setEditDescripcion(doc.descripcion);
                    setEditCategoria(doc.categoria);
                    setEditTags(doc.tags?.join(", ") || "");
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-400 hover:bg-blue-500/10 border border-transparent hover:border-blue-500/30 transition-all"
                >
                  <Pencil size={13} />
                  Editar
                </button>
                <button
                  onClick={handleReprocess}
                  disabled={reprocessing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-400 hover:bg-amber-500/10 border border-transparent hover:border-amber-500/30 transition-all disabled:opacity-50"
                >
                  {reprocessing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  Reprocesar
                </button>
                <button
                  onClick={handleDelete}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-all"
                >
                  <Trash2 size={13} />
                  Eliminar
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
