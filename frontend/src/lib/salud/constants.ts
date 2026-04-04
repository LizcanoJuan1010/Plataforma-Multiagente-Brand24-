/* =================================================================
   Salud 360 – Static catalogs and constants
   ================================================================= */

// ---- Document types ----
export const TIPOS_DOCUMENTO_OPTIONS = [
  { codigo: "CC", nombre: "Cedula de Ciudadania" },
  { codigo: "TI", nombre: "Tarjeta de Identidad" },
  { codigo: "CE", nombre: "Cedula de Extranjeria" },
  { codigo: "PA", nombre: "Pasaporte" },
  { codigo: "RC", nombre: "Registro Civil" },
  { codigo: "NIT", nombre: "NIT" },
  { codigo: "PE", nombre: "Permiso Especial de Permanencia" },
] as const;

// ---- EPS list (most common in Colombia) ----
export const EPS_LIST = [
  { codigo: "EPS001", nombre: "Sura EPS", regimen: "contributivo" as const },
  { codigo: "EPS002", nombre: "Sanitas", regimen: "contributivo" as const },
  { codigo: "EPS003", nombre: "Compensar", regimen: "contributivo" as const },
  { codigo: "EPS004", nombre: "Famisanar", regimen: "contributivo" as const },
  { codigo: "EPS005", nombre: "Salud Total", regimen: "contributivo" as const },
  { codigo: "EPS006", nombre: "Coomeva", regimen: "contributivo" as const },
  { codigo: "EPS007", nombre: "Nueva EPS", regimen: "contributivo" as const },
  { codigo: "EPS008", nombre: "Coosalud", regimen: "subsidiado" as const },
  { codigo: "EPS009", nombre: "Mutual Ser", regimen: "subsidiado" as const },
  { codigo: "EPS010", nombre: "Capital Salud", regimen: "subsidiado" as const },
  { codigo: "EPS011", nombre: "Asmet Salud", regimen: "subsidiado" as const },
  { codigo: "EPS012", nombre: "Emssanar", regimen: "subsidiado" as const },
  { codigo: "EPS013", nombre: "Comfenalco Valle", regimen: "contributivo" as const },
  { codigo: "EPS014", nombre: "Aliansalud", regimen: "contributivo" as const },
  { codigo: "EPS015", nombre: "Cajacopi", regimen: "subsidiado" as const },
] as const;

// ---- Regimenes ----
export const REGIMENES_OPTIONS = [
  { codigo: "contributivo", nombre: "Contributivo" },
  { codigo: "subsidiado", nombre: "Subsidiado" },
  { codigo: "especial", nombre: "Especial" },
  { codigo: "no_afiliado", nombre: "No Afiliado" },
] as const;

// ---- Blood groups ----
export const GRUPOS_SANGUINEOS_OPTIONS = [
  { codigo: "A", nombre: "A" },
  { codigo: "B", nombre: "B" },
  { codigo: "AB", nombre: "AB" },
  { codigo: "O", nombre: "O" },
] as const;

export const FACTORES_RH_OPTIONS = [
  { codigo: "+", nombre: "Positivo (+)" },
  { codigo: "-", nombre: "Negativo (-)" },
] as const;

// ---- Biological sex ----
export const SEXOS_OPTIONS = [
  { codigo: "masculino", nombre: "Masculino" },
  { codigo: "femenino", nombre: "Femenino" },
  { codigo: "intersexual", nombre: "Intersexual" },
  { codigo: "no_especificado", nombre: "No especificado" },
] as const;

// ---- Gender ----
export const GENEROS_OPTIONS = [
  { codigo: "masculino", nombre: "Masculino" },
  { codigo: "femenino", nombre: "Femenino" },
  { codigo: "no_binario", nombre: "No binario" },
  { codigo: "otro", nombre: "Otro" },
  { codigo: "prefiere_no_decir", nombre: "Prefiere no decir" },
] as const;

