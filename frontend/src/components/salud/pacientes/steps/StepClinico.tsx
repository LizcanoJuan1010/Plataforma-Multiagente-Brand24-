"use client";

import React, { useMemo, useState } from "react";
import { HeartPulse } from "lucide-react";
import type { PatientFormData, AlergiaCreate, CondicionCreate, MedicamentoCreate, ViaAdministracion } from "@/lib/salud/types";
import {
  GRUPOS_SANGUINEOS_OPTIONS,
  FACTORES_RH_OPTIONS,
  TIPOS_ALERGIA_OPTIONS,
  SEVERIDADES_ALERGIA_OPTIONS,
  ESTADOS_CONDICION_OPTIONS,
  VIAS_ADMINISTRACION_OPTIONS,
  ESTADOS_MEDICAMENTO_OPTIONS,
  ALERGIAS_COMUNES,
  CONDICIONES_COMUNES,
  MEDICAMENTOS_COMUNES,
} from "@/lib/salud/constants";
import { calcularIMC, getIMCClassification } from "@/lib/salud/utils";
import FormSection from "@/components/salud/shared/FormSection";
import DynamicList from "@/components/salud/shared/DynamicList";

interface StepClinicoProps {
  data: PatientFormData;
  onChange: (updates: Partial<PatientFormData>) => void;
  errors: Record<string, string>;
}

