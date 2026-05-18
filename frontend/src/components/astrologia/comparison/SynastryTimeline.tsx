"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Timer,
  Activity,
  Sparkles,
  Cake,
  Loader2,
  AlertCircle,
  RefreshCw,
  Info,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { BirthProfileMinimal } from "./types";

/**
 * SynastryTimeline — tab "Timeline" en vista de comparación.
 *
 * Hace fetch a /api/astrology/timeline por cada sujeto (en paralelo) y
 * muestra los tránsitos activos junto a los próximos retornos. Para una
 * comparación, lo más útil es ver:
 *   - Qué transits afectan a cada persona ahora mismo.
 *   - Cuándo es el próximo retorno solar/saturnino de cada uno.
 *
 * Esto le da contexto al usuario sobre dónde está cada persona en su
 * propio ciclo de vida — info esencial al evaluar la relación.
 */

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
  Chiron: "⚷",
};

const PLANET_LABEL_ES: Record<string, string> = {
  Sun: "Sol", Moon: "Luna", Mercury: "Mercurio", Venus: "Venus",
  Mars: "Marte", Jupiter: "Júpiter", Saturn: "Saturno",
  Uranus: "Urano", Neptune: "Neptuno", Pluto: "Plutón",
  Chiron: "Quirón",
};

const ASPECT_LABEL: Record<string, { es: string; nature: "harmonic" | "neutral" | "tense" }> = {
  trine: { es: "trígono con", nature: "harmonic" },
  sextile: { es: "sextil con", nature: "harmonic" },
  conjunction: { es: "conjunción con", nature: "neutral" },
  square: { es: "cuadratura con", nature: "tense" },
  opposition: { es: "oposición a", nature: "tense" },
};

interface TimelineData {
  subject_id?: string;
  subject_name?: string;
  transits_now?: {
    transit_aspects?: Array<{
      transit_planet: string;
      natal_planet: string;
      aspect: string;
      orb: number;
      applying: boolean;
    }>;
    retrogrades?: Array<{ planet: string; sign: string; degree_in_sign: number }>;
  };
  solar_return?: { return_date_utc?: string; years_from_now?: number; return_data?: unknown; error?: string };
  saturn_return?: { return_date_utc?: string; years_from_now?: number; return_data?: unknown; error?: string };
  jupiter_return?: { return_date_utc?: string; years_from_now?: number; return_data?: unknown; error?: string };
  error?: string;
}

interface SynastryTimelineProps {
  userId: string;
  subjects: BirthProfileMinimal[];
  onAskAgent?: (prompt: string) => void;
}

export function SynastryTimeline({
  userId,
  subjects,
  onAskAgent,
}: SynastryTimelineProps) {
  const prefersReduced = useReducedMotion();
  const [timelines, setTimelines] = useState<(TimelineData | null)[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.all(
        subjects.map(async (s) => {
          if (!s.subject_id) return null;
          try {
            const res = await fetch(
              `${getSSEBaseUrl()}/api/astrology/timeline`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  user_id: userId,
                  subject_id: s.subject_id,
                }),
              }
            );
            if (!res.ok) return null;
            return (await res.json()) as TimelineData;
          } catch {
            return null;
          }
        })
      );
      setTimelines(results);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error inesperado");
    } finally {
      setLoading(false);
    }
  }, [userId, subjects]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3 },
      };

  if (loading) {
    return (
      <div className="px-3 sm:px-5 py-8 flex flex-col items-center gap-2 text-slate-400">
        <Loader2 size={26} className="animate-spin text-purple-400" />
        <p className="text-xs">
          Calculando tránsitos y retornos para {subjects.length} personas…
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-3 sm:mx-5 my-4 rounded-xl border border-red-500/30 bg-red-500/5 p-4 flex items-start gap-3">
        <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-bold text-red-300">Timeline no disponible</p>
          <p className="text-xs text-red-400/80 mb-2">{error}</p>
          <button
            onClick={fetchAll}
            className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-500/15 hover:bg-red-500/25 text-red-200 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={11} />
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      {...motionProps}
      className="px-3 sm:px-5 py-4 space-y-5"
    >
      {/* Intro */}
      <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.06] to-purple-500/[0.04] p-4">
        <div className="flex items-start gap-2 mb-1">
          <Info size={13} className="text-amber-300 shrink-0 mt-0.5" />
          <h3 className="text-sm font-bold text-white">
            ¿Dónde está cada persona en su ciclo?
          </h3>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Una relación no se vive en el vacío: cada persona tiene tránsitos
          activos sobre su propia carta. Esta vista te muestra qué se está
          activando en cada uno ahora, y cuándo viene el próximo gran ciclo
          (retorno solar, saturnino, jupiteriano). Útil para entender por qué
          uno puede estar acelerado mientras el otro está en pausa.
        </p>
      </div>

      {/* Tarjetas por sujeto */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {subjects.map((s, i) => (
          <SubjectTimelineCard
            key={s.subject_id || i}
            subject={s}
            timeline={timelines[i]}
            onAskAgent={onAskAgent}
          />
        ))}
      </div>
    </motion.div>
  );
}

