"use client";

import { useState } from "react";
import { Trash2, X, AlertTriangle } from "lucide-react";

interface DeleteSubjectModalProps {
  subjectName: string;
  isSelfRebind: boolean;
  onConfirm: (cascadeConversations: boolean) => void;
  onCancel: () => void;
}

export function DeleteSubjectModal({
  subjectName, isSelfRebind, onConfirm, onCancel,
}: DeleteSubjectModalProps) {
  const [cascade, setCascade] = useState(false);
  const [working, setWorking] = useState(false);

  const handleConfirm = () => {
    setWorking(true);
    onConfirm(cascade);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onCancel}
    >
      <div
        className="relative w-full max-w-md bg-[#0f1729] border border-red-500/30 rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onCancel}
          className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/5 transition-colors"
          aria-label="Cerrar"
        >
          <X size={14} />
        </button>

        <div className="px-5 pt-5 pb-3">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <Trash2 size={16} className="text-red-300" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Eliminar persona</p>
              <p className="text-[11px] text-slate-400 truncate">{subjectName}</p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Se borrará el perfil natal de <span className="font-semibold text-white">{subjectName}</span> y
            sus horóscopos diarios cacheados. Esta acción no se puede deshacer.
          </p>

          {isSelfRebind && (
            <div className="mt-3 flex gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25">
              <AlertTriangle size={12} className="text-amber-300 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-100/90 leading-relaxed">
                Como este es el perfil principal, otra persona pasará a ocupar su lugar como perfil
                principal automáticamente.
              </p>
            </div>
          )}

          <label className="mt-4 flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cascade}
              onChange={(e) => setCascade(e.target.checked)}
              className="mt-0.5 w-3.5 h-3.5 rounded border-purple-500/40 bg-[#080E1A] text-red-500 focus:ring-red-400/50 cursor-pointer"
            />
            <span className="text-[11px] text-slate-300 leading-relaxed">
              También borrar las conversaciones del Oráculo donde esta persona fue analizada.
              <span className="block text-[10px] text-slate-500 mt-0.5">
                Si lo dejas desmarcado, las conversaciones se conservan pero quedan sin perfil natal asociado.
              </span>
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-red-500/15 bg-red-500/5">
          <button
            onClick={onCancel}
            disabled={working}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-300 hover:text-white hover:bg-white/5 transition-colors disabled:opacity-40"
          >
            Cancelar
          </button>
          <button
            onClick={handleConfirm}
            disabled={working}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/20 border border-red-500/40 text-red-200 hover:bg-red-500/30 hover:border-red-400/60 transition-colors disabled:opacity-40"
          >
            {working ? "Eliminando…" : "Eliminar"}
          </button>
        </div>
      </div>
    </div>
  );
}
