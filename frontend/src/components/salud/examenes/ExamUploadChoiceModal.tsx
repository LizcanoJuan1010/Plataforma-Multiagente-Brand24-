"use client";

/**
 * Initial choice modal that asks whether the upload is individual or mass.
 * Both flows enqueue exams to the background ingestion queue so the user
 * can keep working while the AI analyzes documents.
 */

import React from "react";
import { motion } from "framer-motion";
import { X, FileText, Layers, ArrowRight } from "lucide-react";

interface ExamUploadChoiceModalProps {
  onClose: () => void;
  onChoose: (mode: "individual" | "mass") => void;
}

export default function ExamUploadChoiceModal({
  onClose,
  onChoose,
}: ExamUploadChoiceModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              Como deseas cargar los examenes?
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Selecciona el tipo de carga para continuar
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Choices */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Individual */}
          <button
            type="button"
            onClick={() => onChoose("individual")}
            className="group relative flex flex-col items-start gap-3 p-5 rounded-xl border-2 border-slate-700 bg-slate-950/60 hover:border-blue-500 hover:bg-blue-500/5 transition-all text-left"
          >
            <div className="w-12 h-12 rounded-xl bg-blue-500/15 flex items-center justify-center group-hover:bg-blue-500/25 transition-colors">
              <FileText size={22} className="text-blue-400" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">
                Carga Individual
              </h3>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Un solo examen para un paciente. Puedes escanear con la camara
                o subir varios archivos que se combinaran en un mismo examen.
              </p>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-blue-400 font-semibold uppercase tracking-wider mt-1">
              Continuar
              <ArrowRight size={10} className="group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {/* Mass */}
          <button
            type="button"
            onClick={() => onChoose("mass")}
            className="group relative flex flex-col items-start gap-3 p-5 rounded-xl border-2 border-slate-700 bg-slate-950/60 hover:border-purple-500 hover:bg-purple-500/5 transition-all text-left"
          >
            <div className="w-12 h-12 rounded-xl bg-purple-500/15 flex items-center justify-center group-hover:bg-purple-500/25 transition-colors">
              <Layers size={22} className="text-purple-400" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">
                Carga Masiva
              </h3>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Multiples examenes a la vez. Cada archivo se procesa como un
                examen independiente en segundo plano y aparece en la cola de
                analisis cuando esta listo.
              </p>
            </div>
            <div className="flex items-center gap-1 text-[10px] text-purple-400 font-semibold uppercase tracking-wider mt-1">
              Continuar
              <ArrowRight size={10} className="group-hover:translate-x-1 transition-transform" />
            </div>
          </button>
        </div>

        {/* Footer note */}
        <div className="px-6 pb-5">
          <p className="text-[10px] text-slate-500 text-center">
            En ambos casos los examenes se procesan en segundo plano y veras una
            notificacion cuando cada uno este listo para validar.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
