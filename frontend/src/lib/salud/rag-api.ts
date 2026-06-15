/* =================================================================
   Salud 360 – RAG Knowledge Base API client
   ================================================================= */

import type {
  RAGDocument,
  RAGChunk,
  RAGQueryResult,
  RAGStats,
  RAGSource,
  AnalyzeResult,
  AgenteIA,
} from "./rag-types";

const API_BASE = `${process.env.NEXT_PUBLIC_PALOMA_OS_URL || ""}/api/salud`;

// ---- Generic helper (JSON endpoints) ----

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers as Record<string, string>),
    },
    ...options,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`API Error ${res.status}: ${res.statusText} – ${body}`);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

function buildQuery(params: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

// ================================================================
//  UPLOAD DOCUMENT (multipart/form-data) — legacy direct upload
// ================================================================

export async function uploadDocument(
  file: File,
  titulo: string,
  descripcion?: string,
  categoria?: string,
  tags?: string,
  agentes?: string[],
): Promise<RAGDocument> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("titulo", titulo);
  if (descripcion) formData.append("descripcion", descripcion);
  if (categoria) formData.append("categoria", categoria);
  if (tags) formData.append("tags", tags);
  if (agentes && agentes.length > 0) formData.append("agentes", agentes.join(","));

  const res = await fetch(`${API_BASE}/rag/documentos/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Upload failed ${res.status}: ${body}`);
  }
  return res.json();
}

// ================================================================
//  ANALYZE DOCUMENT (AI-powered metadata suggestion)
// ================================================================

export async function analyzeDocument(file: File): Promise<AnalyzeResult> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE}/rag/documentos/analizar`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Analyze failed ${res.status}: ${body}`);
  }
  return res.json();
}

// ================================================================
//  CONFIRM DOCUMENT (after AI analysis)
// ================================================================

export async function confirmDocument(data: {
  file_id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  tags: string[];
  agentes?: string[];
}): Promise<RAGDocument> {
  const res = await request<any>("/rag/documentos/confirmar", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res?.documento ?? res;
}

// ================================================================
//  LIST DOCUMENTS
// ================================================================

export async function fetchDocuments(
  params?: { categoria?: string; search?: string; agente?: string; page?: number },
): Promise<{ items: RAGDocument[]; total: number; total_pages: number }> {
  const qs = buildQuery(params ?? {});
  return request(`/rag/documentos${qs}`);
}

// ================================================================
//  GET DOCUMENT FILE URL (GridFS)
// ================================================================

export function getDocumentFileUrl(docId: string): string {
  return `${API_BASE}/rag/documentos/${docId}/archivo`;
}

// ================================================================
//  GET SINGLE DOCUMENT
// ================================================================

export async function fetchDocument(id: string): Promise<RAGDocument> {
  const res = await request<any>(`/rag/documentos/${id}`);
  return res?.documento ?? res;
}

// ================================================================
//  UPDATE DOCUMENT
// ================================================================

export async function updateDocument(
  id: string,
  data: { titulo?: string; descripcion?: string; categoria?: string; tags?: string[]; agentes?: string[] },
): Promise<RAGDocument> {
  const res = await request<any>(`/rag/documentos/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
  return res?.documento ?? res;
}

// ================================================================
//  DELETE DOCUMENT
// ================================================================

export async function deleteDocument(id: string): Promise<void> {
  return request<void>(`/rag/documentos/${id}`, { method: "DELETE" });
}

// ================================================================
//  REPROCESS DOCUMENT
// ================================================================

export async function reprocessDocument(id: string): Promise<void> {
  return request<void>(`/rag/documentos/${id}/reprocesar`, { method: "POST" });
}

// ================================================================
//  GET DOCUMENT CHUNKS
// ================================================================

export async function fetchDocumentChunks(docId: string): Promise<RAGChunk[]> {
  const res = await request<any>(`/rag/documentos/${docId}/chunks`);
  return res?.chunks ?? res?.items ?? (Array.isArray(res) ? res : []);
}

// ================================================================
//  SEARCH CHUNKS
// ================================================================

export async function searchChunks(
  query: string,
  categoria?: string,
): Promise<RAGChunk[]> {
  const qs = buildQuery({ q: query, categoria });
  const res = await request<{ ok: boolean; resultados: RAGChunk[]; total: number } | RAGChunk[]>(
    `/rag/buscar${qs}`,
  );
  if (Array.isArray(res)) return res;
  return res?.resultados ?? [];
}

// ================================================================
//  RAG QUERY (AI-powered Q&A)
// ================================================================

export async function queryRAG(
  pregunta: string,
  categoria?: string,
): Promise<RAGQueryResult> {
  return request<RAGQueryResult>("/rag/query", {
    method: "POST",
    body: JSON.stringify({ pregunta, categoria }),
  });
}

// ================================================================
//  STATS  (fixed endpoint: /rag/estadisticas)
// ================================================================

export async function fetchRAGStats(): Promise<RAGStats> {
  return request<RAGStats>("/rag/estadisticas");
}

// ================================================================
//  EXTERNAL SOURCES
// ================================================================

export async function fetchSources(): Promise<RAGSource[]> {
  const res = await request<any>("/rag/fuentes");
  return res?.fuentes ?? res?.items ?? (Array.isArray(res) ? res : []);
}

export async function addSource(data: {
  nombre: string;
  url: string;
  categoria: string;
  frecuencia_sync: string;
}): Promise<RAGSource> {
  const res = await request<any>("/rag/fuentes", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res?.fuente ?? res;
}

export async function deleteSource(id: string): Promise<void> {
  return request<void>(`/rag/fuentes/${id}`, { method: "DELETE" });
}

export async function syncSource(id: string): Promise<void> {
  return request<void>(`/rag/fuentes/${id}/sync`, { method: "POST" });
}

export async function scrapeURL(
  url: string,
  categoria?: string,
  agentes?: string[],
): Promise<RAGDocument> {
  const res = await request<any>("/rag/fuentes/scrape", {
    method: "POST",
    body: JSON.stringify({ url, categoria, agentes }),
  });
  return res?.documento ?? res;
}

// ================================================================
//  AGENTES IA
// ================================================================

export async function fetchAgentes(): Promise<AgenteIA[]> {
  const res = await request<any>("/rag/agentes");
  return res?.agentes ?? res?.items ?? (Array.isArray(res) ? res : []);
}
