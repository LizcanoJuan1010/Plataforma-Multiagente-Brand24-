/* =================================================================
   Salud 360 – RAG Knowledge Base API client
   ================================================================= */

import type {
  RAGDocument,
  RAGChunk,
  RAGQueryResult,
  RAGStats,
} from "./rag-types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/salud";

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
//  UPLOAD DOCUMENT (multipart/form-data)
// ================================================================

export async function uploadDocument(
  file: File,
  titulo: string,
  descripcion?: string,
  categoria?: string,
  tags?: string,
): Promise<RAGDocument> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("titulo", titulo);
  if (descripcion) formData.append("descripcion", descripcion);
  if (categoria) formData.append("categoria", categoria);
  if (tags) formData.append("tags", tags);

  const res = await fetch(`${API_BASE}/rag/documentos/upload`, {
    method: "POST",
    body: formData,
    // NO Content-Type header – browser sets multipart boundary automatically
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Upload failed ${res.status}: ${body}`);
  }
  return res.json();
}

// ================================================================
//  LIST DOCUMENTS
// ================================================================

export async function fetchDocuments(
  params?: { categoria?: string; search?: string; page?: number },
): Promise<{ items: RAGDocument[]; total: number; total_pages: number }> {
  const qs = buildQuery(params ?? {});
  return request(`/rag/documentos${qs}`);
}

// ================================================================
//  DELETE DOCUMENT
// ================================================================

export async function deleteDocument(id: string): Promise<void> {
  return request<void>(`/rag/documentos/${id}`, { method: "DELETE" });
}

// ================================================================
//  SEARCH CHUNKS
// ================================================================

export async function searchChunks(
  query: string,
  categoria?: string,
): Promise<RAGChunk[]> {
  const qs = buildQuery({ query, categoria });
  return request<RAGChunk[]>(`/rag/chunks/search${qs}`);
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
//  STATS
// ================================================================

export async function fetchRAGStats(): Promise<RAGStats> {
  return request<RAGStats>("/rag/stats");
}
