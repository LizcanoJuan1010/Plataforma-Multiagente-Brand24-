export interface FiscalContract {
  id?: string;
  nombre_entidad: string;
  documento_proveedor: string;
  proveedor_adjudicado?: string;
  valor_del_contrato: number;
  modalidad_de_contratacion: string;
  tipo_de_contrato?: string;
  estado_contrato?: string;
  fecha_de_firma: string;
  fecha_de_fin_del_contrato?: string;
  objeto_del_contrato?: string;
  descripcion_del_proceso?: string;
  duraci_n_del_contrato?: string;
  sector?: string;
  departamento?: string;
  proceso_de_compra?: string;
  anomaly_flags?: string[];
  anomaly_score?: number;
  anomaly_severity?: "critica" | "media";
  collected_at?: string;
  /** Origen del registro: secop|secop1|paco|siif|spi|chip */
  source?: string;
  _raw_source?: string;

  // ─── Campos extendidos SECOP II (opcionales, llegan vía /api/fiscal/contract/{id}/full) ───
  // NOTA: SECOP II expone los nombres tal cual aparecen abajo. Los caracteres
  // raros (`_n`, `_genero_`, `liquidaci_n`) son producto de la conversión que
  // hace Socrata de campos con tildes/eñes. Algunos campos tienen alias para
  // SECOP I (sin esos sufijos) por compatibilidad.
  /** URL pública en community.secop.gov.co. SECOP II la devuelve como `{url:string}`. */
  urlproceso?: string | { url?: string };
  /** Si el backend no encontró urlproceso, derivó esta URL canónica. */
  urlproceso_derived?: string;
  id_del_portafolio?: string;
  /** SECOP I: nº de constancia del proceso (arma la URL oficial en contratos.gov.co). */
  numero_de_constancia?: string;
  referencia_del_contrato?: string;
  numero_del_proceso?: string;
  numero_de_contrato?: string;
  id_contrato?: string;
  nit_entidad?: string;
  orden?: string;
  rama?: string;

  // Recursos / presupuesto (SECOP II usa nombre largo `_la_nacion_pgn`)
  origen_de_los_recursos?: string;
  destino_gasto?: string;
  presupuesto_general_de_la_nacion_pgn?: string;
  presupuesto_general_de_la_n?: string; // alias corto
  recursos_propios?: number | string;
  recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_?: number | string;
  recursos_de_credito?: number | string;
  sistema_general_de_regal_as?: number | string;
  sistema_general_de_participaciones?: number | string;
  saldo_cdp?: string | number;
  saldo_vigencia?: string | number;
  valor_facturado?: number | string;
  valor_pagado?: number | string;
  valor_pendiente_de_pago?: number | string;
  valor_pendiente_de_ejecucion?: number | string;
  valor_pendiente_de?: number | string;
  valor_amortizado?: number | string;

  // Adiciones y anticipo
  adiciones?: number | string;
  valor_total_adiciones?: number | string;
  entrega_anticipo?: string | boolean;
  valor_de_anticipo?: number | string;
  valor_de_pago_adelantado?: number | string;
  habilita_pago_adelantado?: string | boolean;
  /** SECOP II: `liquidaci_n` con guión bajo. SECOP I: `liquidacion`. */
  liquidaci_n?: string | boolean;
  liquidacion?: string | boolean;
  reversion?: string | boolean;

  // Pliegos / proceso de selección
  justificacion_modalidad_de?: string;
  condiciones_de_entrega?: string;
  proveedores_invitados?: string | number;
  proveedores_con_invitacion?: string | number;
  proveedores_que_manifestaron?: string | number;
  pliegos_de_condiciones?: string | boolean;
  obligaci_n_ambiental?: string | boolean;
  obligaciones_postconsumo?: string | boolean;

  // Representante legal del proveedor — SECOP II `_representante_legal` (sin "del")
  nombre_representante_legal?: string;
  nombre_del_representante_legal?: string; // SECOP I (alias)
  tipo_de_identificaci_n_representante_legal?: string;
  tipo_de_doc_repre?: string; // alias SECOP I
  identificaci_n_representante_legal?: string;
  numero_de_documento_repre?: string; // alias SECOP I
  nacionalidad_representante_legal?: string;
  g_nero_representante_legal?: string;
  genero_repre?: string; // alias SECOP I
  domicilio_del_representante?: string;

  // Supervisión / interventoría — SECOP II `_supervisor` (sin "del")
  nombre_supervisor?: string;
  nombre_del_supervisor?: string; // alias SECOP I
  tipo_de_documento_supervisor?: string;
  n_mero_de_documento_supervisor?: string;
  numero_del_documento_del_supervisor?: string; // alias

  // Ordenadores de pago / gasto y banco (exclusivos SECOP II)
  nombre_ordenador_de_pago?: string;
  tipo_de_documento_ordenador_de_pago?: string;
  n_mero_de_documento_ordenador_de_pago?: string;
  nombre_ordenador_del_gasto?: string;
  tipo_de_documento_ordenador_del_gasto?: string;
  n_mero_de_documento_ordenador_del_gasto?: string;
  nombre_del_banco?: string;
  tipo_de_cuenta?: string;
  n_mero_de_cuenta?: string;

  // Acuerdo de Paz (SECOP II)
  pilares_del_acuerdo?: string;
  puntos_del_acuerdo?: string;

  // Clasificación tributaria del proveedor
  es_pyme?: string | boolean;
  tipodocproveedor?: string;

  // Geografía / categoría
  ciudad?: string;
  localizaci_n?: string;
  codigo_de_categoria_principal?: string;

  // Catch-all: cualquier campo extra que el doc Mongo traiga sin tipar
  [extra: string]: unknown;
}

