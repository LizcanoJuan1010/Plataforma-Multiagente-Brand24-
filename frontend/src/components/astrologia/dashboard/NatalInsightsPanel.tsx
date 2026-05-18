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
  Sun,
  Moon,
  ArrowUp,
  Flame,
  Mountain,
  Wind,
  Droplets,
  Compass as CompassIcon,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { InfoPopover } from "./InfoPopover";
import type {
  NatalInsightsResponse,
  NatalChartSnapshot,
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

const ZODIAC_LAY: Record<string, string> = {
  Aries: "iniciador, valiente, impulsivo",
  Taurus: "estable, sensorial, paciente",
  Gemini: "curioso, conversador, versátil",
  Cancer: "sensible, protector, hogareño",
  Leo: "expresivo, generoso, líder",
  Virgo: "analítico, servicial, perfeccionista",
  Libra: "diplomático, estético, social",
  Scorpio: "intenso, transformador, profundo",
  Sagittarius: "aventurero, filósofo, optimista",
  Capricorn: "estratega, responsable, ambicioso",
  Aquarius: "innovador, libre, colectivo",
  Pisces: "soñador, empático, místico",
};

const SIGN_TO_ELEMENT: Record<string, "fire" | "earth" | "air" | "water"> = {
  Aries: "fire", Leo: "fire", Sagittarius: "fire",
  Taurus: "earth", Virgo: "earth", Capricorn: "earth",
  Gemini: "air", Libra: "air", Aquarius: "air",
  Cancer: "water", Scorpio: "water", Pisces: "water",
};

const SIGN_TO_MODALITY: Record<string, "cardinal" | "fixed" | "mutable"> = {
  Aries: "cardinal", Cancer: "cardinal", Libra: "cardinal", Capricorn: "cardinal",
  Taurus: "fixed", Leo: "fixed", Scorpio: "fixed", Aquarius: "fixed",
  Gemini: "mutable", Virgo: "mutable", Sagittarius: "mutable", Pisces: "mutable",
};

// Aliases para tolerar variaciones del backend / Kerykeion:
//  - lowercase: "aries" → "Aries"
//  - español: "Tauro" → "Taurus", "Cáncer" → "Cancer", "Escorpio" → "Scorpio",
//    "Acuario" → "Aquarius", "Géminis" → "Gemini", "Sagitario" → "Sagittarius",
//    "Piscis" → "Pisces", "Leo"/"Libra"/"Aries"/"Virgo"/"Capricornio" → mismos
//    (Capricornio cae al alias).
//  - abreviaturas Kerykeion v5 ("Ari", "Tau", ...).
const SIGN_ALIASES: Record<string, string> = {
  // Lowercase EN
  aries: "Aries", taurus: "Taurus", gemini: "Gemini", cancer: "Cancer",
  leo: "Leo", virgo: "Virgo", libra: "Libra", scorpio: "Scorpio",
  sagittarius: "Sagittarius", capricorn: "Capricorn", aquarius: "Aquarius",
  pisces: "Pisces",
  // Español
  tauro: "Taurus", "cáncer": "Cancer", cancer_es: "Cancer",
  géminis: "Gemini", geminis: "Gemini", escorpio: "Scorpio",
  escorpión: "Scorpio", sagitario: "Sagittarius", capricornio: "Capricorn",
  acuario: "Aquarius", piscis: "Pisces",
  // Abreviaturas 3 letras (Kerykeion v5 a veces las devuelve)
  ari: "Aries", tau: "Taurus", gem: "Gemini", can: "Cancer",
  vir: "Virgo", lib: "Libra", sco: "Scorpio", sag: "Sagittarius",
  cap: "Capricorn", aqu: "Aquarius", pis: "Pisces",
};

/** Normaliza un nombre de signo a la forma canónica (English capitalized). */
function canonSign(s: string | undefined | null): string | undefined {
  if (!s) return undefined;
  const trimmed = s.trim();
  if (SIGN_TO_ELEMENT[trimmed]) return trimmed; // ya canónico
  const lower = trimmed.toLowerCase();
  return SIGN_ALIASES[lower];
}

const MAIN_PLANETS = [
  "sun", "moon", "mercury", "venus", "mars",
  "jupiter", "saturn", "uranus", "neptune", "pluto",
];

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
    <motion.div {...motionProps} className="space-y-4">
      {/* SECCIÓN 1: Lo accesible para todos — Big Three + balances */}
      {data.chart && !data.chart.error && (
        <>
          <SectionLabel>Lo esencial — lenguaje cotidiano</SectionLabel>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
            <BigThreeCard chart={data.chart} onAsk={onAskAgent} />
            <ElementBalanceCard
              chart={data.chart}
              distribution={data.distribution?.element_distribution}
              onAsk={onAskAgent}
            />
            <ModalityBalanceCard
              chart={data.chart}
              distribution={data.distribution?.quality_distribution}
              onAsk={onAskAgent}
            />
            <HemisphereCard chart={data.chart} onAsk={onAskAgent} />
          </div>
        </>
      )}

      {/* SECCIÓN 2: Profundización — patrones + tradicional + partes + estrellas */}
      <SectionLabel>Para profundizar — astrología técnica</SectionLabel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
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
      </div>
    </motion.div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-purple-500/30 to-transparent" />
      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-amber-300/70">
        {children}
      </p>
      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-purple-500/30 to-transparent" />
    </div>
  );
}

