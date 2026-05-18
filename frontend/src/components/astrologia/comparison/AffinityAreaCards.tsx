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
  Sparkles,
  ArrowRight,
  MessageSquareText,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { PairwiseComparison } from "./types";
import type { RelationshipAnalysisType } from "./MultiSubjectSelectorModal";

/**
 * AffinityAreaCards — cards de afinidad por área en el Resumen de la
 * comparación. Diseño chat-céntrico:
 *
 * - Si tipo === "general": NO cards. UN solo CTA grande que dice
 *   "Descubrí cada área hablando con Eros" y lleva al chat con el
 *   prompt prearmado. Razón: 7 áreas evaluadas en serie son ~30s de
 *   carga y muchas veces fallan parcialmente. El chat es mejor para
 *   exploración guiada por el usuario.
 *
 * - Si tipo específico (amoroso/familiar/etc.): se evalúan SOLO las
 *   2 áreas más relevantes para ese tipo (no 4 como antes). Cada card
 *   muestra estrellas grandes + título + descripción AI. Luego, abajo,
 *   UN BOTÓN GRANDE UNIFICADO "Profundizar con Eros en este vínculo"
 *   que arma un prompt holístico.
 *
 * - Errores: si una card falla, no muestra "no se pudo". Muestra un
 *   estado neutro "Esta área se explora mejor con el chat" y deja que
 *   el botón unificado haga el trabajo. NUNCA se ve un error que
 *   bloquee al usuario.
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
    short: string;
  }
> = {
  identidad: { label: "Identidad", icon: <Eye size={16} />, color: "amber", short: "Esencia, cómo se ven" },
  emocional: { label: "Emocional", icon: <Heart size={16} />, color: "rose", short: "Hogar, intimidad" },
  comunicacion: { label: "Comunicación", icon: <MessageCircle size={16} />, color: "cyan", short: "Cómo dialogan" },
  romance: { label: "Romance", icon: <Flame size={16} />, color: "pink", short: "Química, atracción" },
  crecimiento: { label: "Crecimiento", icon: <Sprout size={16} />, color: "emerald", short: "Expansión juntos" },
  compromiso: { label: "Compromiso", icon: <Shield size={16} />, color: "stone", short: "Estructura, durabilidad" },
  karma: { label: "Transformación", icon: <Briefcase size={16} />, color: "violet", short: "Cambio profundo / karma" },
};

const COLOR_STYLES: Record<
  string,
  { border: string; bg: string; text: string; star: string; gradient: string }
> = {
  amber: {
    border: "border-amber-500/30",
    bg: "bg-amber-500/[0.07]",
    text: "text-amber-300",
    star: "fill-amber-400 text-amber-400",
    gradient: "from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400",
  },
  rose: {
    border: "border-rose-500/30",
    bg: "bg-rose-500/[0.07]",
    text: "text-rose-300",
    star: "fill-rose-400 text-rose-400",
    gradient: "from-rose-500 to-pink-500 hover:from-rose-400 hover:to-pink-400",
  },
  cyan: {
    border: "border-cyan-500/30",
    bg: "bg-cyan-500/[0.07]",
    text: "text-cyan-300",
    star: "fill-cyan-400 text-cyan-400",
    gradient: "from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400",
  },
  pink: {
    border: "border-pink-500/30",
    bg: "bg-pink-500/[0.07]",
    text: "text-pink-300",
    star: "fill-pink-400 text-pink-400",
    gradient: "from-pink-500 to-rose-500 hover:from-pink-400 hover:to-rose-400",
  },
  emerald: {
    border: "border-emerald-500/30",
    bg: "bg-emerald-500/[0.07]",
    text: "text-emerald-300",
    star: "fill-emerald-400 text-emerald-400",
    gradient: "from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400",
  },
  stone: {
    border: "border-stone-500/30",
    bg: "bg-stone-500/[0.07]",
    text: "text-stone-300",
    star: "fill-stone-300 text-stone-300",
    gradient: "from-stone-500 to-slate-500 hover:from-stone-400 hover:to-slate-400",
  },
  violet: {
    border: "border-violet-500/30",
    bg: "bg-violet-500/[0.07]",
    text: "text-violet-300",
    star: "fill-violet-400 text-violet-400",
    gradient: "from-violet-500 to-purple-500 hover:from-violet-400 hover:to-purple-400",
  },
};

// Tipo → 2 áreas más relevantes (las primeras son las más importantes
// para ese vínculo).
const RELATIONSHIP_TYPE_TO_AREAS: Record<RelationshipAnalysisType, AreaId[]> = {
  general: [], // no se usa (mostramos solo el CTA grande)
  amoroso: ["romance", "emocional"],
  familiar: ["emocional", "compromiso"],
  amistad: ["comunicacion", "crecimiento"],
  negocios: ["compromiso", "comunicacion"],
  karmico: ["karma", "emocional"],
};

const ANALYSIS_LABEL: Record<RelationshipAnalysisType, string> = {
  general: "análisis general",
  amoroso: "vínculo amoroso",
  familiar: "vínculo familiar",
  amistad: "amistad",
  negocios: "compatibilidad para negocios",
  karmico: "vínculo kármico",
};

interface AreaResult {
  rating: number;
  summary: string;
  key_aspects: string[];
}
type AreaState =
  | { kind: "loading" }
  | { kind: "ready"; data: AreaResult }
  | { kind: "fallback" }; // sin error visible — el chat se encarga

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
  const lastSignature = useRef<string | null>(null);

  const areasToEvaluate = RELATIONSHIP_TYPE_TO_AREAS[analysisType] || [];
  const isGeneral = analysisType === "general";

  // Auto-eval: solo si NO es general (general muestra solo el CTA).
  useEffect(() => {
    if (isGeneral) return;
    const signature = `${analysisType}|${subjectIds.join(",")}|${pairs.map((p) => pairKey(p.a_index, p.b_index)).join("|")}`;
    if (lastSignature.current === signature) return;
    lastSignature.current = signature;
    let cancelled = false;

    const initialLoading: Record<CellKey, AreaState> = {};
    for (const pair of pairs) {
      for (const area of areasToEvaluate) {
        initialLoading[cellKey(pairKey(pair.a_index, pair.b_index), area)] = { kind: "loading" };
      }
    }
    setResults(initialLoading);

    const run = async () => {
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
              if (cancelled) return;
              setResults((prev) => ({ ...prev, [key]: { kind: "fallback" } }));
              continue;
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
          } catch {
            if (cancelled) return;
            setResults((prev) => ({ ...prev, [key]: { kind: "fallback" } }));
          }
        }
      }
    };
    run();
    return () => {
      cancelled = true;
    };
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

  // ───── MODO GENERAL: solo CTA grande ─────
  if (isGeneral) {
    return (
      <motion.section {...motionProps} className="space-y-3">
        {pairs.map((pair) => (
          <GeneralBigCTA
            key={pairKey(pair.a_index, pair.b_index)}
            pair={pair}
            onAskAgent={onAskAgent}
          />
        ))}
      </motion.section>
    );
  }

  // ───── MODO ESPECÍFICO: 2 cards + CTA unificado ─────
  return (
    <motion.section {...motionProps} className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80">
            Áreas clave del {ANALYSIS_LABEL[analysisType]}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Eros las evalúa leyendo los aspectos cruzados reales.
          </p>
        </div>
      </div>

      {pairs.map((pair) => (
        <div
          key={pairKey(pair.a_index, pair.b_index)}
          className="space-y-3"
        >
          {pairs.length > 1 && (
            <p className="text-sm font-bold text-white">
              {pair.a_name} <span className="text-purple-400 mx-0.5">↔</span> {pair.b_name}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {areasToEvaluate.map((area) => {
              const key = cellKey(pairKey(pair.a_index, pair.b_index), area);
              const state = results[key] || ({ kind: "loading" } as AreaState);
              return (
                <AreaCell key={area} area={area} state={state} pair={pair} onAskAgent={onAskAgent} />
              );
            })}
          </div>
          {/* CTA UNIFICADO grande para profundizar todo el vínculo */}
          <UnifiedExploreCTA
            pair={pair}
            analysisType={analysisType}
            onAskAgent={onAskAgent}
          />
        </div>
      ))}
    </motion.section>
  );
}

