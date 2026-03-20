"use client";

import { useState, useEffect } from "react";
import type { Division } from "@/types/paloma-os";

export function useAgents() {
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/agents")
      .then((res) => {
        if (!res.ok) throw new Error("Backend no disponible");
        return res.json();
      })
      .then((data) => {
        setDivisions(data);
        setError(null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setIsLoading(false));
  }, []);

  const totalAgents = divisions.reduce((sum, d) => sum + d.agents.length, 0);

  return { divisions, isLoading, error, totalAgents };
}