// ---- Zones ----
export const ZONAS_OPTIONS = [
  { codigo: "urbana", nombre: "Urbana" },
  { codigo: "rural", nombre: "Rural" },
] as const;

// ---- Allergy severities ----
export const SEVERIDADES_ALERGIA_OPTIONS = [
  { codigo: "leve", nombre: "Leve" },
  { codigo: "moderada", nombre: "Moderada" },
  { codigo: "severa", nombre: "Severa" },
  { codigo: "anafilaxia", nombre: "Anafilaxia / Mortal" },
] as const;

// ---- Allergy types ----
export const TIPOS_ALERGIA_OPTIONS = [
  { codigo: "medicamento", nombre: "Medicamento" },
  { codigo: "alimento", nombre: "Alimento" },
  { codigo: "ambiental", nombre: "Ambiental" },
  { codigo: "contacto", nombre: "Contacto" },
  { codigo: "insecto", nombre: "Picadura insecto" },
  { codigo: "latex", nombre: "Latex" },
  { codigo: "otro", nombre: "Otro" },
] as const;

// ---- Common allergies suggestions ----
export const ALERGIAS_COMUNES = [
  "Penicilina", "Amoxicilina", "Sulfonamidas", "Aspirina", "Ibuprofeno",
  "Diclofenaco", "Naproxeno", "Dipirona", "Cefalosporinas", "Eritromicina",
  "Metformina", "Tramadol", "Morfina", "Lidocaina", "Yodo",
  "Latex", "Polen", "Acaros", "Pelo de gato", "Pelo de perro",
  "Mariscos", "Mani", "Leche", "Huevo", "Soya", "Trigo", "Gluten",
  "Frutos secos", "Picadura de abeja", "Picadura de avispa",
  "Niquel", "Cromo", "Formaldehido",
] as const;

// ---- Common conditions suggestions ----
export const CONDICIONES_COMUNES = [
  { nombre: "Hipertension arterial", cie10: "I10" },
  { nombre: "Diabetes Mellitus tipo 2", cie10: "E11" },
  { nombre: "Diabetes Mellitus tipo 1", cie10: "E10" },
  { nombre: "Asma", cie10: "J45" },
  { nombre: "EPOC", cie10: "J44" },
  { nombre: "Hipotiroidismo", cie10: "E03" },
  { nombre: "Hipertiroidismo", cie10: "E05" },
  { nombre: "Artritis reumatoide", cie10: "M06" },
  { nombre: "Osteoporosis", cie10: "M81" },
  { nombre: "Insuficiencia renal cronica", cie10: "N18" },
  { nombre: "Epilepsia", cie10: "G40" },
  { nombre: "Depresion mayor", cie10: "F32" },
  { nombre: "Trastorno de ansiedad generalizada", cie10: "F41.1" },
  { nombre: "Migrania", cie10: "G43" },
  { nombre: "Obesidad", cie10: "E66" },
  { nombre: "Dislipidemia", cie10: "E78" },
  { nombre: "Enfermedad coronaria", cie10: "I25" },
  { nombre: "Insuficiencia cardiaca", cie10: "I50" },
  { nombre: "Arritmia cardiaca", cie10: "I49" },
  { nombre: "Gastritis cronica", cie10: "K29" },
  { nombre: "Enfermedad por reflujo gastroesofagico", cie10: "K21" },
  { nombre: "Sindrome de colon irritable", cie10: "K58" },
  { nombre: "Lupus eritematoso sistemico", cie10: "M32" },
  { nombre: "VIH / SIDA", cie10: "B20" },
  { nombre: "Hepatitis B cronica", cie10: "B18.1" },
  { nombre: "Hepatitis C cronica", cie10: "B18.2" },
  { nombre: "Cancer de mama", cie10: "C50" },
  { nombre: "Cancer de prostata", cie10: "C61" },
  { nombre: "Cancer colorrectal", cie10: "C18" },
  { nombre: "Anemia ferropenica", cie10: "D50" },
  { nombre: "Glaucoma", cie10: "H40" },
  { nombre: "Enfermedad de Parkinson", cie10: "G20" },
  { nombre: "Alzheimer", cie10: "G30" },
  { nombre: "Fibromialgia", cie10: "M79.7" },
  { nombre: "Apnea del sueno", cie10: "G47.3" },
] as const;

