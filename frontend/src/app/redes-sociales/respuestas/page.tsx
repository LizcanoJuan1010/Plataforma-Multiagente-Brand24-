"use client";

import { useEffect, useState, useCallback } from "react";
import { ToggleLeft, ToggleRight, AlertTriangle } from "lucide-react";
import { ResponseApprovalCard } from "@/components/redes-sociales/ResponseApprovalCard";
import type { PendingResponse, SocialSettings } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export default function RespuestasPage() {
  const [pending, setPending] = useState<PendingResponse[]>([]);
  const [audit, setAudit] = useState<PendingResponse[]>([]);
  const [settings, setSettings] = useState<SocialSettings | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [tab, setTab] = useState<"pending" | "history">("pending");

  const fetchData = useCallback(() => {
    fetch(`${PALOMA_OS_URL}/api/social/pending`)
      .then((r) => r.json())
      .then((data) => setPending(Array.isArray(data) ? data : []))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/social/audit?days=7`)
      .then((r) => r.json())
      .then((data) => setAudit(Array.isArray(data) ? data : []))
      .catch(() => {});
    fetch(`${PALOMA_OS_URL}/api/social/settings`)
      .then((r) => r.json())
      .then(setSettings)
      .catch(() => {});
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // SSE stream para respuestas pendientes en tiempo real
  useEffect(() => {
    const url = `${PALOMA_OS_URL}/api/social/pending/stream`;
    if (!url) return;
    const es = new EventSource(url);
    es.addEventListener("pending", (e) => {
      try {
        const item = JSON.parse(e.data) as PendingResponse;
        setPending((prev) => {
          if (prev.some((p) => p.id === item.id)) return prev;
          return [item, ...prev];
        });
      } catch { /* ignore */ }
    });
    es.onerror = () => { es.close(); };
    return () => es.close();
  }, []);

  const handleApprove = async (id: string) => {
    await fetch(`${PALOMA_OS_URL}/api/social/approve/${id}`, { method: "POST" });
    fetchData();
  };

  const handleReject = async (id: string, reason: string) => {
    await fetch(`${PALOMA_OS_URL}/api/social/reject/${id}?reason=${encodeURIComponent(reason)}`, { method: "POST" });
    fetchData();
  };

  const toggleApproval = async () => {
    if (settings?.human_approval_enabled) {
      setShowConfirmModal(true);
    } else {
      await fetch(`${PALOMA_OS_URL}/api/social/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ human_approval_enabled: true }),
      });
      setSettings((s) => s ? { ...s, human_approval_enabled: true } : s);
    }
  };

  const confirmDisableApproval = async () => {
    await fetch(`${PALOMA_OS_URL}/api/social/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ human_approval_enabled: false }),
    });
    setSettings((s) => s ? { ...s, human_approval_enabled: false } : s);
    setShowConfirmModal(false);
  };

  const approvalEnabled = settings?.human_approval_enabled ?? true;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-campaign-text dark:text-white tracking-tight">
          Respuestas
        </h1>
        <p className="text-sm text-campaign-text-sec dark:text-slate-400 mt-1">
          Cola de aprobacion y historial de respuestas
        </p>
      </div>

      {/* Human approval toggle */}
      <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          {approvalEnabled ? (
            <ToggleRight size={28} className="text-emerald-400" />
          ) : (
            <ToggleLeft size={28} className="text-red-400" />
          )}
          <div>
            <span className="text-sm font-bold text-campaign-text dark:text-white">
              Aprobacion Humana
            </span>
            <p className="text-[10px] text-campaign-text-sec dark:text-slate-500">
              {approvalEnabled
                ? "Todas las respuestas requieren aprobacion manual"
                : "Las respuestas se publican automaticamente si pasan compliance"}
            </p>
          </div>
        </div>
        <button
          onClick={toggleApproval}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            approvalEnabled
              ? "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
              : "bg-red-500/10 text-red-400 hover:bg-red-500/20"
          }`}
        >
          {approvalEnabled ? "Activada" : "Desactivada"}
        </button>
      </div>

      {/* Warning when disabled */}
      {!approvalEnabled && (
        <div className="flex items-center gap-2 px-4 py-2 bg-yellow-500/10 border border-yellow-500/20 rounded-xl">
          <AlertTriangle size={14} className="text-yellow-500" />
          <span className="text-xs text-yellow-500 font-bold">
            Modo automatico — las respuestas que pasen compliance se publicaran sin revision humana
          </span>
        </div>
      )}

      {/* Subtabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setTab("pending")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            tab === "pending"
              ? "bg-campaign-primary/10 text-campaign-primary"
              : "text-campaign-text-sec dark:text-slate-500 hover:text-campaign-text dark:hover:text-white"
          }`}
        >
          Pendientes ({pending.length})
        </button>
        <button
          onClick={() => setTab("history")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            tab === "history"
              ? "bg-campaign-primary/10 text-campaign-primary"
              : "text-campaign-text-sec dark:text-slate-500 hover:text-campaign-text dark:hover:text-white"
          }`}
        >
          Historial ({audit.length})
        </button>
      </div>

      {/* Content */}
      <div className="space-y-4">
        {tab === "pending" && (
          pending.length === 0 ? (
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
              <p className="text-sm text-campaign-text-sec dark:text-slate-500">
                No hay respuestas pendientes de aprobacion.
              </p>
            </div>
          ) : (
            pending.map((r) => (
              <ResponseApprovalCard
                key={r.id}
                response={r}
                onApprove={handleApprove}
                onReject={handleReject}
              />
            ))
          )
        )}

        {tab === "history" && (
          audit.length === 0 ? (
            <div className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-8 text-center">
              <p className="text-sm text-campaign-text-sec dark:text-slate-500">
                No hay historial de respuestas.
              </p>
            </div>
          ) : (
            audit.map((r) => (
              <div
                key={r.id}
                className="bg-white dark:bg-[#162036] rounded-2xl border border-gray-100 dark:border-[#1e3054] p-4"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    r.status === "approved" ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"
                  }`}>
                    {r.status === "approved" ? "Aprobada" : "Rechazada"}
                  </span>
                  <span className="text-[10px] text-campaign-text-sec dark:text-slate-500">
                    {new Date(r.approved_at || r.rejected_at || r.created_at).toLocaleString("es-CO")}
                  </span>
                </div>
                <p className="text-xs text-campaign-text dark:text-slate-300">{r.proposed_reply}</p>
                {r.rejection_reason && (
                  <p className="text-[10px] text-red-400 mt-1">Razon: {r.rejection_reason}</p>
                )}
              </div>
            ))
          )
        )}
      </div>

      {/* Confirmation modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-[#162036] rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle size={20} className="text-yellow-500" />
              <h3 className="text-lg font-black text-campaign-text dark:text-white">
                Desactivar aprobacion humana
              </h3>
            </div>
            <p className="text-sm text-campaign-text-sec dark:text-slate-400 mb-6">
              Las respuestas se publicaran automaticamente si pasan la verificacion de compliance legal.
              Esto significa que los agentes podran responder sin revision humana previa.
              <br /><br />
              <strong className="text-campaign-text dark:text-white">Estas seguro?</strong>
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-campaign-text-sec dark:text-slate-400 hover:text-campaign-text dark:hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={confirmDisableApproval}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
              >
                Si, desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
