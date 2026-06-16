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

// El backend de PalomaOS corre en un VPS con presión de memoria: los endpoints
// que tocan Mongo pueden tardar varios segundos cuando el event-loop está
// saturado por los workers de fondo. Sin un timeout, fetch() se cuelga
// indefinidamente y la UI se queda "Cargando…" para siempre. Estos límites
// garantizan que la pantalla SIEMPRE resuelva a un estado claro (datos, vacío
// o error con reintento) en vez de un spinner infinito.
const TIMEOUT_MS = 15000;
const STATUS_TIMEOUT_MS = 9000;

/**
 * apiFetch con AbortController. Convierte el abort/timeout y los errores de red
 * en mensajes legibles en español. El chequeo de `r.ok` queda en cada función.
 */
async function apiFetchT(
  path: string,
  init: RequestInit = {},
  timeoutMs = TIMEOUT_MS,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await apiFetch(path, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new Error(
        "El servicio de cámaras no respondió a tiempo. Reintenta en unos segundos.",
      );
    }
    throw new Error("No se pudo conectar con el servicio de cámaras.");
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchModuleStatus(): Promise<ModuleStatus> {
  const r = await apiFetchT("/api/camera/status", {}, STATUS_TIMEOUT_MS);
  if (!r.ok) throw new Error("No se pudo cargar el estado del módulo");
  return r.json();
}

export async function fetchProviders(): Promise<ProviderOption[]> {
  const r = await apiFetchT("/api/camera/providers");
  if (!r.ok) throw new Error("No se pudieron cargar los proveedores");
  const data = await r.json();
  return data.providers ?? [];
}

export async function fetchCameras(): Promise<Camera[]> {
  const r = await apiFetchT("/api/camera/cameras");
  if (!r.ok) throw new Error("No se pudieron cargar las cámaras");
  return r.json();
}

export async function createCamera(payload: CameraCreatePayload): Promise<Camera> {
  const r = await apiFetchT("/api/camera/cameras", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error("No se pudo crear la cámara");
  return r.json();
}

export async function deleteCamera(id: string): Promise<void> {
  const r = await apiFetchT(`/api/camera/cameras/${id}`, { method: "DELETE" });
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
  // El probe puede tardar más (abre el RTSP en la GPU); damos más margen.
  const r = await apiFetchT(
    "/api/camera/cameras/probe",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    20000,
  );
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
  const r = await apiFetchT(`/api/camera/events?${qs.toString()}`);
  if (!r.ok) throw new Error("No se pudieron cargar los eventos");
  return r.json();
}
