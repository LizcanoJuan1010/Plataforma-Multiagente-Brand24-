/**
 * Returns the base URL for SSE (Server-Sent Events) connections.
 *
 * In production, nginx routes /api/* directly to the backend with
 * SSE support (proxy_buffering off, 86400s timeout).
 *
 * Returns "" so connections use relative URLs that nginx handles.
 */
export function getSSEBaseUrl(): string {
  return process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";
}
