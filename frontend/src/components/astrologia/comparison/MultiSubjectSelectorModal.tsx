"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { X, Users, Check, Plus, Sparkles, AlertCircle } from "lucide-react";
import type { AstroSubject } from "../SubjectSwitcher";

/**
 * Tipo de análisis comparativo — afecta qué aspectos prioriza Eros y qué
 * casas/asteroides destaca. Cada tipo "enfoca" la lectura sin perder los
 * otros (sigue siendo análisis multinivel pero con énfasis distinto).
 *
 * Mapping astrológico que el agente Eros aplica:
 *   amoroso  → Venus-Marte, Luna-Luna, Casa 5/7/8, eros asteroide
 *   familiar → Luna-Saturno, Casa 4/10, Nodos lunares
 *   amistad  → Júpiter-Mercurio, Casa 11, elementos compatibles
 *   negocios → Saturno-Júpiter, MC-MC, Casa 2/8/10, Mercurio
 *   karmico  → Nodos cruzados, Saturno-Plutón, retrógrados sinastría
 *   general  → análisis equilibrado (default)
 */
export type RelationshipAnalysisType =
  | "general"
  | "amoroso"
  | "familiar"
  | "amistad"
  | "negocios"
  | "karmico";

const ANALYSIS_TYPES: Array<{
  value: RelationshipAnalysisType;
  label: string;
  emoji: string;
  description: string;
}> = [
  {
    value: "general",
    label: "General",
    emoji: "✦",
    description: "Análisis equilibrado de todos los aspectos",
  },
  {
    value: "amoroso",
    label: "Amoroso / Pareja",
    emoji: "💕",
    description: "Venus-Marte, Luna emocional, Casa 5/7/8",
  },
  {
    value: "familiar",
    label: "Familiar",
    emoji: "❉",
    description: "Luna-Saturno, vínculo madre-padre, Casa 4/10, Nodos",
  },
  {
    value: "amistad",
    label: "Amistad",
    emoji: "❀",
    description: "Júpiter-Mercurio, Casa 11, afinidad de elementos",
  },
  {
    value: "negocios",
    label: "Negocios / Socios",
    emoji: "💼",
    description: "Saturno-Júpiter, MC-MC, Casa 2/8/10",
  },
  {
    value: "karmico",
    label: "Kármico",
    emoji: "🔮",
    description: "Nodos cruzados, Saturno-Plutón, vínculos profundos",
  },
];

/**
 * Modal de selección múltiple de sujetos para análisis comparativo.
 *
 * Reglas:
 *   - Mínimo 2 sujetos para confirmar.
 *   - Máximo 6 sujetos (cap definido en el backend `compare_n_subjects`).
 *   - Si el usuario tiene <2 sujetos en su biblioteca, mostramos un CTA
 *     prominente para crear una nueva persona (delega a BirthDataWizard
 *     en el componente padre).
 *
 * Convención visual: paleta purple+amber del módulo astrología.
 * Animaciones con framer-motion y respeto a prefers-reduced-motion.
 */

const RELATION_LABELS: Record<string, string> = {
  self: "Yo",
  partner: "Pareja",
  child: "Hijo/a",
  parent: "Padre / Madre",
  friend: "Amistad",
  other: "Otra persona",
};

const RELATION_EMOJI: Record<string, string> = {
  self: "✦",
  partner: "♥",
  child: "✧",
  parent: "❉",
  friend: "❀",
  other: "○",
};

const MIN_SUBJECTS = 2;
const MAX_SUBJECTS = 6;

interface MultiSubjectSelectorModalProps {
  /** ID del usuario (lo usamos solo para logging — toda la lógica de fetch
   *  vive en el padre; este modal es presentacional). */
  userId?: string;
  /** Lista completa de sujetos del usuario. Vienen del page.tsx. */
  subjects: AstroSubject[];
  /** IDs preseleccionados al abrir (restaura selección previa). */
  initialSelected?: string[];
  /** Tipo preseleccionado (default: "general"). */
  initialAnalysisType?: RelationshipAnalysisType;
  /** Cancelar sin aplicar cambios. */
  onCancel: () => void;
  /** Confirmar selección — devuelve sujetos + tipo de análisis para que
   *  el padre (page.tsx) pueda persistirlos y pasarlos al chat. */
  onConfirm: (subjectIds: string[], analysisType: RelationshipAnalysisType) => void;
  /** Opcional: abre el wizard para agregar otra persona.
   *  Si se pasa, cerramos este modal antes de abrir el wizard. */
  onAddNew?: () => void;
}

