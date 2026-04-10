"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Watch, CheckCircle2, XCircle } from "lucide-react";
import { WearableMetricCard } from "@/components/salud/WearableMetricCard";
import { WearableConnectButton } from "@/components/salud/WearableConnectButton";
import { AlertsPanel } from "@/components/salud/AlertsPanel";
import { GroupDashboard } from "@/components/salud/GroupDashboard";
import { SharingControls } from "@/components/salud/SharingControls";
import { useWearableStream } from "@/hooks/useWearableStream";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

const PRIMARY_METRICS = [
  "heart_rate",
  "heart_rate_resting",
  "hrv",
  "spo2",
  "sleep_duration_min",
  "recovery_score",
  "steps",
  "calories",
];

interface Connection {
  id: string;
  user_id: string;
  provider: string;
  status: string;
  shared_metrics: string[];
  connected_at?: string;
}

export default function WearablesPage() {
  const { data: session } = useSession();
  const userId = session?.user?.email || "";
  const { samples, alerts, status, setAlerts } = useWearableStream(userId);
  const [connections, setConnections] = useState<Connection[]>([]);

  const refreshConnections = async () => {
    if (!userId) return;
    const r = await fetch(
      `${API_URL}/api/salud/wearables/connections?user_id=${encodeURIComponent(userId)}`
    );
    const j = await r.json();
    setConnections(j?.items || []);
  };

  useEffect(() => { refreshConnections(); }, [userId]);

  if (!userId) {
    return (
      <div className="p-6 max-w-7xl mx-auto">
        <p className="text-slate-400">Inicia sesion para conectar tus wearables.</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex justify-between items-start bg-gradient-to-tr from-slate-900 to-[#051f16] p-6 rounded-2xl border border-emerald-900/50 shadow-xl">
        <div>
          <h1 className="text-3xl font-black bg-clip-text text-transparent bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300">
            Wearables
          </h1>
          <p className="text-emerald-200/70 mt-2 font-medium text-sm">
            Apple Watch, Whoop y otros dispositivos. Datos en tiempo real con alertas IA.
          </p>
          <p className="text-[10px] text-slate-500 mt-2">
            Stream: <span className={status === "open" ? "text-emerald-400" : "text-amber-400"}>{status}</span>
          </p>
        </div>
        <AlertsPanel userId={userId} liveAlerts={alerts} setLiveAlerts={setAlerts} />
      </div>

      {/* Connection status + button */}
      <section className="bg-[#0f1729] border border-[#1e3054] rounded-3xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Watch size={18} className="text-emerald-400" />
            <h3 className="text-lg font-bold text-white">Dispositivos</h3>
          </div>
          <WearableConnectButton userId={userId} onConnected={refreshConnections} />
        </div>
        {connections.length === 0 && (
          <p className="text-sm text-slate-500">
            No tienes dispositivos conectados. Pulsa "Conectar dispositivo" para iniciar el flujo via Terra.
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {connections.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between p-4 rounded-2xl bg-[#162036] border border-[#1e3054]"
            >
              <div className="flex items-center gap-3">
                {c.status === "connected" ? (
                  <CheckCircle2 size={18} className="text-emerald-400" />
                ) : (
                  <XCircle size={18} className="text-slate-500" />
                )}
                <div>
                  <p className="text-sm font-bold text-white capitalize">{c.provider}</p>
                  <p className="text-[10px] text-slate-500">{c.status}</p>
                </div>
              </div>
              <button
                onClick={async () => {
                  await fetch(
                    `${API_URL}/api/salud/wearables/connections/${c.provider}?user_id=${encodeURIComponent(userId)}`,
                    { method: "DELETE" }
                  );
                  refreshConnections();
                }}
                className="text-[11px] font-bold text-red-400 hover:text-red-300"
              >
                Desconectar
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Live metrics */}
      <section>
        <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-3">
          Metricas en vivo
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {PRIMARY_METRICS.map((metric) => (
            <WearableMetricCard
              key={metric}
              metric={metric}
              sample={samples[metric]}
              live={status === "open"}
            />
          ))}
        </div>
      </section>

      {/* Sharing controls per connected device */}
      {connections.map((c) => (
        <SharingControls
          key={c.id}
          userId={userId}
          provider={c.provider}
          initial={c.shared_metrics || []}
          onSaved={refreshConnections}
        />
      ))}

      {/* Groups */}
      <GroupDashboard userId={userId} />
    </div>
  );
}
