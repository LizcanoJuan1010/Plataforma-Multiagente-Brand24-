"use client";

/**
 * useWearableStream — subscribes to /api/salud/wearables/stream over SSE.
 *
 * - Receives a `hello` event with the latest snapshot on connection.
 * - Updates `samples` (latest value per metric) on every `sample` event.
 * - Appends new `alert` events to `alerts`.
 * - Reconnects with exponential backoff if the EventSource errors.
 *
 * Pass `userId` derived from NextAuth (or any stable id you scope by).
 */
import { useEffect, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export type WearableSample = {
  metric: string;
  value: number | null;
  unit?: string;
  ts: string;
  provider?: string;
};

export type WearableAlert = {
  id: string;
  user_id: string;
  metric: string;
  value: number | string | null;
  severity: "info" | "warning" | "critical";
  rule_type?: string;
  ai_summary?: string;
  ai_recommendation?: string;
  ts: string;
  acknowledged: boolean;
};

export type StreamStatus = "idle" | "connecting" | "open" | "error";

export function useWearableStream(userId: string | undefined, groupIds: string[] = []) {
  const [samples, setSamples] = useState<Record<string, WearableSample>>({});
  const [alerts, setAlerts] = useState<WearableAlert[]>([]);
  const [status, setStatus] = useState<StreamStatus>("idle");
  const retryRef = useRef(0);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!userId || !API_URL) return;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (cancelled) return;
      setStatus("connecting");
      const params = new URLSearchParams({ user_id: userId });
      if (groupIds.length) params.set("group_ids", groupIds.join(","));
      const es = new EventSource(`${API_URL}/api/salud/wearables/stream?${params.toString()}`);
      sourceRef.current = es;

      es.addEventListener("hello", (e: MessageEvent) => {
        try {
          const payload = JSON.parse(e.data);
          if (payload?.snapshot) {
            setSamples(payload.snapshot);
          }
          retryRef.current = 0;
          setStatus("open");
        } catch {}
      });

      es.addEventListener("sample", (e: MessageEvent) => {
        try {
          const s: WearableSample = JSON.parse(e.data);
          setSamples((prev) => ({ ...prev, [s.metric]: s }));
        } catch {}
      });

      es.addEventListener("alert", (e: MessageEvent) => {
        try {
          const a: WearableAlert = JSON.parse(e.data);
          setAlerts((prev) => [a, ...prev].slice(0, 100));
        } catch {}
      });

      es.addEventListener("ping", () => {});

      es.onerror = () => {
        es.close();
        sourceRef.current = null;
        setStatus("error");
        if (cancelled) return;
        const delay = Math.min(30000, 1500 * Math.pow(2, retryRef.current));
        retryRef.current += 1;
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (sourceRef.current) {
        sourceRef.current.close();
        sourceRef.current = null;
      }
      setStatus("idle");
    };
  }, [userId, groupIds.join(",")]);

  return { samples, alerts, status, setAlerts };
}

/** Fetches the persisted alerts list (used to seed the panel before SSE arrives). */
export async function fetchAlerts(userId: string): Promise<WearableAlert[]> {
  if (!API_URL || !userId) return [];
  try {
    const r = await fetch(
      `${API_URL}/api/salud/wearables/alerts?user_id=${encodeURIComponent(userId)}`
    );
    const j = await r.json();
    return Array.isArray(j?.items) ? j.items : [];
  } catch {
    return [];
  }
}

export async function ackAlert(alertId: string, userId: string): Promise<boolean> {
  if (!API_URL || !alertId || !userId) return false;
  try {
    const r = await fetch(
      `${API_URL}/api/salud/wearables/alerts/${encodeURIComponent(alertId)}/ack?user_id=${encodeURIComponent(userId)}`,
      { method: "POST" }
    );
    return r.ok;
  } catch {
    return false;
  }
}
