"use client";

import { useState, useEffect } from "react";
import type { Division } from "@/types/paloma-os";
import { apiUrl } from "@/lib/apiBase";

const MAX_RETRIES = 5;
const RETRY_DELAY_MS = 8000;

export function useAgents() {
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isWakingUp, setIsWakingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        if (cancelled) return;
        if (attempt > 0) {
          setIsWakingUp(true);
          await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        }
        if (cancelled) return;
        try {
          const res = await fetch(apiUrl("/api/agents"), { signal: AbortSignal.timeout(25000) });
          if (!res.ok) throw new Error("Backend no disponible");
          const data = await res.json();
          if (!cancelled) {
            setDivisions(data);
            setError(null);
            setIsLoading(false);
            setIsWakingUp(false);
          }
          return;
        } catch {
          // continue retrying
        }
      }
      if (!cancelled) {
        setError("Backend no disponible");
        setIsLoading(false);
        setIsWakingUp(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, []);

  const totalAgents = divisions.reduce((sum, d) => sum + d.agents.length, 0);

  return { divisions, isLoading, isWakingUp, error, totalAgents };
}
