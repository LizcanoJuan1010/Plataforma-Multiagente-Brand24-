"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, TrendingUp, TrendingDown, Minus, Bot } from "lucide-react";
import type { Paciente } from "@/lib/salud/types";
import { getIniciales, getNombreCompleto, calcularEdad, getEstadoColor, getSeveridadColor, calcularIMC, getIMCClassification, calcularCompletitud } from "@/lib/salud/utils";
import StatusBadge from "@/components/salud/shared/StatusBadge";
import CompletenessBar from "@/components/salud/shared/CompletenessBar";

interface PatientCardProps {
  paciente: Paciente;
}

export default function PatientCard({ paciente }: PatientCardProps) {
  const nombre = getNombreCompleto(paciente);
  const iniciales = getIniciales(paciente);
  const edad = calcularEdad(paciente.fecha_nacimiento);
  const estadoColor = getEstadoColor(paciente.estado);

  const severeAllergies = paciente.alergias?.filter(
    (a) => a.severidad === "severa" || a.severidad === "mortal"
  );

  const sexLabel =
    paciente.sexo_biologico === "masculino"
      ? "M"
      : paciente.sexo_biologico === "femenino"
      ? "F"
      : "O";

  // IMC calculation
  const imc = paciente.peso_kg && paciente.estatura_cm
    ? calcularIMC(paciente.peso_kg, paciente.estatura_cm)
    : 0;
  const imcInfo = getIMCClassification(imc);

  return (
    <div className="relative group">
      <Link
        href={`/salud/asistente?paciente=${paciente.id}`}
        onClick={(e) => e.stopPropagation()}
        className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-2.5 py-1.5 text-[11px] font-semibold flex items-center gap-1 shadow-lg"
        title="Consultar con asistente médico IA"
      >
        <Bot size={12} /> IA
      </Link>
      <Link href={`/salud/pacientes/${paciente.id}`}>
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 hover:border-blue-500/40 hover:bg-slate-900/80 transition-all duration-200 p-4 sm:p-5 cursor-pointer">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            {paciente.foto_url ? (
              <img src={paciente.foto_url} alt={nombre} className="w-10 h-10 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-blue-500/15 text-blue-400 flex items-center justify-center font-bold text-sm shrink-0">
                {iniciales}
              </div>
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-100 truncate group-hover:text-blue-300 transition-colors">
                {nombre || "Sin nombre"}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {paciente.tipo_documento} {paciente.numero_documento}
              </p>
            </div>
          </div>
          <StatusBadge
            label={paciente.estado}
            colorClasses={estadoColor}
            size="sm"
          />
        </div>

        {/* Info grid — 3 cols: Edad, Sangre, IMC */}
        <div className="grid grid-cols-3 gap-1.5 text-[11px] mb-3">
          <div className="bg-slate-950/60 rounded-lg px-2 py-1.5">
            <span className="text-slate-500 block text-[10px]">Edad</span>
            <span className="text-slate-300 font-semibold">
              {edad} ({sexLabel})
            </span>
          </div>
          <div className="bg-slate-950/60 rounded-lg px-2 py-1.5">
            <span className="text-slate-500 block text-[10px]">Sangre</span>
            <span className="text-slate-300 font-semibold">
              {paciente.grupo_sanguineo
                ? `${paciente.grupo_sanguineo}${paciente.rh ?? ""}`
                : "---"}
            </span>
          </div>
          <div className="bg-slate-950/60 rounded-lg px-2 py-1.5">
            <span className="text-slate-500 block text-[10px]">IMC</span>
            {imc > 0 ? (
              <span className={`font-semibold ${imcInfo.color}`}>
                {imc} <span className="text-[9px] opacity-70">{imcInfo.label}</span>
              </span>
            ) : (
              <span className="text-slate-500 font-semibold">---</span>
            )}
          </div>
        </div>

        {/* Weight info */}
        {paciente.peso_kg && (
          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-3">
            <Minus size={10} className="text-slate-600" />
            <span>{paciente.peso_kg} kg</span>
            {paciente.estatura_cm && (
              <>
                <span className="text-slate-700">|</span>
                <span>{paciente.estatura_cm} cm</span>
              </>
            )}
          </div>
        )}

        {/* Severe allergy alerts */}
        {severeAllergies && severeAllergies.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-3">
            {severeAllergies.map((a, i) => {
              const sColor = getSeveridadColor(a.severidad);
              return (
                <span
                  key={i}
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${sColor.bg} ${sColor.text}`}
                >
                  <AlertTriangle size={10} />
                  {a.sustancia}
                </span>
              );
            })}
          </div>
        )}

        {/* Completeness — always recalculate client-side (backend sends dict) */}
        <CompletenessBar value={calcularCompletitud(paciente)} size="sm" />
        </div>
      </Link>
    </div>
  );
}
