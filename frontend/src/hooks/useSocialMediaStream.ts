"use client";

import { useState, useCallback } from "react";
import { useSSE } from "./useSSE";
import type { SocialComment } from "@/types/social-media";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

export function useSocialMediaStream(enabled = true) {
  const [comments, setComments] = useState<SocialComment[]>([]);

  const handleComment = useCallback((data: string) => {
    try {
      const comment: SocialComment = JSON.parse(data);
      setComments((prev) => {
        const updated = [comment, ...prev];
        return updated.slice(0, 1000); // Buffer amplio para volumen alto
      });
    } catch {
      // Ignorar mensajes malformados
    }
  }, []);

  const { connected } = useSSE({
    url: `${PALOMA_OS_URL}/api/social/comments/stream`,
    events: { comment: handleComment },
    enabled,
  });

  const clearComments = useCallback(() => setComments([]), []);

  return { comments, connected, clearComments };
}
