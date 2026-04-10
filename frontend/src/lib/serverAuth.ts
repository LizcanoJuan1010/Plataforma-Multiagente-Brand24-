/**
 * Server-side session helper.
 *
 * Reads the `paloma_user` cookie set by AuthContext on the client.
 * This replaces getServerSession(authOptions) from NextAuth.
 *
 * Works in:
 *  - Server Components
 *  - Server Actions ("use server")
 *  - Route Handlers (API routes)
 *
 * Does NOT work in Capacitor (static export) — but those pages will be
 * client-only components using useAuth() instead.
 */

import { cookies } from "next/headers";

export interface ServerSession {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
}

export async function getSession(): Promise<ServerSession | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get("paloma_user")?.value;
    if (!raw) return null;
    const user = JSON.parse(decodeURIComponent(raw));
    if (!user || !user.id || !user.email) return null;
    return { user };
  } catch {
    return null;
  }
}
