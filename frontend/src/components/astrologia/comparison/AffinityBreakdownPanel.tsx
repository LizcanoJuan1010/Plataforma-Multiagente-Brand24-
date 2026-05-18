"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  X,
  Sparkles,
  Heart,
  MessageCircle,
  Briefcase,
  Shield,
  Flame,
  Sprout,
  Eye,
  Star,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { PairwiseComparison } from "./types";

/**
 * AffinityBreakdownPanel — modal que abre cuando el usuario hace click en
 * el score Discepolo de un par. Muestra 7 áreas de afinidad. Cada área se
 * evalúa BAJO DEMANDA llamando al endpoint `/api/astrology/affinity-area`
 * que invoca al LLM (Eros) y devuelve:
 *   - rating: int 1-5 (estrellas)
 *   - summary: 2-3 frases del porqué del rating
 *   - key_aspects: aspectos cruzados citados
 *
 * DECISIÓN DE DISEÑO: ninguna métrica se calcula en el frontend. Las 7
 * áreas, los planetas que las definen y la descripción están en el
 * frontend solo como UI; el RATING viene 100% de la IA para que coincida
 * con lo que diría el chat de Eros si se le pregunta. Esto evita el bug
 * que el usuario reportó (dashboard decía un %, chat otro).
 *
 * Áreas (planetary domains — espejo del backend):
 *   - Identidad (Sol, Ascendente, MC)
 *   - Emocional (Luna, IC)
 *   - Comunicación (Mercurio)
 *   - Romance / Atracción (Venus + Marte)
 *   - Crecimiento (Júpiter)
 *   - Compromiso (Saturno)
 *   - Transformación / Karma (Plutón, Quirón, Nodos)
 */

interface AffinityBreakdownPanelProps {
  pair: PairwiseComparison;
  /** user_id necesario para que el endpoint pueda leer perfiles natales del storage. */
  userId: string;
  /** subject_ids en el mismo orden que CompareResponse.subjects[] para
   *  resolver subject_id_a / subject_id_b vía pair.a_index / pair.b_index. */
  subjectIds: string[];
  onClose: () => void;
  /** Callback para mandar al chat un prompt de profundización en un área. */
  onAsk?: (prompt: string) => void;
}

type AreaId = "identidad" | "emocional" | "comunicacion" | "romance" | "crecimiento" | "compromiso" | "karma";

const AREAS: ReadonlyArray<{
  id: AreaId;
  label: string;
  sub: string;
  icon: React.ReactNode;
  color: "amber" | "rose" | "cyan" | "pink" | "emerald" | "stone" | "violet";
  whatIs: string; // qué mide
}> = [
  {
    id: "identidad",
    label: "Identidad",
    sub: "Esencia, cómo se ven y proyectan",
    icon: <Eye size={14} />,
    color: "amber",
    whatIs: "Mide qué tan reconocidos se sienten el uno por el otro en su forma de ser. Aspectos entre Soles, Ascendentes y Medios Cielo.",
  },
  {
    id: "emocional",
    label: "Emocional",
    sub: "Hogar, intimidad afectiva",
    icon: <Heart size={14} />,
    color: "rose",
    whatIs: "Sintonía emocional, confort en el día a día y capacidad de construir un refugio íntimo. Aspectos a Luna e Imum Coeli.",
  },
  {
    id: "comunicacion",
    label: "Comunicación",
    sub: "Cómo conversan, debaten y aprenden",
    icon: <MessageCircle size={14} />,
    color: "cyan",
    whatIs: "Facilidad para hablarse, intercambiar ideas y resolver malentendidos. Aspectos de Mercurio.",
  },
  {
    id: "romance",
    label: "Romance / Atracción",
    sub: "Química física y afectiva",
    icon: <Flame size={14} />,
    color: "pink",
    whatIs: "Atracción, deseo, formas de querer y de ser querido. Aspectos entre Venus (afecto) y Marte (deseo).",
  },
  {
    id: "crecimiento",
    label: "Crecimiento",
    sub: "Aprendizaje y expansión juntos",
    icon: <Sprout size={14} />,
    color: "emerald",
    whatIs: "Qué tanto se ayudan a crecer, aprender y salir de zonas de confort. Aspectos de Júpiter.",
  },
  {
    id: "compromiso",
    label: "Compromiso",
    sub: "Durabilidad y estructura",
    icon: <Shield size={14} />,
    color: "stone",
    whatIs: "Capacidad de sostener el vínculo en el tiempo, asumir responsabilidades y construir estructura. Aspectos de Saturno.",
  },
  {
    id: "karma",
    label: "Transformación",
    sub: "Cambio profundo / karma",
    icon: <Briefcase size={14} />,
    color: "violet",
    whatIs: "Qué tan profundamente los transforma este vínculo. Aspectos a Plutón, Quirón y los Nodos Lunares.",
  },
] as const;

