// Camera Vision / Video Wall — tipos compartidos del módulo de vigilancia.

export type CameraStatus = "pending" | "online" | "offline" | "error";
export type EventSeverity = "info" | "warn" | "critical";

export interface AnalyticsConfig {
  detect: string[];
  rules_enabled: boolean;
  lpr_enabled: boolean;
  face_enabled: boolean;
}

export interface Camera {
  id: string;
  name: string;
  location?: string;
  provider: string;
  host: string;
  port?: number;
  channel: string;
  stream_path?: string;
  substream_path?: string;
  analytics: AnalyticsConfig;
  status: CameraStatus;
  last_seen?: string | null;
  has_credentials?: boolean;
  created_at?: string;
}

export interface CameraCreatePayload {
  name: string;
  location?: string;
  provider: string;
  host: string;
  port?: number;
  channel: string;
  stream_path?: string;
  substream_path?: string;
  username?: string;
  password?: string;
  analytics: AnalyticsConfig;
}

export interface ProviderOption {
  value: string;
  label: string;
  default_port: number;
}

export interface Detection {
  label: string;
  confidence: number;
  bbox: number[]; // [x,y,w,h] normalizado 0..1
  track_id?: number | null;
}

export interface CameraEvent {
  id?: string;
  camera_id: string;
  kind?: string;
  type?: string | null;
  label?: string | null;
  severity: EventSeverity;
  ts: string;
  track_id?: number | null;
  snapshot_url?: string | null;
  detections?: Detection[];
  meta?: Record<string, unknown>;
  watchlist_hit?: Record<string, unknown> | null;
}

export interface ModuleStatus {
  cameras: number;
  online: number;
  events_24h: number;
  gpu_configured: boolean;
  media_configured: boolean;
}

export interface ProbeResult {
  available: boolean;
  rtsp_preview?: string;
  snapshot_b64?: string;
  detail?: string;
}
