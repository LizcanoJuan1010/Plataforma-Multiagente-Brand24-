"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  ChevronRight,
  ChevronLeft,
  Save,
  Loader2,
  Pill,
  Apple,
  Wind,
  Hand,
  Bug,
  Shield,
  HelpCircle,
  Syringe,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import type {
  PatientAllergy,
  PatientAllergyFormData,
  AllergenSubstance,
  AllergyReaction,
  ReactionType,
} from "@/lib/salud/allergy-types";
import {
  createPatientAllergy,
  updatePatientAllergy,
  fetchReactionTypes,
} from "@/lib/salud/allergy-api";
import {
  SEVERIDAD_OPTIONS,
  SEVERIDAD_COLOR_MAP,
  ESTADO_ALERGIA_OPTIONS,
  ORIGEN_DATO_OPTIONS,
  METODO_CONFIRMACION_OPTIONS,
  EMPTY_ALLERGY_FORM,
} from "@/lib/salud/allergy-constants";
import { TIPOS_ALERGIA_OPTIONS } from "@/lib/salud/constants";
import SubstanceSearch from "./SubstanceSearch";
import SeverityIndicator from "./SeverityIndicator";
import CrossReactivityPanel from "./CrossReactivityPanel";

interface AllergyFormProps {
  pacienteId: string;
  initialData?: PatientAllergy;
  onClose: () => void;
  onSaved: (allergy: PatientAllergy) => void;
}

const TIPO_ICONS: Record<string, React.ElementType> = {
  medicamento: Pill,
  alimento: Apple,
  ambiental: Wind,
  contacto: Hand,
  insecto: Bug,
  latex: Shield,
  otro: HelpCircle,
};

const TIPO_COLORS: Record<string, string> = {
  medicamento: "border-purple-500 bg-purple-500/15 text-purple-400",
  alimento: "border-emerald-500 bg-emerald-500/15 text-emerald-400",
  ambiental: "border-sky-500 bg-sky-500/15 text-sky-400",
  contacto: "border-amber-500 bg-amber-500/15 text-amber-400",
  insecto: "border-orange-500 bg-orange-500/15 text-orange-400",
  latex: "border-pink-500 bg-pink-500/15 text-pink-400",
  otro: "border-slate-500 bg-slate-500/15 text-slate-400",
};

const STEPS = [
  { key: "tipo", label: "Tipo y Sustancia" },
  { key: "clinico", label: "Datos Clinicos" },
  { key: "confirmacion", label: "Confirmacion y Origen" },
];

function formDataFromAllergy(allergy: PatientAllergy): PatientAllergyFormData {
  return {
    sustancia_id: allergy.sustancia_id ?? "",
    sustancia_texto_libre: allergy.sustancia_texto_libre ?? "",
    tipo_alergia: allergy.tipo_alergia,
    reacciones: allergy.reacciones ?? [],
    severidad: allergy.severidad,
    fecha_primera_reaccion: allergy.fecha_primera_reaccion ?? "",
    confirmada_clinicamente: allergy.confirmada_clinicamente,
    metodo_confirmacion: allergy.metodo_confirmacion ?? "",
    profesional_confirma: allergy.profesional_confirma ?? "",
    institucion_confirmacion: "",
    fecha_confirmacion: "",
    estado: allergy.estado,
    tiene_epipen: allergy.tiene_epipen,
    plan_emergencia: allergy.plan_emergencia ?? "",
    origen_dato: allergy.origen_dato,
    nivel_confianza: allergy.nivel_confianza,
    notas_clinicas: allergy.notas_clinicas ?? "",
    notas_paciente: allergy.notas_paciente ?? "",
  };
}