const COLOR_STYLES: Record<string, { border: string; bg: string; text: string; star: string }> = {
  amber: { border: "border-amber-500/30", bg: "bg-amber-500/[0.07]", text: "text-amber-300", star: "fill-amber-400 text-amber-400" },
  rose: { border: "border-rose-500/30", bg: "bg-rose-500/[0.07]", text: "text-rose-300", star: "fill-rose-400 text-rose-400" },
  cyan: { border: "border-cyan-500/30", bg: "bg-cyan-500/[0.07]", text: "text-cyan-300", star: "fill-cyan-400 text-cyan-400" },
  pink: { border: "border-pink-500/30", bg: "bg-pink-500/[0.07]", text: "text-pink-300", star: "fill-pink-400 text-pink-400" },
  emerald: { border: "border-emerald-500/30", bg: "bg-emerald-500/[0.07]", text: "text-emerald-300", star: "fill-emerald-400 text-emerald-400" },
  stone: { border: "border-stone-500/30", bg: "bg-stone-500/[0.07]", text: "text-stone-300", star: "fill-stone-300 text-stone-300" },
  violet: { border: "border-violet-500/30", bg: "bg-violet-500/[0.07]", text: "text-violet-300", star: "fill-violet-400 text-violet-400" },
};

// Estado por área (lazy): not_loaded → loading → ready | error
interface AreaResult {
  rating: number;       // 1-5
  summary: string;
  key_aspects: string[];
}
type AreaState =
  | { kind: "not_loaded" }
  | { kind: "loading" }
  | { kind: "ready"; data: AreaResult }
  | { kind: "error"; message: string };

