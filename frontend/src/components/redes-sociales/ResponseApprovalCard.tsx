"use client";

import { useState } from "react";
import type { PendingResponse } from "@/types/social-media";
import { Check, X, Edit3, AlertTriangle, Shield } from "lucide-react";

const riskConfig = {
  low: { label: "Bajo", color: "text-emerald-400", bg: "bg-emerald-500/10" },
  medium: { label: "Medio", color: "text-yellow-400", bg: "bg-yellow-500/10" },
  high: { label: "Alto", color: "text-red-400", bg: "bg-red-500/10" },
};

interface ResponseApprovalCardProps {
  response: PendingResponse;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
}

export function ResponseApprovalCard({ response, onApprove, onReject }: ResponseApprovalCardProps) {
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showAlternative, setShowAlternative] = useState(false);
  const risk = riskConfig[response.risk_level] || riskConfig.medium;
  const comment = response.original_comment;

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-5 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-campaign-primary" />
          <span className="text-xs font-black uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
            Aprobacion Pendiente
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${risk.bg} ${risk.color}`}>
            Riesgo: {risk.label}
          </span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-400">
            {response.compliance_verdict}
          </span>
        </div>
      </div>

      {/* Two columns: original comment vs proposed response */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-0 border-t border-gray-100 dark:border-[#1e3054]">
        {/* Original comment */}
        <div className="p-5 border-b md:border-b-0 md:border-r border-gray-100 dark:border-[#1e3054]">
          <span className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
            Comentario Original
          </span>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400 mt-1">
            [{comment?.platform?.toUpperCase() || "?"}] @{comment?.author || "?"}
          </p>
          <p className="text-sm text-campaign-text dark:text-slate-300 mt-2">
            {comment?.text || "Sin texto"}
          </p>
        </div>

        {/* Proposed response */}
        <div className="p-5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-campaign-text-sec dark:text-slate-500">
            Respuesta Propuesta
          </span>
          <p className="text-sm text-campaign-text dark:text-white mt-2 font-medium">
            {showAlternative ? response.alternative_reply : response.proposed_reply}
          </p>
          {response.alternative_reply && (
            <button
              onClick={() => setShowAlternative(!showAlternative)}
              className="text-[10px] text-campaign-primary mt-2 hover:underline"
            >
              {showAlternative ? "Ver propuesta principal" : "Ver alternativa conservadora"}
            </button>
          )}
          {response.justification && (
            <p className="text-[10px] text-campaign-text-sec dark:text-slate-500 mt-2 italic">
              {response.justification}
            </p>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="px-5 py-3 border-t border-gray-100 dark:border-[#1e3054] flex items-center justify-between">
        <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
          {new Date(response.created_at).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" })}
        </span>

        {showRejectInput ? (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Razon del rechazo..."
              className="text-xs px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#0d1829] border border-gray-200 dark:border-[#1e3054] text-campaign-text dark:text-slate-300"
            />
            <button
              onClick={() => { onReject(response.id, rejectReason); setShowRejectInput(false); }}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
            >
              Confirmar
            </button>
            <button
              onClick={() => setShowRejectInput(false)}
              className="text-xs text-campaign-text-sec dark:text-slate-500 hover:text-campaign-text dark:hover:text-white"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={() => onApprove(response.id)}
              className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-colors"
            >
              <Check size={14} /> Aprobar
            </button>
            <button
              onClick={() => setShowRejectInput(true)}
              className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
            >
              <X size={14} /> Rechazar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
