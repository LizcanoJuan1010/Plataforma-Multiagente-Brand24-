/* =================================================================
   Salud 360 – TypeScript type definitions
   Matches the backend schemas for the Patient Registration module
   ================================================================= */

// ---- Enums as const objects + union types ----

export const ESTADOS_PACIENTE = {
  ACTIVO: "activo",
  INACTIVO: "inactivo",
  FALLECIDO: "fallecido",
  RETIRADO: "retirado",
} as const;
export type EstadoPaciente = (typeof ESTADOS_PACIENTE)[keyof typeof ESTADOS_PACIENTE];

export const TIPOS_DOCUMENTO = {
  CC: "CC",
  TI: "TI",
  CE: "CE",
  PA: "PA",
  RC: "RC",
  NIT: "NIT",
  PE: "PE",
} as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[keyof typeof TIPOS_DOCUMENTO];

export const SEXOS_BIOLOGICOS = {
  MASCULINO: "masculino",
  FEMENINO: "femenino",
  INTERSEXUAL: "intersexual",
  NO_ESPECIFICADO: "no_especificado",
} as const;
export type SexoBiologico = (typeof SEXOS_BIOLOGICOS)[keyof typeof SEXOS_BIOLOGICOS];

export const GENEROS = {
  MASCULINO: "masculino",
  FEMENINO: "femenino",
  NO_BINARIO: "no_binario",
  OTRO: "otro",
  PREFIERE_NO_DECIR: "prefiere_no_decir",
} as const;
export type Genero = (typeof GENEROS)[keyof typeof GENEROS];

export const ZONAS = {
  URBANA: "urbana",
  RURAL: "rural",
} as const;
export type Zona = (typeof ZONAS)[keyof typeof ZONAS];

export const REGIMENES = {
  CONTRIBUTIVO: "contributivo",
  SUBSIDIADO: "subsidiado",
  ESPECIAL: "especial",
  NO_AFILIADO: "no_afiliado",
} as const;
export type Regimen = (typeof REGIMENES)[keyof typeof REGIMENES];

export const ESTADOS_AFILIACION = {
  ACTIVA: "activa",
  SUSPENDIDA: "suspendida",
  RETIRADA: "retirada",
  EN_MORA: "en_mora",
} as const;
export type EstadoAfiliacion = (typeof ESTADOS_AFILIACION)[keyof typeof ESTADOS_AFILIACION];

export const GRUPOS_SANGUINEOS = {
  A: "A",
  B: "B",
  AB: "AB",
  O: "O",
} as const;
export type GrupoSanguineo = (typeof GRUPOS_SANGUINEOS)[keyof typeof GRUPOS_SANGUINEOS];

export const FACTORES_RH = {
  POSITIVO: "+",
  NEGATIVO: "-",
} as const;
export type FactorRh = (typeof FACTORES_RH)[keyof typeof FACTORES_RH];

export const SEVERIDADES_ALERGIA = {
  LEVE: "leve",
  MODERADA: "moderada",
  SEVERA: "severa",
  MORTAL: "mortal",
} as const;
export type SeveridadAlergia = (typeof SEVERIDADES_ALERGIA)[keyof typeof SEVERIDADES_ALERGIA];

export const TIPOS_ALERGIA = {
  MEDICAMENTO: "medicamento",
  ALIMENTO: "alimento",
  AMBIENTAL: "ambiental",
  CONTACTO: "contacto",
  OTRO: "otro",
} as const;
export type TipoAlergia = (typeof TIPOS_ALERGIA)[keyof typeof TIPOS_ALERGIA];

export const ESTADOS_CONDICION = {
  ACTIVA: "activa",
  RESUELTA: "resuelta",
  EN_REMISION: "en_remision",
  CRONICA: "cronica",
} as const;
export type EstadoCondicion = (typeof ESTADOS_CONDICION)[keyof typeof ESTADOS_CONDICION];

