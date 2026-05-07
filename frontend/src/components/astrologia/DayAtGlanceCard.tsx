"use client";

import { useEffect, useState } from "react";
import { Sun, Loader2, RefreshCw } from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface TransitAspect {
  transit_planet: string;
  natal_planet: string;
  aspect: string;
  orbit: number;
}

interface DailyHoroscope {
  user_id: string;
  day: string;
  text_short: string;
  do: string[];
  dont: string[];
  transits: TransitAspect[];
}

interface DayAtGlanceCardProps {
  userId: string;
  subjectId?: string;
  className?: string;
}

/**
 * "Día de un vistazo": frase punzante + Do/Don't + tránsitos vigentes.
 * Cacheado en backend por (user_id, fecha) → 1 generación al día.
 * El usuario puede forzar regeneración con el botón refresh (borra y refetch).
 */
export function DayAtGlanceCard({ userId, subjectId, className = "" }: DayAtGlanceCardProps) {
  const [data, setData] = useState<DailyHoroscope | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchToday = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ user_id: userId });
      if (subjectId) params.set("subject_id", subjectId);
      const r = await fetch(`${getSSEBaseUrl()}/api/astrology/today?${params}`);
      if (!r.ok) {
        if (r.status === 404) throw new Error("Configura tu perfil natal primero.");
        throw new Error(`Error ${r.status}`);
      }
      const json = await r.json();
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchToday();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, subjectId]);

  const today = new Date().toLocaleDateString("es-CO", {
    weekday: "long", day: "numeric", month: "long",
  });

  return (
    <div
      className={`relative bg-gradient-to-br from-purple-500/10 to-amber-500/5 border border-purple-500/20 rounded-2xl sm:rounded-3xl p-5 sm:p-7 overflow-hidden ${className}`}
    >
      {/* Glow decorativo */}
      <div className="absolute -top-12 -right-12 w-40 h-40 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-40 h-40 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80 flex items-center gap-1.5">
              <Sun size={11} />
              Día de un vistazo
            </p>
            <p className="text-[11px] text-slate-400 mt-1 capitalize">{today}</p>
          </div>
          <button
            onClick={fetchToday}
            disabled={loading}
            className="p-1.5 rounded-lg hover:bg-purple-500/10 text-purple-300/70 hover:text-amber-300 transition-colors disabled:opacity-40"
            aria-label="Regenerar"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {/* Frase principal */}
        {loading ? (
          <div className="flex items-center gap-2 text-slate-400 py-6">
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Leyendo el cielo…</span>
          </div>
        ) : error ? (
          <p className="text-sm text-amber-200/80 py-4">{error}</p>
        ) : data ? (
          <>
            <p className="text-base sm:text-xl font-semibold text-white leading-snug mb-5">
              {data.text_short}
            </p>

            {/* Do / Don't grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-5">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300/80 mb-2">
                  Hoy sí
                </p>
                <ul className="space-y-1.5">
                  {data.do.map((item, i) => (
                    <li key={i} className="text-xs sm:text-sm text-slate-200 flex gap-2">
                      <span className="text-emerald-400/70 shrink-0">·</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-red-300/80 mb-2">
                  Hoy no
                </p>
                <ul className="space-y-1.5">
                  {data.dont.map((item, i) => (
                    <li key={i} className="text-xs sm:text-sm text-slate-200 flex gap-2">
                      <span className="text-red-400/70 shrink-0">·</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tránsitos vigentes */}
            {data.transits && data.transits.length > 0 && (
              <div className="pt-4 border-t border-purple-500/10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2">
                  Tránsitos vigentes
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.transits.slice(0, 5).map((t, i) => (
                    <span
                      key={i}
                      className="text-[11px] px-2 py-1 rounded-md bg-purple-500/10 border border-purple-500/20 text-purple-200"
                      title={`Orbe: ${t.orbit.toFixed(2)}°`}
                    >
                      {t.transit_planet} {aspectGlyph(t.aspect)} {t.natal_planet}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

function aspectGlyph(aspect: string): string {
  const map: Record<string, string> = {
    conjunction: "☌",
    opposition: "☍",
    trine: "△",
    square: "□",
    sextile: "⚹",
    quincunx: "⚻",
    semisextile: "⚺",
  };
  return map[aspect.toLowerCase()] || aspect;
}
