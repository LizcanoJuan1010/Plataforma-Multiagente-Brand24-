/* =================================================================
   Salud 360 – Allergy Module TypeScript type definitions
   ================================================================= */

// ---- Substance from catalog ----

export interface CrossReactivity {
  sustancia_codigo: string;
  nombre: string;
  probabilidad: number;
}

export interface AllergenAlias {
  alias: string;
  idioma: string;
  tipo_alias: string;
  region?: string;
}

export interface AllergenComponent {
  nombre: string;
  tipo_componente: string;
  causa_reaccion: boolean;
  nivel_riesgo: string;
  palabras_clave_etiqueta: string[];
}

export interface AllergenSubstance {
  id: string;
  codigo: string;
  nombre_principal: string;
  nombre_cientifico?: string;
  tipo_alergia: string;
  grupo?: string;
  subgrupo?: string;
  nivel_riesgo_base: string;
  puede_causar_anafilaxia: boolean;
  reactividad_cruzada: CrossReactivity[];
  aliases?: AllergenAlias[];
  componentes?: AllergenComponent[];
}

// ---- Patient allergy ----

export interface AllergyReaction {
  tipo: string;
  descripcion?: string;
}

export interface PatientAllergy {
  id: string;
  paciente_id: string;
  sustancia_id?: string;
  sustancia_texto_libre?: string;
  sustancia_nombre: string;
  tipo_alergia: string;
  reacciones: AllergyReaction[];
  severidad: string;
  fecha_primera_reaccion?: string;
  confirmada_clinicamente: boolean;
  metodo_confirmacion?: string;
  profesional_confirma?: string;
  estado: string;
  tiene_epipen: boolean;
  plan_emergencia?: string;
  origen_dato: string;
  nivel_confianza: number;
  notas_clinicas?: string;
  notas_paciente?: string;
  created_at: string;
  updated_at: string;
  // Enriched data from catalog
  reactividad_cruzada?: CrossReactivity[];
  componentes?: AllergenComponent[];
}

// ---- Form data for creating/editing ----

export interface PatientAllergyFormData {
  sustancia_id: string;
  sustancia_texto_libre: string;
  tipo_alergia: string;
  reacciones: AllergyReaction[];
  severidad: string;
  fecha_primera_reaccion: string;
  confirmada_clinicamente: boolean;
  metodo_confirmacion: string;
  profesional_confirma: string;
  institucion_confirmacion: string;
  fecha_confirmacion: string;
  estado: string;
  tiene_epipen: boolean;
  plan_emergencia: string;
  origen_dato: string;
  nivel_confianza: number;
  notas_clinicas: string;
  notas_paciente: string;
}

// ---- Alert ----

export interface AllergyAlert {
  id: string;
  nivel_alerta: string;
  mensaje: string;
  sustancia_nombre: string;
  tipo_match: string;
  confianza: number;
  estado: string;
  created_at: string;
}

// ---- Allergy types catalog ----

export interface AllergyType {
  codigo: string;
  nombre: string;
  icono: string;
  color: string;
}

// ---- Reaction type ----

export interface ReactionType {
  codigo: string;
  nombre: string;
  descripcion: string;
  gravedad_asociada: string;
}

// ---- Clinical summary ----

export interface AllergyClinicalSummary {
  total_alergias_activas: number;
  tiene_anafilaxia: boolean;
  tiene_epipen: boolean;
  alergias_por_tipo: Record<string, number>;
  alertas_activas: number;
  sustancias_criticas: string[];
}
