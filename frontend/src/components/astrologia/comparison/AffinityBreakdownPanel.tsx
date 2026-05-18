"use client";

import { useMemo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X, Sparkles, Heart, MessageCircle, Briefcase, Shield, Flame, Sprout, Eye } from "lucide-react";
import type { PairwiseComparison, SynastryAspect } from "./types";

/**
 * AffinityBreakdownPanel — modal que abre cuando el usuario hace click en
 * el score Discepolo de un par. Toma los aspectos cruzados y los
 * clasifica por área de la vida, mostrando un sub-score por área con
 * los aspectos que más contribuyen y un texto explicativo accesible para
 * usuarios no expertos.
 *
 * Áreas (planetary domains):
 *   - Identidad (Sol, Ascendente, Medio Cielo)
 *   - Emocional (Luna, Fondo Cielo)
 *   - Comunicación (Mercurio)
 *   - Romance / Atracción (Venus + Marte)
 *   - Crecimiento (Júpiter)
 *   - Compromiso (Saturno)
 *   - Transformación / Karma (Plutón, Quirón, Nodo Lunar)
 *
 * Cada aspecto contribuye un peso al área correspondiente:
 *   - Trígono/Sextil:    +(10 - orb) puntos (armonía)
 *   - Conjunción:        +(8 - orb) puntos (intensidad neutra)
 *   - Cuadratura/Oposición: -(8 - orb)/2 puntos (fricción, pero también motor)
 *
 * El neto se normaliza a 0-100% por área.
 */

interface AffinityBreakdownPanelProps {
  pair: PairwiseComparison;
  onClose: () => void;
  onAsk?: (prompt: string) => void;
}

const AREAS = [
  {
    id: "identidad",
    label: "Identidad",
    sub: "Esencia, cómo se ven y proyectan",
    planets: ["sun", "ascendant", "medium_coeli"],
    icon: <Eye size={14} />,
    color: "amber",
    explanation:
      "Mide qué tan reconocidos se sienten el uno por el otro. Aspectos entre los Soles, los Ascendentes y los Medios Cielo indican si sus formas de ser y sus proyectos de vida resuenan.",
  },
  {
    id: "emocional",
    label: "Emocional",
    sub: "Hogar, intimidad afectiva",
    planets: ["moon", "imum_coeli"],
    icon: <Heart size={14} />,
    color: "rose",
    explanation:
      "Aspectos a la Luna y al Fondo Cielo. Mide la sintonía emocional, el confort en el día a día, y si pueden construir un refugio íntimo juntos.",
  },
  {
    id: "comunicacion",
    label: "Comunicación",
    sub: "Cómo conversan, debaten y aprenden",
    planets: ["mercury"],
    icon: <MessageCircle size={14} />,
    color: "cyan",
    explanation:
      "Aspectos de Mercurio. Mide la facilidad para hablarse, entenderse, intercambiar ideas y resolver malentendidos.",
  },
  {
    id: "romance",
    label: "Romance / Atracción",
    sub: "Química física y afectiva",
    planets: ["venus", "mars"],
    icon: <Flame size={14} />,
    color: "pink",
    explanation:
      "Aspectos entre Venus (afecto, placer) y Marte (deseo, acción). La 'química' clásica de pareja: atracción física, formas de querer y querer ser querido.",
  },
  {
    id: "crecimiento",
    label: "Crecimiento",
    sub: "Aprendizaje y expansión juntos",
    planets: ["jupiter"],
    icon: <Sprout size={14} />,
    color: "emerald",
    explanation:
      "Aspectos de Júpiter. Mide qué tanto se ayudan a crecer, aprender, salir de zonas de confort y celebrar la vida juntos.",
  },
  {
    id: "compromiso",
    label: "Compromiso",
    sub: "Durabilidad y estructura",
    planets: ["saturn"],
    icon: <Shield size={14} />,
    color: "stone",
    explanation:
      "Aspectos de Saturno. Mide la capacidad de sostener el vínculo en el tiempo, asumir responsabilidades y construir estructura juntos. Suele ser exigente pero esencial para relaciones duraderas.",
  },
  {
    id: "karma",
    label: "Transformación",
    sub: "Cambio profundo / karma",
    planets: ["pluto", "chiron", "mean_north_lunar_node", "true_north_lunar_node"],
    icon: <Briefcase size={14} />,
    color: "violet",
    explanation:
      "Aspectos a Plutón, Quirón y los Nodos Lunares. Mide qué tan profundamente los transforma este vínculo: pueden ser dolorosos pero suelen ser los más significativos para la evolución personal.",
  },
] as const;

