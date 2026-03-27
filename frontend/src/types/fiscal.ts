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
