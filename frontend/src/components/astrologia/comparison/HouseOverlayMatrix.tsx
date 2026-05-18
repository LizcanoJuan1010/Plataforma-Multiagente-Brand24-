"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRightLeft, Sparkles, Info } from "lucide-react";
import type { PairwiseComparison, SubjectChartData, PlanetData } from "./types";

/**
 * House Overlay Matrix — la materia narrativa más rica de la sinastría
 * clásica. Muestra dónde caen los planetas de A en las casas de B y
 * viceversa.
 *
 * Estrategia: en lugar de depender del shape del modelo de Kerykeion
 * (`pair.house_overlay`), que cambia entre versiones y a veces viene
 * vacío, **calculamos los overlays client-side** desde los datos que ya
 * tenemos en `compareData.subjects`:
 *   - `subjects[i].planets[k].abs_pos`  (longitud absoluta 0-360 del planeta)
 *   - `subjects[i].houses.house_N`      (cúspide de cada casa)
 *
 * Para cada planeta de A, encontramos qué casa de B contiene su abs_pos
 * comparando contra las cúspides ordenadas (Placidus o el sistema que sea).
 * Eso garantiza que SIEMPRE haya overlays calculados si tenemos los datos
 * de la carta, independientemente de lo que devuelva el backend.
 */

const PLANET_SYMBOLS: Record<string, string> = {
  sun: "☉", moon: "☽", mercury: "☿", venus: "♀", mars: "♂",
  jupiter: "♃", saturn: "♄", uranus: "♅", neptune: "♆", pluto: "♇",
  chiron: "⚷",
  ascendant: "↑", medium_coeli: "MC", descendant: "↓", imum_coeli: "IC",
  mean_north_lunar_node: "☊",
};

const PLANET_DISPLAY: Record<string, string> = {
  sun: "Sol", moon: "Luna", mercury: "Mercurio", venus: "Venus", mars: "Marte",
  jupiter: "Júpiter", saturn: "Saturno", uranus: "Urano", neptune: "Neptuno",
  pluto: "Plutón", chiron: "Quirón",
  ascendant: "Ascendente", medium_coeli: "Medio Cielo",
  descendant: "Descendente", imum_coeli: "Fondo Cielo",
  mean_north_lunar_node: "Nodo Norte",
};

// Casa → tema astrológico (lenguaje cotidiano, no jerga).
const HOUSE_TOPICS: Record<number, { label: string; lay: string }> = {
  1: { label: "Yo / cuerpo / persona", lay: "Cómo te ves y te presentas al mundo" },
  2: { label: "Dinero / valores", lay: "Tus recursos y lo que valoras" },
  3: { label: "Comunicación / hermanos", lay: "Cómo aprendes y hablas con los cercanos" },
  4: { label: "Hogar / familia", lay: "Tu refugio, raíces y vida íntima" },
  5: { label: "Romance / creatividad / hijos", lay: "Juego, romance, expresión creativa" },
  6: { label: "Trabajo / salud diaria", lay: "Rutina, salud y tareas del día a día" },
  7: { label: "Pareja / socios", lay: "Relaciones uno-a-uno significativas" },
  8: { label: "Intimidad / transformación", lay: "Vínculos profundos y cambio interior" },
  9: { label: "Viajes / filosofía", lay: "Búsqueda de sentido, estudios, viajes" },
  10: { label: "Carrera / autoridad", lay: "Reputación pública y propósito profesional" },
  11: { label: "Amigos / metas", lay: "Comunidad, redes y sueños a futuro" },
  12: { label: "Inconsciente / retiro", lay: "Espiritualidad, sueños y soledad" },
};

const PERSONAL_PLANETS = ["sun", "moon", "mercury", "venus", "mars"];
const RESONANT_HOUSES = [5, 7, 8]; // casas relacionales — destacar

