"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Popover info (?) — click toggle, click-outside-to-close. Sin portal: el
 * popover se posiciona absoluto contra el botón. Liviano, sin dependencias
 * (radix/headless) para mantener consistencia con el resto del proyecto.
 *
 * Uso típico: junto al título de una card para explicar conceptos
 * astrológicos sin saturar el subtitle.
 */
export function InfoPopover({
  content,
  label,
  className = "",
}: {
  /** Texto explicativo. Puede tener saltos de línea (\n se respetan). */
  content: string;
  /** Aria-label / title — se inyecta como "Qué es {label}". */
  label: string;
  /** Clase extra del botón (si quieres tamaño distinto). */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  return (
    <div className="relative inline-block shrink-0" ref={ref}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-full bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 hover:text-amber-300 text-[10px] font-black transition-colors ${className}`}
        aria-label={`Qué es ${label}`}
        title={`Qué es ${label}`}
      >
        ?
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1.5 w-64 max-w-[80vw] rounded-xl border border-purple-500/30 bg-[#0a1228] shadow-2xl shadow-black/50 p-3 z-50 text-[11px] leading-relaxed text-slate-300 whitespace-pre-line">
          {content}
        </div>
      )}
    </div>
  );
}
