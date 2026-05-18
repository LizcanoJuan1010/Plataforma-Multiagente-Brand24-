"use client";

import { useEffect, useState, useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Sparkles,
  Crown,
  Compass,
  Star,
  Zap,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type {
  NatalInsightsResponse,
  PatternEntry,
  ArabicPart,
  FixedStarConjunction,
  DignityEntry,
} from "./dashboardTypes";

/**
 * Panel "Insights Natales" — agrupa 4 cards interactivas con datos del
 * motor v5 que el chat NO mostraba antes:
 *
 *   1. Patrones geométricos (stellium, gran trígono, T-cuadrada, yod,
 *      gran cruz, kite, mystic rectangle).
 *   2. Almuten Figuris + chart ruler + dispositores (tradición clásica).
 *   3. Partes árabes (12: Fortuna, Espíritu, Eros, Necesidad…).
 *   4. Estrellas fijas en conjunción con planetas/ángulos natales.
 *
 * Reactivo: cuando cambia `subjectId`, re-fetchea automáticamente.
 * Cada card es expandible para no saturar la vista; al click muestra el
 * detalle completo. El botón "Preguntarle a Urania" en cada card abre el
 * chat con un mensaje pre-redactado para profundizar.
 */

interface NatalInsightsPanelProps {
  userId: string;
  subjectId?: string;
  /** Si pasa un callback, los botones "Preguntarle a Urania" lo invocan
   *  con el mensaje sugerido — el padre lo inyecta en el chat. */
  onAskAgent?: (prompt: string) => void;
}

const PATTERN_LABELS: Record<string, { label: string; emoji: string; tone: string }> = {
  stellium_sign: { label: "Stellium (signo)", emoji: "🌟", tone: "amber" },
  stellium_house: { label: "Stellium (casa)", emoji: "🏛️", tone: "amber" },
  grand_trine: { label: "Gran Trígono", emoji: "△", tone: "emerald" },
  t_square: { label: "T-Cuadrada", emoji: "⊥", tone: "rose" },
  yod: { label: "Yod (Dedo de Dios)", emoji: "👆", tone: "violet" },
  grand_cross: { label: "Gran Cruz", emoji: "✚", tone: "rose" },
  kite: { label: "Kite (Cometa)", emoji: "🪁", tone: "amber" },
  mystic_rectangle: { label: "Rectángulo Místico", emoji: "▭", tone: "purple" },
};

const STAR_CATEGORY_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  royal: { bg: "bg-amber-500/15", text: "text-amber-200", border: "border-amber-500/30" },
  beneficial: { bg: "bg-emerald-500/15", text: "text-emerald-200", border: "border-emerald-500/30" },
  challenging: { bg: "bg-rose-500/15", text: "text-rose-200", border: "border-rose-500/30" },
  mixed: { bg: "bg-purple-500/15", text: "text-purple-200", border: "border-purple-500/30" },
  neutral: { bg: "bg-slate-500/15", text: "text-slate-300", border: "border-slate-500/30" },
  spiritual: { bg: "bg-blue-500/15", text: "text-blue-200", border: "border-blue-500/30" },
};

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
  Chiron: "⚷",
};