// ─── Card: Big Three (Sol / Luna / ASC) ───

function BigThreeCard({
  chart,
  onAsk,
}: {
  chart: NatalChartSnapshot;
  onAsk?: (prompt: string) => void;
}) {
  const sun = chart.planets?.sun;
  const moon = chart.planets?.moon;
  const asc = chart.planets?.ascendant;

  return (
    <Card
      icon={<Sun size={14} />}
      title="Tu Big Three"
      subtitle="Sol + Luna + Ascendente: el ABC de tu carta"
      infoTooltip="Los 3 puntos más importantes de tu carta natal. El Sol es tu esencia (cómo brillas), la Luna tu mundo emocional (qué te conforta) y el Ascendente la máscara con que te presentas al mundo. Conocerlos te explica el 70% del 'cómo eres'."
      askPrompt={
        sun && moon
          ? `Soy ${sun.sign} solar, ${moon.sign} lunar${asc?.sign ? `, ${asc.sign} ascendente` : ""}. Explícame en lenguaje cotidiano cómo se combinan estas 3 energías en mi día a día.`
          : undefined
      }
      onAsk={onAsk}
    >
      <div className="space-y-2">
        <BigThreeRow
          icon={<Sun size={11} />}
          label="Sol"
          tag="cómo brillas / quién eres en esencia"
          sign={sun?.sign}
          position={sun?.position}
          house={sun?.house}
          color="amber"
          onAsk={
            onAsk && sun?.sign
              ? () =>
                  onAsk(
                    `Tengo el Sol en ${sun.sign} ${sun.house ? `en mi ${sun.house}` : ""}. Explícame en lenguaje del día a día qué significa esto sobre mi forma de ser, dónde brilla mi luz.`
                  )
              : undefined
          }
        />
        <BigThreeRow
          icon={<Moon size={11} />}
          label="Luna"
          tag="cómo sientes / qué te conforta"
          sign={moon?.sign}
          position={moon?.position}
          house={moon?.house}
          color="slate"
          onAsk={
            onAsk && moon?.sign
              ? () =>
                  onAsk(
                    `Tengo la Luna en ${moon.sign} ${moon.house ? `en mi ${moon.house}` : ""}. Explícame qué dice esto sobre mis emociones, lo que me da seguridad y mi mundo interno.`
                  )
              : undefined
          }
        />
        <BigThreeRow
          icon={<ArrowUp size={11} />}
          label="Ascendente"
          tag="cómo te ves / qué proyectas"
          sign={asc?.sign}
          position={asc?.position}
          color="purple"
          onAsk={
            onAsk && asc?.sign
              ? () =>
                  onAsk(
                    `Tengo Ascendente en ${asc.sign}. ¿Cómo me ven los demás cuando me conocen? ¿Cómo me presento al mundo?`
                  )
              : undefined
          }
        />
      </div>
    </Card>
  );
}

