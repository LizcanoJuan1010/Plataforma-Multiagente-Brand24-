"use client";

import React, { useEffect, useState } from "react";
import {
  Clock,
  UserPlus,
  Edit2,
  Shield,
  HeartPulse,
  FileText,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import type { TimelineEntry } from "@/lib/salud/types";
import { fetchTimeline } from "@/lib/salud/api";
import { formatDateRelative, formatDate } from "@/lib/salud/utils";

interface PatientTimelineProps {
  pacienteId: string;
}

const ICON_MAP: Record<string, React.ElementType> = {
  creacion: UserPlus,
  edicion: Edit2,
  aseguramiento: Shield,
  clinico: HeartPulse,
  documento: FileText,
  alerta: AlertTriangle,
};

export default function PatientTimeline({ pacienteId }: PatientTimelineProps) {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchTimeline(pacienteId)
      .then((data) => {
        if (!cancelled) setEntries(data);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Error al cargar timeline");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pacienteId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 size={24} className="animate-spin text-blue-400" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-rose-400">{error}</p>
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="text-center py-12">
        <Clock className="w-10 h-10 text-slate-600 mx-auto mb-3" />
        <p className="text-sm text-slate-500">
          No hay eventos en la linea de tiempo
        </p>
      </div>
    );
  }

  return (
    <div className="relative">
      {/* Vertical line */}
      <div className="absolute left-5 top-0 bottom-0 w-px bg-slate-800" />

      <div className="space-y-6">
        {entries.map((entry) => {
          const Icon = ICON_MAP[entry.tipo] ?? Clock;
          return (
            <div key={entry.id} className="relative flex gap-4 pl-2">
              {/* Icon circle */}
              <div className="relative z-10 flex items-center justify-center w-8 h-8 rounded-full bg-slate-900 border border-slate-700 shrink-0">
                <Icon size={14} className="text-blue-400" />
              </div>

              {/* Content */}
              <div className="flex-1 pb-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-200">
                      {entry.titulo}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {entry.descripcion}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] text-slate-500">
                      {formatDateRelative(entry.created_at)}
                    </p>
                    <p className="text-[10px] text-slate-600">
                      {formatDate(entry.created_at)}
                    </p>
                  </div>
                </div>

                {entry.actor && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    Por: {entry.actor}
                  </p>
                )}

                {/* Metadata (old/new values) */}
                {entry.metadata &&
                  Object.keys(entry.metadata).length > 0 && (
                    <div className="mt-2 p-2 rounded-md bg-slate-950/60 border border-slate-800 text-[10px]">
                      {Object.entries(entry.metadata).map(([key, val]) => (
                        <div key={key} className="flex gap-2">
                          <span className="text-slate-500">{key}:</span>
                          <span className="text-slate-300">{String(val)}</span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
