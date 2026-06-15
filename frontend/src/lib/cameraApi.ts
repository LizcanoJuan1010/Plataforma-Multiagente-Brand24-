// Camera Vision / Video Wall — cliente API tipado (usa apiFetch del wrapper central).
import { apiFetch } from "@/lib/apiBase";
import type {
  Camera,
  CameraCreatePayload,
  CameraEvent,
  ModuleStatus,
  ProviderOption,
  ProbeResult,
} from "@/types/camera";

export async function fetchModuleStatus(): Promise<ModuleStatus> {
  const r = await apiFetch("/api/camera/status");
  if (!r.ok) throw new Error("No se pudo cargar el estado del módulo");
  return r.json();
}

export async function fetchProviders(): Promise<ProviderOption[]> {
  const r = await apiFetch("/api/camera/providers");
  if (!r.ok) throw new Error("No se pudieron cargar los proveedores");
  const data = await r.json();
  return data.providers ?? [];
}

export async function fetchCameras(): Promise<Camera[]> {
  const r = await apiFetch("/api/camera/cameras");
  if (!r.ok) throw new Error("No se pudieron cargar las cámaras");
  return r.json();
}

export async function createCamera(payload: CameraCreatePayload): Promise<Camera> {
  const r = await apiFetch("/api/camera/cameras", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error("No se pudo crear la cámara");
  return r.json();
}

export async function deleteCamera(id: string): Promise<void> {
  const r = await apiFetch(`/api/camera/cameras/${id}`, { method: "DELETE" });
  if (!r.ok) throw new Error("No se pudo eliminar la cámara");
}

export async function probeCamera(payload: {
  provider: string;
  host: string;
  port?: number;
  channel: string;
  stream_path?: string;
  username?: string;
  password?: string;
}): Promise<ProbeResult> {
  const r = await apiFetch("/api/camera/cameras/probe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  // El backend devuelve 200 con available=false cuando no hay GPU; 502 si falla el tunel.
  try {
    return await r.json();
  } catch {
    return { available: false, detail: "Respuesta inválida del servidor" };
  }
}

export async function fetchEvents(cameraId?: string, limit = 100): Promise<CameraEvent[]> {
  const qs = new URLSearchParams();
  if (cameraId) qs.set("camera_id", cameraId);
  qs.set("limit", String(limit));
  const r = await apiFetch(`/api/camera/events?${qs.toString()}`);
  if (!r.ok) throw new Error("No se pudieron cargar los eventos");
  return r.json();
}
