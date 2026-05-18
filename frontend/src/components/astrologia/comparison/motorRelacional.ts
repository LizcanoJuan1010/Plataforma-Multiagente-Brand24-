/**
 * Sistema "Motor Relacional" — traduce el score Discepolo (0-30+) a una
 * metáfora de motor que cualquier persona entiende.
 *
 * Filosofía: un V8 no es "mejor" que un 4 cilindros — es más intenso.
 * El score no mide qué tan buena es la relación, sino cuánta energía
 * se genera entre las dos cartas (sea por armonía o tensión).
 */

export interface MotorTier {
  emoji: string;
  /** Nombre del motor — corto, una línea. */
  name: string;
  /** Subtítulo descriptivo — 1 línea. */
  tagline: string;
  /** Descripción extendida — 1-2 oraciones para tooltips. */
  long: string;
  /** Color principal del badge — token Tailwind sin prefijo. */
  color: "emerald" | "amber" | "orange" | "rose" | "violet";
  /** Rango inclusivo en puntos Discepolo. */
  min: number;
  max: number;
}

export const MOTOR_TIERS: MotorTier[] = [
  {
    emoji: "🚲",
    name: "Bicicleta",
    tagline: "Flujo tranquilo",
    long: "Relación tranquila, predecible, poca fricción. Cómoda pero sin gran chispa. El día a día es fácil; lo intenso lo aportás tú.",
    color: "emerald",
    min: 0,
    max: 5,
  },
  {
    emoji: "🚗",
    name: "4 Cilindros Turbo",
    tagline: "Requiere atención",
    long: "Tiene potencia real. Ni pasiva ni explosiva. Hay combustible para moverse, pero necesitas saber cuándo acelerar y cuándo soltar.",
    color: "amber",
    min: 5,
    max: 10,
  },
  {
    emoji: "🏎️",
    name: "V6 Deportivo",
    tagline: "Alta energía",
    long: "Conexión intensa. Mucha energía circulando. Necesita buena dirección consciente o puede salirse de la pista en momentos clave.",
    color: "orange",
    min: 10,
    max: 15,
  },
  {
    emoji: "🏁",
    name: "V8 Muscle Car",
    tagline: "Alto voltaje",
    long: "Relación de alto voltaje. Pasión y tensión conviven. Inolvidable, pero no para cualquiera — pide madurez y un volante firme.",
    color: "rose",
    min: 15,
    max: 20,
  },
  {
    emoji: "🚀",
    name: "Cohete Espacial",
    tagline: "Transformador",
    long: "Conexión de otro nivel. Kármica, transformadora. Puede ser lo mejor o lo más difícil de tu vida — y a veces ambas cosas a la vez.",
    color: "violet",
    min: 20,
    max: Infinity,
  },
];

/**
 * Resuelve el motor correspondiente a un score Discepolo.
 * Maneja edge cases:
 *  - null/undefined → primer tier (bicicleta)
 *  - negativos → primer tier
 *  - >30 → último tier (cohete)
 */
export function scoreToMotor(score: number | null | undefined): MotorTier {
  if (score === null || score === undefined || isNaN(score)) {
    return MOTOR_TIERS[0];
  }
  const s = Math.max(0, score);
  for (const tier of MOTOR_TIERS) {
    if (s >= tier.min && s < tier.max) return tier;
  }
  return MOTOR_TIERS[MOTOR_TIERS.length - 1];
}

/**
 * Estilos Tailwind por color del motor. Encapsulado acá para reusar entre
 * components (ComparisonScores, AstrologyReport, etc.).
 */
export const MOTOR_COLOR_STYLES: Record<MotorTier["color"], {
  text: string;
  bg: string;
  border: string;
  ring: string;
  bar: string;
}> = {
  emerald: {
    text: "text-emerald-300",
    bg: "bg-emerald-500/[0.07]",
    border: "border-emerald-500/30",
    ring: "ring-emerald-500/30",
    bar: "bg-gradient-to-r from-emerald-500 to-teal-400",
  },
  amber: {
    text: "text-amber-300",
    bg: "bg-amber-500/[0.07]",
    border: "border-amber-500/30",
    ring: "ring-amber-500/30",
    bar: "bg-gradient-to-r from-amber-500 to-yellow-400",
  },
  orange: {
    text: "text-orange-300",
    bg: "bg-orange-500/[0.08]",
    border: "border-orange-500/35",
    ring: "ring-orange-500/35",
    bar: "bg-gradient-to-r from-orange-500 to-amber-400",
  },
  rose: {
    text: "text-rose-300",
    bg: "bg-rose-500/[0.08]",
    border: "border-rose-500/35",
    ring: "ring-rose-500/35",
    bar: "bg-gradient-to-r from-rose-500 to-pink-400",
  },
  violet: {
    text: "text-violet-300",
    bg: "bg-violet-500/[0.10]",
    border: "border-violet-500/40",
    ring: "ring-violet-500/40",
    bar: "bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500",
  },
};

/** Texto explicativo común — qué significa el motor / cómo se lee el score. */
export const MOTOR_EXPLAINER =
  "No mide qué tan buena es la relación, sino cuánta energía se genera entre ustedes. Un score alto puede venir de aspectos armónicos (fluidez) o tensos (crecimiento). Ambos son valiosos — solo requieren estilos de manejo distintos. Un V8 no es 'mejor' que un 4 cilindros, pero es más intenso y pide más atención al volante.";
