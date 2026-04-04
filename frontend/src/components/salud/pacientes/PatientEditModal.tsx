"use client";

import React, { useState, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Save,
  Loader2,
  User,
  Phone,
  Shield,
  HeartPulse,
  Check,
  AlertCircle,
} from "lucide-react";
import type { Paciente, PacienteUpdate } from "@/lib/salud/types";
import { updatePaciente } from "@/lib/salud/api";
import {
  TIPOS_DOCUMENTO_OPTIONS,
  SEXOS_OPTIONS,
  GENEROS_OPTIONS,
  ZONAS_OPTIONS,
  DEPARTAMENTOS_COLOMBIA,
  MUNICIPIOS_POR_DEPARTAMENTO,
  GRUPOS_SANGUINEOS_OPTIONS,
  FACTORES_RH_OPTIONS,
  EPS_LIST,
  REGIMENES_OPTIONS,
} from "@/lib/salud/constants";
import PhotoCapture from "./PhotoCapture";
import { getIniciales } from "@/lib/salud/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PatientEditModalProps {
  paciente: Paciente;
  onClose: () => void;
  onSaved: (updated: Paciente) => void;
}

type EditTabKey = "identificacion" | "contacto" | "aseguramiento" | "clinico";

interface EditFormData {
  // Identificacion
  tipo_documento: string;
  numero_documento: string;
  primer_nombre: string;
  segundo_nombre: string;
  primer_apellido: string;
  segundo_apellido: string;
  fecha_nacimiento: string;
  sexo_biologico: string;
  genero: string;
  // Contacto
  celular_principal: string;
  celular_secundario: string;
  correo: string;
  direccion: string;
  departamento: string;
  municipio: string;
  zona: string;
  // Clinico
  grupo_sanguineo: string;
  rh: string;
  peso_kg: string;
  estatura_cm: string;
  // Photo
  foto_url: string;
}

const TABS: { key: EditTabKey; label: string; icon: React.ElementType }[] = [
  { key: "identificacion", label: "Identificacion", icon: User },
  { key: "contacto", label: "Contacto", icon: Phone },
  { key: "aseguramiento", label: "Aseguramiento", icon: Shield },
  { key: "clinico", label: "Clinico", icon: HeartPulse },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildInitialData(p: Paciente): EditFormData {
  return {
    tipo_documento: p.tipo_documento ?? "",
    numero_documento: p.numero_documento ?? "",
    primer_nombre: p.primer_nombre ?? "",
    segundo_nombre: p.segundo_nombre ?? "",
    primer_apellido: p.primer_apellido ?? "",
    segundo_apellido: p.segundo_apellido ?? "",
    fecha_nacimiento: p.fecha_nacimiento ?? "",
    sexo_biologico: p.sexo_biologico ?? "",
    genero: p.genero ?? "",
    celular_principal: p.celular_principal ?? "",
    celular_secundario: p.celular_secundario ?? "",
    correo: p.correo ?? "",
    direccion: p.direccion ?? "",
    departamento: p.departamento ?? "",
    municipio: p.municipio ?? "",
    zona: p.zona ?? "",
    grupo_sanguineo: p.grupo_sanguineo ?? "",
    rh: p.rh ?? "",
    peso_kg: p.peso_kg != null ? String(p.peso_kg) : "",
    estatura_cm: p.estatura_cm != null ? String(p.estatura_cm) : "",
    foto_url: "",
  };
}

function getChangedFields(
  original: EditFormData,
  current: EditFormData
): PacienteUpdate {
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(original) as (keyof EditFormData)[]) {
    if (key === "foto_url") continue; // handled separately
    if (original[key] !== current[key]) {
      const val = current[key];
      if (key === "peso_kg" || key === "estatura_cm") {
        changes[key] = val ? parseFloat(val) : undefined;
      } else {
        changes[key] = val || undefined;
      }
    }
  }
  return changes as PacienteUpdate;
}

// ---------------------------------------------------------------------------
// Reusable field components
// ---------------------------------------------------------------------------

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <label className="block text-xs font-medium text-slate-400 mb-1.5">
      {label}
      {required && <span className="text-rose-400 ml-0.5">*</span>}
    </label>
  );
}

function TextInput({
  label,
  value,
  onChange,
  required,
  type = "text",
  placeholder,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  type?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <FieldLabel label={label} required={required} />
      <input
        type={type}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      />
    </div>
  );
}

