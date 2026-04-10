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

    es.addEventListener("monitor_alert", (e) => {
      try {
        const alert: MonitorAlert = JSON.parse(e.data);
        setAlerts((prev) => [alert, ...prev].slice(0, 100));
      } catch {
        /* ignore parse errors */
      }
    });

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