export const ESTADOS_MEDICAMENTO = {
  ACTIVO: "activo",
  SUSPENDIDO: "suspendido",
  COMPLETADO: "completado",
} as const;
export type EstadoMedicamento = (typeof ESTADOS_MEDICAMENTO)[keyof typeof ESTADOS_MEDICAMENTO];

export const VIAS_ADMINISTRACION = {
  ORAL: "oral",
  SUBLINGUAL: "sublingual",
  TOPICA: "topica",
  INTRAVENOSA: "intravenosa",
  INTRAMUSCULAR: "intramuscular",
  SUBCUTANEA: "subcutanea",
  INHALATORIA: "inhalatoria",
  RECTAL: "rectal",
  OFTALMICA: "oftalmica",
  OTICA: "otica",
} as const;
export type ViaAdministracion = (typeof VIAS_ADMINISTRACION)[keyof typeof VIAS_ADMINISTRACION];

export const TIPOS_ANTECEDENTE = {
  FAMILIAR: "familiar",
  PERSONAL: "personal",
  QUIRURGICO: "quirurgico",
  TRAUMATICO: "traumatico",
  FARMACOLOGICO: "farmacologico",
  TOXICO: "toxico",
  GINECOLOGICO: "ginecologico",
} as const;
export type TipoAntecedente = (typeof TIPOS_ANTECEDENTE)[keyof typeof TIPOS_ANTECEDENTE];

export const TIPOS_ADJUNTO = {
  EXAMEN: "examen",
  FORMULA: "formula",
  IMAGEN_DIAGNOSTICA: "imagen_diagnostica",
  HISTORIA_CLINICA: "historia_clinica",
  CONSENTIMIENTO: "consentimiento",
  OTRO: "otro",
} as const;
export type TipoAdjunto = (typeof TIPOS_ADJUNTO)[keyof typeof TIPOS_ADJUNTO];

export const TIPOS_CONSENTIMIENTO = {
  TRATAMIENTO_DATOS: "tratamiento_datos",
  HISTORIA_CLINICA: "historia_clinica",
  TELEMEDICINA: "telemedicina",
  INVESTIGACION: "investigacion",
  NOTIFICACIONES: "notificaciones",
} as const;
export type TipoConsentimiento = (typeof TIPOS_CONSENTIMIENTO)[keyof typeof TIPOS_CONSENTIMIENTO];

export const MEDIOS_ACEPTACION = {
  DIGITAL: "digital",
  FISICO: "fisico",
  VERBAL: "verbal",
} as const;
export type MedioAceptacion = (typeof MEDIOS_ACEPTACION)[keyof typeof MEDIOS_ACEPTACION];

export const ORIGENES_DATO = {
  REGISTRO_MANUAL: "registro_manual",
  IMPORTACION: "importacion",
  INTEGRACION: "integracion",
  AUTOREGISTRO: "autoregistro",
} as const;
export type OrigenDato = (typeof ORIGENES_DATO)[keyof typeof ORIGENES_DATO];

export const TIPOS_CONTACTO = {
  FAMILIAR: "familiar",
  AMIGO: "amigo",
  CUIDADOR: "cuidador",
  REPRESENTANTE_LEGAL: "representante_legal",
  OTRO: "otro",
} as const;
export type TipoContacto = (typeof TIPOS_CONTACTO)[keyof typeof TIPOS_CONTACTO];

// ---- Main entity interfaces ----

export interface Paciente {
  id: string;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  primer_nombre: string;
  segundo_nombre?: string;
  primer_apellido: string;
  segundo_apellido?: string;
  fecha_nacimiento: string;
  sexo_biologico: SexoBiologico;
  genero?: Genero;
  estado: EstadoPaciente;

  // Contact
  celular_principal?: string;
  celular_secundario?: string;
  correo?: string;
  direccion?: string;
  departamento?: string;
  municipio?: string;
  zona?: Zona;

