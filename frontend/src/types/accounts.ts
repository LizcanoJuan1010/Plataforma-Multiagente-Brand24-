export type PlatformType =
  | "whatsapp"
  | "twitter"
  | "meta"
  | "instagram"
  | "email"
  | "telegram"
  | "youtube";

export interface PlatformAccount {
  platform: PlatformType;
  config: Record<string, string>;
  status: "connected" | "disconnected" | "error";
  status_message?: string;
  updated_at?: string;
  created_at?: string;
}