function BigThreeRow({
  icon,
  label,
  tag,
  sign,
  position,
  house,
  color,
  onAsk,
}: {
  icon: React.ReactNode;
  label: string;
  tag: string;
  sign?: string;
  position?: number;
  house?: string;
  color: "amber" | "slate" | "purple";
  onAsk?: () => void;
}) {
  const colorStyles = {
    amber: "border-amber-500/30 bg-amber-500/[0.06]",
    slate: "border-slate-500/30 bg-slate-500/[0.06]",
    purple: "border-purple-500/30 bg-purple-500/[0.06]",
  }[color];
  const textColor = {
    amber: "text-amber-300",
    slate: "text-slate-200",
    purple: "text-purple-300",
  }[color];

  if (!sign) {
    return (
      <div className={`rounded-lg border ${colorStyles} p-2.5 opacity-50`}>
        <p className="text-[10px] font-bold text-slate-500">{label} — sin datos</p>
        <p className="text-[10px] text-slate-600">{tag}</p>
      </div>
    );
  }

  return (
    <button
      onClick={onAsk}
      disabled={!onAsk}
      className={`w-full text-left rounded-lg border ${colorStyles} p-2.5 transition-all ${
        onAsk ? "hover:border-opacity-70 hover:scale-[1.01] cursor-pointer" : "cursor-default"
      }`}
    >
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <span className={`flex items-center gap-1.5 ${textColor}`}>
          {icon}
          <span className="text-xs font-bold">{label}</span>
        </span>
        <span className="text-xs font-mono text-white">
          {sign}
          {position !== undefined && (
            <span className="text-slate-500 ml-1">{Math.floor(position)}°</span>
          )}
          {house && (
            <span className={`${textColor} ml-1.5 text-[10px]`}>· {house}</span>
          )}
        </span>
      </div>
      <p className="text-[10px] text-slate-400 leading-tight">{tag}</p>
      <p className={`text-[10px] ${textColor} italic leading-tight mt-0.5`}>
        Tu {sign.toLowerCase()}: {ZODIAC_LAY[sign] || ""}.
      </p>
    </button>
  );
}

// ─── Card: Balance elemental ───

