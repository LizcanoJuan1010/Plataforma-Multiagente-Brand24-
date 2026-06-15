"use client";

import { Radar, AlertTriangle, AlertOctagon, Info } from "lucide-react";
import type { CameraEvent, EventSeverity } from "@/types/camera";

const SEV: Record<EventSeverity, { cls: string; Icon: typeof Info }> = {
  info: { cls: "text-sky-400 bg-sky-500/10 border-sky-500/20", Icon: Info },
  warn: { cls: "text-amber-400 bg-amber-500/10 border-amber-500/20", Icon: AlertTriangle },
  critical: { cls: "text-rose-400 bg-rose-500/10 border-rose-500/20", Icon: AlertOctagon },
};

interface Props {
  events: CameraEvent[];
  cameraNames?: Record<string, string>;
  emptyHint?: string;
}

export function EventFeed({ events, cameraNames = {}, emptyHint }: Props) {
  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-500">
        <Radar size={30} strokeWidth={1.4} />
        <p className="text-sm">{emptyHint || "Sin eventos todavía."}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {events.map((ev, i) => {
        const sev = SEV[ev.severity] ?? SEV.info;
        const SevIcon = sev.Icon;
        return (
          <div
            key={ev.id || `${ev.camera_id}-${ev.ts}-${i}`}
            className={`flex items-start gap-3 p-3 rounded-lg border ${sev.cls}`}
          >
            <SevIcon size={16} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">
                {ev.label || ev.type || "Evento"}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {cameraNames[ev.camera_id] || ev.camera_id} · {new Date(ev.ts).toLocaleString()}
              </p>
            </div>
            <span className="text-[10px] font-bold uppercase shrink-0">{ev.severity}</span>
          </div>
        );
      })}
    </div>
  );
}