// ─── Card de área individual ───

function AreaCell({
  area,
  state,
  pair,
  onAskAgent,
}: {
  area: AreaId;
  state: AreaState;
  pair: PairwiseComparison;
  onAskAgent?: (prompt: string) => void;
}) {
  const meta = AREA_META[area];
  const styles = COLOR_STYLES[meta.color];

  return (
    <div
      className={`rounded-2xl border-2 ${styles.border} ${styles.bg} p-4 flex flex-col gap-3`}
    >
      {/* ESTRELLAS — dominantes */}
      {state.kind === "ready" && (
        <div className="flex items-center justify-center pt-2 pb-1">
          <BigStarRow rating={state.data.rating} starClass={styles.star} />
        </div>
      )}

      {state.kind === "loading" && (
        <div className="flex flex-col items-center justify-center py-5 gap-2">
          <Loader2 size={26} className={`${styles.text} animate-spin`} />
          <p className="text-[11px] text-slate-400">Eros está leyendo…</p>
        </div>
      )}

      {state.kind === "fallback" && (
        // Sin "no se pudo" — solo un placeholder neutro. El CTA unificado
        // de abajo se encarga de explicar todo via chat.
        <div className="flex items-center justify-center gap-2 py-5 text-slate-500">
          <MessageSquareText size={20} />
          <p className="text-[11px] text-center">
            Lo exploramos mejor en el chat
          </p>
        </div>
      )}

      {/* TÍTULO */}
      <div className="text-center">
        <div className={`flex items-center justify-center gap-1.5 ${styles.text}`}>
          {meta.icon}
          <h4 className="text-base font-bold text-white">{meta.label}</h4>
        </div>
        <p className="text-[10px] text-slate-500 mt-0.5">{meta.short}</p>
      </div>

      {/* DESCRIPCIÓN */}
      {state.kind === "ready" && (
        <p className="text-[12px] text-slate-200 leading-relaxed text-center px-1">
          {state.data.summary}
        </p>
      )}

      {/* Mini-CTA al chat — solo si la card tiene rating válido. El CTA
          grande de abajo es siempre la opción principal. */}
      {state.kind === "ready" && onAskAgent && (
        <button
          onClick={() =>
            onAskAgent(
              `Sobre el área de ${meta.label.toLowerCase()} entre ${pair.a_name} y ${pair.b_name}, Eros me dio ${state.data.rating}/5 con esta explicación: "${state.data.summary}". Quiero más profundidad: contexto, ejemplos concretos y consejos.`,
            )
          }
          className={`mt-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold ${styles.text} bg-white/[0.04] hover:bg-white/[0.08] transition-colors self-center`}
        >
          <Sparkles size={11} />
          Ver más
        </button>
      )}
    </div>
  );
}