function SelectInput({
  label,
  value,
  onChange,
  options,
  required,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly { codigo: string; nombre: string }[];
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <div>
      <FieldLabel label={label} required={required} />
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        <option value="">Seleccionar...</option>
        {options.map((o) => (
          <option key={o.codigo} value={o.codigo}>
            {o.nombre}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function PatientEditModal({
  paciente,
  onClose,
  onSaved,
}: PatientEditModalProps) {
  const [activeTab, setActiveTab] = useState<EditTabKey>("identificacion");
  const [form, setForm] = useState<EditFormData>(() => buildInitialData(paciente));
  const [original] = useState<EditFormData>(() => buildInitialData(paciente));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string>("");

  const iniciales = getIniciales(paciente);

  const municipios = useMemo(
    () =>
      form.departamento
        ? MUNICIPIOS_POR_DEPARTAMENTO[form.departamento] ?? []
        : [],
    [form.departamento]
  );

  const update = useCallback(
    (field: keyof EditFormData, value: string) => {
      setForm((prev) => {
        const next = { ...prev, [field]: value };
        // reset municipio when department changes
        if (field === "departamento" && prev.departamento !== value) {
          next.municipio = "";
        }
        return next;
      });
      setError("");
      setSuccess(false);
    },
    []
  );

  const hasChanges = useMemo(() => {
    if (capturedPhoto) return true;
    return Object.keys(original).some(
      (k) => original[k as keyof EditFormData] !== form[k as keyof EditFormData]
    );
  }, [original, form, capturedPhoto]);

  const handleSave = useCallback(async () => {
    // basic validation
    if (!form.primer_nombre.trim()) {
      setError("El primer nombre es obligatorio.");
      setActiveTab("identificacion");
      return;
    }
    if (!form.primer_apellido.trim()) {
      setError("El primer apellido es obligatorio.");
      setActiveTab("identificacion");
      return;
    }
    if (!form.numero_documento.trim()) {
      setError("El numero de documento es obligatorio.");
      setActiveTab("identificacion");
      return;
    }

    const changes = getChangedFields(original, form);

    // Add photo if captured
    if (capturedPhoto) {
      (changes as Record<string, unknown>).foto_url = capturedPhoto;
    }

    if (Object.keys(changes).length === 0) {
      setError("No hay cambios para guardar.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess(false);

    try {
      const updated = await updatePaciente(paciente.id, changes);
      setSuccess(true);
      setTimeout(() => {
        onSaved(updated);
      }, 600);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Error al actualizar el paciente."
      );
    } finally {
      setSaving(false);
    }
  }, [form, original, capturedPhoto, paciente.id, onSaved]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center overflow-y-auto py-6"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.97 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="w-full max-w-3xl mx-4 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* ---- Header ---- */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
            <h2 className="text-lg font-bold text-slate-100">Editar Paciente</h2>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-500 hover:text-slate-300 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* ---- Photo section ---- */}
          <div className="flex items-center gap-4 px-6 py-4 border-b border-slate-800/50 bg-slate-900/80">
            <PhotoCapture
              currentPhotoUrl={capturedPhoto || paciente.foto_url || undefined}
              iniciales={iniciales}
              onPhotoCapture={(base64) => setCapturedPhoto(base64)}
            />
            <div>
              <p className="text-sm font-semibold text-slate-200">
                {form.primer_nombre} {form.primer_apellido}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Haz clic en el avatar para cambiar la foto
              </p>
            </div>
          </div>

          {/* ---- Tabs ---- */}
          <div className="flex gap-1 border-b border-slate-800 px-6 overflow-x-auto">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                    active
                      ? "border-blue-500 text-blue-400"
                      : "border-transparent text-slate-500 hover:text-slate-300"
                  }`}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* ---- Form content ---- */}
          <div className="px-6 py-5 max-h-[55vh] overflow-y-auto">
            {/* Identificacion */}
            {activeTab === "identificacion" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SelectInput
                  label="Tipo de documento"
                  value={form.tipo_documento}
                  onChange={(v) => update("tipo_documento", v)}
                  options={TIPOS_DOCUMENTO_OPTIONS}
                  required
                />
                <TextInput
                  label="Numero de documento"
                  value={form.numero_documento}
                  onChange={(v) => update("numero_documento", v)}
                  required
                />
                <TextInput
                  label="Primer nombre"
                  value={form.primer_nombre}
                  onChange={(v) => update("primer_nombre", v)}
                  required
                />
                <TextInput
                  label="Segundo nombre"
                  value={form.segundo_nombre}
                  onChange={(v) => update("segundo_nombre", v)}
                />
                <TextInput
                  label="Primer apellido"
                  value={form.primer_apellido}
                  onChange={(v) => update("primer_apellido", v)}
                  required
                />
                <TextInput
                  label="Segundo apellido"
                  value={form.segundo_apellido}
                  onChange={(v) => update("segundo_apellido", v)}
                />
                <TextInput
                  label="Fecha de nacimiento"
                  type="date"
                  value={form.fecha_nacimiento}
                  onChange={(v) => update("fecha_nacimiento", v)}
                  required
                />
                <SelectInput
                  label="Sexo biologico"
                  value={form.sexo_biologico}
                  onChange={(v) => update("sexo_biologico", v)}
                  options={SEXOS_OPTIONS}
                  required
                />
                <SelectInput
                  label="Genero"
                  value={form.genero}
                  onChange={(v) => update("genero", v)}
                  options={GENEROS_OPTIONS}
                />
              </div>
            )}

            {/* Contacto */}
            {activeTab === "contacto" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <TextInput
                  label="Celular principal"
                  value={form.celular_principal}
                  onChange={(v) => update("celular_principal", v)}
                  placeholder="3001234567"
                />
                <TextInput
                  label="Celular secundario"
                  value={form.celular_secundario}
                  onChange={(v) => update("celular_secundario", v)}
                />
                <TextInput
                  label="Correo electronico"
                  type="email"
                  value={form.correo}
                  onChange={(v) => update("correo", v)}
                />
                <div className="md:col-span-2">
                  <TextInput
                    label="Direccion"
                    value={form.direccion}
                    onChange={(v) => update("direccion", v)}
                  />
                </div>
                <SelectInput
                  label="Departamento"
                  value={form.departamento}
                  onChange={(v) => update("departamento", v)}
                  options={DEPARTAMENTOS_COLOMBIA}
                />
                <SelectInput
                  label="Municipio"
                  value={form.municipio}
                  onChange={(v) => update("municipio", v)}
                  options={municipios}
                />
                <SelectInput
                  label="Zona"
                  value={form.zona}
                  onChange={(v) => update("zona", v)}
                  options={ZONAS_OPTIONS}
                />
              </div>
            )}

            {/* Aseguramiento (read-only) */}
            {activeTab === "aseguramiento" && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-4 rounded-lg bg-blue-500/10 border border-blue-500/20">
                  <AlertCircle size={16} className="text-blue-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-blue-300">
                    La informacion de aseguramiento se gestiona desde una coleccion separada.
                    Para modificar estos datos, contacte al area de admisiones.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <SelectInput
                    label="EPS"
                    value={paciente.aseguramiento?.eps_codigo ?? ""}
                    onChange={() => {}}
                    options={EPS_LIST}
                    disabled
                  />
                  <SelectInput
                    label="Regimen"
                    value={paciente.aseguramiento?.regimen ?? ""}
                    onChange={() => {}}
                    options={REGIMENES_OPTIONS}
                    disabled
                  />
                  <TextInput
                    label="IPS Primaria"
                    value={paciente.aseguramiento?.ips_primaria ?? ""}
                    onChange={() => {}}
                    disabled
                  />
                  <TextInput
                    label="Estado de afiliacion"
                    value={paciente.aseguramiento?.estado_afiliacion ?? ""}
                    onChange={() => {}}
                    disabled
                  />
                  <div className="md:col-span-2">
                    <TextInput
                      label="Observaciones"
                      value={paciente.aseguramiento?.observaciones ?? ""}
                      onChange={() => {}}
                      disabled
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Clinico */}
            {activeTab === "clinico" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SelectInput
                  label="Grupo sanguineo"
                  value={form.grupo_sanguineo}
                  onChange={(v) => update("grupo_sanguineo", v)}
                  options={GRUPOS_SANGUINEOS_OPTIONS}
                />
                <SelectInput
                  label="Factor RH"
                  value={form.rh}
                  onChange={(v) => update("rh", v)}
                  options={FACTORES_RH_OPTIONS}
                />
                <TextInput
                  label="Peso (kg)"
                  type="number"
                  value={form.peso_kg}
                  onChange={(v) => update("peso_kg", v)}
                  placeholder="70"
                />
                <TextInput
                  label="Estatura (cm)"
                  type="number"
                  value={form.estatura_cm}
                  onChange={(v) => update("estatura_cm", v)}
                  placeholder="170"
                />
              </div>
            )}
          </div>

          {/* ---- Feedback ---- */}
          {error && (
            <div className="mx-6 mb-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-400">
              {error}
            </div>
          )}
          {success && (
            <div className="mx-6 mb-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-400 flex items-center gap-2">
              <Check size={16} />
              Paciente actualizado correctamente.
            </div>
          )}

          {/* ---- Footer ---- */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 rounded-lg border border-slate-700 text-slate-300 hover:text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !hasChanges || success}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              {saving ? "Guardando..." : "Guardar cambios"}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
