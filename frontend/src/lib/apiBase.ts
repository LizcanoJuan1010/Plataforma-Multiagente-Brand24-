/**
 * Centralized base URL helper for the PalomaOS backend (FastAPI).
 *
 * Why this exists:
 *   When the app is bundled as a static SPA inside Capacitor (iOS / Android),
 *   Next.js rewrites and `/api/*` route handlers don't run — there is no Node
 *   server. Every request must go directly to the public backend URL.
 *
 *   In the browser (web build) we read NEXT_PUBLIC_PALOMA_OS_URL.
 *   On the server (SSR / API routes that still exist) we fall back to
 *   PALOMA_OS_URL. If neither is set, dev defaults to http://localhost:8000
 *   so local development still works.
 *
 * Usage:
 *   import { apiUrl } from "@/lib/apiBase";
 *   const res = await fetch(apiUrl("/api/chat"), { ... });
 */

const DEFAULT_DEV_URL = "http://localhost:8000";

export function getApiBase(): string {
  // Browser bundle: Next.js inlines NEXT_PUBLIC_* vars at build time.
  // When empty, return "" so requests use relative URLs through nginx.
  if (typeof window !== "undefined") {
    const publicUrl = process.env.NEXT_PUBLIC_PALOMA_OS_URL;
    if (publicUrl && publicUrl.length > 0) return stripTrailingSlash(publicUrl);
    return "";
  }

  // Server side (SSR, route handlers, server actions).
  const serverUrl =
    process.env.PALOMA_OS_URL || process.env.NEXT_PUBLIC_PALOMA_OS_URL;
  if (serverUrl && serverUrl.length > 0) return stripTrailingSlash(serverUrl);
  return DEFAULT_DEV_URL;
}

/**
 * Build a full URL for a backend path. Accepts both "/api/foo" and "api/foo".
 */
export function apiUrl(path: string): string {
  const base = getApiBase();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}

function stripTrailingSlash(url: string): string {
  return url.endsWith("/") ? url.slice(0, -1) : url;
}

/**
 * Returns the auth headers required by the FastAPI backend.
 *
 * The backend (services/paloma-os/app.py) gates non-public endpoints with a
 * Bearer API key when the request is NOT coming from the internal Docker
 * network. From a Capacitor build the request comes from the public internet,
 * so the bundle must include the key as `NEXT_PUBLIC_BACKEND_API_KEY`.
 *
 * SECURITY CAVEAT: shipping a shared API key inside a mobile bundle is not
 * proper user auth — it only stops anonymous internet traffic. This is a
 * placeholder until the NextAuth → JWT/Clerk migration lands and the backend
 * can validate per-user tokens instead. See CAPACITOR_MIGRATION.md.
 */
export function getAuthHeaders(): Record<string, string> {
  const key =
    process.env.NEXT_PUBLIC_BACKEND_API_KEY ||
    (typeof process !== "undefined" ? process.env.API_SECRET_KEY : "") ||
    "";
  return key ? { Authorization: `Bearer ${key}` } : {};
}

/**
 * Thin wrapper around fetch() that prepends the API base and merges in the
 * auth headers. Use this for all client-side calls to the FastAPI backend.
 *
 * Example:
 *   const res = await apiFetch("/api/whatsapp/instance/paloma_42/state");
 *   const data = await res.json();
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = {
    ...getAuthHeaders(),
    ...((init.headers as Record<string, string>) || {}),
  };
  return fetch(apiUrl(path), { ...init, headers });
}

/**
 * Returns the WhatsApp instance name to use for the current user.
 *
 * TODO(auth-migration): once we move off NextAuth this should read the user
 * id from the validated JWT/session. For now we read it from localStorage,
 * which is set by the auth flow at login time. The fallback "paloma_default"
 * lets the dev environment work without a logged-in user.
 */
export function getWhatsAppInstanceName(): string {
  if (typeof window !== "undefined") {
    const userId = window.localStorage.getItem("paloma_user_id");
    if (userId) return `paloma_${userId}`;
  }
  return "paloma_default";
}
