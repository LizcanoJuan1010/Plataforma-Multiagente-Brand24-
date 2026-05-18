"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Home, ArrowRightLeft, Sparkles } from "lucide-react";
import type { PairwiseComparison } from "./types";

/**
 * House Overlay Matrix — la materia narrativa más rica de la sinastría
 * clásica. Muestra dónde caen los planetas de A en las casas de B y
 * viceversa. Lo que la astrología llama "casas-de-pareja":
 *
 *   Venus de A en Casa 7 de B  →  A representa la pareja ideal para B
 *   Marte de A en Casa 4 de B  →  A activa el hogar/raíces de B
 *
 * Para N>=3: matriz pairwise rotativa con selector.
 */

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
  Chiron: "⚷",
  Ascendant: "↑", Medium_Coeli: "MC", Descendant: "↓", Imum_Coeli: "IC",
};

const HOUSE_TOPICS: Record<string, string> = {
  "1": "Yo / cuerpo / persona",
  "2": "Dinero / valores",
  "3": "Comunicación / hermanos",
  "4": "Hogar / familia / raíces",
  "5": "Romance / creatividad / hijos",
  "6": "Trabajo / salud diaria",
  "7": "Pareja / socios",
  "8": "Sexo / recursos compartidos / transformación",
  "9": "Viajes / filosofía / estudios",
  "10": "Carrera / autoridad / madre",
  "11": "Amigos / metas / grupos",
  "12": "Inconsciente / espiritualidad / retiro",
};

const RESONANT_HOUSES = ["5", "7", "8"]; // las "casas relacionales" — destacamos

interface HouseOverlayMatrixProps {
  pairs: PairwiseComparison[];
  onAskAgent?: (prompt: string) => void;
}

export function HouseOverlayMatrix({ pairs, onAskAgent }: HouseOverlayMatrixProps) {
  const prefersReduced = useReducedMotion();
  const [activePairIdx, setActivePairIdx] = useState(0);
  const activePair = pairs[activePairIdx];

  if (!activePair) return null;

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.25 },
      };

  const ho = activePair.house_overlay;
  if (!ho || ho.error) {
    return (
      <div className="rounded-2xl border border-purple-500/15 bg-[#0B1120] p-4">
        <p className="text-xs text-slate-500">Overlays no disponibles para este par.</p>
      </div>
    );
  }

  const aInB = (ho.first_points_in_second_houses || []) as Array<Record<string, unknown>>;
  const bInA = (ho.second_points_in_first_houses || []) as Array<Record<string, unknown>>;

  return (
    <motion.div {...motionProps} className="space-y-3">
      {/* Selector de par (solo si hay >1) */}
      {pairs.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {pairs.map((p, i) => (
            <button
              key={i}
              onClick={() => setActivePairIdx(i)}
              className={`shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                i === activePairIdx
                  ? "bg-purple-500/20 text-purple-200 border border-purple-500/40"
                  : "bg-[#080E1A] text-slate-400 border border-purple-500/15 hover:border-purple-500/30"
              }`}
            >
              {p.a_name} ↔ {p.b_name}
            </button>
          ))}
        </div>
      )}

      {/* Grid bidireccional */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <OverlayList
          title={`Planetas de ${activePair.a_name}`}
          subtitle={`en casas de ${activePair.b_name}`}
          items={aInB}
          targetName={activePair.b_name}
          arrow="→"
          onAsk={
            onAskAgent
              ? (overlay) =>
                  onAskAgent(
                    `Explícame qué significa que ${overlay} en la sinastría entre ${activePair.a_name} y ${activePair.b_name}.`
                  )
              : undefined
          }
        />
        <OverlayList
          title={`Planetas de ${activePair.b_name}`}
          subtitle={`en casas de ${activePair.a_name}`}
          items={bInA}
          targetName={activePair.a_name}
          arrow="←"
          onAsk={
            onAskAgent
              ? (overlay) =>
                  onAskAgent(
                    `Explícame qué significa que ${overlay} en la sinastría entre ${activePair.b_name} y ${activePair.a_name}.`
                  )
              : undefined
          }
        />
      </div>
    </motion.div>
  );
}

