"use client";

import { useState } from "react";
import { motion, useReducedMotion, AnimatePresence } from "framer-motion";
import {
  Heart,
  Sparkles,
  Activity,
  AlertTriangle,
  MousePointerClick,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import type { CompareResponse, PairwiseComparison, GroupDynamics } from "./types";
import { AffinityBreakdownPanel } from "./AffinityBreakdownPanel";
import { AffinityAreaCards } from "./AffinityAreaCards";
import type { RelationshipAnalysisType } from "./MultiSubjectSelectorModal";

/**
 * Sección de scores + group dynamics. Lo que renderiza:
 *
 *   - Para N=2: card grande con score Discepolo + barra visual.
 *   - Para N>=3: tabla compacta de scores por pareja + group dynamics.
 *
 * Los datos vienen del bundle `/api/astrology/compare`. Si `compareData` es
 * null, mostramos skeleton. Si tiene `error`, mostramos un alert con retry.
 */

interface ComparisonScoresProps {
  data: CompareResponse;
  /** user_id necesario para AffinityBreakdownPanel: cada click en un área
   *  llama al endpoint que lee el perfil natal del storage. */
  userId: string;
  /** subject_ids del comparativo en el mismo orden que data.subjects[].
   *  AffinityBreakdownPanel los necesita para resolver subject_id_a /
   *  subject_id_b via pair.a_index / pair.b_index. */
  subjectIds: string[];
  /** Tipo de relación elegido en el selector (amoroso, negocios, etc.).
   *  Se usa para decidir qué áreas evaluar automáticamente con Eros. */
  analysisType?: RelationshipAnalysisType;
  /** Callback opcional: cuando se hace click en cualquier área del
   *  desglose, mandamos un prompt a Eros. */
  onAskAgent?: (prompt: string) => void;
}

// Mapping de categorías Discepolo a colores y emoji
// (categorías oficiales: minimal/medium/important/very_important/exceptional/rare_exceptional)
const SCORE_CATEGORIES: Record<
  string,
  { color: string; bg: string; border: string; emoji: string; label: string }
> = {
  Minimal: {
    color: "text-slate-300",
    bg: "bg-slate-500/10",
    border: "border-slate-500/20",
    emoji: "○",
    label: "Mínima",
  },
  Medium: {
    color: "text-blue-300",
    bg: "bg-blue-500/10",
    border: "border-blue-500/20",
    emoji: "◐",
    label: "Media",
  },
  Important: {
    color: "text-purple-300",
    bg: "bg-purple-500/10",
    border: "border-purple-500/20",
    emoji: "✦",
    label: "Importante",
  },
  "Very Important": {
    color: "text-violet-300",
    bg: "bg-violet-500/15",
    border: "border-violet-500/30",
    emoji: "✧",
    label: "Muy Importante",
  },
  Exceptional: {
    color: "text-amber-300",
    bg: "bg-amber-500/15",
    border: "border-amber-500/30",
    emoji: "★",
    label: "Excepcional",
  },
  "Rare Exceptional": {
    color: "text-amber-200",
    bg: "bg-gradient-to-br from-amber-500/20 to-purple-500/20",
    border: "border-amber-400/50",
    emoji: "✶",
    label: "Rara Excepcional",
  },
};

function getCategory(desc?: string) {
  if (!desc) return SCORE_CATEGORIES.Minimal;
  return SCORE_CATEGORIES[desc] || SCORE_CATEGORIES.Minimal;
}

// Discepolo va de 0 a 30+. Normalizamos a % para barras.
function scoreToPct(score: number): number {
  return Math.min(100, Math.round((score / 30) * 100));
}

export function ComparisonScores({ data, userId, subjectIds, analysisType = "general", onAskAgent }: ComparisonScoresProps) {
  const prefersReduced = useReducedMotion();
  const isMultiGroup = data.n_subjects >= 3;
  const gd = isMultiGroup ? (data.group_dynamics as GroupDynamics) : null;
  // Pair sobre el que está abierto el modal de breakdown (null = cerrado).
  const [breakdownPair, setBreakdownPair] = useState<PairwiseComparison | null>(null);

  return (
    <div className="px-3 sm:px-5 py-4 sm:py-5 space-y-5">
      {/* Sección A — Scores Discepolo */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <SectionTitle icon={<Heart size={12} />} accent="amber">
            Compatibilidad por pares (Score Discepolo)
          </SectionTitle>
          <p className="hidden sm:flex items-center gap-1 text-[9px] text-slate-500 italic">
            <MousePointerClick size={9} /> Click en el score para ver desglose por área
          </p>
        </div>

        {data.pairwise.length === 1 ? (
          // N=2: card grande
          <ScoreBigCard
            pair={data.pairwise[0]}
            reduce={!!prefersReduced}
            onClick={() => setBreakdownPair(data.pairwise[0])}
          />
        ) : (
          // N>=3: tabla compacta
          <div className="grid grid-cols-1 gap-1.5">
            {data.pairwise.map((p, i) => (
              <ScoreCompactRow
                key={`${p.a_name}-${p.b_name}`}
                pair={p}
                delay={prefersReduced ? 0 : i * 0.05}
                reduce={!!prefersReduced}
                onClick={() => setBreakdownPair(p)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Modal: breakdown por área del par seleccionado */}
      <AnimatePresence>
        {breakdownPair && (
          <AffinityBreakdownPanel
            pair={breakdownPair}
            userId={userId}
            subjectIds={subjectIds}
            onClose={() => setBreakdownPair(null)}
            onAsk={onAskAgent}
          />
        )}
      </AnimatePresence>

      {/* Sección A.5 — Áreas evaluadas automáticamente por Eros según el
          tipo de relación elegido al iniciar la comparación. Cada card
          muestra estrellas 1-5 + explicación AI-generada. Si el usuario
          quiere ver áreas adicionales, puede clickear el score y abrir
          el AffinityBreakdownPanel completo. */}
      <AffinityAreaCards
        pairs={data.pairwise}
        userId={userId}
        subjectIds={subjectIds}
        analysisType={analysisType}
        onAskAgent={onAskAgent}
      />

      {/* Sección B — Group dynamics (solo N>=3) */}
      {isMultiGroup && gd && (
        <section>
          <SectionTitle icon={<Activity size={12} />} accent="purple">
            Dinámica de grupo
          </SectionTitle>
          <GroupDynamicsBlock gd={gd} reduce={!!prefersReduced} />
        </section>
      )}

      {/* Sección C — Errores parciales / warnings */}
      {data.partial && data.missing_subjects && data.missing_subjects.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 flex items-start gap-2">
          <AlertTriangle size={14} className="text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-200">
            <p className="font-semibold mb-0.5">Comparación parcial</p>
            <p className="text-amber-300/80">
              No se pudieron cargar {data.missing_subjects.length} perfiles.
              La comparación usó los disponibles.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-componentes ───

function SectionTitle({
  children,
  icon,
  accent,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  accent: "amber" | "purple";
}) {
  const color = accent === "amber" ? "text-amber-300/80" : "text-purple-300/80";
  return (
    <div className={`flex items-center gap-2 mb-2.5 ${color}`}>
      {icon}
      <p className="text-[10px] font-black uppercase tracking-[0.25em]">
        {children}
      </p>
    </div>
  );
}

function ScoreBigCard({
  pair,
  reduce,
  onClick,
}: {
  pair: PairwiseComparison;
  reduce: boolean;
  onClick?: () => void;
}) {
  const score = pair.score.score_value ?? 0;
  const cat = getCategory(pair.score.score_description);
  const pct = scoreToPct(score);

  const motionProps = reduce
    ? {}
    : {
        initial: { opacity: 0, scale: 0.97 },
        animate: { opacity: 1, scale: 1 },
        transition: { duration: 0.3 },
      };

  return (
    <motion.button
      {...motionProps}
      onClick={onClick}
      type="button"
      className={`w-full text-left rounded-2xl border ${cat.border} ${cat.bg} p-4 sm:p-5 transition-all hover:scale-[1.005] hover:border-opacity-80 cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400/40`}
      title="Ver desglose de afinidad por área (identidad, romance, comunicación…)"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Score numérico */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div
            className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl flex items-center justify-center text-3xl sm:text-4xl font-black ${cat.color}`}
          >
            {score}
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 mb-0.5">
              Score Discepolo
            </p>
            <p className={`text-sm font-bold ${cat.color} flex items-center gap-1.5`}>
              <span aria-hidden="true">{cat.emoji}</span>
              <span>{cat.label}</span>
            </p>
          </div>
        </div>

        {/* Pareja + barra */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white truncate mb-2">
            {pair.a_name} ↔ {pair.b_name}
          </p>
          <div className="h-2 rounded-full bg-slate-800/60 overflow-hidden">
            <motion.div
              initial={reduce ? false : { width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={reduce ? undefined : { duration: 0.6, ease: "easeOut" }}
              className={`h-full rounded-full ${
                cat.label === "Excepcional" || cat.label === "Rara Excepcional"
                  ? "bg-gradient-to-r from-purple-500 to-amber-400"
                  : cat.label === "Muy Importante"
                  ? "bg-violet-500"
                  : cat.label === "Importante"
                  ? "bg-purple-500"
                  : "bg-slate-500"
              }`}
            />
          </div>
          <p className="text-[10px] text-slate-500 mt-1.5 flex items-center gap-1.5">
            <span>{score} / 30 puntos · Método Ciro Discepolo (oficial)</span>
            <span className="ml-auto flex items-center gap-1 text-amber-400/80 font-bold">
              <MousePointerClick size={9} /> Desglose por área
            </span>
          </p>
        </div>
      </div>
    </motion.button>
  );
}

function ScoreCompactRow({
  pair,
  delay,
  reduce,
  onClick,
}: {
  pair: PairwiseComparison;
  delay: number;
  reduce: boolean;
  onClick?: () => void;
}) {
  const score = pair.score.score_value ?? 0;
  const cat = getCategory(pair.score.score_description);
  const pct = scoreToPct(score);

  const motionProps = reduce
    ? {}
    : {
        initial: { opacity: 0, x: -8 },
        animate: { opacity: 1, x: 0 },
        transition: { delay, duration: 0.25 },
      };

  return (
    <motion.button
      {...motionProps}
      onClick={onClick}
      type="button"
      className={`w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl border ${cat.border} ${cat.bg} transition-all hover:border-opacity-80 cursor-pointer focus:outline-none focus:ring-2 focus:ring-purple-400/40`}
      title="Ver desglose por área"
    >
      <span
        className={`text-base ${cat.color} shrink-0 w-5 text-center`}
        aria-hidden="true"
      >
        {cat.emoji}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-xs font-semibold text-white truncate">
            {pair.a_name} <span className="text-slate-500">↔</span> {pair.b_name}
          </p>
          <div className="flex items-baseline gap-1 shrink-0">
            <span className={`text-sm font-black ${cat.color}`}>{score}</span>
            <span className="text-[9px] text-slate-600">/30</span>
          </div>
        </div>
        <div className="h-1.5 rounded-full bg-slate-800/60 overflow-hidden">
          <motion.div
            initial={reduce ? false : { width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={reduce ? undefined : { duration: 0.5, delay: delay + 0.1 }}
            className={`h-full rounded-full ${
              cat.label === "Excepcional" || cat.label === "Rara Excepcional"
                ? "bg-gradient-to-r from-purple-500 to-amber-400"
                : cat.label === "Muy Importante"
                ? "bg-violet-500"
                : cat.label === "Importante"
                ? "bg-purple-500"
                : "bg-slate-500"
            }`}
          />
        </div>
      </div>
      <span className={`text-[9px] font-bold uppercase tracking-wider ${cat.color} hidden sm:inline`}>
        {cat.label}
      </span>
      <MousePointerClick size={10} className="text-slate-500 shrink-0" />
    </motion.button>
  );
}

function GroupDynamicsBlock({
  gd,
  reduce,
}: {
  gd: GroupDynamics;
  reduce: boolean;
}) {
  const harmonyPct = Math.round(gd.harmony_index * 100);
  const tensionPct = Math.round(gd.tension_index * 100);
  const neutralPct = Math.round(gd.neutral_index * 100);

  const pieData = [
    { name: "Armonía", value: harmonyPct, color: "#10B981" },
    { name: "Tensión", value: tensionPct, color: "#EF4444" },
    { name: "Neutral", value: neutralPct, color: "#64748B" },
  ];

  const motionProps = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3 },
      };

  return (
    <motion.div
      {...motionProps}
      className="grid grid-cols-1 md:grid-cols-3 gap-3"
    >
      {/* Donut chart de aspectos */}
      <div className="rounded-xl border border-purple-500/15 bg-[#0B1120] p-3 sm:p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/80 mb-2">
          Energía cruzada
        </p>
        <div className="relative h-32">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                innerRadius={32}
                outerRadius={50}
                paddingAngle={2}
                dataKey="value"
                stroke="none"
              >
                {pieData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  background: "#0f1729",
                  border: "1px solid #334155",
                  borderRadius: 8,
                  fontSize: 11,
                }}
                formatter={(value) => [`${value ?? 0}%`, ""]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="grid grid-cols-3 gap-1 mt-1">
          <Legend label="Armonía" pct={harmonyPct} color="text-emerald-400" />
          <Legend label="Tensión" pct={tensionPct} color="text-rose-400" />
          <Legend label="Neutral" pct={neutralPct} color="text-slate-400" />
        </div>
        <p className="text-[9px] text-slate-600 text-center mt-1.5">
          {gd.total_cross_aspects} aspectos cruzados
        </p>
      </div>

      {/* Elementos */}
      <div className="rounded-xl border border-purple-500/15 bg-[#0B1120] p-3 sm:p-4">
        <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/80 mb-2">
          Elementos (Sol-Marte)
        </p>
        <ul className="space-y-1.5">
          <ElementRow
            emoji="🔥"
            label="Fuego"
            count={gd.elements_distribution.fire || 0}
            color="text-orange-300"
          />
          <ElementRow
            emoji="🌱"
            label="Tierra"
            count={gd.elements_distribution.earth || 0}
            color="text-green-300"
          />
          <ElementRow
            emoji="💨"
            label="Aire"
            count={gd.elements_distribution.air || 0}
            color="text-cyan-300"
          />
          <ElementRow
            emoji="💧"
            label="Agua"
            count={gd.elements_distribution.water || 0}
            color="text-blue-300"
          />
        </ul>
      </div>

      {/* Planeta dominante + modalidades */}
      <div className="rounded-xl border border-purple-500/15 bg-[#0B1120] p-3 sm:p-4 flex flex-col">
        <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/80 mb-2">
          Eje del grupo
        </p>
        {gd.dominant_planet && (
          <div className="mb-3">
            <p className="text-xs text-slate-400 mb-0.5">Planeta dominante</p>
            <p className="text-base font-bold text-amber-300 flex items-center gap-1.5">
              <Sparkles size={12} />
              {gd.dominant_planet}
              <span className="text-xs text-slate-500 font-normal ml-1">
                ({gd.dominant_aspect_count} aspectos)
              </span>
            </p>
          </div>
        )}
        <div className="space-y-1.5 mt-auto">
          <ModalityRow
            label="Cardinal"
            count={gd.modalities_distribution.cardinal || 0}
          />
          <ModalityRow
            label="Fijo"
            count={gd.modalities_distribution.fixed || 0}
          />
          <ModalityRow
            label="Mutable"
            count={gd.modalities_distribution.mutable || 0}
          />
        </div>
      </div>
    </motion.div>
  );
}

function Legend({
  label,
  pct,
  color,
}: {
  label: string;
  pct: number;
  color: string;
}) {
  return (
    <div className="text-center">
      <p className="text-[8px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`text-xs font-bold ${color}`}>{pct}%</p>
    </div>
  );
}

function ElementRow({
  emoji,
  label,
  count,
  color,
}: {
  emoji: string;
  label: string;
  count: number;
  color: string;
}) {
  return (
    <li className="flex items-center justify-between text-xs">
      <span className="flex items-center gap-1.5 text-slate-300">
        <span aria-hidden="true">{emoji}</span>
        <span>{label}</span>
      </span>
      <span className={`font-bold ${color}`}>{count}</span>
    </li>
  );
}

function ModalityRow({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex items-center justify-between text-[10px] text-slate-400">
      <span>{label}</span>
      <span className="font-mono text-slate-200">{count}</span>
    </div>
  );
}
