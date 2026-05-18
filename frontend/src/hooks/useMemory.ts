"use client";

import { useState, useEffect, useCallback } from "react";
import type { AgentMemory } from "@/types/paloma-os";
import { apiUrl } from "@/lib/apiBase";

/**
 * Hook de memoria del agente — particionado por USUARIO + agente.
 *
 * AISLAMIENTO POR USUARIO (fix 2026-05): antes el endpoint /api/memory/{agent_id}
 * devolvía las memorias del agente para TODOS los usuarios. Ahora siempre se
 * manda user_id como query para que el backend devuelva SOLO las memorias
 * del usuario autenticado.
 *
 * Si userId no se pasa, el hook NO hace fetch (porque el endpoint sin
 * user_id cae a LEGACY_USER_ID — memorias huérfanas, no útil para usuarios
 * reales).
 */
export function useMemory(agentId: string | null, userId?: string) {
  const [memories, setMemories] = useState<AgentMemory[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const refreshMemories = useCallback(async () => {
    if (!agentId) return;
    if (!userId) {
      // Sin user_id no podemos garantizar el aislamiento — preferimos no
      // mostrar nada antes que mostrar memorias huérfanas o de otros users.
      setMemories([]);
      return;
    }
    setIsLoading(true);
    try {
      const qs = new URLSearchParams({ user_id: userId });
      const res = await fetch(apiUrl(`/api/memory/${agentId}?${qs}`));
      if (res.ok) {
        setMemories(await res.json());
      }
    } catch {
      setMemories([]);
    } finally {
      setIsLoading(false);
    }
  }, [agentId, userId]);

  useEffect(() => {
    refreshMemories();
  }, [refreshMemories]);

  const saveMemory = useCallback(
    async (content: string, category: string) => {
      if (!agentId || !content.trim() || !userId) return;
      await fetch(apiUrl("/api/memory"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agent_id: agentId,
          content: content.trim(),
          category,
          user_id: userId,
        }),
      });
      await refreshMemories();
    },
    [agentId, userId, refreshMemories]
  );

  const clearMemories = useCallback(async () => {
    if (!agentId || !userId) return;
    const qs = new URLSearchParams({ user_id: userId });
    await fetch(apiUrl(`/api/memory/${agentId}?${qs}`), { method: "DELETE" });
    setMemories([]);
  }, [agentId, userId]);

  return { memories, isLoading, saveMemory, clearMemories, refreshMemories };
}
