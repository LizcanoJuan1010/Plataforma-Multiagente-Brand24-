"use client";

import React from "react";
import { Phone } from "lucide-react";
import type { PatientFormData } from "@/lib/salud/types";
import {
  DEPARTAMENTOS_COLOMBIA,
  MUNICIPIOS_POR_DEPARTAMENTO,
  ZONAS_OPTIONS,
} from "@/lib/salud/constants";
import FormSection from "@/components/salud/shared/FormSection";

interface StepContactoProps {
  data: PatientFormData;
  onChange: (updates: Partial<PatientFormData>) => void;
  errors: Record<string, string>;
}

export default function StepContacto({ data, onChange, errors }: StepContactoProps) {
  const municipios = data.departamento
    ? MUNICIPIOS_POR_DEPARTAMENTO[data.departamento] ?? []
    : [];

  const inputCls = (field: string) =>
    `w-full bg-slate-950 border ${
      errors[field] ? "border-rose-500/50" : "border-slate-700"
    } rounded-lg px-3 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors`;

  const selectCls = (field: string) =>
    `w-full bg-slate-950 border ${
      errors[field] ? "border-rose-500/50" : "border-slate-700"
    } rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none`;

  const errEl = (f: string) =>
    errors[f] ? <p className="text-rose-400 text-[11px] mt-1">{errors[f]}</p> : null;

  return (
    <FormSection
      title="Informacion de Contacto"
      description="Datos de contacto y ubicacion del paciente"
      icon={Phone}
      collapsible={false}
    >
      <div className="space-y-5 mt-4">
        {/* Phones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Celular Principal
            </label>
            <input
              type="tel"
              className={inputCls("celular_principal")}
              placeholder="Ej: 3001234567"
              value={data.celular_principal}
              onChange={(e) => onChange({ celular_principal: e.target.value })}
            />
            {errEl("celular_principal")}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Celular Secundario
            </label>
            <input
              type="tel"
              className={inputCls("celular_secundario")}
              placeholder="Opcional"
              value={data.celular_secundario}
              onChange={(e) => onChange({ celular_secundario: e.target.value })}
            />
            {errEl("celular_secundario")}
          </div>
        </div>

        {/* Email */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            Correo Electronico
          </label>
          <input
            type="email"
            className={inputCls("correo")}
            placeholder="ejemplo@correo.com"
            value={data.correo}
            onChange={(e) => onChange({ correo: e.target.value })}
          />
          {errEl("correo")}
        </div>

        {/* Address */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 mb-1.5">
            Direccion
          </label>
          <input
            type="text"
            className={inputCls("direccion")}
            placeholder="Calle / Carrera / Vereda..."
            value={data.direccion}
            onChange={(e) => onChange({ direccion: e.target.value })}
          />
        </div>

        {/* Location row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Departamento
            </label>
            <select
              className={selectCls("departamento")}
              value={data.departamento}
              onChange={(e) => {
                onChange({ departamento: e.target.value, municipio: "" });
              }}
            >
              <option value="">Seleccionar...</option>
              {DEPARTAMENTOS_COLOMBIA.map((d) => (
                <option key={d.codigo} value={d.codigo}>
                  {d.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Municipio
            </label>
            <select
              className={selectCls("municipio")}
              value={data.municipio}
              onChange={(e) => onChange({ municipio: e.target.value })}
              disabled={!data.departamento}
            >
              <option value="">
                {data.departamento ? "Seleccionar..." : "Primero seleccione departamento"}
              </option>
              {municipios.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Zona
            </label>
            <select
              className={selectCls("zona")}
              value={data.zona}
              onChange={(e) => onChange({ zona: e.target.value as PatientFormData["zona"] })}
            >
              <option value="">Seleccionar...</option>
              {ZONAS_OPTIONS.map((z) => (
                <option key={z.codigo} value={z.codigo}>
                  {z.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </FormSection>
  );
}
