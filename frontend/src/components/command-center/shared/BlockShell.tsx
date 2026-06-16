"use client";

import { useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { SkeletonBlock, EmptyState, ErrorState } from "./states";

export interface BlockAction {
  id: string;
  label: string;
  onSelect: () => void;
}

interface Props {
  title?: string;
  icon?: ReactNode;
  subtitle?: ReactNode;
  actions?: BlockAction[];
  loading?: boolean;
  error?: boolean;
  empty?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
  onRetry?: () => void;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

/**
 * Wrapper estándar de "card" del Command Center: cabecera con título + acciones
 * (pop-over), y resolución de estados error → loading → empty → children.
 */
export function BlockShell({
  title, icon, subtitle, actions, loading, error, empty,
  emptyTitle, emptyHint, onRetry, className = "", bodyClassName = "", children,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const hasHeader = Boolean(title || (actions && actions.length));

  return (
    <div className={`bg-white dark:bg-[#162036] border border-slate-200 dark:border-[#1e3054] rounded-2xl p-5 ${className}`}>
      {hasHeader && (
        <div className="flex items-start justify-between gap-2 mb-4">
          <div className="min-w-0">
            {title && (
              <h3 className="text-sm font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
                {icon}
                <span className="truncate">{title}</span>
              </h3>
            )}
            {subtitle && <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{subtitle}</div>}
          </div>
          {actions && actions.length > 0 && (
            <div className="relative shrink-0">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                aria-label="Acciones"
              >
                <MoreHorizontal size={16} />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-1 z-50 w-48 bg-white dark:bg-[#1a2540] border border-slate-200 dark:border-[#1e3054] rounded-xl shadow-xl overflow-hidden">
                    {actions.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => { a.onSelect(); setMenuOpen(false); }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
      <div className={bodyClassName}>
        {error ? (
          <ErrorState onRetry={onRetry} />
        ) : loading ? (
          <SkeletonBlock />
        ) : empty ? (
          <EmptyState title={emptyTitle || "Sin datos"} hint={emptyHint} />
        ) : (
          children
        )}
      </div>
    </div>
  );
}
