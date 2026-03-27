export interface CrisisRisk {
  riesgo: string;
  probabilidad: "alta" | "media" | "baja";
  ventana_accion: string;
  fuente: string;
}

export interface CrisisScenario {
  tipo: "optimista" | "moderado" | "pesimista";
  probabilidad: string;
  descripcion: string;
}

export interface CrisisPrediction {
  nivel_alerta: "verde" | "amarillo" | "naranja" | "rojo";
  resumen_nivel: string;
  top_riesgos: CrisisRisk[];
  senales_debiles: string[];
  fechas_sensibles: string[];
  escenario_principal: CrisisScenario;
}

export interface BriefWithPrediction {
  id: string;
  date: string;
  data: {
    semaforo?: string;
    resumen_ejecutivo?: string;
    prediccion_crisis?: CrisisPrediction;
  };
  created_at?: string;
}

// --- Quantitative Prediction (SOTA Engine) ---

export interface CUSUMIndicator {
  anomaly: boolean;
  score: number;
  direction: "up" | "down" | "stable";
  cusum_value: number;
  threshold: number;
  baseline_mean: number;
  latest_value: number;
  latest_zscore: number;
}

export interface EWMAIndicator {
  anomaly: boolean;
  score: number;
  ewma_value: number;
  baseline_mean: number;
  upper_limit: number;
  lower_limit: number;
}

export interface SentimentVelocityIndicator {
  velocity: number;
  acceleration: number;
  score: number;
  alert: boolean;
  trend: "deteriorating" | "stable" | "improving";
  velocity_zscore: number;
  acceleration_zscore: number;
}

export interface ViralityR0Indicator {
  r0: number;
  score: number;
  doubling_time_hours: number | null;
  status: "crisis" | "viral" | "growing" | "stable" | "declining" | "insufficient_data";
  latest_count: number;
}

export interface IsolationForestIndicator {
  anomaly: boolean;
  anomaly_score: number;
  percentile: number;
  raw_score?: number;
  error?: string;
}

export interface CompositeBreakdownItem {
  signal: number;
  weight: number;
  contribution: number;
}

export interface QuantitativePrediction {
  risk_score: number;
  nivel_alerta: "verde" | "amarillo" | "naranja" | "rojo";
  indicators: {
    cusum: CUSUMIndicator;
    ewma: EWMAIndicator;
    sentiment_velocity: SentimentVelocityIndicator;
    virality_r0: ViralityR0Indicator;
    isolation_forest: IsolationForestIndicator;
  };
  composite_breakdown: Record<string, CompositeBreakdownItem>;
  data_summary: {
    sentiment_days: number;
    total_mentions_24h: number;
    negative_mentions_24h: number;
    active_alerts: number;
    active_crises: number;
  };
  generated_at: string;
  error?: string;
}
