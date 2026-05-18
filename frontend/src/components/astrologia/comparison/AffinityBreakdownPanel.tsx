"use client";

import { motion, useReducedMotion } from "framer-motion";
import { X, ArrowRight, MessageSquareText, Info } from "lucide-react";
import type { PairwiseComparison } from "./types";
import { scoreToMotor, MOTOR_COLOR_STYLES, MOTOR_EXPLAINER } from "./motorRelacional";

/**
 * AffinityBreakdownPanel — modal que abre cuando el usuario click en el
 * score Discepolo de un par. Ahora es SIMPLE: solo explica qué significa
 * ese score (vía Motor Relacional) y ofrece llevar al chat para
 * exploración detallada.
 *
 * Antes hacía 7 evaluaciones AI por área. Eso era lento, costoso y a veces
 * fallaba. El nuevo enfoque es: el score + su metáfora le dan al usuario
 * inmediatamente una intuición; si quiere profundizar, el chat es la
 * herramienta para eso.
 */

interface AffinityBreakdownPanelProps {
  pair: PairwiseComparison;
  onClose: () => void;
  onAsk?: (prompt: string) => void;
}

export function AffinityBreakdownPanel({ pair, onClose, onAsk }: AffinityBreakdownPanelProps) {
  const prefersReduced = useReducedMotion();
  const score = pair.score?.score_value ?? 0;
  const description = pair.score?.score_description || "";
  const motor = scoreToMotor(score);
  const styles = MOTOR_COLOR_STYLES[motor.color];

  const overlayAnim = prefersReduced
    ? {}
    : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
  const cardAnim = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 12, scale: 0.97 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 12, scale: 0.97 },
        transition: { duration: 0.25 },
      };

  const handleAskInChat = () => {
    if (!onAsk) return;
    onAsk(
      `Explícame en detalle por qué el vínculo entre ${pair.a_name} y ${pair.b_name} se siente como lo que se siente. ` +
        `Quiero entender la dinámica real, los aspectos que pesan más, y consejos concretos para que cada parte ` +
        `pueda manejar su lado con conciencia.`,
    );
    onClose();
  };

  return (
    <motion.div
      {...overlayAnim}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div className="min-h-full flex items-start sm:items-center justify-center px-3 py-6">
        <motion.div
          {...cardAnim}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-xl rounded-2xl border border-purple-500/30 bg-[#0B1120] shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-purple-500/15">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-300/80 mb-0.5">
                Intensidad del vínculo
              </p>
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                {pair.a_name} <span className="text-purple-400 mx-1">↔</span> {pair.b_name}
              </h2>
            </div>
            <button
              onClick={onClose}
              className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          {/* Motor card — protagonista */}
          <div className={`m-5 rounded-2xl border-2 ${styles.border} ${styles.bg} p-5 sm:p-6`}>
            <div className="flex items-start gap-4">
              <div className="text-5xl sm:text-6xl leading-none shrink-0" aria-hidden>
                {motor.emoji}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${styles.text} mb-0.5`}>
                  {motor.tagline}
                </p>
                <p className="text-xl sm:text-2xl font-bold text-white leading-tight">
                  {motor.name}
                </p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className={`text-sm font-mono font-bold ${styles.text}`}>
                    {score}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">/30 Discepolo</span>
                  {description && (
                    <span className="text-[10px] text-slate-500">· {description}</span>
                  )}
                </div>
              </div>
            </div>
            <p className="mt-4 text-[13px] text-slate-200 leading-relaxed">
              {motor.long}
            </p>
          </div>

          {/* Explicación general del sistema */}
          <div className="mx-5 mb-5 rounded-xl border border-purple-500/15 bg-purple-500/[0.04] p-3 sm:p-4">
            <div className="flex items-start gap-2">
              <Info size={13} className="text-amber-300 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300/80 mb-1">
                  Cómo leer este motor
                </p>
                <p className="text-[12px] text-slate-300 leading-relaxed">
                  {MOTOR_EXPLAINER}
                </p>
              </div>
            </div>
          </div>

          {/* CTA al chat — la profundización detallada vive ahí */}
          {onAsk && (
            <div className="mx-5 mb-5">
              <button
                onClick={handleAskInChat}
                className="w-full group inline-flex items-center gap-3 rounded-2xl border-2 border-purple-500/40 bg-gradient-to-br from-purple-500/20 to-amber-500/15 hover:from-purple-500/30 hover:to-amber-500/25 p-4 transition-colors text-left"
              >
                <div className="shrink-0 w-11 h-11 rounded-xl bg-gradient-to-br from-purple-500 to-amber-500 flex items-center justify-center shadow-lg shadow-purple-500/30">
                  <MessageSquareText size={20} className="text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300/80">
                    Quiero más información
                  </p>
                  <p className="text-base font-bold text-white">
                    Explorá este vínculo con Eros
                  </p>
                  <p className="text-[11px] text-slate-300/80 mt-0.5">
                    Interpretación detallada, aspectos clave y consejos para cada parte.
                  </p>
                </div>
                <ArrowRight
                  size={20}
                  className="shrink-0 text-amber-300 group-hover:translate-x-1 transition-transform"
                />
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </motion.div>
  );
}