const SIGN_TO_INDEX: Record<string, number> = {
  Aries: 0, Ari: 0, Taurus: 1, Tau: 1, Gemini: 2, Gem: 2,
  Cancer: 3, Can: 3, Leo: 4, Virgo: 5, Vir: 5,
  Libra: 6, Lib: 6, Scorpio: 7, Sco: 7, Sagittarius: 8, Sag: 8,
  Capricorn: 9, Cap: 9, Aquarius: 10, Aqu: 10, Pisces: 11, Pis: 11,
};

interface HouseOverlayMatrixProps {
  pairs: PairwiseComparison[];
  /** Datos de las cartas natales — usados para el cálculo client-side de
   *  overlays cuando el modelo del backend no los tiene. */
  subjects?: SubjectChartData[];
  onAskAgent?: (prompt: string) => void;
}

export function HouseOverlayMatrix({
  pairs,
  subjects,
  onAskAgent,
}: HouseOverlayMatrixProps) {
  const prefersReduced = useReducedMotion();
  const [activePairIdx, setActivePairIdx] = useState(0);
  const activePair = pairs[activePairIdx];

  // Computamos los overlays para el par activo desde las cartas natales
  // si tenemos `subjects`. Si no, intentamos parsear el shape del backend.
  // El useMemo va ANTES del early return para no romper las reglas de hooks.
  const { aInB, bInA, source } = useMemo(() => {
    if (!activePair) {
      return { aInB: [], bInA: [], source: "client" as const };
    }
    const a = subjects?.[activePair.a_index];
    const b = subjects?.[activePair.b_index];
    if (a?.planets && a?.houses && b?.planets && b?.houses) {
      return {
        aInB: computeOverlays(a.planets, b.houses),
        bInA: computeOverlays(b.planets, a.houses),
        source: "client" as const,
      };
    }
    // Fallback al modelo del backend (parser legacy)
    const ho = activePair.house_overlay;
    return {
      aInB: parseLegacy(ho?.first_points_in_second_houses || []),
      bInA: parseLegacy(ho?.second_points_in_first_houses || []),
      source: "server" as const,
    };
  }, [activePair, subjects]);

  if (!activePair) return null;

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.25 },
      };

  const totalOverlays = aInB.length + bInA.length;

  return (
    <motion.div {...motionProps} className="space-y-3">
      {/* Header con leyenda explicativa */}
      <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.06] to-purple-500/[0.04] p-3 sm:p-4">
        <div className="flex items-start gap-2 mb-1">
          <Info size={13} className="text-amber-300 shrink-0 mt-0.5" />
          <p className="text-[11px] text-slate-300 leading-relaxed">
            <strong className="text-amber-300">¿Qué son los House Overlays?</strong>{" "}
            Cada vez que un planeta tuyo cae en una casa de la otra persona,
            activa ese tema en su vida (y viceversa). Es la materia más rica
            de la astrología relacional: te dice <em>dónde</em> impactas la
            vida del otro y dónde te impacta.
          </p>
        </div>
        <p className="text-[10px] text-slate-500 mt-1.5">
          {totalOverlays > 0
            ? `${totalOverlays} contactos detectados · destacamos los planetas personales (Sol/Luna/Mercurio/Venus/Marte) en casas relacionales (5/7/8).`
            : "Sin overlays — revisa que los datos natales (lat/lng/hora) estén completos."}
        </p>
      </div>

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
          sourceName={activePair.a_name}
          targetName={activePair.b_name}
          arrow="→"
          onAsk={onAskAgent}
        />
        <OverlayList
          title={`Planetas de ${activePair.b_name}`}
          subtitle={`en casas de ${activePair.a_name}`}
          items={bInA}
          sourceName={activePair.b_name}
          targetName={activePair.a_name}
          arrow="←"
          onAsk={onAskAgent}
        />
      </div>

      {/* Pie informativo del modo de cálculo */}
      <p className="text-[9px] text-slate-600 text-center italic">
        {source === "client"
          ? "Overlays calculados desde las cúspides natales (Placidus/sistema activo)"
          : "Overlays provenientes del modelo de Kerykeion"}
      </p>
    </motion.div>
  );
}

