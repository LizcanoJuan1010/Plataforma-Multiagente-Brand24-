"use client";

import React from "react";
import { FileCheck } from "lucide-react";
import type { PatientFormData, ConsentimientoCreate } from "@/lib/salud/types";
import { TIPOS_CONSENTIMIENTO_OPTIONS, MEDIOS_ACEPTACION_OPTIONS } from "@/lib/salud/constants";
import FormSection from "@/components/salud/shared/FormSection";

interface StepConsentimientosProps {
  data: PatientFormData;
  onChange: (updates: Partial<PatientFormData>) => void;
  errors: Record<string, string>;
}

export default function StepConsentimientos({ data, onChange, errors }: StepConsentimientosProps) {
  // Ensure all consent types are represented
  const getConsent = (tipo: string): ConsentimientoCreate | undefined =>
    data.consentimientos.find((c) => c.tipo === tipo);

  const toggleConsent = (tipo: string, aceptado: boolean) => {
    const existing = data.consentimientos.filter((c) => c.tipo !== tipo);
    if (aceptado) {
      existing.push({
        tipo: tipo as ConsentimientoCreate["tipo"],
        aceptado: true,
        fecha_aceptacion: new Date().toISOString().split("T")[0],
        medio_aceptacion: "digital",
      });
    }
    onChange({ consentimientos: existing });
  };

  const updateConsentMedio = (tipo: string, medio: string) => {
    const updated = data.consentimientos.map((c) =>
      c.tipo === tipo ? { ...c, medio_aceptacion: medio as ConsentimientoCreate["medio_aceptacion"] } : c
    );
    onChange({ consentimientos: updated });
  };

  return (
    <FormSection
      title="Consentimientos"
      description="Autorizaciones requeridas para el tratamiento de datos y servicios"
      icon={FileCheck}
      collapsible={false}
    >
      <div className="space-y-4 mt-4">
        {TIPOS_CONSENTIMIENTO_OPTIONS.map((tc) => {
          const consent = getConsent(tc.codigo);
          const isAccepted = consent?.aceptado ?? false;

          return (
            <div
              key={tc.codigo}
              className={`p-4 rounded-lg border transition-colors ${
                isAccepted
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : "border-slate-800 bg-slate-950/40"
              }`}
            >
              <div className="flex items-start justify-between">
                <label className="flex items-start gap-3 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    className="w-4 h-4 mt-0.5 rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0"
                    checked={isAccepted}
                    onChange={(e) => toggleConsent(tc.codigo, e.target.checked)}
                  />
                  <div>
                    <span className="text-sm font-semibold text-slate-200 block">
                      {tc.nombre}
                    </span>
                    <span className="text-xs text-slate-500 block mt-0.5">
                      {tc.codigo === "tratamiento_datos" &&
                        "Autorizo el tratamiento de mis datos personales conforme a la Ley 1581 de 2012."}
                      {tc.codigo === "historia_clinica" &&
                        "Autorizo el acceso y manejo de mi historia clinica por el equipo de salud."}
                      {tc.codigo === "telemedicina" &&
                        "Acepto recibir servicios de salud a traves de medios telematicos."}
                      {tc.codigo === "investigacion" &&
                        "Consiento participar en programas de investigacion clinica."}
                      {tc.codigo === "notificaciones" &&
                        "Acepto recibir notificaciones sobre citas, resultados y novedades."}
                    </span>
                  </div>
                </label>

                {isAccepted && (
                  <select
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-300 focus:outline-none focus:border-blue-500 appearance-none ml-3 shrink-0"
                    value={consent?.medio_aceptacion ?? "digital"}
                    onChange={(e) => updateConsentMedio(tc.codigo, e.target.value)}
                  >
                    {MEDIOS_ACEPTACION_OPTIONS.map((m) => (
                      <option key={m.codigo} value={m.codigo}>
                        {m.nombre}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {isAccepted && consent?.fecha_aceptacion && (
                <p className="text-[10px] text-slate-500 mt-2 ml-7">
                  Aceptado el {consent.fecha_aceptacion} via {consent.medio_aceptacion}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </FormSection>
  );
}
