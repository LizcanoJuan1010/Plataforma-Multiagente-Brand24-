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

const ASPECT_COLORS: Record<string, string> = {
  conjunction: "#A78BFA", // violet
  sextile: "#34D399", // emerald
  trine: "#10B981", // green
  square: "#F87171", // red
  opposition: "#EF4444", // red-strong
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

      {/* Gráfica de tránsitos */}
      <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Activity size={14} className="text-purple-300" />
            <div>
              <h3 className="text-sm font-bold text-white">Tránsitos del momento</h3>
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
          onAsk={onAskAgent}
          askPromptTemplate={(date, years) =>
            `Mi Jupiter return será el ${date} (en ~${years} años). ¿Qué oportunidades se abren?`
          }
        />
      </div>
    </motion.div>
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
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  data?: PlanetaryReturnBundle;
  accent: "amber" | "slate" | "stone" | "violet";
  onAsk?: (prompt: string) => void;
  askPromptTemplate?: (date: string, years?: number) => string;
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