export function NatalInsightsPanel({
  userId,
  subjectId,
  onAskAgent,
}: NatalInsightsPanelProps) {
  const prefersReduced = useReducedMotion();
  const [data, setData] = useState<NatalInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInsights = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/astrology/insights`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, subject_id: subjectId }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const j: NatalInsightsResponse = await res.json();
      setData(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  }, [userId, subjectId]);

  useEffect(() => {
    fetchInsights();
  }, [fetchInsights]);

  if (loading) return <LoadingSkeleton />;
  if (error)
    return (
      <ErrorBox message={error} retry={fetchInsights} />
    );
  if (!data) return null;

  const totalPatterns =
    (data.patterns?.stelliums?.length || 0) +
    (data.patterns?.grand_trines?.length || 0) +
    (data.patterns?.t_squares?.length || 0) +
    (data.patterns?.yods?.length || 0) +
    (data.patterns?.grand_crosses?.length || 0) +
    (data.patterns?.kites?.length || 0) +
    (data.patterns?.mystic_rectangles?.length || 0);

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.25 },
      };

  return (
    <motion.div
      {...motionProps}
      className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4"
    >
      <PatternsCard
        patterns={data.patterns}
        total={totalPatterns}
        onAsk={onAskAgent}
      />
      <TraditionalCard
        traditional={data.traditional}
        onAsk={onAskAgent}
      />
      <ArabicPartsCard
        parts={data.arabic_parts?.parts || []}
        isDiurnal={!!data.arabic_parts?.is_diurnal}
        onAsk={onAskAgent}
      />
      <FixedStarsCard
        conjunctions={data.fixed_stars?.conjunctions || []}
        onAsk={onAskAgent}
      />
    </motion.div>
  );
}

// ─── Card: Patrones geométricos ───

function PatternsCard({
  patterns,
  total,
  onAsk,
}: {
  patterns: NatalInsightsResponse["patterns"];
  total: number;
  onAsk?: (prompt: string) => void;
}) {
  const allPatterns: Array<{ kind: string; entry: PatternEntry }> = [];
  patterns?.stelliums?.forEach((p) => allPatterns.push({ kind: p.type, entry: p }));
  patterns?.grand_trines?.forEach((p) => allPatterns.push({ kind: "grand_trine", entry: p }));
  patterns?.t_squares?.forEach((p) => allPatterns.push({ kind: "t_square", entry: p }));
  patterns?.yods?.forEach((p) => allPatterns.push({ kind: "yod", entry: p }));
  patterns?.grand_crosses?.forEach((p) => allPatterns.push({ kind: "grand_cross", entry: p }));
  patterns?.kites?.forEach((p) => allPatterns.push({ kind: "kite", entry: p }));
  patterns?.mystic_rectangles?.forEach((p) => allPatterns.push({ kind: "mystic_rectangle", entry: p }));

  return (
    <Card
      icon={<Zap size={14} />}
      title="Patrones geométricos"
      subtitle={
        total === 0
          ? "No se detectaron patrones notables"
          : `${total} ${total === 1 ? "patrón detectado" : "patrones detectados"}`
      }
      askPrompt={
        total > 0
          ? "Explícame en profundidad cada patrón geométrico detectado en mi carta y qué significa para mi vida."
          : "¿Por qué mi carta no tiene patrones geométricos mayores y qué significa eso?"
      }
      onAsk={onAsk}
    >
      {allPatterns.length === 0 ? (
        <EmptyMicro>Sin stellium, gran trígono, T-cuadrada, yod, gran cruz, kite ni rectángulo místico.</EmptyMicro>
      ) : (
        <ul className="space-y-1.5">
          {allPatterns.map((p, i) => {
            const meta = PATTERN_LABELS[p.kind] || { label: p.kind, emoji: "✦", tone: "purple" };
            return (
              <li
                key={`${p.kind}-${i}`}
                className="px-2.5 py-2 rounded-lg bg-[#080E1A] border border-purple-500/15 text-xs"
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="flex items-center gap-1.5 font-semibold text-white">
                    <span aria-hidden="true">{meta.emoji}</span>
                    {meta.label}
                  </span>
                  {(p.entry.sign || p.entry.element || p.entry.modality) && (
                    <span className="text-[10px] text-amber-300 uppercase tracking-wider">
                      {p.entry.sign || p.entry.element || p.entry.modality}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {p.entry.planets.map((pl) => PLANET_SYMBOLS[pl] || pl[0]).join(" ")}
                  <span className="ml-1.5 text-slate-600">
                    ({p.entry.planets.join(", ")})
                  </span>
                </p>
                {p.entry.apex && (
                  <p className="text-[10px] text-purple-300 mt-1">
                    Ápice: <strong>{p.entry.apex}</strong>
                    {p.entry.base && ` · Base: ${p.entry.base.join(", ")}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ─── Card: Tradicional (almuten + chart ruler + dispositores) ───

function TraditionalCard({
  traditional,
  onAsk,
}: {
  traditional: NatalInsightsResponse["traditional"];
  onAsk?: (prompt: string) => void;
}) {
  if (!traditional || traditional.error) {
    return (
      <Card
        icon={<Crown size={14} />}
        title="Análisis tradicional"
        subtitle="Dignidades + almuten + chart ruler"
      >
        <EmptyMicro>No disponible: {traditional?.error || "datos insuficientes"}</EmptyMicro>
      </Card>
    );
  }

  const topDignities = [...(traditional.dignities || [])]
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  return (
    <Card
      icon={<Crown size={14} />}
      title="Análisis tradicional"
      subtitle={`Carta ${
        traditional.sect === "diurnal" ? "diurna ☀" : "nocturna ☽"
      }`}
      askPrompt={`Mi almuten figuris es ${traditional.almuten_figuris?.almuten} y mi regente del Ascendente es ${traditional.chart_ruler?.planet}. ¿Qué significa esto en mi carta natal? Sé profundo.`}
      onAsk={onAsk}
    >
      <div className="grid grid-cols-2 gap-2.5">
        {/* Almuten */}
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 col-span-2">
          <p className="text-[9px] font-bold uppercase tracking-wider text-amber-300/80 mb-0.5">
            Almuten Figuris
          </p>
          <p className="text-lg font-black text-amber-200 leading-tight">
            {PLANET_SYMBOLS[traditional.almuten_figuris?.almuten] || ""}{" "}
            {traditional.almuten_figuris?.almuten || "—"}
          </p>
          <p className="text-[10px] text-amber-300/60 mt-0.5">
            Planeta más dignificado sobre los 5 hylegs
          </p>
        </div>

        {/* Chart ruler */}
        <div className="rounded-lg border border-purple-500/30 bg-purple-500/5 p-2.5">
          <p className="text-[9px] font-bold uppercase tracking-wider text-purple-300/80 mb-0.5">
            Regente ASC
          </p>
          <p className="text-base font-bold text-purple-200">
            {PLANET_SYMBOLS[traditional.chart_ruler?.planet || ""] || ""}{" "}
            {traditional.chart_ruler?.planet || "—"}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">
            en {traditional.chart_ruler?.in_sign || "—"}
          </p>
        </div>

        {/* Final dispositors */}
        <div className="rounded-lg border border-slate-500/30 bg-slate-500/5 p-2.5">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-300/80 mb-0.5">
            Final dispositors
          </p>
          <p className="text-xs text-slate-200">
            {traditional.final_dispositors?.length
              ? traditional.final_dispositors.map((p) => PLANET_SYMBOLS[p] || p).join(" · ")
              : "Ninguno"}
          </p>
        </div>
      </div>

      {/* Top dignidades */}
      <div className="mt-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/70 mb-1.5">
          Top planetas dignificados
        </p>
        <ul className="space-y-1">
          {topDignities.map((d) => (
            <DignityRow key={d.planet} d={d} />
          ))}
        </ul>
      </div>

      {/* Recepciones mutuas */}
      {traditional.mutual_receptions && traditional.mutual_receptions.length > 0 && (
        <div className="mt-3 pt-2 border-t border-purple-500/10">
          <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/70 mb-1">
            Recepción mutua
          </p>
          {traditional.mutual_receptions.slice(0, 2).map((r, i) => (
            <p key={i} className="text-[11px] text-slate-300">
              <span className="font-semibold">{r.planet_a}</span> ({r.sign_a}) ↔{" "}
              <span className="font-semibold">{r.planet_b}</span> ({r.sign_b})
              <span className="ml-1 text-[9px] text-slate-500">por {r.type}</span>
            </p>
          ))}
        </div>
      )}
    </Card>
  );
}

function DignityRow({ d }: { d: DignityEntry }) {
  const badges: Array<{ label: string; color: string }> = [];
  if (d.domicile) badges.push({ label: "domicilio", color: "text-emerald-300" });
  if (d.exaltation) badges.push({ label: "exaltación", color: "text-amber-300" });
  if (d.detriment) badges.push({ label: "detrimento", color: "text-rose-300" });
  if (d.fall) badges.push({ label: "caída", color: "text-rose-400" });
  if (d.triplicity) badges.push({ label: `tripl. ${d.triplicity_role}`, color: "text-purple-300" });
  if (d.term) badges.push({ label: "término", color: "text-cyan-300" });

  return (
    <li className="flex items-center justify-between gap-2 text-[11px]">
      <span className="flex items-center gap-1.5">
        <span className="text-purple-400 font-bold w-4 text-center">
          {PLANET_SYMBOLS[d.planet] || d.planet[0]}
        </span>
        <span className="text-slate-200">{d.planet}</span>
        <span className="text-slate-500 text-[10px]">en {d.sign}</span>
      </span>
      <span className="flex items-center gap-1 flex-wrap justify-end">
        {badges.slice(0, 2).map((b, i) => (
          <span key={i} className={`text-[9px] ${b.color}`}>
            {b.label}
          </span>
        ))}
        <span className={`text-[10px] font-bold ${d.score > 0 ? "text-amber-300" : d.score < 0 ? "text-rose-400" : "text-slate-500"}`}>
          {d.score > 0 ? "+" : ""}
          {d.score}
        </span>
      </span>
    </li>
  );
}

// ─── Card: Partes árabes ───

function ArabicPartsCard({
  parts,
  isDiurnal,
  onAsk,
}: {
  parts: ArabicPart[];
  isDiurnal: boolean;
  onAsk?: (prompt: string) => void;
}) {
  // Mostramos las top 4 más importantes: Fortuna, Espíritu, Amor, y la
  // primera adicional que aparezca.
  const priority = ["Pars_Fortunae", "Pars_Spiritus", "Pars_Amoris"];
  const top = [
    ...priority.map((name) => parts.find((p) => p.name === name)).filter(Boolean) as ArabicPart[],
    ...parts.filter((p) => !priority.includes(p.name)).slice(0, 1),
  ];
  const rest = parts.filter((p) => !top.includes(p));
  const [expanded, setExpanded] = useState(false);

  return (
    <Card
      icon={<Compass size={14} />}
      title="Partes Árabes"
      subtitle={`12 partes calculadas · carta ${isDiurnal ? "diurna" : "nocturna"}`}
      askPrompt="Explícame qué dice mi Parte de Fortuna sobre mis recursos materiales y suerte tangible."
      onAsk={onAsk}
    >
      {parts.length === 0 ? (
        <EmptyMicro>No hay partes calculadas.</EmptyMicro>
      ) : (
        <>
          <ul className="space-y-1.5">
            {top.map((p) => (
              <PartRow key={p.name} part={p} primary />
            ))}
            {expanded &&
              rest.map((p) => <PartRow key={p.name} part={p} primary={false} />)}
          </ul>
          {rest.length > 0 && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="mt-2 text-[10px] font-bold text-purple-300 hover:text-amber-300 transition-colors"
            >
              {expanded ? "Ver menos ←" : `Ver ${rest.length} partes más →`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

function PartRow({ part, primary }: { part: ArabicPart; primary: boolean }) {
  return (
    <li
      className={`rounded-lg p-2 ${
        primary
          ? "bg-gradient-to-r from-amber-500/8 to-purple-500/8 border border-amber-500/20"
          : "bg-[#080E1A] border border-purple-500/10"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <p className="text-xs font-bold text-white">{part.spanish}</p>
        <span className="text-[10px] text-amber-300 font-mono">
          {part.sign} {Math.floor(part.position)}°
        </span>
      </div>
      <p className="text-[10px] text-slate-400 leading-tight">
        {part.house && (
          <span className="text-purple-300 mr-1.5">{part.house}</span>
        )}
        {part.domain}
      </p>
    </li>
  );
}

// ─── Card: Estrellas fijas ───

function FixedStarsCard({
  conjunctions,
  onAsk,
}: {
  conjunctions: FixedStarConjunction[];
  onAsk?: (prompt: string) => void;
}) {
  // Agrupar por punto natal: si Algol está en Plutón, mostrar "Plutón conj Algol".
  const sortedConj = [...conjunctions].sort((a, b) => a.orb - b.orb);
  return (
    <Card
      icon={<Star size={14} />}
      title="Estrellas fijas"
      subtitle={
        sortedConj.length === 0
          ? "Sin conjunciones dentro de 1.5°"
          : `${sortedConj.length} ${sortedConj.length === 1 ? "conjunción detectada" : "conjunciones detectadas"}`
      }
      askPrompt={
        sortedConj.length > 0
          ? `Tengo conjunción con ${sortedConj.slice(0, 3).map((c) => c.star).join(", ")}. Explícame qué significa cada una en mi vida.`
          : undefined
      }
      onAsk={sortedConj.length > 0 ? onAsk : undefined}
    >
      {sortedConj.length === 0 ? (
        <EmptyMicro>
          Sin Royal Stars (Regulus/Aldebaran/Antares/Fomalhaut) ni estrellas
          notables dentro del orbe estricto.
        </EmptyMicro>
      ) : (
        <ul className="space-y-1.5">
          {sortedConj.map((c, i) => {
            const style =
              STAR_CATEGORY_STYLES[c.category] || STAR_CATEGORY_STYLES.neutral;
            return (
              <li
                key={i}
                className={`rounded-lg p-2 border ${style.border} ${style.bg}`}
              >
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true">⭐</span>
                    <span className={`text-xs font-bold ${style.text}`}>{c.star}</span>
                    <span className="text-[9px] text-slate-500 uppercase">
                      {c.category}
                    </span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono shrink-0">
                    orbe {c.orb.toFixed(2)}°
                  </span>
                </div>
                <p className="text-[10px] text-slate-300">
                  Conjunción con{" "}
                  <span className="font-semibold">
                    {PLANET_SYMBOLS[c.natal_point] || ""} {c.natal_point}
                  </span>
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                  {c.domain}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ─── Card primitive ───

function Card({
  icon,
  title,
  subtitle,
  children,
  askPrompt,
  onAsk,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  askPrompt?: string;
  onAsk?: (prompt: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-3 sm:p-4 flex flex-col">
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <span className="text-amber-300 mt-0.5 shrink-0" aria-hidden="true">
            {icon}
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">{title}</h3>
            {subtitle && (
              <p className="text-[10px] text-slate-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        {askPrompt && onAsk && (
          <button
            onClick={() => onAsk(askPrompt)}
            className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 hover:text-amber-200 transition-colors"
            title="Preguntar al agente"
          >
            <Sparkles size={9} />
            Profundizar
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}

function EmptyMicro({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] text-slate-500 italic py-3 px-1 leading-relaxed">
      {children}
    </p>
  );
}

function LoadingSkeleton() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="rounded-2xl border border-purple-500/15 bg-[#0B1120] p-4 animate-pulse h-48"
        >
          <div className="h-3 w-32 bg-purple-500/15 rounded mb-2" />
          <div className="h-2 w-48 bg-purple-500/10 rounded mb-4" />
          <div className="space-y-2">
            <div className="h-2 bg-purple-500/10 rounded" />
            <div className="h-2 bg-purple-500/10 rounded w-5/6" />
            <div className="h-2 bg-purple-500/10 rounded w-4/6" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ErrorBox({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-4 flex items-start gap-3">
      <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="text-sm font-bold text-red-300 mb-1">Insights no disponibles</p>
        <p className="text-xs text-red-300/70 mb-2 break-all">{message}</p>
        <button
          onClick={retry}
          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/15 hover:bg-red-500/25 text-red-200 transition-colors flex items-center gap-1.5"
        >
          <Loader2 size={11} />
          Reintentar
        </button>
      </div>
    </div>
  );
}
