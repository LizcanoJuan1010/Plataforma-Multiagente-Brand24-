"use client";

import { apiUrl } from "@/lib/apiBase";
import type { GeneratedAttachment } from "@/types/paloma-os";

function formatSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Chip de descarga para un documento .docx generado por un agente.
 * El enlace apunta al endpoint con validación de propiedad por user_id.
 */
export function GeneratedFileAttachment({
  attachment,
  userId,
}: {
  attachment: GeneratedAttachment;
  userId: string;
}) {
  const isTutela = attachment.kind === "tutela";
  const href = `${apiUrl(attachment.download_url)}?user_id=${encodeURIComponent(
    userId || "default"
  )}`;
  const label = attachment.title || attachment.filename;

  return (
    <a
      href={href}
      download={attachment.filename}
      className="group inline-flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 transition-colors hover:border-cyan-500/60 hover:bg-slate-800"
    >
      {/* Icono Word */}
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#1A2A4F] text-[11px] font-bold text-white">
        DOCX
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold text-white">{label}</span>
          {isTutela && (
            <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-400">
              Borrador
            </span>
          )}
        </span>
        <span className="block text-[11px] text-slate-400">
          Word{attachment.size ? ` · ${formatSize(attachment.size)}` : ""} ·
          <span className="text-cyan-400 group-hover:underline"> Descargar</span>
        </span>
      </span>
      {/* Icono descarga */}
      <svg
        className="ml-1 h-4 w-4 shrink-0 text-slate-500 group-hover:text-cyan-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"
        />
      </svg>
    </a>
  );
}
