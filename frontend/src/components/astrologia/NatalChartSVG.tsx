"use client";

import { useEffect, useState } from "react";
import { Loader2, AlertCircle } from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";

interface NatalChartSVGProps {
  userId: string;
  subjectId?: string;     // multi-sujeto: omit → "self"
  className?: string;
}

/**
 * Carga e inserta el SVG de la carta natal generado por Kerykeion.
 * El SVG se renderiza inline (con dangerouslySetInnerHTML) para que sea
 * responsive vía viewBox y permita estilizar elementos individuales con CSS
 * si en el futuro queremos interacción tap-en-planeta.
 *
 * Seguridad: el SVG viene de Kerykeion (lib instalada localmente), no de
 * input del usuario. Aún así sanitizamos los <script> tags por defensa
 * en profundidad.
 */
export function NatalChartSVG({ userId, subjectId, className = "" }: NatalChartSVGProps) {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const fetchSvg = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ user_id: userId });
        if (subjectId) params.set("subject_id", subjectId);
        const r = await fetch(`${getSSEBaseUrl()}/api/astrology/charts/natal/svg?${params}`);
        if (!r.ok) {
          if (r.status === 404) throw new Error("Aún no tienes perfil natal.");
          throw new Error(`No se pudo cargar la carta (${r.status}).`);
        }
        let raw = await r.text();
        // Defensa en profundidad: eliminar cualquier <script>.
        raw = raw.replace(/<script[\s\S]*?<\/script>/gi, "");
        if (!cancelled) setSvg(raw);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Error inesperado");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchSvg();
    return () => {
      cancelled = true;
    };
  }, [userId, subjectId]);

  if (loading) {
    return (
      <div className={`flex items-center justify-center min-h-[300px] ${className}`}>
        <div className="flex flex-col items-center gap-2 text-purple-300/70">
          <Loader2 size={24} className="animate-spin" />
          <p className="text-xs">Calculando posiciones…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`flex items-center justify-center min-h-[200px] ${className}`}>
        <div className="flex flex-col items-center gap-2 text-amber-300/80 max-w-xs text-center">
          <AlertCircle size={24} />
          <p className="text-xs">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`natal-chart-svg w-full overflow-hidden rounded-2xl bg-gradient-to-br from-purple-500/5 to-amber-500/5 border border-purple-500/15 p-3 sm:p-5 ${className}`}
    >
      <div
        className="w-full [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-w-full"
        dangerouslySetInnerHTML={{ __html: svg || "" }}
      />
    </div>
  );
}
