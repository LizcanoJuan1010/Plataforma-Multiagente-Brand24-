"use client";

import { useState } from "react";
import { Watch, Loader2 } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

interface Props {
  userId: string;
  providers?: string[];
  onConnected?: () => void;
}

export function WearableConnectButton({ userId, providers, onConnected }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`${API_URL}/api/salud/wearables/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          providers: providers ?? ["APPLE", "WHOOP"],
          success_url: typeof window !== "undefined" ? `${window.location.origin}/salud/wearables?connected=1` : undefined,
          failure_url: typeof window !== "undefined" ? `${window.location.origin}/salud/wearables?connected=0` : undefined,
        }),
      });
      const data = await r.json();
      if (!r.ok || !data?.url) {
        setError(data?.detail || "No se pudo iniciar la conexion");
        return;
      }
      // Open Terra Connect Widget in a new tab
      window.open(data.url, "_blank", "noopener,noreferrer");
      onConnected?.();
    } catch (e: any) {
      setError(e?.message || "Error de red");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <button
        onClick={connect}
        disabled={loading || !userId}
        className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold hover:bg-emerald-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
      >
        {loading ? <Loader2 size={18} className="animate-spin" /> : <Watch size={18} />}
        {loading ? "Iniciando..." : "Conectar dispositivo"}
      </button>
      {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
    </div>
  );
}