function ElementBalanceCard({
  chart,
  distribution,
  onAsk,
}: {
  chart: NatalChartSnapshot;
  // Distribución ponderada de Kerykeion (cuando backend la provee). Si
  // viene, usamos esos % — coinciden con el SVG. Si no, fallback al
  // conteo simple de planetas (legacy).
  distribution?: import("./dashboardTypes").ElementDistribution;
  onAsk?: (prompt: string) => void;
}) {
  // Fallback: conteo simple de planetas si backend no provee distribution.
  const counts = { fire: 0, earth: 0, air: 0, water: 0 };
  const missing: string[] = [];
  for (const k of MAIN_PLANETS) {
    const rawSign = chart.planets?.[k]?.sign;
    const s = canonSign(rawSign);
    if (!s) {
      if (rawSign) missing.push(`${k}=${rawSign}`);
      continue;
    }
    const el = SIGN_TO_ELEMENT[s];
    if (el) counts[el]++;
  }
  const fallbackTotal = counts.fire + counts.earth + counts.air + counts.water;

  // Si tenemos distribución oficial (ponderada Kerykeion), la priorizamos.
  // Coincide con el SVG de la carta natal.
  const hasOfficial = !!(
    distribution &&
    (distribution.fire_percentage !== undefined ||
      distribution.earth_percentage !== undefined ||
      distribution.air_percentage !== undefined ||
      distribution.water_percentage !== undefined)
  );

  const pct = {
    fire: hasOfficial
      ? Math.round(distribution!.fire_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.fire / fallbackTotal) * 100)
      : 0,
    earth: hasOfficial
      ? Math.round(distribution!.earth_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.earth / fallbackTotal) * 100)
      : 0,
    air: hasOfficial
      ? Math.round(distribution!.air_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.air / fallbackTotal) * 100)
      : 0,
    water: hasOfficial
      ? Math.round(distribution!.water_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.water / fallbackTotal) * 100)
      : 0,
  };
  // Conteos crudos para tooltip — del fallback siempre, son referencia útil
  // ("3 planetas en fuego" es más concreto que "20% de fuego").
  const total = pct.fire + pct.earth + pct.air + pct.water; // ~100
  // Si todos los lookups fallaron, dejamos un breadcrumb en consola para que
  // sea diagnosticable desde el navegador sin tener que pegarse al backend.
  if (total === 0 && missing.length > 0 && typeof window !== "undefined") {
    console.warn("[NatalInsights] Balance elemental vacío — signos no reconocidos:", missing);
  }
  const dominant = (Object.entries(counts) as Array<[keyof typeof counts, number]>).reduce(
    (acc, [k, v]) => (v > acc[1] ? [k, v] : acc),
    ["fire", 0] as [keyof typeof counts, number]
  )[0];
  const minimal = (Object.entries(counts) as Array<[keyof typeof counts, number]>)
    .filter(([, v]) => v <= 1)
    .map(([k]) => k);

  const META = {
    fire: { label: "Fuego", icon: <Flame size={11} />, color: "text-orange-300", bar: "bg-orange-500/70", lay: "acción, entusiasmo, liderazgo" },
    earth: { label: "Tierra", icon: <Mountain size={11} />, color: "text-green-300", bar: "bg-green-500/70", lay: "pragmatismo, cuerpo, recursos" },
    air: { label: "Aire", icon: <Wind size={11} />, color: "text-cyan-300", bar: "bg-cyan-500/70", lay: "ideas, comunicación, sociabilidad" },
    water: { label: "Agua", icon: <Droplets size={11} />, color: "text-blue-300", bar: "bg-blue-500/70", lay: "emoción, intuición, vínculo" },
  } as const;

  return (
    <Card
      icon={META[dominant].icon}
      title="Balance elemental"
      subtitle={`Tu energía dominante: ${META[dominant].label}`}
      infoTooltip="Cada signo pertenece a un elemento: Fuego (acción, entusiasmo), Tierra (pragmatismo, recursos), Aire (ideas, comunicación) o Agua (emoción, intuición). Contamos cuántos de tus 10 planetas principales caen en cada elemento. El dominante es tu modo natural; el más bajo, una zona de aprendizaje."
      askPrompt={
        minimal.length > 0
          ? `Mi elemento dominante es ${META[dominant].label} (${counts[dominant]} planetas) y tengo poca presencia en ${minimal.map((m) => META[m].label).join(" y ")}. ¿Qué significa esto y cómo equilibro lo que me falta?`
          : `Mi carta natal tiene un balance equilibrado de elementos. ¿Cómo se traduce esto en mi día a día?`
      }
      onAsk={onAsk}
    >
      <div className="space-y-1.5">
        {(Object.keys(counts) as Array<keyof typeof counts>).map((k) => {
          const meta = META[k];
          const elementPct = pct[k];
          return (
            <button
              key={k}
              onClick={
                onAsk
                  ? () =>
                      onAsk(
                        `Tengo ${elementPct}% de ${meta.label.toLowerCase()} en mi balance elemental (${counts[k]} planetas). ¿Qué dice esto sobre mí en términos cotidianos?`
                      )
                  : undefined
              }
              disabled={!onAsk}
              className="w-full rounded-lg border border-purple-500/10 bg-[#080E1A] px-2.5 py-1.5 hover:border-purple-500/30 transition-colors text-left disabled:cursor-default disabled:hover:border-purple-500/10"
            >
              <div className="flex items-center gap-2 mb-1">
                <span className={`flex items-center gap-1 ${meta.color}`}>
                  {meta.icon}
                  <span className="text-[11px] font-bold">{meta.label}</span>
                </span>
                <span className="text-[10px] text-slate-500">{meta.lay}</span>
                <span className="ml-auto text-[11px] font-mono text-white">
                  {counts[k]} <span className="text-slate-600">·{elementPct}%</span>
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800/60 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${elementPct}%` }}
                  transition={{ duration: 0.5 }}
                  className={`h-full ${meta.bar}`}
                />
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

// ─── Card: Modalidades ───

function ModalityBalanceCard({
  chart,
  distribution,
  onAsk,
}: {
  chart: NatalChartSnapshot;
  distribution?: import("./dashboardTypes").QualityDistribution;
  onAsk?: (prompt: string) => void;
}) {
  const counts = { cardinal: 0, fixed: 0, mutable: 0 };
  for (const k of MAIN_PLANETS) {
    const s = canonSign(chart.planets?.[k]?.sign);
    if (!s) continue;
    const m = SIGN_TO_MODALITY[s];
    if (m) counts[m]++;
  }
  const fallbackTotal = counts.cardinal + counts.fixed + counts.mutable;

  // Preferimos % ponderados de Kerykeion si están disponibles (mismos que SVG).
  const hasOfficial = !!(
    distribution &&
    (distribution.cardinal_percentage !== undefined ||
      distribution.fixed_percentage !== undefined ||
      distribution.mutable_percentage !== undefined)
  );
  const pctByMode = {
    cardinal: hasOfficial
      ? Math.round(distribution!.cardinal_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.cardinal / fallbackTotal) * 100)
      : 0,
    fixed: hasOfficial
      ? Math.round(distribution!.fixed_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.fixed / fallbackTotal) * 100)
      : 0,
    mutable: hasOfficial
      ? Math.round(distribution!.mutable_percentage || 0)
      : fallbackTotal > 0
      ? Math.round((counts.mutable / fallbackTotal) * 100)
      : 0,
  };

  const dominant = (Object.entries(pctByMode) as Array<[keyof typeof counts, number]>).reduce(
    (acc, [k, v]) => (v > acc[1] ? [k, v] : acc),
    ["cardinal", 0] as [keyof typeof counts, number]
  )[0];

  const META = {
    cardinal: { label: "Cardinal", lay: "Inician y abren ciclos. Líderes naturales." },
    fixed: { label: "Fijo", lay: "Persisten y profundizan. Estables y leales." },
    mutable: { label: "Mutable", lay: "Adaptan y cierran ciclos. Flexibles." },
  } as const;

  return (
    <Card
      icon={<Compass size={14} />}
      title="Modalidades"
      subtitle="Cómo arrancas, sostienes y cierras ciclos"
      infoTooltip="Cardinal (Aries, Cáncer, Libra, Capricornio) inicia y abre ciclos. Fijo (Tauro, Leo, Escorpio, Acuario) sostiene y profundiza. Mutable (Géminis, Virgo, Sagitario, Piscis) adapta y cierra. Mucho cardinal = arrancas proyectos rápido. Mucho fijo = perseveras pero te cuesta cambiar. Mucho mutable = flexible pero indeciso."
      askPrompt={`Mi modalidad dominante es ${META[dominant].label} (${counts[dominant]} planetas). ¿Cómo se traduce esto en cómo arranco proyectos, sostengo compromisos y cierro etapas?`}
      onAsk={onAsk}
    >
      <div className="grid grid-cols-3 gap-1.5">
        {(Object.keys(counts) as Array<keyof typeof counts>).map((k) => {
          const meta = META[k];
          const pct = pctByMode[k];
          const isDom = k === dominant;
          return (
            <button
              key={k}
              onClick={
                onAsk
                  ? () =>
                      onAsk(
                        `Tengo ${counts[k]} planetas en signos ${meta.label.toLowerCase()}s (${pct}%). Explícame qué implica para mi forma de moverme y comprometerme.`
                      )
                  : undefined
              }
              disabled={!onAsk}
              className={`rounded-lg border p-2 text-left transition-colors disabled:cursor-default ${
                isDom
                  ? "border-amber-500/40 bg-amber-500/[0.07] hover:bg-amber-500/[0.10]"
                  : "border-purple-500/15 bg-[#080E1A] hover:border-purple-500/30"
              }`}
            >
              <p className={`text-[10px] font-bold uppercase tracking-wider ${isDom ? "text-amber-300" : "text-purple-300/80"}`}>
                {meta.label}
              </p>
              <p className="text-base font-black text-white leading-tight mt-0.5">
                {counts[k]}
              </p>
              <p className="text-[9px] text-slate-500">{pct}%</p>
              <p className="text-[9px] text-slate-400 leading-tight mt-1">
                {meta.lay}
              </p>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

// ─── Card: Hemisferios ───

function HemisphereCard({
  chart,
  onAsk,
}: {
  chart: NatalChartSnapshot;
  onAsk?: (prompt: string) => void;
}) {
  // Hemisferios calculados desde el house de cada planeta:
  //   1-6 = bajo el horizonte (subjetivo, interior, hogar)
  //   7-12 = sobre el horizonte (objetivo, social, público)
  //   1-3 y 10-12 = oriental (yo-construido)
  //   4-9 = occidental (los demás)
  const counts = { north: 0, south: 0, east: 0, west: 0 };
  // Parsear "First_House" / "house_1" / "first" / "1" → número
  const houseToNum = (s?: string): number => {
    if (!s) return 0;
    const map: Record<string, number> = {
      first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
      seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
    };
    const k = s.toLowerCase().replace("_house", "").replace("house_", "").trim();
    if (map[k]) return map[k];
    const n = parseInt(k, 10);
    return n >= 1 && n <= 12 ? n : 0;
  };

  for (const k of MAIN_PLANETS) {
    const houseNum = houseToNum(chart.planets?.[k]?.house);
    if (!houseNum) continue;
    if (houseNum >= 1 && houseNum <= 6) counts.north++; // bajo horizonte
    else counts.south++;
    if (houseNum >= 1 && houseNum <= 3) counts.east++;
    else if (houseNum >= 10 && houseNum <= 12) counts.east++;
    else counts.west++;
  }
  const total = counts.north + counts.south;
  const dominantNS = counts.north > counts.south ? "north" : "south";
  const dominantEW = counts.east > counts.west ? "east" : "west";

  // Si no tenemos houses (faltó hora natal exacta) — mostramos un mensaje
  if (total === 0) {
    return (
      <Card icon={<CompassIcon size={14} />} title="Hemisferios" subtitle="Distribución de planetas en tu carta">
        <p className="text-[11px] text-slate-500 italic py-3 leading-relaxed">
          Los hemisferios necesitan la hora exacta de nacimiento para
          calcular las casas. Edita tu perfil natal para añadirla.
        </p>
      </Card>
    );
  }

  const NS_META = {
    north: { label: "Norte (Casas 1-6)", lay: "Energía hacia adentro: vida íntima, familia, autodesarrollo. Más reservado o introspectivo." },
    south: { label: "Sur (Casas 7-12)", lay: "Energía hacia afuera: relaciones, sociedad, carrera pública. Más extrovertido o social." },
  };
  const EW_META = {
    east: { label: "Oriente", lay: "Auto-determinación: construyes tu destino con voluntad propia." },
    west: { label: "Occidente", lay: "Co-creación: tu camino se moldea con y por los demás." },
  };

  return (
    <Card
      icon={<CompassIcon size={14} />}
      title="Hemisferios"
      subtitle="Dónde se concentra tu energía"
      infoTooltip="Tu carta natal se divide en 4 cuadrantes. Norte (debajo del horizonte, casas 1-6) = vida íntima y desarrollo personal. Sur (sobre el horizonte, casas 7-12) = vida pública y relacional. Este (izquierda, casas 1-3 y 10-12) = iniciativa y autodirección. Oeste (derecha, casas 4-9) = receptividad y relaciones. Predominio en un hemisferio te dice si tu vida pide mirar adentro o afuera, actuar o responder."
      askPrompt={`En mi carta tengo más planetas en el hemisferio ${dominantNS === "north" ? "norte (bajo el horizonte)" : "sur (sobre el horizonte)"} y en el ${dominantEW === "east" ? "oriental" : "occidental"}. ¿Qué dice esto sobre mi forma de moverme en la vida?`}
      onAsk={onAsk}
    >
      <div className="space-y-2">
        <div className="rounded-lg border border-purple-500/15 bg-[#080E1A] p-2.5">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <p className="text-[11px] font-bold text-amber-300">
              {NS_META[dominantNS].label}
            </p>
            <p className="text-[11px] font-mono text-white">
              {counts[dominantNS]}/{total}
            </p>
          </div>
          <div className="h-1 rounded-full bg-slate-800/60 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.round((counts[dominantNS] / total) * 100)}%` }}
              transition={{ duration: 0.5 }}
              className="h-full bg-gradient-to-r from-purple-500 to-amber-500"
            />
          </div>
          <p className="text-[10px] text-slate-400 leading-tight mt-1.5">
            {NS_META[dominantNS].lay}
          </p>
        </div>

        <div className="rounded-lg border border-purple-500/15 bg-[#080E1A] p-2.5">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <p className="text-[11px] font-bold text-purple-300">
              {EW_META[dominantEW].label}
            </p>
            <p className="text-[11px] font-mono text-white">
              {counts[dominantEW]}/{counts.east + counts.west || 1}
            </p>
          </div>
          <p className="text-[10px] text-slate-400 leading-tight">
            {EW_META[dominantEW].lay}
          </p>
        </div>
      </div>
    </Card>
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
      infoTooltip="Configuraciones geométricas que forman varios planetas a la vez. Stellium = 3+ planetas en el mismo signo/casa (concentración temática). Gran Trígono = 3 planetas en trígono (talento natural). T-cuadrada = 2 en oposición + uno cuadra a ambos (tensión motora). Yod = 'dedo de Dios', destino específico. Tenerlos o no marca regiones donde tu carta es especialmente concentrada o equilibrada."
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
      infoTooltip="Mirada de astrología clásica (siglos II al XVII). Dignidades: 'fortaleza' de cada planeta según el signo donde está (domicilio, exaltación, caída, etc.). Almuten Figuris: planeta más fuerte de toda la carta, gobernante implícito. Regente del Ascendente: el planeta que rige tu signo asciendente — es como tu 'representante personal'. Estos puntos son la base de la interpretación pre-moderna."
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
      infoTooltip="Las Partes Árabes son puntos calculados (no planetas) que la astrología medieval árabe-helenística usaba para precisar áreas de vida. Parte de Fortuna = Asc + Luna − Sol (recursos materiales, suerte). Parte de Spiritus = Asc + Sol − Luna (vocación, propósito). Hay 12 partes que cubren amor, hijos, enemigos, viajes, etc. Cada una se ubica en un signo y casa, y se lee como una etiqueta narrativa adicional."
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
      infoTooltip="Estrellas reales (no planetas) que coinciden por longitud eclíptica con un punto de tu carta — orbe ≤1.5°. Reales = Aldebarán, Regulus, Antares, Fomalhaut (las 4 'guardianas'). Cada una se asocia con una cualidad: liderazgo, ambición, espiritualidad, etc. Si una estrella se 'pega' a tu Sol o Asc, su tema se vuelve parte de tu identidad. Si no hay conjunciones, simplemente no hay ese tipo de amplificación en tu carta — no es malo."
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
  infoTooltip,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  askPrompt?: string;
  onAsk?: (prompt: string) => void;
  // Si viene, agrega un botón (?) que abre un popover con esta explicación.
  // Útil para definir "qué es Big Three / Balance elemental / etc." sin
  // saturar el subtitle.
  infoTooltip?: string;
}) {
  return (
    <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-3 sm:p-4 flex flex-col">
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <span className="text-amber-300 mt-0.5 shrink-0" aria-hidden="true">
            {icon}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-bold text-white truncate">{title}</h3>
              {infoTooltip && <InfoPopover content={infoTooltip} label={title} />}
            </div>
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
