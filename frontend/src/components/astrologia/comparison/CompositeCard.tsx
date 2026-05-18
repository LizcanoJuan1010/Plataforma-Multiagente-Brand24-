"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Heart, Sparkles } from "lucide-react";
import type { PairwiseComparison } from "./types";

/**
 * Carta compuesta (midpoint) — la "tercera entidad" que es la relación.
 * Solo se renderiza para N=2 (la composite N-way no tiene sentido astrológico).
 *
 * Muestra el Sol/Luna/Venus/ASC compuestos con sus signos y posiciones.
 */

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
  Chiron: "⚷",
};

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

const PLANET_MEANINGS: Record<string, string> = {
  Sun: "Propósito y energía vital de la relación",
  Moon: "Clima emocional y dinámica afectiva",
  Mercury: "Comunicación y entendimiento mental",
  Venus: "Capacidad de armonía, afecto y placer",
  Mars: "Deseo, acción conjunta, conflictos",
  Jupiter: "Crecimiento y expansión compartida",
  Saturn: "Estructura, pruebas, durabilidad",
};

interface CompositeCardProps {
  pair: PairwiseComparison;
  onAskAgent?: (prompt: string) => void;
}

export function CompositeCard({ pair, onAskAgent }: CompositeCardProps) {
  const prefersReduced = useReducedMotion();
  const composite = pair.composite as Record<string, unknown> | undefined;

  if (!composite || composite.error) {
    return null;
  }

  // Extraer los planetas clave del modelo composite.
  // Kerykeion v5 expone Sol, Luna, etc. como props directos.
  const planets = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn"];
  const parsed: Array<{ name: string; sign: string; position: number; house?: string }> = [];

  for (const p of planets) {
    const key = p.toLowerCase();
    const v = composite[key];
    if (v && typeof v === "object") {
      const obj = v as Record<string, unknown>;
      const sign = (obj.sign as string) || "";
      const position = typeof obj.position === "number" ? obj.position : 0;
      const house = (obj.house as string) || "";
      if (sign) parsed.push({ name: p, sign, position, house });
    }
  }

  if (parsed.length === 0) return null;

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, scale: 0.97 },
        animate: { opacity: 1, scale: 1 },
        transition: { duration: 0.3 },
      };

  const sunComposite = parsed.find((p) => p.name === "Sun");
  const moonComposite = parsed.find((p) => p.name === "Moon");

  return (
    <motion.div
      {...motionProps}
      className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.06] via-purple-500/[0.04] to-amber-500/[0.06] p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-start gap-2">
          <Heart size={14} className="text-pink-300 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-white">Carta compuesta</h3>
            <p className="text-[10px] text-slate-500 leading-tight">
              {pair.a_name} + {pair.b_name} · método midpoint
            </p>
          </div>
        </div>
        {onAskAgent && sunComposite && (
          <button
            onClick={() =>
              onAskAgent(
                `La carta compuesta de ${pair.a_name} y ${pair.b_name} tiene el Sol en ${sunComposite.sign} ${Math.floor(sunComposite.position)}°${sunComposite.house ? ` en ${sunComposite.house}` : ""}. ¿Cuál es el propósito de esta relación?`
              )
            }
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 hover:text-amber-200 transition-colors"
          >
            <Sparkles size={9} /> Interpretar
          </button>
        )}
      </div>

      {/* Sol + Luna compuestos destacados */}
      {sunComposite && moonComposite && (
        <div className="grid grid-cols-2 gap-2 mb-3">
          <BigCompositeCard
            label="Sol compuesto"
            sublabel="Propósito"
            planet={sunComposite}
          />
          <BigCompositeCard
            label="Luna compuesta"
            sublabel="Clima emocional"
            planet={moonComposite}
          />
        </div>
      )}

      {/* Resto de planetas compuestos */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
        {parsed
          .filter((p) => p.name !== "Sun" && p.name !== "Moon")
          .map((p) => (
            <MiniCompositeCard key={p.name} planet={p} />
          ))}
      </div>

      <p className="text-[9px] text-slate-600 mt-3 leading-tight italic text-center">
        La carta compuesta representa la &quot;tercera entidad&quot; — la
        relación misma, con su propósito, dinámicas y desafíos.
      </p>
    </motion.div>
  );
}

function BigCompositeCard({
  label,
  sublabel,
  planet,
}: {
  label: string;
  sublabel: string;
  planet: { name: string; sign: string; position: number; house?: string };
}) {
  const zodiacSym = ZODIAC_SYMBOLS[planet.sign] || "";
  return (
    <div className="rounded-xl border border-amber-500/20 bg-[#0B1120] p-3">
      <p className="text-[9px] font-bold uppercase tracking-wider text-amber-300/70 mb-0.5">
        {label}
      </p>
      <div className="flex items-baseline gap-1.5 mb-1">
        <span className="text-2xl text-amber-300 leading-none" aria-hidden="true">
          {PLANET_SYMBOLS[planet.name] || planet.name[0]}
        </span>
        <span className="text-base font-bold text-white">
          {zodiacSym} {planet.sign}
        </span>
        <span className="text-xs text-slate-400 font-mono">
          {Math.floor(planet.position)}°
        </span>
      </div>
      {planet.house && (
        <p className="text-[10px] text-purple-300">{planet.house}</p>
      )}
      <p className="text-[9px] text-slate-500 mt-1 leading-tight">{sublabel}</p>
    </div>
  );
}

function MiniCompositeCard({
  planet,
}: {
  planet: { name: string; sign: string; position: number; house?: string };
}) {
  return (
    <div
      className="rounded-md border border-purple-500/15 bg-[#080E1A] px-1.5 py-1.5 text-center"
      title={`${planet.name} ${planet.sign} ${Math.floor(planet.position)}° ${planet.house || ""}`}
    >
      <p className="text-base leading-none text-purple-300">
        {PLANET_SYMBOLS[planet.name] || planet.name[0]}
      </p>
      <p className="text-[10px] font-bold text-white mt-0.5 truncate">
        {planet.sign}
      </p>
      <p className="text-[9px] text-slate-500">{Math.floor(planet.position)}°</p>
    </div>
  );
}
