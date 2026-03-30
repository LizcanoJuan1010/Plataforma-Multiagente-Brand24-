"use client";

import { useState, useEffect, useRef, useCallback } from "react";

interface UseSSEOptions {
  url: string;
  events: Record<string, (data: string) => void>;
  enabled?: boolean;
  /** Max reconnect attempts before giving up (default: 10) */
  maxRetries?: number;
}

export function useSSE({ url, events, enabled = true, maxRetries = 10 }: UseSSEOptions) {
  const [connected, setConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const eventsRef = useRef(events);
  const retriesRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  eventsRef.current = events;

  const connect = useCallback(() => {
    if (!enabled) return;

    // Clean previous
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    const es = new EventSource(url);
    eventSourceRef.current = es;

    es.onopen = () => {
      setConnected(true);
      retriesRef.current = 0; // Reset retry count on successful connection
    };

    es.onerror = () => {
      setConnected(false);
      es.close();
      eventSourceRef.current = null;

      // Auto-reconnect with exponential backoff
      if (retriesRef.current < maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, retriesRef.current), 30000); // max 30s
        retriesRef.current += 1;
        retryTimerRef.current = setTimeout(() => {
          connect();
        }, delay);
      }
    };

    const handlers: Array<{ event: string; handler: (e: Event) => void }> = [];
    for (const [eventName, callback] of Object.entries(eventsRef.current)) {
      const handler = (e: Event) => callback((e as MessageEvent).data);
      es.addEventListener(eventName, handler);
      handlers.push({ event: eventName, handler });
    }

    // Store cleanup for handlers
    es.addEventListener("close", () => {
      handlers.forEach(({ event, handler }) => es.removeEventListener(event, handler));
    });
  }, [url, enabled, maxRetries]);

  useEffect(() => {
    connect();

    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      retriesRef.current = 0;
    };
  }, [connect]);

  return { connected };
}
