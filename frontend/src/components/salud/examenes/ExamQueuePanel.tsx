"use client";

/**
 * Floating queue panel for the medical exam ingestion background queue.
 *
 * Shows all in-flight items, their progress, and any items ready for the
 * user to validate. The user can dismiss items, retry failed ones, and
 * jump straight into the validate step of the ingest modal.
 */

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Clock,
  Sparkles,
  X,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Inbox,
} from "lucide-react";
import {
  useExamIngestionQueue,
  type ExamQueueItem,
} from "@/contexts/ExamIngestionQueueContext";

function statusBadge(status: ExamQueueItem["status"]) {
  switch (status) {
    case "queued":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border bg-slate-700/40 text-slate-300 border-slate-600">
          <Clock size={9} />
          EN COLA
        </span>
      );
    case "processing":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border bg-blue-500/15 text-blue-400 border-blue-500/30">
          <Loader2 size={9} className="animate-spin" />
          PROCESANDO
        </span>
      );
    case "ready":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
          <CheckCircle2 size={9} />
          LISTO
        </span>
      );
    case "saved":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border bg-emerald-600/20 text-emerald-300 border-emerald-600/30">
          <CheckCircle2 size={9} />
          GUARDADO
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border bg-rose-500/15 text-rose-400 border-rose-500/30">
          <AlertTriangle size={9} />
          ERROR
        </span>
      );
    default:
      return null;
  }
}

export default function ExamQueuePanel() {
  const {
    items,
    pendingCount,
    panelOpen,
    setPanelOpen,
    openValidation,
    removeItem,
    retryItem,
  } = useExamIngestionQueue();

  if (items.length === 0) return null;

  const readyCount = items.filter((it) => it.status === "ready").length;
  const processingCount = items.filter((it) => it.status === "processing").length;
  const queuedCount = items.filter((it) => it.status === "queued").length;
  const failedCount = items.filter((it) => it.status === "failed").length;

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[360px] max-w-[calc(100vw-2rem)]">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header (always visible) */}
        <button
          type="button"
          onClick={() => setPanelOpen(!panelOpen)}
          className="w-full flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-600/20 to-purple-600/20 border-b border-slate-800 hover:from-blue-600/30 hover:to-purple-600/30 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center relative">
              <Activity size={14} className="text-blue-400" />
              {readyCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {readyCount}
                </span>
              )}
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-slate-100">
                Cola de Analisis IA
              </p>
              <p className="text-[10px] text-slate-400">
                {pendingCount} examen{pendingCount !== 1 ? "es" : ""} -{" "}
                {readyCount > 0 && (
                  <span className="text-emerald-400 font-semibold">
                    {readyCount} listo{readyCount !== 1 ? "s" : ""}
                  </span>
                )}
                {readyCount > 0 && (processingCount > 0 || queuedCount > 0) && " - "}
                {processingCount > 0 && (
                  <span className="text-blue-400">{processingCount} procesando</span>
                )}
                {processingCount > 0 && queuedCount > 0 && " - "}
                {queuedCount > 0 && (
                  <span className="text-slate-400">{queuedCount} en cola</span>
                )}
                {failedCount > 0 && (
                  <span className="text-rose-400"> - {failedCount} con error</span>
                )}
              </p>
            </div>
          </div>
          {panelOpen ? (
            <ChevronDown size={16} className="text-slate-400" />
          ) : (
            <ChevronUp size={16} className="text-slate-400" />
          )}
        </button>

        {/* Body (collapsible) */}
        <AnimatePresence initial={false}>
          {panelOpen && (
            <motion.div
              key="body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="max-h-[60vh] overflow-y-auto">
                {items.length === 0 ? (
                  <div className="p-6 text-center">
                    <Inbox size={28} className="text-slate-600 mx-auto mb-2" />
                    <p className="text-xs text-slate-500">
                      No hay examenes en la cola
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800">
                    {items.map((item) => (
                      <QueueItemRow
                        key={item.id}
                        item={item}
                        onValidate={() => openValidation(item.id)}
                        onRemove={() => removeItem(item.id)}
                        onRetry={() => retryItem(item.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

interface QueueItemRowProps {
  item: ExamQueueItem;
  onValidate: () => void;
  onRemove: () => void;
  onRetry: () => void;
}

function QueueItemRow({ item, onValidate, onRemove, onRetry }: QueueItemRowProps) {
  return (
    <div className="px-4 py-3 hover:bg-slate-800/40 transition-colors">
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-slate-100 truncate">
            {item.pacienteName}
          </p>
          <p className="text-[10px] text-slate-400 truncate" title={item.label}>
            {item.label}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {statusBadge(item.status)}
        </div>
      </div>

      {/* Progress bar (when processing) */}
      {item.status === "processing" && (
        <div className="mb-2">
          <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${item.progress}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
          {item.totalFiles > 1 && (
            <p className="text-[9px] text-slate-500 mt-0.5">
              {item.currentFileIndex} / {item.totalFiles} archivos
            </p>
          )}
        </div>
      )}

      {/* Error message */}
      {item.status === "failed" && item.error && (
        <p className="text-[10px] text-rose-400 mb-1.5 line-clamp-2">
          {item.error}
        </p>
      )}

      {/* Ready summary */}
      {item.status === "ready" && item.result && (
        <div className="mb-2 px-2 py-1 rounded bg-emerald-500/5 border border-emerald-500/20">
          <p className="text-[9px] text-emerald-300/80">
            {item.result.ai_extraction.parametros.length} parametro
            {item.result.ai_extraction.parametros.length !== 1 ? "s" : ""} -{" "}
            {Math.round((item.result.ai_extraction.confianza_general || 0) * 100)}% confianza
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1.5">
        {item.status === "ready" && (
          <button
            type="button"
            onClick={onValidate}
            className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold transition-colors"
          >
            <Sparkles size={10} />
            Validar y guardar
          </button>
        )}
        {item.status === "failed" && (
          <button
            type="button"
            onClick={onRetry}
            className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold transition-colors"
          >
            <RefreshCw size={10} />
            Reintentar
          </button>
        )}
        {(item.status === "queued" || item.status === "processing") && (
          <div className="flex-1 text-[10px] text-slate-500 italic px-1">
            {item.status === "queued"
              ? "Esperando turno..."
              : "Analizando con IA..."}
          </div>
        )}
        {item.status !== "processing" && (
          <button
            type="button"
            onClick={onRemove}
            title="Quitar de la cola"
            className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800 transition-colors"
          >
            <X size={11} />
          </button>
        )}
      </div>
    </div>
  );
}
