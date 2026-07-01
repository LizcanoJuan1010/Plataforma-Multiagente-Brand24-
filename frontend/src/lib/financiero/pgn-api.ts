/* ================================================================
   PGN — Presupuesto General de la Nación · API client
   ================================================================ */

import type {
  PgnOverviewResponse,
  PgnEntity,
  PgnHistoryRow,
  PgnAlertsResponse,
  PgnRankingResponse,
  PgnEntitiesResponse,
  PgnTreeResponse,
} from "./pgn-types";

const BACKEND_BASE = process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";

async function getJson<T>(path: string, timeoutMs = 15000): Promise<T> {
  // Timeout con AbortController: si el backend está saturado (workers en pico)
  // y no responde, abortamos en vez de quedarnos "cargando" indefinidamente.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BACKEND_BASE}${path}`, {
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      throw new Error(`PGN API ${path} → ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPgnOverview(): Promise<PgnOverviewResponse> {
  return getJson<PgnOverviewResponse>("/api/budget/overview");
}

export async function fetchPgnTree(): Promise<PgnTreeResponse> {
  return getJson<PgnTreeResponse>("/api/budget/tree");
}

// Dispara un escaneo on-demand del monitor presupuestal.
export async function triggerPgnScan(): Promise<{ ok?: boolean; observed_date?: string; rows_saved?: number; anomalies?: number }> {
  const res = await fetch(`${BACKEND_BASE}/api/budget/scan-now`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`PGN scan → ${res.status}`);
  return res.json();
}

export async function fetchPgnBySector(sector: string): Promise<{ rows: PgnEntity[] }> {
  const q = encodeURIComponent(sector);
  return getJson<{ rows: PgnEntity[] }>(`/api/budget/by-sector?sector=${q}`);
}

export async function fetchPgnHistory(
  codigoEntidad: string,
  days = 60,
): Promise<{ rows: PgnHistoryRow[] }> {
  const q = encodeURIComponent(codigoEntidad);
  return getJson<{ rows: PgnHistoryRow[] }>(
    `/api/budget/history?codigo_entidad=${q}&days=${days}`,
  );
}

export async function fetchPgnAlerts(params: {
  limit?: number;
  severity?: "info" | "warning" | "critical";
  sector?: string;
} = {}): Promise<PgnAlertsResponse> {
  const usp = new URLSearchParams();
  if (params.limit) usp.set("limit", String(params.limit));
  if (params.severity) usp.set("severity", params.severity);
  if (params.sector) usp.set("sector", params.sector);
  const qs = usp.toString();
  return getJson<PgnAlertsResponse>(`/api/budget/alerts${qs ? `?${qs}` : ""}`);
}

export async function fetchPgnRanking(params: {
  order?: "asc" | "desc";
  limit?: number;
  minApropiacion?: number;
} = {}): Promise<PgnRankingResponse> {
  const usp = new URLSearchParams();
  usp.set("order", params.order || "desc");
  usp.set("limit", String(params.limit || 20));
  if (params.minApropiacion !== undefined) {
    usp.set("min_apropiacion", String(params.minApropiacion));
  }
  return getJson<PgnRankingResponse>(`/api/budget/ranking?${usp.toString()}`);
}

export async function fetchPgnEntities(q: string, limit = 20): Promise<PgnEntitiesResponse> {
  const usp = new URLSearchParams();
  if (q) usp.set("q", q);
  usp.set("limit", String(limit));
  return getJson<PgnEntitiesResponse>(`/api/budget/entities?${usp.toString()}`);
}

// Formato compacto $ COP
export function fmtCOP(v: number | null | undefined): string {
  const n = Number(v || 0);
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)} B`;      // billones (10^12)
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)} mil M`;    // mil millones (10^9)
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)} M`;        // millones (10^6)
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)} mil`;      // miles
  return `$${n.toFixed(0)}`;
}

// Formato porcentaje seguro (no NaN)
export function fmtPct(v: number | null | undefined, digits = 1): string {
  const n = Number(v ?? 0);
  if (!isFinite(n)) return "0%";
  return `${n.toFixed(digits)}%`;
}
