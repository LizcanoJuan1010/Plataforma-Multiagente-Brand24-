"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, Save, Check, Loader2 } from "lucide-react";
import type { PatientFormData } from "@/lib/salud/types";
import { WIZARD_STEPS } from "@/lib/salud/constants";
import {
  pacienteCreateSchema,
  pacienteContactoSchema,
  pacienteAseguramientoSchema,
} from "@/lib/salud/schemas";
import { createPaciente } from "@/lib/salud/api";

import StepIdentificacion from "./steps/StepIdentificacion";
import StepContacto from "./steps/StepContacto";
import StepAseguramiento from "./steps/StepAseguramiento";
import StepClinico from "./steps/StepClinico";
import StepRedApoyo from "./steps/StepRedApoyo";
import StepConsentimientos from "./steps/StepConsentimientos";
import StepResumen from "./steps/StepResumen";

const INITIAL_DATA: PatientFormData = {
  tipo_documento: "" as PatientFormData["tipo_documento"],
  numero_documento: "",
  primer_nombre: "",
  segundo_nombre: "",
  primer_apellido: "",
  segundo_apellido: "",
  fecha_nacimiento: "",
  sexo_biologico: "" as PatientFormData["sexo_biologico"],
  genero: "",
  celular_principal: "",
  celular_secundario: "",
  correo: "",
  direccion: "",
  departamento: "",
  municipio: "",
  zona: "",
  eps_codigo: "",
  regimen: "",
  ips_primaria: "",
  estado_afiliacion: "",
  aseguramiento_observaciones: "",
  grupo_sanguineo: "",
  rh: "",
  peso_kg: "",
  estatura_cm: "",
  alergias: [],
  condiciones: [],
  medicamentos: [],
  contactos: [],
  consentimientos: [],
};

