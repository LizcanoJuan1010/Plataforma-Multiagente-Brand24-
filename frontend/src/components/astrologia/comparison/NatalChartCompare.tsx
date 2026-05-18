"use client";

import { useMemo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Sparkles, Flame, Wind, Droplets, Mountain, Info } from "lucide-react";
import type { CompareResponse, SubjectChartData } from "./types";
import { NatalChartSVG } from "../NatalChartSVG";

/**
 * NatalChartCompare — la "tab Cartas Natales" en la vista de comparación.
 *
 * Muestra dashboards side-by-side de las cartas natales:
 *   1. Big Three de cada persona (Sol / Luna / ASC) — la trinidad fundamental.
 *   2. Balance elemental por persona — gráfica visual de fuego/tierra/aire/agua.
 *   3. Balance de modalidades — cardinal/fijo/mutable.
 *   4. Tabla de planetas comparada — toda la carta lado a lado.
 *
 * Para no-expertos: cada métrica tiene su explicación en lenguaje
 * cotidiano. Para expertos: los valores numéricos están todos visibles.
 */

const PLANET_SYMBOLS: Record<string, string> = {
  sun: "☉", moon: "☽", mercury: "☿", venus: "♀", mars: "♂",
  jupiter: "♃", saturn: "♄", uranus: "♅", neptune: "♆", pluto: "♇",
  chiron: "⚷", ascendant: "↑", medium_coeli: "MC",
};

const PLANET_LABEL: Record<string, string> = {
  sun: "Sol", moon: "Luna", mercury: "Mercurio", venus: "Venus",
  mars: "Marte", jupiter: "Júpiter", saturn: "Saturno",
  uranus: "Urano", neptune: "Neptuno", pluto: "Plutón",
  chiron: "Quirón", ascendant: "Ascendente", medium_coeli: "Medio Cielo",
};

const PLANET_MEANING: Record<string, string> = {
  sun: "esencia, ego, identidad",
  moon: "emociones, hogar, necesidades",
  mercury: "mente, comunicación",
  venus: "afecto, placer, valores",
  mars: "deseo, acción, conflicto",
  jupiter: "expansión, suerte, fe",
  saturn: "estructura, deber, límite",
  uranus: "ruptura, originalidad",
  neptune: "sueños, espiritualidad",
  pluto: "poder, transformación",
  chiron: "herida-maestra, sanación",
  ascendant: "máscara social, presentación",
  medium_coeli: "vocación pública, propósito",
};