function OverlayList({
  title,
  subtitle,
  items,
  sourceName,
  targetName,
  arrow,
  onAsk,
}: {
  title: string;
  subtitle: string;
  items: ParsedOverlay[];
  sourceName: string;
  targetName: string;
  arrow: string;
  onAsk?: (prompt: string) => void;
}) {
  // Ordenamos por importancia: planetas personales en casas resonantes primero.
  const sorted = useMemo(() => {
    return [...items].sort((a, b) => {
      const aImp =
        (PERSONAL_PLANETS.includes(a.planet) ? 2 : 0) +
        (RESONANT_HOUSES.includes(a.house) ? 1 : 0);
      const bImp =
        (PERSONAL_PLANETS.includes(b.planet) ? 2 : 0) +
        (RESONANT_HOUSES.includes(b.house) ? 1 : 0);
      return bImp - aImp;
    });
  }, [items]);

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
          No detectamos overlays. Posiblemente falta la hora exacta de
          nacimiento en uno de los perfiles (las casas requieren hora).
        </p>
      ) : (
        <ul className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {sorted.slice(0, 10).map((o, i) => {
            const isPersonal = PERSONAL_PLANETS.includes(o.planet);
            const isResonant = RESONANT_HOUSES.includes(o.house);
            const highlight = isPersonal && isResonant;
            const display = PLANET_DISPLAY[o.planet] || o.planet;
            const topic = HOUSE_TOPICS[o.house];

            const handleClick = () => {
              if (!onAsk) return;
              onAsk(
                `Explícame qué significa que el ${display} de ${sourceName} caiga en la Casa ${o.house} (${topic?.label || ""}) de ${targetName}. ¿Cómo afecta esto su relación en términos prácticos?`
              );
            };

            return (
              <li
                key={`${o.planet}-${o.house}-${i}`}
                className={`px-2.5 py-2 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                  highlight
                    ? "border-amber-500/30 bg-amber-500/[0.07] hover:bg-amber-500/[0.12]"
                    : "border-purple-500/10 bg-[#080E1A] hover:border-purple-500/30 hover:bg-purple-500/[0.05]"
                } ${onAsk ? "" : "cursor-default"}`}
                onClick={onAsk ? handleClick : undefined}
                role={onAsk ? "button" : undefined}
                tabIndex={onAsk ? 0 : undefined}
                title={onAsk ? "Click para preguntar a Eros" : undefined}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`font-bold w-4 text-center ${
                        isPersonal ? "text-amber-300" : "text-purple-300"
                      }`}
                    >
                      {PLANET_SYMBOLS[o.planet] || o.planet[0]}
                    </span>
                    <span className="text-white font-semibold truncate">
                      {display}
                    </span>
                    <span className="text-slate-500">{arrow}</span>
                    <span className="text-purple-200 font-semibold shrink-0">
                      Casa {o.house}
                    </span>
                  </span>
                  {onAsk && (
                    <Sparkles
                      size={9}
                      className={`shrink-0 ${
                        highlight ? "text-amber-300" : "text-purple-400"
                      }`}
                    />
                  )}
                </div>
                {topic && (
                  <p className="text-[10px] text-slate-400 mt-0.5 pl-5 leading-tight">
                    <strong className="text-purple-300">{topic.label}.</strong>{" "}
                    <span className="text-slate-500">{topic.lay}</span>
                  </p>
                )}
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
  house: number;
  sign?: string;
  position?: number;
}

/**
 * Para cada planeta del sujeto fuente, encuentra en qué casa del sujeto
 * objetivo cae su longitud absoluta. Iteramos sobre las cúspides ordenadas
 * por longitud. Los ángulos (ASC, MC, etc.) se omiten — la "casa" de un
 * ángulo es definicionalmente la casa que él mismo cuspida.
 */
function computeOverlays(
  sourcePlanets: Record<string, PlanetData>,
  targetHouses: Record<string, { sign: string; position: number }>
): ParsedOverlay[] {
  // 1) Construir las cúspides como pares (houseNumber, absoluteLongitude).
  const cusps: Array<{ house: number; abs: number }> = [];
  for (let i = 1; i <= 12; i++) {
    const h = targetHouses[`house_${i}`];
    if (!h) continue;
    const idx = SIGN_TO_INDEX[h.sign];
    if (idx === undefined) continue;
    // h.position de Kerykeion es position-in-sign (0-30)
    const abs = (idx * 30 + h.position) % 360;
    cusps.push({ house: i, abs });
  }
  if (cusps.length < 12) return []; // necesitamos las 12 cúspides

  // 2) Para cada planeta, encontrar la casa que contiene su abs_pos.
  // Una casa N contiene los grados entre cusp[N] (inclusive) y cusp[N+1] (exclusivo),
  // manejando el wrap-around 360.
  const result: ParsedOverlay[] = [];
  const skip = new Set(["ascendant", "medium_coeli", "descendant", "imum_coeli"]);
  for (const [key, p] of Object.entries(sourcePlanets)) {
    if (skip.has(key)) continue;
    if (!PLANET_DISPLAY[key]) continue; // solo planetas que sabemos mostrar
    const abs = p.abs_pos ?? p.position;
    if (typeof abs !== "number") continue;
    const house = findHouse(abs, cusps);
    if (!house) continue;
    result.push({
      planet: key,
      house,
      sign: p.sign,
      position: p.position,
    });
  }
  return result;
}

function findHouse(
  absPos: number,
  cusps: Array<{ house: number; abs: number }>
): number | null {
  // cusps están en orden 1..12 pero la longitud puede no estar ordenada
  // (la cúspide de la casa 12 puede ser > que la de la 1 si cruzan 0°).
  // Iteramos casa por casa y miramos si abs cae entre cusp[i] y cusp[i+1].
  const normalized = ((absPos % 360) + 360) % 360;
  for (let i = 0; i < cusps.length; i++) {
    const start = cusps[i].abs;
    const end = cusps[(i + 1) % cusps.length].abs;
    if (start <= end) {
      if (normalized >= start && normalized < end) return cusps[i].house;
    } else {
      // wrap around 360 → 0
      if (normalized >= start || normalized < end) return cusps[i].house;
    }
  }
  return null;
}

/**
 * Fallback parser para el shape que devuelve Kerykeion via backend cuando
 * no tenemos los datos de la carta para computar client-side. Acepta
 * varias formas defensivamente.
 */
function parseLegacy(items: unknown[]): ParsedOverlay[] {
  const parsed: ParsedOverlay[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const it = raw as Record<string, unknown>;
    const planetRaw =
      (it.name as string) ||
      (it.planet as string) ||
      (it.point_name as string) ||
      (it.point as string) ||
      "";
    if (!planetRaw) continue;
    const planet = planetRaw.toLowerCase().replace(/\s+/g, "_");

    let house = 0;
    const rawHouse =
      it.house ||
      it.house_number ||
      it.house_position ||
      it.in_house ||
      it.second_house ||
      it.first_house;
    if (typeof rawHouse === "number") house = rawHouse;
    else if (typeof rawHouse === "string") {
      const wordMap: Record<string, number> = {
        first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
        sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
        eleventh: 11, twelfth: 12,
      };
      const k = rawHouse.toLowerCase().replace("_house", "").replace("house_", "");
      house = wordMap[k] || parseInt(k, 10) || 0;
    }
    if (house < 1 || house > 12) continue;

    parsed.push({
      planet,
      house,
      sign: (it.sign as string) || undefined,
      position: typeof it.position === "number" ? it.position : undefined,
    });
  }
  return parsed;
}
