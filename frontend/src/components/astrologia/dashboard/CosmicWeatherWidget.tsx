"use client";

import { useEffect, useState, useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Clock,
  Moon,
  Globe2,
  Eye,
  Loader2,
  AlertCircle,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { CosmicWeatherResponse } from "./dashboardTypes";

/**
 * Clima cósmico del día. Bundle de:
 *   - VOC actual de la Luna (ventana + último aspecto)
 *   - Hora planetaria del momento (orden Caldeo)
 *   - Posiciones de planetas exteriores + ciclos generacionales
 *   - Próximos eclipses
 *
 * No requiere subject_id — es info global del momento. Auto-refresh
 * cada 5 min (la hora planetaria cambia cada ~1h, VOC cada hora-días).
 *
 * Si hay un userProfile activo, las coordenadas se pasan para que sunset/
 * sunrise (de horas planetarias) sean del lugar del consultante.
 */

interface CosmicWeatherWidgetProps {
  /** Coords opcionales — si el user tiene perfil natal, usar su ubicación. */
  lat?: number;
  lng?: number;
  tzStr?: string;
  /** Callback para enviar prompts al chat. */
  onAskAgent?: (prompt: string) => void;
}

const PLANET_SYMBOLS: Record<string, string> = {
  Sun: "☉", Moon: "☽", Mercury: "☿", Venus: "♀", Mars: "♂",
  Jupiter: "♃", Saturn: "♄", Uranus: "♅", Neptune: "♆", Pluto: "♇",
  Chiron: "⚷",
};

const PLANET_COLORS: Record<string, string> = {
  Sun: "text-amber-400",
  Moon: "text-slate-300",
  Mercury: "text-purple-300",
  Venus: "text-pink-300",
  Mars: "text-rose-400",
  Jupiter: "text-violet-300",
  Saturn: "text-stone-300",
  Uranus: "text-cyan-300",
  Neptune: "text-blue-300",
  Pluto: "text-fuchsia-400",
  Chiron: "text-emerald-300",
};

export function CosmicWeatherWidget({
  lat = 4.711,
  lng = -74.072,
  tzStr = "America/Bogota",
  onAskAgent,
}: CosmicWeatherWidgetProps) {
  const prefersReduced = useReducedMotion();
  const [data, setData] = useState<CosmicWeatherResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchWeather = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getSSEBaseUrl()}/api/astrology/cosmic-weather`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat, lng, tz_str: tzStr }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j: CosmicWeatherResponse = await res.json();
      setData(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  }, [lat, lng, tzStr]);

  useEffect(() => {
    fetchWeather();
    // Auto-refresh cada 5min — la hora planetaria avanza ~cada 1h pero el
    // resto del día. VOC puede cambiar en minutos cerca de un aspecto exacto.
    const interval = setInterval(fetchWeather, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchWeather]);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-purple-500/15 bg-[#0B1120] p-5 text-center">
        <Loader2 size={20} className="animate-spin text-purple-400 mx-auto mb-2" />
        <p className="text-xs text-slate-400">Consultando el cielo…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4 flex items-start gap-3">
        <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
        <div className="flex-1">
          <p className="text-sm font-bold text-red-300 mb-1">Clima cósmico no disponible</p>
          <p className="text-xs text-red-300/70 mb-2">{error || "Sin datos"}</p>
          <button
            onClick={fetchWeather}
            className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/15 hover:bg-red-500/25 text-red-200 transition-colors flex items-center gap-1.5"
          >
            <RefreshCw size={11} /> Reintentar
          </button>
        </div>
      </div>
    );
  }

  const motionProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3 },
      };

  return (
    <motion.div {...motionProps} className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <VOCAndMoonCard data={data} onAsk={onAskAgent} />
      <PlanetaryHourCard data={data} onAsk={onAskAgent} />
      <MundaneCard data={data} onAsk={onAskAgent} />
      <EclipsesCard data={data} onAsk={onAskAgent} />
    </motion.div>
  );
}

// ─── Card: VOC + Luna ───

function VOCAndMoonCard({
  data,
  onAsk,
}: {
  data: CosmicWeatherResponse;
  onAsk?: (prompt: string) => void;
}) {
  const voc = data.void_of_course;
  const phase = data.moon_phase;
  const isVoc = !!voc?.currently_voc;

  const askPrompt = isVoc
    ? `La Luna está en Void of Course hasta ${formatTime(voc.sign_change_at_utc)}. ¿Qué NO debería empezar hoy y qué sí puedo hacer?`
    : `La Luna está en ${voc?.moon_sign}. ¿Qué energía emocional trae este tránsito hoy?`;

  return (
    <Card
      icon={<Moon size={14} />}
      title="Luna y Void of Course"
      subtitle={
        isVoc
          ? "Luna VOC — no inicies nada nuevo"
          : `Luna en ${voc?.moon_sign || "—"}`
      }
      tone={isVoc ? "warning" : "calm"}
      askPrompt={askPrompt}
      onAsk={onAsk}
    >
      <div className="space-y-2">
        {/* Fase + iluminación */}
        {phase && !phase.error && (
          <div className="flex items-center gap-3 px-2 py-2 rounded-lg bg-[#080E1A]">
            <span className="text-2xl" aria-hidden="true">
              {phase.phase_emoji}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-white truncate">
                {phase.phase_name}
              </p>
              <p className="text-[10px] text-slate-500">
                {phase.illumination_pct}% iluminación · {phase.moon_sign}{" "}
                {Math.floor(phase.moon_degree_in_sign)}°
              </p>
            </div>
          </div>
        )}

        {/* VOC status */}
        <div
          className={`px-2.5 py-2 rounded-lg border ${
            isVoc
              ? "border-amber-500/40 bg-amber-500/10"
              : "border-emerald-500/30 bg-emerald-500/5"
          }`}
        >
          <p
            className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${
              isVoc ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            {isVoc ? "VOC activo" : "Luna en curso"}
          </p>
          {voc.last_exact_aspect && (
            <p className="text-[11px] text-slate-300">
              Último aspecto:{" "}
              <span className="font-mono text-purple-200">
                ☽ {voc.last_exact_aspect.aspect} {PLANET_SYMBOLS[voc.last_exact_aspect.planet] || voc.last_exact_aspect.planet}
              </span>
            </p>
          )}
          <p className="text-[10px] text-slate-400 mt-0.5">
            Cambia a <strong>{voc.next_sign}</strong> el{" "}
            {formatDateTime(voc.sign_change_at_utc)}
          </p>
          {voc.weak_voc && voc.weak_voc_reason && (
            <p className="text-[9px] text-amber-300/70 italic mt-1">
              Nota Lilly: {voc.weak_voc_reason}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

// ─── Card: Hora planetaria ───

function PlanetaryHourCard({
  data,
  onAsk,
}: {
  data: CosmicWeatherResponse;
  onAsk?: (prompt: string) => void;
}) {
  const ph = data.planetary_hour_now;
  const current = ph?.current_hour;

  if (!current || ph?.error) {
    return (
      <Card
        icon={<Clock size={14} />}
        title="Hora planetaria"
        subtitle={ph?.error || "No disponible"}
        tone="muted"
      >
        <EmptyMicro>Datos no disponibles ahora.</EmptyMicro>
      </Card>
    );
  }

  const planet = current.planet;
  const color = PLANET_COLORS[planet] || "text-purple-300";

  return (
    <Card
      icon={<Clock size={14} />}
      title="Hora planetaria ahora"
      subtitle={`Día regido por ${ph.day_ruler}`}
      tone="cosmic"
      askPrompt={`Es la hora planetaria de ${planet}. ¿Qué actividades favorece y cuándo cambia la próxima hora?`}
      onAsk={onAsk}
    >
      <div className="text-center py-2">
        <p className={`text-4xl mb-1 ${color}`} aria-hidden="true">
          {PLANET_SYMBOLS[planet] || planet[0]}
        </p>
        <p className={`text-base font-bold ${color}`}>{planet}</p>
        <p className="text-[10px] text-slate-500 mt-0.5">
          Hora {current.hour_number}/24 · {current.kind === "day" ? "diurna" : "nocturna"}
        </p>
        <p className="text-[10px] text-slate-400 mt-2 leading-relaxed px-2">
          {current.activities}
        </p>
        <p className="text-[10px] text-slate-600 mt-2 font-mono">
          {formatTime(current.start_utc)} → {formatTime(current.end_utc)}
        </p>
      </div>
    </Card>
  );
}

// ─── Card: Clima mundano ───

function MundaneCard({
  data,
  onAsk,
}: {
  data: CosmicWeatherResponse;
  onAsk?: (prompt: string) => void;
}) {
  const mc = data.mundane_climate;
  if (!mc || mc.error) {
    return (
      <Card
        icon={<Globe2 size={14} />}
        title="Clima mundano"
        subtitle="No disponible"
        tone="muted"
      >
        <EmptyMicro>{mc?.error || "Sin datos"}</EmptyMicro>
      </Card>
    );
  }

  const planets = Object.entries(mc.outer_planet_positions || {});
  const nextJS = mc.next_jupiter_saturn_conjunction;

  return (
    <Card
      icon={<Globe2 size={14} />}
      title="Clima mundano"
      subtitle={`${mc.active_generational_cycles?.length || 0} ciclos generacionales activos`}
      tone="cosmic"
      askPrompt={`¿Cómo me afectan personalmente los ciclos generacionales activos (${mc.active_generational_cycles?.map(c => c.cycle).join(", ")})?`}
      onAsk={onAsk}
    >
      <div className="space-y-2">
        {/* Planetas exteriores */}
        <div className="grid grid-cols-3 gap-1.5">
          {planets.map(([name, info]) => (
            <div
              key={name}
              className="px-1.5 py-1 rounded-md bg-[#080E1A] border border-purple-500/10 text-center"
            >
              <p className={`text-base leading-none ${PLANET_COLORS[name] || "text-slate-400"}`}>
                {PLANET_SYMBOLS[name] || name[0]}
              </p>
              <p className="text-[9px] text-slate-200 font-bold mt-0.5">{info.sign}</p>
              <p className="text-[9px] text-slate-500 leading-none">
                {Math.floor(info.degree_in_sign)}°{info.retrograde && " R"}
              </p>
            </div>
          ))}
        </div>

        {/* Ciclos activos */}
        {mc.active_generational_cycles && mc.active_generational_cycles.length > 0 && (
          <div className="mt-2 pt-2 border-t border-purple-500/10 space-y-1">
            {mc.active_generational_cycles.slice(0, 3).map((c, i) => (
              <p key={i} className="text-[10px] text-purple-200">
                <strong>{c.cycle}</strong>{" "}
                <span className="text-slate-500">({c.range})</span>
              </p>
            ))}
          </div>
        )}

        {/* Próxima J-S */}
        {nextJS && (
          <div className="mt-2 pt-2 border-t border-purple-500/10">
            <p className="text-[9px] uppercase tracking-wider text-amber-300/70 mb-0.5">
              Próxima conj. J-S
            </p>
            <p className="text-[11px] text-amber-200">
              {nextJS.date_utc.slice(0, 10)} en {nextJS.sign}{" "}
              <span className="text-slate-500">({nextJS.element})</span>
              {nextJS.is_great_mutation && (
                <span className="ml-1.5 text-[9px] text-amber-300 font-bold">
                  ★ MUTACIÓN GRANDE
                </span>
              )}
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

// ─── Card: Eclipses ───

function EclipsesCard({
  data,
  onAsk,
}: {
  data: CosmicWeatherResponse;
  onAsk?: (prompt: string) => void;
}) {
  const eclipses = data.eclipses?.eclipses || [];
  if (eclipses.length === 0) {
    return (
      <Card icon={<Eye size={14} />} title="Próximos eclipses" subtitle="—" tone="muted">
        <EmptyMicro>No se encontraron eclipses próximos en el rango.</EmptyMicro>
      </Card>
    );
  }

  const next = eclipses[0];
  // Calculamos `now` desde el timestamp del bundle (que viene del server) en
  // vez de `Date.now()` para mantener el componente puro (React Compiler).
  const nowMs = new Date(data.timestamp_utc).getTime();

  return (
    <Card
      icon={<Eye size={14} />}
      title="Próximos eclipses"
      subtitle={`${eclipses.length} en los próximos meses`}
      tone="cosmic"
      askPrompt={`El próximo eclipse ${next.kind} (${next.type}) es el ${next.datetime_utc.slice(0, 10)} en eje ${next.axis}. ¿Cómo me afecta?`}
      onAsk={onAsk}
    >
      <ul className="space-y-1.5">
        {eclipses.slice(0, 4).map((e, i) => {
          const eDays = Math.floor(
            (new Date(e.datetime_utc).getTime() - nowMs) / (1000 * 60 * 60 * 24)
          );
          const isSolar = e.kind === "solar";
          return (
            <li
              key={i}
              className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg ${
                i === 0
                  ? "bg-gradient-to-r from-amber-500/10 to-purple-500/10 border border-amber-500/30"
                  : "bg-[#080E1A] border border-purple-500/10"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span aria-hidden="true">{isSolar ? "☀" : "☽"}</span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white">
                    {isSolar ? "Solar" : "Lunar"}{" "}
                    <span className="text-slate-500 font-normal">({e.type})</span>
                  </p>
                  <p className="text-[9px] text-slate-500">
                    eje {e.axis}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] text-slate-300">
                  {e.datetime_utc.slice(0, 10)}
                </p>
                <p className="text-[9px] text-amber-300/70">
                  en {eDays} días
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ─── Primitives ───

function Card({
  icon,
  title,
  subtitle,
  children,
  tone = "calm",
  askPrompt,
  onAsk,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  tone?: "calm" | "warning" | "muted" | "cosmic";
  askPrompt?: string;
  onAsk?: (prompt: string) => void;
}) {
  const toneStyles = {
    calm: "border-purple-500/15 from-purple-500/[0.04] to-amber-500/[0.02]",
    warning: "border-amber-500/30 from-amber-500/[0.08] to-purple-500/[0.04]",
    muted: "border-slate-700/30 from-slate-700/[0.02] to-slate-800/[0.02]",
    cosmic: "border-purple-500/20 from-purple-500/[0.05] to-violet-500/[0.03]",
  };
  return (
    <div
      className={`rounded-2xl border bg-gradient-to-br ${toneStyles[tone]} p-3 sm:p-4 flex flex-col`}
    >
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <div className="flex items-start gap-2 min-w-0">
          <span className="text-amber-300 mt-0.5 shrink-0">{icon}</span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">{title}</h3>
            {subtitle && <p className="text-[10px] text-slate-500 truncate">{subtitle}</p>}
          </div>
        </div>
        {askPrompt && onAsk && (
          <button
            onClick={() => onAsk(askPrompt)}
            className="shrink-0 flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-bold bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 hover:text-amber-200 transition-colors"
          >
            <Sparkles size={9} />
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}

function EmptyMicro({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] text-slate-500 italic py-2 px-1 leading-relaxed">
      {children}
    </p>
  );
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(11, 16);
  }
}

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    const isToday = d.toDateString() === new Date().toDateString();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const isTomorrow = d.toDateString() === tomorrow.toDateString();
    if (isToday) return `hoy ${formatTime(iso)}`;
    if (isTomorrow) return `mañana ${formatTime(iso)}`;
    return d.toLocaleString("es-CO", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
