"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Timer,
  Activity,
  Cake,
  Sparkles,
  RefreshCw,
  AlertCircle,
  Loader2,
  Info,
  TrendingUp,
  TrendingDown,
  Minus,
  Compass,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { InfoPopover } from "./InfoPopover";
import type {
  PersonalTimelineResponse,
  TransitAspectEntry,
  PlanetaryReturnBundle,
} from "./dashboardTypes";

/**
 * Timeline personal — datos del motor v5:
 *   - Tránsitos del momento (snapshot precisión real) con gráfica de
 *     intensidad por orbe.
 *   - Próximos retornos (Sol, Luna, Saturno, Júpiter) en cards.
 *   - Próximos eclipses (compartido con CosmicWeather pero filtrado por
 *     el subject — si su sol está en eje del eclipse, destacarlo).
 *
 * Recharts BarChart para visualizar la intensidad de los tránsitos
 * activos: barras coloreadas por naturaleza (armonioso vs tenso vs
 * neutral) con altura inversa al orbe (más exacto = más alto).
 */

interface PersonalTimelinePanelProps {
  userId: string;
  subjectId?: string;
  subjectName?: string;
  onAskAgent?: (prompt: string) => void;
}

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
  Chiron: "⚷",
};

const PLANET_LABEL_ES: Record<string, string> = {
  Sun: "Sol", Moon: "Luna", Mercury: "Mercurio", Venus: "Venus", Mars: "Marte",
  Jupiter: "Júpiter", Saturn: "Saturno", Uranus: "Urano", Neptune: "Neptuno",
  Pluto: "Plutón", Chiron: "Quirón",
};

// Significado simple de cada planeta natal — para usar en frases narrativas
// tipo "Saturno se mueve sobre tu Venus natal (afecto, valores)".
const NATAL_PLANET_TOPIC: Record<string, string> = {
  Sun: "tu esencia / identidad",
  Moon: "tus emociones / hogar",
  Mercury: "tu mente / palabra",
  Venus: "tu afecto / valores",
  Mars: "tu deseo / acción",
  Jupiter: "tu expansión / suerte",
  Saturn: "tu estructura / límites",
  Uranus: "tu libertad / quiebres",
  Neptune: "tus sueños / espiritualidad",
  Pluto: "tu poder / transformación",
  Chiron: "tu herida / sanación",
};

const TRANSIT_PLANET_MOTIF: Record<string, string> = {
  Sun: "ilumina y vitaliza",
  Moon: "matiza emocionalmente",
  Mercury: "agita la mente sobre",
  Venus: "endulza y embellece",
  Mars: "activa con fuerza",
  Jupiter: "expande y abre",
  Saturn: "estructura y pone a prueba",
  Uranus: "sacude y libera",
  Neptune: "disuelve e idealiza",
  Pluto: "transforma profundamente",
  Chiron: "duele para sanar",
};

const ASPECT_LABEL_ES: Record<string, { es: string; verb: string; nature: "harmonic" | "tense" | "neutral" }> = {
  conjunction: { es: "conjunción", verb: "se fusiona con", nature: "neutral" },
  sextile: { es: "sextil", verb: "facilita", nature: "harmonic" },
  trine: { es: "trígono", verb: "armoniza con", nature: "harmonic" },
  square: { es: "cuadratura", verb: "tensiona", nature: "tense" },
  opposition: { es: "oposición", verb: "polariza con", nature: "tense" },
};

const ASPECT_NATURE: Record<string, "harmonious" | "tense" | "neutral"> = {
  trine: "harmonious",
  sextile: "harmonious",
  conjunction: "neutral",
  square: "tense",
  opposition: "tense",
};

