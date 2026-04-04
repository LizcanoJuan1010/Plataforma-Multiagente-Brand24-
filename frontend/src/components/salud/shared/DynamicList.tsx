"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";

interface DynamicListProps<T> {
  items: T[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  renderItem: (item: T, index: number) => React.ReactNode;
  addLabel?: string;
  emptyMessage?: string;
  maxItems?: number;
}

export default function DynamicList<T>({
  items,
  onAdd,
  onRemove,
  renderItem,
  addLabel = "Agregar",
  emptyMessage = "No hay elementos. Haz clic en agregar para comenzar.",
  maxItems = 20,
}: DynamicListProps<T>) {
  return (
    <div className="space-y-3">
      {items.length === 0 && (
        <p className="text-xs text-slate-500 text-center py-4 border border-dashed border-slate-700 rounded-lg">
          {emptyMessage}
        </p>
      )}

      {items.map((item, index) => (
        <div
          key={index}
          className="relative group rounded-lg border border-slate-800 bg-slate-950/50 p-4"
        >
          <button
            type="button"
            onClick={() => onRemove(index)}
            className="absolute top-2 right-2 p-1.5 rounded-md text-slate-600 hover:text-rose-400 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all"
            title="Eliminar"
          >
            <Trash2 size={14} />
          </button>
          {renderItem(item, index)}
        </div>
      ))}

      {items.length < maxItems && (
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-2 w-full px-4 py-2.5 rounded-lg border border-dashed border-slate-700 text-xs font-semibold text-slate-400 hover:text-blue-400 hover:border-blue-500/30 hover:bg-blue-500/5 transition-all"
        >
          <Plus size={14} />
          {addLabel}
        </button>
      )}
    </div>
  );
}