  // Insurance
  aseguramiento?: Aseguramiento;

  // Photo
  foto_url?: string;

  // Clinical
  grupo_sanguineo?: GrupoSanguineo;
  rh?: FactorRh;
  peso_kg?: number;
  estatura_cm?: number;
  alergias: Alergia[];
  condiciones: Condicion[];
  medicamentos: Medicamento[];
  antecedentes: Antecedente[];

  // Support network
  contactos: Contacto[];

  // Consents
  consentimientos: Consentimiento[];

  // Attachments
  adjuntos: Adjunto[];

  // Metadata
  completitud: number | Record<string, boolean>; // number 0-100 or backend dict
  origen_dato: OrigenDato;
  created_at: string;
  updated_at: string;
  created_by?: string;
}

export interface PacienteCreate {
  tipo_documento: TipoDocumento;
  numero_documento: string;
  primer_nombre: string;
  segundo_nombre?: string;
  primer_apellido: string;
  segundo_apellido?: string;
  fecha_nacimiento: string;
  sexo_biologico: SexoBiologico;
  genero?: Genero;

  celular_principal?: string;
  celular_secundario?: string;
  correo?: string;
  direccion?: string;
  departamento?: string;
  municipio?: string;
  zona?: Zona;

  aseguramiento?: AseguramientoCreate;

  grupo_sanguineo?: GrupoSanguineo;
  rh?: FactorRh;
  peso_kg?: number;
  estatura_cm?: number;
  alergias?: AlergiaCreate[];
  condiciones?: CondicionCreate[];
  medicamentos?: MedicamentoCreate[];
  antecedentes?: AntecedenteCreate[];

  contactos?: ContactoCreate[];
  consentimientos?: ConsentimientoCreate[];

  origen_dato?: OrigenDato;
}

export interface PacienteUpdate extends Partial<PacienteCreate> {}

// ---- Sub-entity interfaces ----

export interface Contacto {
  id: string;
  paciente_id: string;
  nombre_completo: string;
  tipo: TipoContacto;
  parentesco: string;
  celular: string;
  correo?: string;
  es_acudiente: boolean;
  created_at: string;
}

export interface ContactoCreate {
  nombre_completo: string;
  tipo: TipoContacto;
  parentesco: string;
  celular: string;
  correo?: string;
  es_acudiente?: boolean;
}

export interface Aseguramiento {
  id: string;
  paciente_id: string;
  eps_codigo: string;
  eps_nombre: string;
  regimen: Regimen;
  ips_primaria?: string;
  estado_afiliacion: EstadoAfiliacion;
  observaciones?: string;
  updated_at: string;
}

export interface AseguramientoCreate {
  eps_codigo: string;
  regimen: Regimen;
  ips_primaria?: string;
  estado_afiliacion?: EstadoAfiliacion;
  observaciones?: string;
}

export interface Alergia {
  id: string;
  paciente_id: string;
  tipo: TipoAlergia;
  sustancia: string;
  reaccion: string;
  severidad: SeveridadAlergia;
  confirmada: boolean;
  fecha_deteccion?: string;
  created_at: string;
}

export interface AlergiaCreate {
  tipo: TipoAlergia;
  sustancia: string;
  reaccion: string;
  severidad: SeveridadAlergia;
  confirmada?: boolean;
  fecha_deteccion?: string;
}

export interface Condicion {
  id: string;
  paciente_id: string;
  codigo_cie10?: string;
  nombre: string;
  estado: EstadoCondicion;
  fecha_diagnostico?: string;
  notas?: string;
  created_at: string;
}

export interface CondicionCreate {
  codigo_cie10?: string;
  nombre: string;
  estado: EstadoCondicion;
  fecha_diagnostico?: string;
  notas?: string;
}