export function PersonalTimelinePanel({
  userId,
  subjectId,
  subjectName,
  onAskAgent,
}: PersonalTimelinePanelProps) {
  const prefersReduced = useReducedMotion();
  const [data, setData] = useState<PersonalTimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/astrology/timeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, subject_id: subjectId }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const j: PersonalTimelineResponse = await res.json();
      setData(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  }, [userId, subjectId]);

  useEffect(() => {
    fetchTimeline();
  }, [fetchTimeline]);

  // Datos para la gráfica: top 12 tránsitos por orbe, intensidad inversa.
  const chartData = useMemo(() => {
    const aspects = data?.transits_now?.transit_aspects || [];
    return aspects
      .slice(0, 12)
      .map((a: TransitAspectEntry) => {
        const nature = ASPECT_NATURE[a.aspect] || "neutral";
        const color =
          nature === "harmonious"
            ? "#10B981"
            : nature === "tense"
            ? "#EF4444"
            : "#A78BFA";
        // Intensidad: 10 - orb (más cerca a exacto = más alto). Cap a 1 min.
        const intensity = Math.max(1, 10 - a.orb);
        return {
          label: `${PLANET_SYMBOLS[a.transit_planet] || a.transit_planet[0]} ${a.aspect.slice(0, 3)} ${PLANET_SYMBOLS[a.natal_planet] || a.natal_planet[0]}`,
          intensity,
          orb: a.orb,
          applying: a.applying,
          aspect: a.aspect,
          transit_planet: a.transit_planet,
          natal_planet: a.natal_planet,
          color,
          nature,
        };
      });
  }, [data]);

  // Tránsitos de planetas LENTOS (Saturno+) que están activos — son los
  // que definen "la estación" de la vida del usuario. Los rápidos (Sol,
  // Luna, Mercurio) entran y salen en días, los lentos pesan meses/años.
  // Lo computamos ANTES del early return para no romper reglas de hooks.
  const slowTransits = useMemo(() => {
    const aspects = data?.transits_now?.transit_aspects || [];
    const slowPlanets = ["Jupiter", "Saturn", "Uranus", "Neptune", "Pluto", "Chiron"];
    return aspects
      .filter((a) => slowPlanets.includes(a.transit_planet) && a.orb <= 5)
      .sort((a, b) => a.orb - b.orb)
      .slice(0, 3);
  }, [data]);

  if (loading && !data) return <LoadingSkeleton />;
  if (error || !data) return <ErrorBox message={error || "Sin datos"} retry={fetchTimeline} />;

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3 },
      };

  const totalAspects = data.transits_now?.transit_aspects?.length || 0;
  const retrogrades = data.transits_now?.retrogrades || [];

  return (
    <motion.div {...motionProps} className="space-y-3 sm:space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer size={14} className="text-amber-300" />
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80">
            Timeline personal{" "}
            {subjectName && (
              <span className="text-purple-300 normal-case tracking-normal">
                · {subjectName}
              </span>
            )}
          </p>
        </div>
        <button
          onClick={fetchTimeline}
          className="text-slate-500 hover:text-amber-300 transition-colors p-1"
          title="Recargar"
        >
          <RefreshCw size={11} />
        </button>
      </div>

      {/* Resumen narrativo: ¿qué está pasando ahora? */}
      <NowSummary
        slowTransits={slowTransits}
        retrogrades={retrogrades}
        onAskAgent={onAskAgent}
      />

      {/* Leyenda explicativa */}
      <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-3">
        <div className="flex items-start gap-2 mb-1.5">
          <Info size={12} className="text-amber-300 shrink-0 mt-0.5" />
          <p className="text-[11px] text-slate-300 leading-snug">
            <strong className="text-amber-300">¿Cómo leer esto?</strong>{" "}
            Los <strong>tránsitos</strong> son los planetas moviéndose en el
            cielo HOY que tocan tu carta natal de nacimiento. Los{" "}
            <strong>retornos</strong> son fechas en que un planeta vuelve a
            su posición original — momentos clave de inicio de ciclo.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap text-[10px] text-slate-500 mt-1.5 pl-5">
          <span className="flex items-center gap-1">
            <TrendingUp size={9} className="text-emerald-400" /> Armónico (fluye)
          </span>
          <span className="flex items-center gap-1">
            <Minus size={9} className="text-violet-400" /> Conjunción (intensifica)
          </span>
          <span className="flex items-center gap-1">
            <TrendingDown size={9} className="text-rose-400" /> Tenso (presiona)
          </span>
        </div>
      </div>

      {/* Gráfica de tránsitos */}
      <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Activity size={14} className="text-purple-300" />
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-white">Tránsitos del momento</h3>
                <InfoPopover
                  label="tránsitos"
                  content="Los tránsitos son los planetas REALES moviéndose en el cielo hoy y formando ángulos con tu carta natal (la del momento en que naciste). Un tránsito 'activo' significa que un planeta del cielo de hoy está aspectando alguno de tus planetas natales. Más cercano al ángulo exacto (orbe bajo) = efecto más fuerte. Los planetas lentos (Saturno, Urano, Neptuno, Plutón) duran semanas o meses; los rápidos (Luna, Mercurio, Venus) horas o días."
                />
              </div>
              <p className="text-[10px] text-slate-500">
                {totalAspects} aspectos activos · top 12 por exactitud
              </p>
            </div>
          </div>
          {onAskAgent && totalAspects > 0 && (
            <button
              onClick={() =>
                onAskAgent(
                  `Tengo ${totalAspects} aspectos de tránsito activos. Los más exactos son ${chartData.slice(0, 3).map((c) => c.label).join(", ")}. ¿Qué significan en mi vida ahora mismo?`
                )
              }
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 hover:text-amber-200 transition-colors"
            >
              <Sparkles size={9} />
              Profundizar
            </button>
          )}
        </div>

        {chartData.length === 0 ? (
          <p className="text-xs text-slate-500 italic text-center py-6">
            Sin aspectos de tránsito activos en este momento.
          </p>
        ) : (
          <>
            <div className="h-48 sm:h-56 -mx-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="#1e3054"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 9, fill: "#94a3b8" }}
                    interval={0}
                    angle={-30}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis
                    domain={[0, 10]}
                    tick={{ fontSize: 9, fill: "#64748b" }}
                    label={{
                      value: "Intensidad",
                      angle: -90,
                      position: "insideLeft",
                      style: { fontSize: 9, fill: "#64748b" },
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(192, 132, 252, 0.05)" }}
                    contentStyle={{
                      background: "#0f1729",
                      border: "1px solid #6d28d9",
                      borderRadius: 8,
                      fontSize: 11,
                    }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload[0]) return null;
                      const d = payload[0].payload;
                      return (
                        <div className="bg-[#0f1729] border border-purple-500/40 rounded-lg p-2 text-xs">
                          <p className="font-bold text-white">
                            {PLANET_SYMBOLS[d.transit_planet]} {d.transit_planet}{" "}
                            <span className="text-purple-300 mx-1">
                              {d.aspect}
                            </span>{" "}
                            {PLANET_SYMBOLS[d.natal_planet]} {d.natal_planet}
                          </p>
                          <p className="text-slate-400 mt-0.5">
                            Orbe: <span className="font-mono">{d.orb.toFixed(2)}°</span>
                          </p>
                          <p className="text-slate-400">
                            {d.applying ? (
                              <span className="text-amber-300">↗ aplicativo</span>
                            ) : (
                              <span className="text-slate-500">↘ separativo</span>
                            )}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="intensity" radius={[4, 4, 0, 0]}>
                    {chartData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-center gap-4 text-[10px] text-slate-500 mt-1">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-emerald-500" />
                Armonioso
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-violet-400" />
                Neutral
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-red-500" />
                Tenso
              </span>
            </div>
          </>
        )}

        {/* Retrógrados activos */}
        {retrogrades.length > 0 && (
          <div className="mt-3 pt-3 border-t border-purple-500/10">
            <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/70 mb-1.5">
              Retrogradaciones activas
            </p>
            <div className="flex flex-wrap gap-1.5">
              {retrogrades.map((r, i) => (
                <span
                  key={i}
                  className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-200 font-mono"
                >
                  {PLANET_SYMBOLS[r.planet] || r.planet[0]} {r.planet} Rx{" "}
                  <span className="text-slate-500">
                    {r.sign} {Math.floor(r.degree_in_sign)}°
                  </span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Cards de retornos */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        <ReturnCard
          title="Retorno Solar"
          subtitle="Próximo cumpleaños astrológico"
          icon={<Cake size={12} />}
          data={data.solar_return}
          accent="amber"
          tooltip="El día exacto cada año en que el Sol vuelve a la posición que tenía cuando naciste. Es tu 'reset astrológico anual' — la carta del momento exacto del retorno predice los temas del año entrante. Importante: no es el cumpleaños calendario, sino un instante astronómico (puede ser unas horas antes o después)."
          onAsk={onAskAgent}
          askPromptTemplate={(date) =>
            `Mi próximo retorno solar es el ${date}. ¿Qué temas se activan para mi siguiente año de vida?`
          }
        />
        <ReturnCard
          title="Retorno Lunar"
          subtitle="Mes lunar entrante"
          icon={<Timer size={12} />}
          data={data.lunar_return}
          accent="slate"
          tooltip="La Luna vuelve a su posición natal cada ~27.3 días. Cada retorno lunar marca un 'mini-ciclo emocional' de un mes: cómo van a fluir tus emociones, dónde estará tu sensibilidad. Astrólogos lo usan para predecir el clima emocional del mes."
          onAsk={onAskAgent}
          askPromptTemplate={(date) =>
            `Mi próximo retorno lunar es el ${date}. ¿Qué temas emocionales destacan este ciclo?`
          }
        />
        <ReturnCard
          title="Saturno"
          subtitle="Ciclo de maduración ~29.5 años"
          icon={<Timer size={12} />}
          data={data.saturn_return}
          accent="stone"
          tooltip="Saturno tarda 29-30 años en volver a su posición natal. Tres momentos clave en la vida: a los ~29 (primer retorno: maduración adulta), ~58 (segundo: balance de vida), ~88 (tercero: sabiduría). Suelen ser períodos de crisis transformadoras donde tu vida se reorganiza: carrera, identidad, compromisos."
          onAsk={onAskAgent}
          askPromptTemplate={(date, years) =>
            `Mi Saturn return será el ${date} (en ~${years} años). ¿Qué debo trabajar antes y qué viene después?`
          }
        />
        <ReturnCard
          title="Júpiter"
          subtitle="Ciclo de expansión ~12 años"
          icon={<Timer size={12} />}
          data={data.jupiter_return}
          accent="violet"
          tooltip="Júpiter retorna cada ~12 años, abriendo ciclos de expansión, oportunidades y crecimiento. Suele coincidir con saltos profesionales, mudanzas, viajes importantes o etapas educativas. Es la 'fortuna mayor' de la astrología tradicional: lo que se siembra en este momento tiende a multiplicarse."
          onAsk={onAskAgent}
          askPromptTemplate={(date, years) =>
            `Mi Jupiter return será el ${date} (en ~${years} años). ¿Qué oportunidades se abren?`
          }
        />
      </div>
    </motion.div>
  );
}

// ─── Resumen narrativo "qué está pasando ahora" ───

function NowSummary({
  slowTransits,
  retrogrades,
  onAskAgent,
}: {
  slowTransits: TransitAspectEntry[];
  retrogrades: Array<{ planet: string; sign: string; degree_in_sign: number }>;
  onAskAgent?: (prompt: string) => void;
}) {
  // Si no hay tránsitos lentos significativos, mostramos un mensaje calmado.
  if (slowTransits.length === 0 && retrogrades.length === 0) {
    return (
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/[0.04] to-purple-500/[0.02] p-4">
        <div className="flex items-center gap-2 mb-1">
          <Compass size={14} className="text-emerald-300" />
          <p className="text-sm font-bold text-emerald-200">
            Período tranquilo
          </p>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          No hay tránsitos exactos de planetas lentos ni retrogradaciones
          activas. Es un buen momento para integrar lo aprendido en ciclos
          anteriores. Aprovecha la calma para enraizar hábitos y proyectos.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.07] to-purple-500/[0.04] p-4">
      <div className="flex items-center gap-2 mb-2.5">
        <Compass size={14} className="text-amber-300" />
        <p className="text-sm font-bold text-amber-200">
          Qué se está moviendo en tu vida ahora
        </p>
      </div>
      {slowTransits.length > 0 && (
        <ul className="space-y-2">
          {slowTransits.map((t, i) => (
            <NarrativeTransitItem
              key={i}
              transit={t}
              onAskAgent={onAskAgent}
            />
          ))}
        </ul>
      )}
      {retrogrades.length > 0 && (
        <div className={`${slowTransits.length > 0 ? "mt-3 pt-3 border-t border-amber-500/15" : ""}`}>
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80 mb-1.5">
            Retrogradaciones activas en el cielo
          </p>
          <p className="text-[11px] text-slate-300 leading-relaxed mb-1.5">
            Cuando un planeta está retrógrado <span className="text-amber-300 italic">(parece moverse hacia atrás)</span>,
            sus temas se viven hacia adentro: revisión, repaso, reencuentro.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {retrogrades.map((r, i) => {
              const label = PLANET_LABEL_ES[r.planet] || r.planet;
              const topic = NATAL_PLANET_TOPIC[r.planet] || "";
              return (
                <button
                  key={i}
                  onClick={
                    onAskAgent
                      ? () =>
                          onAskAgent(
                            `${label} está retrógrado en ${r.sign}. ¿Qué áreas de mi vida tendría que revisar o reconsiderar durante este período?`
                          )
                      : undefined
                  }
                  disabled={!onAskAgent}
                  className="text-[10px] px-2 py-1 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-200 hover:bg-amber-500/20 transition-colors disabled:cursor-default"
                  title={topic}
                >
                  {PLANET_SYMBOLS[r.planet] || ""} {label} Rx{" "}
                  <span className="text-slate-500">{r.sign}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function NarrativeTransitItem({
  transit,
  onAskAgent,
}: {
  transit: TransitAspectEntry;
  onAskAgent?: (prompt: string) => void;
}) {
  const tp = transit.transit_planet;
  const np = transit.natal_planet;
  const tpLabel = PLANET_LABEL_ES[tp] || tp;
  const npLabel = PLANET_LABEL_ES[np] || np;
  const tpMotif = TRANSIT_PLANET_MOTIF[tp] || "afecta";
  const npTopic = NATAL_PLANET_TOPIC[np] || "tu carta";
  const aspectMeta = ASPECT_LABEL_ES[transit.aspect.toLowerCase()];
  const nature = aspectMeta?.nature || "neutral";

  const Icon =
    nature === "harmonic" ? TrendingUp : nature === "tense" ? TrendingDown : Minus;
  const iconColor =
    nature === "harmonic"
      ? "text-emerald-400"
      : nature === "tense"
      ? "text-rose-400"
      : "text-violet-400";

  const handleClick = () => {
    if (!onAskAgent) return;
    onAskAgent(
      `${tpLabel} en tránsito está haciendo ${aspectMeta?.es || "aspecto"} con mi ${npLabel} natal (orbe ${transit.orb.toFixed(1)}°${transit.applying ? ", acercándose" : ", alejándose"}). Explícame qué se está activando en mi vida concretamente y qué puedo hacer con esta energía.`
    );
  };

  return (
    <li>
      <button
        onClick={handleClick}
        disabled={!onAskAgent}
        className="w-full text-left rounded-lg border border-purple-500/15 bg-[#080E1A] p-2.5 hover:border-purple-500/40 hover:bg-purple-500/[0.04] transition-colors disabled:cursor-default disabled:hover:border-purple-500/15"
      >
        <div className="flex items-start gap-2 mb-1">
          <Icon size={12} className={`${iconColor} shrink-0 mt-0.5`} />
          <p className="text-[12px] text-white leading-snug flex-1">
            <strong className="text-amber-300">
              {PLANET_SYMBOLS[tp]} {tpLabel}
            </strong>{" "}
            <span className="text-slate-400">{tpMotif}</span>{" "}
            <strong className="text-purple-200">
              {PLANET_SYMBOLS[np]} {npLabel} natal
            </strong>
          </p>
          <span className="text-[9px] font-mono text-slate-500 shrink-0">
            {transit.orb.toFixed(1)}°
          </span>
        </div>
        <p className="text-[10px] text-slate-400 pl-5 leading-tight">
          <em className="text-slate-300">{aspectMeta?.verb || transit.aspect}</em>{" "}
          <span className="text-purple-300">{npTopic}</span>.{" "}
          {transit.applying ? (
            <span className="text-amber-300">↗ Intensidad subiendo</span>
          ) : (
            <span className="text-slate-500">↘ Intensidad bajando</span>
          )}
          {onAskAgent && (
            <span className="ml-1 text-purple-400 italic">· click para profundizar</span>
          )}
        </p>
      </button>
    </li>
  );
}

function ReturnCard({
  title,
  subtitle,
  icon,
  data,
  accent,
  onAsk,
  askPromptTemplate,
  tooltip,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  data?: PlanetaryReturnBundle;
  accent: "amber" | "slate" | "stone" | "violet";
  onAsk?: (prompt: string) => void;
  askPromptTemplate?: (date: string, years?: number) => string;
  /** Texto explicativo del concepto astronómico. Si viene, se muestra
   *  un botón (?) junto al título que abre un popover. */
  tooltip?: string;
}) {
  const accents = {
    amber: { border: "border-amber-500/30", text: "text-amber-200", bg: "bg-amber-500/[0.06]" },
    slate: { border: "border-slate-500/30", text: "text-slate-200", bg: "bg-slate-500/[0.06]" },
    stone: { border: "border-stone-500/30", text: "text-stone-200", bg: "bg-stone-500/[0.06]" },
    violet: { border: "border-violet-500/30", text: "text-violet-200", bg: "bg-violet-500/[0.06]" },
  }[accent];

  // El shape de PlanetaryReturnBundle varía: Sol/Luna vienen de Kerykeion
  // PlanetaryReturnFactory con `return_data` complejo; Saturn/Jupiter
  // vienen de swisseph custom con `return_date_utc`. Intentamos extraer
  // una fecha humana de ambos.
  const date = extractReturnDate(data);
  const years = data?.years_from_now;

  return (
    <div className={`rounded-xl border ${accents.border} ${accents.bg} p-2.5 sm:p-3 flex flex-col`}>
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className={accents.text}>{icon}</span>
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {title}
        </p>
        {tooltip && <InfoPopover label={title.toLowerCase()} content={tooltip} />}
      </div>
      <p className="text-[10px] text-slate-500 mb-2 leading-tight">{subtitle}</p>
      {data?.error ? (
        <p className="text-[10px] text-rose-300/80">No disponible</p>
      ) : date ? (
        <>
          <p className={`text-sm font-bold ${accents.text}`}>{date}</p>
          {years !== undefined && (
            <p className="text-[10px] text-slate-500 mt-0.5">
              en ~{years} {years === 1 ? "año" : "años"}
            </p>
          )}
          {onAsk && askPromptTemplate && (
            <button
              onClick={() => onAsk(askPromptTemplate(date, years))}
              className={`mt-2 text-[10px] font-bold ${accents.text} hover:text-amber-300 transition-colors inline-flex items-center gap-1`}
            >
              <Sparkles size={9} /> Explorar
            </button>
          )}
        </>
      ) : (
        <p className="text-[10px] text-slate-500 italic">Calculando…</p>
      )}
    </div>
  );
}

function extractReturnDate(data?: PlanetaryReturnBundle): string {
  if (!data || data.error) return "";
  if (data.return_date_utc) {
    try {
      return new Date(data.return_date_utc).toLocaleDateString("es-CO", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return data.return_date_utc.slice(0, 10);
    }
  }
  // Sol/Luna PlanetaryReturnFactory de Kerykeion devuelve un modelo complejo
  // dentro de `return_data`. Intentamos extraer iso_formatted_utc_datetime.
  if (data.return_data && typeof data.return_data === "object") {
    const rd = data.return_data as Record<string, unknown>;
    const iso = rd["iso_formatted_utc_datetime"] || rd["return_datetime"] || rd["datetime"];
    if (typeof iso === "string") {
      try {
        return new Date(iso).toLocaleDateString("es-CO", {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
      } catch {
        return iso.slice(0, 10);
      }
    }
  }
  return "";
}

function LoadingSkeleton() {
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-purple-500/15 bg-[#0B1120] p-4 h-48 animate-pulse" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-xl border border-purple-500/15 bg-[#0B1120] p-3 h-24 animate-pulse"
          />
        ))}
      </div>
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
        <p className="text-sm font-bold text-red-300 mb-1">Timeline no disponible</p>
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
