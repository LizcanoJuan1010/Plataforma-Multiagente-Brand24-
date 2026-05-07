"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, Plus, Trash2, Edit3, Check } from "lucide-react";

export interface AstroSubject {
  subject_id: string;
  name: string;
  birth_date: string;
  birth_time?: string;
  birth_place?: string;
  relationship?: string;
}

interface SubjectSwitcherProps {
  subjects: AstroSubject[];
  activeId: string;
  onSelect: (subjectId: string) => void;
  onAddNew: () => void;
  onEdit?: (subjectId: string) => void;
  onDelete?: (subjectId: string) => void;
}

const RELATION_LABELS: Record<string, string> = {
  self: "Yo",
  partner: "Pareja",
  child: "Hijo/a",
  parent: "Padre / Madre",
  friend: "Amistad",
  other: "Otra persona",
};

const RELATION_EMOJI: Record<string, string> = {
  self: "✦", partner: "♥", child: "✧", parent: "❉", friend: "❀", other: "○",
};

export function SubjectSwitcher({
  subjects, activeId, onSelect, onAddNew, onEdit, onDelete,
}: SubjectSwitcherProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const active = subjects.find((s) => s.subject_id === activeId) || subjects[0];

  if (!active) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/25 hover:border-purple-400/50 transition-colors min-w-0 max-w-[220px] sm:max-w-[280px]"
      >
        <span className="text-amber-300 text-xs shrink-0">
          {RELATION_EMOJI[active.relationship || "other"] || "○"}
        </span>
        <div className="text-left min-w-0">
          <p className="text-xs font-bold text-white truncate">{active.name}</p>
          <p className="text-[9px] text-slate-400 truncate">
            {RELATION_LABELS[active.relationship || "other"] || "Persona"} · {active.birth_date}
          </p>
        </div>
        <ChevronDown size={12} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full mt-2 left-0 w-72 max-w-[90vw] bg-[#0f1729] border border-purple-500/20 rounded-2xl shadow-xl z-40 overflow-hidden">
          <div className="px-3 py-2 border-b border-purple-500/10">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/70">
              Personas en análisis ({subjects.length})
            </p>
          </div>

          <div className="max-h-72 overflow-y-auto py-1">
            {subjects.map((s) => {
              const isActive = s.subject_id === active.subject_id;
              return (
                <div
                  key={s.subject_id}
                  className={`group flex items-center gap-2 px-3 py-2 transition-colors ${
                    isActive ? "bg-purple-500/10" : "hover:bg-purple-500/5"
                  }`}
                >
                  <button
                    onClick={() => {
                      onSelect(s.subject_id);
                      setOpen(false);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  >
                    <span className="text-amber-300 text-xs shrink-0">
                      {RELATION_EMOJI[s.relationship || "other"] || "○"}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-white truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-500 truncate">
                        {RELATION_LABELS[s.relationship || "other"] || "Persona"} · {s.birth_date}
                      </p>
                    </div>
                    {isActive && <Check size={12} className="text-amber-300 shrink-0" />}
                  </button>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    {onEdit && (
                      <button
                        onClick={(e) => { e.stopPropagation(); onEdit(s.subject_id); setOpen(false); }}
                        className="p-1 rounded-md text-slate-500 hover:text-purple-300 hover:bg-purple-500/10"
                        aria-label="Editar"
                      >
                        <Edit3 size={11} />
                      </button>
                    )}
                    {onDelete && s.subject_id !== "self" && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (confirm(`¿Eliminar a ${s.name} del análisis?`)) {
                            onDelete(s.subject_id);
                            setOpen(false);
                          }
                        }}
                        className="p-1 rounded-md text-slate-500 hover:text-red-400 hover:bg-red-500/10"
                        aria-label="Eliminar"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            onClick={() => {
              onAddNew();
              setOpen(false);
            }}
            className="w-full flex items-center gap-2 px-3 py-2.5 border-t border-purple-500/10 text-xs font-bold text-amber-300 hover:bg-amber-500/5 transition-colors"
          >
            <Plus size={13} /> Agregar otra persona
          </button>
        </div>
      )}
    </div>
  );
}