export function MultiSubjectSelectorModal({
  userId,
  subjects,
  initialSelected = [],
  initialAnalysisType = "general",
  onCancel,
  onConfirm,
  onAddNew,
}: MultiSubjectSelectorModalProps) {
  const prefersReduced = useReducedMotion();

  // Sanitizamos initialSelected: solo IDs que aún existen en la lista
  // de sujetos (defensivo por si el padre persistió IDs huérfanos).
  const validInitial = useMemo(
    () => initialSelected.filter((id) => subjects.some((s) => s.subject_id === id)),
    [initialSelected, subjects]
  );

  const [selected, setSelected] = useState<string[]>(validInitial);
  const [analysisType, setAnalysisType] =
    useState<RelationshipAnalysisType>(initialAnalysisType);

  // ESC para cerrar — patrón del proyecto (RecordModal, BugReportButton).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const toggle = useCallback(
    (id: string) => {
      setSelected((prev) => {
        if (prev.includes(id)) {
          return prev.filter((x) => x !== id);
        }
        if (prev.length >= MAX_SUBJECTS) {
          toast.error(`Máximo ${MAX_SUBJECTS} personas por comparación`, {
            description: "Quita una antes de agregar otra.",
          });
          return prev;
        }
        return [...prev, id];
      });
    },
    []
  );

  // Confirmable con 1 (→ perfil único) o ≥2 (→ comparación).
  const canConfirm = selected.length >= 1;
  const isSingle = selected.length === 1;
  const singleName = isSingle
    ? subjects.find((s) => s.subject_id === selected[0])?.name || ""
    : "";
  const remainingSlots = MAX_SUBJECTS - selected.length;

  const handleConfirm = () => {
    if (!canConfirm) {
      toast.error("Selecciona al menos una persona");
      return;
    }
    if (userId) {
      // Log local (sin PII) para debug de telemetría futura.
      try {
        // eslint-disable-next-line no-console
        console.debug("[MultiSubjectSelector] confirm", {
          n: selected.length,
          type: analysisType,
        });
      } catch {
        /* ignore */
      }
    }
    onConfirm(selected, analysisType);
  };

  const hasMinimumSubjects = subjects.length >= MIN_SUBJECTS;

  // Animations: bypass cuando user prefiere reduce-motion.
  const overlayAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };
  const cardAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, scale: 0.96, y: 8 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.96, y: 8 },
        transition: { duration: 0.18 },
      };

  return (
    <AnimatePresence>
      <motion.div
        {...overlayAnim}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="multi-subject-title"
        onClick={(e) => {
          // Cerrar al hacer click en el backdrop (no en la card).
          if (e.target === e.currentTarget) onCancel();
        }}
      >
        <motion.div
          {...cardAnim}
          className="relative w-full max-w-md sm:max-w-lg bg-[#0f1729] border border-purple-500/20 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        >
          {/* Header */}
          <div className="shrink-0 relative px-5 sm:px-7 py-4 sm:py-5 border-b border-purple-500/10 bg-gradient-to-br from-purple-500/10 to-amber-500/5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30 shrink-0">
                <Users size={18} className="text-amber-300" />
              </div>
              <div className="flex-1 min-w-0">
                <h2
                  id="multi-subject-title"
                  className="text-base sm:text-lg font-bold text-white"
                >
                  Analizar varias personas
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-400">
                  Selecciona 1 persona para ver su perfil, o {MIN_SUBJECTS}–{MAX_SUBJECTS} para comparar.
                </p>
              </div>
              <button
                onClick={onCancel}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 transition-colors shrink-0"
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4">
            {!hasMinimumSubjects ? (
              // Estado: menos de 2 sujetos en biblioteca.
              <EmptyLibraryState onAddNew={onAddNew} have={subjects.length} />
            ) : (
              <div className="space-y-4">
                {/* Selector de tipo de análisis — afecta cómo Eros prioriza
                    los aspectos. Por default "general", pero el user puede
                    enfocar en amoroso, familiar, amistad, negocios o kármico. */}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2">
                    Tipo de análisis
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ANALYSIS_TYPES.map((t) => {
                      const active = analysisType === t.value;
                      return (
                        <button
                          key={t.value}
                          onClick={() => setAnalysisType(t.value)}
                          className={`flex items-start gap-2 px-2.5 py-2 rounded-lg border text-left transition-all ${
                            active
                              ? "bg-gradient-to-br from-purple-500/15 to-amber-500/10 border-amber-400/50 shadow-[0_0_0_1px_rgba(251,191,36,0.15)]"
                              : "bg-[#080E1A] border-purple-500/15 hover:border-purple-500/30 hover:bg-purple-500/5"
                          }`}
                          aria-pressed={active}
                        >
                          <span
                            className={`text-base shrink-0 ${
                              active ? "text-amber-300" : "text-slate-400"
                            }`}
                            aria-hidden="true"
                          >
                            {t.emoji}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-bold truncate ${
                                active ? "text-amber-200" : "text-slate-200"
                              }`}
                            >
                              {t.label}
                            </p>
                            <p className="text-[9px] text-slate-500 leading-tight line-clamp-2">
                              {t.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Lista de sujetos */}
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2">
                    Personas a comparar
                  </p>
                  <div className="space-y-1.5">
                {subjects.map((s) => {
                  const isSelected = selected.includes(s.subject_id);
                  const rel = s.relationship || "other";
                  return (
                    <button
                      key={s.subject_id}
                      onClick={() => toggle(s.subject_id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-all text-left group ${
                        isSelected
                          ? "bg-purple-500/15 border-purple-400/50 shadow-[0_0_0_1px_rgba(192,132,252,0.15)]"
                          : "bg-[#080E1A] border-purple-500/15 hover:border-purple-500/30 hover:bg-purple-500/5"
                      }`}
                      aria-pressed={isSelected}
                    >
                      {/* Checkbox visual */}
                      <div
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-all ${
                          isSelected
                            ? "bg-gradient-to-br from-purple-500 to-amber-500 border-0"
                            : "bg-transparent border border-purple-500/30 group-hover:border-purple-400/50"
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected && (
                          <Check size={12} className="text-white" strokeWidth={3} />
                        )}
                      </div>

                      {/* Emoji */}
                      <span className="text-amber-300 text-sm shrink-0" aria-hidden="true">
                        {RELATION_EMOJI[rel] || "○"}
                      </span>

                      {/* Texto */}
                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            isSelected ? "text-white" : "text-slate-200"
                          }`}
                        >
                          {s.name}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {RELATION_LABELS[rel] || "Persona"} · {s.birth_date}
                        </p>
                      </div>
                    </button>
                  );
                })}

                    {/* CTA agregar otra persona (solo si hay slot) */}
                    {onAddNew && subjects.length < MAX_SUBJECTS + 4 && (
                      <button
                        onClick={onAddNew}
                        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-purple-500/25 text-xs text-purple-300 hover:text-amber-300 hover:border-amber-400/40 transition-colors mt-2"
                      >
                        <Plus size={13} />
                        Agregar otra persona
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer con contador y CTAs */}
          {hasMinimumSubjects && (
            <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-4 border-t border-purple-500/10 bg-[#080E1A]/40">
              <div className="flex items-center justify-between gap-3">
                <SelectionCounter
                  selected={selected.length}
                  min={1}
                  max={MAX_SUBJECTS}
                  remaining={remainingSlots}
                />
                <div className="flex gap-2">
                  <button
                    onClick={onCancel}
                    className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleConfirm}
                    disabled={!canConfirm}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition-all"
                  >
                    <Sparkles size={13} />
                    {selected.length === 0
                      ? "Selecciona una persona"
                      : isSingle
                      ? `Ver perfil${singleName ? ` de ${singleName}` : ""}`
                      : `Comparar ${selected.length} personas`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Sub-componentes ───

function SelectionCounter({
  selected,
  min,
  max,
  remaining,
}: {
  selected: number;
  min: number;
  max: number;
  remaining: number;
}) {
  const ok = selected >= min;
  return (
    <div
      className={`text-[10px] font-bold uppercase tracking-[0.15em] ${
        ok ? "text-amber-300" : "text-slate-500"
      }`}
      aria-live="polite"
    >
      {selected}/{max} {selected === 1 ? "persona" : "personas"}
      {!ok && remaining > 0 && (
        <span className="hidden sm:inline normal-case tracking-normal font-normal text-slate-500 ml-1.5">
          (mínimo {min})
        </span>
      )}
    </div>
  );
}

function EmptyLibraryState({
  onAddNew,
  have,
}: {
  onAddNew?: () => void;
  have: number;
}) {
  return (
    <div className="text-center py-8 px-4 flex flex-col items-center">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-gradient-to-br from-purple-500/10 to-amber-500/10 border border-purple-500/20 mb-3">
        <AlertCircle size={22} className="text-amber-300" />
      </div>
      <p className="text-sm font-bold text-white mb-1">
        {have === 0
          ? "Aún no tienes perfiles guardados"
          : "Necesitas al menos 2 personas"}
      </p>
      <p className="text-xs text-slate-400 mb-4 max-w-xs">
        Para comparar, agrega los datos de nacimiento de las personas que
        quieras analizar (pareja, familiares, amistades).
      </p>
      {onAddNew && (
        <button
          onClick={onAddNew}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 transition-all"
        >
          <Plus size={13} />
          Agregar persona
        </button>
      )}
    </div>
  );
}
