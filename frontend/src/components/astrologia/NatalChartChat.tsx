"use client";

import { useState } from "react";
import { Star, Maximize2, Minimize2 } from "lucide-react";
import { NatalChartSVG } from "./NatalChartSVG";
import { AstrologiaChatView } from "./AstrologiaChatView";

interface NatalChartChatProps {
  userId: string;
  subjectId?: string;
  subjectName?: string;
  className?: string;
}

/**
 * Pestaña "Carta natal": SVG de la carta arriba + chat fijado a Urania abajo.
 *
 * UX:
 *  - Desktop (≥md): grid 2 columnas — chart izq, chat der.
 *  - Mobile: chart arriba (collapsable), chat full-width debajo.
 *  - Botón "expandir SVG" para ver la carta a pantalla completa.
 *  - El chat está pin-eado al agente "urania" (tradition: cartas natales) →
 *    el orquestador Hermes lo ruteará allí sin que el usuario lo escriba.
 */
export function NatalChartChat({ userId, subjectId, subjectName, className = "" }: NatalChartChatProps) {
  const [chartExpanded, setChartExpanded] = useState(false);

  return (
    <div
      className={`grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5 px-3 sm:px-6 py-4 sm:py-6 ${className}`}
    >
      {/* Columna izquierda: SVG */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star size={14} className="text-amber-300" />
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/80">
              Tu carta natal
            </p>
          </div>
          <button
            onClick={() => setChartExpanded((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-purple-500/10 text-purple-300/70 hover:text-purple-200 transition-colors"
            aria-label={chartExpanded ? "Reducir" : "Expandir"}
          >
            {chartExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
        <NatalChartSVG userId={userId} subjectId={subjectId} />
        <p className="text-[11px] text-slate-500 leading-relaxed px-1">
          Carta calculada con Swiss Ephemeris (sub-arco-segundo de precisión). Casas en sistema Placidus.
          Toca cualquier sección y pregúntale a Urania al lado.
        </p>
      </div>

      {/* Columna derecha: chat con Urania */}
      <div className="flex flex-col h-[60vh] md:h-[calc(100vh-200px)] min-h-[420px] rounded-2xl border border-purple-500/15 bg-[#0B1120] overflow-hidden">
        <AstrologiaChatView
          key={`${userId}-${subjectId || "self"}`}
          userId={userId}
          subjectId={subjectId}
          subjectName={subjectName}
          pinAgent="urania"
          inputPlaceholder={
            subjectName
              ? `Pregúntale a Urania sobre la carta de ${subjectName}…`
              : "Pregúntale a Urania sobre tu carta…"
          }
          compactEmptyState
        />
      </div>

      {/* Modal SVG expandido */}
      {chartExpanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          onClick={() => setChartExpanded(false)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#0f1729] border border-purple-500/25 rounded-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setChartExpanded(false)}
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 z-10"
              aria-label="Cerrar"
            >
              <Minimize2 size={16} />
            </button>
            <NatalChartSVG userId={userId} subjectId={subjectId} />
          </div>
        </div>
      )}
    </div>
  );
}
