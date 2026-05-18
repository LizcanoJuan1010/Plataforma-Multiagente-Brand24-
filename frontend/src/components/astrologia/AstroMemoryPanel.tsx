"use client";

import { useState, useMemo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { X, Brain, Trash2, Plus, Sparkles, AlertCircle } from "lucide-react";
import { useMemory } from "@/hooks/useMemory";

/**
 * Panel de memoria persistente para los agentes astrológicos.
 *
 * Reutiliza el backend existente (`core/memory.py` + endpoints
 * `/api/memory/{agent_id}`) y el hook `useMemory`. La diferencia con
 * `MemoryPanel` general:
 *   - Paleta purple+amber (consistencia del módulo astro).
 *   - 8 categorías astrológicas en vez de las 6 políticas.
 *   - Header con nombre + emoji del agente activo (Urania / Eros / Kronos…).
 *   - Animaciones framer-motion con prefers-reduced-motion.
 *
 * No requiere cambios en el backend — los 7 yamls de agents_astrology ya
 * tienen la tool `memory` activa, así que `save_memory` (llamada por el LLM)
 * y este panel manual leen/escriben la misma colección Mongo `memories`.
 */

// Categorías astrológicas — específicas del dominio, distintas a las políticas
// del MemoryPanel general. Estas se mostrarán en el dropdown del form de
// añadir memoria manual y como badges en la lista.
const ASTRO_CATEGORIES = [
  { value: "perfil_natal", label: "Perfil natal", emoji: "✦" },
  { value: "patron_recurrente", label: "Patrón recurrente", emoji: "🔁" },
  { value: "transito_significativo", label: "Tránsito significativo", emoji: "⏳" },
  { value: "consulta_previa", label: "Consulta previa", emoji: "📜" },
  { value: "pareja_significativa", label: "Pareja / relación", emoji: "♥" },
  { value: "evento_clave", label: "Evento clave", emoji: "🌟" },
  { value: "preferencia", label: "Preferencia del consultante", emoji: "🎯" },
  { value: "general", label: "General", emoji: "○" },
];

// Color por categoría (badge tint) — refuerzo visual sutil.
const CATEGORY_COLOR: Record<string, { bg: string; text: string }> = {
  perfil_natal: { bg: "bg-amber-500/15", text: "text-amber-300" },
  patron_recurrente: { bg: "bg-purple-500/15", text: "text-purple-300" },
  transito_significativo: { bg: "bg-blue-500/15", text: "text-blue-300" },
  consulta_previa: { bg: "bg-slate-500/15", text: "text-slate-300" },
  pareja_significativa: { bg: "bg-pink-500/15", text: "text-pink-300" },
  evento_clave: { bg: "bg-yellow-500/15", text: "text-yellow-300" },
  preferencia: { bg: "bg-emerald-500/15", text: "text-emerald-300" },
  general: { bg: "bg-slate-700/30", text: "text-slate-400" },
};

interface AstroMemoryPanelProps {
  /** ID del agente astro cuyas memorias se muestran. Cambia dinámicamente:
   *  - Tab "Carta natal" → "urania"
   *  - Tab "Oráculo" → último agente respondedor o "hermes_astro"
   *  - Modo comparación → "eros"  */
  agentId: string;
  /** Nombre mostrado del agente (Urania / Eros / Kronos / …). */
  agentName?: string;
  /** Emoji del agente para el header. */
  agentEmoji?: string;
  /** ID del usuario autenticado. CRÍTICO para aislamiento: sin esto el
   *  hook no puede particionar las memorias y muestra vacío por seguridad
   *  (fix 2026-05 — antes mostraba memorias compartidas entre usuarios). */
  userId?: string;
  /** Cierra el panel (vuelve al chat). */
  onClose: () => void;
}

export function AstroMemoryPanel({
  agentId,
  agentName,
  agentEmoji,
  userId,
  onClose,
}: AstroMemoryPanelProps) {
  const prefersReduced = useReducedMotion();
  const { memories, isLoading, saveMemory, clearMemories } = useMemory(agentId, userId);

  const [text, setText] = useState("");
  const [category, setCategory] = useState("perfil_natal");
  const [saving, setSaving] = useState(false);

  // Ordenamos en cliente para asegurar consistencia visual: las "importantes"
  // (score >=3) primero, luego por timestamp. El backend ya ordena así, pero
  // si la lista cambió entre fetches (otra request del LLM), reordenamos.
  const sortedMemories = useMemo(() => {
    return [...memories].sort((a, b) => {
      const sa = a.score ?? 1;
      const sb = b.score ?? 1;
      if (sa !== sb) return sb - sa;
      return (b.timestamp || "").localeCompare(a.timestamp || "");
    });
  }, [memories]);

  // Agrupación de memorias por categoría para resumen rápido en el header.
  const categoryCounts = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const m of memories) {
      const c = m.category || "general";
      acc[c] = (acc[c] || 0) + 1;
    }
    return acc;
  }, [memories]);

  const handleSave = async () => {
    if (!text.trim()) {
      toast.error("Escribe algo para guardar");
      return;
    }
    setSaving(true);
    try {
      await saveMemory(text, category);
      setText("");
      toast.success("Memoria guardada", {
        description: `Categoría: ${
          ASTRO_CATEGORIES.find((c) => c.value === category)?.label || category
        }`,
      });
    } catch {
      toast.error("No se pudo guardar la memoria");
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (memories.length === 0) return;
    const confirmed = window.confirm(
      `¿Eliminar las ${memories.length} memorias de ${agentName || agentId}?\n\nEsto borrará tanto lo que tú agregaste manualmente como lo que el agente guardó automáticamente. La acción es irreversible.`
    );
    if (!confirmed) return;
    try {
      await clearMemories();
      toast.success(`Memorias de ${agentName || agentId} limpiadas`);
    } catch {
      toast.error("No se pudo limpiar la memoria");
    }
  };

  const panelAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, x: 24 },
        animate: { opacity: 1, x: 0 },
        exit: { opacity: 0, x: 24 },
        transition: { duration: 0.22, ease: "easeOut" as const },
      };

  return (
    <AnimatePresence>
      <motion.div
        {...panelAnim}
        className="absolute inset-y-0 right-0 w-full sm:w-80 md:w-96 bg-[#0B1120] border-l border-purple-500/20 flex flex-col z-20 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="astro-memory-title"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-purple-500/15 bg-gradient-to-br from-purple-500/10 to-amber-500/5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-gradient-to-br from-purple-500/20 to-amber-500/20 border border-purple-500/30">
                <Brain size={14} className="text-amber-300" />
              </div>
              <div className="min-w-0">
                <h3
                  id="astro-memory-title"
                  className="text-sm font-bold text-white flex items-center gap-1.5"
                >
                  Memoria
                  {agentEmoji && (
                    <span className="text-base leading-none" aria-hidden="true">
                      {agentEmoji}
                    </span>
                  )}
                  <span className="text-amber-300">{agentName || agentId}</span>
                </h3>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {memories.length === 0
                    ? "Sin memorias aún"
                    : `${memories.length} ${memories.length === 1 ? "memoria" : "memorias"} guardadas`}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="shrink-0 p-1.5 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
              aria-label="Cerrar panel de memoria"
            >
              <X size={14} />
            </button>
          </div>

          {/* Resumen por categoría (compacto, solo si hay >2 categorías diferentes) */}
          {Object.keys(categoryCounts).length > 1 && (
            <div className="flex flex-wrap gap-1 mt-2.5">
              {Object.entries(categoryCounts)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 4)
                .map(([cat, n]) => {
                  const meta = ASTRO_CATEGORIES.find((c) => c.value === cat);
                  const color = CATEGORY_COLOR[cat] || CATEGORY_COLOR.general;
                  return (
                    <span
                      key={cat}
                      className={`text-[9px] px-1.5 py-0.5 rounded-full ${color.bg} ${color.text} font-semibold flex items-center gap-1`}
                    >
                      <span>{meta?.emoji || "○"}</span>
                      {meta?.label || cat} · {n}
                    </span>
                  );
                })}
            </div>
          )}
        </div>

        {/* Form: añadir memoria */}
        <div className="shrink-0 px-4 py-3 border-b border-purple-500/10 space-y-2 bg-[#080E1A]/40">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                handleSave();
              }
            }}
            placeholder="Anota algo que el agente debería recordar... (ej: 'mi pareja es Escorpio, 15 marzo 1990, 18:30 Bogotá')"
            rows={2}
            className="w-full bg-[#080E1A] border border-purple-500/20 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-purple-400/50 resize-none transition-colors"
            maxLength={500}
          />
          <div className="flex gap-2 items-stretch">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="flex-1 min-w-0 bg-[#080E1A] border border-purple-500/20 rounded-lg px-2 py-1.5 text-[11px] text-white focus:outline-none focus:border-purple-400/50 cursor-pointer"
              aria-label="Categoría de la memoria"
            >
              {ASTRO_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.emoji} {c.label}
                </option>
              ))}
            </select>
            <button
              onClick={handleSave}
              disabled={saving || !text.trim()}
              className="shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-gradient-to-br from-purple-500 to-amber-500 text-white hover:from-purple-400 hover:to-amber-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition-all flex items-center gap-1"
            >
              <Plus size={11} />
              {saving ? "..." : "Guardar"}
            </button>
          </div>
          <p className="text-[9px] text-slate-600 leading-tight">
            ⌘+Enter para guardar rápido. Las memorias se inyectan en el
            contexto del agente en futuras consultas.
          </p>
        </div>

        {/* Lista */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-8 gap-2">
              <Sparkles size={18} className="text-purple-400 animate-pulse" />
              <p className="text-xs text-slate-500">Cargando memorias…</p>
            </div>
          ) : sortedMemories.length === 0 ? (
            <EmptyState agentName={agentName || agentId} />
          ) : (
            sortedMemories.map((m, i) => (
              <MemoryItem
                key={`${m.timestamp}-${i}`}
                content={m.content}
                category={m.category || "general"}
                score={m.score}
                timestamp={m.timestamp}
                delay={prefersReduced ? 0 : i * 0.03}
                reduce={!!prefersReduced}
              />
            ))
          )}
        </div>

        {/* Footer: limpiar todo */}
        {memories.length > 0 && (
          <div className="shrink-0 px-3 py-2.5 border-t border-purple-500/10 bg-[#080E1A]/40">
            <button
              onClick={handleClear}
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-red-400 bg-red-500/10 hover:bg-red-500/20 hover:text-red-300 transition-colors"
            >
              <Trash2 size={11} />
              Limpiar todas ({memories.length})
            </button>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Sub-componentes ───

function MemoryItem({
  content,
  category,
  score,
  timestamp,
  delay,
  reduce,
}: {
  content: string;
  category: string;
  score?: number;
  timestamp?: string;
  delay: number;
  reduce: boolean;
}) {
  const meta = ASTRO_CATEGORIES.find((c) => c.value === category);
  const color = CATEGORY_COLOR[category] || CATEGORY_COLOR.general;
  const isImportant = (score ?? 1) >= 3;

  const itemAnim = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 4 },
        animate: { opacity: 1, y: 0 },
        transition: { delay, duration: 0.2 },
      };

  // Formatear timestamp relativo simple (sin libs externas).
  const relative = timestamp ? formatRelative(timestamp) : "";

  return (
    <motion.div
      {...itemAnim}
      className={`rounded-xl border ${
        isImportant
          ? "border-amber-500/30 bg-amber-500/[0.06]"
          : "border-purple-500/15 bg-[#080E1A]"
      } p-2.5 transition-colors`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold flex items-center gap-1 ${color.bg} ${color.text}`}
        >
          <span aria-hidden="true">{meta?.emoji || "○"}</span>
          {meta?.label || category}
        </span>
        <div className="flex items-center gap-1.5 text-[9px] text-slate-600 shrink-0">
          {isImportant && (
            <span className="text-amber-400" title={`Usada ${score} veces`}>
              ★ {score}×
            </span>
          )}
          {relative && <span>{relative}</span>}
        </div>
      </div>
      <p className="text-[11px] text-slate-200 leading-relaxed break-words whitespace-pre-wrap">
        {content}
      </p>
    </motion.div>
  );
}

function EmptyState({ agentName }: { agentName: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-3 text-center">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-gradient-to-br from-purple-500/10 to-amber-500/10 border border-purple-500/20 mb-3">
        <Brain size={20} className="text-purple-400/70" />
      </div>
      <p className="text-xs font-bold text-slate-300 mb-1">
        {agentName} todavía no recuerda nada
      </p>
      <p className="text-[10px] text-slate-500 leading-relaxed max-w-[200px]">
        Las memorias se acumulan automáticamente cuando el agente detecta info
        clave de la consulta. También puedes agregar manualmente datos arriba.
      </p>
      <div className="mt-3 p-2.5 rounded-lg bg-[#080E1A] border border-purple-500/10 text-[10px] text-slate-400 text-left max-w-[220px]">
        <p className="font-bold text-purple-300 mb-0.5 flex items-center gap-1">
          <AlertCircle size={10} /> Ideas para empezar
        </p>
        <ul className="space-y-0.5 list-disc list-inside marker:text-purple-500/50">
          <li>Datos de tu pareja</li>
          <li>Fechas que repites consultando</li>
          <li>Áreas de tu vida que priorizas</li>
        </ul>
      </div>
    </div>
  );
}

/**
 * Formatea un ISO timestamp como string relativo en español ("hace 3h",
 * "hace 2d", etc.). Para >1 mes mostramos la fecha corta.
 */
function formatRelative(iso: string): string {
  try {
    const then = new Date(iso).getTime();
    const now = Date.now();
    const diffSec = Math.floor((now - then) / 1000);
    if (diffSec < 60) return "ahora";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `${diffH}h`;
    const diffD = Math.floor(diffH / 24);
    if (diffD < 30) return `${diffD}d`;
    return new Date(iso).toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
    });
  } catch {
    return "";
  }
}
