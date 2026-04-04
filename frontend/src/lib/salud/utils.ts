/* =================================================================
   Salud 360 – Utility functions
   ================================================================= */

import type { Paciente } from "./types";
import {
  ESTADO_PACIENTE_COLORS,
  SEVERIDAD_COLORS,
} from "./constants";

/**
 * Calculate age from a date-of-birth string (YYYY-MM-DD).
 */
export function calcularEdad(fechaNacimiento: string): number {
  const hoy = new Date();
  const nacimiento = new Date(fechaNacimiento);
  let edad = hoy.getFullYear() - nacimiento.getFullYear();
  const mesDiff = hoy.getMonth() - nacimiento.getMonth();
  if (mesDiff < 0 || (mesDiff === 0 && hoy.getDate() < nacimiento.getDate())) {
    edad--;
  }
  return edad;
}

/**
 * Calculate BMI given weight in kg and height in cm.
 */
export function calcularIMC(pesoKg: number, estaturaCm: number): number {
  if (estaturaCm <= 0 || pesoKg <= 0) return 0;
  const estaturaM = estaturaCm / 100;
  return Math.round((pesoKg / (estaturaM * estaturaM)) * 10) / 10;
}

/**
 * Get the full display name for a patient.
 */
export function getNombreCompleto(paciente: Partial<Paciente>): string {
  return [
    paciente.primer_nombre,
    paciente.segundo_nombre,
    paciente.primer_apellido,
    paciente.segundo_apellido,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Get initials from a patient (first letter of primer_nombre + primer_apellido).
 */
export function getIniciales(paciente: Partial<Paciente>): string {
  const first = paciente.primer_nombre?.[0] ?? "";
  const last = paciente.primer_apellido?.[0] ?? "";
  return (first + last).toUpperCase();
}

/**
 * Get Tailwind color classes for a patient state.
 */
export function getEstadoColor(estado: string): { bg: string; text: string; dot: string } {
  return (
    ESTADO_PACIENTE_COLORS[estado] ?? {
      bg: "bg-slate-500/15",
      text: "text-slate-400",
      dot: "bg-slate-400",
    }
  );
}

/**
 * Get Tailwind color classes for an allergy severity.
 */
export function getSeveridadColor(
  severidad: string
): { bg: string; text: string; dot: string; border: string } {
  return (
    SEVERIDAD_COLORS[severidad] ?? {
      bg: "bg-slate-500/15",
      text: "text-slate-400",
      dot: "bg-slate-400",
      border: "border-slate-500/30",
    }
  );
}

/**
 * Format an ISO date string to a human-readable locale date (es-CO).
 */
export function formatDate(date: string): string {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(new Date(date));
  } catch {
    return date;
  }
}

/**
 * Format an ISO date string as a relative time expression (e.g. "hace 3 dias").
 */
export function formatDateRelative(date: string): string {
  if (!date) return "";
  try {
    const now = Date.now();
    const then = new Date(date).getTime();
    const diffMs = now - then;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffSec < 60) return "hace un momento";
    if (diffMin < 60) return `hace ${diffMin} min`;
    if (diffHour < 24) return `hace ${diffHour}h`;
    if (diffDay === 1) return "ayer";
    if (diffDay < 30) return `hace ${diffDay} dias`;
    if (diffDay < 365) return `hace ${Math.floor(diffDay / 30)} meses`;
    return `hace ${Math.floor(diffDay / 365)} anos`;
  } catch {
    return date;
  }
}

/**
 * Get a short date format (DD/MM/YYYY).
 */
export function formatDateShort(date: string): string {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(date));
  } catch {
    return date;
  }
}

/**
 * Calculate record completeness percentage based on filled fields.
 */
export function calcularCompletitud(paciente: Partial<Paciente>): number {
  const fields = [
    paciente.tipo_documento,
    paciente.numero_documento,
    paciente.primer_nombre,
    paciente.primer_apellido,
    paciente.fecha_nacimiento,
    paciente.sexo_biologico,
    paciente.celular_principal,
    paciente.correo,
    paciente.direccion,
    paciente.departamento,
    paciente.municipio,
    paciente.aseguramiento?.eps_codigo,
    paciente.aseguramiento?.regimen,
    paciente.grupo_sanguineo,
    paciente.rh,
    paciente.peso_kg,
    paciente.estatura_cm,
  ];

  const filled = fields.filter((f) => f !== undefined && f !== null && f !== "").length;
  const base = Math.round((filled / fields.length) * 70);

  // Bonus for having sub-entities
  let bonus = 0;
  if (paciente.contactos && paciente.contactos.length > 0) bonus += 10;
  if (paciente.consentimientos && paciente.consentimientos.length > 0) bonus += 10;
  if (paciente.alergias !== undefined) bonus += 5;
  if (paciente.condiciones !== undefined) bonus += 5;

  return Math.min(100, base + bonus);
}

/**
 * Check if a patient is a minor (< 18 years).
 */
export function esMenorDeEdad(fechaNacimiento: string): boolean {
  return calcularEdad(fechaNacimiento) < 18;
}

/**
 * Get IMC classification label.
 */
export function getIMCClassification(imc: number): { label: string; color: string } {
  if (imc <= 0) return { label: "Sin datos", color: "text-slate-400" };
  if (imc < 18.5) return { label: "Bajo peso", color: "text-blue-400" };
  if (imc < 25) return { label: "Normal", color: "text-emerald-400" };
  if (imc < 30) return { label: "Sobrepeso", color: "text-yellow-400" };
  if (imc < 35) return { label: "Obesidad I", color: "text-orange-400" };
  if (imc < 40) return { label: "Obesidad II", color: "text-orange-500" };
  return { label: "Obesidad III", color: "text-rose-400" };
}
