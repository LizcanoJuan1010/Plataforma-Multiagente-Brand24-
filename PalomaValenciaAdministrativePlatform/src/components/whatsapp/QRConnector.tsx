"use client";

import { useState, useEffect, useCallback } from "react";
import { Smartphone, Loader2, CheckCircle2, XCircle, RefreshCw, Unlink } from "lucide-react";
import { connectWhatsAppAction, getConnectionStatusAction, disconnectWhatsAppAction, unlinkWhatsAppAction } from "@/lib/whatsappActions";

export function QRConnector() {
  const [status, setStatus] = useState<"idle" | "loading" | "qr_pending" | "connected" | "error">("idle");
  const [qrCode, setQrCode] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const checkStatus = useCallback(async () => {
    try {
      const state = await getConnectionStatusAction();
      if (state.state === "open") {
        setStatus("connected");
        setPhone(state.phone || "");
        setQrCode("");
      } else if (status === "qr_pending") {
        // Keep polling for QR
      } else {
        setStatus("idle");
      }
    } catch {
      // ignore
    }
  }, [status]);

  useEffect(() => {
    checkStatus();
  }, []);

  // Poll connection state while scanning QR and auto-refresh QR before expiry
  useEffect(() => {
    if (status !== "qr_pending") return;
    let refreshCount = 0;
    const interval = setInterval(async () => {
      try {
        const state = await getConnectionStatusAction();
        if (state.state === "open") {
          setStatus("connected");
          setPhone(state.phone || "");
          setQrCode("");
          return;
        }
      } catch {
        // ignore
      }
      // Refresh QR every ~18s (6 polls x 3s) before it expires (~20s)
      refreshCount++;
      if (refreshCount >= 6) {
        refreshCount = 0;
        try {
          const result = await connectWhatsAppAction();
          if (result.qrCode) setQrCode(result.qrCode);
        } catch {
          // ignore refresh errors
        }
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [status]);

  const handleConnect = async () => {
    setStatus("loading");
    setError("");
    try {
      const result = await connectWhatsAppAction();
      if (result.status === "connected") {
        setStatus("connected");
      } else if (result.qrCode) {
        setQrCode(result.qrCode);
        setStatus("qr_pending");
      } else {
        setError("No se pudo obtener el codigo QR. Verifica que Evolution API este corriendo.");
        setStatus("error");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Error de conexion");
      setStatus("error");
    }
  };

  const handleDisconnect = async () => {
    await disconnectWhatsAppAction();
    setStatus("idle");
    setPhone("");
    setQrCode("");
  };

  const handleUnlink = async () => {
    setUnlinking(true);
    const result = await unlinkWhatsAppAction();
    setUnlinking(false);
    setShowUnlinkConfirm(false);
    if (result.success) {
      setStatus("idle");
      setPhone("");
      setQrCode("");
    }
  };

  return (
    <div className="bg-white dark:bg-[#162036] rounded-3xl border border-gray-100 dark:border-[#1e3054] p-8 shadow-sm">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-2xl bg-[#25D366]/10 flex items-center justify-center">
          <Smartphone size={20} className="text-[#25D366]" />
        </div>
        <div>
          <h2 className="text-lg font-black text-campaign-text dark:text-white">Conexion WhatsApp</h2>
          <p className="text-xs text-campaign-text-sec dark:text-slate-400">Escanea el QR con tu telefono para conectar</p>
        </div>
      </div>

      {status === "idle" && (
        <button
          onClick={handleConnect}
          className="w-full py-4 px-6 bg-gradient-to-r from-[#25D366] to-[#128C7E] text-white font-black rounded-2xl hover:shadow-lg hover:scale-[1.02] transition-all"
        >
          Conectar WhatsApp
        </button>
      )}

      {status === "loading" && (
        <div className="flex items-center justify-center py-8">
          <Loader2 size={32} className="animate-spin text-[#25D366]" />
          <span className="ml-3 text-campaign-text-sec dark:text-slate-400 font-bold">Generando QR...</span>
        </div>
      )}

      {status === "qr_pending" && (
        <div className="flex flex-col items-center gap-4">
          {qrCode ? (
            <div className="bg-white p-4 rounded-2xl">
              <img
                src={qrCode.startsWith("data:") ? qrCode : `data:image/png;base64,${qrCode}`}
                alt="QR Code WhatsApp"
                className="w-64 h-64"
              />
            </div>
          ) : (
            <div className="w-64 h-64 bg-gray-100 dark:bg-[#1c2a47] rounded-2xl flex items-center justify-center">
              <Loader2 size={32} className="animate-spin text-campaign-text-sec" />
            </div>
          )}
          <p className="text-sm text-campaign-text-sec dark:text-slate-400 text-center">
            Abre WhatsApp en tu telefono &gt; Dispositivos vinculados &gt; Vincular dispositivo
          </p>
          <button
            onClick={handleConnect}
            className="flex items-center gap-2 text-sm text-campaign-primary dark:text-[#4A7AE5] font-bold hover:underline"
          >
            <RefreshCw size={14} />
            Regenerar QR
          </button>
        </div>
      )}

      {status === "connected" && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 bg-green-50 dark:bg-green-900/20 p-4 rounded-2xl border border-green-100 dark:border-green-900/30">
            <CheckCircle2 size={24} className="text-green-500" />
            <div>
              <p className="font-black text-green-700 dark:text-green-400">Conectado</p>
              {phone && <p className="text-sm text-green-600 dark:text-green-500">{phone}</p>}
            </div>
          </div>
          <button
            onClick={handleDisconnect}
            className="w-full py-3 px-6 border border-red-200 dark:border-red-900/30 text-red-600 dark:text-red-400 font-bold rounded-2xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
          >
            Desconectar
          </button>

          {!showUnlinkConfirm ? (
            <button
              onClick={() => setShowUnlinkConfirm(true)}
              className="w-full flex items-center justify-center gap-2 py-3 px-6 text-sm text-campaign-text-sec dark:text-slate-500 font-bold rounded-2xl hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/50 dark:hover:bg-red-900/10 transition-all"
            >
              <Unlink size={14} />
              Desvincular numero y cambiar
            </button>
          ) : (
            <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-2xl border border-red-200 dark:border-red-900/30 space-y-3">
              <p className="text-sm text-red-700 dark:text-red-400 font-bold">
                Esto eliminara la conexion actual. Tendras que escanear un nuevo QR para vincular otro numero.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={handleUnlink}
                  disabled={unlinking}
                  className="flex-1 py-2.5 px-4 bg-red-600 text-white text-sm font-bold rounded-xl hover:bg-red-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {unlinking ? <Loader2 size={14} className="animate-spin" /> : <Unlink size={14} />}
                  {unlinking ? "Desvinculando..." : "Confirmar"}
                </button>
                <button
                  onClick={() => setShowUnlinkConfirm(false)}
                  className="flex-1 py-2.5 px-4 border border-gray-200 dark:border-[#1e3054] text-campaign-text-sec dark:text-slate-400 text-sm font-bold rounded-xl hover:bg-gray-50 dark:hover:bg-[#1c2a47] transition-all"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {status === "error" && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 bg-red-50 dark:bg-red-900/20 p-4 rounded-2xl border border-red-100 dark:border-red-900/30">
            <XCircle size={24} className="text-red-500" />
            <div>
              <p className="font-black text-red-700 dark:text-red-400">Error</p>
              <p className="text-sm text-red-600 dark:text-red-500">{error}</p>
            </div>
          </div>
          <button
            onClick={handleConnect}
            className="w-full py-3 px-6 bg-campaign-primary text-white font-bold rounded-2xl hover:bg-campaign-dark transition-all"
          >
            Reintentar
          </button>
        </div>
      )}
    </div>
  );
}
