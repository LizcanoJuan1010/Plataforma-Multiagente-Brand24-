"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  TrendingUp,
  AlertTriangle,
  AlertOctagon,
  ShieldAlert,
  Newspaper,
  BarChart3,
  Search,
  ExternalLink,
} from "lucide-react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import type { MonitorAlert } from "@/types/whatsapp";

const SOURCE_ICONS: Record<string, typeof Newspaper> = {
  rss: Newspaper,
  trends: BarChart3,
  web_search: Search,
};

function getSeverityConfig(sevNum: number) {
  if (sevNum >= 5)
    return {
      Icon: ShieldAlert,
      color: "text-red-600 dark:text-red-400",
      bg: "bg-red-50 dark:bg-red-900/20",
      border: "border-red-200 dark:border-red-900/40",
      label: "CRITICO",
      duration: Infinity,
      sound: true,
    };
  if (sevNum >= 4)
    return {
      Icon: AlertOctagon,
      color: "text-orange-600 dark:text-orange-400",
      bg: "bg-orange-50 dark:bg-orange-900/20",
      border: "border-orange-200 dark:border-orange-900/40",
      label: "ALTO",
      duration: 12000,
      sound: true,
    };
  if (sevNum >= 3)
    return {
      Icon: AlertTriangle,
      color: "text-yellow-600 dark:text-yellow-400",
      bg: "bg-yellow-50 dark:bg-yellow-900/20",
      border: "border-yellow-200 dark:border-yellow-900/40",
      label: "MEDIO",
      duration: 8000,
      sound: false,
    };
  return {
    Icon: TrendingUp,
    color: "text-blue-600 dark:text-blue-400",
    bg: "bg-blue-50 dark:bg-blue-900/20",
    border: "border-blue-200 dark:border-blue-900/40",
    label: "INFO",
    duration: 5000,
    sound: false,
  };
}

function playAlertSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    osc.type = "sine";
    gain.gain.value = 0.15;
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    /* audio not available */
  }
}

function showMonitorToast(alert: MonitorAlert) {
  const sevNum = alert.severity_num ?? (alert.severity === "critical" ? 5 : alert.severity === "warning" ? 3 : 1);
  const config = getSeverityConfig(sevNum);
  const SourceIcon = SOURCE_ICONS[alert.source_type || "rss"] || Newspaper;

  if (config.sound) {
    playAlertSound();
  }

  toast.custom(
    (id) => (
      <div
        className={`w-[calc(100vw-2rem)] sm:w-[380px] rounded-2xl border ${config.border} ${config.bg} p-4 shadow-lg animate-fade-in-up`}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <config.Icon size={16} className={config.color} />
            <span
              className={`text-[10px] font-black uppercase tracking-wider ${config.color}`}
            >
              SEV-{sevNum} {config.label}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-gray-500 dark:text-slate-500">
            <SourceIcon size={10} />
            <span>{alert.source_name || alert.category}</span>
          </div>
        </div>

        {/* Title */}
        <p className="text-sm font-bold text-gray-900 dark:text-white line-clamp-2 mb-1.5">
          {alert.title}
        </p>

        {/* Meta row */}
        <div className="flex items-center gap-3 text-[10px] text-gray-500 dark:text-slate-400">
          {alert.sentiment && (
            <span
              className={`px-1.5 py-0.5 rounded-full font-bold ${
                alert.sentiment === "negative"
                  ? "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
                  : alert.sentiment === "positive"
                  ? "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400"
              }`}
            >
              {alert.sentiment === "negative"
                ? "Negativo"
                : alert.sentiment === "positive"
                ? "Positivo"
                : "Neutro"}
            </span>
          )}
          {alert.entities && alert.entities.length > 0 && (
            <span className="truncate max-w-[150px]">
              {alert.entities.slice(0, 2).join(", ")}
            </span>
          )}
        </div>

        {/* Action */}
        <div className="mt-3 flex items-center justify-between">
          <a
            href="/alertas"
            className={`text-xs font-bold ${config.color} flex items-center gap-1 hover:underline`}
            onClick={() => toast.dismiss(id)}
          >
            Ver en Centro de Alertas
            <ExternalLink size={10} />
          </a>
          <button
            onClick={() => toast.dismiss(id)}
            className="text-[10px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            Cerrar
          </button>
        </div>
      </div>
    ),
    { duration: config.duration, position: "top-right" }
  );
}

export default function MonitorToast() {
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    const es = new EventSource(`${getSSEBaseUrl()}/api/monitor/alerts`);
    esRef.current = es;

    // Skip initial batch (recent_monitor_alerts) to avoid toast spam on page load
    let initialized = false;
    const initTimer = setTimeout(() => {
      initialized = true;
    }, 3000);

    es.addEventListener("monitor_alert", (e) => {
      if (!initialized) return;
      try {
        const alert: MonitorAlert = JSON.parse(e.data);
        showMonitorToast(alert);
      } catch {
        /* ignore */
      }
    });

    return () => {
      clearTimeout(initTimer);
      es.close();
    };
  }, []);

  return null; // Renderless component — only shows toasts
}