export default function AllergyForm({
  pacienteId,
  initialData,
  onClose,
  onSaved,
}: AllergyFormProps) {
  const isEditing = !!initialData;
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [form, setForm] = useState<PatientAllergyFormData>(
    initialData ? formDataFromAllergy(initialData) : { ...EMPTY_ALLERGY_FORM, reacciones: [] }
  );
  const [selectedSubstance, setSelectedSubstance] = useState<AllergenSubstance | null>(null);
  const [reactionTypes, setReactionTypes] = useState<ReactionType[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});

  const inputCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors";
  const selectCls =
    "w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500 transition-colors appearance-none";

  // Load reaction types
  useEffect(() => {
    fetchReactionTypes()
      .then(setReactionTypes)
      .catch(() => {
        // Fallback reaction types if API not available
        setReactionTypes([
          { codigo: "urticaria", nombre: "Urticaria", descripcion: "Ronchas en la piel", gravedad_asociada: "leve" },
          { codigo: "rash", nombre: "Rash cutaneo", descripcion: "Erupcion en la piel", gravedad_asociada: "leve" },
          { codigo: "prurito", nombre: "Prurito", descripcion: "Picazon intensa", gravedad_asociada: "leve" },
          { codigo: "angioedema", nombre: "Angioedema", descripcion: "Hinchazon de tejidos", gravedad_asociada: "moderada" },
          { codigo: "rinitis", nombre: "Rinitis", descripcion: "Congestion nasal", gravedad_asociada: "leve" },
          { codigo: "broncoespasmo", nombre: "Broncoespasmo", descripcion: "Dificultad respiratoria", gravedad_asociada: "severa" },
          { codigo: "anafilaxia", nombre: "Anafilaxia", descripcion: "Reaccion sistemica grave", gravedad_asociada: "anafilaxia" },
          { codigo: "nauseas", nombre: "Nauseas/Vomito", descripcion: "Sintomas gastrointestinales", gravedad_asociada: "moderada" },
          { codigo: "diarrea", nombre: "Diarrea", descripcion: "Diarrea por alergia alimentaria", gravedad_asociada: "moderada" },
          { codigo: "conjuntivitis", nombre: "Conjuntivitis", descripcion: "Irritacion ocular", gravedad_asociada: "leve" },
          { codigo: "dermatitis", nombre: "Dermatitis de contacto", descripcion: "Inflamacion de la piel por contacto", gravedad_asociada: "leve" },
          { codigo: "asma", nombre: "Crisis asmatica", descripcion: "Exacerbacion de asma", gravedad_asociada: "severa" },
        ]);
      });
  }, []);

  const updateForm = useCallback(
    (updates: Partial<PatientAllergyFormData>) => {
      setForm((prev) => ({ ...prev, ...updates }));
      setStepErrors({});
    },
    []
  );

  const toggleReaction = (tipo: string) => {
    const existing = form.reacciones.find((r) => r.tipo === tipo);
    if (existing) {
      updateForm({ reacciones: form.reacciones.filter((r) => r.tipo !== tipo) });
    } else {
      updateForm({ reacciones: [...form.reacciones, { tipo }] });
    }
  };

  const updateReactionDescription = (tipo: string, descripcion: string) => {
    updateForm({
      reacciones: form.reacciones.map((r) =>
        r.tipo === tipo ? { ...r, descripcion } : r
      ),
    });
  };

  // Validation
  const validateStep = (s: number): boolean => {
    const errors: Record<string, string> = {};
    if (s === 0) {
      if (!form.sustancia_id && !form.sustancia_texto_libre) {
        errors.sustancia = "Debe seleccionar o escribir una sustancia";
      }
    }
    if (s === 1) {
      if (form.reacciones.length === 0) {
        errors.reacciones = "Debe seleccionar al menos una reaccion";
      }
    }
    setStepErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    if (step < STEPS.length - 1) {
      setDirection(1);
      setStep(step + 1);
    }
  };

  const goPrev = () => {
    if (step > 0) {
      setDirection(-1);
      setStep(step - 1);
    }
  };

  const handleSave = async () => {
    if (!validateStep(step)) return;
    setSaving(true);
    setError("");
    try {
      let result: PatientAllergy;
      if (isEditing && initialData) {
        result = await updatePatientAllergy(pacienteId, initialData.id, form);
      } else {
        result = await createPatientAllergy(pacienteId, form);
      }
      onSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar la alergia");
    } finally {
      setSaving(false);
    }
  };

  const variants = {
    enter: (d: number) => ({ x: d > 0 ? 300 : -300, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: d > 0 ? -300 : 300, opacity: 0 }),
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-100">
              {isEditing ? "Editar Alergia" : "Nueva Alergia"}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Paso {step + 1} de {STEPS.length}: {STEPS[step].label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Step indicators */}
        <div className="flex items-center gap-1 px-6 pt-4">
          {STEPS.map((s, i) => (
            <div key={s.key} className="flex items-center flex-1">
              <div
                className={`w-full h-1 rounded-full transition-colors ${
                  i <= step ? "bg-blue-500" : "bg-slate-800"
                }`}
              />
            </div>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 relative">
          {error && (
            <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30">
              <AlertTriangle size={14} className="text-rose-400 shrink-0" />
              <p className="text-xs text-rose-400">{error}</p>
            </div>
          )}

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.25, ease: "easeInOut" }}
            >
              {/* Step 1: Type & Substance */}
              {step === 0 && (
                <div className="space-y-5">
                  {/* Type selector */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2">
                      Tipo de Alergia
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {TIPOS_ALERGIA_OPTIONS.map((tipo) => {
                        const Icon = TIPO_ICONS[tipo.codigo] ?? HelpCircle;
                        const isSelected = form.tipo_alergia === tipo.codigo;
                        const colorCls = TIPO_COLORS[tipo.codigo] ?? TIPO_COLORS.otro;

                        return (
                          <button
                            key={tipo.codigo}
                            type="button"
                            onClick={() => updateForm({ tipo_alergia: tipo.codigo })}
                            className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border transition-all text-left ${
                              isSelected
                                ? `${colorCls} border-current`
                                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600"
                            }`}
                          >
                            <Icon size={16} />
                            <span className="text-xs font-semibold">{tipo.nombre}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Substance search */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2">
                      Sustancia / Alergeno *
                    </label>
                    <SubstanceSearch
                      tipo={form.tipo_alergia}
                      value={selectedSubstance}
                      freeText={form.sustancia_texto_libre}
                      onSelect={(substance, freeText) => {
                        setSelectedSubstance(substance);
                        if (substance) {
                          updateForm({
                            sustancia_id: substance.id,
                            sustancia_texto_libre: "",
                          });
                        } else {
                          updateForm({
                            sustancia_id: "",
                            sustancia_texto_libre: freeText ?? "",
                          });
                        }
                      }}
                    />
                    {stepErrors.sustancia && (
                      <p className="text-xs text-rose-400 mt-1">{stepErrors.sustancia}</p>
                    )}
                  </div>

                  {/* Cross-reactivity from selected substance */}
                  {selectedSubstance?.reactividad_cruzada && selectedSubstance.reactividad_cruzada.length > 0 && (
                    <CrossReactivityPanel reactividad={selectedSubstance.reactividad_cruzada} />
                  )}
                </div>
              )}

              {/* Step 2: Clinical Data */}
              {step === 1 && (
                <div className="space-y-5">
                  {/* Reactions multi-select */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2">
                      Reacciones *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {reactionTypes.map((rt) => {
                        const isChecked = form.reacciones.some((r) => r.tipo === rt.codigo);
                        return (
                          <div key={rt.codigo} className="space-y-1">
                            <button
                              type="button"
                              onClick={() => toggleReaction(rt.codigo)}
                              className={`flex items-center gap-2 w-full px-3 py-2 rounded-lg border transition-all text-left ${
                                isChecked
                                  ? "border-blue-500/50 bg-blue-500/10 text-blue-400"
                                  : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600"
                              }`}
                            >
                              <div
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                  isChecked
                                    ? "border-blue-500 bg-blue-500"
                                    : "border-slate-600"
                                }`}
                              >
                                {isChecked && <CheckCircle2 size={10} className="text-white" />}
                              </div>
                              <div className="min-w-0">
                                <span className="text-xs font-semibold">{rt.nombre}</span>
                                <p className="text-[10px] text-slate-500 truncate">{rt.descripcion}</p>
                              </div>
                            </button>
                            {isChecked && (
                              <input
                                className={`${inputCls} text-xs`}
                                placeholder="Descripcion adicional (opcional)"
                                value={form.reacciones.find((r) => r.tipo === rt.codigo)?.descripcion ?? ""}
                                onChange={(e) => updateReactionDescription(rt.codigo, e.target.value)}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {/* Custom reaction */}
                    <div className="mt-2">
                      <input
                        className={inputCls}
                        placeholder="Otra reaccion (escribir y presionar Enter)"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const val = (e.target as HTMLInputElement).value.trim();
                            if (val && !form.reacciones.some((r) => r.tipo === val)) {
                              updateForm({ reacciones: [...form.reacciones, { tipo: val }] });
                              (e.target as HTMLInputElement).value = "";
                            }
                          }
                        }}
                      />
                    </div>
                    {stepErrors.reacciones && (
                      <p className="text-xs text-rose-400 mt-1">{stepErrors.reacciones}</p>
                    )}
                  </div>

                  {/* Severity */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-2">
                      Severidad
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {SEVERIDAD_OPTIONS.map((sev) => {
                        const isSelected = form.severidad === sev.codigo;
                        return (
                          <button
                            key={sev.codigo}
                            type="button"
                            onClick={() => updateForm({ severidad: sev.codigo })}
                            className={`flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border transition-all ${
                              isSelected
                                ? `${sev.color.border} ${sev.color.bg} ${sev.color.text}`
                                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-600"
                            }`}
                          >
                            <SeverityIndicator severidad={sev.codigo} size="sm" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Date of first reaction */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Fecha de primera reaccion
                    </label>
                    <input
                      type="date"
                      className={inputCls}
                      value={form.fecha_primera_reaccion}
                      onChange={(e) => updateForm({ fecha_primera_reaccion: e.target.value })}
                    />
                  </div>

                  {/* EpiPen toggle */}
                  <div
                    className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                      form.severidad === "severa" || form.severidad === "anafilaxia"
                        ? "border-orange-500/30 bg-orange-500/5"
                        : "border-slate-800 bg-slate-950/60"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Syringe
                        size={16}
                        className={form.tiene_epipen ? "text-emerald-400" : "text-slate-500"}
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-200">Tiene EpiPen</p>
                        <p className="text-[10px] text-slate-500">
                          Auto-inyector de epinefrina prescrito
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateForm({ tiene_epipen: !form.tiene_epipen })}
                      className={`relative w-11 h-6 rounded-full transition-colors ${
                        form.tiene_epipen ? "bg-emerald-500" : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          form.tiene_epipen ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Emergency plan */}
                  {(form.severidad === "anafilaxia" || form.tiene_epipen) && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                        Plan de Emergencia
                      </label>
                      <textarea
                        className={`${inputCls} min-h-[80px] resize-y`}
                        placeholder="Describir el plan de accion en caso de reaccion severa..."
                        value={form.plan_emergencia}
                        onChange={(e) => updateForm({ plan_emergencia: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Step 3: Confirmation & Origin */}
              {step === 2 && (
                <div className="space-y-5">
                  {/* Clinically confirmed toggle */}
                  <div className="flex items-center justify-between p-3 rounded-lg border border-slate-800 bg-slate-950/60">
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        size={16}
                        className={form.confirmada_clinicamente ? "text-emerald-400" : "text-slate-500"}
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-200">
                          Confirmada Clinicamente
                        </p>
                        <p className="text-[10px] text-slate-500">
                          La alergia fue verificada por un profesional de salud
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateForm({ confirmada_clinicamente: !form.confirmada_clinicamente })
                      }
                      className={`relative w-11 h-6 rounded-full transition-colors ${
                        form.confirmada_clinicamente ? "bg-emerald-500" : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          form.confirmada_clinicamente ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Confirmation details */}
                  {form.confirmada_clinicamente && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-lg border border-slate-800 bg-slate-950/40">
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                          Metodo de Confirmacion
                        </label>
                        <select
                          className={selectCls}
                          value={form.metodo_confirmacion}
                          onChange={(e) => updateForm({ metodo_confirmacion: e.target.value })}
                        >
                          <option value="">Seleccionar...</option>
                          {METODO_CONFIRMACION_OPTIONS.map((m) => (
                            <option key={m.codigo} value={m.codigo}>
                              {m.nombre}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                          Profesional que Confirma
                        </label>
                        <input
                          className={inputCls}
                          placeholder="Nombre del profesional"
                          value={form.profesional_confirma}
                          onChange={(e) => updateForm({ profesional_confirma: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                          Institucion
                        </label>
                        <input
                          className={inputCls}
                          placeholder="Nombre de la institucion"
                          value={form.institucion_confirmacion}
                          onChange={(e) =>
                            updateForm({ institucion_confirmacion: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                          Fecha de Confirmacion
                        </label>
                        <input
                          type="date"
                          className={inputCls}
                          value={form.fecha_confirmacion}
                          onChange={(e) => updateForm({ fecha_confirmacion: e.target.value })}
                        />
                      </div>
                    </div>
                  )}

                  {/* Data origin */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Origen del Dato
                    </label>
                    <select
                      className={selectCls}
                      value={form.origen_dato}
                      onChange={(e) => updateForm({ origen_dato: e.target.value })}
                    >
                      {ORIGEN_DATO_OPTIONS.map((o) => (
                        <option key={o.codigo} value={o.codigo}>
                          {o.nombre}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Estado */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Estado
                    </label>
                    <select
                      className={selectCls}
                      value={form.estado}
                      onChange={(e) => updateForm({ estado: e.target.value })}
                    >
                      {ESTADO_ALERGIA_OPTIONS.map((ea) => (
                        <option key={ea.codigo} value={ea.codigo}>
                          {ea.nombre}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Confidence slider */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-400">
                        Nivel de Confianza
                      </label>
                      <span className="text-xs font-bold text-blue-400">
                        {form.nivel_confianza}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={form.nivel_confianza}
                      onChange={(e) =>
                        updateForm({ nivel_confianza: parseInt(e.target.value) })
                      }
                      className="w-full h-2 bg-slate-800 rounded-full appearance-none cursor-pointer accent-blue-500"
                    />
                    <div className="flex justify-between mt-1">
                      <span className="text-[10px] text-slate-600">0%</span>
                      <span className="text-[10px] text-slate-600">50%</span>
                      <span className="text-[10px] text-slate-600">100%</span>
                    </div>
                  </div>

                  {/* Clinical notes */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Notas Clinicas
                    </label>
                    <textarea
                      className={`${inputCls} min-h-[70px] resize-y`}
                      placeholder="Notas del profesional de salud..."
                      value={form.notas_clinicas}
                      onChange={(e) => updateForm({ notas_clinicas: e.target.value })}
                    />
                  </div>

                  {/* Patient notes */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                      Notas del Paciente
                    </label>
                    <textarea
                      className={`${inputCls} min-h-[70px] resize-y`}
                      placeholder="Observaciones del paciente..."
                      value={form.notas_paciente}
                      onChange={(e) => updateForm({ notas_paciente: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800">
          <button
            type="button"
            onClick={step === 0 ? onClose : goPrev}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <ChevronLeft size={14} />
            {step === 0 ? "Cancelar" : "Anterior"}
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={goNext}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
            >
              Siguiente
              <ChevronRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Save size={14} />
              )}
              {isEditing ? "Guardar Cambios" : "Registrar Alergia"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