/* ---------- Autocomplete input component ---------- */
function AutocompleteInput({
  value,
  onChange,
  suggestions,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  suggestions: readonly string[];
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const filtered = useMemo(
    () =>
      value.length >= 1
        ? suggestions.filter((s) => s.toLowerCase().includes(value.toLowerCase())).slice(0, 8)
        : [],
    [value, suggestions]
  );

  return (
    <div className="relative">
      <input
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-[60] left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg shadow-2xl max-h-48 overflow-y-auto">
          {filtered.map((s) => (
            <button
              key={s}
              type="button"
              className="w-full text-left px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(s);
                setOpen(false);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Condition selector with suggestions ---------- */
function CondicionSelector({
  value,
  onSelect,
  className,
}: {
  value: string;
  onSelect: (nombre: string, cie10: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(value);
  const filtered = useMemo(
    () =>
      search.length >= 1
        ? CONDICIONES_COMUNES.filter((c) =>
            c.nombre.toLowerCase().includes(search.toLowerCase()) ||
            c.cie10.toLowerCase().includes(search.toLowerCase())
          ).slice(0, 10)
        : CONDICIONES_COMUNES.slice(0, 10),
    [search]
  );

  return (
    <div className="relative">
      <input
        className={className}
        placeholder="Buscar condicion..."
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          onSelect(e.target.value, "");
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-[60] left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg shadow-2xl max-h-56 overflow-y-auto">
          {filtered.map((c) => (
            <button
              key={c.cie10}
              type="button"
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-slate-800 transition-colors flex justify-between items-center"
              onMouseDown={(e) => {
                e.preventDefault();
                setSearch(c.nombre);
                onSelect(c.nombre, c.cie10);
                setOpen(false);
              }}
            >
              <span className="text-slate-300">{c.nombre}</span>
              <span className="text-slate-500 text-xs">{c.cie10}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Medication selector with suggestions ---------- */
function MedicamentoSelector({
  value,
  onSelect,
  className,
}: {
  value: string;
  onSelect: (med: { nombre: string; dosis: string; via: string; frecuencia: string }) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(value);
  const filtered = useMemo(
    () =>
      search.length >= 1
        ? MEDICAMENTOS_COMUNES.filter((m) =>
            m.nombre.toLowerCase().includes(search.toLowerCase())
          ).slice(0, 10)
        : MEDICAMENTOS_COMUNES.slice(0, 10),
    [search]
  );

  return (
    <div className="relative">
      <input
        className={className}
        placeholder="Buscar medicamento..."
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          onSelect({ nombre: e.target.value, dosis: "", via: "oral", frecuencia: "" });
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-[60] left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg shadow-2xl max-h-56 overflow-y-auto">
          {filtered.map((m) => (
            <button
              key={m.nombre}
              type="button"
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-slate-800 transition-colors"
              onMouseDown={(e) => {
                e.preventDefault();
                setSearch(m.nombre);
                onSelect({ nombre: m.nombre, dosis: m.dosis, via: m.via, frecuencia: m.frecuencia });
                setOpen(false);
              }}
            >
              <span className="text-slate-300">{m.nombre}</span>
              <span className="text-slate-500 text-xs ml-2">{m.dosis} - {m.frecuencia}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Main step component ---------- */
export default function StepClinico({ data, onChange, errors }: StepClinicoProps) {
  const peso = parseFloat(data.peso_kg) || 0;
  const estatura = parseFloat(data.estatura_cm) || 0;
  const imc = useMemo(() => calcularIMC(peso, estatura), [peso, estatura]);
  const imcClass = useMemo(() => getIMCClassification(imc), [imc]);

  const inputCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors";
  const selectCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";

  // -- Allergy helpers --
  const emptyAlergia: AlergiaCreate = {
    tipo: "medicamento",
    sustancia: "",
    reaccion: "",
    severidad: "leve",
  };

  const updateAlergia = (idx: number, field: keyof AlergiaCreate, value: string | boolean) => {
    const updated = [...data.alergias];
    updated[idx] = { ...updated[idx], [field]: value };
    onChange({ alergias: updated });
  };

  // -- Condition helpers --
  const emptyCondicion: CondicionCreate = {
    nombre: "",
    estado: "activa",
  };

  const updateCondicion = (idx: number, field: keyof CondicionCreate, value: string) => {
    const updated = [...data.condiciones];
    updated[idx] = { ...updated[idx], [field]: value };
    onChange({ condiciones: updated });
  };

  // -- Medication helpers --
  const emptyMedicamento: MedicamentoCreate = {
    nombre: "",
    dosis: "",
    via_administracion: "oral",
    frecuencia: "",
    fecha_inicio: new Date().toISOString().split("T")[0],
  };

  const updateMedicamento = (idx: number, field: keyof MedicamentoCreate, value: string) => {
    const updated = [...data.medicamentos];
    updated[idx] = { ...updated[idx], [field]: value };
    onChange({ medicamentos: updated });
  };

  return (
    <div className="space-y-6">
      <FormSection
        title="Datos Clinicos Basicos"
        description="Grupo sanguineo, medidas antropometricas"
        icon={HeartPulse}
        collapsible={false}
      >
        <div className="space-y-5 mt-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Grupo Sanguineo
              </label>
              <select
                className={selectCls}
                value={data.grupo_sanguineo}
                onChange={(e) => onChange({ grupo_sanguineo: e.target.value as PatientFormData["grupo_sanguineo"] })}
              >
                <option value="">--</option>
                {GRUPOS_SANGUINEOS_OPTIONS.map((g) => (
                  <option key={g.codigo} value={g.codigo}>{g.nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">RH</label>
              <select
                className={selectCls}
                value={data.rh}
                onChange={(e) => onChange({ rh: e.target.value as PatientFormData["rh"] })}
              >
                <option value="">--</option>
                {FACTORES_RH_OPTIONS.map((f) => (
                  <option key={f.codigo} value={f.codigo}>{f.nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">Peso (kg)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                className={inputCls}
                placeholder="Ej: 72.5"
                value={data.peso_kg}
                onChange={(e) => onChange({ peso_kg: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Estatura (cm)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                className={inputCls}
                placeholder="Ej: 170"
                value={data.estatura_cm}
                onChange={(e) => onChange({ estatura_cm: e.target.value })}
              />
            </div>
          </div>

          {/* IMC display */}
          {imc > 0 && (
            <div className="flex items-center gap-4 p-3 rounded-lg bg-slate-950/60 border border-slate-800">
              <span className="text-xs text-slate-400">IMC calculado:</span>
              <span className="text-lg font-bold text-slate-100">{imc}</span>
              <span className={`text-xs font-semibold ${imcClass.color}`}>
                {imcClass.label}
              </span>
            </div>
          )}
        </div>
      </FormSection>

      {/* Allergies */}
      <FormSection title="Alergias" description="Alergias conocidas del paciente. Escriba para ver sugerencias.">
        <div className="mt-3">
          <DynamicList
            items={data.alergias}
            onAdd={() => onChange({ alergias: [...data.alergias, { ...emptyAlergia }] })}
            onRemove={(i) => onChange({ alergias: data.alergias.filter((_, idx) => idx !== i) })}
            addLabel="Agregar alergia"
            emptyMessage="Sin alergias registradas"
            renderItem={(item, idx) => (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pr-8">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Tipo</label>
                  <select
                    className={selectCls}
                    value={item.tipo}
                    onChange={(e) => updateAlergia(idx, "tipo", e.target.value)}
                  >
                    {TIPOS_ALERGIA_OPTIONS.map((t) => (
                      <option key={t.codigo} value={t.codigo}>{t.nombre}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Sustancia *</label>
                  <AutocompleteInput
                    className={inputCls}
                    placeholder="Buscar sustancia..."
                    value={item.sustancia}
                    suggestions={ALERGIAS_COMUNES}
                    onChange={(v) => updateAlergia(idx, "sustancia", v)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Reaccion *</label>
                  <input
                    className={inputCls}
                    placeholder="Ej: Urticaria, rash"
                    value={item.reaccion}
                    onChange={(e) => updateAlergia(idx, "reaccion", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Severidad</label>
                  <select
                    className={selectCls}
                    value={item.severidad}
                    onChange={(e) => updateAlergia(idx, "severidad", e.target.value)}
                  >
                    {SEVERIDADES_ALERGIA_OPTIONS.map((s) => (
                      <option key={s.codigo} value={s.codigo}>{s.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          />
        </div>
      </FormSection>

      {/* Conditions */}
      <FormSection title="Condiciones / Diagnosticos" description="Condiciones clinicas activas o previas. Escriba para ver sugerencias con codigo CIE-10.">
        <div className="mt-3">
          <DynamicList
            items={data.condiciones}
            onAdd={() => onChange({ condiciones: [...data.condiciones, { ...emptyCondicion }] })}
            onRemove={(i) => onChange({ condiciones: data.condiciones.filter((_, idx) => idx !== i) })}
            addLabel="Agregar condicion"
            emptyMessage="Sin condiciones registradas"
            renderItem={(item, idx) => (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pr-8">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Nombre *</label>
                  <CondicionSelector
                    className={inputCls}
                    value={item.nombre}
                    onSelect={(nombre, cie10) => {
                      const updated = [...data.condiciones];
                      updated[idx] = { ...updated[idx], nombre, ...(cie10 ? { codigo_cie10: cie10 } : {}) };
                      onChange({ condiciones: updated });
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">CIE-10</label>
                  <input
                    className={inputCls}
                    placeholder="Ej: I10"
                    value={item.codigo_cie10 ?? ""}
                    onChange={(e) => updateCondicion(idx, "codigo_cie10", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Estado</label>
                  <select
                    className={selectCls}
                    value={item.estado}
                    onChange={(e) => updateCondicion(idx, "estado", e.target.value)}
                  >
                    {ESTADOS_CONDICION_OPTIONS.map((ec) => (
                      <option key={ec.codigo} value={ec.codigo}>{ec.nombre}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          />
        </div>
      </FormSection>

      {/* Medications */}
      <FormSection title="Medicamentos Actuales" description="Medicamentos que toma actualmente. Escriba para ver sugerencias con dosis predeterminadas.">
        <div className="mt-3">
          <DynamicList
            items={data.medicamentos}
            onAdd={() => onChange({ medicamentos: [...data.medicamentos, { ...emptyMedicamento }] })}
            onRemove={(i) => onChange({ medicamentos: data.medicamentos.filter((_, idx) => idx !== i) })}
            addLabel="Agregar medicamento"
            emptyMessage="Sin medicamentos registrados"
            renderItem={(item, idx) => (
              <div className="space-y-3 pr-8">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Nombre *</label>
                    <MedicamentoSelector
                      className={inputCls}
                      value={item.nombre}
                      onSelect={(med) => {
                        const updated = [...data.medicamentos];
                        updated[idx] = {
                          ...updated[idx],
                          nombre: med.nombre,
                          ...(med.dosis ? { dosis: med.dosis } : {}),
                          ...(med.via ? { via_administracion: med.via as ViaAdministracion } : {}),
                          ...(med.frecuencia ? { frecuencia: med.frecuencia } : {}),
                        };
                        onChange({ medicamentos: updated });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Dosis *</label>
                    <input
                      className={inputCls}
                      placeholder="Ej: 50mg"
                      value={item.dosis}
                      onChange={(e) => updateMedicamento(idx, "dosis", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Via</label>
                    <select
                      className={selectCls}
                      value={item.via_administracion}
                      onChange={(e) => updateMedicamento(idx, "via_administracion", e.target.value)}
                    >
                      {VIAS_ADMINISTRACION_OPTIONS.map((v) => (
                        <option key={v.codigo} value={v.codigo}>{v.nombre}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Frecuencia *</label>
                    <input
                      className={inputCls}
                      placeholder="Ej: Cada 12h"
                      value={item.frecuencia}
                      onChange={(e) => updateMedicamento(idx, "frecuencia", e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Fecha Inicio *</label>
                    <input
                      type="date"
                      className={inputCls}
                      value={item.fecha_inicio}
                      onChange={(e) => updateMedicamento(idx, "fecha_inicio", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Fecha Fin</label>
                    <input
                      type="date"
                      className={inputCls}
                      value={item.fecha_fin ?? ""}
                      onChange={(e) => updateMedicamento(idx, "fecha_fin", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-1">Estado</label>
                    <select
                      className={selectCls}
                      value={item.estado ?? "activo"}
                      onChange={(e) => updateMedicamento(idx, "estado", e.target.value)}
                    >
                      {ESTADOS_MEDICAMENTO_OPTIONS.map((em) => (
                        <option key={em.codigo} value={em.codigo}>{em.nombre}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          />
        </div>
      </FormSection>
    </div>
  );
}
