/* ================================================================
   PGN — Presupuesto General de la Nación · Types
   ================================================================ */

export interface PgnTotals {
  apropiacion_vigente: number;
  compromisos: number;
  obligaciones: number;
  pagos: number;
  ejecucion_pct: number;
  obligado_pct: number;
  pagado_pct: number;
}

export interface PgnSector {
  nombre: string;
  apropiacion: number;
  compromisos: number;
  obligaciones: number;
  pagos: number;
  ejecucion_pct: number;
  entidades: number;
}

export interface PgnOverviewResponse {
  available: boolean;
  observed_date?: string;
  totals?: PgnTotals;
  sectors?: PgnSector[];
  total_rows?: number;
}

export interface PgnEntity {
  codigo_entidad?: string;
  nombre_entidad?: string;
  nombre_sector?: string;
  apropiacion_vigente?: number;
  compromisos?: number;
  obligaciones?: number;
  pagos?: number;
  ejecucion_pct?: number;
  obligado_pct?: number;
  pagado_pct?: number;
}

export interface PgnHistoryRow {
  observed_date: string;
  nombre_entidad?: string;
  apropiacion_vigente: number;
  compromisos: number;
  obligaciones: number;
  pagos: number;
}

export interface PgnAlert {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  category: string;
  timestamp: string;
  read?: boolean;
  agent_name?: string;
}

export interface PgnAlertsResponse {
  rows: PgnAlert[];
  total: number;
}

export interface PgnRankingResponse {
  rows: PgnEntity[];
  order: "asc" | "desc";
  total: number;
}

export interface PgnEntitiesResponse {
  rows: PgnEntity[];
  total: number;
}

/* ---- Árbol jerárquico sector→entidad (treemap / sunburst / sankey) ---- */

export interface PgnTreeEntity {
  codigo_entidad: string;
  nombre_entidad: string;
  nombre_sector: string;
  apropiacion_vigente: number;
  compromisos: number;
  obligaciones: number;
  pagos: number;
  ejecucion_pct: number;
  obligado_pct: number;
  pagado_pct: number;
}

export interface PgnTreeSector {
  nombre: string;
  codigo_sector: string;
  apropiacion: number;
  compromisos: number;
  obligaciones: number;
  pagos: number;
  ejecucion_pct: number;
  entidades: number;
  children: PgnTreeEntity[];
}

export interface PgnTreeResponse {
  available: boolean;
  observed_date?: string;
  totals?: PgnTotals;
  sectors?: PgnTreeSector[];
  total_rows?: number;
}