// ─── CTA grande unificado (modo tipo específico) ───

function UnifiedExploreCTA({
  pair,
  analysisType,
  onAskAgent,
}: {
  pair: PairwiseComparison;
  analysisType: RelationshipAnalysisType;
  onAskAgent?: (prompt: string) => void;
}) {
  if (!onAskAgent) return null;

  const handleClick = () => {
    const typeName = ANALYSIS_LABEL[analysisType];
    // Prompt general — no menciona áreas específicas ni "1-5 estrellas".
    // El agente decide cómo estructurar su respuesta. Esto evita que el
    // chat se sienta como un formulario rígido.
    onAskAgent(
      `Quiero entender a fondo el ${typeName} entre ${pair.a_name} y ${pair.b_name}. ` +
        `Cuéntame cómo es realmente la dinámica entre ellos, qué hace especial este vínculo, ` +
        `qué cosas pueden trabajar y cómo aprovechar mejor lo que tienen en común.`,
    );
  };

  return (
    <button
      onClick={handleClick}
      className="w-full group relative overflow-hidden rounded-2xl border-2 border-purple-500/40 bg-gradient-to-br from-purple-500/20 to-amber-500/15 hover:from-purple-500/30 hover:to-amber-500/25 p-5 transition-all shadow-lg shadow-purple-500/10"
    >
      <div className="flex items-center gap-4">
        <div className="shrink-0 w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-500 to-amber-500 flex items-center justify-center shadow-lg shadow-purple-500/30">
          <MessageSquareText size={22} className="text-white" />
        </div>
        <div className="flex-1 text-left min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/80">
            Profundizar con Eros
          </p>
          <p className="text-base sm:text-lg font-bold text-white leading-tight mt-0.5">
            Explorá este vínculo en el chat
          </p>
          <p className="text-[11px] text-slate-300/80 mt-0.5">
            Conversación abierta con Eros para entender la dinámica y recibir consejos.
          </p>
        </div>
        <ArrowRight
          size={20}
          className="shrink-0 text-amber-300 group-hover:translate-x-1 transition-transform"
        />
      </div>
    </button>
  );
}

