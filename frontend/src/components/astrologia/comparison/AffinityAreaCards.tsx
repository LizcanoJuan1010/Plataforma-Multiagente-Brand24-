"use client";

import { useEffect, useState, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Eye,
  Heart,
  MessageCircle,
  Flame,
  Sprout,
  Shield,
  Briefcase,
  Star,
  Loader2,
  RefreshCw,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { PairwiseComparison } from "./types";
import type { RelationshipAnalysisType } from "./MultiSubjectSelectorModal";

/**
 * AffinityAreaCards — cards en el Resumen de la comparación que la IA
 * (Eros) calcula automáticamente al montar la vista.
 *
 * Diseño:
 *  - Cuando el usuario escogió un tipo de relación (amoroso/negocios/...),
 *    sabemos qué áreas son relevantes (RELATIONSHIP_TYPE_TO_AREAS).
 *  - Para cada par del compareData y cada área relevante, disparamos
 *    /api/astrology/affinity-area al montar.
 *  - Cada card muestra estrellas 1-5 + summary AI-generado.
 *  - El usuario NO calcula nada — todo viene del LLM, igual que diría el
 *    chat de Eros.
 *
 * Performance: las llamadas se hacen en serie por par+area para no saturar
 * la API. Con N=2 sujetos y 3 áreas (amoroso típico) = 3 llamadas ~2-4s
 * cada una. Pueden tardar ~10s en total — mostramos spinners individuales
 * para que el user vea progreso.
 */

type AreaId =
  | "identidad"
  | "emocional"
  | "comunicacion"
  | "romance"
  | "crecimiento"
  | "compromiso"
  | "karma";

const AREA_META: Record<
  AreaId,
  {
    label: string;
    icon: React.ReactNode;
    color: "amber" | "rose" | "cyan" | "pink" | "emerald" | "stone" | "violet";
    short: string; // descripción corta para subtitle
  }
> = {
  identidad: { label: "Identidad", icon: <Eye size={14} />, color: "amber", short: "Esencia, cómo se ven" },
  emocional: { label: "Emocional", icon: <Heart size={14} />, color: "rose", short: "Hogar, intimidad" },
  comunicacion: { label: "Comunicación", icon: <MessageCircle size={14} />, color: "cyan", short: "Cómo dialogan" },
  romance: { label: "Romance", icon: <Flame size={14} />, color: "pink", short: "Química, atracción" },
  crecimiento: { label: "Crecimiento", icon: <Sprout size={14} />, color: "emerald", short: "Expansión juntos" },
  compromiso: { label: "Compromiso", icon: <Shield size={14} />, color: "stone", short: "Estructura, durabilidad" },
  karma: { label: "Transformación", icon: <Briefcase size={14} />, color: "violet", short: "Cambio profundo / karma" },
};

const COLOR_STYLES: Record<string, { border: string; bg: string; text: string; star: string }> = {
  amber: { border: "border-amber-500/30", bg: "bg-amber-500/[0.07]", text: "text-amber-300", star: "fill-amber-400 text-amber-400" },
  rose: { border: "border-rose-500/30", bg: "bg-rose-500/[0.07]", text: "text-rose-300", star: "fill-rose-400 text-rose-400" },
  cyan: { border: "border-cyan-500/30", bg: "bg-cyan-500/[0.07]", text: "text-cyan-300", star: "fill-cyan-400 text-cyan-400" },
  pink: { border: "border-pink-500/30", bg: "bg-pink-500/[0.07]", text: "text-pink-300", star: "fill-pink-400 text-pink-400" },
  emerald: { border: "border-emerald-500/30", bg: "bg-emerald-500/[0.07]", text: "text-emerald-300", star: "fill-emerald-400 text-emerald-400" },
  stone: { border: "border-stone-500/30", bg: "bg-stone-500/[0.07]", text: "text-stone-300", star: "fill-stone-300 text-stone-300" },
  violet: { border: "border-violet-500/30", bg: "bg-violet-500/[0.07]", text: "text-violet-300", star: "fill-violet-400 text-violet-400" },
};

/**
 * Mapeo de tipo de relación → áreas relevantes a evaluar automáticamente.
 * Cada lista está ordenada por relevancia (las primeras son las que mas
 * importan a ese tipo de vínculo).
 *
 * Filosofía: para no saturar (7 áreas × N pares = muchas llamadas), elegimos
 * 3-4 áreas por tipo. El usuario puede pedir el resto a mano en el modal
 * de detalle (AffinityBreakdownPanel sigue disponible).
 */
const RELATIONSHIP_TYPE_TO_AREAS: Record<RelationshipAnalysisType, AreaId[]> = {
  general: ["identidad", "emocional", "comunicacion", "romance"],
  amoroso: ["romance", "emocional", "comunicacion", "compromiso"],
  familiar: ["emocional", "identidad", "compromiso", "karma"],
  amistad: ["comunicacion", "crecimiento", "identidad"],
  negocios: ["comunicacion", "compromiso", "crecimiento", "identidad"],
  karmico: ["karma", "identidad", "emocional"],
};

interface AreaResult {
  rating: number;
  summary: string;
  key_aspects: string[];
}
type AreaState =
  | { kind: "loading" }
  | { kind: "ready"; data: AreaResult }
  | { kind: "error"; message: string };

// Key compuesto: "{pairKey}::{areaId}"
type CellKey = string;
const cellKey = (pairKey: string, area: AreaId): CellKey => `${pairKey}::${area}`;
const pairKey = (a_index: number, b_index: number) => `${a_index}-${b_index}`;

interface AffinityAreaCardsProps {
  pairs: PairwiseComparison[];
  userId: string;
  subjectIds: string[];
  analysisType: RelationshipAnalysisType;
  onAskAgent?: (prompt: string) => void;
}

export function AffinityAreaCards({
  pairs,
  userId,
  subjectIds,
  analysisType,
  onAskAgent,
}: AffinityAreaCardsProps) {
  const prefersReduced = useReducedMotion();
  const [results, setResults] = useState<Record<CellKey, AreaState>>({});
  // Ref para que el efecto de auto-eval solo dispare 1 vez por (pairs, type, subjects).
  // Si tipo o subjects cambian, refire.
  const lastSignature = useRef<string | null>(null);

  const areasToEvaluate = RELATIONSHIP_TYPE_TO_AREAS[analysisType] || RELATIONSHIP_TYPE_TO_AREAS.general;

  // Auto-eval al montar / al cambiar analysisType. En serie para no
  // saturar la API.
  useEffect(() => {
    const signature = `${analysisType}|${subjectIds.join(",")}|${pairs.map((p) => pairKey(p.a_index, p.b_index)).join("|")}`;
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;

    let cancelled = false;

    const run = async () => {
      // Inicializamos todos en loading antes de empezar para que el usuario
      // vea spinners desde el primer instante.
      const initialLoading: Record<CellKey, AreaState> = {};
      for (const pair of pairs) {
        for (const area of areasToEvaluate) {
          initialLoading[cellKey(pairKey(pair.a_index, pair.b_index), area)] = { kind: "loading" };
        }
      }
      setResults(initialLoading);

      for (const pair of pairs) {
        const sid_a = subjectIds[pair.a_index];
        const sid_b = subjectIds[pair.b_index];
        if (!sid_a || !sid_b) continue;
        for (const area of areasToEvaluate) {
          if (cancelled) return;
          const key = cellKey(pairKey(pair.a_index, pair.b_index), area);
          try {
            const res = await fetch(`${getSSEBaseUrl()}/api/astrology/affinity-area`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                user_id: userId,
                subject_id_a: sid_a,
                subject_id_b: sid_b,
                area,
              }),
            });
            if (!res.ok) {
              const err = await res.json().catch(() => ({}));
              throw new Error(err?.error || `HTTP ${res.status}`);
            }
            const j = await res.json();
            if (cancelled) return;
            setResults((prev) => ({
              ...prev,
              [key]: {
                kind: "ready",
                data: {
                  rating: Number(j.rating) || 0,
                  summary: String(j.summary || ""),
                  key_aspects: Array.isArray(j.key_aspects) ? j.key_aspects.map(String) : [],
                },
              },
            }));
          } catch (e) {
            if (cancelled) return;
            setResults((prev) => ({
              ...prev,
              [key]: {
                kind: "error",
                message: e instanceof Error ? e.message : "Error",
              },
            }));
          }
        }
      }
    };
    run();

    return () => {
      cancelled = true;
    };
    // analysisType y subjectIds son el sigil del cambio. pairs cambia con los
    // mismos subjectIds (mismo orden) así que no hace falta tracking extra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisType, subjectIds.join(","), pairs.length]);

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3 },
      };

  if (pairs.length === 0) return null;

  const retryCell = async (pair: PairwiseComparison, area: AreaId) => {
    const key = cellKey(pairKey(pair.a_index, pair.b_index), area);
    setResults((prev) => ({ ...prev, [key]: { kind: "loading" } }));
    const sid_a = subjectIds[pair.a_index];
    const sid_b = subjectIds[pair.b_index];
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/astrology/affinity-area`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          subject_id_a: sid_a,
          subject_id_b: sid_b,
          area,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `HTTP ${res.status}`);
      }
      const j = await res.json();
      setResults((prev) => ({
        ...prev,
        [key]: {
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
        [key]: { kind: "error", message: e instanceof Error ? e.message : "Error" },
      }));
    }
  };

  return (
    <motion.section {...motionProps} className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80">
            Áreas evaluadas para {ANALYSIS_LABEL[analysisType]}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Eros calcula cada rating en vivo leyendo los aspectos cruzados reales.
          </p>
        </div>
      </div>

      {pairs.map((pair) => (
        <div
          key={pairKey(pair.a_index, pair.b_index)}
          className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.05] to-amber-500/[0.02] p-3 sm:p-4"
        >
          {pairs.length > 1 && (
            <div className="flex items-baseline gap-2 mb-3">
              <p className="text-sm font-bold text-white">
                {pair.a_name} <span className="text-purple-400 mx-0.5">↔</span> {pair.b_name}
              </p>
              <p className="text-[10px] text-slate-500">
                · Discepolo {pair.score.score_value ?? 0}/30
              </p>
            </div>
          )}
          <div
            className={`grid grid-cols-1 ${
              areasToEvaluate.length >= 2 ? "sm:grid-cols-2" : ""
            } ${areasToEvaluate.length >= 3 ? "lg:grid-cols-3" : ""} gap-3`}
          >
            {areasToEvaluate.map((area) => {
              const key = cellKey(pairKey(pair.a_index, pair.b_index), area);
              const state = results[key] || ({ kind: "loading" } as AreaState);
              return (
                <AreaCell
                  key={area}
                  area={area}
                  state={state}
                  pair={pair}
                  onAskAgent={onAskAgent}
                  onRetry={() => retryCell(pair, area)}
                />
              );
            })}
          </div>
        </div>
      ))}
    </motion.section>
  );
}

const ANALYSIS_LABEL: Record<RelationshipAnalysisType, string> = {
  general: "análisis general",
  amoroso: "vínculo amoroso",
  familiar: "vínculo familiar",
  amistad: "amistad",
  negocios: "compatibilidad para negocios",
  karmico: "vínculo kármico",
};

function AreaCell({
  area,
  state,
  pair,
  onAskAgent,
  onRetry,
}: {
  area: AreaId;
  state: AreaState;
  pair: PairwiseComparison;
  onAskAgent?: (prompt: string) => void;
  onRetry: () => void;
}) {
  const meta = AREA_META[area];
  const styles = COLOR_STYLES[meta.color];

  const handleAsk = () => {
    if (!onAskAgent) return;
    let suffix = "";
    if (state.kind === "ready") {
      suffix = ` Eros me dio ${state.data.rating}/5 con esta explicación: "${state.data.summary}". Profundiza con contexto extra y consejos concretos.`;
    }
    onAskAgent(
      `Sobre el área de ${meta.label.toLowerCase()} entre ${pair.a_name} y ${pair.b_name}.${suffix}`,
    );
  };

  return (
    <div
      className={`rounded-2xl border-2 ${styles.border} ${styles.bg} p-4 flex flex-col gap-3`}
    >
      {/* ESTRELLAS — el elemento visual MÁS GRANDE de la card */}
      {state.kind === "ready" && (
        <div className="flex items-center justify-center pt-1 pb-2">
          <BigStarRow rating={state.data.rating} starClass={styles.star} />
        </div>
      )}

      {state.kind === "loading" && (
        <div className="flex flex-col items-center justify-center py-4 gap-2">
          <Loader2 size={24} className={`${styles.text} animate-spin`} />
          <p className="text-[11px] text-slate-400">Eros está leyendo…</p>
        </div>
      )}

      {state.kind === "error" && (
        <div className="flex flex-col items-center gap-1.5 py-3">
          <AlertCircle size={20} className="text-rose-300" />
          <p className="text-[11px] text-rose-200 text-center">
            No se pudo: {state.message}
          </p>
        </div>
      )}

      {/* TÍTULO — segundo nivel jerárquico */}
      <div className="text-center">
        <div className={`flex items-center justify-center gap-1.5 ${styles.text}`}>
          {meta.icon}
          <h4 className="text-base font-bold text-white">{meta.label}</h4>
        </div>
        <p className="text-[10px] text-slate-500 mt-0.5">{meta.short}</p>
      </div>

      {/* DESCRIPCIÓN — la explicación */}
      {state.kind === "ready" && (
        <p className="text-[12px] text-slate-200 leading-relaxed text-center px-1">
          {state.data.summary}
        </p>
      )}

      {/* BOTÓN PROFUNDIZAR — grande, destacado */}
      {state.kind === "ready" && onAskAgent && (
        <button
          onClick={handleAsk}
          className={`mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-r ${
            meta.color === "amber" ? "from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400" :
            meta.color === "rose" ? "from-rose-500 to-pink-500 hover:from-rose-400 hover:to-pink-400" :
            meta.color === "cyan" ? "from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400" :
            meta.color === "pink" ? "from-pink-500 to-rose-500 hover:from-pink-400 hover:to-rose-400" :
            meta.color === "emerald" ? "from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400" :
            meta.color === "stone" ? "from-stone-500 to-slate-500 hover:from-stone-400 hover:to-slate-400" :
            "from-violet-500 to-purple-500 hover:from-violet-400 hover:to-purple-400"
          } transition-colors shadow-lg shadow-black/20`}
        >
          <Sparkles size={14} />
          Profundizar con Eros
        </button>
      )}

      {/* Botón retry — pequeño y secundario */}
      {(state.kind === "ready" || state.kind === "error") && (
        <button
          onClick={onRetry}
          className="self-center inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold text-slate-400 hover:text-slate-200 transition-colors"
          title="Re-evaluar con Eros"
        >
          <RefreshCw size={10} />
          Re-evaluar
        </button>
      )}
    </div>
  );
}

function BigStarRow({ rating, starClass }: { rating: number; starClass: string }) {
  const safe = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <div className="flex items-center gap-1" aria-label={`${safe} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={28}
          className={i <= safe ? starClass : "text-slate-700/50"}
          strokeWidth={1.5}
        />
      ))}
    </div>
  );
}

