"use client";

import { useEffect, useState } from "react";
import { Bell, AlertTriangle, Check } from "lucide-react";
import {
  ackAlert,
  fetchAlerts,
  type WearableAlert,
} from "@/hooks/useWearableStream";

const SEVERITY_STYLES: Record<string, string> = {
  info:     "bg-sky-500/10 border-sky-500/30 text-sky-300",
  warning:  "bg-amber-500/10 border-amber-500/30 text-amber-300",
  critical: "bg-red-500/15 border-red-500/40 text-red-300",
};

interface Props {
  userId: string;
  liveAlerts: WearableAlert[];
  setLiveAlerts: React.Dispatch<React.SetStateAction<WearableAlert[]>>;
}

export function AlertsPanel({ userId, liveAlerts, setLiveAlerts }: Props) {
  const [open, setOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!userId || hydrated) return;
    fetchAlerts(userId).then((items) => {
      setLiveAlerts((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        const merged = [...prev, ...items.filter((a) => !seen.has(a.id))];
        return merged.slice(0, 100);
      });
      setHydrated(true);
    });
  }, [userId, hydrated, setLiveAlerts]);

  const unread = liveAlerts.filter((a) => !a.acknowledged).length;

  const handleAck = async (id: string) => {
    const ok = await ackAlert(id, userId);
    if (ok) {
      setLiveAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a))
      );
    }
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative p-2.5 rounded-2xl bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 transition-all"
        aria-label="Alertas de salud"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[360px] max-h-[480px] overflow-y-auto bg-[#0f1729] border border-[#1e3054] rounded-2xl shadow-2xl z-50">
          <div className="p-4 border-b border-[#1e3054] flex items-center justify-between">
            <h4 className="text-sm font-bold text-white">Alertas de salud</h4>
            <span className="text-[10px] text-slate-500">{liveAlerts.length} totales</span>
          </div>
          {liveAlerts.length === 0 && (
            <p className="p-6 text-center text-sm text-slate-500">Sin alertas. Todo en orden.</p>
          )}
          <ul className="divide-y divide-[#1e3054]">
            {liveAlerts.map((a) => (
              <li
                key={a.id}
                className={`p-4 ${a.acknowledged ? "opacity-60" : ""}`}
              >
                <div className="flex items-start gap-3">
                  <div className={`p-2 rounded-xl border ${SEVERITY_STYLES[a.severity] || SEVERITY_STYLES.info}`}>
                    <AlertTriangle size={14} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-white truncate">{a.rule_type || a.metric}</p>
                    <p className="text-[11px] text-slate-300 mt-1">{a.ai_summary || `Valor: ${a.value}`}</p>
                    {a.ai_recommendation && (
                      <p className="text-[11px] text-emerald-300 mt-1.5">{a.ai_recommendation}</p>
                    )}
                    <p className="text-[10px] text-slate-500 mt-2">{new Date(a.ts).toLocaleString()}</p>
                  </div>
                  {!a.acknowledged && (
                    <button
                      onClick={() => handleAck(a.id)}
                      className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25"
                      title="Marcar leida"
                    >
                      <Check size={12} />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
