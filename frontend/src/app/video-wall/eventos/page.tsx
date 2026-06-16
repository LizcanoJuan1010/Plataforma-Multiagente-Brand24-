"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, AlertTriangle, Radar, RefreshCw } from "lucide-react";
import { fetchCameras, fetchEvents } from "@/lib/cameraApi";
import { useCameraStream } from "@/hooks/useCameraStream";
import { EventFeed } from "@/components/video-wall/EventFeed";
import type { Camera, CameraEvent } from "@/types/camera";

export default function EventosPage() {
  const [historical, setHistorical] = useState<CameraEvent[]>([]);
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { events: live, connected } = useCameraStream();

  const load = useCallback(async () => {
    setError(null);
    try {
      const [evs, cams] = await Promise.all([fetchEvents(undefined, 150), fetchCameras()]);
      setHistorical(evs);
      setCameras(cams);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cameraNames = useMemo(
    () => Object.fromEntries(cameras.map((c) => [c.id, c.name])),
    [cameras],
  );

  // Mezcla en vivo + histórico, dedup por id/ts, ordenado por ts desc.
  const merged = useMemo(() => {
    const seen = new Set<string>();
    const all = [...live, ...historical];
    const out: CameraEvent[] = [];
    for (const ev of all) {
      const key = ev.id || `${ev.camera_id}-${ev.ts}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(ev);
    }
    return out.sort((a, b) => (a.ts < b.ts ? 1 : -1));
  }, [live, historical]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-campaign-primary dark:text-white flex items-center gap-2">
            <Radar className="text-blue-500" /> Eventos
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Detecciones y alertas de las cámaras.</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border ${connected ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-slate-500/10 text-slate-400 border-slate-500/20"}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-emerald-400 animate-pulse" : "bg-slate-400"}`} /> {connected ? "En vivo" : "Reconectando…"}
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-500">
          <Loader2 className="animate-spin mr-2" /> Cargando…
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center gap-3 py-14 px-4 text-center rounded-2xl border border-rose-500/30 bg-rose-500/[0.06]">
          <AlertTriangle size={36} className="text-rose-400" strokeWidth={1.4} />
          <p className="text-rose-300 font-semibold">No se pudieron cargar los eventos</p>
          <p className="text-sm text-slate-400 max-w-md">{error}</p>
          <button
            onClick={load}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 text-slate-200 text-sm font-semibold hover:bg-white/5"
          >
            <RefreshCw size={16} /> Reintentar
          </button>
        </div>
      ) : (
        <EventFeed
          events={merged}
          cameraNames={cameraNames}
          emptyHint="Sin eventos todavía. Aparecerán aquí cuando el análisis de visión esté activo."
        />
      )}
    </div>
  );
}
