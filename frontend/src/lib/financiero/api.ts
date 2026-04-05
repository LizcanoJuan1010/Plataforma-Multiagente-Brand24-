/* ================================================================
   Modulo Financiero – API client
   ================================================================ */

import type {
  RegistroFinanciero,
  RegistroCreate,
  RegistroUpdate,
  PaginatedResponse,
  ResumenFinanciero,
  GastoPorCategoria,
  MovimientoPorMes,
} from "./types";

const BACKEND_BASE =
  process.env.NEXT_PUBLIC_API_URL
    ? process.env.NEXT_PUBLIC_API_URL.replace(/\/api\/salud$/, "")
    : "http://localhost:8000";

const API_BASE = `${BACKEND_BASE}/api/financiero`;

/** Resolve a relative backend path (e.g. /uploads/...) to a full URL */
export function resolveBackendUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${BACKEND_BASE}${path}`;
}

// ---- Generic helpers ----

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
//  REGISTROS
// ================================================================

export async function fetchRegistros(params: {
  tipo?: string;
  categoria?: string;
  estado?: string;
  fecha_desde?: string;
  fecha_hasta?: string;
  search?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PaginatedResponse<RegistroFinanciero>> {
  const qs = buildQuery(params);
  return request<PaginatedResponse<RegistroFinanciero>>(`/registros${qs}`);
}

export async function fetchRegistro(id: string): Promise<RegistroFinanciero> {
  return request<RegistroFinanciero>(`/registros/${id}`);
}

export async function createRegistro(data: RegistroCreate): Promise<{ ok: boolean; registro: RegistroFinanciero }> {
  return request<{ ok: boolean; registro: RegistroFinanciero }>("/registros", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateRegistro(id: string, data: RegistroUpdate): Promise<RegistroFinanciero> {
  return request<RegistroFinanciero>(`/registros/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function updateEstadoRegistro(id: string, estado: string): Promise<RegistroFinanciero> {
  return request<RegistroFinanciero>(`/registros/${id}/estado`, {
    method: "PATCH",
    body: JSON.stringify({ estado }),
  });
}

export async function deleteRegistro(id: string): Promise<void> {
  return request<void>(`/registros/${id}`, { method: "DELETE" });
}

// ================================================================
//  COMPROBANTE
// ================================================================

export async function uploadComprobante(registroId: string, file: File): Promise<{ ok: boolean; comprobante_url: string }> {
  const formData = new FormData();
  formData.append("file", file);

  const url = `${API_BASE}/registros/${registroId}/comprobante`;
  const res = await fetch(url, { method: "POST", body: formData });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return res.json();
}

// ================================================================
//  REPORTES / ESTADISTICAS
// ================================================================

export async function fetchResumen(params: {
  fecha_desde?: string;
  fecha_hasta?: string;
} = {}): Promise<ResumenFinanciero> {
  const qs = buildQuery(params);
  return request<ResumenFinanciero>(`/resumen${qs}`);
}

export async function fetchGastosPorCategoria(params: {
  fecha_desde?: string;
  fecha_hasta?: string;
} = {}): Promise<GastoPorCategoria[]> {
  const qs = buildQuery(params);
  return request<GastoPorCategoria[]>(`/gastos-por-categoria${qs}`);
}

export async function fetchMovimientosPorMes(year?: number): Promise<MovimientoPorMes[]> {
  const qs = year ? `?year=${year}` : "";
  return request<MovimientoPorMes[]>(`/movimientos-por-mes${qs}`);
}

// ================================================================
//  PLAN DE COMPRAS / ADQUISICIONES
// ================================================================

import type {
  SolicitudCompra,
  SolicitudCompraCreate,
  SolicitudCompraUpdate,
} from "./types";

export async function fetchSolicitudes(params: {
  estado?: string;
  prioridad?: string;
  search?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PaginatedResponse<SolicitudCompra>> {
  const qs = buildQuery(params);
  return request<PaginatedResponse<SolicitudCompra>>(`/solicitudes${qs}`);
}

export async function createSolicitud(data: SolicitudCompraCreate): Promise<{ ok: boolean; solicitud: SolicitudCompra }> {
  return request<{ ok: boolean; solicitud: SolicitudCompra }>("/solicitudes", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateSolicitud(id: string, data: SolicitudCompraUpdate): Promise<SolicitudCompra> {
  return request<SolicitudCompra>(`/solicitudes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function updateEstadoSolicitud(
  id: string,
  estado: string,
  notas_aprobacion?: string,
): Promise<SolicitudCompra> {
  return request<SolicitudCompra>(`/solicitudes/${id}/estado`, {
    method: "PATCH",
    body: JSON.stringify({ estado, notas_aprobacion }),
  });
}

export async function deleteSolicitud(id: string): Promise<void> {
  return request<void>(`/solicitudes/${id}`, { method: "DELETE" });
}
