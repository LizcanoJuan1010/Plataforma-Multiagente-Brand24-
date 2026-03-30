/**
 * Returns the base URL for SSE (Server-Sent Events) connections.
 *
 * In production (Vercel), SSE connections should go directly to the
 * Condor AI backend to avoid Vercel's proxy timeouts on long-lived streams.
 *
 * In development, returns "" so connections use relative URLs through
 * Next.js rewrites (which have no timeout issues locally).
 */
export function getSSEBaseUrl(): string {
  return process.env.NEXT_PUBLIC_PALOMA_OS_URL || "";
}
