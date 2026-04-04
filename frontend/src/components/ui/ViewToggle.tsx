"use client";

import { LayoutGrid, List } from "lucide-react";

export type ViewMode = "card" | "table";

interface ViewToggleProps {
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
  className?: string;
}

export function ViewToggle({ mode, onChange, className = "" }: ViewToggleProps) {
  return (
    <div
      className={`inline-flex items-center rounded-lg border border-slate-700 bg-slate-800/60 p-0.5 ${className}`}
    >
      <button
        onClick={() => onChange("card")}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200 ${
          mode === "card"
            ? "bg-cyan-500/20 text-cyan-400 shadow-sm"
            : "text-slate-400 hover:text-slate-200"
        }`}
        title="Vista tarjetas"
      >
        <LayoutGrid size={14} />
        <span className="hidden sm:inline">Tarjetas</span>
      </button>
      <button
        onClick={() => onChange("table")}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200 ${
          mode === "table"
            ? "bg-cyan-500/20 text-cyan-400 shadow-sm"
            : "text-slate-400 hover:text-slate-200"
        }`}
        title="Vista tabla"
      >
        <List size={14} />
        <span className="hidden sm:inline">Tabla</span>
      </button>
    </div>
  );
}