function OverlayList({
  title,
  subtitle,
  items,
  targetName,
  arrow,
  onAsk,
}: {
  title: string;
  subtitle: string;
  items: Array<Record<string, unknown>>;
  targetName: string;
  arrow: string;
  onAsk?: (overlay: string) => void;
}) {
  // Parseamos los items: el shape exacto de Kerykeion v5 puede variar entre
  // versiones. Manejamos varias formas defensivamente.
  const parsed = useMemo(
    () => items.map((it) => parseOverlayItem(it)).filter((p) => p !== null) as ParsedOverlay[],
    [items]
  );

  // Top: planetas personales (Sol/Luna/Mercurio/Venus/Marte) caen en casas
  // resonantes (5/7/8) — destacar.
  const personals = ["Sun", "Moon", "Mercury", "Venus", "Mars"];
  const sorted = [...parsed].sort((a, b) => {
    const aImp = (personals.includes(a.planet) ? 1 : 0) + (RESONANT_HOUSES.includes(a.house) ? 1 : 0);
    const bImp = (personals.includes(b.planet) ? 1 : 0) + (RESONANT_HOUSES.includes(b.house) ? 1 : 0);
    return bImp - aImp;
  });

  return (
    <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-3 sm:p-4">
      <div className="flex items-center gap-2 mb-2.5">
        <ArrowRightLeft size={12} className="text-amber-300" />
        <div className="min-w-0">
          <h4 className="text-xs font-bold text-white truncate">{title}</h4>
          <p className="text-[10px] text-slate-500 truncate">{subtitle}</p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="text-[11px] text-slate-500 italic py-3">
          Sin overlays calculados para este lado.
        </p>
      ) : (
        <ul className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {sorted.slice(0, 10).map((o, i) => {
            const isPersonal = personals.includes(o.planet);
            const isResonant = RESONANT_HOUSES.includes(o.house);
            const highlight = isPersonal && isResonant;
            return (
              <li
                key={`${o.planet}-${o.house}-${i}`}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors ${
                  highlight
                    ? "border-amber-500/30 bg-amber-500/[0.07]"
                    : "border-purple-500/10 bg-[#080E1A] hover:border-purple-500/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`font-bold w-4 text-center ${
                        isPersonal ? "text-amber-300" : "text-purple-300"
                      }`}
                    >
                      {PLANET_SYMBOLS[o.planet] || o.planet[0]}
                    </span>
                    <span className="text-white font-semibold">{o.planet}</span>
                    <span className="text-slate-500">{arrow}</span>
                    <span className="text-purple-200 font-semibold">Casa {o.house}</span>
                  </span>
                  {onAsk && highlight && (
                    <button
                      onClick={() =>
                        onAsk(
                          `${o.planet} en Casa ${o.house} de ${targetName} (${HOUSE_TOPICS[o.house] || "—"})`
                        )
                      }
                      className="shrink-0 text-purple-300 hover:text-amber-300 transition-colors"
                      title="Profundizar"
                    >
                      <Sparkles size={9} />
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5 pl-5">
                  {HOUSE_TOPICS[o.house] || ""}
                </p>
              </li>
            );
          })}
          {sorted.length > 10 && (
            <li className="text-center text-[10px] text-slate-500 pt-1">
              … y {sorted.length - 10} más
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// ─── Helpers ───

interface ParsedOverlay {
  planet: string;
  house: string;
  sign?: string;
  position?: number;
}

function parseOverlayItem(it: Record<string, unknown>): ParsedOverlay | null {
  // Kerykeion v5 shapes posibles:
  //   { name, house: "Seventh_House", sign }
  //   { planet: "Sun", house_number: 7 }
  //   { point_name, house_position }
  const planet =
    (it.name as string) ||
    (it.planet as string) ||
    (it.point_name as string) ||
    (it.point as string) ||
    "";
  if (!planet) return null;

  let house = "";
  const rawHouse =
    it.house || it.house_number || it.house_position || it.in_house;
  if (typeof rawHouse === "number") house = String(rawHouse);
  else if (typeof rawHouse === "string") {
    // "Seventh_House" → "7"
    const wordMap: Record<string, string> = {
      first: "1", second: "2", third: "3", fourth: "4", fifth: "5",
      sixth: "6", seventh: "7", eighth: "8", ninth: "9", tenth: "10",
      eleventh: "11", twelfth: "12",
    };
    const key = rawHouse.toLowerCase().replace("_house", "").replace("house_", "");
    house = wordMap[key] || key;
  }
  if (!house) return null;
  if (!HOUSE_TOPICS[house]) return null; // skip si no es 1-12 válida

  return {
    planet,
    house,
    sign: (it.sign as string) || undefined,
    position: typeof it.position === "number" ? it.position : undefined,
  };
}
