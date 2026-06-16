"use client";

import type { ReactNode } from "react";

export function SkeletonBlock({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`animate-pulse space-y-3 ${className}`}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-4 rounded bg-slate-200/70 dark:bg-white/5" />
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      {icon && <div className="mb-2 text-slate-300 dark:text-slate-600">{icon}</div>}
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{title}</p>
      {hint && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 max-w-xs">{hint}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4">
      <p className="text-sm font-semibold text-red-500">{message || "No se pudo cargar la información"}</p>
      {onRetry && (
        <button onClick={onRetry} className="mt-2 text-xs font-bold text-[#4A7AE5] hover:underline">
          Reintentar
        </button>
      )}
    </div>
  );
}
