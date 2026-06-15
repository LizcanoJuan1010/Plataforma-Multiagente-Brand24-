"use client";

import { useCallback, useState } from "react";
import { useSSE } from "./useSSE";
import type { CameraEvent } from "@/types/camera";

const PALOMA_OS_URL = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

/**
 * Stream SSE de eventos/detecciones del Video Wall.
 * Si `cameraId` se pasa, filtra a esa cámara. `enabled=false` no conecta
 * (útil mientras no haya GPU para no abrir un EventSource ocioso si se desea).
 */
export function useCameraStream(cameraId?: string, enabled = true) {
  const [events, setEvents] = useState<CameraEvent[]>([]);

  const handle = useCallback((data: string) => {
    try {
      const ev = JSON.parse(data) as CameraEvent;
      setEvents((prev) => [ev, ...prev].slice(0, 200));
    } catch {
      // ignorar payloads malformados
    }
  }, []);

  const url = cameraId
    ? `${PALOMA_OS_URL}/api/camera/events/stream?camera_id=${encodeURIComponent(cameraId)}`
    : `${PALOMA_OS_URL}/api/camera/events/stream`;

  const { connected } = useSSE({ url, events: { camera_event: handle }, enabled });

  return { events, connected };
}