const ZODIAC_SYMBOLS: Record<string, string> = {
  Aries: "♈", Taurus: "♉", Gemini: "♊", Cancer: "♋", Leo: "♌",
  Virgo: "♍", Libra: "♎", Scorpio: "♏", Sagittarius: "♐",
  Capricorn: "♑", Aquarius: "♒", Pisces: "♓",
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

const ELEMENT_META = {
  fire: { label: "Fuego", icon: <Flame size={11} />, color: "text-orange-300", bar: "bg-orange-500/70", lay: "Energía, acción, entusiasmo" },
  earth: { label: "Tierra", icon: <Mountain size={11} />, color: "text-green-300", bar: "bg-green-500/70", lay: "Pragmatismo, cuerpo, recursos" },
  air: { label: "Aire", icon: <Wind size={11} />, color: "text-cyan-300", bar: "bg-cyan-500/70", lay: "Ideas, comunicación, sociabilidad" },
  water: { label: "Agua", icon: <Droplets size={11} />, color: "text-blue-300", bar: "bg-blue-500/70", lay: "Emoción, intuición, vínculo" },
} as const;

const MODALITY_META = {
  cardinal: { label: "Cardinal", lay: "Inician, lideran, abren ciclos" },
  fixed: { label: "Fijo", lay: "Persisten, estabilizan, profundizan" },
  mutable: { label: "Mutable", lay: "Adaptan, fluyen, cierran ciclos" },
} as const;

const PLANET_KEYS = [
  "sun", "moon", "mercury", "venus", "mars",
  "jupiter", "saturn", "uranus", "neptune", "pluto",
];

interface NatalChartCompareProps {
  data: CompareResponse;
  /** user_id para resolver las SVGs de cada carta via /api/astrology/charts/natal/svg */
  userId?: string;
  /** subject_ids en el mismo orden que data.subjects[] — necesario para
   *  cargar la SVG de cada uno. Si no viene, el componente sigue mostrando
   *  los dashboards de datos pero no renderiza las ruedas visuales. */
  subjectIds?: string[];
  onAskAgent?: (prompt: string) => void;
}

export function NatalChartCompare({
  data,
  userId,
  subjectIds,
  onAskAgent,
}: NatalChartCompareProps) {
  const prefersReduced = useReducedMotion();
  const subjects = data.subjects;

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3 },
      };

  return (
    <motion.div
      {...motionProps}
      className="px-3 sm:px-5 py-4 space-y-6"
    >
      {/* Intro */}
      <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.06] to-purple-500/[0.04] p-4">
        <div className="flex items-start gap-2 mb-1">
          <Info size={13} className="text-amber-300 shrink-0 mt-0.5" />
          <h3 className="text-sm font-bold text-white">
            Cartas natales lado a lado
          </h3>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Compara la energía base de cada persona: dónde tienen su Sol, Luna y
          Ascendente, qué elementos dominan en su carta, qué modalidad los
          mueve. Ideal para ver complementariedades antes de hablar de
          aspectos cruzados.
        </p>
      </div>

      {/* Sección 0: Ruedas natales SVG side-by-side ────────────────────
          Reusa el componente NatalChartSVG (fetchea de
          /api/astrology/charts/natal/svg). Cada rueda se carga en paralelo.
          La grilla se adapta: 1 col en mobile, 2 en sm+, 3 en lg+ (capeado al
          # de sujetos). */}
      {userId && subjectIds && subjectIds.length > 0 && (
        <Section
          title="Ruedas natales"
          subtitle="La imagen completa de cada carta — planetas, casas y aspectos"
        >
          <div
            className={`grid grid-cols-1 ${
              subjects.length >= 2 ? "lg:grid-cols-2" : ""
            } ${subjects.length >= 3 ? "xl:grid-cols-3" : ""} gap-3`}
          >
            {subjects.map((s, i) => {
              const sid = subjectIds[i];
              return (
                <div
                  key={`chart-${sid || i}`}
                  className="flex flex-col gap-2"
                >
                  <div className="flex items-baseline justify-between gap-2 px-1">
                    <h4 className="text-sm font-bold text-white truncate">
                      {s.name}
                    </h4>
                    <p className="text-[10px] text-slate-500 shrink-0">
                      {s.birth_date}
                      {s.birth_time && ` · ${s.birth_time}`}
                    </p>
                  </div>
                  <NatalChartSVG userId={userId} subjectId={sid} />
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {/* Sección 1: Big Three side-by-side */}
      <Section
        title="Big Three — la trinidad fundamental"
        subtitle="Sol = esencia · Luna = emociones · Ascendente = presentación"
      >
        <div className={`grid grid-cols-1 sm:grid-cols-${Math.min(subjects.length, 2)} ${subjects.length >= 3 ? "lg:grid-cols-3" : ""} gap-3`}>
          {subjects.map((s, i) => (
            <BigThreeCard
              key={i}
              subject={s}
              onAskAgent={onAskAgent}
            />
          ))}
        </div>
      </Section>

      {/* Sección 2: Balance elemental comparado */}
      <Section
        title="Balance elemental"
        subtitle="Qué elemento domina en cada carta (fuego, tierra, aire, agua)"
      >
        <div className="space-y-3">
          {subjects.map((s, i) => (
            <ElementBalanceRow
              key={i}
              subject={s}
              onAskAgent={onAskAgent}
            />
          ))}
        </div>
      </Section>

      {/* Sección 3: Balance de modalidades */}
      <Section
        title="Modalidades"
        subtitle="Cardinal · Fijo · Mutable — cómo arrancan, sostienen y cierran"
      >
        <div className="space-y-3">
          {subjects.map((s, i) => (
            <ModalityBalanceRow
              key={i}
              subject={s}
              onAskAgent={onAskAgent}
            />
          ))}
        </div>
      </Section>

      {/* Sección 4: Tabla de planetas comparada */}
      <Section
        title="Todos los planetas comparados"
        subtitle="Posición de cada planeta en cada carta — útil para ver patrones"
      >
        <PlanetsTable subjects={subjects} onAskAgent={onAskAgent} />
      </Section>
    </motion.div>
  );
}

// ─── Sub-componentes ───

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="flex items-center gap-2 mb-2.5">
        <Sparkles size={11} className="text-amber-300" />
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300/80">
            {title}
          </p>
          {subtitle && (
            <p className="text-[10px] text-slate-500 normal-case tracking-normal">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

function BigThreeCard({
  subject,
  onAskAgent,
}: {
  subject: SubjectChartData;
  onAskAgent?: (prompt: string) => void;
}) {
  const sun = subject.planets?.sun;
  const moon = subject.planets?.moon;
  const asc = subject.planets?.ascendant;
  const handleAsk = (key: string) => {
    if (!onAskAgent) return;
    const p = subject.planets?.[key];
    if (!p) return;
    onAskAgent(
      `Explícame qué significa que ${subject.name} tenga ${PLANET_LABEL[key]} en ${p.sign} (${Math.floor(p.position)}°) en términos prácticos y cotidianos.`
    );
  };
  return (
    <div className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.05] to-amber-500/[0.03] p-4">
      <h4 className="text-sm font-bold text-white mb-3">{subject.name}</h4>
      <div className="space-y-2">
        <BigThreeRow
          icon="☉"
          label="Sol"
          lay="quién es en esencia"
          sign={sun?.sign}
          position={sun?.position}
          color="text-amber-300"
          onClick={onAskAgent && sun ? () => handleAsk("sun") : undefined}
        />
        <BigThreeRow
          icon="☽"
          label="Luna"
          lay="cómo siente y se conforta"
          sign={moon?.sign}
          position={moon?.position}
          color="text-slate-300"
          onClick={onAskAgent && moon ? () => handleAsk("moon") : undefined}
        />
        <BigThreeRow
          icon="↑"
          label="Ascendente"
          lay="cómo se presenta al mundo"
          sign={asc?.sign}
          position={asc?.position}
          color="text-purple-300"
          onClick={onAskAgent && asc ? () => handleAsk("ascendant") : undefined}
        />
      </div>
    </div>
  );
}

function BigThreeRow({
  icon,
  label,
  lay,
  sign,
  position,
  color,
  onClick,
}: {
  icon: string;
  label: string;
  lay: string;
  sign?: string;
  position?: number;
  color: string;
  onClick?: () => void;
}) {
  const zodiac = sign ? ZODIAC_SYMBOLS[sign] || "" : "";
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      className={`w-full text-left rounded-lg border border-purple-500/10 bg-[#080E1A] px-3 py-2 transition-all ${
        onClick
          ? "hover:border-purple-500/30 hover:bg-purple-500/[0.05] cursor-pointer"
          : "cursor-default"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`${color} text-lg font-bold w-5 text-center shrink-0`}>
          {icon}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-white">{label}</span>
            {sign ? (
              <span className="text-[11px] font-mono text-slate-300">
                <span className={`${color} mr-1`}>{zodiac}</span>
                {sign}{" "}
                {position !== undefined && (
                  <span className="text-slate-500">{Math.floor(position)}°</span>
                )}
              </span>
            ) : (
              <span className="text-[10px] text-slate-600">—</span>
            )}
          </div>
          <p className="text-[10px] text-slate-500 leading-tight">{lay}</p>
        </div>
      </div>
    </button>
  );
}

function ElementBalanceRow({
  subject,
  onAskAgent,
}: {
  subject: SubjectChartData;
  onAskAgent?: (prompt: string) => void;
}) {
  const counts = useMemo(() => {
    const c = { fire: 0, earth: 0, air: 0, water: 0 };
    for (const key of PLANET_KEYS) {
      const p = subject.planets?.[key];
      if (!p?.sign) continue;
      const el = SIGN_TO_ELEMENT[p.sign];
      if (el) c[el]++;
    }
    return c;
  }, [subject]);
  const fallbackTotal = counts.fire + counts.earth + counts.air + counts.water;
  // Preferimos % ponderados de Kerykeion (mismos que el SVG).
  const ed = subject.element_distribution;
  const hasOfficial = !!(
    ed &&
    (ed.fire_percentage !== undefined ||
      ed.earth_percentage !== undefined ||
      ed.air_percentage !== undefined ||
      ed.water_percentage !== undefined)
  );
  const pctByEl = {
    fire: hasOfficial ? Math.round(ed!.fire_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.fire / fallbackTotal) * 100) : 0,
    earth: hasOfficial ? Math.round(ed!.earth_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.earth / fallbackTotal) * 100) : 0,
    air: hasOfficial ? Math.round(ed!.air_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.air / fallbackTotal) * 100) : 0,
    water: hasOfficial ? Math.round(ed!.water_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.water / fallbackTotal) * 100) : 0,
  };
  const dominant = (Object.entries(pctByEl) as Array<[keyof typeof counts, number]>).reduce(
    (acc, [k, v]) => (v > acc[1] ? [k, v] : acc),
    ["fire", 0] as [keyof typeof counts, number]
  )[0];

  return (
    <div className="rounded-xl border border-purple-500/15 bg-[#0B1120] p-3">
      <div className="flex items-baseline justify-between mb-2">
        <h4 className="text-sm font-bold text-white">{subject.name}</h4>
        <p className="text-[10px] text-slate-500">
          Dominante:{" "}
          <span className={ELEMENT_META[dominant].color}>
            {ELEMENT_META[dominant].label}
          </span>
        </p>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {(Object.keys(counts) as Array<keyof typeof counts>).map((k) => {
          const meta = ELEMENT_META[k];
          const pct = pctByEl[k];
          return (
            <button
              key={k}
              onClick={
                onAskAgent
                  ? () =>
                      onAskAgent(
                        `${subject.name} tiene ${pct}% de ${meta.label.toLowerCase()} (${counts[k]} planetas). ¿Qué dice esto sobre su forma de moverse en el mundo?`
                      )
                  : undefined
              }
              disabled={!onAskAgent}
              className="rounded-lg border border-purple-500/10 bg-[#080E1A] p-1.5 text-center hover:border-purple-500/30 transition-colors disabled:cursor-default disabled:hover:border-purple-500/10"
            >
              <div className={`flex items-center justify-center gap-1 ${meta.color}`}>
                {meta.icon}
                <span className="text-[10px] font-bold uppercase">
                  {meta.label}
                </span>
              </div>
              <p className="text-lg font-black text-white leading-tight mt-0.5">
                {pct}%
              </p>
              <p className="text-[9px] text-slate-500">{counts[k]} planetas</p>
              <div className="h-1 rounded-full bg-slate-800/60 overflow-hidden mt-1">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.5 }}
                  className={`h-full ${meta.bar}`}
                />
              </div>
            </button>
          );
        })}
      </div>
      <p className="text-[10px] text-slate-500 mt-2 italic leading-tight">
        {ELEMENT_META[dominant].lay} — la energía dominante.
      </p>
    </div>
  );
}

function ModalityBalanceRow({
  subject,
  onAskAgent,
}: {
  subject: SubjectChartData;
  onAskAgent?: (prompt: string) => void;
}) {
  const counts = useMemo(() => {
    const c = { cardinal: 0, fixed: 0, mutable: 0 };
    for (const key of PLANET_KEYS) {
      const p = subject.planets?.[key];
      if (!p?.sign) continue;
      const m = SIGN_TO_MODALITY[p.sign];
      if (m) c[m]++;
    }
    return c;
  }, [subject]);
  const fallbackTotal = counts.cardinal + counts.fixed + counts.mutable;
  const qd = subject.quality_distribution;
  const hasOfficial = !!(
    qd &&
    (qd.cardinal_percentage !== undefined ||
      qd.fixed_percentage !== undefined ||
      qd.mutable_percentage !== undefined)
  );
  const pctByMode = {
    cardinal: hasOfficial ? Math.round(qd!.cardinal_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.cardinal / fallbackTotal) * 100) : 0,
    fixed: hasOfficial ? Math.round(qd!.fixed_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.fixed / fallbackTotal) * 100) : 0,
    mutable: hasOfficial ? Math.round(qd!.mutable_percentage || 0) : fallbackTotal > 0 ? Math.round((counts.mutable / fallbackTotal) * 100) : 0,
  };
  const dominant = (Object.entries(pctByMode) as Array<[keyof typeof counts, number]>).reduce(
    (acc, [k, v]) => (v > acc[1] ? [k, v] : acc),
    ["cardinal", 0] as [keyof typeof counts, number]
  )[0];

  return (
    <div className="rounded-xl border border-purple-500/15 bg-[#0B1120] p-3">
      <div className="flex items-baseline justify-between mb-2">
        <h4 className="text-sm font-bold text-white">{subject.name}</h4>
        <p className="text-[10px] text-slate-500">
          Dominante:{" "}
          <span className="text-amber-300">
            {MODALITY_META[dominant].label}
          </span>
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(counts) as Array<keyof typeof counts>).map((k) => {
          const meta = MODALITY_META[k];
          const pct = pctByMode[k];
          return (
            <button
              key={k}
              onClick={
                onAskAgent
                  ? () =>
                      onAskAgent(
                        `${subject.name} tiene ${pct}% en signos ${meta.label.toLowerCase()}s (${counts[k]} planetas). ¿Qué implica para su forma de moverse?`
                      )
                  : undefined
              }
              disabled={!onAskAgent}
              className="rounded-lg border border-purple-500/10 bg-[#080E1A] p-2 hover:border-purple-500/30 transition-colors text-left disabled:cursor-default disabled:hover:border-purple-500/10"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
                {meta.label}
              </p>
              <p className="text-base font-black text-white leading-tight mt-0.5">
                {pct}% <span className="text-[10px] text-slate-500 font-normal">({counts[k]})</span>
              </p>
              <p className="text-[9px] text-slate-500 leading-tight mt-0.5">
                {meta.lay}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PlanetsTable({
  subjects,
  onAskAgent,
}: {
  subjects: SubjectChartData[];
  onAskAgent?: (prompt: string) => void;
}) {
  return (
    <div className="rounded-xl border border-purple-500/15 bg-[#0B1120] overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-purple-500/15">
            <th className="px-3 py-2 text-left text-[10px] uppercase tracking-wider text-amber-300/70 font-bold">
              Planeta
            </th>
            {subjects.map((s, i) => (
              <th
                key={i}
                className="px-3 py-2 text-left text-[10px] uppercase tracking-wider text-amber-300/70 font-bold"
              >
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PLANET_KEYS.map((key) => (
            <tr
              key={key}
              className="border-b border-purple-500/5 hover:bg-purple-500/[0.03] transition-colors"
            >
              <td className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-amber-300 font-bold w-4 text-center">
                    {PLANET_SYMBOLS[key] || "•"}
                  </span>
                  <div>
                    <p className="text-xs font-semibold text-white">
                      {PLANET_LABEL[key]}
                    </p>
                    <p className="text-[9px] text-slate-500 leading-tight">
                      {PLANET_MEANING[key]}
                    </p>
                  </div>
                </div>
              </td>
              {subjects.map((s, i) => {
                const p = s.planets?.[key];
                if (!p?.sign) {
                  return (
                    <td key={i} className="px-3 py-2 text-slate-600 text-[11px]">
                      —
                    </td>
                  );
                }
                const zodiac = ZODIAC_SYMBOLS[p.sign] || "";
                return (
                  <td
                    key={i}
                    className="px-3 py-2 cursor-pointer hover:bg-amber-500/[0.05]"
                    onClick={
                      onAskAgent
                        ? () =>
                            onAskAgent(
                              `Explícame qué significa que ${s.name} tenga ${PLANET_LABEL[key]} en ${p.sign} (${Math.floor(p.position)}°)${p.retrograde ? " retrógrado" : ""}.`
                            )
                        : undefined
                    }
                  >
                    <p className="text-[11px] font-mono text-white">
                      <span className="text-purple-300 mr-1">{zodiac}</span>
                      {p.sign}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {Math.floor(p.position)}°
                      {p.retrograde && (
                        <span className="ml-1 text-rose-400">Rx</span>
                      )}
                    </p>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