function SubjectTimelineCard({
  subject,
  timeline,
  onAskAgent,
}: {
  subject: BirthProfileMinimal;
  timeline: TimelineData | null;
  onAskAgent?: (prompt: string) => void;
}) {
  // Tránsitos top 5 por orbe (más exactos primero)
  const topTransits = useMemo(() => {
    const arr = timeline?.transits_now?.transit_aspects || [];
    return [...arr].sort((a, b) => a.orb - b.orb).slice(0, 5);
  }, [timeline]);

  const retrogrades = timeline?.transits_now?.retrogrades || [];

  return (
    <div className="rounded-2xl border border-purple-500/15 bg-gradient-to-br from-purple-500/[0.04] to-amber-500/[0.02] p-4">
      <div className="flex items-baseline justify-between mb-3">
        <h4 className="text-sm font-bold text-white">{subject.name}</h4>
        {subject.birth_date && (
          <p className="text-[10px] text-slate-500">{subject.birth_date}</p>
        )}
      </div>

      {/* Tránsitos activos */}
      <div className="mb-3">
        <div className="flex items-center gap-1.5 mb-1.5">
          <Activity size={11} className="text-purple-300" />
          <p className="text-[10px] font-bold uppercase tracking-wider text-purple-300/80">
            Tránsitos activos ahora
          </p>
        </div>
        {topTransits.length === 0 ? (
          <p className="text-[11px] text-slate-500 italic py-2">
            Sin tránsitos exactos en este momento.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {topTransits.map((t, i) => {
              const tp = PLANET_LABEL_ES[t.transit_planet] || t.transit_planet;
              const np = PLANET_LABEL_ES[t.natal_planet] || t.natal_planet;
              const aspMeta = ASPECT_LABEL[(t.aspect || "").toLowerCase()];
              const aspLabel = aspMeta?.es || t.aspect;
              const tone =
                aspMeta?.nature === "harmonic"
                  ? "border-emerald-500/30 bg-emerald-500/[0.05]"
                  : aspMeta?.nature === "tense"
                  ? "border-rose-500/30 bg-rose-500/[0.05]"
                  : "border-purple-500/20 bg-[#080E1A]";
              const handleAsk = () => {
                if (!onAskAgent) return;
                onAskAgent(
                  `${subject.name} tiene ${tp} en tránsito haciendo ${aspLabel} ${np} natal (orbe ${t.orb.toFixed(1)}°${t.applying ? ", aplicativo" : ", separativo"}). Explícame qué se está activando en su vida concretamente.`
                );
              };
              return (
                <li
                  key={i}
                  onClick={handleAsk}
                  className={`rounded-lg border ${tone} px-2.5 py-2 ${onAskAgent ? "cursor-pointer hover:border-opacity-60" : ""}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[11px] text-white leading-snug">
                      <strong className="text-amber-300">
                        {PLANET_SYMBOLS[t.transit_planet] || ""} {tp}
                      </strong>{" "}
                      en tránsito hace{" "}
                      <em className="text-purple-200">{aspLabel}</em>{" "}
                      <strong className="text-slate-200">
                        {PLANET_SYMBOLS[t.natal_planet] || ""} {np}
                      </strong>{" "}
                      natal
                    </p>
                    <span className="text-[9px] font-mono text-slate-500 shrink-0">
                      {t.orb.toFixed(1)}°
                    </span>
                  </div>
                  <p className="text-[9px] text-slate-500 mt-0.5">
                    {t.applying ? (
                      <span className="text-amber-300">↗ Acercándose (intensidad sube)</span>
                    ) : (
                      <span className="text-slate-500">↘ Alejándose (intensidad baja)</span>
                    )}
                    {onAskAgent && (
                      <span className="ml-2 text-purple-400">
                        · click para profundizar
                      </span>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Retrogradaciones */}
      {retrogrades.length > 0 && (
        <div className="mb-3 pb-3 border-b border-purple-500/10">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300/70 mb-1.5">
            Retrogradaciones activas
          </p>
          <div className="flex flex-wrap gap-1">
            {retrogrades.map((r, i) => (
              <span
                key={i}
                className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-200"
              >
                {PLANET_SYMBOLS[r.planet] || ""} {PLANET_LABEL_ES[r.planet] || r.planet} Rx
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Próximos retornos */}
      <div>
        <div className="flex items-center gap-1.5 mb-1.5">
          <Timer size={11} className="text-amber-300" />
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
            Próximos hitos cíclicos
          </p>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <ReturnPill
            label="Solar"
            sublabel="Cumple astrológico"
            icon={<Cake size={10} />}
            data={timeline?.solar_return}
            onAsk={
              onAskAgent
                ? (date) =>
                    onAskAgent(
                      `Próximo retorno solar de ${subject.name} es el ${date}. ¿Qué temas pueden venir para su año entrante?`
                    )
                : undefined
            }
          />
          <ReturnPill
            label="Saturno"
            sublabel="Ciclo ~29.5 años"
            icon={<Timer size={10} />}
            data={timeline?.saturn_return}
            onAsk={
              onAskAgent
                ? (date) =>
                    onAskAgent(
                      `Saturn return de ${subject.name} será el ${date}. ¿Qué transformación trae este ciclo?`
                    )
                : undefined
            }
          />
          <ReturnPill
            label="Júpiter"
            sublabel="Ciclo ~12 años"
            icon={<Sparkles size={10} />}
            data={timeline?.jupiter_return}
            onAsk={
              onAskAgent
                ? (date) =>
                    onAskAgent(
                      `Jupiter return de ${subject.name} será el ${date}. ¿Qué oportunidades se abren?`
                    )
                : undefined
            }
          />
        </div>
      </div>
    </div>
  );
}

function ReturnPill({
  label,
  sublabel,
  icon,
  data,
  onAsk,
}: {
  label: string;
  sublabel: string;
  icon: React.ReactNode;
  data?: TimelineData["solar_return"];
  onAsk?: (date: string) => void;
}) {
  const date = extractDate(data);
  return (
    <button
      onClick={date && onAsk ? () => onAsk(date) : undefined}
      disabled={!date || !onAsk}
      className="rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-2 text-left hover:border-amber-500/40 transition-colors disabled:cursor-default disabled:hover:border-amber-500/20"
    >
      <div className="flex items-center gap-1 text-amber-300 mb-0.5">
        {icon}
        <span className="text-[9px] font-bold uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="text-[10px] text-slate-500 leading-tight">{sublabel}</p>
      {date ? (
        <>
          <p className="text-[11px] font-bold text-amber-200 leading-tight mt-1">
            {date}
          </p>
          {data?.years_from_now !== undefined && (
            <p className="text-[9px] text-slate-500 leading-tight">
              en ~{data.years_from_now}{" "}
              {data.years_from_now === 1 ? "año" : "años"}
            </p>
          )}
        </>
      ) : (
        <p className="text-[10px] text-slate-600 italic mt-1">—</p>
      )}
    </button>
  );
}

function extractDate(data?: TimelineData["solar_return"]): string {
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