// ---- Common medications suggestions ----
export const MEDICAMENTOS_COMUNES = [
  { nombre: "Acetaminofen", dosis: "500mg", via: "oral", frecuencia: "Cada 6-8 horas" },
  { nombre: "Ibuprofeno", dosis: "400mg", via: "oral", frecuencia: "Cada 8 horas" },
  { nombre: "Losartan", dosis: "50mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Enalapril", dosis: "20mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Amlodipino", dosis: "5mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Metformina", dosis: "850mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Insulina Glargina", dosis: "10 UI", via: "subcutanea", frecuencia: "Cada 24 horas" },
  { nombre: "Insulina NPH", dosis: "20 UI", via: "subcutanea", frecuencia: "Cada 12 horas" },
  { nombre: "Levotiroxina", dosis: "50mcg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Omeprazol", dosis: "20mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Atorvastatina", dosis: "20mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Aspirina (ASA)", dosis: "100mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Metoprolol", dosis: "50mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Furosemida", dosis: "40mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Hidroclorotiazida", dosis: "25mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Salbutamol inhalador", dosis: "100mcg", via: "inhalatoria", frecuencia: "SOS / PRN" },
  { nombre: "Beclometasona inhalador", dosis: "250mcg", via: "inhalatoria", frecuencia: "Cada 12 horas" },
  { nombre: "Fluoxetina", dosis: "20mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Sertralina", dosis: "50mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Alprazolam", dosis: "0.25mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Lorazepam", dosis: "1mg", via: "oral", frecuencia: "Cada 8 horas" },
  { nombre: "Amoxicilina", dosis: "500mg", via: "oral", frecuencia: "Cada 8 horas" },
  { nombre: "Azitromicina", dosis: "500mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Ciprofloxacino", dosis: "500mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Clonazepam", dosis: "0.5mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Pregabalina", dosis: "75mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Gabapentina", dosis: "300mg", via: "oral", frecuencia: "Cada 8 horas" },
  { nombre: "Tramadol", dosis: "50mg", via: "oral", frecuencia: "Cada 8 horas" },
  { nombre: "Warfarina", dosis: "5mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Clopidogrel", dosis: "75mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Ranitidina", dosis: "150mg", via: "oral", frecuencia: "Cada 12 horas" },
  { nombre: "Loratadina", dosis: "10mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Cetirizina", dosis: "10mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Acido Folico", dosis: "1mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Sulfato ferroso", dosis: "200mg", via: "oral", frecuencia: "Cada 24 horas" },
  { nombre: "Calcio + Vitamina D", dosis: "600mg/400UI", via: "oral", frecuencia: "Cada 24 horas" },
] as const;

// ---- Condition states ----
export const ESTADOS_CONDICION_OPTIONS = [
  { codigo: "activa", nombre: "Activa" },
  { codigo: "resuelta", nombre: "Resuelta" },
  { codigo: "en_seguimiento", nombre: "En seguimiento" },
  { codigo: "cronica", nombre: "Cronica" },
] as const;

// ---- Medication administration routes ----
export const VIAS_ADMINISTRACION_OPTIONS = [
  { codigo: "oral", nombre: "Oral" },
  { codigo: "sublingual", nombre: "Sublingual" },
  { codigo: "topica", nombre: "Topica" },
  { codigo: "intravenosa", nombre: "Intravenosa" },
  { codigo: "intramuscular", nombre: "Intramuscular" },
  { codigo: "subcutanea", nombre: "Subcutanea" },
  { codigo: "inhalatoria", nombre: "Inhalatoria" },
  { codigo: "rectal", nombre: "Rectal" },
  { codigo: "oftalmica", nombre: "Oftalmica" },
  { codigo: "otica", nombre: "Otica" },
  { codigo: "nasal", nombre: "Nasal" },
  { codigo: "otra", nombre: "Otra" },
] as const;

