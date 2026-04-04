/* =================================================================
   Salud 360 – Zod 4 validation schemas
   ================================================================= */

import { z } from "zod";

// ---- Step 1: Identification ----

export const pacienteCreateSchema = z.object({
  tipo_documento: z.string().min(1, "Tipo de documento es obligatorio"),
  numero_documento: z
    .string()
    .min(3, "Minimo 3 caracteres")
    .max(20, "Maximo 20 caracteres")
    .regex(/^[a-zA-Z0-9]+$/, "Solo caracteres alfanumericos"),
  primer_nombre: z
    .string()
    .min(2, "Minimo 2 caracteres")
    .max(60, "Maximo 60 caracteres"),
  segundo_nombre: z.string().max(60).optional().or(z.literal("")),
  primer_apellido: z
    .string()
    .min(2, "Minimo 2 caracteres")
    .max(60, "Maximo 60 caracteres"),
  segundo_apellido: z.string().max(60).optional().or(z.literal("")),
  fecha_nacimiento: z
    .string()
    .min(1, "Fecha de nacimiento es obligatoria")
    .refine(
      (val) => {
        const d = new Date(val);
        return !isNaN(d.getTime()) && d <= new Date();
      },
      { message: "Fecha de nacimiento invalida o futura" }
    ),
  sexo_biologico: z.string().min(1, "Sexo biologico es obligatorio"),
  genero: z.string().optional().or(z.literal("")),
});

// ---- Step 2: Contact ----

export const pacienteContactoSchema = z.object({
  celular_principal: z
    .string()
    .min(7, "Minimo 7 digitos")
    .max(15, "Maximo 15 digitos")
    .regex(/^[0-9+\s()-]+$/, "Formato de celular invalido")
    .optional()
    .or(z.literal("")),
  celular_secundario: z
    .string()
    .max(15)
    .regex(/^[0-9+\s()-]*$/, "Formato invalido")
    .optional()
    .or(z.literal("")),
  correo: z
    .string()
    .email("Correo electronico invalido")
    .optional()
    .or(z.literal("")),
  direccion: z.string().max(200).optional().or(z.literal("")),
  departamento: z.string().optional().or(z.literal("")),
  municipio: z.string().optional().or(z.literal("")),
  zona: z.string().optional().or(z.literal("")),
});

// ---- Step 3: Insurance ----

export const pacienteAseguramientoSchema = z.object({
  eps_codigo: z.string().optional().or(z.literal("")),
  regimen: z.string().optional().or(z.literal("")),
  ips_primaria: z.string().max(200).optional().or(z.literal("")),
  estado_afiliacion: z.string().optional().or(z.literal("")),
  aseguramiento_observaciones: z
    .string()
    .max(500)
    .optional()
    .or(z.literal("")),
});

// ---- Sub-entity schemas ----

export const alergiaSchema = z.object({
  tipo: z.string().min(1, "Tipo es obligatorio"),
  sustancia: z.string().min(1, "Sustancia es obligatoria"),
  reaccion: z.string().min(1, "Reaccion es obligatoria"),
  severidad: z.string().min(1, "Severidad es obligatoria"),
  confirmada: z.boolean().optional(),
  fecha_deteccion: z.string().optional().or(z.literal("")),
});

export const condicionSchema = z.object({
  codigo_cie10: z.string().optional().or(z.literal("")),
  nombre: z.string().min(1, "Nombre de la condicion es obligatorio"),
  estado: z.string().min(1, "Estado es obligatorio"),
  fecha_diagnostico: z.string().optional().or(z.literal("")),
  notas: z.string().optional().or(z.literal("")),
});

export const medicamentoSchema = z.object({
  nombre: z.string().min(1, "Nombre del medicamento es obligatorio"),
  principio_activo: z.string().optional().or(z.literal("")),
  dosis: z.string().min(1, "Dosis es obligatoria"),
  via_administracion: z.string().min(1, "Via de administracion es obligatoria"),
  frecuencia: z.string().min(1, "Frecuencia es obligatoria"),
  estado: z.string().optional().or(z.literal("")),
  fecha_inicio: z.string().min(1, "Fecha de inicio es obligatoria"),
  fecha_fin: z.string().optional().or(z.literal("")),
  prescrito_por: z.string().optional().or(z.literal("")),
  notas: z.string().optional().or(z.literal("")),
});

export const contactoEmergenciaSchema = z.object({
  nombre_completo: z.string().min(2, "Nombre es obligatorio"),
  tipo: z.string().min(1, "Tipo de contacto es obligatorio"),
  parentesco: z.string().min(1, "Parentesco es obligatorio"),
  celular: z
    .string()
    .min(7, "Minimo 7 digitos")
    .regex(/^[0-9+\s()-]+$/, "Formato invalido"),
  correo: z.string().email("Correo invalido").optional().or(z.literal("")),
  es_acudiente: z.boolean().optional(),
});

export const consentimientoSchema = z.object({
  tipo: z.string().min(1, "Tipo es obligatorio"),
  aceptado: z.boolean(),
  fecha_aceptacion: z.string().optional().or(z.literal("")),
  medio_aceptacion: z.string().min(1, "Medio de aceptacion es obligatorio"),
  version: z.string().optional().or(z.literal("")),
});