type AreaId = (typeof AREAS)[number]["id"];

const COLOR_STYLES: Record<string, { border: string; bg: string; text: string; bar: string }> = {
  amber: {
    border: "border-amber-500/30",
    bg: "bg-amber-500/[0.07]",
    text: "text-amber-300",
    bar: "bg-gradient-to-r from-amber-500 to-yellow-400",
  },
  rose: {
    border: "border-rose-500/30",
    bg: "bg-rose-500/[0.07]",
    text: "text-rose-300",
    bar: "bg-gradient-to-r from-rose-500 to-pink-400",
  },
  cyan: {
    border: "border-cyan-500/30",
    bg: "bg-cyan-500/[0.07]",
    text: "text-cyan-300",
    bar: "bg-gradient-to-r from-cyan-500 to-sky-400",
  },
  pink: {
    border: "border-pink-500/30",
    bg: "bg-pink-500/[0.07]",
    text: "text-pink-300",
    bar: "bg-gradient-to-r from-pink-500 to-rose-400",
  },
  emerald: {
    border: "border-emerald-500/30",
    bg: "bg-emerald-500/[0.07]",
    text: "text-emerald-300",
    bar: "bg-gradient-to-r from-emerald-500 to-teal-400",
  },
  stone: {
    border: "border-stone-500/30",
    bg: "bg-stone-500/[0.07]",
    text: "text-stone-300",
    bar: "bg-gradient-to-r from-stone-400 to-slate-400",
  },
  violet: {
    border: "border-violet-500/30",
    bg: "bg-violet-500/[0.07]",
    text: "text-violet-300",
    bar: "bg-gradient-to-r from-violet-500 to-purple-400",
  },
};

const PLANET_DISPLAY: Record<string, string> = {
  sun: "Sol", moon: "Luna", mercury: "Mercurio", venus: "Venus", mars: "Marte",
  jupiter: "Júpiter", saturn: "Saturno", uranus: "Urano", neptune: "Neptuno",
  pluto: "Plutón", chiron: "Quirón",
  ascendant: "Asc", medium_coeli: "MC", descendant: "Desc", imum_coeli: "IC",
  mean_north_lunar_node: "Nodo N", true_north_lunar_node: "Nodo N",
};

const ASPECT_DISPLAY: Record<string, { label: string; nature: "harmonic" | "neutral" | "tense" }> = {
  trine: { label: "trígono", nature: "harmonic" },
  sextile: { label: "sextil", nature: "harmonic" },
  conjunction: { label: "conjunción", nature: "neutral" },
  square: { label: "cuadratura", nature: "tense" },
  opposition: { label: "oposición", nature: "tense" },
  quincunx: { label: "quincuncio", nature: "tense" },
  semisextile: { label: "semisextil", nature: "neutral" },
};

function normalizePlanet(name: string | undefined): string {
  if (!name) return "";
  return name.toLowerCase().replace(/\s+/g, "_");
}

