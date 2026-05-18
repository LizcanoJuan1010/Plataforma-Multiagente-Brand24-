"use client";

import React, { useMemo, useState } from "react";
import { Shield } from "lucide-react";
import type { PatientFormData } from "@/lib/salud/types";
import {
  EPS_LIST,
  REGIMENES_OPTIONS,
  ESTADOS_AFILIACION_OPTIONS,
} from "@/lib/salud/constants";
import FormSection from "@/components/salud/shared/FormSection";

interface StepAseguramientoProps {
  data: PatientFormData;
  onChange: (updates: Partial<PatientFormData>) => void;
  errors: Record<string, string>;
}

export default function StepAseguramiento({ data, onChange, errors }: StepAseguramientoProps) {
  const [epsSearch, setEpsSearch] = useState("");
  const [showEpsDropdown, setShowEpsDropdown] = useState(false);

  const filteredEps = useMemo(() => {
    if (!epsSearch) return EPS_LIST;
    const q = epsSearch.toLowerCase();
    return EPS_LIST.filter(
      (e) =>
        e.nombre.toLowerCase().includes(q) ||
        e.codigo.toLowerCase().includes(q)
    );
  }, [epsSearch]);

  const selectedEps = EPS_LIST.find((e) => e.codigo === data.eps_codigo);

  const inputCls = (field: string) =>
    `w-full bg-slate-950 border ${
      errors[field] ? "border-rose-500/50" : "border-slate-700"
    } rounded-lg px-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors`;

  const selectCls = (field: string) =>
    `w-full bg-slate-950 border ${
      errors[field] ? "border-rose-500/50" : "border-slate-700"
    } rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none`;

  return (
    <FormSection
      title="Aseguramiento en Salud"
      description="EPS, regimen y estado de afiliacion"
      icon={Shield}
      collapsible={false}
    >
      <div className="space-y-5 mt-4">
        {/* EPS searchable */}
        <div className="relative">
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            EPS
          </label>
          <input
            type="text"
            className={inputCls("eps_codigo")}
            placeholder="Buscar EPS por nombre o codigo..."
            value={showEpsDropdown ? epsSearch : selectedEps?.nombre ?? epsSearch}
            onChange={(e) => {
              setEpsSearch(e.target.value);
              setShowEpsDropdown(true);
              if (!e.target.value) onChange({ eps_codigo: "" });
            }}
            onFocus={() => setShowEpsDropdown(true)}
            onBlur={() => setTimeout(() => setShowEpsDropdown(false), 200)}
          />
          {showEpsDropdown && filteredEps.length > 0 && (
            <div className="absolute z-[60] w-full mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 shadow-2xl">
              {filteredEps.map((ep) => (
                <button
                  key={ep.codigo}
                  type="button"
                  className="w-full text-left px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors flex items-center justify-between"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange({ eps_codigo: ep.codigo });
                    setEpsSearch(ep.nombre);
                    setShowEpsDropdown(false);
                  }}
                >
                  <span>{ep.nombre}</span>
                  <span className="text-[10px] text-slate-500">{ep.regimen}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Regimen & estado */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Regimen
            </label>
            <select
              className={selectCls("regimen")}
              value={data.regimen}
              onChange={(e) => onChange({ regimen: e.target.value as PatientFormData["regimen"] })}
            >
              <option value="">Seleccionar...</option>
              {REGIMENES_OPTIONS.map((r) => (
                <option key={r.codigo} value={r.codigo}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Estado de Afiliacion
            </label>
            <select
              className={selectCls("estado_afiliacion")}
              value={data.estado_afiliacion}
              onChange={(e) =>
                onChange({
                  estado_afiliacion: e.target.value as PatientFormData["estado_afiliacion"],
                })
              }
            >
              <option value="">Seleccionar...</option>
              {ESTADOS_AFILIACION_OPTIONS.map((ea) => (
                <option key={ea.codigo} value={ea.codigo}>
                  {ea.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* IPS Primaria */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            IPS Primaria
          </label>
          <input
            type="text"
            className={inputCls("ips_primaria")}
            placeholder="Nombre de la IPS asignada"
            value={data.ips_primaria}
            onChange={(e) => onChange({ ips_primaria: e.target.value })}
          />
        </div>

        {/* Observaciones */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            Observaciones
          </label>
          <textarea
            className={inputCls("aseguramiento_observaciones") + " resize-none"}
            rows={3}
            placeholder="Notas adicionales sobre aseguramiento..."
            value={data.aseguramiento_observaciones}
            onChange={(e) =>
              onChange({ aseguramiento_observaciones: e.target.value })
            }
          />
        </div>
      </div>
    </FormSection>
  );
}