// ---- Medication states ----
export const ESTADOS_MEDICAMENTO_OPTIONS = [
  { codigo: "activo", nombre: "Activo" },
  { codigo: "suspendido", nombre: "Suspendido" },
  { codigo: "finalizado", nombre: "Finalizado" },
] as const;

// ---- Antecedent types ----
export const TIPOS_ANTECEDENTE_OPTIONS = [
  { codigo: "familiar", nombre: "Familiar" },
  { codigo: "personal", nombre: "Personal" },
  { codigo: "quirurgico", nombre: "Quirurgico" },
  { codigo: "traumatico", nombre: "Traumatico" },
  { codigo: "farmacologico", nombre: "Farmacologico" },
  { codigo: "toxico", nombre: "Toxico" },
  { codigo: "ginecologico", nombre: "Ginecologico" },
] as const;

// ---- Attachment types ----
export const TIPOS_ADJUNTO_OPTIONS = [
  { codigo: "examen", nombre: "Examen" },
  { codigo: "formula", nombre: "Formula medica" },
  { codigo: "imagen_diagnostica", nombre: "Imagen diagnostica" },
  { codigo: "historia_clinica", nombre: "Historia clinica" },
  { codigo: "consentimiento", nombre: "Consentimiento" },
  { codigo: "otro", nombre: "Otro" },
] as const;

// ---- Consent types ----
export const TIPOS_CONSENTIMIENTO_OPTIONS = [
  { codigo: "tratamiento_datos", nombre: "Tratamiento de datos personales" },
  { codigo: "historia_clinica", nombre: "Acceso a historia clinica" },
  { codigo: "telemedicina", nombre: "Servicios de telemedicina" },
  { codigo: "investigacion", nombre: "Participacion en investigacion" },
  { codigo: "notificaciones", nombre: "Envio de notificaciones" },
] as const;

// ---- Acceptance methods ----
export const MEDIOS_ACEPTACION_OPTIONS = [
  { codigo: "digital", nombre: "Digital" },
  { codigo: "fisico", nombre: "Fisico" },
  { codigo: "verbal", nombre: "Verbal" },
] as const;

// ---- Data origin ----
export const ORIGENES_DATO_OPTIONS = [
  { codigo: "registro_manual", nombre: "Registro manual" },
  { codigo: "importacion", nombre: "Importacion" },
  { codigo: "integracion", nombre: "Integracion" },
  { codigo: "autoregistro", nombre: "Autoregistro" },
] as const;

// ---- Patient states ----
export const ESTADOS_PACIENTE_OPTIONS = [
  { codigo: "activo", nombre: "Activo" },
  { codigo: "inactivo", nombre: "Inactivo" },
  { codigo: "fallecido", nombre: "Fallecido" },
  { codigo: "retirado", nombre: "Retirado" },
] as const;

// ---- Insurance affiliation states ----
export const ESTADOS_AFILIACION_OPTIONS = [
  { codigo: "activa", nombre: "Activa" },
  { codigo: "suspendida", nombre: "Suspendida" },
  { codigo: "retirada", nombre: "Retirada" },
  { codigo: "en_mora", nombre: "En mora" },
] as const;

// ---- Contact types ----
export const TIPOS_CONTACTO_OPTIONS = [
  { codigo: "familiar", nombre: "Familiar" },
  { codigo: "amigo", nombre: "Amigo" },
  { codigo: "cuidador", nombre: "Cuidador" },
  { codigo: "representante_legal", nombre: "Representante legal" },
  { codigo: "otro", nombre: "Otro" },
] as const;

