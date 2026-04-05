"use client";

import { useState } from "react";
import {
  FileText,
  FileImage,
  FileSpreadsheet,
  File,
  Trash2,
  Pencil,
  RefreshCw,
  Hash,
  Calendar,
  Layers,
  Type,
  ChevronDown,
  ChevronUp,
  Check,
  X,
  Globe,
  Loader2,
} from "lucide-react";
import type { RAGDocument } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS, RAG_AGENTES } from "@/lib/salud/rag-types";
import { updateDocument, reprocessDocument, getDocumentFileUrl } from "@/lib/salud/rag-api";

interface DocumentCardProps {
  document: RAGDocument;
  onDelete: (id: string) => void;
  onSelect: (doc: RAGDocument) => void;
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
    });
  } catch {
    return dateStr;
  }
}

function getFileIcon(mimeType: string) {
  if (mimeType?.includes("pdf")) return FileText;
  if (mimeType?.includes("image")) return FileImage;
  if (mimeType?.includes("csv") || mimeType?.includes("spreadsheet")) return FileSpreadsheet;
  return File;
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

export default function DocumentCard({ document: doc, onDelete, onSelect, onUpdated }: DocumentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [saving, setSaving] = useState(false);

  // Edit state
  const [editTitulo, setEditTitulo] = useState(doc.titulo);
  const [editDescripcion, setEditDescripcion] = useState(doc.descripcion);
  const [editCategoria, setEditCategoria] = useState(doc.categoria);
  const [editTags, setEditTags] = useState(doc.tags?.join(", ") || "");

  const FileIcon = getFileIcon(doc.mime_type);
  const catInfo = RAG_CATEGORIAS.find((c) => c.codigo === doc.categoria);
  const estado = getEstadoBadge(doc.estado);

  const handleStartEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing(true);
    setEditTitulo(doc.titulo);
    setEditDescripcion(doc.descripcion);
    setEditCategoria(doc.categoria);
    setEditTags(doc.tags?.join(", ") || "");
  };

  const handleCancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing(false);
  };

  const handleSaveEdit = async (e: React.MouseEvent) => {
    e.stopPropagation();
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

  const handleReprocess = async (e: React.MouseEvent) => {
    e.stopPropagation();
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

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete(doc.id);
  };

  return (
    <div
      className="rounded-xl border border-slate-800 bg-slate-900/50 hover:border-slate-700 transition-colors group cursor-pointer"
      onClick={() => !editing && onSelect(doc)}
    >
      <div className="p-4 space-y-3">
        {/* Top row: icon + title + estado */}
        <div className="flex items-start gap-3">
          <div
            className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center"
            style={{ backgroundColor: (catInfo?.color ?? "#6B7280") + "20" }}
          >
            <FileIcon size={20} style={{ color: catInfo?.color ?? "#6B7280" }} />
          </div>
          <div className="flex-1 min-w-0">
            {editing ? (
              <input
                type="text"
                value={editTitulo}
                onChange={(e) => setEditTitulo(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
              />
            ) : (
              <h3 className="text-sm font-semibold text-slate-100 truncate">{doc.titulo}</h3>
            )}
            {editing ? (
              <textarea
                value={editDescripcion}
                onChange={(e) => setEditDescripcion(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                rows={2}
                className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors resize-none"
                placeholder="Descripcion..."
              />
            ) : (
              doc.descripcion && (
                <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{doc.descripcion}</p>
              )
            )}
          </div>
          <span
            className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${estado.color}`}
          >
            {estado.label}
          </span>
        </div>

        {/* Category badge + edit category */}
        {editing ? (
          <div onClick={(e) => e.stopPropagation()}>
            <select
              value={editCategoria}
              onChange={(e) => setEditCategoria(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none"
            >
              {RAG_CATEGORIAS.map((cat) => (
                <option key={cat.codigo} value={cat.codigo}>
                  {cat.nombre}
                </option>
              ))}
            </select>
          </div>
        ) : (
          catInfo && (
            <div className="flex items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border"
                style={{
                  color: catInfo.color,
                  borderColor: catInfo.color + "40",
                  backgroundColor: catInfo.color + "15",
                }}
              >
                {catInfo.nombre}
              </span>
            </div>
          )
        )}

        {/* Agent badges */}
        {doc.agentes && doc.agentes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {doc.agentes.map((codigo) => {
              const agInfo = RAG_AGENTES.find((a) => a.codigo === codigo);
              if (!agInfo) return null;
              return (
                <span
                  key={codigo}
                  className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full border"
                  style={{
                    color: agInfo.color,
                    borderColor: agInfo.color + "40",
                    backgroundColor: agInfo.color + "15",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: agInfo.color }}
                  />
                  {agInfo.nombre}
                </span>
              );
            })}
          </div>
        )}

        {/* File info row */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <File size={12} />
            {doc.nombre_archivo}
          </span>
          <span>{formatFileSize(doc.tamano_bytes)}</span>
          <span className="flex items-center gap-1">
            <Calendar size={12} />
            {formatDate(doc.creado_en)}
          </span>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1">
            <Layers size={12} className="text-blue-400" />
            {doc.total_chunks} chunks
          </span>
          <span className="flex items-center gap-1">
            <Type size={12} className="text-cyan-400" />
            {doc.total_caracteres.toLocaleString()} chars
          </span>
          {doc.fuente_externa_id && (
            <span className="flex items-center gap-1">
              <Globe size={12} className="text-purple-400" />
              Externa
            </span>
          )}
        </div>

        {/* Last sync */}
        {doc.ultima_sincronizacion && (
          <p className="text-[10px] text-slate-600">
            Ultima sync: {formatDate(doc.ultima_sincronizacion)}
          </p>
        )}

        {/* Tags */}
        {editing ? (
          <div onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              value={editTags}
              onChange={(e) => setEditTags(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-blue-500 transition-colors"
              placeholder="tag1, tag2, tag3"
            />
          </div>
        ) : (
          doc.tags && doc.tags.length > 0 && (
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
          )
        )}

        {/* Expand toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(!expanded);
          }}
          className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
        >
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          {expanded ? "Menos" : "Ver resumen"}
        </button>

        {/* Expanded summary */}
        {expanded && (
          <div className="border-t border-slate-800 pt-3 mt-1">
            <p className="text-xs text-slate-400 leading-relaxed">
              {doc.texto_preview || doc.descripcion || "No hay vista previa disponible para este documento."}
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          {editing ? (
            <>
              <button
                onClick={handleSaveEdit}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-400 hover:bg-emerald-500/10 border border-transparent hover:border-emerald-500/30 transition-all disabled:opacity-50"
              >
                {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                Guardar
              </button>
              <button
                onClick={handleCancelEdit}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-400 hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-all"
              >
                <X size={13} />
                Cancelar
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
              {doc.gridfs_file_id && (
                <button
                  onClick={(e) => { e.stopPropagation(); window.open(getDocumentFileUrl(doc.id), "_blank"); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-cyan-400 hover:bg-cyan-500/10 border border-transparent hover:border-cyan-500/30 transition-all"
                >
                  <FileText size={13} />
                  Ver Doc
                </button>
              )}
              <button
                onClick={handleStartEdit}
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
      </div>
    </div>
  );
}