// ─── CTA grande para modo "general" (única opción, sin cards) ───

function GeneralBigCTA({
  pair,
  onAskAgent,
}: {
  pair: PairwiseComparison;
  onAskAgent?: (prompt: string) => void;
}) {
  if (!onAskAgent) return null;
  const handleClick = () => {
    // Prompt general — sin mencionar áreas específicas, sin pedir
    // ratings ni listas. Le pasamos el contexto y dejamos que Eros
    // estructure naturalmente. Mantiene el chat conversacional y
    // evita que se sienta como un formulario.
    onAskAgent(
      `Cuéntame cómo es la compatibilidad real entre ${pair.a_name} y ${pair.b_name}. ` +
        `Quiero entender cómo se conectan, qué dinámicas se generan, qué pueden disfrutar ` +
        `juntos y qué les puede traer fricción. Hablame con ejemplos concretos.`,
    );
  };
  return (
    <button
      onClick={handleClick}
      className="w-full group relative overflow-hidden rounded-2xl border-2 border-purple-500/40 bg-gradient-to-br from-purple-600/30 via-amber-500/20 to-rose-500/15 hover:from-purple-600/40 hover:via-amber-500/30 hover:to-rose-500/25 p-6 transition-all shadow-xl shadow-purple-500/15"
    >
      <div className="flex items-center gap-4">
        <div className="shrink-0 w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-500 via-amber-500 to-rose-500 flex items-center justify-center shadow-xl shadow-purple-500/40">
          <Sparkles size={26} className="text-white" />
        </div>
        <div className="flex-1 text-left min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/80">
            Descubrí cada área de su vínculo
          </p>
          <p className="text-lg sm:text-xl font-bold text-white leading-tight mt-0.5">
            Conversá con Eros sobre esta compatibilidad
          </p>
          <p className="text-[12px] text-slate-300/80 mt-1 leading-relaxed">
            <span className="font-bold text-white">{pair.a_name}</span>{" "}
            <span className="text-purple-400">↔</span>{" "}
            <span className="font-bold text-white">{pair.b_name}</span>
            {" — "}
            Conversación abierta en el chat con interpretación natural y consejos prácticos.
          </p>
        </div>
        <ArrowRight
          size={22}
          className="shrink-0 text-amber-300 group-hover:translate-x-1 transition-transform"
        />
      </div>
    </button>
  );
}

function BigStarRow({ rating, starClass }: { rating: number; starClass: string }) {
  const safe = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <div className="flex items-center gap-1" aria-label={`${safe} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={30}
          className={i <= safe ? starClass : "text-slate-700/50"}
          strokeWidth={1.5}
        />
      ))}
    </div>
  );
}