// ---- Parentescos comunes ----
export const PARENTESCOS_OPTIONS = [
  "Padre",
  "Madre",
  "Hermano/a",
  "Hijo/a",
  "Esposo/a",
  "Abuelo/a",
  "Tio/a",
  "Primo/a",
  "Sobrino/a",
  "Amigo/a",
  "Vecino/a",
  "Otro",
] as const;

// ---- Colombia departments (most common) ----
export const DEPARTAMENTOS_COLOMBIA = [
  { codigo: "05", nombre: "Antioquia" },
  { codigo: "08", nombre: "Atlantico" },
  { codigo: "11", nombre: "Bogota D.C." },
  { codigo: "13", nombre: "Bolivar" },
  { codigo: "15", nombre: "Boyaca" },
  { codigo: "17", nombre: "Caldas" },
  { codigo: "19", nombre: "Cauca" },
  { codigo: "20", nombre: "Cesar" },
  { codigo: "23", nombre: "Cordoba" },
  { codigo: "25", nombre: "Cundinamarca" },
  { codigo: "27", nombre: "Choco" },
  { codigo: "41", nombre: "Huila" },
  { codigo: "44", nombre: "La Guajira" },
  { codigo: "47", nombre: "Magdalena" },
  { codigo: "50", nombre: "Meta" },
  { codigo: "52", nombre: "Narino" },
  { codigo: "54", nombre: "Norte de Santander" },
  { codigo: "63", nombre: "Quindio" },
  { codigo: "66", nombre: "Risaralda" },
  { codigo: "68", nombre: "Santander" },
  { codigo: "70", nombre: "Sucre" },
  { codigo: "73", nombre: "Tolima" },
  { codigo: "76", nombre: "Valle del Cauca" },
] as const;

// ---- Municipalities by department (sample) ----
export const MUNICIPIOS_POR_DEPARTAMENTO: Record<string, { codigo: string; nombre: string }[]> = {
  "05": [
    { codigo: "05001", nombre: "Medellin" },
    { codigo: "05088", nombre: "Bello" },
    { codigo: "05266", nombre: "Envigado" },
    { codigo: "05360", nombre: "Itagui" },
    { codigo: "05631", nombre: "Sabaneta" },
  ],
  "08": [
    { codigo: "08001", nombre: "Barranquilla" },
    { codigo: "08758", nombre: "Soledad" },
    { codigo: "08433", nombre: "Malambo" },
  ],
  "11": [
    { codigo: "11001", nombre: "Bogota D.C." },
  ],
  "13": [
    { codigo: "13001", nombre: "Cartagena" },
    { codigo: "13430", nombre: "Magangue" },
  ],
  "25": [
    { codigo: "25754", nombre: "Soacha" },
    { codigo: "25175", nombre: "Chia" },
    { codigo: "25899", nombre: "Zipaquira" },
    { codigo: "25269", nombre: "Facatativa" },
  ],
  "68": [
    { codigo: "68001", nombre: "Bucaramanga" },
    { codigo: "68276", nombre: "Floridablanca" },
    { codigo: "68307", nombre: "Giron" },
    { codigo: "68547", nombre: "Piedecuesta" },
  ],
  "76": [
    { codigo: "76001", nombre: "Cali" },
    { codigo: "76109", nombre: "Buenaventura" },
    { codigo: "76520", nombre: "Palmira" },
    { codigo: "76834", nombre: "Tulua" },
  ],
  "66": [
    { codigo: "66001", nombre: "Pereira" },
    { codigo: "66170", nombre: "Dosquebradas" },
  ],
  "17": [
    { codigo: "17001", nombre: "Manizales" },
  ],
  "63": [
    { codigo: "63001", nombre: "Armenia" },
  ],
  "73": [
    { codigo: "73001", nombre: "Ibague" },
  ],
  "50": [
    { codigo: "50001", nombre: "Villavicencio" },
  ],
  "54": [
    { codigo: "54001", nombre: "Cucuta" },
  ],
  "52": [
    { codigo: "52001", nombre: "Pasto" },
  ],
  "41": [
    { codigo: "41001", nombre: "Neiva" },
  ],
  "19": [
    { codigo: "19001", nombre: "Popayan" },
  ],
  "15": [
    { codigo: "15001", nombre: "Tunja" },
  ],
  "20": [
    { codigo: "20001", nombre: "Valledupar" },
  ],
  "23": [
    { codigo: "23001", nombre: "Monteria" },
  ],
  "44": [
    { codigo: "44001", nombre: "Riohacha" },
  ],
  "47": [
    { codigo: "47001", nombre: "Santa Marta" },
  ],
  "70": [
    { codigo: "70001", nombre: "Sincelejo" },
  ],
  "27": [
    { codigo: "27001", nombre: "Quibdo" },
  ],
};

