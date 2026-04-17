"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { getSSEBaseUrl } from "@/lib/sseUrl";
import { apiUrl } from "@/lib/apiBase";
import type { MonitorAlert } from "@/types/whatsapp";

interface UseMonitorAlertsReturn {
  alerts: MonitorAlert[];
  unreadCount: number;
  connected: boolean;
  markRead: (id: string) => void;
  markAllRead: () => void;
}

export function useMonitorAlerts(): UseMonitorAlertsReturn {
  const [alerts, setAlerts] = useState<MonitorAlert[]>([]);
  const [connected, setConnected] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    const es = new EventSource(`${getSSEBaseUrl()}/api/monitor/alerts`);
    esRef.current = es;

    // También escuchamos "alert" porque el backend emite ambos event-names
    // según el canal (monitor_alerts stream vs /api/monitor/alerts).
    const handler = (e: MessageEvent) => {
      try {
        const alert: MonitorAlert = JSON.parse(e.data);
        // Tope por edad (24h) en vez de corte duro a 100 — así no se pierden
        // alertas nuevas que antes se descartaban al llegar a 100.
        setAlerts((prev) => {
          const now = Date.now();
          const merged = [alert, ...prev];
          const fresh = merged.filter(a => {
            const ts = new Date(a.timestamp || "").getTime();
            return !ts || now - ts < 24 * 60 * 60 * 1000;
          });
          return fresh.slice(0, 1000);
        });
      } catch {
        /* ignore parse errors */
      }
    };
    es.addEventListener("monitor_alert", handler as EventListener);
    es.addEventListener("alert", handler as EventListener);

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    return () => es.close();
  }, []);

  const unreadCount = alerts.filter((a) => !a.read).length;

  const markRead = useCallback((id: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, read: true } : a))
    );
    fetch(apiUrl(`/api/alerts/${id}/read`), { method: "PATCH" }).catch(() => {});
  }, []);

  const markAllRead = useCallback(() => {
    setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
    fetch(apiUrl("/api/alerts/read-all"), { method: "POST" }).catch(() => {});
  }, []);

  return { alerts, unreadCount, connected, markRead, markAllRead };
}
