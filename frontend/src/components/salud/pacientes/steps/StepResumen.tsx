"use client";

import React, { useMemo } from "react";
import { ClipboardCheck, User, Phone, Shield, HeartPulse, Users, FileCheck } from "lucide-react";
import type { PatientFormData } from "@/lib/salud/types";
import { calcularEdad, calcularIMC, getIMCClassification } from "@/lib/salud/utils";
import {
  TIPOS_DOCUMENTO_OPTIONS,
  SEXOS_OPTIONS,
  EPS_LIST,
  REGIMENES_OPTIONS,
  DEPARTAMENTOS_COLOMBIA,
  MUNICIPIOS_POR_DEPARTAMENTO,
  SEVERIDADES_ALERGIA_OPTIONS,
  TIPOS_CONSENTIMIENTO_OPTIONS,
} from "@/lib/salud/constants";
import CompletenessBar from "@/components/salud/shared/CompletenessBar";

interface StepResumenProps {
  data: PatientFormData;
}

function SectionCard({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ElementType;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800/50">
        <Icon size={14} className="text-blue-400" />
        <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">{title}</h4>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | undefined | null }) {
  return (
    <div className="flex justify-between py-1.5 border-b border-slate-800/30 last:border-0">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="text-xs text-slate-200 font-medium text-right max-w-[60%] truncate">
        {value || "---"}
      </span>
    </div>
  );
}

export default function StepResumen({ data }: StepResumenProps) {
  const tipoDocLabel = TIPOS_DOCUMENTO_OPTIONS.find((t) => t.codigo === data.tipo_documento)?.nombre ?? data.tipo_documento;
  const sexoLabel = SEXOS_OPTIONS.find((s) => s.codigo === data.sexo_biologico)?.nombre ?? data.sexo_biologico;
  const epsLabel = EPS_LIST.find((e) => e.codigo === data.eps_codigo)?.nombre ?? data.eps_codigo;
  const regimenLabel = REGIMENES_OPTIONS.find((r) => r.codigo === data.regimen)?.nombre ?? data.regimen;
  const deptoLabel = DEPARTAMENTOS_COLOMBIA.find((d) => d.codigo === data.departamento)?.nombre ?? data.departamento;
  const muniLabel =
    data.departamento && data.municipio
      ? MUNICIPIOS_POR_DEPARTAMENTO[data.departamento]?.find((m) => m.codigo === data.municipio)?.nombre ?? data.municipio
      : "";
  const edad = data.fecha_nacimiento ? calcularEdad(data.fecha_nacimiento) : null;
  const peso = parseFloat(data.peso_kg) || 0;
  const estatura = parseFloat(data.estatura_cm) || 0;
  const imc = useMemo(() => calcularIMC(peso, estatura), [peso, estatura]);
  const imcInfo = getIMCClassification(imc);

  // Estimate completeness
  const filledFields = [
    data.tipo_documento, data.numero_documento, data.primer_nombre,
    data.primer_apellido, data.fecha_nacimiento, data.sexo_biologico,
    data.celular_principal, data.correo, data.direccion, data.departamento,
    data.eps_codigo, data.regimen, data.grupo_sanguineo, data.peso_kg,
  ].filter(Boolean).length;
  const completeness = Math.min(100, Math.round((filledFields / 14) * 70) +
    (data.contactos.length > 0 ? 15 : 0) +
    (data.consentimientos.length > 0 ? 15 : 0));

  return (
    <div className="space-y-5">
      {/* Completeness */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="flex items-center gap-2 mb-3">
          <ClipboardCheck size={16} className="text-blue-400" />
          <h3 className="text-sm font-semibold text-slate-200">
            Resumen del Registro
          </h3>
        </div>
        <CompletenessBar value={completeness} size="md" />
        <p className="text-[11px] text-slate-500 mt-2">
          {completeness}% del perfil completado. Los campos faltantes se pueden llenar despues.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Identification */}
        <SectionCard icon={User} title="Identificacion">
          <Row label="Documento" value={`${tipoDocLabel} ${data.numero_documento}`} />
          <Row label="Nombre" value={`${data.primer_nombre} ${data.segundo_nombre}`.trim()} />
          <Row label="Apellidos" value={`${data.primer_apellido} ${data.segundo_apellido}`.trim()} />
          <Row label="Fecha Nacimiento" value={data.fecha_nacimiento} />
          <Row label="Edad" value={edad !== null ? `${edad} anos` : undefined} />
          <Row label="Sexo" value={sexoLabel} />
        </SectionCard>

        {/* Contact */}
        <SectionCard icon={Phone} title="Contacto">
          <Row label="Celular" value={data.celular_principal} />
          <Row label="Celular Sec." value={data.celular_secundario} />
          <Row label="Correo" value={data.correo} />
          <Row label="Direccion" value={data.direccion} />
          <Row label="Ubicacion" value={deptoLabel && muniLabel ? `${muniLabel}, ${deptoLabel}` : deptoLabel} />
          <Row label="Zona" value={data.zona} />
        </SectionCard>

        {/* Insurance */}
        <SectionCard icon={Shield} title="Aseguramiento">
          <Row label="EPS" value={epsLabel} />
          <Row label="Regimen" value={regimenLabel} />
          <Row label="IPS Primaria" value={data.ips_primaria} />
          <Row label="Estado Afiliacion" value={data.estado_afiliacion} />
        </SectionCard>

        {/* Clinical */}
        <SectionCard icon={HeartPulse} title="Clinico">
          <Row label="Grupo Sanguineo" value={data.grupo_sanguineo ? `${data.grupo_sanguineo}${data.rh}` : undefined} />
          <Row label="Peso" value={peso ? `${peso} kg` : undefined} />
          <Row label="Estatura" value={estatura ? `${estatura} cm` : undefined} />
          <Row label="IMC" value={imc > 0 ? `${imc} (${imcInfo.label})` : undefined} />
          <Row label="Alergias" value={data.alergias.length > 0 ? data.alergias.map((a) => a.sustancia).join(", ") : "Ninguna"} />
          <Row label="Condiciones" value={data.condiciones.length > 0 ? data.condiciones.map((c) => c.nombre).join(", ") : "Ninguna"} />
          <Row label="Medicamentos" value={data.medicamentos.length > 0 ? data.medicamentos.map((m) => m.nombre).join(", ") : "Ninguno"} />
        </SectionCard>

        {/* Support network */}
        <SectionCard icon={Users} title="Red de Apoyo">
          {data.contactos.length === 0 ? (
            <p className="text-xs text-slate-500">Sin contactos de emergencia</p>
          ) : (
            data.contactos.map((c, i) => (
              <Row key={i} label={c.parentesco || c.tipo} value={`${c.nombre_completo} - ${c.celular}`} />
            ))
          )}
        </SectionCard>

        {/* Consents */}
        <SectionCard icon={FileCheck} title="Consentimientos">
          {TIPOS_CONSENTIMIENTO_OPTIONS.map((tc) => {
            const consent = data.consentimientos.find((c) => c.tipo === tc.codigo);
            return (
              <div key={tc.codigo} className="flex items-center justify-between py-1.5 border-b border-slate-800/30 last:border-0">
                <span className="text-xs text-slate-500 truncate max-w-[70%]">{tc.nombre}</span>
                <span className={`text-xs font-semibold ${consent?.aceptado ? "text-emerald-400" : "text-slate-600"}`}>
                  {consent?.aceptado ? "Aceptado" : "Pendiente"}
                </span>
              </div>
            );
          })}
        </SectionCard>
      </div>
    </div>
  );
}