function classifyAspect(asp: SynastryAspect): {
  area: AreaId | null;
  net: number;
  isHarmonic: boolean;
  isTense: boolean;
} {
  const p1 = normalizePlanet(asp.p1_name || asp.p1);
  const p2 = normalizePlanet(asp.p2_name || asp.p2);
  const orb = asp.orbit ?? 5;
  const aspect = (asp.aspect || "").toLowerCase();
  const meta = ASPECT_DISPLAY[aspect];
  if (!meta) return { area: null, net: 0, isHarmonic: false, isTense: false };

  // Determinar el área: ambos planetas deben pertenecer al área. Si solo
  // uno pertenece, también se cuenta (con peso menor). Para Venus/Marte
  // cruzados, el área es "romance" si los dos están en {venus, mars}.
  let bestArea: AreaId | null = null;
  let bothMatch = false;
  for (const area of AREAS) {
    const inP1 = (area.planets as readonly string[]).includes(p1);
    const inP2 = (area.planets as readonly string[]).includes(p2);
    if (inP1 && inP2) {
      bestArea = area.id;
      bothMatch = true;
      break;
    }
    if ((inP1 || inP2) && bestArea === null) {
      bestArea = area.id;
    }
  }
  if (!bestArea) return { area: null, net: 0, isHarmonic: false, isTense: false };

  // Peso por exactitud (más cerca al orbe 0 = mayor peso).
  const base = Math.max(0, 10 - orb);
  let net = 0;
  if (meta.nature === "harmonic") net = bothMatch ? base : base * 0.6;
  else if (meta.nature === "neutral") net = (bothMatch ? base : base * 0.6) * 0.8;
  else net = -(bothMatch ? base : base * 0.6) * 0.5; // tenso descuenta menos que arma suma

  return {
    area: bestArea,
    net,
    isHarmonic: meta.nature === "harmonic",
    isTense: meta.nature === "tense",
  };
}

export function AffinityBreakdownPanel({
  pair,
  onClose,
  onAsk,
}: AffinityBreakdownPanelProps) {
  const prefersReduced = useReducedMotion();

  // Computamos el desglose por área.
  const breakdown = useMemo(() => {
    const map: Record<
      AreaId,
      {
        net: number;
        aspects: Array<{ aspect: SynastryAspect; net: number; isHarmonic: boolean; isTense: boolean }>;
      }
    > = {} as Record<AreaId, { net: number; aspects: Array<{ aspect: SynastryAspect; net: number; isHarmonic: boolean; isTense: boolean }> }>;
    for (const area of AREAS) map[area.id] = { net: 0, aspects: [] };
    for (const asp of pair.aspects || []) {
      const c = classifyAspect(asp);
      if (!c.area) continue;
      map[c.area].net += c.net;
      map[c.area].aspects.push({ aspect: asp, net: c.net, isHarmonic: c.isHarmonic, isTense: c.isTense });
    }
    // Normalizamos a 0-100%: cap superior a 30 (similar a Discepolo) y
    // cap inferior a 0 (tenso fuerte sigue mostrándose como bajo, no negativo).
    return AREAS.map((area) => {
      const data = map[area.id];
      const pct = Math.max(0, Math.min(100, Math.round((data.net / 25) * 100)));
      // Top 3 aspectos por |peso|
      const top = [...data.aspects]
        .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
        .slice(0, 3);
      return {
        ...area,
        net: data.net,
        pct,
        aspects: top,
        nAspects: data.aspects.length,
      };
    });
  }, [pair]);

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      };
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
      {...motionProps}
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
                · Cómo se distribuye en 7 áreas de la vida.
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
            {breakdown.map((area) => (
              <AreaRow
                key={area.id}
                area={area}
                a_name={pair.a_name}
                b_name={pair.b_name}
                onAsk={onAsk}
                onClose={onClose}
              />
            ))}
          </div>

          {/* Pie */}
          <div className="px-5 py-3 border-t border-purple-500/15 text-[10px] text-slate-500 leading-relaxed">
            <strong className="text-purple-300">Cómo leer:</strong> cada área
            suma puntos por aspectos armónicos (trígonos, sextiles), pondera
            las conjunciones (intensifican el tema) y resta — con peso menor —
            por aspectos tensos (cuadraturas, oposiciones). Una barra alta no
            es &ldquo;mejor&rdquo;: las tensiones también construyen vínculos
            transformadores. Click en cualquier área para preguntar a Eros.
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

