"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, Plus, Trash2, Edit3, Check, MoreVertical } from "lucide-react";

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
  const [quickMenu, setQuickMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) setQuickMenu(false);
    }
    if (open || quickMenu) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open, quickMenu]);

  const active = subjects.find((s) => s.subject_id === activeId) || subjects[0];
  // Permitir delete cuando hay >1 perfiles. Antes se bloqueaba para "self"
  // siempre, lo que dejaba al usuario sin forma de eliminar el principal
  // aunque hubiera otros (caso real cuando "self" había sido un placeholder).
  const canDelete = (sid: string) => subjects.length > 1;

  // Detección defensiva: si dos sujetos comparten subject_id, el switcher se vuelve
  // un no-op (clicking cualquiera selecciona siempre el primero). Avisamos en consola
  // para que el bug sea visible si vuelve a ocurrir.
  if (typeof window !== "undefined" && subjects.length > 1) {
    const ids = subjects.map((s) => s.subject_id);
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dupes.length > 0) {
      console.warn(
        "[SubjectSwitcher] subject_id duplicado detectado:",
        dupes,
        "— el cambio de persona no funcionará. Posible doc legacy sin migrar."
      );
    }
  }

  if (!active) return null;

  return (
    <div className="relative flex items-center gap-1" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/25 hover:border-purple-400/50 transition-colors min-w-0 max-w-[200px] sm:max-w-[260px]"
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

      {/* Mini-menú contextual: edit/delete del activo sin abrir el dropdown completo */}
      <div className="relative" ref={quickRef}>
        <button
          onClick={(e) => { e.stopPropagation(); setQuickMenu((v) => !v); setOpen(false); }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-purple-300 hover:bg-purple-500/10 transition-colors"
          aria-label="Acciones de la persona seleccionada"
          title="Editar o eliminar esta persona"
        >
          <MoreVertical size={13} />
        </button>
        {quickMenu && (
          <div className="absolute top-full mt-1 right-0 w-40 bg-white dark:bg-[#0f1729] border border-purple-300/40 dark:border-purple-500/20 rounded-xl shadow-2xl z-[70] overflow-hidden">
            {onEdit && (
              <button
                onClick={() => { onEdit(active.subject_id); setQuickMenu(false); }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:text-purple-700 dark:hover:text-purple-200 hover:bg-purple-500/10 transition-colors"
              >
                <Edit3 size={11} /> Editar
              </button>
            )}
            {onDelete && canDelete(active.subject_id) && (
              <button
                onClick={() => { onDelete(active.subject_id); setQuickMenu(false); }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-300 hover:bg-red-500/10 transition-colors"
              >
                <Trash2 size={11} /> Eliminar
              </button>
            )}
          </div>
        )}
      </div>

      {open && (
        <div className="absolute top-full mt-2 left-0 w-72 max-w-[90vw] bg-white dark:bg-[#0f1729] border border-purple-300/40 dark:border-purple-500/20 rounded-2xl shadow-2xl z-[70] overflow-hidden">
          <div className="px-3 py-2 border-b border-purple-200/60 dark:border-purple-500/10">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-700 dark:text-purple-300/70">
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
                    isActive ? "bg-purple-100 dark:bg-purple-500/10" : "hover:bg-purple-50 dark:hover:bg-purple-500/5"
                  }`}
                >
                  <button
                    onClick={() => {
                      onSelect(s.subject_id);
                      setOpen(false);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left"
                  >
                    <span className="text-amber-600 dark:text-amber-300 text-xs shrink-0">
                      {RELATION_EMOJI[s.relationship || "other"] || "○"}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-500 truncate">
                        {RELATION_LABELS[s.relationship || "other"] || "Persona"} · {s.birth_date}
                      </p>
                    </div>
                    {isActive && <Check size={12} className="text-amber-300 shrink-0" />}
                  </button>
                  <div className="flex items-center gap-1 opacity-60 hover:opacity-100 transition-opacity shrink-0">
                    {onEdit && (
                      <button
                        onClick={(e) => { e.stopPropagation(); onEdit(s.subject_id); setOpen(false); }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-purple-300 hover:bg-purple-500/10"
                        aria-label="Editar"
                        title="Editar"
                      >
                        <Edit3 size={11} />
                      </button>
                    )}
                    {onDelete && canDelete(s.subject_id) && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(s.subject_id);
                          setOpen(false);
                        }}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                        aria-label="Eliminar"
                        title="Eliminar"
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
