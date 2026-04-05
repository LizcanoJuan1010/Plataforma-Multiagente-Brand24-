/* =================================================================
   Salud 360 – Medical Exams Module – TypeScript Interfaces
   ================================================================= */

export interface ExamCategory {
  codigo: string;
  nombre: string;
  descripcion: string;
  icono: string;
  color: string;
}

export interface ExamType {
  codigo: string;
  nombre: string;
  categoria_codigo: string;
  descripcion: string;
  codigo_cups: string;
  parametros_esperados: string[];
  requiere_ayuno: boolean;
}

export interface MedicalExam {
  id: string;
  paciente_id: string;
  categoria_codigo: string;
  tipo_examen_codigo: string;
  nombre_examen: string;
  fecha_solicitud: string;
  fecha_realizacion: string;
  fecha_resultado: string;
  profesional_solicitante: string;
  institucion_realizacion: string;
  estado: string;
  observaciones_medico: string;
  procesado_por_ia: boolean;
  tiene_alertas: boolean;
  alertas_count: number;
  alerta_maxima: string;
  origen_dato: string;
  resumen_ia?: string;
  interpretacion_ia?: string;
  created_at: string;
  // Enriched fields from get_exam detail endpoint
  archivos?: ExamFile[];
  ai_extractions?: any[];
  resultados?: ExamResult[];
  alertas?: ExamAlert[];
}

export interface ExamResult {
  id: string;
  examen_id: string;
  parametro_codigo: string;
  parametro_nombre: string;
  parametro_abreviatura: string;
  valor: number;
  valor_texto: string;
  unidad: string;
  rango_min: number;
  rango_max: number;
  estado_valor: string;
  desviacion_porcentaje: number;
  valor_anterior: number | null;
  tendencia: string;
  cambio_porcentaje: number | null;
  origen_dato: string;
  nivel_confianza: number;
  validado_por_humano: boolean;
}

export interface ExamFile {
  id: string;
  examen_id: string;
  nombre_archivo: string;
  mime_type: string;
  tamano_bytes: number;
  estado: string;
}

export interface ExamAlert {
  id: string;
  examen_id: string;
  nivel: string;
  tipo_alerta: string;
  titulo: string;
  mensaje: string;
  estado: string;
}

export interface ExamCreateForm {
  paciente_id: string;
  categoria_codigo: string;
  tipo_examen_codigo: string;
  nombre_examen: string;
  fecha_realizacion: string;
  fecha_resultado: string;
  profesional_solicitante: string;
  institucion_realizacion: string;
  observaciones_medico: string;
}

export interface ExamResultForm {
  parametro_codigo: string;
  parametro_nombre: string;
  valor: number | string;
  unidad: string;
  rango_min: number | string;
  rango_max: number | string;
}

export interface ExamParameter {
  codigo: string;
  nombre: string;
  abreviatura: string;
  unidad_principal: string;
  rangos_referencia: {
    rango_min: number;
    rango_max: number;
    genero?: string;
    edad_min?: number;
    edad_max?: number;
  }[];
}

export interface TrendPoint {
  fecha: string;
  valor: number;
  estado_valor: string;
  examen_id: string;
}

export interface ExamSummary {
  total_examenes: number;
  con_alertas: number;
  ultima_fecha: string;
  por_categoria: Record<string, number>;
}

// ---- AI Ingestion Types ----

export interface AIExtractedParam {
  nombre: string;
  codigo_sugerido: string;
  valor: number | string | null;
  valor_texto: string;
  unidad: string;
  rango_min: number | null;
  rango_max: number | null;
  estado: string;
  confianza: number;
  catalogo_match: boolean;
  catalogo_codigo?: string;
  catalogo_nombre?: string;
}

export interface ExamIngestionResult {
  ok: boolean;
  error?: string;
  archivo_id: string;
  extraccion_id: string;
  texto_extraido: string;
  texto_completo_chars: number;
  ai_extraction: {
    tipo_examen_detectado: string;
    tipo_examen_match?: { codigo: string; nombre: string; categoria_codigo: string };
    categoria_detectada: string;
    nombre_examen: string;
    fecha_detectada: string | null;
    institucion_detectada: string | null;
    profesional_detectado: string | null;
    parametros: AIExtractedParam[];
    resumen_clinico: string;
    hallazgos: string[];
    diagnosticos_sugeridos: { nombre: string; probabilidad: string; cie10: string }[];
    recomendaciones: string[];
    alertas: { nivel: string; mensaje: string }[];
    confianza_general: number;
  };
}

export interface ConfirmIngestionData {
  paciente_id: string;
  archivo_id: string;
  extraccion_id: string;
  categoria_codigo: string;
  tipo_examen_codigo: string;
  nombre_examen: string;
  fecha_realizacion: string;
  fecha_resultado: string;
  profesional_solicitante: string;
  institucion_realizacion: string;
  observaciones_medico: string;
  resumen_clinico: string;
  resultados: AIExtractedParam[];
}

// ---- Phase 3: Appointment Relations, Timeline, Trends ----

export interface ExamAppointmentRelation {
  id: string;
  examen_id: string;
  cita_id: string;
  tipo_relacion: string;
  notas: string;
  cita?: { id: string; title: string; date: string; specialty: string; status: string };
}

export interface ExamTimelineItem {
  id: string;
  tipo: string;
  titulo: string;
  categoria: string;
  fecha: string;
  estado: string;
  institucion: string;
  resultados_count: number;
  alertas_count: number;
  tiene_alertas: boolean;
  procesado_por_ia: boolean;
}

export interface ParameterTrendData {
  parametro: string;
  total_mediciones: number;
  puntos: TrendPoint[];
}

// ---- Phase 4: Advanced AI Types ----

export interface ConsolidatedSummary {
  resumen_general: string;
  hallazgos_clave: string[];
  factores_riesgo: string[];
  areas_mejora: string[];
  seguimiento_recomendado: string[];
  examenes_prioritarios: string[];
}

export interface ExamSuggestion {
  tipo_examen: string;
  nombre: string;
  razon: string;
  prioridad: "alta" | "media" | "baja";
  frecuencia_recomendada: string;
  ultima_fecha?: string;
}

export interface LongitudinalPattern {
  parametro: string;
  patron: string;
  severidad: string;
  descripcion: string;
  recomendacion: string;
}

export interface PatternAnalysis {
  patrones: LongitudinalPattern[];
  correlaciones: string[];
  advertencias: string[];
  recomendaciones: string[];
}

export interface ExamComparison {
  resumen: string;
  cambios: { parametro: string; antes: string; despues: string; cambio: string; significancia: string }[];
  mejoras: string[];
  deterioros: string[];
  recomendaciones: string[];
}

export interface ExamAnalytics {
  total_examenes: number;
  por_categoria: Record<string, number>;
  por_estado: Record<string, number>;
  alertas_activas: number;
  ultimo_examen: string;
  examenes_este_mes: number;
}
