"use client";

import React from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import PatientWizard from "@/components/salud/pacientes/PatientWizard";

export default function NuevoPacientePage() {
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2">
        <Link
          href="/salud/pacientes"
          className="flex items-center gap-1 text-sm text-slate-400 hover:text-blue-400 transition-colors"
        >
          <ChevronLeft size={16} />
          Volver a Pacientes
        </Link>
      </div>

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-cyan-400">
          Registrar Nuevo Paciente
        </h1>
        <p className="text-slate-400 mt-1 text-sm">
          Complete el formulario paso a paso. Los campos con * son obligatorios. Puede guardar y
          completar los datos opcionales despues.
        </p>
      </div>

      {/* Wizard */}
      <PatientWizard />
    </div>
  );
}
