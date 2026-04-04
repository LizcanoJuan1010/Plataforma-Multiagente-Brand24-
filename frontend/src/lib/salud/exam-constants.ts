/* =================================================================
   Salud 360 – Medical Exams Module – Constants & Mappings
   ================================================================= */

// ----------------------------------------------------------------
// Exam status (estado) configuration
// ----------------------------------------------------------------

export const EXAM_ESTADOS: Record<
  string,
  { label: string; bg: string; text: string; dot: string }
> = {
  borrador: {
    label: "Borrador",
    bg: "bg-slate-500/15",
    text: "text-slate-400",
    dot: "bg-slate-400",
  },
  solicitado: {
    label: "Solicitado",
    bg: "bg-blue-500/15",
    text: "text-blue-400",
    dot: "bg-blue-400",
  },
  en_proceso: {
    label: "En Proceso",
    bg: "bg-amber-500/15",
    text: "text-amber-400",
    dot: "bg-amber-400",
  },
  resultados_disponibles: {
    label: "Resultados",
    bg: "bg-purple-500/15",
    text: "text-purple-400",
    dot: "bg-purple-400",
  },
  interpretado: {
    label: "Interpretado",
    bg: "bg-cyan-500/15",
    text: "text-cyan-400",
    dot: "bg-cyan-400",
  },
  validado: {
    label: "Validado",
    bg: "bg-emerald-500/15",
    text: "text-emerald-400",
    dot: "bg-emerald-400",
  },
  archivado: {
    label: "Archivado",
    bg: "bg-slate-500/15",
    text: "text-slate-500",
    dot: "bg-slate-500",
  },
};

export const EXAM_ESTADO_OPTIONS = Object.entries(EXAM_ESTADOS).map(
  ([codigo, cfg]) => ({ codigo, nombre: cfg.label })
);

// ----------------------------------------------------------------
// Result value state colors (estado_valor)
// ----------------------------------------------------------------

export const ESTADO_VALOR_COLORS: Record<
  string,
  { bg: string; text: string; dot: string; border: string; barColor: string }
> = {
  critico_bajo: {
    bg: "bg-rose-500/15",
    text: "text-rose-400",
    dot: "bg-rose-400",
    border: "border-rose-500/30",
    barColor: "bg-rose-500",
  },
  bajo: {
    bg: "bg-blue-500/15",
    text: "text-blue-400",
    dot: "bg-blue-400",
    border: "border-blue-500/30",
    barColor: "bg-blue-500",
  },
  normal: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-400",
    dot: "bg-emerald-400",
    border: "border-emerald-500/30",
    barColor: "bg-emerald-500",
  },
  alto: {
    bg: "bg-orange-500/15",
    text: "text-orange-400",
    dot: "bg-orange-400",
    border: "border-orange-500/30",
    barColor: "bg-orange-500",
  },
  critico_alto: {
    bg: "bg-rose-500/15",
    text: "text-rose-400",
    dot: "bg-rose-400",
    border: "border-rose-500/30",
    barColor: "bg-rose-500",
  },
};

// ----------------------------------------------------------------
// Trend icons mapping (tendencia)
// ----------------------------------------------------------------

export const TENDENCIA_CONFIG: Record<
  string,
  { icon: string; label: string; color: string }
> = {
  ascendente: {
    icon: "TrendingUp",
    label: "Ascendente",
    color: "text-orange-400",
  },
  descendente: {
    icon: "TrendingDown",
    label: "Descendente",
    color: "text-blue-400",
  },
  estable: {
    icon: "Minus",
    label: "Estable",
    color: "text-slate-400",
  },
};

// ----------------------------------------------------------------
// Category icon mapping
// ----------------------------------------------------------------

export const CATEGORIA_ICONS: Record<
  string,
  { icon: string; color: string; bg: string }
> = {
  laboratorio: {
    icon: "TestTubes",
    color: "text-purple-400",
    bg: "bg-purple-500/15",
  },
  imagenologia: {
    icon: "Scan",
    color: "text-cyan-400",
    bg: "bg-cyan-500/15",
  },
  cardiologia: {
    icon: "HeartPulse",
    color: "text-rose-400",
    bg: "bg-rose-500/15",
  },
  neurologia: {
    icon: "Brain",
    color: "text-indigo-400",
    bg: "bg-indigo-500/15",
  },
  oftalmologia: {
    icon: "Eye",
    color: "text-sky-400",
    bg: "bg-sky-500/15",
  },
  audiologia: {
    icon: "Ear",
    color: "text-amber-400",
    bg: "bg-amber-500/15",
  },
  patologia: {
    icon: "Microscope",
    color: "text-pink-400",
    bg: "bg-pink-500/15",
  },
  endoscopia: {
    icon: "ScanLine",
    color: "text-teal-400",
    bg: "bg-teal-500/15",
  },
  genetica: {
    icon: "Dna",
    color: "text-emerald-400",
    bg: "bg-emerald-500/15",
  },
  otro: {
    icon: "FileText",
    color: "text-slate-400",
    bg: "bg-slate-500/15",
  },
};

// ----------------------------------------------------------------
// Alert level colors
// ----------------------------------------------------------------

export const ALERT_LEVEL_COLORS: Record<
  string,
  { bg: string; text: string; border: string; dot: string }
> = {
  critico: {
    bg: "bg-rose-500/10",
    text: "text-rose-400",
    border: "border-rose-500/30",
    dot: "bg-rose-400",
  },
  alto: {
    bg: "bg-orange-500/10",
    text: "text-orange-400",
    border: "border-orange-500/30",
    dot: "bg-orange-400",
  },
  medio: {
    bg: "bg-amber-500/10",
    text: "text-amber-400",
    border: "border-amber-500/30",
    dot: "bg-amber-400",
  },
  bajo: {
    bg: "bg-blue-500/10",
    text: "text-blue-400",
    border: "border-blue-500/30",
    dot: "bg-blue-400",
  },
  info: {
    bg: "bg-slate-500/10",
    text: "text-slate-400",
    border: "border-slate-500/30",
    dot: "bg-slate-400",
  },
};
