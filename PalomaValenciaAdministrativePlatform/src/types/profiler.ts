export interface NewsItem {
  titulo: string;
  link: string;
  fuente: string;
  sentimiento: "positivo" | "neutro" | "negativo";
  fecha: string;
}

export interface IAProfile {
  record_id: string;
  score_influencia: number;
  gremio_principal: string;
  tendencia_politica: string;
  viabilidad_contacto: boolean;
  razon_viabilidad: string;
  riesgo_reputacional: "bajo" | "medio" | "alto";
  temas_clave: string[];
  noticias_recopiladas: NewsItem[];
  conexiones_detectadas: string[];
  recomendacion_acercamiento: string;
  created_at?: string;
  updated_at?: string;
  _cached?: boolean;
  _error?: string;
}
