"use client";

import { useRef, useState, useCallback } from "react";
import { Paperclip, X, FileText, Image, FileSpreadsheet, File } from "lucide-react";
import type { UploadedFile } from "@/hooks/useFileUpload";
import { formatFileSize } from "@/hooks/useFileUpload";
import type { FileAttachment as FileAttachmentType } from "@/types/paloma-os";

// ─── File type icon helper ───

function FileTypeIcon({ contentType, className }: { contentType: string; className?: string }) {
  if (contentType.startsWith("image/")) {
    return <Image className={className || "w-4 h-4 text-emerald-400"} />;
  }
  if (contentType === "application/pdf") {
    return <FileText className={className || "w-4 h-4 text-red-400"} />;
  }
  if (contentType.includes("word") || contentType.includes("docx")) {
    return <FileText className={className || "w-4 h-4 text-blue-400"} />;
  }
  if (contentType === "text/csv") {
    return <FileSpreadsheet className={className || "w-4 h-4 text-green-400"} />;
  }
  return <File className={className || "w-4 h-4 text-slate-400"} />;
}

// ─── Attachment Button ───

interface FileAttachmentButtonProps {
  onFilesSelected: (files: FileList) => void;
  disabled?: boolean;
  canAttachMore?: boolean;
}

export function FileAttachmentButton({ onFilesSelected, disabled, canAttachMore = true }: FileAttachmentButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleClick = () => {
    if (disabled || !canAttachMore) return;
    inputRef.current?.click();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = "";
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || !canAttachMore}
        className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10 disabled:text-slate-600 disabled:hover:bg-transparent transition-colors"
        title={canAttachMore ? "Adjuntar archivos" : "Maximo de archivos alcanzado"}
      >
        <Paperclip size={18} />
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.doc,.txt,.csv,.md,.png,.jpg,.jpeg,.webp,.gif,.xlsx,.xls,.pptx,.ppt"
        onChange={handleChange}
        className="hidden"
      />
    </>
  );
}

// ─── File Preview List ───

interface FilePreviewListProps {
  files: UploadedFile[];
  onRemove: (id: string) => void;
}

export function FilePreviewList({ files, onRemove }: FilePreviewListProps) {
  if (files.length === 0) return null;

  return (
    <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-700">
      {files.map((file) => (
        <FilePreviewItem key={file.id} file={file} onRemove={onRemove} />
      ))}
    </div>
  );
}

function FilePreviewItem({ file, onRemove }: { file: UploadedFile; onRemove: (id: string) => void }) {
  const isImage = file.content_type.startsWith("image/");
  const previewUrl = file.localPreviewUrl || file.thumbnail_url;

  return (
    <div className="relative group shrink-0 animate-in fade-in slide-in-from-bottom-2 duration-200">
      <div
        className={`relative flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors ${
          file.status === "error"
            ? "bg-red-500/10 border-red-500/30"
            : file.status === "uploading"
            ? "bg-cyan-500/5 border-cyan-500/20"
            : "bg-[#0f1729] border-[#1e3054]"
        }`}
      >
        {/* Thumbnail or icon */}
        {isImage && previewUrl ? (
          <div className="w-10 h-10 rounded-md overflow-hidden shrink-0 bg-slate-800">
            <img
              src={previewUrl}
              alt={file.name}
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div className="w-10 h-10 rounded-md flex items-center justify-center shrink-0 bg-slate-800/50">
            <FileTypeIcon contentType={file.content_type} />
          </div>
        )}

        {/* File info */}
        <div className="min-w-0 max-w-[120px]">
          <p className="text-xs text-white truncate font-medium">{file.name}</p>
          <p className="text-[10px] text-slate-500">
            {file.status === "uploading"
              ? "Subiendo..."
              : file.status === "error"
              ? file.errorMessage || "Error"
              : formatFileSize(file.size)}
          </p>
        </div>

        {/* Upload spinner overlay */}
        {file.status === "uploading" && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#080E1A]/40 rounded-lg">
            <div className="w-5 h-5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Remove button */}
        <button
          type="button"
          onClick={() => onRemove(file.id)}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-700 hover:bg-red-500 text-slate-300 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
        >
          <X size={10} />
        </button>
      </div>
    </div>
  );
}

// ─── Drop Zone ───

interface DropZoneProps {
  onDrop: (files: FileList) => void;
  disabled?: boolean;
  children: React.ReactNode;
}

export function DropZone({ onDrop, disabled, children }: DropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useRef(0);

  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (disabled) return;
      dragCounter.current++;
      if (e.dataTransfer.types.includes("Files")) {
        setIsDragging(true);
      }
    },
    [disabled]
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current === 0) {
      setIsDragging(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current = 0;
      setIsDragging(false);
      if (disabled) return;
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        onDrop(e.dataTransfer.files);
      }
    },
    [disabled, onDrop]
  );

  return (
    <div
      className="relative flex-1 flex flex-col min-w-0 w-full overflow-hidden"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {children}

      {/* Drop overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#080E1A]/80 backdrop-blur-sm border-2 border-dashed border-cyan-500/50 rounded-xl">
          <div className="text-center">
            <div className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center bg-cyan-500/10 border border-cyan-500/30">
              <Paperclip size={28} className="text-cyan-400" />
            </div>
            <p className="text-lg font-bold text-white mb-1">Suelta archivos aqui</p>
            <p className="text-sm text-slate-400">PDF, DOCX, imagenes y mas</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Message File Chips (shown in user message bubbles) ───

interface MessageFileChipsProps {
  files: FileAttachmentType[];
}

export function MessageFileChips({ files }: MessageFileChipsProps) {
  if (!files || files.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {files.map((file) => (
        <div
          key={file.id}
          className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-cyan-500/10 border border-cyan-500/15 text-[11px]"
        >
          <FileTypeIcon contentType={file.content_type} className="w-3 h-3" />
          <span className="text-slate-300 max-w-[150px] truncate">{file.name}</span>
          <span className="text-slate-500">{formatFileSize(file.size)}</span>
        </div>
      ))}
    </div>
  );
}
