"use client";

import {
  FileText,
  FileImage,
  FileSpreadsheet,
  File,
  Trash2,
  Eye,
  Hash,
  Calendar,
  Layers,
  Type,
} from "lucide-react";
import type { RAGDocument } from "@/lib/salud/rag-types";
import { RAG_CATEGORIAS } from "@/lib/salud/rag-types";

interface DocumentCardProps {
  document: RAGDocument;
  onDelete: (id: string) => void;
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
    case "error":
      return { label: "Error", color: "bg-rose-500/20 text-rose-400 border-rose-500/30" };
    default:
      return { label: estado, color: "bg-slate-500/20 text-slate-400 border-slate-500/30" };
  }
}

export default function DocumentCard({ document: doc, onDelete }: DocumentCardProps) {
  const FileIcon = getFileIcon(doc.mime_type);
  const catInfo = RAG_CATEGORIAS.find((c) => c.codigo === doc.categoria);
  const estado = getEstadoBadge(doc.estado);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3 hover:border-slate-700 transition-colors group">
      {/* Top row: icon + title + estado */}
      <div className="flex items-start gap-3">
        <div
          className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: (catInfo?.color ?? "#6B7280") + "20" }}
        >
          <FileIcon size={20} style={{ color: catInfo?.color ?? "#6B7280" }} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-slate-100 truncate">{doc.titulo}</h3>
          {doc.descripcion && (
            <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{doc.descripcion}</p>
          )}
        </div>
        <span
          className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${estado.color}`}
        >
          {estado.label}
        </span>
      </div>

      {/* Category badge */}
      {catInfo && (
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
      </div>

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

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={() => onDelete(doc.id)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-all"
        >
          <Trash2 size={13} />
          Eliminar
        </button>
      </div>
    </div>
  );
}
