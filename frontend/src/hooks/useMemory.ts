"use client";

import { useState, useEffect, useCallback } from "react";
import type { AgentMemory } from "@/types/paloma-os";
import { apiUrl } from "@/lib/apiBase";

export function useMemory(agentId: string | null) {
  const [memories, setMemories] = useState<AgentMemory[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const refreshMemories = useCallback(async () => {
    if (!agentId) return;
    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/memory/${agentId}`));
      if (res.ok) {
        setMemories(await res.json());
      }
    } catch {
      setMemories([]);
    } finally {
      setIsLoading(false);
    }
  }, [agentId]);

  useEffect(() => {
    refreshMemories();
  }, [refreshMemories]);

  const saveMemory = useCallback(
    async (content: string, category: string) => {
      if (!agentId || !content.trim()) return;
      await fetch(apiUrl("/api/memory"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId, content: content.trim(), category }),
      });
      await refreshMemories();
    },
    [agentId, refreshMemories]
  );

  const clearMemories = useCallback(async () => {
    if (!agentId) return;
    await fetch(apiUrl(`/api/memory/${agentId}`), { method: "DELETE" });
    setMemories([]);
  }, [agentId]);

  return { memories, isLoading, saveMemory, clearMemories, refreshMemories };
}
