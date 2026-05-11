"use client";

import { useEffect, useRef, useState } from "react";
import { Sun, Loader2, RefreshCw } from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface TransitAspect {
  transit_planet: string;
  natal_planet: string;
  aspect: string;
  orbit: number;
}

interface DayAtGlanceCardProps {
  userId: string;
  subjectId?: string;
  className?: string;
}

/**
 * "Día de un vistazo": frase punzante + Do/Don't + tránsitos vigentes.
 *
 * Streaming progresivo: la frase se va escribiendo token-a-token (efecto
 * tipeo cósmico) y los bullets aparecen con fade-in según los emite el LLM.
 * Cache hit: el endpoint ya emite los datos cacheados como events para que
 * el render sea consistente sin caso especial en el frontend.
 *
 * El refresh fuerza regeneración (`?force=true`).
 */
export function DayAtGlanceCard({ userId, subjectId, className = "" }: DayAtGlanceCardProps) {
  const [phrase, setPhrase] = useState("");
  const [phraseDone, setPhraseDone] = useState(false);
  const [doItems, setDoItems] = useState<string[]>([]);
  const [dontItems, setDontItems] = useState<string[]>([]);
  const [transits, setTransits] = useState<TransitAspect[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  const open = (force: boolean) => {
    // Reset state al re-abrir.
    setPhrase("");
    setPhraseDone(false);
    setDoItems([]);
    setDontItems([]);
    setTransits([]);
    setError(null);
    setLoading(true);

    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    const params = new URLSearchParams({ user_id: userId });
    if (subjectId) params.set("subject_id", subjectId);
    if (force) params.set("force", "true");

    const url = `${getSSEBaseUrl()}/api/astrology/today/stream?${params}`;
    const es = new EventSource(url);
    esRef.current = es;

    es.addEventListener("transits", (e) => {
      try { setTransits(JSON.parse((e as MessageEvent).data)); } catch { /* ignore */ }
    });
    es.addEventListener("phrase_token", (e) => {
      const token = (e as MessageEvent).data || "";
      setPhrase((prev) => prev + token);
      // Apenas llega el primer token la frase ya está cargando — quitamos spinner.
      setLoading(false);
    });
    es.addEventListener("phrase_done", () => {
      setPhraseDone(true);
    });
    es.addEventListener("do_item", (e) => {
      const item = (e as MessageEvent).data || "";
      if (item) setDoItems((prev) => [...prev, item]);
    });
    es.addEventListener("dont_item", (e) => {
      const item = (e as MessageEvent).data || "";
      if (item) setDontItems((prev) => [...prev, item]);
    });
    es.addEventListener("final", () => {
      // El final canónico llega — el render ya está armado por los items
      // anteriores. No reemplazamos el estado para no parpadear.
      setLoading(false);
      setPhraseDone(true);
    });
    es.addEventListener("done", () => {
      setLoading(false);
      es.close();
      esRef.current = null;
    });
    es.addEventListener("error", (e) => {
      const msg = (e as MessageEvent).data;
      if (msg) {
        if (msg === "birth_profile_required") {
          setError("Configura tu perfil natal primero.");
        } else {
          setError(typeof msg === "string" ? msg : "Error generando horóscopo");
        }
      }
      // EventSource auto-reconnect onerror sin data — para no entrar en loop,
      // si el stream ya emitió events seguimos; si no, mostramos genérico.
      if (!msg && phrase === "" && doItems.length === 0) {
        setError("No se pudo conectar con el oráculo.");
      }
      setLoading(false);
      es.close();
      esRef.current = null;
    });
  };

  useEffect(() => {
    open(false);
    return () => {
      if (esRef.current) { esRef.current.close(); esRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, subjectId]);

  const today = new Date().toLocaleDateString("es-CO", {
    weekday: "long", day: "numeric", month: "long",
  });

  const isStreaming = loading || (!phraseDone && phrase.length > 0);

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
            onClick={() => open(true)}
            disabled={isStreaming}
            className="p-1.5 rounded-lg hover:bg-purple-500/10 text-purple-300/70 hover:text-amber-300 transition-colors disabled:opacity-40"
            aria-label="Regenerar"
            title="Regenerar"
          >
            <RefreshCw size={14} className={isStreaming ? "animate-spin" : ""} />
          </button>
        </div>

        {/* Frase principal */}
        {error ? (
          <p className="text-sm text-amber-200/80 py-4">{error}</p>
        ) : loading && !phrase ? (
          <div className="flex items-center gap-2 text-slate-400 py-6">
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Leyendo el cielo…</span>
          </div>
        ) : (
          <>
            <p className="text-base sm:text-xl font-semibold text-white leading-snug mb-5">
              {phrase}
              {!phraseDone && phrase && (
                <span
                  className="inline-block w-[3px] h-[18px] ml-0.5 bg-amber-300 align-middle"
                  style={{ animation: "blink 0.8s ease-in-out infinite" }}
                />
              )}
            </p>

            {/* Do / Don't grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-5">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300/80 mb-2">
                  Hoy sí
                </p>
                <ul className="space-y-1.5">
                  {doItems.map((item, i) => (
                    <li
                      key={`do-${i}`}
                      className="text-xs sm:text-sm text-slate-200 flex gap-2"
                      style={{ animation: "fadeIn 0.4s ease-out" }}
                    >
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
                  {dontItems.map((item, i) => (
                    <li
                      key={`dont-${i}`}
                      className="text-xs sm:text-sm text-slate-200 flex gap-2"
                      style={{ animation: "fadeIn 0.4s ease-out" }}
                    >
                      <span className="text-red-400/70 shrink-0">·</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Tránsitos vigentes */}
            {transits.length > 0 && (
              <div className="pt-4 border-t border-purple-500/10">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-300/80 mb-2">
                  Tránsitos vigentes
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {transits.slice(0, 5).map((t, i) => (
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
        )}
      </div>

      <style jsx>{`
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.15; }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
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