export interface Medicamento {
  id: string;
  paciente_id: string;
  nombre: string;
  principio_activo?: string;
  dosis: string;
  via_administracion: ViaAdministracion;
  frecuencia: string;
  estado: EstadoMedicamento;
  fecha_inicio: string;
  fecha_fin?: string;
  prescrito_por?: string;
  notas?: string;
  created_at: string;
}

export interface MedicamentoCreate {
  nombre: string;
  principio_activo?: string;
  dosis: string;
  via_administracion: ViaAdministracion;
  frecuencia: string;
  estado?: EstadoMedicamento;
  fecha_inicio: string;
  fecha_fin?: string;
  prescrito_por?: string;
  notas?: string;
}

export interface Antecedente {
  id: string;
  paciente_id: string;
  tipo: TipoAntecedente;
  descripcion: string;
  fecha?: string;
  parentesco?: string; // for familiar
  notas?: string;
  created_at: string;
}

export interface AntecedenteCreate {
  tipo: TipoAntecedente;
  descripcion: string;
  fecha?: string;
  parentesco?: string;
  notas?: string;
}

export interface Consentimiento {
  id: string;
  paciente_id: string;
  tipo: TipoConsentimiento;
  aceptado: boolean;
  fecha_aceptacion: string;
  medio_aceptacion: MedioAceptacion;
  version?: string;
  ip_address?: string;
  created_at: string;
}

export interface ConsentimientoCreate {
  tipo: TipoConsentimiento;
  aceptado: boolean;
  fecha_aceptacion?: string;
  medio_aceptacion: MedioAceptacion;
  version?: string;
}

export interface Adjunto {
  id: string;
  paciente_id: string;
  tipo: TipoAdjunto;
  nombre_archivo: string;
  url: string;
  mime_type: string;
  tamano_bytes: number;
  descripcion?: string;
  uploaded_by?: string;
  created_at: string;
}

// ---- Audit & Timeline ----

export interface AuditoriaEntry {
  id: string;
  paciente_id: string;
  accion: string;
  campo?: string;
  valor_anterior?: string;
  valor_nuevo?: string;
  usuario: string;
  ip_address?: string;
  created_at: string;
}

export interface TimelineEntry {
  id: string;
  paciente_id: string;
  tipo: string;
  titulo: string;
  descripcion: string;
  icono?: string;
  actor?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

// ---- Paginated response ----

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

// ---- Catalog types ----

export interface CatalogItem {
  codigo: string;
  nombre: string;
  grupo?: string;
}

export interface EpsCatalogItem extends CatalogItem {
  regimen: Regimen;
  estado: "activa" | "en_liquidacion";
}

export interface MunicipioCatalogItem {
  codigo: string;
  nombre: string;
  departamento_codigo: string;
}

// ---- Wizard data shape ----

export interface PatientFormData {
  // Step 1 – Identification
  tipo_documento: TipoDocumento;
  numero_documento: string;
  primer_nombre: string;
  segundo_nombre: string;
  primer_apellido: string;
  segundo_apellido: string;
  fecha_nacimiento: string;
  sexo_biologico: SexoBiologico;
  genero: Genero | "";

  // Step 2 – Contact
  celular_principal: string;
  celular_secundario: string;
  correo: string;
  direccion: string;
  departamento: string;
  municipio: string;
  zona: Zona | "";

  // Step 3 – Insurance
  eps_codigo: string;
  regimen: Regimen | "";
  ips_primaria: string;
  estado_afiliacion: EstadoAfiliacion | "";
  aseguramiento_observaciones: string;

  // Step 4 – Clinical
  grupo_sanguineo: GrupoSanguineo | "";
  rh: FactorRh | "";
  peso_kg: string;
  estatura_cm: string;
  alergias: AlergiaCreate[];
  condiciones: CondicionCreate[];
  medicamentos: MedicamentoCreate[];

  // Step 5 – Support network
  contactos: ContactoCreate[];

  // Step 6 – Consents
  consentimientos: ConsentimientoCreate[];
}
