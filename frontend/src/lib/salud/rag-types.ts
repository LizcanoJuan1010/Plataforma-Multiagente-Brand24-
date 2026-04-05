export interface RAGDocument {
  id: string;
  titulo: string;
  descripcion: string;
  nombre_archivo: string;
  mime_type: string;
  tamano_bytes: number;
  categoria: string;
  tags: string[];
  total_chunks: number;
  total_caracteres: number;
  estado: string; // procesado | pendiente_ocr | error
  subido_por: string;
  creado_en: string;
  texto_preview?: string;
  fuente_externa_id?: string;
  ultima_sincronizacion?: string | null;
}

export interface RAGChunk {
  id: string;
  document_id: string;
  document_titulo: string;
  texto: string;
  indice: number;
  relevance_score?: number;
}

export interface RAGQueryResult {
  pregunta: string;
  respuesta: string;
  fuentes: RAGQuerySource[];
  total_chunks_encontrados: number;
}

export interface RAGQuerySource {
  document_id: string;
  document_titulo: string;
  chunk_index: number;
  relevance: number;
  preview: string;
}

export interface RAGStats {
  total_documentos: number;
  total_chunks: number;
  por_categoria: Record<string, number>;
  por_estado: Record<string, number>;
  total_caracteres: number;
  documentos_recientes?: RAGDocumentRecent[];
  total_fuentes_externas?: number;
  ultima_actualizacion?: string | null;
}

export interface RAGDocumentRecent {
  id: string;
  titulo: string;
  categoria: string;
  creado_en: string;
}

export interface RAGSource {
  id: string;
  nombre: string;
  url: string;
  tipo: string;
  categoria: string;
  frecuencia_sync: string;
  ultima_sincronizacion: string | null;
  estado: string;
  documentos_generados: number;
  creado_en: string;
}

export interface AnalyzeResult {
  file_id: string;
  texto_preview: string;
  total_chars: number;
  suggested_titulo: string;
  suggested_descripcion: string;
  suggested_categoria: string;
  suggested_tags: string[];
}

export const RAG_CATEGORIAS = [
  { codigo: "general", nombre: "General", icono: "file-text", color: "#6B7280" },
  { codigo: "guias_clinicas", nombre: "Guias Clinicas", icono: "book-open", color: "#3B82F6" },
  { codigo: "protocolos", nombre: "Protocolos", icono: "clipboard-list", color: "#8B5CF6" },
  { codigo: "medicamentos", nombre: "Medicamentos", icono: "pill", color: "#EF4444" },
  { codigo: "nutricion", nombre: "Nutricion", icono: "apple", color: "#F59E0B" },
  { codigo: "legislacion", nombre: "Legislacion", icono: "scale", color: "#6366F1" },
  { codigo: "investigacion", nombre: "Investigacion", icono: "microscope", color: "#EC4899" },
  { codigo: "formatos", nombre: "Formatos", icono: "file-check", color: "#10B981" },
] as const;

export const FRECUENCIAS_SYNC = [
  { value: "manual", label: "Manual" },
  { value: "diaria", label: "Diaria" },
  { value: "semanal", label: "Semanal" },
  { value: "mensual", label: "Mensual" },
] as const;
