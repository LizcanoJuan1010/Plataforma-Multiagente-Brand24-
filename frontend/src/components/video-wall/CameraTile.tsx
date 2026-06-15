"use client";

import { Camera as CameraIcon, Wifi, WifiOff, Loader2, AlertTriangle, Trash2, MapPin } from "lucide-react";
import type { Camera, CameraEvent, CameraStatus } from "@/types/camera";

const STATUS_META: Record<CameraStatus, { label: string; cls: string; Icon: typeof Wifi }> = {
  online: { label: "En línea", cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", Icon: Wifi },
  offline: { label: "Sin señal", cls: "bg-slate-500/15 text-slate-400 border-slate-500/30", Icon: WifiOff },
  pending: { label: "Pendiente", cls: "bg-amber-500/15 text-amber-400 border-amber-500/30", Icon: Loader2 },
  error: { label: "Error", cls: "bg-rose-500/15 text-rose-400 border-rose-500/30", Icon: AlertTriangle },
};

interface Props {
  camera: Camera;
  events?: CameraEvent[];
  mediaReady?: boolean;
  onDelete?: (id: string) => void;
}

export function CameraTile({ camera, events = [], mediaReady = false, onDelete }: Props) {
  const meta = STATUS_META[camera.status] ?? STATUS_META.pending;
  const StatusIcon = meta.Icon;
  const lastEvent = events[0];

  return (
    <div className="group relative rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden shadow-sm">
      {/* Área de video (placeholder hasta que la GPU/media estén listos) */}
      <div className="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden">
        {mediaReady ? (
          // El reproductor HLS + overlay <canvas> se conecta cuando exista el media server.
          <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-xs">
            Conectando stream…
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-slate-600">
            <CameraIcon size={34} strokeWidth={1.4} />
            <span className="text-[11px] uppercase tracking-wider">Stream al activar la GPU</span>
          </div>
        )}

        {/* Chip de estado (esquina superior izquierda) */}
        <div className={`absolute top-2 left-2 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full border ${meta.cls}`}>
          <StatusIcon size={11} className={camera.status === "pending" ? "animate-spin" : ""} />
          {meta.label}
        </div>

        {/* Pulso "en vivo" si hay eventos recientes */}
        {lastEvent && (
          <div className="absolute top-2 right-2 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-full bg-[#F2C94C]/15 text-[#F2C94C] border border-[#F2C94C]/30">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F2C94C] animate-pulse" />
            {events.length} evento{events.length === 1 ? "" : "s"}
          </div>
        )}

        {/* Eliminar (hover) */}
        {onDelete && (
          <button
            onClick={() => onDelete(camera.id)}
            title="Eliminar cámara"
            className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg bg-black/50 hover:bg-rose-600/80 text-white"
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>

      {/* Pie con nombre / ubicación / último evento */}
      <div className="p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-100 truncate">{camera.name}</p>
          <span className="text-[10px] text-slate-500 uppercase">{camera.provider}</span>
        </div>
        {camera.location ? (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-400 truncate">
            <MapPin size={11} /> {camera.location}
          </p>
        ) : (
          <p className="mt-0.5 text-xs text-slate-500 truncate">{camera.host}</p>
        )}
        {lastEvent && (
          <p className="mt-1.5 text-[11px] text-amber-400/90 truncate">
            {lastEvent.label || lastEvent.type || "Evento"} · {new Date(lastEvent.ts).toLocaleTimeString()}
          </p>
        )}
      </div>
    </div>
  );
}
