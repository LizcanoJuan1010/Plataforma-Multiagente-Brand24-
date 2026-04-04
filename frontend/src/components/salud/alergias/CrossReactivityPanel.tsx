"use client";

import React from "react";
import { ArrowRightLeft } from "lucide-react";
import type { CrossReactivity } from "@/lib/salud/allergy-types";

interface CrossReactivityPanelProps {
  reactividad: CrossReactivity[];
}

function getProbabilityColor(prob: number): { bar: string; text: string } {
  if (prob >= 80) return { bar: "bg-rose-500", text: "text-rose-400" };
  if (prob >= 50) return { bar: "bg-orange-500", text: "text-orange-400" };
  return { bar: "bg-yellow-500", text: "text-yellow-400" };
}

export default function CrossReactivityPanel({ reactividad }: CrossReactivityPanelProps) {
  if (!reactividad || reactividad.length === 0) return null;

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
      <div className="flex items-center gap-2 mb-3">
        <ArrowRightLeft size={14} className="text-orange-400" />
        <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
          Reactividad Cruzada
        </h4>
      </div>
      <div className="space-y-2.5">
        {reactividad.map((item) => {
          const colors = getProbabilityColor(item.probabilidad);
          return (
            <div key={item.sustancia_codigo} className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-200">{item.nombre}</span>
                <span className={`text-xs font-semibold ${colors.text}`}>
                  {item.probabilidad}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${colors.bar}`}
                  style={{ width: `${item.probabilidad}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
