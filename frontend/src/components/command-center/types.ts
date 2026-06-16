/**
 * Tipos del Command Center (producto configurable de monitoreo).
 * El eje es un SUJETO PRINCIPAL (no una lista de candidatos).
 */

export interface Subject {
  slug: string;
  label: string;
  type: string; // person | brand | topic | institution | party
  color: string;
  is_primary?: boolean;
  is_comparable?: boolean;
  is_active?: boolean;
  priority?: number;
}

export interface MonitoringObjective {
  name: string;
  target_date: string;
  is_active: boolean;
}

export interface GlobalFilters {
  days: number;
  platform: string;
}

export const DAY_RANGES = [1, 7, 14, 30] as const;
