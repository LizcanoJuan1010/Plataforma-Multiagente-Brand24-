"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Sparkles } from "lucide-react";
import type { BirthProfileMinimal, SubjectChartData } from "./types";

/**
 * Header de la vista de comparación: cards stack horizontales con los
 * datos clave de cada sujeto (nombre, relación, Sol/Luna/Asc/Fase lunar).
 *
 * Layout responsive:
 *   - Mobile (<sm): scroll horizontal con snap.
 *   - Desktop (≥sm): grid hasta 4 columnas, con wrap si N=5-6.
 *
 * Los datos `astroData` vienen del bundle `/api/astrology/compare` y
 * traen las posiciones planetarias. Si no llegaron aún, mostramos
 * solo la metadata básica del profile.
 */

const RELATION_LABELS: Record<string, string> = {
  self: "Yo",
  partner: "Pareja",
  child: "Hijo/a",
  parent: "Padre / Madre",
  friend: "Amistad",
  other: "Otra persona",
};

const RELATION_EMOJI: Record<string, string> = {
  self: "✦",
  partner: "♥",
  child: "✧",
  parent: "❉",
  friend: "❀",
  other: "○",
};

// Símbolos zodiacales (orden 0-11)
const ZODIAC_SYMBOLS: Record<string, string> = {
  Aries: "♈", Ari: "♈",
  Taurus: "♉", Tau: "♉",
  Gemini: "♊", Gem: "♊",
  Cancer: "♋", Can: "♋",
  Leo: "♌",
  Virgo: "♍", Vir: "♍",
  Libra: "♎", Lib: "♎",
  Scorpio: "♏", Sco: "♏",
  Sagittarius: "♐", Sag: "♐",
  Capricorn: "♑", Cap: "♑",
  Aquarius: "♒", Aqu: "♒",
  Pisces: "♓", Pis: "♓",
};

interface ComparisonHeaderProps {
  subjects: BirthProfileMinimal[];
  astroData?: SubjectChartData[];
}

export function ComparisonHeader({ subjects, astroData }: ComparisonHeaderProps) {
  const prefersReduced = useReducedMotion();

  // Layout dinámico: 2 sujetos = grid 2 col, 3 = grid 3, 4 = grid 4 (lg),
  // 5-6 = grid 3 con wrap. En mobile siempre 1 col con scroll horizontal.
  const gridCols = (() => {
    const n = subjects.length;
    if (n <= 2) return "sm:grid-cols-2";
    if (n === 3) return "sm:grid-cols-3";
    if (n === 4) return "sm:grid-cols-2 lg:grid-cols-4";
    return "sm:grid-cols-2 lg:grid-cols-3"; // 5-6
  })();

  return (
    <div className="px-3 sm:px-5 py-3 sm:py-4 border-b border-purple-500/10">
      <div className="flex items-center gap-2 mb-3">
        <Sparkles size={12} className="text-amber-300" />
        <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80">
          {subjects.length} personas en análisis
        </p>
      </div>

      <div className={`grid grid-cols-1 ${gridCols} gap-2 sm:gap-3`}>
        {subjects.map((s, i) => (
          <SubjectCard
            key={s.subject_id || `subj-${i}`}
            profile={s}
            astro={astroData?.[i]}
            delay={prefersReduced ? 0 : i * 0.06}
            reduce={!!prefersReduced}
          />
        ))}
      </div>
    </div>
  );
}

function SubjectCard({
  profile,
  astro,
  delay,
  reduce,
}: {
  profile: BirthProfileMinimal;
  astro?: SubjectChartData;
  delay: number;
  reduce: boolean;
}) {
  const rel = profile.relationship || "other";
  const emoji = RELATION_EMOJI[rel] || "○";
  const label = RELATION_LABELS[rel] || "Persona";

  const sun = astro?.planets?.sun;
  const moon = astro?.planets?.moon;
  const asc = astro?.planets?.ascendant;

  const motionProps = reduce
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { delay, duration: 0.25 },
      };

  return (
    <motion.div
      {...motionProps}
      className="rounded-xl border border-purple-500/20 bg-gradient-to-br from-purple-500/5 to-amber-500/[0.03] p-3 sm:p-4"
    >
      {/* Encabezado: emoji relación + nombre */}
      <div className="flex items-start gap-2 mb-2.5">
        <span
          className="text-amber-300 text-lg leading-none shrink-0 mt-0.5"
          aria-hidden="true"
        >
          {emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white truncate">{profile.name}</p>
          <p className="text-[10px] text-slate-400 truncate">
            {label} · {profile.birth_date}
          </p>
        </div>
      </div>

      {/* Posiciones clave (Sol / Luna / ASC) */}
      <div className="space-y-1.5">
        <PlanetRow
          symbol="☉"
          label="Sol"
          sign={sun?.sign}
          position={sun?.position}
          accent="text-amber-300"
        />
        <PlanetRow
          symbol="☽"
          label="Luna"
          sign={moon?.sign}
          position={moon?.position}
          accent="text-slate-300"
        />
        <PlanetRow
          symbol="↑"
          label="ASC"
          sign={asc?.sign}
          position={asc?.position}
          accent="text-purple-300"
        />
      </div>

      {/* Fase lunar si disponible */}
      {astro?.lunar_phase?.name && (
        <div className="mt-2.5 pt-2 border-t border-purple-500/10">
          <p className="text-[10px] text-slate-500 flex items-center gap-1.5">
            <span aria-hidden="true">{astro.lunar_phase.moon_emoji || "🌙"}</span>
            <span className="truncate">{astro.lunar_phase.name}</span>
          </p>
        </div>
      )}
    </motion.div>
  );
}

function PlanetRow({
  symbol,
  label,
  sign,
  position,
  accent,
}: {
  symbol: string;
  label: string;
  sign?: string;
  position?: number;
  accent: string;
}) {
  if (!sign) {
    return (
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className={`${accent} font-bold w-3 text-center`}>{symbol}</span>
          <span>{label}</span>
        </span>
        <span className="font-mono text-[10px]">—</span>
      </div>
    );
  }
  const zodiacSym = ZODIAC_SYMBOLS[sign] || "";
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="flex items-center gap-1.5 text-slate-400">
        <span className={`${accent} font-bold w-3 text-center`}>{symbol}</span>
        <span>{label}</span>
      </span>
      <span className="font-mono text-[11px] text-slate-200">
        {zodiacSym && (
          <span className={`mr-1 ${accent}`} aria-hidden="true">
            {zodiacSym}
          </span>
        )}
        {sign}
        {position !== undefined && (
          <span className="text-slate-500 ml-1">
            {Math.floor(position)}°
          </span>
        )}
      </span>
    </div>
  );
}
