/* ================================================================
   PGN — Escala semántica de ejecución presupuestal (heatmap)
   ----------------------------------------------------------------
   Misma convención usada en BudgetExecutionPanel / PgnOverview /
   PgnSectores para mantener coherencia visual en todo el sistema:
     · < 5%   → estancada  (cian)
     · 5–85%  → normal      (esmeralda)
     · > 85%  → acelerada   (rojo)
   ================================================================ */

export type ExecState = "estancada" | "normal" | "acelerada";

export interface ExecMeta {
  state: ExecState;
  /** Color sólido (relleno de barras / nodos). */
  color: string;
  /** Clase de texto tailwind equivalente. */
  textClass: string;
  /** Etiqueta legible. */
  label: string;
}

const EXEC: Record<ExecState, ExecMeta> = {
  estancada: { state: "estancada", color: "#0891b2", textClass: "text-cyan-400", label: "Estancada (<5%)" },
  normal: { state: "normal", color: "#10b981", textClass: "text-emerald-400", label: "Normal (5–85%)" },
  acelerada: { state: "acelerada", color: "#dc2626", textClass: "text-red-400", label: "Acelerada (>85%)" },
};

export function execState(ejecucionPct: number | null | undefined): ExecState {
  const n = Number(ejecucionPct ?? 0);
  if (n > 85) return "acelerada";
  if (n < 5) return "estancada";
  return "normal";
}

export function execMeta(ejecucionPct: number | null | undefined): ExecMeta {
  return EXEC[execState(ejecucionPct)];
}

/** Color sólido del heatmap por % de ejecución. */
export function budgetColor(ejecucionPct: number | null | undefined): string {
  return execMeta(ejecucionPct).color;
}

/**
 * Variante de relleno con opacidad modulada por tamaño relativo (0..1),
 * para que el treemap respire: bloques grandes más saturados.
 */
export function budgetFill(ejecucionPct: number | null | undefined, weight = 1): string {
  const base = budgetColor(ejecucionPct);
  const alpha = Math.round(Math.min(1, Math.max(0.45, 0.45 + weight * 0.55)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${base}${alpha}`;
}

/** Entradas de leyenda en orden de lectura. */
export const EXEC_LEGEND: ExecMeta[] = [EXEC.normal, EXEC.acelerada, EXEC.estancada];
