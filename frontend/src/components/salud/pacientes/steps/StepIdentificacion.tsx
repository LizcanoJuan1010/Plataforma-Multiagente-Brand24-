"use client";

import React, { useCallback, useState } from "react";
import { UserCheck, AlertTriangle, Search } from "lucide-react";
import type { PatientFormData, Paciente } from "@/lib/salud/types";
import { TIPOS_DOCUMENTO_OPTIONS, SEXOS_OPTIONS, GENEROS_OPTIONS } from "@/lib/salud/constants";
import { checkDuplicados } from "@/lib/salud/api";
import { getNombreCompleto } from "@/lib/salud/utils";
import FormSection from "@/components/salud/shared/FormSection";

interface StepIdentificacionProps {
  data: PatientFormData;
  onChange: (updates: Partial<PatientFormData>) => void;
  errors: Record<string, string>;
}

export default function StepIdentificacion({
  data,
  onChange,
  errors,
}: StepIdentificacionProps) {
  const [duplicados, setDuplicados] = useState<Paciente[]>([]);
  const [checkingDups, setCheckingDups] = useState(false);

  const handleCheckDuplicates = useCallback(async () => {
    if (!data.tipo_documento || !data.numero_documento) return;
    setCheckingDups(true);
    try {
      const dups = await checkDuplicados({
        tipo_documento: data.tipo_documento,
        numero_documento: data.numero_documento,
      });
      setDuplicados(dups);
    } catch {
      setDuplicados([]);
    } finally {
      setCheckingDups(false);
    }
  }, [data.tipo_documento, data.numero_documento]);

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
      title="Identificacion del Paciente"
      description="Datos basicos de identificacion"
      icon={UserCheck}
      collapsible={false}
    >
      <div className="space-y-5 mt-4">
        {/* Document row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Tipo de Documento *
            </label>
            <select
              className={selectCls("tipo_documento")}
              value={data.tipo_documento}
              onChange={(e) => onChange({ tipo_documento: e.target.value as PatientFormData["tipo_documento"] })}
            >
              <option value="">Seleccionar...</option>
              {TIPOS_DOCUMENTO_OPTIONS.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {t.codigo} - {t.nombre}
                </option>
              ))}
            </select>
            {errors.tipo_documento && (
              <p className="text-rose-400 text-[11px] mt-1">{errors.tipo_documento}</p>
            )}
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Numero de Documento *
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                className={inputCls("numero_documento")}
                placeholder="Ej: 1020304050"
                value={data.numero_documento}
                onChange={(e) => onChange({ numero_documento: e.target.value })}
                onBlur={handleCheckDuplicates}
              />
              <button
                type="button"
                onClick={handleCheckDuplicates}
                disabled={checkingDups}
                className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700 transition-colors shrink-0"
                title="Verificar duplicados"
              >
                <Search size={16} className={checkingDups ? "animate-spin" : ""} />
              </button>
            </div>
            {errors.numero_documento && (
              <p className="text-rose-400 text-[11px] mt-1">{errors.numero_documento}</p>
            )}
          </div>
        </div>

        {/* Duplicate warning */}
        {duplicados.length > 0 && (
          <div className="flex items-start gap-3 p-3 rounded-lg bg-orange-500/10 border border-orange-500/30">
            <AlertTriangle size={16} className="text-orange-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-orange-400">
                Se encontraron {duplicados.length} registro(s) similares
              </p>
              {duplicados.map((d, i) => (
                <p key={i} className="text-xs text-slate-400 mt-1">
                  {getNombreCompleto(d)} - {d.tipo_documento} {d.numero_documento}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Names row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Primer Nombre *
            </label>
            <input
              type="text"
              className={inputCls("primer_nombre")}
              placeholder="Primer nombre"
              value={data.primer_nombre}
              onChange={(e) => onChange({ primer_nombre: e.target.value })}
            />
            {errors.primer_nombre && (
              <p className="text-rose-400 text-[11px] mt-1">{errors.primer_nombre}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Segundo Nombre
            </label>
            <input
              type="text"
              className={inputCls("segundo_nombre")}
              placeholder="Segundo nombre (opcional)"
              value={data.segundo_nombre}
              onChange={(e) => onChange({ segundo_nombre: e.target.value })}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Primer Apellido *
            </label>
            <input
              type="text"
              className={inputCls("primer_apellido")}
              placeholder="Primer apellido"
              value={data.primer_apellido}
              onChange={(e) => onChange({ primer_apellido: e.target.value })}
            />
            {errors.primer_apellido && (
              <p className="text-rose-400 text-[11px] mt-1">{errors.primer_apellido}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Segundo Apellido
            </label>
            <input
              type="text"
              className={inputCls("segundo_apellido")}
              placeholder="Segundo apellido (opcional)"
              value={data.segundo_apellido}
              onChange={(e) => onChange({ segundo_apellido: e.target.value })}
            />
          </div>
        </div>

        {/* Date, sex, gender row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Fecha de Nacimiento *
            </label>
            <input
              type="date"
              className={inputCls("fecha_nacimiento")}
              value={data.fecha_nacimiento}
              onChange={(e) => onChange({ fecha_nacimiento: e.target.value })}
              max={new Date().toISOString().split("T")[0]}
            />
            {errors.fecha_nacimiento && (
              <p className="text-rose-400 text-[11px] mt-1">{errors.fecha_nacimiento}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Sexo Biologico *
            </label>
            <select
              className={selectCls("sexo_biologico")}
              value={data.sexo_biologico}
              onChange={(e) => onChange({ sexo_biologico: e.target.value as PatientFormData["sexo_biologico"] })}
            >
              <option value="">Seleccionar...</option>
              {SEXOS_OPTIONS.map((s) => (
                <option key={s.codigo} value={s.codigo}>
                  {s.nombre}
                </option>
              ))}
            </select>
            {errors.sexo_biologico && (
              <p className="text-rose-400 text-[11px] mt-1">{errors.sexo_biologico}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1.5">
              Genero
            </label>
            <select
              className={selectCls("genero")}
              value={data.genero}
              onChange={(e) => onChange({ genero: e.target.value as PatientFormData["genero"] })}
            >
              <option value="">Seleccionar (opcional)...</option>
              {GENEROS_OPTIONS.map((g) => (
                <option key={g.codigo} value={g.codigo}>
                  {g.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </FormSection>
  );
}