/** Resultado de dian_validate_nit */
export interface DianNitValidation {
  ok: boolean;
  nit: string;
  dv_provided: string | null;
  dv_expected: string | null;
  valid: boolean;
  reason?: string;
  note?: string;
}

/** Item devuelto por dian_check_sanctions */
export interface DianSanctionItem {
  source: "procuraduria" | "contraloria" | "sireci" | string;
  tipo?: string;
  fecha?: string;
  descripcion?: string;
  vigente_hasta?: string | null;
  identifier?: string;
}

export interface DianSanctionsResult {
  ok: boolean;
  identifier: string;
  found: number;
  items: DianSanctionItem[];
  reason?: string;
}

export interface FiscalAlert {
  id: string;
  severity: "critica" | "media" | "info";
  title: string;
  description: string;
  created_at: string;
  contracts: string[];
  source: string;
}

export interface FiscalStats {
  total_contracts: number;
  total_alerts: number;
  alerts_by_severity: {
    critica: number;
    media: number;
    info: number;
  };
  total_value: number;
  top_entities: { name: string; count: number }[];
  top_contractors: { nit: string; name: string; count: number }[];
  period_hours: number;
}

export interface FiscalMonitorStatus {
  total_contracts_collected: number;
  total_alerts: number;
  total_flagged: number;
  last_collection_run: string | null;
  last_analysis_run: string | null;
  running: boolean;
  cycle_count: number;
}

// ---- Anomaly Analysis Types ----

export interface AnomalyContract {
  proceso: string;
  proveedor: string;
  documento_proveedor: string;
  valor: number;
  modalidad: string;
  objeto: string;
  fecha_firma: string;
  duracion: string;
  score: number;
  severity: "critica" | "media";
  flags: string[];
}

export interface AnomalyEntity {
  entity_name: string;
  max_score: number;
  severity: "critica" | "media";
  flagged_count: number;
  critical_count: number;
  total_value: number;
  flag_types: string[];
  contractors: { nit: string; name: string }[];
  contracts: AnomalyContract[];
}

export interface AnomalyAnalysis {
  entities: AnomalyEntity[];
  summary: {
    total_flagged: number;
    total_critical: number;
    total_medium: number;
    total_entities: number;
    total_value_flagged: number;
    analyzed_contracts: number;
  };
}