// ---- Color maps for states / severities ----

export const ESTADO_PACIENTE_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  activo: { bg: "bg-emerald-500/15", text: "text-emerald-400", dot: "bg-emerald-400" },
  inactivo: { bg: "bg-slate-500/15", text: "text-slate-400", dot: "bg-slate-400" },
  fallecido: { bg: "bg-rose-500/15", text: "text-rose-400", dot: "bg-rose-400" },
  retirado: { bg: "bg-orange-500/15", text: "text-orange-400", dot: "bg-orange-400" },
};

export const SEVERIDAD_COLORS: Record<string, { bg: string; text: string; dot: string; border: string }> = {
  leve: { bg: "bg-blue-500/15", text: "text-blue-400", dot: "bg-blue-400", border: "border-blue-500/30" },
  moderada: { bg: "bg-yellow-500/15", text: "text-yellow-400", dot: "bg-yellow-400", border: "border-yellow-500/30" },
  severa: { bg: "bg-orange-500/15", text: "text-orange-400", dot: "bg-orange-400", border: "border-orange-500/30" },
  mortal: { bg: "bg-rose-500/15", text: "text-rose-400", dot: "bg-rose-400", border: "border-rose-500/30" },
};

export const ESTADO_AFILIACION_COLORS: Record<string, { bg: string; text: string }> = {
  activa: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  suspendida: { bg: "bg-orange-500/15", text: "text-orange-400" },
  retirada: { bg: "bg-rose-500/15", text: "text-rose-400" },
  en_mora: { bg: "bg-yellow-500/15", text: "text-yellow-400" },
};

export const ESTADO_CONDICION_COLORS: Record<string, { bg: string; text: string }> = {
  activa: { bg: "bg-orange-500/15", text: "text-orange-400" },
  resuelta: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  en_remision: { bg: "bg-blue-500/15", text: "text-blue-400" },
  cronica: { bg: "bg-rose-500/15", text: "text-rose-400" },
};

export const ESTADO_MEDICAMENTO_COLORS: Record<string, { bg: string; text: string }> = {
  activo: { bg: "bg-emerald-500/15", text: "text-emerald-400" },
  suspendido: { bg: "bg-orange-500/15", text: "text-orange-400" },
  completado: { bg: "bg-slate-500/15", text: "text-slate-400" },
};

// ---- Wizard step labels ----

export const WIZARD_STEPS = [
  { key: "identificacion", label: "Identificacion", description: "Datos basicos del paciente" },
  { key: "contacto", label: "Contacto", description: "Informacion de contacto y ubicacion" },
  { key: "aseguramiento", label: "Aseguramiento", description: "EPS, regimen y afiliacion" },
  { key: "clinico", label: "Clinico", description: "Datos clinicos, alergias y condiciones" },
  { key: "red_apoyo", label: "Red de Apoyo", description: "Contactos de emergencia" },
  { key: "consentimientos", label: "Consentimientos", description: "Autorizaciones y consentimientos" },
  { key: "resumen", label: "Resumen", description: "Revision y confirmacion" },
] as const;