export function AffinityBreakdownPanel({
  pair,
  userId,
  subjectIds,
  onClose,
  onAsk,
}: AffinityBreakdownPanelProps) {
  const prefersReduced = useReducedMotion();
  const [results, setResults] = useState<Record<AreaId, AreaState>>(() => {
    const init = {} as Record<AreaId, AreaState>;
    for (const area of AREAS) init[area.id] = { kind: "not_loaded" };
    return init;
  });

  const sid_a = subjectIds[pair.a_index];
  const sid_b = subjectIds[pair.b_index];

  // Llama al backend que pide al LLM la calificación + explicación de un área.
  // Cachea el resultado en estado local del modal — al cerrar/reabrir se pierde
  // (intencional: el usuario puede querer refrescar la respuesta).
  const evaluateArea = async (areaId: AreaId) => {
    if (!sid_a || !sid_b) {
      setResults((prev) => ({
        ...prev,
        [areaId]: { kind: "error", message: "subject_ids no resueltos" },
      }));
      return;
    }
    setResults((prev) => ({ ...prev, [areaId]: { kind: "loading" } }));
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/astrology/affinity-area`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          subject_id_a: sid_a,
          subject_id_b: sid_b,
          area: areaId,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const j = await res.json();
      setResults((prev) => ({
        ...prev,
        [areaId]: {
          kind: "ready",
          data: {
            rating: Number(j.rating) || 0,
            summary: String(j.summary || ""),
            key_aspects: Array.isArray(j.key_aspects) ? j.key_aspects.map(String) : [],
          },
        },
      }));
    } catch (e) {
      setResults((prev) => ({
        ...prev,
        [areaId]: {
          kind: "error",
          message: e instanceof Error ? e.message : "Error inesperado",
        },
      }));
    }
  };

  const overlayAnim = prefersReduced
    ? {}
    : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
  const cardAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.97 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 12, scale: 0.97 },
        transition: { duration: 0.25 },
      };

  return (
    <motion.div
      {...overlayAnim}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div className="min-h-full flex items-start sm:items-center justify-center px-3 py-6">
        <motion.div
          {...cardAnim}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-3xl rounded-2xl border border-purple-500/30 bg-[#0B1120] shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-purple-500/15">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80 mb-0.5">
                Afinidad por área
              </p>
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                {pair.a_name} <span className="text-purple-400 mx-1">↔</span> {pair.b_name}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Score Discepolo total:{" "}
                <span className="text-amber-300 font-bold">
                  {pair.score.score_value ?? 0}/30
                </span>{" "}
                · Click en cada área para que Eros la evalúe.
              </p>
            </div>
            <button
              onClick={onClose}
              className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          {/* Cuerpo: 7 áreas */}
          <div className="p-4 space-y-2.5 max-h-[70vh] overflow-y-auto">
            {AREAS.map((area) => (
              <AreaRow
                key={area.id}
                area={area}
                state={results[area.id]}
                onEvaluate={() => evaluateArea(area.id)}
                onAsk={onAsk}
                a_name={pair.a_name}
                b_name={pair.b_name}
                onClose={onClose}
              />
            ))}
          </div>

          {/* Pie */}
          <div className="px-5 py-3 border-t border-purple-500/15 text-[10px] text-slate-500 leading-relaxed">
            <strong className="text-purple-300">¿Cómo funciona?</strong>{" "}
            Eros (el agente de sinastria) calcula cada rating en vivo cuando
            tu haces click. Ve los aspectos cruzados reales entre las dos
            cartas y los pondera segun su naturaleza astrologica. La respuesta
            que ves acá es la misma que daría en el chat — sin formulas
            inventadas, sin numeros parametrizados.
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

function AreaRow({
  area,
  state,
  onEvaluate,
  onAsk,
  a_name,
  b_name,
  onClose,
}: {
  area: (typeof AREAS)[number];
  state: AreaState;
  onEvaluate: () => void;
  onAsk?: (prompt: string) => void;
  a_name: string;
  b_name: string;
  onClose: () => void;
}) {
  const styles = COLOR_STYLES[area.color];
  const isLoading = state.kind === "loading";
  const isReady = state.kind === "ready";
  const isError = state.kind === "error";

  const handleAskInChat = () => {
    if (!onAsk) return;
    let suffix = "";
    if (isReady && state.data.summary) {
      suffix = ` Tu evaluación previa fue ${state.data.rating}/5: "${state.data.summary}". Quiero más profundidad: dame contexto histórico-cultural sobre este aspecto y consejos concretos.`;
    }
    onAsk(
      `Sobre el área de ${area.label.toLowerCase()} entre ${a_name} y ${b_name}, profundiza con interpretación detallada.${suffix}`,
    );
    onClose();
  };

  return (
    <div
      className={`rounded-xl border ${styles.border} ${styles.bg} p-3 transition-colors`}
    >
      <div className="flex items-start gap-3">
        <span className={`${styles.text} shrink-0 mt-0.5`}>{area.icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <h4 className="text-sm font-bold text-white">{area.label}</h4>
            {/* Estrellas */}
            <div className="flex items-baseline gap-0.5 shrink-0">
              {isReady ? (
                <StarRow rating={state.data.rating} starClass={styles.star} />
              ) : (
                <span className="text-[10px] text-slate-500 italic">
                  {isLoading ? "calculando…" : "sin calcular"}
                </span>
              )}
            </div>
          </div>
          <p className="text-[10px] text-slate-500 leading-tight mb-2">
            {area.sub}
          </p>

          {/* Estado: not_loaded → botón evaluar */}
          {state.kind === "not_loaded" && (
            <div className="flex items-center justify-between gap-2 mt-2">
              <p className="text-[11px] text-slate-400 leading-snug">
                {area.whatIs}
              </p>
              <button
                onClick={onEvaluate}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 hover:text-amber-200 transition-colors`}
              >
                <Sparkles size={11} />
                Evaluar con Eros
              </button>
            </div>
          )}

          {/* Estado: loading */}
          {state.kind === "loading" && (
            <div className="flex items-center gap-2 mt-2 py-2 px-3 rounded-lg bg-purple-500/[0.05] border border-purple-500/15">
              <Loader2 size={12} className="animate-spin text-purple-300" />
              <p className="text-[11px] text-purple-200">
                Eros está leyendo los aspectos cruzados…
              </p>
            </div>
          )}

          {/* Estado: ready */}
          {state.kind === "ready" && (
            <div className="mt-2 space-y-2">
              <p className="text-[12px] text-slate-200 leading-relaxed">
                {state.data.summary}
              </p>
              {state.data.key_aspects.length > 0 && (
                <ul className="space-y-0.5 pl-1">
                  {state.data.key_aspects.map((k, i) => (
                    <li
                      key={i}
                      className="text-[10px] text-slate-500 flex items-baseline gap-1.5"
                    >
                      <span className={styles.text}>·</span>
                      <span>{k}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex items-center gap-2 pt-1">
                {onAsk && (
                  <button
                    onClick={handleAskInChat}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold ${styles.text} bg-white/[0.03] hover:bg-white/[0.07] transition-colors`}
                  >
                    <Sparkles size={9} />
                    Profundizar en el chat
                  </button>
                )}
                <button
                  onClick={onEvaluate}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold text-slate-400 hover:text-slate-200 bg-white/[0.03] hover:bg-white/[0.07] transition-colors"
                  title="Recalcular este área (Eros vuelve a leer)"
                >
                  <RefreshCw size={9} />
                  Re-evaluar
                </button>
              </div>
            </div>
          )}

          {/* Estado: error */}
          {state.kind === "error" && (
            <div className="mt-2 py-2 px-3 rounded-lg bg-rose-500/[0.07] border border-rose-500/25 flex items-start gap-2">
              <AlertCircle size={12} className="text-rose-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] text-rose-200">
                  Eros no pudo evaluar: {state.message}
                </p>
                <button
                  onClick={onEvaluate}
                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-rose-300 hover:text-rose-100"
                >
                  <RefreshCw size={9} />
                  Reintentar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StarRow({ rating, starClass }: { rating: number; starClass: string }) {
  // Capeamos a 1-5 (el backend ya lo hace pero defensivo).
  const safe = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <div className="flex items-center gap-0.5" aria-label={`${safe} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={12}
          className={i <= safe ? starClass : "text-slate-700"}
          strokeWidth={1.5}
        />
      ))}
      <span className="ml-1.5 text-[10px] font-mono text-slate-400">{safe}/5</span>
    </div>
  );
}
