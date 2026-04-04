"use client";

import { useState } from "react";
import { ViewToggle, type ViewMode } from "./ViewToggle";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface Column<T> {
  key: string;
  header: string;
  /** Render cell content. Falls back to (row as any)[key] */
  render?: (row: T, index: number) => React.ReactNode;
  /** Hide this column on mobile table view (still visible in cards) */
  hideOnMobile?: boolean;
  /** Extra class for the <td> */
  className?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  /** Unique key extractor */
  keyExtractor: (row: T, index: number) => string | number;
  /** Custom card renderer — if omitted a default card is generated */
  renderCard?: (row: T, index: number) => React.ReactNode;
  /** Default view mode */
  defaultView?: ViewMode;
  /** Show the toggle? (default true) */
  showToggle?: boolean;
  /** Title shown above the data */
  title?: string;
  /** Extra actions rendered next to the toggle */
  actions?: React.ReactNode;
  /** Empty-state message */
  emptyMessage?: string;
  /** Optional on-row click */
  onRowClick?: (row: T, index: number) => void;
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  renderCard,
  defaultView = "table",
  showToggle = true,
  title,
  actions,
  emptyMessage = "No hay datos disponibles",
  onRowClick,
}: DataTableProps<T>) {
  const [view, setView] = useState<ViewMode>(defaultView);

  const cellValue = (row: T, col: Column<T>, idx: number) =>
    col.render ? col.render(row, idx) : (row as Record<string, unknown>)[col.key] as React.ReactNode;

  /* ---- Empty state ---- */
  if (data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Header row */}
      {(title || showToggle || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && (
            <h3 className="text-sm font-bold text-slate-200">{title}</h3>
          )}
          <div className="flex items-center gap-2 ml-auto">
            {actions}
            {showToggle && <ViewToggle mode={view} onChange={setView} />}
          </div>
        </div>
      )}

      {/* ---- TABLE VIEW ---- */}
      {view === "table" && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/50">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-slate-500 whitespace-nowrap ${
                      col.hideOnMobile ? "hidden md:table-cell" : ""
                    } ${col.className || ""}`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {data.map((row, idx) => (
                <tr
                  key={keyExtractor(row, idx)}
                  onClick={() => onRowClick?.(row, idx)}
                  className={`transition-colors hover:bg-slate-800/40 ${
                    onRowClick ? "cursor-pointer" : ""
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 text-slate-300 whitespace-nowrap ${
                        col.hideOnMobile ? "hidden md:table-cell" : ""
                      } ${col.className || ""}`}
                    >
                      {cellValue(row, col, idx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ---- CARD VIEW ---- */}
      {view === "card" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.map((row, idx) =>
            renderCard ? (
              <div key={keyExtractor(row, idx)}>{renderCard(row, idx)}</div>
            ) : (
              <div
                key={keyExtractor(row, idx)}
                onClick={() => onRowClick?.(row, idx)}
                className={`rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2 hover:border-slate-700 transition-colors ${
                  onRowClick ? "cursor-pointer" : ""
                }`}
              >
                {columns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
                      {col.header}
                    </span>
                    <span className="text-sm text-slate-200 text-right">
                      {cellValue(row, col, idx)}
                    </span>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
