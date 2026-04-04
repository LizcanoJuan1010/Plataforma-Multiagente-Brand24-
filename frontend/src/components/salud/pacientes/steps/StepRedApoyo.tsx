"use client";

import React from "react";
import { Users } from "lucide-react";
import type { PatientFormData, ContactoCreate } from "@/lib/salud/types";
import { TIPOS_CONTACTO_OPTIONS, PARENTESCOS_OPTIONS } from "@/lib/salud/constants";
import FormSection from "@/components/salud/shared/FormSection";
import DynamicList from "@/components/salud/shared/DynamicList";

interface StepRedApoyoProps {
  data: PatientFormData;
  onChange: (updates: Partial<PatientFormData>) => void;
  errors: Record<string, string>;
}

export default function StepRedApoyo({ data, onChange, errors }: StepRedApoyoProps) {
  const inputCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors";
  const selectCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";

  const emptyContacto: ContactoCreate = {
    nombre_completo: "",
    tipo: "familiar",
    parentesco: "",
    celular: "",
    correo: "",
    es_acudiente: false,
  };

  const updateContacto = (idx: number, field: keyof ContactoCreate, value: string | boolean) => {
    const updated = [...data.contactos];
    updated[idx] = { ...updated[idx], [field]: value };
    onChange({ contactos: updated });
  };

  return (
    <FormSection
      title="Red de Apoyo"
      description="Contactos de emergencia y acudientes"
      icon={Users}
      collapsible={false}
    >
      <div className="mt-3">
        <DynamicList
          items={data.contactos}
          onAdd={() => onChange({ contactos: [...data.contactos, { ...emptyContacto }] })}
          onRemove={(i) => onChange({ contactos: data.contactos.filter((_, idx) => idx !== i) })}
          addLabel="Agregar contacto de emergencia"
          emptyMessage="Sin contactos de emergencia. Se recomienda agregar al menos uno."
          renderItem={(item, idx) => (
            <div className="space-y-3 pr-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">
                    Nombre Completo *
                  </label>
                  <input
                    className={inputCls}
                    placeholder="Nombre y apellido"
                    value={item.nombre_completo}
                    onChange={(e) => updateContacto(idx, "nombre_completo", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">
                    Tipo de Contacto *
                  </label>
                  <select
                    className={selectCls}
                    value={item.tipo}
                    onChange={(e) => updateContacto(idx, "tipo", e.target.value)}
                  >
                    {TIPOS_CONTACTO_OPTIONS.map((t) => (
                      <option key={t.codigo} value={t.codigo}>
                        {t.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">
                    Parentesco *
                  </label>
                  <select
                    className={selectCls}
                    value={item.parentesco}
                    onChange={(e) => updateContacto(idx, "parentesco", e.target.value)}
                  >
                    <option value="">Seleccionar...</option>
                    {PARENTESCOS_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Celular *</label>
                  <input
                    type="tel"
                    className={inputCls}
                    placeholder="3001234567"
                    value={item.celular}
                    onChange={(e) => updateContacto(idx, "celular", e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 mb-1">Correo</label>
                  <input
                    type="email"
                    className={inputCls}
                    placeholder="correo@email.com"
                    value={item.correo ?? ""}
                    onChange={(e) => updateContacto(idx, "correo", e.target.value)}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-slate-600 bg-slate-950 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                  checked={item.es_acudiente ?? false}
                  onChange={(e) => updateContacto(idx, "es_acudiente", e.target.checked)}
                />
                <span className="text-xs text-slate-400">Es acudiente / representante legal</span>
              </label>
            </div>
          )}
        />
      </div>
    </FormSection>
  );
}