function AreaRow({
  area,
  a_name,
  b_name,
  onAsk,
  onClose,
}: {
  area: {
    id: string;
    label: string;
    sub: string;
    icon: React.ReactNode;
    color: string;
    explanation: string;
    net: number;
    pct: number;
    aspects: Array<{ aspect: SynastryAspect; net: number; isHarmonic: boolean; isTense: boolean }>;
    nAspects: number;
  };
  a_name: string;
  b_name: string;
  onAsk?: (prompt: string) => void;
  onClose: () => void;
}) {
  const styles = COLOR_STYLES[area.color] || COLOR_STYLES.amber;
  const handleAsk = () => {
    if (!onAsk) return;
    const aspectList = area.aspects
      .map((a) => {
        const p1 = a.aspect.p1_name || a.aspect.p1 || "?";
        const p2 = a.aspect.p2_name || a.aspect.p2 || "?";
        const asp = (a.aspect.aspect || "").toLowerCase();
        return `${p1} ${asp} ${p2}`;
      })
      .join(", ");
    onAsk(
      `En el área de ${area.label.toLowerCase()} entre ${a_name} y ${b_name}, los aspectos más destacados son: ${aspectList || "ninguno significativo"}. Explícame qué dinámica concreta crea esto en su relación y qué pueden trabajar.`
    );
    onClose();
  };

  return (
    <button
      onClick={onAsk ? handleAsk : undefined}
      disabled={!onAsk}
      className={`w-full text-left rounded-xl border ${styles.border} ${styles.bg} p-3 transition-colors ${
        onAsk ? "hover:border-opacity-60 hover:bg-opacity-30 cursor-pointer" : "cursor-default"
      }`}
    >
      <div className="flex items-start gap-3">
        <span className={`${styles.text} shrink-0 mt-0.5`}>{area.icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2 mb-1">
            <h4 className="text-sm font-bold text-white">{area.label}</h4>
            <div className="flex items-baseline gap-1 shrink-0">
              <span className={`text-lg font-black ${styles.text}`}>{area.pct}</span>
              <span className="text-[10px] text-slate-600">%</span>
            </div>
          </div>
          <p className="text-[10px] text-slate-500 leading-tight mb-1.5">
            {area.sub} · {area.nAspects} {area.nAspects === 1 ? "aspecto" : "aspectos"}
          </p>
          {/* Barra de progreso */}
          <div className="h-1.5 rounded-full bg-slate-800/60 overflow-hidden mb-2">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${area.pct}%` }}
              transition={{ duration: 0.6, ease: "easeOut" }}
              className={`h-full rounded-full ${styles.bar}`}
            />
          </div>
          {/* Explicación */}
          <p className="text-[11px] text-slate-400 leading-snug">
            {area.explanation}
          </p>
          {/* Aspectos top */}
          {area.aspects.length > 0 && (
            <ul className="mt-2 space-y-0.5">
              {area.aspects.map((a, i) => {
                const p1 = a.aspect.p1_name || a.aspect.p1 || "";
                const p2 = a.aspect.p2_name || a.aspect.p2 || "";
                const p1Display = PLANET_DISPLAY[normalizePlanet(p1)] || p1;
                const p2Display = PLANET_DISPLAY[normalizePlanet(p2)] || p2;
                const aspMeta = ASPECT_DISPLAY[(a.aspect.aspect || "").toLowerCase()];
                const aspLabel = aspMeta?.label || a.aspect.aspect || "—";
                return (
                  <li
                    key={i}
                    className="flex items-baseline gap-1.5 text-[10px] text-slate-400"
                  >
                    <span
                      className={
                        a.isHarmonic
                          ? "text-emerald-400"
                          : a.isTense
                          ? "text-rose-400"
                          : "text-purple-400"
                      }
                    >
                      •
                    </span>
                    <span className="font-semibold text-slate-300">{p1Display}</span>
                    <span className="italic text-slate-500">{aspLabel}</span>
                    <span className="font-semibold text-slate-300">{p2Display}</span>
                    <span className="ml-auto font-mono text-[9px] text-slate-600">
                      {a.aspect.orbit?.toFixed(1)}°
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {onAsk && (
            <p className={`mt-2 text-[10px] font-bold ${styles.text} flex items-center gap-1`}>
              <Sparkles size={9} /> Click para profundizar
            </p>
          )}
        </div>
      </div>
    </button>
  );
}
