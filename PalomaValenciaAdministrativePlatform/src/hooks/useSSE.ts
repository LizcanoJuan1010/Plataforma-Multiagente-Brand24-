"use client";

import { useState, useEffect, useRef } from "react";

interface UseSSEOptions {
  url: string;
  events: Record<string, (data: string) => void>;
  enabled?: boolean;
}

export function useSSE({ url, events, enabled = true }: UseSSEOptions) {
  const [connected, setConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const eventsRef = useRef(events);
  eventsRef.current = events;

  useEffect(() => {
    if (!enabled) return;

    const es = new EventSource(url);
    eventSourceRef.current = es;

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    const handlers: Array<{ event: string; handler: (e: Event) => void }> = [];
    for (const [eventName, callback] of Object.entries(eventsRef.current)) {
      const handler = (e: Event) => callback((e as MessageEvent).data);
      es.addEventListener(eventName, handler);
      handlers.push({ event: eventName, handler });
    }

    return () => {
      handlers.forEach(({ event, handler }) => es.removeEventListener(event, handler));
      es.close();
      eventSourceRef.current = null;
    };
  }, [url, enabled]);

  return { connected };
}