export default function PatientWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [data, setData] = useState<PatientFormData>(INITIAL_DATA);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [direction, setDirection] = useState(1); // 1 = forward, -1 = backward

  const totalSteps = WIZARD_STEPS.length;
  const isFirst = step === 0;
  const isLast = step === totalSteps - 1;

  const handleChange = useCallback(
    (updates: Partial<PatientFormData>) => {
      setData((prev) => ({ ...prev, ...updates }));
      // Clear related errors
      const clearedErrors = { ...errors };
      Object.keys(updates).forEach((k) => delete clearedErrors[k]);
      setErrors(clearedErrors);
    },
    [errors]
  );

  const validateStep = (stepIndex: number): boolean => {
    let schema;
    let dataSlice: Record<string, unknown> = {};

    switch (stepIndex) {
      case 0:
        schema = pacienteCreateSchema;
        dataSlice = {
          tipo_documento: data.tipo_documento,
          numero_documento: data.numero_documento,
          primer_nombre: data.primer_nombre,
          segundo_nombre: data.segundo_nombre,
          primer_apellido: data.primer_apellido,
          segundo_apellido: data.segundo_apellido,
          fecha_nacimiento: data.fecha_nacimiento,
          sexo_biologico: data.sexo_biologico,
          genero: data.genero,
        };
        break;
      case 1:
        schema = pacienteContactoSchema;
        dataSlice = {
          celular_principal: data.celular_principal,
          celular_secundario: data.celular_secundario,
          correo: data.correo,
          direccion: data.direccion,
          departamento: data.departamento,
          municipio: data.municipio,
          zona: data.zona,
        };
        break;
      case 2:
        schema = pacienteAseguramientoSchema;
        dataSlice = {
          eps_codigo: data.eps_codigo,
          regimen: data.regimen,
          ips_primaria: data.ips_primaria,
          estado_afiliacion: data.estado_afiliacion,
          aseguramiento_observaciones: data.aseguramiento_observaciones,
        };
        break;
      default:
        return true; // Steps 3-6 have no required field validation on step level
    }

    if (!schema) return true;

    const result = schema.safeParse(dataSlice);
    if (result.success) {
      setErrors({});
      return true;
    }

    const newErrors: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (!newErrors[path]) {
        newErrors[path] = issue.message;
      }
    }
    setErrors(newErrors);
    return false;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    setDirection(1);
    setStep((s) => Math.min(s + 1, totalSteps - 1));
  };

  const goPrev = () => {
    setDirection(-1);
    setErrors({});
    setStep((s) => Math.max(s - 1, 0));
  };

  const handleSubmit = async () => {
    if (!validateStep(0)) {
      setStep(0);
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const payload = {
        tipo_documento: data.tipo_documento,
        numero_documento: data.numero_documento,
        primer_nombre: data.primer_nombre,
        segundo_nombre: data.segundo_nombre || undefined,
        primer_apellido: data.primer_apellido,
        segundo_apellido: data.segundo_apellido || undefined,
        fecha_nacimiento: data.fecha_nacimiento,
        sexo_biologico: data.sexo_biologico,
        genero: data.genero || undefined,
        celular_principal: data.celular_principal || undefined,
        celular_secundario: data.celular_secundario || undefined,
        correo: data.correo || undefined,
        direccion: data.direccion || undefined,
        departamento: data.departamento || undefined,
        municipio: data.municipio || undefined,
        zona: data.zona || undefined,
        aseguramiento: data.eps_codigo
          ? {
              eps_codigo: data.eps_codigo,
              regimen: data.regimen || "contributivo",
              ips_primaria: data.ips_primaria || undefined,
              estado_afiliacion: data.estado_afiliacion || undefined,
              observaciones: data.aseguramiento_observaciones || undefined,
            }
          : undefined,
        grupo_sanguineo: data.grupo_sanguineo || undefined,
        rh: data.rh || undefined,
        peso_kg: data.peso_kg ? parseFloat(data.peso_kg) : undefined,
        estatura_cm: data.estatura_cm ? parseFloat(data.estatura_cm) : undefined,
        alergias: data.alergias.length > 0 ? data.alergias : undefined,
        condiciones: data.condiciones.length > 0 ? data.condiciones : undefined,
        medicamentos: data.medicamentos.length > 0 ? data.medicamentos : undefined,
        contactos: data.contactos.length > 0 ? data.contactos : undefined,
        consentimientos: data.consentimientos.length > 0 ? data.consentimientos : undefined,
        origen_dato: "registro_manual" as const,
      };

      const created = await createPaciente(payload);
      router.push(`/salud/pacientes/${created.id}`);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : "Error al crear el paciente"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderStep = () => {
    switch (step) {
      case 0:
        return <StepIdentificacion data={data} onChange={handleChange} errors={errors} />;
      case 1:
        return <StepContacto data={data} onChange={handleChange} errors={errors} />;
      case 2:
        return <StepAseguramiento data={data} onChange={handleChange} errors={errors} />;
      case 3:
        return <StepClinico data={data} onChange={handleChange} errors={errors} />;
      case 4:
        return <StepRedApoyo data={data} onChange={handleChange} errors={errors} />;
      case 5:
        return <StepConsentimientos data={data} onChange={handleChange} errors={errors} />;
      case 6:
        return <StepResumen data={data} />;
      default:
        return null;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Progress indicator */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2">
        {WIZARD_STEPS.map((ws, i) => {
          const isActive = i === step;
          const isCompleted = i < step;
          return (
            <button
              key={ws.key}
              type="button"
              onClick={() => {
                if (i < step || validateStep(step)) {
                  setDirection(i > step ? 1 : -1);
                  setStep(i);
                }
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                isActive
                  ? "bg-blue-500/15 text-blue-400 border border-blue-500/30"
                  : isCompleted
                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                  : "text-slate-500 hover:text-slate-400 border border-transparent"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isActive
                    ? "bg-blue-500 text-white"
                    : isCompleted
                    ? "bg-emerald-500 text-white"
                    : "bg-slate-700 text-slate-400"
                }`}
              >
                {isCompleted ? <Check size={10} /> : i + 1}
              </span>
              <span className="hidden md:inline">{ws.label}</span>
            </button>
          );
        })}
      </div>

      {/* Step content */}
      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={step}
          custom={direction}
          initial={{ opacity: 0, x: direction * 40 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -40 }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
        >
          {renderStep()}
        </motion.div>
      </AnimatePresence>

      {/* Submit error */}
      {submitError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-400">
          {submitError}
        </div>
      )}

      {/* Navigation buttons */}
      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={goPrev}
          disabled={isFirst}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
            isFirst
              ? "text-slate-600 cursor-not-allowed"
              : "text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700"
          }`}
        >
          <ChevronLeft size={16} />
          Anterior
        </button>

        <div className="flex items-center gap-3">
          {!isLast && (
            <button
              type="button"
              onClick={goNext}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors"
            >
              Siguiente
              <ChevronRight size={16} />
            </button>
          )}

          {isLast && (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              {submitting ? "Guardando..." : "Registrar Paciente"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
