/* =================================================================
   Salud 360 – Allergy Module Constants
   ================================================================= */

// ---- Severity options with colors ----

export const SEVERIDAD_OPTIONS = [
  {
    codigo: "leve",
    nombre: "Leve",
    color: { bg: "bg-blue-500/15", text: "text-blue-400", dot: "bg-blue-400", border: "border-blue-500/30" },
  },
  {
    codigo: "moderada",
    nombre: "Moderada",
    color: { bg: "bg-yellow-500/15", text: "text-yellow-400", dot: "bg-yellow-400", border: "border-yellow-500/30" },
  },
  {
    codigo: "severa",
    nombre: "Severa",
    color: { bg: "bg-orange-500/15", text: "text-orange-400", dot: "bg-orange-400", border: "border-orange-500/30" },
  },
  {
    codigo: "anafilaxia",
    nombre: "Anafilaxia",
    color: { bg: "bg-rose-500/15", text: "text-rose-400", dot: "bg-rose-400", border: "border-rose-500/30" },
  },
] as const;

export const SEVERIDAD_COLOR_MAP: Record<string, { bg: string; text: string; dot: string; border: string }> = {
  leve: { bg: "bg-blue-500/15", text: "text-blue-400", dot: "bg-blue-400", border: "border-blue-500/30" },
  moderada: { bg: "bg-yellow-500/15", text: "text-yellow-400", dot: "bg-yellow-400", border: "border-yellow-500/30" },
  severa: { bg: "bg-orange-500/15", text: "text-orange-400", dot: "bg-orange-400", border: "border-orange-500/30" },
  anafilaxia: { bg: "bg-rose-500/15", text: "text-rose-400", dot: "bg-rose-400", border: "border-rose-500/30" },
};

// ---- Allergy state options ----

export const ESTADO_ALERGIA_OPTIONS = [
  { codigo: "activa", nombre: "Activa", color: { bg: "bg-emerald-500/15", text: "text-emerald-400" } },
  { codigo: "inactiva", nombre: "Inactiva", color: { bg: "bg-slate-500/15", text: "text-slate-400" } },
  { codigo: "resuelta", nombre: "Resuelta", color: { bg: "bg-blue-500/15", text: "text-blue-400" } },
  { codigo: "en_evaluacion", nombre: "En Evaluacion", color: { bg: "bg-yellow-500/15", text: "text-yellow-400" } },
] as const;

export const ESTADO_ALERGIA_COLOR_MAP: Record<string, { bg: string; text: string }> = {
  activa: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  inactiva: { bg: "bg-slate-500/15", text: "text-slate-400" },
  resuelta: { bg: "bg-blue-500/15", text: "text-blue-400" },
  en_evaluacion: { bg: "bg-yellow-500/15", text: "text-yellow-400" },
};

// ---- Data origin options ----

export const ORIGEN_DATO_OPTIONS = [
  { codigo: "reporte_paciente", nombre: "Reporte del paciente" },
  { codigo: "historia_clinica", nombre: "Historia clinica" },
  { codigo: "prueba_alergica", nombre: "Prueba alergica" },
  { codigo: "referencia_externa", nombre: "Referencia externa" },
  { codigo: "registro_manual", nombre: "Registro manual" },
  { codigo: "importacion", nombre: "Importacion" },
] as const;

// ---- Confirmation method options ----

export const METODO_CONFIRMACION_OPTIONS = [
  { codigo: "prueba_cutanea", nombre: "Prueba cutanea (prick test)" },
  { codigo: "prueba_sangre", nombre: "Prueba de sangre (IgE especifica)" },
  { codigo: "prueba_provocacion", nombre: "Prueba de provocacion" },
  { codigo: "diagnostico_clinico", nombre: "Diagnostico clinico" },
  { codigo: "historia_clinica", nombre: "Historia clinica documentada" },
  { codigo: "otro", nombre: "Otro" },
] as const;

// ---- Risk level colors ----

export const NIVEL_RIESGO_COLORS: Record<string, { bg: string; text: string }> = {
  bajo: { bg: "bg-blue-500/15", text: "text-blue-400" },
  medio: { bg: "bg-yellow-500/15", text: "text-yellow-400" },
  alto: { bg: "bg-orange-500/15", text: "text-orange-400" },
  critico: { bg: "bg-rose-500/15", text: "text-rose-400" },
};

// ---- Allergy type icon mapping (lucide icon names) ----

export const TIPO_ALERGIA_ICONS: Record<string, string> = {
  medicamento: "Pill",
  alimento: "Apple",
  ambiental: "Wind",
  contacto: "Hand",
  insecto: "Bug",
  latex: "Shield",
  otro: "HelpCircle",
};

// ---- Allergy type colors ----

export const TIPO_ALERGIA_COLORS: Record<string, { bg: string; text: string }> = {
  medicamento: { bg: "bg-purple-500/15", text: "text-purple-400" },
  alimento: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  ambiental: { bg: "bg-sky-500/15", text: "text-sky-400" },
  contacto: { bg: "bg-amber-500/15", text: "text-amber-400" },
  insecto: { bg: "bg-orange-500/15", text: "text-orange-400" },
  latex: { bg: "bg-pink-500/15", text: "text-pink-400" },
  otro: { bg: "bg-slate-500/15", text: "text-slate-400" },
};

// ---- Alert level colors ----

export const ALERT_LEVEL_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  info: { bg: "bg-blue-500/10", border: "border-blue-500/30", text: "text-blue-400" },
  warning: { bg: "bg-yellow-500/10", border: "border-yellow-500/30", text: "text-yellow-400" },
  high: { bg: "bg-orange-500/10", border: "border-orange-500/30", text: "text-orange-400" },
  critical: { bg: "bg-rose-500/10", border: "border-rose-500/30", text: "text-rose-400" },
};

// ---- Default form data ----

export const EMPTY_ALLERGY_FORM = {
  sustancia_id: "",
  sustancia_texto_libre: "",
  tipo_alergia: "medicamento",
  reacciones: [],
  severidad: "leve",
  fecha_primera_reaccion: "",
  confirmada_clinicamente: false,
  metodo_confirmacion: "",
  profesional_confirma: "",
  institucion_confirmacion: "",
  fecha_confirmacion: "",
  estado: "activa",
  tiene_epipen: false,
  plan_emergencia: "",
  origen_dato: "reporte_paciente",
  nivel_confianza: 50,
  notas_clinicas: "",
  notas_paciente: "",
} as const;
